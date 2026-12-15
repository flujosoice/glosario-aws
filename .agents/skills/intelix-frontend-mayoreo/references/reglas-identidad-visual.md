# Reglas de identidad visual del grupo Mayoreo

Fuente: repositorio `estandar-frontend` (estándar de frontend Mayoreo, versión 1.0).
Los activos de `assets/` son una copia de esa versión; ante diferencia, prevalece el repositorio
fuente y se reporta el desfase en lugar de editar los activos.

## Empresas y valores de `data-marca`

`mayoreo` · `beval` · `cofersa` · `febeca` · `mundipartes` · `prisma` · `sillaca`

El contenedor raíz de la interfaz declara siempre:

```html
<div class="mayoreo" data-marca="<empresa>">…</div>
```

## Color

- El botón primario usa siempre el color de acción lima `#CDDE00` (`--color-accion`), en las siete
  empresas. El texto sobre él usa la tinta `#1E1E1E` (`--color-tinta`).
- La empresa se identifica por el **logo** y por la **franja superior de 4 px** de la cabecera
  (`--marca-barra`). No se recolorean botones, tablas ni enlaces con el acento del isotipo.
- Los estados de negocio usan únicamente `badge-exito`, `badge-proceso`, `badge-pendiente` y
  `badge-error` (o sus variables equivalentes).
- No se introducen valores hexadecimales fuera de `tokens.css` / `tokens.json`.

## Tipografía

- Familia corporativa: **Myriad Pro**. Respaldo: Segoe UI (ya definido en el stack de `tokens.css`).
- Pesos autorizados: Regular (400), Semibold (600) y Bold (700). Excluidos: Light, Black y Condensed.
- No se distribuyen ni se agregan archivos OTF/TTF/WOFF al repositorio. En sitios públicos la fuente
  se carga con una licencia de webfont autorizada por Mayoreo.

## Logo e isotipo

| Uso | Archivo | Altura de referencia |
|---|---|---|
| Cabecera, login, documentos en pantalla | `marcas/<empresa>/logo.svg` | 36 px |
| Favicon, menú colapsado, icono de aplicación | `marcas/<empresa>/isotipo.svg` | mínimo 24 px |

- El logo se inserta como imagen. No se redibuja, no se estira, no se rota, no se le aplica sombra ni
  se le cambia el color por CSS.
- El wordmark es oscuro: el logo se presenta sobre **fondo blanco**.
- Margen libre alrededor del logo de al menos un cuarto de su altura.
- **Mayoreo** no tiene isotipo separado: en favicon se usa `marcas/mayoreo/logo.svg`.
- Los SVG incluidos corresponden al lockup homologado de Monitores. Otro producto usa los mismos
  tokens y recibe de Marca el lockup propio; no se inventa ni se modifica uno.

## Criterios de aceptación de una pantalla

1. Enlaza `tokens.css`; si usa las clases de la plantilla, también `componentes.css`.
2. El contenedor raíz declara `class="mayoreo"` y el `data-marca` de la empresa del producto.
3. El logo proviene de `marcas/<empresa>/logo.svg`, a 36 px de alto y con su proporción.
4. Los colores se expresan con variables del estándar; no hay hexadecimales inventados.
5. La acción principal usa `btn-primario` (o el mapeo equivalente a `--color-accion`).
6. Los estados visibles usan `badge-exito`, `badge-proceso`, `badge-pendiente` o `badge-error`.
7. La tipografía efectiva es Myriad Pro; Segoe UI solo como respaldo.
8. El logo permanece sobre fondo blanco, con margen de protección y sin efectos no autorizados.
