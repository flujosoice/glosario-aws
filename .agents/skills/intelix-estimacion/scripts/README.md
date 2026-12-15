# Scripts de referencia — Skill de Estimación

Copia autocontenida del generador de estimaciones y su plantilla de fases, para
poder **recrear la estimación fácilmente** en este u otro proyecto AI-DLC.

## Archivos

| Archivo | Qué es |
|---|---|
| `generate_estimacion_v3.py` | Generador de referencia: identidad única por persona, roles múltiples, fecha y alcance de participación, asignación por entregable o tarea, dependencias, calendarios y verificación humana. |
| `test_generate_estimacion_v3.py` | Pruebas de porcentajes, fechas, roles, capacidad compartida, calendarios, dependencias, paralelismo y exclusividad. |
| `estimacion-fases.example.json` | Plantilla de fases, participantes, roles, disponibilidad, alcance y responsables funcionales. |
| `plantilla-aporte-equipos.xlsx` | Libro que se envía desde el inicio a Aplicaciones, Base de datos, Infraestructura, Seguridad, Comunicaciones y Proveedores para que entreguen sus actividades. |
| `importar_aporte_excel.py` | Convierte la plantilla de un equipo en aporte JSON, resuelve responsables por correo y ejecuta la validación central. |
| `test_importar_aporte_excel.py` | Pruebas del importador, IDs, responsables y errores de correo. |
| `project-config.example.json` | Plantilla de la config central del proyecto (`code`, `name`, `leader`, `country`). Compartida por estimación, seguimiento y task-tracker. |

## Redacción de tareas

Cada tarea debe usar un verbo en infinitivo y explicar acción, objeto y resultado esperado en
lenguaje natural profesional. Puede mencionar una tecnología, pero debe explicar para qué se usa.
No escribir preguntas ni decisiones abiertas (`por definir`, `por confirmar`, `a decidir`, etc.) en
el plan. Esas decisiones se cierran en definición/Inception antes de repartir tareas. El generador
rechaza nombres de tareas con esos patrones para evitar trasladar preguntas al colaborador.

## Cómo recrear la estimación en un proyecto

1. Copia el generador, el corrector, sus pruebas y las configuraciones a la carpeta de scripts del proyecto:
   ```
   cp generate_estimacion_v3.py            <proyecto>/docs/scripts/
   cp corrector_ortografico.py              <proyecto>/docs/scripts/
   cp test_generate_estimacion_v3.py        <proyecto>/docs/scripts/
   cp test_corrector_ortografico.py          <proyecto>/docs/scripts/
   cp estimacion-fases.example.json          <proyecto>/docs/scripts/estimacion-fases.json
   cp project-config.example.json            <proyecto>/docs/scripts/project-config.json
   ```

   En proyectos multi-rama se prefieren los archivos versionados de
   `docs/estimacion/` descritos en `docs/guides/estimacion-multirrama.md`. Cuando existen,
   el generador usa `docs/estimacion/project-config.json`, `roster.json` y
   `estimacion-fases.json` antes que las copias legacy junto al script.

2. El generador localiza la raíz con el resolvedor compartido AI-DLC:
   - Resuelve `aidlc-state.md` desde el registro AI-DLC activo (v1 o v2) y lee `Start Date`.
   - Prefiere `docs/estimacion/project-config.json`, `roster.json` y
     `estimacion-fases.json`; conserva los JSON junto al script como fallback legacy.
   - Escribe borradores en `<raíz>/.intelix/outputs/estimacion/` y publica el FINAL aprobado en
     `<raíz>/docs/estimacion/baselines/`, incluso si se invoca desde otro directorio.

   La copia manual puede vivir en `docs/scripts/`; las copias instaladas en el harness de cada
   agente usan el mismo contrato de raíz y fuentes centrales.

3. Completa `project-config.json` con `name`, `leader`, `country` y `clasificacion`. El campo `code` es opcional durante la incepción; si queda vacío, el generador usa `PENDIENTE-APROBACION` hasta que se reemplace por el código oficial. El generador no requiere modificar constantes de identidad ni WBS dentro del script. La construcción procede, en orden, de la entrada consolidada multi-rama, del tracker activo o de `construccion-menor.json`.

