---
name: intelix-frontend-mayoreo
description: >-
  Aplica el estándar de frontend del grupo Mayoreo (tokens de color y tipografía,
  componentes base, logos homologados y criterios de aceptación visual) a
  pantallas web de proyectos cuyo cliente pertenece al grupo Mayoreo: Mayoreo,
  Beval, Cofersa, Febeca, Mundipartes, Prisma o Sillaca. Usar al crear o revisar
  interfaces web, cabeceras, botones, tablas, estados o logos de esos
  productos. Antes de aplicar cualquier cosa lee el perfil del proyecto
  (.intelix/project-profile.json, organization) y se detiene si el cliente no es
  del grupo Mayoreo o no está definido. No usar para otras empresas, para apps
  móviles ni para backend; no reemplaza la arquitectura ni la seguridad del
  proyecto.
---

# INTELIX Frontend Mayoreo

## Propósito

Entregar interfaces web con identidad visual homogénea para el ecosistema Mayoreo: tipografía
corporativa, colores, componentes base y logos homologados. Es un estándar **visual**; no define
arquitectura de código, framework ni seguridad.

## Paso 0. Verificar que aplica (obligatorio)

Intelix desarrolla para clientes de distintos grupos. Este estándar solo vale para el grupo Mayoreo.

Leer, en este orden:

1. `.intelix/applicability-policy.json` → `technicalProfiles.frontendMayoreo` y
   `derivedFrom.clientBrand`.
2. Si el archivo no existe, `.intelix/project-profile.json` → `organization` (`group` y `brand`).

| Estado | Qué hacer |
|---|---|
| `applicable` | Continuar. La marca es `clientBrand` (o `organization.brand`). |
| `not-applicable` | **Detenerse.** Informar que el proyecto no pertenece al grupo Mayoreo o no es una solución web, y no aplicar tokens, colores ni logos de Mayoreo. |
| `reference-only`, perfil sin `organization` o `group: undecided` | **Preguntar** al usuario si el cliente es del grupo Mayoreo y de qué empresa. No asumir. |

Si el usuario confirma que sí aplica, indicarle que registre la decisión con
`intelix-cli profile --configure` (o `--client-group mayoreo --client-brand <empresa>` con `--yes`)
para que quede en el perfil. Mientras no esté registrada, trabajar solo con su confirmación
explícita en esta conversación y dejarlo anotado en el informe.

Si el usuario pide un estilo distinto (otra empresa, otra paleta), no aplicar esta skill.

## Límites

- No modificar `tokens.css`, `tokens.json` ni los SVG de `marcas/`: se copian tal cual.
- No redibujar, estirar, rotar, recolorear ni aplicar sombra al logo.
- No inventar valores hexadecimales ni estados fuera de `badge-*`.
- No agregar archivos de fuente (OTF/TTF/WOFF). Myriad Pro requiere licencia de webfont de Mayoreo.
- No inventar un logo para un producto sin lockup homologado: pedirlo a Marca.
- No cambiar el stack de UI del proyecto ni su arquitectura por aplicar este estándar.
- Las reglas de seguridad (`docs/estandares/seguridad-baseline.md`) siguen vigentes; esta skill no
  las sustituye.

## Flujo de trabajo

### 1. Reconocer el proyecto

Inspeccionar si el proyecto ya tiene una librería de componentes propia (React, Material, shadcn,
Bootstrap u otra) y dónde viven sus estilos, temas y recursos estáticos. Elegir el escenario:

- **A. Pantalla o módulo nuevo sin librería de UI previa.**
- **B. Proyecto con librería de componentes propia.**

Si el proyecto ya declara otra librería (por ejemplo shadcn en el estándar de desarrollo AWS/React),
**no reemplazarla**: usar el escenario B.

### 2. Escenario A: sin librería previa

1. Copiar al proyecto, desde `assets/` de esta skill: `tokens.css`, `componentes.css` y `marcas/`
   (solo `marcas/<empresa>/` si se prefiere reducir el árbol).
2. Partir de `assets/plantilla.html`: sustituir `data-marca`, la ruta y el `alt` del logo, el título,
   los filtros, los datos y los textos de negocio.
3. Enlazar `tokens.css` y `componentes.css`. Declarar `class="mayoreo"` y `data-marca` fijo en el
   contenedor raíz.

### 3. Escenario B: con librería propia

1. Incorporar únicamente `tokens.css` (y `tokens.json` si el stack no consume CSS plano).
2. Mapear las variables CSS del estándar a los tokens o temas de la librería existente.
3. Consumir los SVG desde `marcas/<empresa>/` sin retocarlos.
4. Las clases de `componentes.css` son opcionales; lo obligatorio son los tokens y los activos de marca.

### 4. Aplicar las reglas de identidad

Detalle y tablas en [references/reglas-identidad-visual.md](references/reglas-identidad-visual.md).
En resumen: botón primario lima `#CDDE00` con tinta `#1E1E1E`; la empresa se distingue por logo y
franja superior de 4 px; estados solo con `badge-*`; logo de 36 px sobre fondo blanco; tipografía
Myriad Pro con respaldo Segoe UI; ningún hexadecimal fuera de los tokens.

### 5. Verificar antes de cerrar

Recorrer los 8 criterios de aceptación de la referencia. Como comprobación mecánica mínima, buscar
en el código de la pantalla hexadecimales de color fuera de `tokens.css`/`tokens.json`, confirmar
que existe `class="mayoreo"` con `data-marca` válido, que el logo viene de `marcas/<empresa>/` y
que los estados usan `badge-*`.

## Resultado esperado

Código de la pantalla o módulo, activos copiados y un resumen breve con: empresa y fuente de la
decisión (perfil o confirmación del usuario), escenario aplicado (A o B), criterios de aceptación
cumplidos y pendientes (por ejemplo, lockup propio sin entregar o licencia de webfont).
