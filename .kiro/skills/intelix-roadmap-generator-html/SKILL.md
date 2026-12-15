---
name: intelix-roadmap-generator-html
description: >-
  Genera un Roadmap de proyecto en HTML interactivo y responsive (línea de tiempo
  horizontal) a partir del plan de trabajo en Excel, mostrando entregables, fechas,
  porcentaje de avance y estado. Usar cuando el usuario pida generar, crear o exportar
  un roadmap, una hoja de ruta, un cronograma visual o una línea de tiempo del proyecto
  en HTML a partir del plan de trabajo o del Excel de estimación.
---

# Skill: Generador de Roadmap de Proyecto en HTML

**Roadmap Generator HTML** genera un HTML autocontenido (sin recursos externos) con una línea de tiempo horizontal a partir del plan de trabajo en Excel. Python calcula toda la geometría: las tarjetas no se solapan, no se cortan en los bordes y el contenedor se ajusta a los carriles usados.

## Cumplimiento de Directivas INTELIX

- **Seguridad Baseline:** validación de entradas, escape de HTML en todo dato del proyecto, modal rellenado con `textContent`, validación de rutas (`validate_file_path`: rechaza rutas absolutas y `..`).
- **DevSecOps:** dependencias fijadas en `requirements.txt` (pandas, openpyxl, Jinja2 y MarkupSafe).
- **Salida determinista:** la misma entrada produce el mismo HTML.

## Uso

```bash
# Generar el roadmap desde un Excel (la carpeta de salida usa el nombre dinámico)
python generate_roadmap.py --input plan_trabajo.xlsx --output output/

# Con archivo de configuración JSON (ruta relativa)
python generate_roadmap.py --input plan_trabajo.xlsx --config config.json --output roadmap.html

# Información de diagnóstico
python generate_roadmap.py --input plan_trabajo.xlsx --debug
```

Las rutas deben ser relativas: una ruta absoluta se rechaza con un mensaje de error y código de salida distinto de cero.

El script solo acepta `--input`, `--output`, `--config` y `--debug`. El rango del eje sale de las fechas del Excel y, de forma opcional, de `timeline_start` y `timeline_end` de la configuración.

## Ejemplos neutros

`config.example.json` y `config.roadmap.json` usan datos ficticios (código `EJEMPLO`, título «Proyecto de ejemplo»). Con `input.example.xlsx` y `config.roadmap.json` se genera `Roadmap_EJEMPLO_Proyecto-de-ejemplo_<fecha>.html` con 11 hitos.

## Consola segura

Los programas configuran la consola con `errors="replace"`, no imprimen emojis y muestran la URL del archivo con `file:///`. Funcionan en consolas cp1252, cp850 o ASCII. Las advertencias se muestran en la consola y en la sección «Advertencias del generador» del HTML; solo nombran la clave de configuración o el campo y el estado, nunca otro contenido del Excel.

## Entradas Esperadas

### 1. Archivo Excel (`PLAN-ESTIMACION-*.xlsx`)

Estructura mínima requerida:

| Entregable | Fecha Inicio | Fecha Fin | % Avance | Estado | Responsable |
|------------|--------------|-----------|----------|--------|-------------|
| ENT-001    | 2024-01-01   | 2024-01-15| 100      | Finalizada | Team A |
| ENT-002    | 2024-01-16   | 2024-02-15| 75       | En Progreso | Team B |
| ENT-003    | 2024-02-16   | 2024-03-31| 0        | Sin Iniciar | Team C |

### 2. Archivo de configuración JSON (opcional)

Todas las claves son opcionales. Las claves cuyo nombre empieza por `_` se tratan como notas y se ignoran.

```json
{
  "project_title": "Roadmap del proyecto",
  "project_code": "EJEMPLO",
  "company_name": "Beconsult INTELIX",
  "flag_milestone": "Acta de Cierre",
  "timeline_start": "2024-01-01",
  "timeline_end": "2024-12-31",
  "show_legend": true,
  "show_risk_section": true,
  "colors": {
    "timeline_base": "#00bdcf",
    "progress_bar": "#2b6cb0",
    "completed": "#28a745",
    "in_progress": "#17a2b8",
    "not_started": "#64748b",
    "closing_zone": "#34d399",
    "risk_high": "#dc3545",
    "risk_medium": "#f59e0b",
    "risk_low": "#28a745"
  },
  "layout": {
    "card_min_gap_px": 16,
    "max_lanes_per_side": 3,
    "name_max_lines": 3,
    "group_close_milestones": false,
    "max_track_px": 12000
  },
  "milestone_settings": {
    "max_name_length": 40
  }
}
```

