# Flujo operativo de un proyecto INTELIX

Esta guía conecta las decisiones de arranque, estimación, desarrollo, actualización y cierre. La
plantilla se aplica tanto a proyectos nuevos como a repositorios existentes y proyectos que ya están
en curso.

## 1. Decide el recorrido antes de ejecutar comandos

| Situación | Dónde ejecutar | Primer paso |
|---|---|---|
| Proyecto nuevo, sin código | Carpeta padre | `intelix-cli init <nombre>` |
| Repositorio existente sin INTELIX | Raíz del repositorio | `intelix-cli adopt --analyze` y luego `adopt --apply` |
| Proyecto ya adoptado | Raíz del repositorio | `intelix-cli status --check` |
| Proyecto ya adoptado que necesita una actualización | Raíz del repositorio | `intelix-cli update --analyze` |
| Proyecto en curso que necesita una skill o estándar nuevo | Rama del proyecto | `update --analyze` y después `update` |

Nunca ejecutes `init`, `adopt` o `update` sobre el clon de `template_base`. El clon es la fuente de
la plantilla; los comandos de adopción y actualización se ejecutan sobre el repositorio del producto.

## 2. Proyecto nuevo

Desde la carpeta padre:

```bash
intelix-cli init mi-proyecto --agents cursor --yes
cd mi-proyecto
intelix-cli status --check
```

En modo interactivo, `init` pregunta el tipo de solución, si el proyecto es nuevo o existente, el
estado de AI-DLC, la infraestructura y los agentes. Para soluciones web también pregunta si el
cliente pertenece al grupo Mayoreo y, cuando corresponde, la empresa del grupo.

Después del arranque:

1. Completar `Product-Definition/`.
2. Ejecutar Gate 0.
3. Confirmar el perfil con `intelix-cli profile --show`.
4. Invocar las skills de objetivos, ficha y estimación.
5. Definir el equipo, el roster y las áreas de soporte.
6. Generar el plan borrador.
7. Enviar el plan al cliente para aprobación.
8. Publicar el plan `-FINAL` y `baseline.json`.

## 3. Repositorio existente

Trabaja siempre en una rama y analiza antes de escribir:

```bash
git switch -c feature/adopcion-intelix
intelix-cli adopt --analyze
intelix-cli adopt --apply --agents cursor --aidlc-agent cursor
intelix-cli status --check
```

`adopt --analyze` es de solo lectura. `adopt --apply` crea snapshot y rollback. Si el repositorio ya
tiene `.intelix/config.json`, no vuelvas a ejecutar `adopt`; usa el procedimiento de actualización.

Durante la adopción, conserva el código, el pipeline propio, los archivos de entorno, la definición
del producto y las personalizaciones del proyecto. Revisa el informe de adopción antes del merge.

## 4. Perfil, stack y estándar aplicable

El perfil del proyecto vive en:

```text
.intelix/project-profile.json
.intelix/applicability-policy.json
```

Consultar:

```bash
intelix-cli profile --show
intelix-cli profile --show --json
```

Corregir explícitamente:

```bash
intelix-cli profile --configure
```

La política separa metodología y seguridad transversal de los perfiles técnicos. Antes de usar una
skill de estándar, determina lo siguiente:

| Caso | Documento o skill principal |
|---|---|
| Web AWS/SAM/React | `docs/estandares/estandares-desarrollo-intelix.md` |
| Web de una empresa del grupo Mayoreo | `docs/estandares/estandares-frontend-mayoreo.md` y `intelix-frontend-mayoreo` |
| Mobile KMP o Android Kotlin | `docs/estandares/estandares-mobile-kmp-intelix.md` y `intelix-mobile-kmp` |
| React Native/Expo | Perfil mobile-rn y controles aplicables al stack detectado |
| Backend, datos u otro stack sin certificador propio | Metodología base, seguridad transversal y revisión humana |
| Base de datos | `README-solucion-base-de-datos.md` y el estándar según la naturaleza de los datos |

El estándar frontend Mayoreo solo aplica cuando `technicalProfiles.frontendMayoreo` vale
`applicable`. No se aplica a otra empresa ni a un proyecto móvil por analogía.

## 5. Equipo, roster y áreas de soporte

Antes de estimar, registra por persona:

- nombre;
- correo, preferiblemente el mismo de `git config user.email`;
- roles;
- dedicación;
- fecha de inicio;
- si ejecuta desarrollo;
- alcance global o por entregables.

El roster canónico vive en:

```text
docs/estimacion/roster.json
```

El correo es opcional para proyectos existentes, pero debe completarse en proyectos nuevos. Se
normaliza a minúsculas y no puede repetirse. El correo identifica a la persona para `mis-tareas`, pero
no aparece en aportes consolidados, informes ni archivos de salida.

### Contacto temprano

El líder de la solicitud o el líder de soluciones debe contactar desde Inception a las áreas que
pueden bloquear el cronograma. No se espera hasta el final de la construcción.

Los equipos contribuyentes reciben la plantilla:

```text
<skill intelix-estimacion>/references/plantilla-aporte-equipos.xlsx
```

Destinatarios:

- Aplicaciones;
- Base de datos;
- Infraestructura;
- Seguridad;
- Comunicaciones;
- Proveedores.

La plantilla tiene hojas `Instrucciones`, `Aporte`, `Actividades` y `Areas de contacto`. Cada equipo
llena sus tareas en paralelo al desarrollo y devuelve el libro al líder. La plantilla no reemplaza el
plan final ni se fusiona directamente con otros XLSX.

## 6. Aportes e importación de actividades

Un aporte representa un entregable y sus tareas. Los IDs existentes no cambian. Las tareas nuevas
reciben IDs estables y una gestión de cambio usa un `contributionId` nuevo, `revision` mayor y
`supersedes` cuando corresponda.

