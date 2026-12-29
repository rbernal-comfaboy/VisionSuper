# Plan de implementación: todas las estructuras de la Circular Externa 2025-00008

Fecha: 2026-12-16. Fuentes analizadas:
- Anexo técnico `CIRCULAR SSF.pdf` (322 páginas, 9 capítulos).
- Plantillas oficiales `Documents\ESTADISTICAS SSF\2026_C08` (113 carpetas, cada una con su `.xsd` y un `.xml` de ejemplo).

## 1. Qué hay en las fuentes oficiales

### 1.1 Plantillas XSD (113 estructuras XML)
| Capítulo | Estructuras | Ejemplos |
|---|---|---|
| II Estadística | 10 | 2-001A Empresas, 2-002A Afiliados, 2-006A Coberturas |
| III Financiera | 12 | 3-015A Situación financiera, 3-030A Cuota monetaria |
| IV Gestión | 17 | 4-087A Contratos (34 campos), 4-099A Procesos judiciales |
| V Fondos de ley | 40 | FONIÑEZ, Ley 115, FOSFEC, FOVIS |
| VI Seguridad (S-) | 4 | S-001A Protección de datos |
| VII Cajas (7-) | 2 | 7-001A Cajas, 7-002A Directivos |
| VIII Proyectos (P-) | 28 | P-001A Proyectos nuevos |

- **1.063 campos** en total (entre 1 y 34 por estructura).
- Tipos de dato: 539 `string` con `maxLength`, 519 `integer` con `totalDigits` y 5 `decimal`.
- Versiones de esquema: 2017C01 (72), 2020C08 (28), 2025C02 (6), 2020C09 (4) y 2023C02 (3).
- Formato exacto del XML: `<NOMBRE_VERSION>` → `<T_NOMBRE_VERSION>` por cada registro → `<CAMPO>`. Por ejemplo: `EMPRESAS_Y_APORTANTES_2017C01` / `T_EMPRESAS_Y_APORTANTES_2017C01` / `TIP_IDENTIFICACION`.
- Todos los campos tienen `minOccurs=1`, así que la etiqueta debe ir siempre, aunque el campo no sea obligatorio.
- Los XSD **no** traen listas de valores válidos. Esos valores salen de las tablas de referencia del PDF.

### 1.2 Lo que solo está en el PDF
- **Por estructura:** periodicidad, día límite y hora (5 p. m.), firmantes y quién está obligado a reportar.
  - Firmantes que aparecen: Director Administrativo, Revisor Fiscal, Contador y Representante Legal.
- **Por campo:** etiqueta legible, descripción, si es "Campo Obligatorio" (814 menciones) y la tabla de referencia que lo valida (335 referencias del tipo "Tabla N").
- **Estructuras que se envían solo en PDF:** actas, certificaciones, estados financieros firmados, políticas, entre otras. Son unas 60 (por ejemplo 3-025A a 3-036A, 4-087B a 4-087J y 4-089A a 4-112A). No tienen XSD.
- **Reglas generales del Capítulo I:**
  - Nombre del archivo: `Cod_Caja + Cod_archivo + Periodo + Año`.
  - Códigos de periodo: 01 a 12 para los meses, más códigos especiales para trimestres, semestres y año (20-23, 30-31 y 50).
  - Valores monetarios en pesos, sin decimales ni separadores.
  - No se aceptan registros repetidos (1-016), ni iguales en todo ni iguales en lo descriptivo con valores distintos.
  - Validación en tres niveles: estructura y tipo, luego integridad referencial, luego reglas de contenido (1-008).
  - Firma digital de los roles exigidos (1-014).
- **Capítulo IX:** 116 tablas de referencia numeradas, más las tablas de seguridad S1 a S5.

## 2. Estado actual de VisionSSF frente a esto

