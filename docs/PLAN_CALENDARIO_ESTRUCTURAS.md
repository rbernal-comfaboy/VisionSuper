# Plan: periodicidad y plazo para las 168 estructuras sin plazo

## Diagnóstico
- 168 estructuras no tienen periodicidad ni día límite confirmados: 112 XML y 56 PDF.
- Las propuestas del PDF cubren poco: 71 traen periodicidad y solo 20 traen plazo. Las 56 PDF no traen ninguno de los dos.
- **Causa:** el extractor leyó la ficha de cada estructura, pero el anexo concentra los plazos en **tablas resumen por capítulo** que no se procesaron. Cada tabla tiene las columnas Código, Archivo, Nombre archivo, Periodicidad, Día límite de reporte, Firma digital requerida y Obligación de reporte.
- Hay unas 32 tablas de ese tipo: Población mensual, Estadístico mensual/semestral, Financiero mensual/trimestral/semestral/anual, Cuota monetaria, Gestión, Inversión, Foniñez, Ley 115, FOVIS, Proyectos, etc.
- Esas tablas además traen los **firmantes reales** (por ejemplo "Director Administrativo, Contador y Revisor Fiscal") y la **obligación** ("Todas las Cajas" o "Las CCF que…"). Hoy los firmantes se infieren.

## Fase A — Extraer las tablas resumen (automático)
1. Nuevo parser en `backend/scripts/extract_circular_schedule.py`:
   - Ubica cada encabezado "ESTRUCTURA … {MENSUAL|TRIMESTRAL|SEMESTRAL|ANUAL|OCASIONAL}" y su tabla.
   - Por columnas, asigna a cada código (incluidos los grupos como 3-015A a 3-017A, que comparten celda) la periodicidad, el día límite, los firmantes y la obligación.
   - Normaliza el plazo:
     - "Día 20 del mes" → mensual, día 20.
     - "Febrero 28, Abril 30…" → lista de fechas.
     - "Dentro de los N días siguientes…" → plazo relativo al evento.
     - Ocasional → sin fecha fija, por evento.
2. Toma la periodicidad del encabezado de la tabla cuando la celda viene vacía.
3. Salida: `circular08_schedule.json`, con la fuente (página y tabla) de cada dato.
4. Reemplaza las propuestas de estructura pendientes con este dato, que es más completo, marcando el origen "tabla resumen".

**Meta:** cubrir ≥150 de las 168 estructuras con periodicidad y plazo.

## Fase B — Casos que no tienen fecha fija
- **Ocasional o por evento** (actas, modificaciones a los POAS, FOVIS ocasional): se marcan con periodicidad `ocasional` y una regla del tipo "N días después del evento".
  - No salen en el calendario mensual, sino en una sección aparte, **"Por evento"**, con el botón "Registrar evento". Al registrarlo se calcula el vencimiento.
- **Anuales con fecha única** (por ejemplo "Febrero 28"): ya caben en la regla `dates`.
- Lo que el parser no logre leer queda como pendiente, con el texto crudo para completarlo a mano.

## Fase C — Revisión rápida en pantalla
En **Circular 2025-00008**:
- Filtro "Sin plazo" y una vista de tabla con la periodicidad y el día límite editables en línea.
- Botón **"Aplicar plazos verificados"**: aplica en bloque los que vienen de la tabla resumen y concuerdan con la ficha de la estructura.
- La columna "Origen" muestra de dónde salió cada dato (tabla resumen / ficha / manual).

## Fase D — Aplicación y verificación
1. Aplicar en bloque lo verificado y revisar a mano el resto, que se espera sea menos de 20.
2. Marcar qué estructuras **no aplican a la Caja**, según la columna "Obligación" (por ejemplo "Las CCF que operan FOVIS"). Esas quedan fuera del calendario.
3. Volver a sincronizar las plantillas: periodicidad correcta en el Wizard y nombre de archivo con el código de periodo correcto.
4. Pruebas:
   - Cada estructura activa tiene periodicidad.
   - Cada una tiene plazo o es ocasional.
   - Calendario: se revisan a mano 3 meses (enero, marzo, julio) contra el anexo.

## Resultado esperado
- Al terminar, en el Calendario quedan **0** estructuras "sin plazo definido".
- Las ocasionales se ven en la sección "Por evento".
- Las que no aplican a la Caja quedan excluidas y con su motivo.

## Esfuerzo
- Fase A: el grueso del trabajo.
- Fases B y C: moderado.
- Fase D: requiere a alguien de la Caja para confirmar qué estructuras aplican.

## Estado (2026-12-16)
- Fase A ✅ `backend/scripts/extract_circular_schedule.py` → `app/data/circular08_schedule.json`: 155/169 completas.
- Fase B ✅ Calendario con sección "Por evento" (27 ocasionales). Plazos "último día del mes" y "dentro de N días".
- Fase C ✅ Columna Periodicidad/plazo editable en línea, filtro "Solo sin plazo", botones "Cargar plazos" y "Aplicar plazos verificados".
- Fase D ◐ 140 plazos verificados aplicados y plantillas sincronizadas. Faltan 28 en revisión manual (la tabla resumen y la ficha no coinciden, o no hay dato). También falta marcar qué estructuras aplican a la Caja.