Importar un libro recibido de un equipo:

```bash
python .kiro/skills/intelix-estimacion/scripts/importar_aporte_excel.py \
  --input docs/estimacion/entradas/BD-001.xlsx \
  --dir docs/estimacion
```

La ruta de la skill cambia según el agente instalado. El script:

1. Lee el entregable y las actividades.
2. Resuelve `Responsable (correo)` contra `roster.json`.
3. Conserva o genera los IDs de tareas.
4. Crea `docs/estimacion/aportes/<contributionId>.json`.
5. Ejecuta el validador central de aportes.
6. Rechaza correo desconocido, HH inválidas, roles desconocidos, IDs repetidos y dependencias inválidas.

Validar manualmente los aportes:

```bash
node .intelix/scripts/estimacion/aportes.mjs validate --dir docs/estimacion
```

El aporte entra por Merge Request. Después de integrar los aportes, se regenera el borrador del plan
único. No se edita el `-FINAL` ya aprobado.

## 7. Plan único y aprobación del cliente

El plan completo puede recibir actividades del equipo de desarrollo, Base de Datos, Infraestructura,
Seguridad, Comunicaciones y Proveedores. Todos los aportes terminan en un solo plan.

Flujo:

```text
aportes JSON
    ↓
entrada consolidada
    ↓
plan borrador XLSX
    ↓
revisión de equipos y cliente
    ↓
validación pre-final
    ↓
PLAN-ESTIMACION-*-FINAL.xlsx + baseline.json
```

Generar la entrada consolidada:

```bash
node .intelix/scripts/estimacion/aportes.mjs consolidate --dir docs/estimacion
```

Generar un borrador:

```bash
python .kiro/skills/intelix-estimacion/scripts/generate_estimacion_v3.py \
  --input .intelix/outputs/estimacion/ENTRADA-CONSOLIDADA-<CODIGO>.json
```

El borrador se comparte con el cliente. Solo después de su aprobación se ejecuta:

```bash
python .kiro/skills/intelix-estimacion/scripts/generate_estimacion_v3.py --final
```

El resultado aprobado se versiona mediante Merge Request:

```text
docs/estimacion/baselines/baseline.json
docs/estimacion/baselines/PLAN-ESTIMACION-<CODIGO>-v<N>-FINAL.xlsx
```

Una entrega posterior o un cambio de alcance genera una nueva versión del plan. Los IDs existentes
se conservan; las nuevas actividades reciben IDs nuevos.

## 8. Desarrollo y seguimiento diario

Cada colaborador trabaja en su rama y actualiza el tracking del layout AI-DLC activo. El índice debe
viajar por Git si se necesita consolidar varias ramas.

Para consultar las tareas propias:

```bash
intelix-cli mis-tareas
intelix-cli mis-tareas --persona <id-del-roster>
```

`mis-tareas` lee el plan FINAL, cruza por `ID Tracker` y genera Markdown y Excel en:

```text
.intelix/outputs/mis-tareas/
```

El colaborador sin repositorio puede recibir el reporte generado con `--persona`. Si un equipo de
soporte no hace commits, el líder de soluciones o el líder del proyecto registra su avance en el
tracking. Mientras no exista registro, la tarea aparece como `Sin tracking`.

## 9. Consolidado, bloqueos y atrasos

Antes de un corte:

```bash
git fetch origin --prune
python .kiro/skills/intelix-consolidado-avance/generar_consolidado.py --strict-branches
```

El consolidado separa:

- **Avance oficial:** estado integrado en `develop`.
- **Avance consolidado:** estado más avanzado encontrado en ramas remotas.
- **Tareas bloqueadas:** tienen una predecesora no `✅` ni `⏭️`.
- **Tareas atrasadas sin bloqueo:** el fin planificado ya pasó y la tarea no está completada.

Una tarea bloqueada y atrasada aparece en bloqueadas, con la marca de atraso. Los estados `🟡` y `🔧`
siguen bloqueando dependientes aunque tengan peso de 90% en las métricas.

Las salidas se generan en:

```text
.intelix/outputs/consolidado_avance/CONSOLIDADO-AVANCE.md
.intelix/outputs/consolidado_avance/consolidado-avance.html
```

## 10. Actualizar un proyecto ya existente

La actualización de la plantilla no se hace copiando carpetas desde `template_base`.

Ejecuta desde una rama del proyecto:

```bash
git switch -c chore/actualizar-intelix
intelix-cli update --analyze
```

Revisa el informe, la versión efectiva, el lock, el agente, el AI-DLC y el alcance de la actualización.
Después aplica el cambio:

```bash
intelix-cli update
```

Si solo quieres actualizar skills, documentación, reglas y overlays sin modificar AI-DLC:

```bash
intelix-cli update --template-only
```

Después:

1. Revisa el diff.
2. Revisa archivos `.intelix-new`.
3. Resuelve con `intelix-cli managed-files --status`.
4. Conserva el código y el CI propios del proyecto.
5. Ejecuta `intelix-cli status --check`.
6. Ejecuta las pruebas relacionadas con las capacidades actualizadas.
7. Abre un Merge Request.

## 11. Cierre y certificación

Al terminar el desarrollo, ejecutar `intelix-certificacion` con exposición y destino explícitos:

```bash
node scripts/verificacion/analizador.js \
  --proyecto . \
  --exposicion corporativa \
  --alcance estandares \
  --formato json,md,html
```

Usa `--exposicion publica` para una aplicación expuesta a Internet y `--alcance completo` para una
promoción a producción. La certificación no sustituye la revisión especializada de Seguridad, Base
de Datos o Infraestructura.