| Tema | Estado | Brecha |
|---|---|---|
| Estructuras en el catálogo | 4 de 113 (2-001A, 2-002A, 2-003A, 2-006A) | Faltan 109 |
| Campos | 79 de 1.063 | A 2-003A le falta 1 campo (el XSD tiene 27) |
| `xml_tag` de los campos | **Vacío en los 79** | El XML no usa los nombres oficiales |
| Formato del XML generado | `ReporteSuperIntendencia/Registros/Registro` | **No cumple el XSD**: SIMON lo rechazaría |
| Validación contra XSD | No existe | Hay que validar contra el XSD oficial antes de firmar |
| Longitudes y tipos | Se cargaron a mano | Deben salir del XSD (`maxLength`, `totalDigits`) |
| Tablas de referencia | 100 de 116 cargadas, con 1.254 valores | Faltan 2 CIIU, 18 Catálogo, 46, 62 DIVIPOLA, 85 Establecimientos MEN-DANE, 91 Países, 92 CIUO, 111, 115, 116 Resguardos, 117 Pueblos indígenas, 208, 210 y S1-S5 |
| Campo vinculado a su tabla | 51 campos con `domain_category` | Faltan los vínculos de los otros ~280 campos con tabla |
| Plantillas de reporte | 4 | Cada estructura necesita su plantilla con periodicidad |
| Periodicidad y código de periodo | Periodo `AAAA-MM`; el nombre usa `periodo.zfill(2)` | Falta traducir trimestre, semestre y año a los códigos 20-23, 30-31 y 50 |
| Calendario de vencimientos | No existe | Fechas límite por estructura y alertas |
| Firmantes por estructura | Una firma por reporte | La Circular exige varios firmantes según la estructura |
| Estructuras solo PDF | No existen | Subir el PDF, firmarlo y llevarlo por el flujo |
| Registros repetidos (1-016) | Hay deduplicación por llave | Falta la regla de "descriptivos iguales con valores distintos" |

## 3. Plan de implementación

### Fase 1: catálogo completo desde los XSD (base de todo)
1. **Importador de XSD** (`regulatory_spec_service.import_from_xsd`). Lee cada `.xsd` y crea o actualiza:
   - la estructura: código, nombre, capítulo, raíz XML, etiqueta de fila y versión del esquema;
   - sus campos: `xml_tag`, orden, tipo (`integer`, `decimal` o `string`) y longitud (`maxLength` o `totalDigits`).
   - No toca etiquetas, obligatoriedad ni dominios que ya haya editado un administrador.
2. **Migración 026:** agrega `xml_root`, `xml_row_tag`, `schema_version`, `xsd_content`, `periodicity`, `deadline_rule`, `signers` (JSONB), `delivery_format` (XML o PDF) y `is_active` a `regulatory_report_structures`.
3. **Carga de los 113 XSD**, ya sea con un comando o subiendo un ZIP desde el Catálogo Regulatorio. Debe permitir recargar cuando la Superintendencia publique otra versión.
4. **Corregir los 4 reportes existentes:** llenar `xml_tag` y agregar el campo que le falta a 2-003A.

**Resultado:** 113 estructuras y 1.063 campos con tipos y longitudes oficiales.

### Fase 2: XML oficial y validación contra el XSD
1. **Reescribir `xml_builder_service.build_xml_tree`** para que produzca `<xml_root>` → `<xml_row_tag>` → `<xml_tag>` en el orden del XSD.
   - Debe incluir siempre todas las etiquetas, formatear los enteros sin decimales y los montos en pesos sin separadores.
2. **Validar contra el XSD antes de firmar** con `lxml.etree.XMLSchema`, que se agrega a requirements.
   - Si falla, el reporte no puede pasar a firma y se muestra el error por fila y campo.
3. **Nombre oficial del archivo** con el código de periodo según la periodicidad:
   - función `period_code(periodicity, period)`;
   - el selector de periodo del Wizard muestra Mes, Trimestre, Semestre o Año según el reporte.
4. **Prueba de regresión:** por cada XSD, generar un XML de ejemplo con datos sintéticos y validarlo.

**Resultado:** el XML de las 113 estructuras pasa el XSD oficial.

### Fase 3: metadatos del PDF (etiquetas, obligatoriedad, tablas, calendario)
1. **Extractor semiautomático del PDF** (`scripts/extract_circular.py`). Por cada estructura saca:
   - etiqueta y descripción de cada campo;
   - si es "Campo Obligatorio";
   - la "Tabla N" que lo valida;
   - del cuadro inicial de cada capítulo: periodicidad, día límite y firmantes.
   - El texto del PDF viene en columnas desordenadas, así que el extractor produce un CSV o JSON para revisión humana. No se carga a ciegas.
2. **Pantalla de revisión en el Catálogo Regulatorio:** muestra la propuesta del extractor al lado de lo cargado y se aprueba campo por campo o por estructura.
3. **Vincular** `domain_category` a las ~335 referencias a tablas.