4. Completa `estimacion-fases.json`:
   - `inception_fin_real`: `null` mientras inception siga en curso → estimación
     **APROXIMADA**. Con fecha → habilita la fase de construcción.
   - `construccion_inicio_real` y `personas` se completan al cerrar inception.
     Cada persona declara `roles`, dedicación, fecha de inicio, si desarrolla y
     alcance global o por entregables. En Intermedio/Mayor se pregunta primero si existe
     `lider_soluciones`; ese rol es administrativo y siempre `ejecuta_desarrollo: false`.
     Luego se registra el Responsable, su respuesta explícita sobre desarrollo y los
     Colaboradores. En Menor se registran directamente Responsable y Colaboradores.
     Si el Responsable no desarrolla, debe existir al menos un Colaborador técnico.
     `lider_solicitud` y `responsable_solicitud` siguen aceptados como formato compatible. Si faltan datos obligatorios con el fin
     de inception marcado, el script **se detiene y los solicita**.
     `dependencias` indica qué entregable espera a otro. `modo_asignacion`
     acepta `por_entregable` o `por_tarea`. `roles_por_tarea` restringe
     actividades concretas a roles habilitados. `responsables_funcionales`
     documenta a quién consultar reglas de negocio, sin sumarlo a la capacidad.
     La persona con alcance por entregables solo recibe esa ventana;
     `exclusivo` decide si el pozo general puede apoyarla.

   Una persona con varios roles conserva una sola dedicación y un solo cursor.
   El bloque transversal calcula las reuniones antes del cronograma: Menor usa por defecto 1 HH
   divisible; Intermedio/Mayor usa 30 minutos por semana hasta `qa_inicio_real` (o la cantidad
   de semanas declarada). `reuniones_por_semana: 2` duplica la cadencia. También agrega revisión
   concisa de documentación técnica y de gestión. Las tareas de coordinación y documentación
   consumen capacidad; si el Responsable también programa, ambas responsabilidades comparten su disponibilidad.

   La dedicación acepta `0.8`, `80` o `"80%"`. Las fechas aceptan ISO o
   `DD/MM/AAAA`, aunque los JSON deben persistirlas en ISO. Venezuela carga
   feriados nacionales; otro país requiere `holidays` en `project-config.json`.

5. Cuando el plan identifique trabajo de otras áreas, entrega `references/plantilla-aporte-equipos.xlsx` al equipo desde el inicio. El equipo completa `Aporte` y `Actividades` en paralelo al desarrollo. Importa el libro desde la raíz del proyecto:
   ```
   python .kiro/skills/intelix-estimacion/scripts/importar_aporte_excel.py \
     --input docs/estimacion/entradas/BD-001.xlsx \
     --dir docs/estimacion
   ```
   El importador genera un aporte JSON, resuelve cada responsable por correo contra `roster.json`,
   conserva o genera IDs estables y ejecuta `aportes.mjs validate`. El aporte se incorpora por MR y
   luego se regenera el borrador del único plan antes de entregarlo al cliente.

6. Ejecuta:
   ```
   python docs/scripts/generate_estimacion_v3.py                         # borrador (auto vN)
   python docs/scripts/generate_estimacion_v3.py --input <consolidado>   # borrador multi-rama
   python docs/scripts/generate_estimacion_v3.py --final                 # valida y publica -FINAL
   ```
   `--final` lee el último borrador, detecta cambios manuales por `ID Jerarquico`,
   recalcula fechas con calendario/dedicación/predecesoras, corrige los totales y
   solo guarda el definitivo si no encuentra errores estructurales. Además publica el plan
   aprobado y `baseline.json` en `docs/estimacion/baselines/`; no se renombra manualmente.

6. Ejecuta las pruebas de la skill:
   ```
   python -m unittest docs/scripts/test_generate_estimacion_v3.py -v
   ```

## Dependencias

- Python 3.9+
- `openpyxl` (`pip install -r <skill>/requirements.txt`)

## Notas de calibración

Las HH de generación (`GEN_HH`, `SUP_HH`, `REWORK_FACTOR`) están calibradas con
datos reales del task-tracker de este proyecto y son **provisionales**.

La **latencia de verificación humana** (modelo v11) es una magnitud de
**calendario independiente del esfuerzo**: la tarea de verificación tiene 0 HH
de generación, 0 HH de supervisión, recurso vacío y solo consume tiempo. Se
resuelve por **calibración híbrida** (`VERIF_CONFIG`,
`resolver_latencia_verificacion()`):

- **fallback 12 h** mientras haya **menos de 3 muestras válidas**;
- **mediana** de las duraciones reales de las filas `VER-*` finalizadas del
  tracker desde 3 muestras válidas.

Se aplica a **todos los entregables salvo** Certificación Técnica Integral,
Acompañamiento a la certificación funcional, Implementación, Estabilización y
Acta de Cierre (`VERIF_EXCLUIDOS`). Recalibrar con las duraciones reales de
`INDICE-PROGRESO.md` del registro AI-DLC activo a medida que se verifiquen más unidades.
Ver la sección "Modelo v3" en `../SKILL.md`.