| Clave | Por defecto | Efecto |
|-------|-------------|--------|
| `project_title`, `project_code`, `company_name` | «RoadMap del Proyecto», vacío, «Beconsult INTELIX» | Encabezado y nombre del archivo (`Roadmap_<código>_<título>_<fecha>.html`). |
| `flag_milestone` | vacío | Nombre del entregable de cierre (por ejemplo «Acta de Cierre»): se muestra como bandera, se ancla junto al último entregable y nunca se agrupa. |
| `timeline_start`, `timeline_end` | fechas del Excel | Solo amplían el eje; nunca lo acortan. Formatos `AAAA-MM-DD` o `DD/MM/AAAA`. |
| `show_legend`, `show_risk_section` | `true` | Muestran u ocultan la leyenda y los «Puntos de atención». |
| `colors.*` | paleta INTELIX | Colores `#RRGGBB` de la línea, la barra de avance y los riesgos; `completed`, `in_progress` y `not_started` fijan el color de los tres estados originales. |
| `layout.card_min_gap_px` | 16 (8 a 64) | Separación mínima entre tarjetas, conectores y etiquetas. |
| `layout.max_lanes_per_side` | 3 (1 a 6) | Carriles máximos por lado del eje. |
| `layout.name_max_lines` | 3 (1 a 6) | Líneas del nombre antes de la elipsis. |
| `layout.group_close_milestones` | `false` | Con `true` también se agrupan hitos cercanos, no solo los de la misma fecha. |
| `layout.max_track_px` | 12000 (2000 a 30000) | Ancho máximo del track (ver «Colocación sin solapes»). |
| `milestone_settings.max_name_length` | sin límite (8 a 200) | Recorta el nombre visible de la tarjeta con «…»; el nombre completo queda en el atributo `title` y en el modal. |
| `states` | catálogo por defecto | Ver «Catálogo de estados». |

**Validación.** Un número fuera de rango se acota al límite con una advertencia. Un valor de tipo incorrecto se reemplaza por el valor por defecto con una advertencia. Una clave desconocida, como `timeline_settings`, se ignora con una advertencia: no se honra en silencio. `milestone_alternation` está obsoleta: ya no se lee y se avisa. Un JSON ilegible usa todos los valores por defecto con una advertencia. La configuración del usuario se fusiona en profundidad con los valores por defecto: una sección parcial (`layout`, `colors` o `states`) conserva el resto de sus valores.

### 3. Lógica de fechas

Todos los entregables se posicionan y muestran por su **Fecha Inicio** (planificada). La información complementaria varía según el estado:

| Estado | Tarjeta | Modal |
|--------|---------|-------|
| **Finalizada** | Fecha inicio → Fecha fin | Inicio Planificado + Fecha Fin Real |
| **En Progreso** | Fecha inicio | Inicio Planificado + Inicio Real |
| **Sin Iniciar** | Fecha inicio | Inicio Planificado |

La columna `Fecha Fin` del Excel es opcional y solo se usa para entregables finalizados.

### 4. Catálogo de estados

La columna `Estado` es opcional. Cada estado tiene un icono de texto plano, un color y una etiqueta de texto: nunca se distingue solo por color. La leyenda, los contadores, las etiquetas y el modal se generan desde este catálogo.

| Estado | Icono | Color | Pendiente | Atención |
|--------|-------|-------|-----------|----------|
| Finalizada | ✓ | `#28a745` | no | no |
| En Progreso | ⚙ | `#17a2b8` | sí | no |
| Sin Iniciar | ● | `#64748b` | sí | no |
| Bloqueado | ✕ | `#dc3545` | sí | sí |
| En Pausa | ❚❚ (alternativa `Ⅱ`) | `#d97706` | sí | sí |
| Sin clasificar | ? | `#6b7280` | sí | sí |

**Cómo se resuelve el estado de cada hito**

