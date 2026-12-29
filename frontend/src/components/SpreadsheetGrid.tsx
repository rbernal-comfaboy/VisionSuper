"use client";

import React, { useEffect, useImperativeHandle, useRef, forwardRef, useState, useCallback } from "react";
import jspreadsheet from "jspreadsheet-ce";
import "jspreadsheet-ce/dist/jspreadsheet.css";
import "jsuites/dist/jsuites.css";
import type { ColumnValidation } from "@/types/column-config";

// Por encima de este numero de filas pegadas, jspreadsheet insertandolas todas de un solo
// golpe (su comportamiento nativo de pegado) bloquea el hilo principal el tiempo suficiente
// para que el navegador marque la pestana como "no responde" -- se procesan en cambio en
// lotes, cediendo el hilo entre cada uno, con una barra de progreso.
const LARGE_PASTE_ROW_THRESHOLD = 500;
const PASTE_CHUNK_ROWS = 300;

function normalizeNumericValue(val: string): string {
  const raw = (val ?? "").trim();
  if (raw === "") return val;
  if (raw === "-" || raw === "–") return "0";
  const cleaned = raw.replace(/\./g, "").replace(",", ".");
  const num = Number(cleaned);
  return Number.isNaN(num) ? val : String(num);
}

export interface SpreadsheetGridHandle {
  /** Filas actuales de la hoja (una fila = un objeto con los field_name como llaves), sin
   * incluir filas totalmente en blanco (la fila de repuesto que jspreadsheet siempre agrega). */
  getRecords: () => Record<string, any>[];
}

interface SpreadsheetGridProps {
  /** Columnas reales de la plantilla (field/header_name/required/validation.max_length). */
  columnConfigs: ColumnValidation[];
  /** Filas iniciales -- solo se usan al montar la hoja, no se vuelven a aplicar en cada render
   * (jspreadsheet mantiene su propio estado interno de edicion). */
  initialRows?: Record<string, any>[];
  /** Errores calculados fuera de la hoja (ej. /regulatory-spec/validate), llave
   * "<rowIndex>-<field>" -> mensaje. Se pintan en rojo con tooltip via title. */
  externalErrors?: Record<string, string>;
  height?: string;
  /** Se dispara con cada cambio (edicion, pegado, insertar/eliminar fila) -- el padre debe leer
   * los datos actuales via el ref si los necesita (getRecords), esto solo avisa que cambiaron. */
  onChange?: () => void;
}

