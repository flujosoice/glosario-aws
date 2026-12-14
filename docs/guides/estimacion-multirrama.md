# Estimación y seguimiento multi-rama

## Objetivo

Permitir que varios colaboradores estimen y registren avance en ramas independientes sin sumar
libros Excel ni perder una fuente oficial. El flujo mantiene tres artefactos separados:

1. **Aportes de estimación:** JSON versionados en cada rama.
2. **Baseline aprobado:** un único `PLAN-ESTIMACION-*-FINAL.xlsx` señalado por `baseline.json`.
3. **Tracking:** el índice AI-DLC que evoluciona en cada rama y alimenta los cortes de avance.

La rama canónica predeterminada es `develop`. Puede cambiarse mediante
`INTELIX_CANONICAL_BRANCH` en CI.

## Estructura versionada

```text
docs/estimacion/
  project-config.json
  roster.json
  estimacion-fases.json
  aportes/
    CAMBIO-142-api-facturacion.json
    CAMBIO-157-pantalla-consulta.json
  baselines/
    baseline.json
    PLAN-ESTIMACION-ABC12345-v2-FINAL.xlsx
```

Los borradores y salidas regenerables permanecen en `.intelix/outputs/estimacion/` y no se
versionan.

## Preparación inicial

Copia desde la skill `intelix-estimacion/references/`:

- `project-config.multirrama.example.json` → `docs/estimacion/project-config.json`;
- `roster.example.json` → `docs/estimacion/roster.json`;
- `estimacion-fases.multirrama.example.json` → `docs/estimacion/estimacion-fases.json`;
- `aporte.example.json` → un archivo con ID único bajo `docs/estimacion/aportes/`.

`project-config.json` fija el código (o `PENDIENTE-APROBACION` mientras siga en inception), nombre, clasificación y rama canónica. `roster.json` define una sola capacidad por persona aunque acumule varios roles; `email` es opcional para compatibilidad, se normaliza a minúsculas y no puede repetirse ignorando mayúsculas. Se recomienda que sea el mismo valor que `git config user.email`. El correo solo identifica a la persona: no se copia a la entrada consolidada ni participa en su hash. `estimacion-fases.json` conserva las fechas
reales de Inception y construcción y las reglas globales de asignación. Antes de activar la
solicitud, reemplaza el marcador por el código oficial.

## Actividades de equipos externos y contacto temprano

El líder de la solicitud o el líder de soluciones debe contactar desde Inception a las áreas que
pueden bloquear el proyecto. Debe enviarles `plantilla-aporte-equipos.xlsx` para que llenen sus tareas
en paralelo, sin esperar al final de la construcción:

- Aplicaciones;
- Base de datos;
- Infraestructura;
- Seguridad;
- Comunicaciones;
- Proveedores.

Cada equipo devuelve un libro con un entregable y sus actividades. El líder ejecuta
`importar_aporte_excel.py`; el importador convierte el libro en un aporte JSON, resuelve responsables
por correo contra `roster.json`, valida IDs y dependencias con `aportes.mjs` y deja el JSON bajo
`docs/estimacion/aportes/`. Ese aporte entra por MR y se regenera el borrador del único plan. El
cliente recibe el compendio actualizado y, cuando lo aprueba, se publica el nuevo `-FINAL`.

La hoja `Resumen` del plan final conserva el apartado **Dependencias Externas de Áreas de Soporte
(Enlace Temprano)** con área, necesidad, contacto, estado y bloqueo. La plantilla Excel agrega una
hoja `Areas de contacto` para que el equipo conozca qué debe entregar y cuándo involucrarse.


Cada rama `feature/*` o `bugfix/*` agrega o revisa un aporte. El aporte identifica un entregable y
sus tareas mediante IDs estables. Las HH declaradas se conservan como esfuerzo base y no se deducen
del texto del commit.

Antes del push:

```bash
node .intelix/scripts/estimacion/aportes.mjs validate --dir docs/estimacion
```

El colaborador también actualiza el tracking del intent AI-DLC activo y versiona ese índice junto
con el código. Un commit de código sin actualización del tracking no produce avance automático.

Para reemplazar un aporte se crea otro `contributionId`, se incrementa `revision` y se declara
`supersedes`. Dos aportes activos para el mismo entregable bloquean la consolidación.

## Consolidación de estimaciones

Desde cualquier checkout que contenga el conjunto que se desea cortar:

```bash
node .intelix/scripts/estimacion/aportes.mjs consolidate --dir docs/estimacion
```