**Resultado:** cada campo con su nombre legible, si es obligatorio y su tabla de validación; cada estructura con su periodicidad, fecha límite y firmantes.

### Fase 4: tablas de referencia que faltan
1. **Tablas cortas** que se pueden sacar del PDF: 18, 46, 111, 115, 208, 210 y S1-S5.
2. **Catálogos externos grandes:** cargarlos de su fuente oficial con un importador CSV que ya existe en Tablas de Dominio, más un botón "Actualizar".
   - Tabla 2 CIIU Rev. 4 (DANE), Tabla 62 DIVIPOLA (DANE), Tabla 85 Establecimientos educativos (MEN), Tabla 91 Países, Tabla 92 CIUO, Tabla 116 Resguardos y Tabla 117 Pueblos indígenas.
3. **Revisar las 100 tablas ya cargadas** contra el PDF, para detectar diferencias de valores.

**Resultado:** las 116 tablas y S1-S5 disponibles para la validación referencial.

### Fase 5: reglas de validación de la Circular
1. **Nivel 1, estructura y tipo:** sale de las Fases 1 y 2.
2. **Nivel 2, integridad referencial:** el valor debe existir en su tabla. El motor ya existe; con la Fase 3 tendrá cobertura completa.
3. **Nivel 3, reglas de contenido:**
   - registros repetidos según 1-016;
   - campos obligatorios vacíos;
   - montos no negativos donde la descripción lo exige;
   - regla de "0000" para CIIU en pensionados y facultativos;
   - cruces entre estructuras (por ejemplo, que las empresas de 2-002A existan en 2-001A, usando `fk_report_code`);
   - ecuaciones contables del Capítulo III.
   - Se arma un catálogo de reglas configurable por estructura. Las reglas completas de SIMON las publica la Superintendencia en su micrositio, así que se van agregando a medida que salgan.

### Fase 6: proceso y cumplimiento
1. **Plantillas de reporte automáticas** para las 113 estructuras, con su periodicidad, y activación por la Caja.
   - Incluye la marca "no aplica / excepción autorizada" de 1-011.
2. **Calendario de vencimientos:**
   - vista por mes con lo que vence;
   - alertas a 10, 5 y 1 día;
   - estado "extemporáneo" después de las 5 p. m. del día límite (1-010 y 1-012).
3. **Firma por los firmantes que exige cada estructura** (Director, Contador, Revisor Fiscal o Representante Legal): el flujo agrega un paso de firma por cada rol requerido.
4. **Estructuras que se entregan en PDF:** se crean como tipo "documento" que se sube, se firma, pasa por el flujo y se archiva, sin datos tabulares.
5. **Plantilla Excel y Wizard:** salen automáticamente para las 113 estructuras desde el catálogo. La lógica actual ya es genérica.

## 4. Orden sugerido y esfuerzo estimado
| Fase | Depende de | Esfuerzo | Valor |
|---|---|---|---|
| 1 Catálogo desde XSD | — | 1-2 días | Desbloquea todo |
| 2 XML oficial y validación XSD | 1 | 1-2 días | **Crítico**: sin esto, SIMON rechaza los archivos |
| 3 Metadatos del PDF con revisión | 1 | 3-5 días (más revisión funcional) | Validación útil |
| 4 Tablas faltantes | — | 1-2 días (más conseguir los catálogos oficiales) | Validación referencial completa |
| 5 Reglas de contenido | 3, 4 | Continuo | Calidad |
| 6 Proceso y cumplimiento | 1 | 3-4 días | Operación y cumplimiento |

Las Fases 1 y 2 se pueden hacer ya, con datos 100 % oficiales. La Fase 3 requiere que alguien de la Caja valide lo que se extraiga del PDF.

## 5. Decisiones a tomar
1. ¿Qué estructuras aplican a la Caja? Por ejemplo FOVIS, FOSFEC, Ley 115 y FONIÑEZ. Esto define cuáles se activan primero.
2. Código de la Caja ante la Superintendencia (`Cod_Caja`), necesario para el nombre de los archivos.
3. Fuente de los catálogos externos: CIIU, DIVIPOLA, MEN, CIUO, Países, Resguardos y Pueblos indígenas.
4. Quién revisa y aprueba los metadatos extraídos del PDF (Fase 3).
