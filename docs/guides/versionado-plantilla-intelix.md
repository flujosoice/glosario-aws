# Versionado reproducible de la plantilla INTELIX

## Fuente oficial

Las skills, reglas, steering y documentos genéricos provienen del repositorio de la plantilla (`template_base` para equipos internos o `intelix-cli` para equipos externos) y se distribuyen mediante el paquete/wizard `intelix-cli`, cuyo nombre es idéntico para todos.
El proyecto conserva una copia exacta de lo que utilizó para que todos los colaboradores y agentes trabajen con la misma versión.

El archivo `.intelix/template-lock.json` identifica:

- la versión de `intelix-cli`;
- el commit del repositorio de origen (`template_base` o `intelix-cli`);
- el SHA-256 del árbol `templates/`;
- la fecha de publicación (UTC) del commit de origen;
- la huella SHA-256 del motor de certificación (`scripts/verificacion`);
- el tag de publicación (`vX.Y.Z`) del commit, si estaba publicado;
- la política de copias versionadas del proyecto.

No edites ese archivo manualmente. Se crea con `init` y se actualiza con una sincronización aceptada.

## Preparación de un colaborador

Usa un tag o commit conocido de la plantilla (`template_base` para equipos internos o `intelix-cli` para equipos externos), no una copia arbitraria de `master`:

```powershell
git clone <url-del-repositorio>       # template_base o intelix-cli segun el acceso
cd <carpeta-del-repositorio>          # cd template_base o cd intelix-cli
git checkout vX.Y.Z
npm ci
npm run build
npm link
```

Después, crea o adopta el proyecto con `intelix-cli init` o `intelix-cli adopt`.

El árbol debe estar limpio cuando se necesite reproducibilidad. Un `npm link` desde un árbol con cambios locales puede generar skills diferentes a las aprobadas.

## Actualizar una plantilla

Una mejora de una skill se desarrolla en el repositorio base (`template_base` o `intelix-cli`), se revisa mediante MR, se integra en `master` y se publica como un nuevo tag/release.
El cambio no se aplica automáticamente sobre proyectos activos. Cada proyecto lo recibe mediante un MR propio:

```powershell
intelix-cli update
```

Si solo se quieren actualizar skills, docs, steering y overlays sin modificar AI-DLC:

```powershell
intelix-cli update --template-only
```

El equipo debe revisar los cambios de las skills y resolver las personalizaciones administradas antes de integrar el MR.

## Protección contra versiones mezcladas

Un `update` normal compara la plantilla del CLI con `.intelix/template-lock.json`:

- **CLI más nuevo que el lock:** actualiza y avisa de qué versión a qué versión pasó. Es el caso normal.
- **CLI más viejo que el lock:** se detiene antes de tocar nada. Actualiza `intelix-cli`; para volver a
  propósito a una versión anterior, usa `--template-upgrade`.
- **Misma versión con otro contenido:** se detiene. Suele pasar con un CLI compilado desde una copia
  local de `template_base` o `intelix-cli`. Revisa el cambio y acéptalo con `--template-upgrade`.

La huella del lock no depende del sistema operativo: ignora los saltos de línea CRLF/LF y los archivos
que nunca se copian (`node_modules`, `__pycache__`). Los locks creados antes de este cálculo se migran
solos en el primer `update` con la misma versión.

Cuando la actualización termina, se renueva el lock y las copias de las skills quedan disponibles en las carpetas nativas de los agentes seleccionados.

## Versión del motor en los informes de certificación

Cada informe de certificación muestra la versión de `intelix-cli`, el commit, la fecha de publicación y la
huella del motor que lo generó. Esos datos salen del lock, de modo que sirven para confirmar con qué versión
se certificó. Si la huella calculada al ejecutar no coincide con la registrada en el lock, el motor se
modificó después de instalarse y el informe lo advierte.

Una versión es **publicada** cuando su commit tiene el tag `vX.Y.Z` igual a la versión del paquete. Un tag
`vX.Y.Z-sufijo` (por ejemplo `-dev.1`) es una versión de prueba. Etiqueta cada release al publicarlo: sin tag, el
informe marca los estándares como «no publicados».

El informe también indica con qué plantilla se generó el proyecto auditado, o que no tiene lock de `intelix-cli`.
No consulta la red: para saber si es la versión más reciente, compara el tag con el último release del repositorio.

## Qué versionar

Versionar siempre:

- las copias de las skills instaladas por el proyecto;
- `.intelix/config.json` y `.intelix/template-lock.json`;
- reglas y steering específicos del producto;
- estado y tracking real de AI-DLC;
- documentación, decisiones y estándares aplicables al proyecto;
- planes finales, baselines, actas y reportes aprobados.

No versionar normalmente:

- dependencias instaladas (`node_modules`, `.venv`, caches);
- borradores y salidas regenerables bajo `.intelix/outputs/`;
- reportes temporales y logs;
- configuración local del desarrollador.

## Modificaciones locales

Una modificación local de una skill puede servir para experimentar, pero no se convierte en la versión del equipo.
Si la mejora es general, debe promoverse al repositorio base (`template_base` o `intelix-cli`), revisarse y publicarse en un nuevo release.
Las personalizaciones específicas del producto deben vivir en reglas, steering o documentación propios, separados de la skill genérica.

## Sin npmjs.com

No se requiere una cuenta en npmjs.com. Se puede distribuir `intelix-cli` mediante:

- acceso de lectura al repositorio GitLab y tags de `template_base` o `intelix-cli`;
- el registry privado de GitLab;
- un `.tgz` y su checksum publicados como artefacto de un release.

En todos los casos, el lock del proyecto debe coincidir con el contenido utilizado.
