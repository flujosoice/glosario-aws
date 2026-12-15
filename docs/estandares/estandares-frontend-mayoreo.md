# Estándar de frontend del grupo Mayoreo

**Versión del estándar:** 1.0 (repositorio fuente `estandar-frontend`)
**Audiencia:** equipo de desarrollo y líderes técnicos de proyectos cuyo cliente es del grupo Mayoreo
**Alcance:** identidad visual de interfaces web (color, tipografía, componentes base y logos)

## 1. Cuándo aplica

Este estándar **no es de Intelix en general**: es del cliente. Aplica solo si el perfil del proyecto
declara una solución web de una empresa del grupo Mayoreo (Mayoreo, Beval, Cofersa, Febeca,
Mundipartes, Prisma o Sillaca).

| Dónde se decide | Cómo |
|---|---|
| `intelix-cli init` | Para soluciones web pregunta si el cliente es del grupo Mayoreo y, si lo es, de qué empresa. Con `--yes`: `--client-group mayoreo --client-brand <empresa>`. |
| `intelix-cli profile --configure` | Corrige la decisión; conserva historial en `.intelix/profile-history/`. |
| `.intelix/applicability-policy.json` | `technicalProfiles.frontendMayoreo`: `applicable`, `reference-only` o `not-applicable`. |

| Estado `frontendMayoreo` | Significado |
|---|---|
| `applicable` | Cliente del grupo Mayoreo con solución web: el estándar es obligatorio. |
| `reference-only` | Sin decisión registrada: confirmar con el responsable antes de aplicar. |
| `not-applicable` | Otro cliente o solución sin interfaz web: no aplicar tokens, colores ni logos de Mayoreo. |

Las aplicaciones móviles del grupo Mayoreo siguen `estandares-mobile-kmp-intelix.md`; este estándar
no las cubre.

## 2. Qué contiene

El estándar se aplica con la skill `intelix-frontend-mayoreo`, que incluye los activos oficiales:

| Activo | Uso |
|---|---|
| `tokens.css` / `tokens.json` | Variables de color, tipografía y espaciado. **Obligatorios.** |
| `componentes.css` | Cabecera, botones, campos, tablas y estados. Opcional si hay librería propia. |
| `marcas/<empresa>/` | Logos e isotipos SVG homologados. No se modifican. |
| `plantilla.html` | Pantalla de consulta de partida. |

Las reglas de identidad y los 8 criterios de aceptación están en
`references/reglas-identidad-visual.md`, dentro de la carpeta de la skill
`intelix-frontend-mayoreo` del agente instalado.

## 3. Resumen de reglas

- Contenedor raíz `class="mayoreo"` con `data-marca` fijo de la empresa.
- Botón primario lima `#CDDE00`, texto `#1E1E1E`, en las siete empresas.
- La empresa se identifica por logo y franja superior de 4 px, no por recolorear componentes.
- Estados solo con `badge-exito`, `badge-proceso`, `badge-pendiente` y `badge-error`.
- Ningún hexadecimal fuera de `tokens.css` / `tokens.json`.
- Myriad Pro como tipografía corporativa, Segoe UI como respaldo; no se agregan archivos de fuente.
- Logo de 36 px de alto sobre fondo blanco, con margen de protección y sin efectos.

## 4. Relación con otros estándares

- **Seguridad** (`seguridad-baseline.md`, norma de Seguridad v1.2): sigue vigente en su totalidad.
- **Estándar de desarrollo AWS/React** (`estandares-desarrollo-intelix.md`): define arquitectura y
  puede proponer una librería de UI como shadcn. En un proyecto Mayoreo se conserva esa librería y
  se mapean sus temas a los tokens de este estándar (escenario B de la skill). En lo visual
  (color, tipografía, logos, estados) **prevalece este estándar**.
- Este estándar no tiene motor de certificación propio: la verificación es el checklist de la skill.

## 5. Fuente y actualización

Los activos son una copia de la versión 1.0 del repositorio `estandar-frontend`. Una versión nueva se
incorpora actualizando `templates/skills/intelix-frontend-mayoreo/assets/` y este documento a la vez.