const SpreadsheetGrid = forwardRef<SpreadsheetGridHandle, SpreadsheetGridProps>(
  ({ columnConfigs, initialRows, externalErrors = {}, height = "600px", onChange }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const instanceRef = useRef<any>(null);
    const fieldOrderRef = useRef<string[]>([]);
    const isNumericColRef = useRef<boolean[]>([]);
    const paintedCellsRef = useRef<Set<string>>(new Set());
    const columnsKey = columnConfigs.map((c) => c.field).join(",");

    // Barra de formulas: muestra/edita el valor crudo (sin formato de mascara) de la celda
    // seleccionada -- ej. una celda con "8.002.000,00" en pantalla se ve aqui como "8002000".
    const [selectedCellName, setSelectedCellName] = useState<string>("");
    const [formulaValue, setFormulaValue] = useState<string>("");
    const selectedCoordsRef = useRef<[number, number] | null>(null);
    const formulaInputRef = useRef<HTMLInputElement>(null);

    // Buscador: jspreadsheet ya trae su propia caja de busqueda (con la etiqueta en ingles
    // "Search"), pero queda en su propia fila del toolbar interno y no se puede reubicar ni
    // traducir por props. Se oculta esa caja nativa y se maneja la busqueda con un input propio
    // (llamando a inst.search) para poder ponerlo junto a la barra de formulas y en espanol.
    const [searchValue, setSearchValue] = useState<string>("");

    // Formato de columna (como en Excel): el usuario puede forzar Texto/Numero entero/Numero
    // decimal desde el menu contextual del encabezado, sobreescribiendo el data_type que trae
    // la plantilla. jspreadsheet no permite cambiar el "type" de una columna en caliente, asi
    // que un cambio de formato fuerza a recrear la hoja (formatVersion) preservando los datos
    // actuales via pendingDataRef.
    const columnFormatOverridesRef = useRef<Record<number, "text" | "integer" | "decimal">>({});
    const pendingDataRef = useRef<any[][] | null>(null);
    const [formatVersion, setFormatVersion] = useState(0);
    const [formatMenu, setFormatMenu] = useState<{ x: number; y: number; colIdx: number } | null>(null);

    // Progreso de un pegado grande (ver LARGE_PASTE_ROW_THRESHOLD) en curso.
    const [pasteProgress, setPasteProgress] = useState<{ done: number; total: number } | null>(null);
    const pasteCancelRef = useRef(false);

    const runChunkedPaste = useCallback(
      async (inst: any, startCol: number, startRow: number, grid: string[][], isNumericCol: boolean[]) => {
        pasteCancelRef.current = false;
        const total = grid.length;
        setPasteProgress({ done: 0, total });

        const neededRows = startRow + total;
        let currentRows: number = inst.rows.length;

        for (let r = 0; r < total; r += PASTE_CHUNK_ROWS) {
          if (pasteCancelRef.current) break;
          const chunkEnd = Math.min(r + PASTE_CHUNK_ROWS, total);

          if (neededRows > currentRows) {
            const toAdd = Math.min(chunkEnd - r, neededRows - currentRows);
            if (toAdd > 0) {
              inst.insertRow(toAdd);
              currentRows += toAdd;
            }
          }

          for (let rr = r; rr < chunkEnd; rr++) {
            const row = grid[rr];
            const y = startRow + rr;
            for (let cc = 0; cc < row.length; cc++) {
              const col = startCol + cc;
              const value = isNumericCol[col] ? normalizeNumericValue(row[cc]) : row[cc];
              inst.setValueFromCoords(col, y, value, true);
            }
          }

          setPasteProgress({ done: chunkEnd, total });
          // Cede el hilo principal entre lotes para que el navegador siga pintando/respondiendo
          // (sin esto, aunque el trabajo este "troceado", JS sigue ejecutandolo todo de corrido).
          await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
        }

        setPasteProgress(null);
        onChange?.();
      },
      [onChange]
    );

    const applyColumnFormat = useCallback((colIdx: number, format: "text" | "integer" | "decimal") => {
      const inst = instanceRef.current;
      if (!inst) return;
      columnFormatOverridesRef.current[colIdx] = format;
      pendingDataRef.current = inst.getData();
      setFormatVersion((v) => v + 1);
      setFormatMenu(null);
    }, []);

    useImperativeHandle(ref, () => ({
      getRecords: () => {
        const inst = instanceRef.current;
        const fieldOrder = fieldOrderRef.current;
        if (!inst) return [];
        const rows: any[][] = inst.getData();
        return rows
          .map((row) => Object.fromEntries(fieldOrder.map((f, i) => [f, row[i]])))
          .filter((record) => Object.values(record).some((v) => v !== null && v !== undefined && String(v).trim() !== ""));
      },
    }));

    const lastColumnsKeyRef = useRef<string | null>(null);

    useEffect(() => {
      if (!containerRef.current) return;
      // En desarrollo, React StrictMode invoca este efecto dos veces (montar -> limpiar ->
      // montar) para detectar cleanups faltantes. jspreadsheet.destroy() no siempre remueve
      // todo su DOM (toolbar/buscador quedan como hijos sueltos), dejando una segunda hoja
      // encimada -- se fuerza a vaciar el contenedor antes de crear la instancia.
      containerRef.current.innerHTML = "";

      // Si realmente cambio el set de columnas (ej. otro reporte), los overrides de formato de
      // la hoja anterior ya no aplican -- si solo cambio el formatVersion (el usuario ajusto el
      // formato de una columna), se conservan.
      if (lastColumnsKeyRef.current !== null && lastColumnsKeyRef.current !== columnsKey) {
        columnFormatOverridesRef.current = {};
      }
      lastColumnsKeyRef.current = columnsKey;

      const fieldOrder = columnConfigs.map((c) => c.field);
      fieldOrderRef.current = fieldOrder;

      const columns = columnConfigs.map((c, idx) => {
        const defaultFormat: "text" | "integer" | "decimal" =
          c.data_type === "integer" ? "integer" : c.data_type === "decimal" ? "decimal" : "text";
        const format = columnFormatOverridesRef.current[idx] ?? defaultFormat;
        const isNumeric = format === "integer" || format === "decimal";
        const decimals = format === "decimal" ? (c.validation?.params?.decimals ?? 2) : 0;
        return {
          // Con type:"numeric" + mask, jspreadsheet interpreta "." como separador de miles y
          // "," como decimal al escribir o pegar (ej. "8.002.000,00"), guarda el numero real
          // internamente, y solo lo formatea con la mascara para mostrarlo en la celda -- sin
          // esto, cualquier valor con puntos/comas se guardaba como texto y fallaba la
          // validacion numerica.
          type: isNumeric ? ("numeric" as const) : ("text" as const),
          ...(isNumeric
            ? { mask: decimals > 0 ? `#.##0,${"0".repeat(decimals)}` : "#.##0", decimal: "," }
            : {}),
          title: c.header_name + (c.required ? " *" : ""),
          name: c.field,
          width: 170,
        };
      });
      isNumericColRef.current = columns.map((c) => c.type === "numeric");

      // Si el remount viene de un cambio de formato de columna (no de cambiar de reporte),
      // se reutilizan los datos que ya estaban en la hoja en vez de los initialRows originales,
      // para no perder lo que el usuario ya habia escrito o pegado.
      const data = pendingDataRef.current ?? (initialRows || []).map((row) => fieldOrder.map((f) => row[f] ?? ""));
      pendingDataRef.current = null;

      const instances = jspreadsheet(containerRef.current, {
        worksheets: [
          {
            data: data.length ? data : undefined,
            columns,
            minDimensions: [fieldOrder.length, Math.max(10, data.length + 3)],
            minSpareRows: 2,
            columnSorting: true,
            filters: true,
            search: true,
            toolbar: true,
            allowInsertRow: true,
            allowManualInsertRow: true,
            allowDeleteRow: true,
            allowInsertColumn: false,
            allowDeleteColumn: false,
            allowRenameColumn: false,
            freezeColumns: 1,
            tableOverflow: true,
            tableHeight: height,
            onafterchanges: (instance: any, cellRecords: any[]) => {
              onChange?.();
              // Si la celda que acaban de editar (tipeo o pegado) es la que esta activa en la
              // barra de formulas, refresca su valor crudo para que quede sincronizada.
              const coords = selectedCoordsRef.current;
              if (!coords) return;
              const [sx, sy] = coords;
              // Si el cambio viene de la propia barra de formulas (el usuario esta escribiendo
              // ahi), no se sobreescribe su valor en edicion con el de la celda -- la barra ya
              // es la fuente de verdad mientras tiene el foco.
              if (document.activeElement === formulaInputRef.current) return;
              const touched = (cellRecords || []).some((r: any) => Number(r.x) === sx && Number(r.y) === sy);
              if (touched) {
                setFormulaValue(String(instanceRef.current?.getValueFromCoords(sx, sy) ?? ""));
              }
            },
            oninsertrow: () => onChange?.(),
            ondeleterow: () => onChange?.(),
          } as any,
        ],
      });
      instanceRef.current = instances[0];
      setSearchValue("");
      // El input trae la clase jss_search, pero jspreadsheet lo envuelve en un <label>Search:
      // ...</label> -- ocultar solo el input dejaba visible el texto "Search:" suelto.
      const nativeSearchInput = containerRef.current.querySelector<HTMLElement>(".jss_search");
      const nativeSearchLabel = nativeSearchInput?.closest("label");
      if (nativeSearchLabel) nativeSearchLabel.style.display = "none";
      else if (nativeSearchInput) nativeSearchInput.style.display = "none";

      // jspreadsheet dibuja la celda de filtro de cada columna vacia ("&nbsp;", sin icono) y
      // solo abre el desplegable con DOBLE clic -- nada visible que indique que ahi hay un
      // filtro, muy distinto al triangulo de Excel que se abre con un clic. Se le agrega el
      // triangulo y se hace visible que es clickeable (el single-click real que lo abre se
      // resuelve en el listener de "click" de mas abajo).
      containerRef.current.querySelectorAll<HTMLElement>(".jss_column_filter").forEach((cell) => {
        cell.textContent = "▾";
        cell.title = "Filtrar";
        cell.style.textAlign = "center";
        cell.style.cursor = "pointer";
        cell.style.color = "#94a3b8";
      });

      return () => {
        if (containerRef.current) {
          try {
            (jspreadsheet as any).destroy(containerRef.current, true);
          } catch {
            // ya destruida
          }
          containerRef.current.innerHTML = "";
        }
        instanceRef.current = null;
      };
      // Se reinicializa la hoja si cambia el set de columnas (ej. cambio de reporte) o si el
      // usuario cambio el formato de una columna (formatVersion) -- los datos y errores se
      // actualizan por metodos imperativos para no perder la edicion en curso en los demas casos.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [columnsKey, height, formatVersion]);

    useEffect(() => {
      // jspreadsheet no re-usa su propio parser de mascara numerica al pegar (solo lo aplica
      // al escribir celda por celda), asi que un pegado de Excel con formato colombiano
      // ("8.002.000,00") quedaba guardado tal cual como texto y fallaba la validacion numerica
      // -- probado con onbeforepaste/onpaste/onafterchanges, ninguno permite corregir el valor
      // ya insertado de forma confiable. Se intercepta el evento "paste" nativo del navegador
      // en fase de captura sobre window (por lo tanto, antes que cualquier listener interno de
      // jspreadsheet lo procese), se normalizan las columnas numericas del bloque pegado, y se
      // vuelve a disparar un evento "paste" ya limpio para que jspreadsheet lo procese normal.
      const handleWindowPaste = (e: ClipboardEvent) => {
        if ((e as any).__vsNormalized) return;
        const container = containerRef.current;
        const inst = instanceRef.current;
        if (!container || !inst || !(e.target instanceof Node) || !container.contains(e.target)) return;

        const text = e.clipboardData?.getData("text/plain");
        if (!text) return;

        const sel = inst.selectedCell;
        if (!sel) return;
        const startCol = Number(sel[0]);
        const startRow = Number(sel[1]);
        if (Number.isNaN(startCol) || Number.isNaN(startRow)) return;

        const rows = text.replace(/\r/g, "").split("\n");
        while (rows.length && rows[rows.length - 1] === "") rows.pop();
        const grid = rows.map((r) => r.split("\t"));
        if (grid.length === 0) return;

        const isNumericCol = isNumericColRef.current;

        // Pegado grande (ej. 400 mil filas copiadas de Excel): se toma el control completo del
        // pegado -- jspreadsheet nunca llega a procesarlo, se inserta en lotes con progreso.
        if (grid.length > LARGE_PASTE_ROW_THRESHOLD) {
          e.preventDefault();
          e.stopImmediatePropagation();
          runChunkedPaste(inst, startCol, startRow, grid, isNumericCol);
          return;
        }

        if (!isNumericCol.some(Boolean)) return;

        let changed = false;
        const normalized = grid.map((row) =>
          row.map((val, cOffset) => {
            const col = startCol + cOffset;
            if (!isNumericCol[col]) return val;
            const n = normalizeNumericValue(val);
            if (n !== val) changed = true;
            return n;
          })
        );
        if (!changed) return;

        e.preventDefault();
        e.stopImmediatePropagation();

        const newText = normalized.map((row) => row.join("\t")).join("\n");
        const dt = new DataTransfer();
        dt.setData("text/plain", newText);
        const newEvent = new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt });
        (newEvent as any).__vsNormalized = true;
        (e.target as Element).dispatchEvent(newEvent);
      };
      window.addEventListener("paste", handleWindowPaste, true);
      return () => window.removeEventListener("paste", handleWindowPaste, true);
    }, [runChunkedPaste]);

    useEffect(() => {
      // El callback contextMenu de las options de jspreadsheet tampoco se invoca de forma
      // confiable con esta version de la libreria (mismo problema que onselection y
      // onbeforepaste/onpaste). Para poder ofrecer "Formato de columna" al hacer clic derecho
      // en un encabezado, se intercepta el evento nativo "contextmenu" en fase de captura sobre
      // window, se cancela el menu nativo de jspreadsheet solo cuando el clic fue sobre un
      // encabezado, y se muestra un menu propio.
      const handleContextMenu = (e: MouseEvent) => {
        const container = containerRef.current;
        if (!container || !(e.target instanceof Element) || !container.contains(e.target)) return;
        const headerCell = e.target.closest("thead td[data-x]");
        if (!headerCell) return;
        const colIdx = Number(headerCell.getAttribute("data-x"));
        if (Number.isNaN(colIdx)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        setFormatMenu({ x: e.clientX, y: e.clientY, colIdx });
      };
      window.addEventListener("contextmenu", handleContextMenu, true);
      return () => window.removeEventListener("contextmenu", handleContextMenu, true);
    }, []);

    useEffect(() => {
      // jspreadsheet solo abre el desplegable de filtro con DOBLE clic sobre la celdita vacia
      // (ver doubleClickControls en su bundle) -- en Excel el filtro se abre con un solo clic
      // sobre el triangulo del encabezado. Se intercepta el primer clic sobre esa celda y se le
      // reenvia como doble clic, que es lo que realmente dispara el desplegable de jspreadsheet.
      const handleFilterClick = (e: MouseEvent) => {
        const container = containerRef.current;
        if (!container || !(e.target instanceof Element) || !container.contains(e.target)) return;
        const filterCell = e.target.closest(".jss_column_filter");
        if (!filterCell) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const rect = filterCell.getBoundingClientRect();
        const dblClickEvent = new MouseEvent("dblclick", {
          bubbles: true,
          cancelable: true,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        });
        filterCell.dispatchEvent(dblClickEvent);
      };
      window.addEventListener("click", handleFilterClick, true);
      return () => window.removeEventListener("click", handleFilterClick, true);
    }, []);

    useEffect(() => {
      if (!formatMenu) return;
      const close = () => setFormatMenu(null);
      const closeOnEscape = (e: KeyboardEvent) => {
        if (e.key === "Escape") close();
      };
      window.addEventListener("click", close);
      window.addEventListener("keydown", closeOnEscape);
      return () => {
        window.removeEventListener("click", close);
        window.removeEventListener("keydown", closeOnEscape);
      };
    }, [formatMenu]);

    useEffect(() => {
      // El callback onselection de las options de jspreadsheet no se invoca de forma
      // confiable con esta version de la libreria (igual que onbeforepaste/onpaste), asi que
      // la barra de formulas no reflejaba la celda que el usuario acababa de clickear o
      // navegar con el teclado. En su lugar, se escucha el click/teclado directamente sobre el
      // contenedor y se lee el estado real de seleccion de jspreadsheet (inst.selectedCell)
      // justo despues de que su propio manejador (sincrono) termine de procesar el evento.
      const container = containerRef.current;
      if (!container) return;

      const syncFromSelection = () => {
        const inst = instanceRef.current;
        if (!inst) return;
        const sel = inst.selectedCell;
        if (!sel) return;
        const x = Number(sel[0]);
        const y = Number(sel[1]);
        if (Number.isNaN(x) || Number.isNaN(y)) return;
        selectedCoordsRef.current = [x, y];
        const helpers = (jspreadsheet as any).helpers;
        setSelectedCellName(helpers.getCellNameFromCoords(x, y));
        if (document.activeElement !== formulaInputRef.current) {
          setFormulaValue(String(inst.getValueFromCoords(x, y) ?? ""));
        }
      };

      const handlePointer = () => setTimeout(syncFromSelection, 0);
      const handleKey = (e: KeyboardEvent) => {
        if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key)) {
          setTimeout(syncFromSelection, 0);
        }
      };
      container.addEventListener("mouseup", handlePointer);
      container.addEventListener("keyup", handleKey);
      return () => {
        container.removeEventListener("mouseup", handlePointer);
        container.removeEventListener("keyup", handleKey);
      };
    }, [columnsKey, height]);

    useEffect(() => {
      const inst = instanceRef.current;
      if (!inst) return;
      const helpers = (jspreadsheet as any).helpers;
      const fieldOrder = fieldOrderRef.current;

      if (paintedCellsRef.current.size > 0) {
        // resetStyle espera un string (o array) por celda, no null -- internamente hace
        // n.split(";") sobre ese valor; pasar null revienta con "Cannot read properties of
        // null (reading 'length')". Un string vacio equivale a "sin estilos".
        const toReset: Record<string, string> = {};
        for (const cellName of Array.from(paintedCellsRef.current)) toReset[cellName] = "";
        inst.resetStyle(toReset, true);
        paintedCellsRef.current.clear();
      }

      for (const [key, message] of Object.entries(externalErrors)) {
        if (!message) continue;
        const sep = key.indexOf("-");
        const rowIdx = Number(key.slice(0, sep));
        const field = key.slice(sep + 1);
        const colIdx = fieldOrder.indexOf(field);
        if (colIdx === -1 || Number.isNaN(rowIdx)) continue;
        const cellName = helpers.getCellNameFromCoords(colIdx, rowIdx);
        inst.setStyle(cellName, "background-color", "#fee2e2", true);
        inst.setStyle(cellName, "border", "1px solid #ef4444", true);
        inst.setStyle(cellName, "color", "#991b1b", true);
        const cellEl = inst.getCell(cellName);
        if (cellEl) cellEl.title = message;
        paintedCellsRef.current.add(cellName);
      }
    }, [externalErrors]);

    // Como en Excel: la barra de formulas esta ligada a la celda seleccionada -- cada
    // caracter que se escribe ahi se refleja de inmediato en la celda (no solo al confirmar
    // con Enter o al perder el foco).
    const handleFormulaInputChange = useCallback((value: string) => {
      setFormulaValue(value);
      const inst = instanceRef.current;
      const coords = selectedCoordsRef.current;
      if (!inst || !coords) return;
      const [x, y] = coords;
      inst.setValueFromCoords(x, y, value, true);
    }, []);

    const commitFormulaValue = useCallback(() => {
      onChange?.();
    }, [onChange]);

    const handleSearchChange = useCallback((value: string) => {
      setSearchValue(value);
      instanceRef.current?.search(value);
    }, []);

    return (
      <div className="w-full">
        <div className="flex items-center gap-2 mb-1 border border-slate-300 rounded-md bg-white px-2 py-1">
          <span className="text-xs font-mono text-slate-500 min-w-[2.5rem] text-center border-r border-slate-200 pr-2">
            {selectedCellName || "-"}
          </span>
          <span className="text-slate-400 text-xs select-none">fx</span>
          <input
            ref={formulaInputRef}
            type="text"
            value={formulaValue}
            onChange={(e) => handleFormulaInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitFormulaValue();
                (e.target as HTMLInputElement).blur();
              }
            }}
            onBlur={commitFormulaValue}
            placeholder="Selecciona una celda..."
            className="flex-1 text-sm px-1 py-0.5 outline-none"
          />
          <span className="text-slate-300 select-none">|</span>
          <input
            type="text"
            value={searchValue}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Buscar..."
            className="w-48 text-sm px-2 py-0.5 outline-none border border-slate-200 rounded"
          />
        </div>
        {/* jspreadsheet dimensiona su tabla interna (.jss_content) al ancho real de las columnas
            (aqui, mas de 2700px con todas las columnas de la plantilla) y no la limita al ancho
            disponible del contenedor padre -- sin este overflow-x propio, la tabla se desborda
            silenciosamente fuera de la tarjeta en vez de generar una barra de desplazamiento. */}
        <div ref={containerRef} className="w-full overflow-x-auto" />
        {formatMenu && (
          <div
            className="fixed z-[200] bg-white border border-slate-300 rounded-md shadow-lg py-1 text-sm min-w-[160px]"
            style={{ left: formatMenu.x, top: formatMenu.y }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3 py-1 text-xs font-medium text-slate-400 select-none">Formato de columna</div>
            <button
              className="w-full text-left px-3 py-1.5 hover:bg-slate-100"
              onClick={() => applyColumnFormat(formatMenu.colIdx, "text")}
            >
              Texto
            </button>
            <button
              className="w-full text-left px-3 py-1.5 hover:bg-slate-100"
              onClick={() => applyColumnFormat(formatMenu.colIdx, "integer")}
            >
              Numero entero
            </button>
            <button
              className="w-full text-left px-3 py-1.5 hover:bg-slate-100"
              onClick={() => applyColumnFormat(formatMenu.colIdx, "decimal")}
            >
              Numero decimal
            </button>
          </div>
        )}
        {pasteProgress && (
          <div className="fixed inset-0 z-[300] bg-black/40 flex items-center justify-center">
            <div className="bg-white rounded-lg shadow-xl p-5 w-80">
              <p className="text-sm font-medium text-slate-700 mb-2">
                Pegando {pasteProgress.total.toLocaleString("es-CO")} fila(s)...
              </p>
              <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden mb-2">
                <div
                  className="bg-indigo-600 h-2 transition-all"
                  style={{ width: `${Math.round((pasteProgress.done / pasteProgress.total) * 100)}%` }}
                />
              </div>
              <p className="text-xs text-slate-500 mb-3">
                {pasteProgress.done.toLocaleString("es-CO")} de {pasteProgress.total.toLocaleString("es-CO")} (
                {Math.round((pasteProgress.done / pasteProgress.total) * 100)}%)
                {pasteProgress.total > 20000 && (
                  <>
                    {" "}
                    — para volumenes tan grandes, "Archivo (Excel/CSV/XML)" suele ser mas rapido y la hoja queda
                    mas agil despues de cargar.
                  </>
                )}
              </p>
              <button
                onClick={() => {
                  pasteCancelRef.current = true;
                }}
                className="w-full text-xs font-medium text-slate-600 border border-slate-300 rounded-lg py-1.5 hover:bg-slate-50"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
);

SpreadsheetGrid.displayName = "SpreadsheetGrid";

export default SpreadsheetGrid;
