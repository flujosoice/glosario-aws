# Primeros pasos con INTELIX CLI

Esta guia es el punto de entrada para un equipo que recibe un proyecto con la plantilla INTELIX.

> **La plantilla es una guia preventiva.** Ayuda a mitigar errores desde el inicio, pero no reemplaza
> la certificacion de los equipos Intelix de Seguridad, Base de Datos e Infraestructura. Al finalizar
> el desarrollo se debe ejecutar `intelix-certificacion` para generar el informe y determinar si el
> proyecto es apto para QA o produccion.
>
> No copies la carpeta de la plantilla (`template_base` para internos o `intelix-cli` para externos) a mano ni pidas a una IA que reconstruya la plantilla o genere skills
> derivadas. El asistente o wizard se llama `intelix-cli` para todos. Las mejoras generales se hacen en el repositorio base (`template_base` o `intelix-cli`),
> se revisan y se distribuyen mediante un release.

## Herramientas necesarias

| Herramienta | Version | Uso |
| --- | --- | --- |
| Node.js | >= 24.0 | Ejecutar `intelix-cli` y sus utilidades |
| Python | >= 3.15 | Skills de matrices, estimacion y conversiones |
| Bun | Ultima disponible | Requerido por AI-DLC |
| Git | Version aprobada por el equipo | Ramas, commits y Merge Requests |

Verifica el entorno:

```bash
node --version
python --version
bun --version
git --version
intelix-cli --help
```

## Elige el recorrido

| Situacion | Ejecuta desde | Primer comando |
| --- | --- | --- |
| Proyecto nuevo sin codigo | Carpeta padre | `intelix-cli init mi-proyecto --agents cursor --yes` |
| Repositorio existente sin INTELIX | Raiz del repositorio | `intelix-cli adopt --analyze` |
| Proyecto ya configurado | Raiz del repositorio | `intelix-cli status` |

## Proyecto nuevo

Ejecuta desde la carpeta padre del proyecto. No ejecutes `init` dentro de la carpeta del CLI:
`template_base` es el repositorio interno de Intelix y `intelix-cli` es el repositorio entregado a equipos
externos; el asistente o paquete lleva el mismo nombre `intelix-cli` en ambos casos.

```bash
cd C:/proyectos
intelix-cli init mi-proyecto --agents cursor --yes
cd mi-proyecto
intelix-cli status --check
```

El comando crea la estructura del proyecto y distribuye AI-DLC, skills, reglas, estándares,
documentación y CI. Elige el agente aprobado por el equipo. AI-DLC se instala en un solo agente.

## Proyecto existente

Trabaja sobre una rama y analiza antes de escribir:

```bash
cd mi-proyecto-existente
git switch -c feature/adopcion-intelix
intelix-cli adopt --analyze
```

Si el análisis no tiene bloqueantes, aplica la adopción:

```bash
intelix-cli adopt --apply --agents cursor --aidlc-agent cursor
intelix-cli status --check
```

`adopt --analyze` no modifica archivos. `adopt --apply` crea snapshot y rollback. Si el repositorio
ya tiene `.intelix/config.json`, usa `update`, no vuelvas a ejecutar `adopt`:

```bash
intelix-cli update --analyze
intelix-cli update
```

## Actualizar un proyecto configurado

Para actualizar el contenido de la plantilla de forma explícita:

```bash
intelix-cli update --analyze
intelix-cli update --template-only
```

Revisa el diff y cualquier archivo `.intelix-new` antes del Merge Request.

## Cierre y certificación

Al terminar el desarrollo, ejecuta la skill `intelix-certificacion`. Elige la exposición y el destino:

```bash
node scripts/verificacion/analizador.js \
  --proyecto . \
  --exposicion corporativa \
  --alcance estandares \
  --formato json,md,html
```

- `--exposicion publica` si la aplicación está expuesta a Internet.
- `--exposicion corporativa` si es interna.
- `--alcance estandares` para pase a QA.
- `--alcance completo` para pase a producción.

El informe generado en `docs/certificaciones/` indica los hallazgos, el estado del proyecto y si es
apto para el destino solicitado. Ese informe no sustituye la certificación especializada de Seguridad,
Base de Datos o Infraestructura.

## Aviso temprano del cambio

Antes del commit puedes revisar el diff staged:

```bash
git diff --name-only --cached \
  | node scripts/verificacion/lib/linter-incremental.js --staged
```

El linter solo advierte sobre el cambio. No emite el dictamen.

## Dónde continuar

- `docs/README.md`: índice de documentación del proyecto.
- `docs/guides/flujo-operativo-proyecto-intelix.md`: recorrido completo de proyecto nuevo, existente y en curso.
- `docs/guides/estimacion-multirrama.md`: roster, aportes, equipos contribuyentes, baseline y tracking.
- `docs/estandares/seguridad-equipo-intelix-v1.2.md`: norma del equipo de Seguridad.
- `SEGURIDAD.md`: declaración obligatoria de cada commit y bloques de merge/entrega.
- `docs/guides/matriz-soporte-intelix.md`: escenarios soportados y límites.
- `docs/guides/contrato-propiedad-instrucciones.md`: propiedad de instrucciones y reglas.
- `intelix-certificacion`: certificación del proyecto terminado.

Los equipos responsables deben confirmar que la plantilla no dejó fuera controles propios de la
aplicación, de los datos o de la infraestructura.
