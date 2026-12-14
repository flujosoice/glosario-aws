---
name: intelix-seguridad-linter
description: >-
  Linter de seguridad INCREMENTAL (Cyber Neo) que da aviso temprano sobre un
  cambio acotado (diff, commit en preparacion o Merge Request) antes de que el
  codigo llegue a CI: detecta secretos embebidos, SQL sin parametrizar, endpoints
  sin autenticacion, comodines IAM, CORS abierto / CSP desactivada y logs con
  datos sensibles, reutilizando los patrones del motor de certificacion INTELIX.
  No emite el dictamen de certificacion ni recalcula puntuaciones: el dictamen
  oficial Apto / Con observaciones / No apto lo fija el motor (scripts/verificacion)
  en CI. Usar cuando el usuario pida: revisar seguridad del cambio, lint de
  seguridad, revisar antes de commitear o del MR, escanear secretos en el diff,
  chequeo OWASP rapido, pre-commit de seguridad, Cyber Neo, revisar cookies,
  CSP, JWT, postMessage, DOM-XSS o higiene de artefactos en un cambio.
---

# Skill: Linter de Seguridad Incremental (Cyber Neo)

Capa de **aviso temprano de seguridad** que fortalece la fase **Construction** de
AI-DLC v2.8.2. Corre sobre un **cambio acotado** (lo que esta por commitear o lo
que trae un MR) para atrapar problemas de la norma de Seguridad v1.2 **antes** de
CI y del cierre de unidad.

> **La plantilla es una guia preventiva, no una certificacion.** Seguirla ayuda a
> reducir errores desde el inicio, pero no reemplaza la revision y certificacion
> de los equipos Intelix de **Seguridad, Base de Datos e Infraestructura**. Al
> finalizar el desarrollo se debe ejecutar `intelix-certificacion` segun el tipo
> de aplicacion, exposicion y destino (QA o produccion) para generar el informe
> oficial y determinar si el proyecto es apto para desplegarse.
>
> No se debe pedir a una IA que copie esta plantilla, genere skills nuevas a
> partir de ella o sustituya sus fuentes de verdad. Las mejoras generales se
> implementan en el repositorio base (`template_base` o `intelix-cli`), las revisa el equipo correspondiente y se
> distribuyen mediante un release de `intelix-cli`.

> **Modelo (no lo rompas):**
> - El **motor de certificacion** (`scripts/verificacion/analizador.js`) es la
>   unica fuente de verdad del dictamen (Apto / Con observaciones / No apto) y
>   corre en CI. Lo interpreta `intelix-certificacion`.
> - Este **linter** NO emite dictamen ni recalcula puntuaciones: solo **advierte
>   temprano** reusando patrones estaticos del verificador de seguridad.
> - Los equipos Intelix responsables certifican que el uso de la plantilla no
>   deja fuera su trabajo especializado de Seguridad, Base de Datos o
>   Infraestructura.
> - Objetivo: acortar el ciclo de retrabajo, no sustituir la puerta de calidad.

## Cuando se activa

- Antes de un commit o al preparar un Merge Request.
- Cuando se pida revisar la seguridad de un cambio puntual o escanear el diff.
- Como apoyo del cierre de unidad (complementa, no reemplaza, R1–R8 del baseline).

## Motor (deterministico, reusa el del certificador)

El linter vive junto al motor para compartir backend (`lib/fs-scan.js`) y los
mismos patrones de `verificadores/seguridad.js`:

```bash
# Archivos staged (o recibidos por stdin)
git diff --name-only --cached | node scripts/verificacion/lib/linter-incremental.js --staged

# Archivos explicitos
node scripts/verificacion/lib/linter-incremental.js src/handler.py template.yaml

# Salida JSON (para hooks/pipelines)
node scripts/verificacion/lib/linter-incremental.js --staged --json
```

Exit code: `1` si hay hallazgos HARD-STOP abiertos (R1, R3, R6 o C12), `0` si no.

## Controles que advierte