Genera de forma atómica:

```text
.intelix/outputs/estimacion/ENTRADA-CONSOLIDADA-<CODIGO>.json
.intelix/outputs/estimacion/RESUMEN-CONSOLIDADO-<CODIGO>.md
```

La entrada incluye un SHA-256 canónico. El orden del filesystem y los timestamps no participan en
el hash. La consolidación falla ante:

- IDs activos duplicados;
- HH negativas o no numéricas;
- responsables o roles fuera del roster;
- correos con formato inválido o duplicados (sin distinguir mayúsculas);
- dependencias inexistentes o circulares;
- cadenas `supersedes` inexistentes, bifurcadas o con revisión no ascendente.

El generador de `intelix-estimacion` consume la entrada con `--input`. Cuando existe la ruta
predeterminada para el código del proyecto, la usa antes que el tracker o `construccion-menor.json`.
La skill conserva los IDs de tarea en la columna `ID Tracker` del Excel.

## Aprobación y baseline sin ambigüedad

La aprobación nunca consiste en renombrar un archivo manualmente. Primero se genera un borrador y,
tras revisión humana explícita, se ejecuta el generador con `--final`. La validación pre-final
recalcula el borrador y crea:

```text
docs/estimacion/baselines/PLAN-ESTIMACION-<CODIGO>-v<N>-FINAL.xlsx
docs/estimacion/baselines/baseline.json
```

`baseline.json` contiene:

- código y versión;
- nombre exacto del plan;
- commit fuente;
- hash de la entrada consolidada;
- SHA-256 del XLSX;
- fecha de aprobación.

`intelix-seguimiento-plan` e `intelix-consolidado-avance` verifican este manifiesto y usan
exclusivamente el archivo señalado. Para proyectos anteriores existe fallback a las ubicaciones
legacy, pero dos candidatos máximos diferentes se consideran ambiguos y bloquean el seguimiento.

El FINAL y `baseline.json` deben entrar a `develop` mediante revisión. Los jobs de CI producen
artifacts listos para ese MR; no hacen push ni auto-commit a `develop`.

## Tracking y avance por rama

El tracker corre en cada rama. El índice debe estar versionado:

- AI-DLC v1: retirar `tracking/` de `aidlc-docs/.gitignore` en el proyecto real;
- AI-DLC v2: versionar el `tracking/` del intent activo.

No agregues patrones `aidlc*` al `.gitignore` raíz.

El consolidado resuelve la ruta de tracking dentro de cada ref Git. Una rama puede usar un intent
v2 distinto de otra; si tiene varios intents sin cursor versionado, se informa como ambigua. Con
`--strict-branches`, una rama sin tracking válido bloquea el corte.

Antes de un corte local multi-rama, actualiza las referencias remotas:

```bash
git fetch origin --prune
```

Después ejecuta la skill `intelix-consolidado-avance`. El avance oficial siempre procede de
`develop`; las ramas remotas agregan visibilidad de trabajo pendiente de integración.

## Cortes disponibles en GitLab CI

El fragmento administrado incluye:

| Job | Disparador | Resultado |
|---|---|---|
| `validar_aportes_estimacion` | Merge Request con cambios de estimación | Valida la unión con la rama destino |
| `consolidar_estimacion` | Push a `develop`, pipeline web o schedule | JSON canónico y resumen Markdown |
| `generar_borrador_estimacion` | Manual | Borrador XLSX desde el consolidado |
| `aprobar_estimacion_final` | Manual y posterior al borrador | FINAL, `baseline.json` y artifact para MR |
| `consolidar_avance_multirrama` | Push de tracking/baseline, manual o schedule | Corte oficial y consolidado de ramas remotas |

Para schedules, selecciona `develop` y define:

- `INTELIX_SCHEDULE_MODE=estimacion` para consolidar aportes;
- `INTELIX_SCHEDULE_MODE=consolidado` para cortar avance;
- `INTELIX_SCHEDULE_MODE=all` para ambos.

Los jobs XLSX requieren Python 3 y `openpyxl`. Los jobs de validación y consolidación JSON solo
requieren Node.js 24 o posterior.

## Consumo por los colaboradores

Un colaborador no necesita fusionar `develop` después de cada push para consultar el avance global:
el artifact central es la vista oficial. Debe actualizar su rama desde `develop` cuando cambie el
baseline o cuando lo exija la política Git del equipo. Una rama nueva siempre debe partir del
`develop` actualizado para heredar el plan aprobado y su manifiesto.