- Con columna `Estado`: se compara el texto, sin distinguir mayúsculas, acentos ni espacios repetidos, con el nombre y los sinónimos de cada estado (por ejemplo `completada`, `en curso`, `pendiente`, `bloqueada`).
- Marcas del tracker en esa columna: ✅ Finalizada; 🔄 y 🟡 En Progreso; 🔧 En Progreso con advertencia; ⬜ Sin Iniciar; ⏭ excluye el hito.
- Celda vacía o sin columna `Estado`: se deriva del avance (0 % Sin Iniciar, 1 a 99 % En Progreso, 100 % Finalizada).
- Valor desconocido: se muestra como **Sin clasificar** y se advierte en la consola y en el HTML. Nunca se convierte en Sin Iniciar.
- Bloqueado y En Pausa solo se obtienen de la columna `Estado`, nunca de marcas ni del avance. Los estados con `attention` (Bloqueado, En Pausa, Sin clasificar) se agregan solos a «Puntos de atención».

**Clave `states` (opcional)**

Cada clave del objeto es el identificador del estado (minúsculas, dígitos y guiones: `finalizada`, `en-progreso`, `sin-iniciar`, `bloqueado`, `en-pausa`, `sin-clasificar`). Una definición parcial se fusiona con la de por defecto sin perder estados; los sinónimos se suman. Una clave nueva crea un estado adicional.

```json
{
  "states": {
    "en-pausa": { "color": "#b45309", "synonyms": ["en espera"] },
    "bloqueado": { "icon": "✕", "attention": true }
  }
}
```

Campos: `name`, `synonyms` (lista de textos), `icon` (glifo corto de texto plano; a los glifos con variante emoji se les añade el selector de texto U+FE0E), `icon_alt`, `color` (`#RRGGBB`), `priority` (entero; menor domina), `counts_as_pending` y `attention` (booleanos).

Un color que no sea `#RRGGBB` se reemplaza por el valor por defecto con una advertencia; si el contraste del glifo blanco sobre el color es menor que 3:1 (WCAG 1.4.11), se advierte con el estado y el valor calculado; un campo con tipo incorrecto usa el valor por defecto con una advertencia.

## Colocación sin solapes

Python calcula el lado (sobre o bajo el eje), el carril y el rectángulo de cada tarjeta, conector y etiqueta de fecha con el método del primer ajuste. Ningún par de rectángulos del mismo lado se acerca a menos de `layout.card_min_gap_px`, y la primera y la última tarjeta quedan dentro del track con margen. La altura del contenedor sigue a los carriles usados. Todas las tarjetas miden lo mismo (186 × 168 px); el nombre se limita a `layout.name_max_lines` líneas con elipsis y el nombre completo está en `title` y en el modal.

### Tarjeta compuesta y agrupación

- Los hitos con la **misma fecha** de inicio forman por defecto una **tarjeta compuesta**: el título es «N entregables», debajo va el nombre del primer entregable y una línea de conteo por estado («2 entregables · 1 bloqueado»). El modal lista cada entregable con su icono y estado.
- El estado de la tarjeta compuesta es Bloqueado si alguno lo está; si no, En Pausa; Finalizada si todos lo están; Sin Iniciar si todos lo están; en otro caso En Progreso. El avance se pondera por HH si todos las tienen, y si no es el promedio.
- Con `layout.group_close_milestones` en `true` también se agrupan los hitos cuya distancia es menor que el ancho de tarjeta más la separación.
- El hito de cierre (`flag_milestone`) nunca se agrupa.

### Ensanchar antes de apilar y `max_track_px`

Cuando una tarjeta no cabe, el generador **ensancha el track** (hasta `layout.max_track_px`) antes de abrir un carril mayor que 2 en un lado. Solo si ensanchar no lo resuelve usa el carril 3 o superior, hasta `layout.max_lanes_per_side`.

El compromiso: un track más ancho se recorre con scroll horizontal, y uno más estrecho necesita más carriles y un contenedor más alto. Si se agota `max_track_px`, el generador agrega un carril adicional y una advertencia, y no omite ni superpone ningún hito. Para reducir el alto, suba `layout.max_track_px`; para reducir el ancho, suba `layout.max_lanes_per_side`.

## Impresión

La hoja de estilos de impresión (`@media print`) reduce el roadmap para que el track quepa en el ancho de la página:

- **A4 horizontal:** la plantilla declara `@page { size: A4 landscape; margin: 10mm; }`, lo que deja unos 1.047 px de ancho imprimible. Chrome y Edge respetan ese tamaño y ocultan la opción de orientación del diálogo de impresión, así que el roadmap sale siempre en horizontal. Para imprimir en vertical (unos 718 px de ancho), quite esa regla `@page` del HTML generado; el ajuste funciona igual.
- Un script en línea (sin recursos externos, solo `textContent`) calcula la escala como ancho imprimible real ÷ ancho del track y la aplica con CSS `zoom` al `.timeline-track`. No supone ninguna orientación fija. En pantalla no cambia nada.
- Ejemplo: un roadmap de 14 hitos con track de 1.546 px se imprime a escala 0,667 en A4 horizontal (el máximo posible con márgenes de 10 mm es 1.047 ÷ 1.546 ≈ 0,68) y a 0,5 en A4 vertical.
- **Escala mínima de legibilidad: 0,5 (50 %)** (`PRINT_MIN_SCALE` en `assets/roadmap-template.html`). Por debajo, el texto de 11 px queda en unos 5 pt y deja de leerse.
- **Límite:** si el track necesita una escala menor que 0,5, se imprime a 0,5, se marca el track con `data-print-fit="min"`, se muestra sobre el cronograma el aviso «Escala mínima de impresión alcanzada…» y se emite un `console.warn`. Parte del cronograma puede quedar fuera de la página: mantenga la hoja horizontal (A4 horizontal admite unos 1.047 px de track a escala 1,0 con márgenes de 10 mm) o use un papel más ancho. Si cabe, el track lleva `data-print-fit="ok"` y `data-print-scale` con la escala usada.
- Los estados se distinguen por **icono y texto**: en papel el rótulo del estado (el tooltip de pantalla) queda visible junto al icono, y los colores se imprimen tal cual (`print-color-adjust: exact`).
- Las pruebas de navegador (`npm run test:roadmap-browser`) miden A4 vertical y horizontal. Requieren Chrome o Edge (`CHROME_PATH`); sin navegador se omiten con advertencia, y `ROADMAP_BROWSER_REQUIRED=1` convierte la omisión en fallo.
## Estructura de Archivos

```
intelix-roadmap-generator-html/
├── SKILL.md                    # Este archivo
├── README.md                   # Guía rápida
├── generate_roadmap.py         # Generador (validación de configuración, estados, render)
├── layout.py                   # Cálculo de geometría (puro, sin E/S)
├── generate_example_excel.py   # Genera input.example.xlsx
├── requirements.txt            # Dependencias Python fijadas
├── config.example.json         # Configuración de ejemplo (solo claves reales)
├── config.roadmap.json         # Configuración mínima de ejemplo
├── input.example.xlsx          # Excel de ejemplo
└── assets/
    ├── logo-intelix.svg
    ├── logointelix-sin-fondo.png
    └── roadmap-template.html   # Plantilla Jinja2
```

## Dependencias

Fijadas en `requirements.txt`: `pandas`, `openpyxl` (lectura de `.xlsx`), `Jinja2` y `MarkupSafe` (plantilla con autoescape). El generador no usa otras bibliotecas.

## Validaciones de seguridad

1. **Sanitización de datos:** escape de caracteres especiales en títulos y descripciones; el modal usa `textContent`.
2. **Validación de fechas:** formatos ISO 8601, `DD/MM/AAAA` o `DD-MM-AAAA`.
3. **Validación de porcentajes:** 0 a 100 %.
4. **Validación de estados:** solo nombres y sinónimos del catálogo; los demás se muestran como Sin clasificar con advertencia.
5. **Validación de rutas:** rutas relativas, sin `..`.
6. **Validación de configuración:** rangos, tipos y claves desconocidas con advertencia; colores solo `#RRGGBB`.

## Solución de problemas

1. **«Formato Excel inválido»:** verificar los nombres de las columnas.
2. **Fechas fuera del eje:** ajustar `timeline_start` y `timeline_end`.
3. **Logo no encontrado:** verificar la carpeta `assets/`.
4. **Advertencias de configuración:** corregir la clave que nombra el mensaje; el generador sigue con el valor por defecto.

Para ver más detalle: `python generate_roadmap.py --debug --input plan.xlsx`.

## Mantenimiento

Pendiente: integración con APIs de GitLab y GitHub, alertas automáticas por retrasos e integración con Microsoft Project.

**Nota:** cambios que afecten la seguridad o la estructura requieren revisión del agente DevSecOps.