| ID | Control | HARD-STOP |
|----|---------|-----------|
| R1 | Secretos embebidos (incluye AWS keys, archivos sensibles y canal de IA) | Si |
| R2 | SQL sin parametrizar (concatenacion) | No |
| R3 | Endpoint con `AuthorizationType: NONE` | Si |
| R4 | Comodin IAM (`Action`/`Resource: *`) | No |
| R6 | CORS abierto / CSP desactivada | Si |
| R7 | Log de datos sensibles / PII | No |
| C4/C4b | Cookie insegura o sesion expuesta a JavaScript | No |
| C5 | Token, credencial o sesion en localStorage/sessionStorage | No |
| C6 | Script/estilo externo sin SRI | No |
| C7/C7b | CSP/cabeceras inseguras o X-Frame-Options invalido | No |
| C9 | Renderizado inseguro / DOM-XSS | No |
| C12 | JWT inseguro / BA-3 | Si |
| C13 | postMessage, event.origin o iframe de tercero inseguros | No |
| C14 | `.env`, sourcemap o modo debug en el cambio | No |

El linter solo marca estos controles ante evidencia explicita en los archivos del cambio. La
ausencia de evidencia runtime, HSTS o configuracion externa no equivale a cumplimiento: esos casos
se verifican con `intelix-certificacion` y con los equipos de Seguridad, Base de Datos e
Infraestructura.

Los placeholders, variables de entorno y archivos `*.example` **no** cuentan como secreto (misma
regla que el motor). El contenido de archivos sensibles (`.env`, `.pem`, `*secret*`…) nunca se vuelca:
se avisa de su presencia y se enmascara la evidencia.

**Canal de IA en R1.** El linter reutiliza `lib/secretos-ia.js`, el mismo
detector que usa el motor de certificacion. Esta regla protege el canal de IA y no debe recibir secretos,
credenciales ni logs sin sanitizar; se analiza sobre cualquier archivo de texto del
cambio. Detecta JWT, connection strings (URI y clave-valor), comandos cURL con
credenciales (incluso multilinea) y, solo en archivos de texto no codigo (`md`,
`txt`, `log`, `json`, `yaml`), asignaciones de contrasena/token tipo log crudo.
En codigo fuente (`js`, `mjs`, `cjs`, `ts`, `tsx`, `jsx`, `py`) solo aplica JWT,
connection string y cURL; las asignaciones en codigo siguen con la regla R1
existente. La evidencia sale enmascarada como `<SECRETO:tipo>`, nunca con el
valor. El exit code no cambia: un hallazgo R1 sigue dando `1`.

## Relacion con la certificacion

- El linter es **pre-CI**: evita que un defecto explicito llegue al pipeline.
- El **dictamen** de QA o produccion lo sigue dando `intelix-certificacion` sobre el proyecto
  completo, con scoring ponderado y perimetro por exposicion.
- Al finalizar el desarrollo, siempre se ejecuta `intelix-certificacion` con la exposicion y el
  destino correctos para generar el informe oficial de estado y aptitud de despliegue.
- La certificacion no sustituye la revision de los equipos Intelix de Seguridad, Base de Datos e
  Infraestructura; esos equipos confirman que la arquitectura, datos, infraestructura y controles
  operativos no quedaron fuera.
- Si el linter y el motor discrepan, manda el motor; si el motor y una revision especializada
  requieren evidencia adicional, prevalece la decision del equipo responsable.

## Flujo tipico del agente

1. Obtener los archivos del cambio (`git diff --name-only --cached`).
2. Correr el linter sobre ese conjunto.
3. Explicar cada hallazgo y la correccion segun `docs/estandares/seguridad-baseline.md`.
4. Para hallazgos HARD-STOP, pedir que se resuelvan antes del commit/MR.
5. Ejecutar `intelix-certificacion` al finalizar el desarrollo, con `--exposicion` y `--alcance`, y
   compartir el informe con los equipos Intelix de Seguridad, Base de Datos e Infraestructura para
   su certificacion especializada.

## Reglas

- **Nunca** presentar el resultado del linter como "certificacion" ni como
  dictamen Apto/No apto.
- No modifica archivos: es solo lectura.
- No introduce dependencias nuevas (node puro + el backend del propio motor).
- Como gancho opcional de pre-commit, documentarlo sin alterar hooks administrados
  por AI-DLC (ver `docs/guides/integracion-ci-aditiva.md`).
