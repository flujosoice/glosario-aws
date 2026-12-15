# Motor de Verificacion y Certificacion de Estandares INTELIX

Analiza un desarrollo ya elaborado y emite un **dictamen de aptitud para QA o produccion** contra
los estandares INTELIX de **desarrollo, infraestructura, seguridad y DevOps**. Es
**analisis estatico de solo lectura**: no ejecuta ni modifica el proyecto auditado.

Forma parte del framework hibrido `verificacion-certificacion-intelix`:
- **Este modulo (motor):** determinista, corre en CI o local. Es la fuente de verdad.
- **Skill `/intelix-certificacion`:** capa interpretativa para humanos (interpreta
  hallazgos ambiguos, valida los N/A, redacta el acta). Ejecuta este motor.

Antes de evaluar, el motor lee `.intelix/applicability-policy.json` cuando existe y detecta el
stack real del repositorio. Solo evalua los controles aplicables a ese stack (ver
[Aplicabilidad por stack](#aplicabilidad-por-stack)). Un proyecto Kotlin/Gradle (o un perfil movil
que no sea React Native) activa unicamente MOB1–MOB8. Ese dictamen cubre preparacion tecnica para
QA; no certifica firma, publicacion ni politicas vigentes de tiendas.

## Requisitos

- **Node.js** (el runtime que la plantilla ya exige). **Sin dependencias externas**
  ni `pip install`: usa solo modulos nativos de Node. Funciona apenas se importa la
  plantilla.

## Uso

```bash
node scripts/verificacion/analizador.js --proyecto <ruta-al-proyecto>
```

Opciones:

| Opcion | Descripcion |
|--------|-------------|
| `--proyecto`, `-p` | Ruta del proyecto a auditar (requerido). |
| `--salida`, `-o` | Carpeta de salida (por defecto `<proyecto>/docs/certificaciones`). |
| `--formato`, `-f` | Formatos separados por coma: `json,md,html` (por defecto todos). |
| `--exposicion`, `-e` | Perfil de exposicion de la app: `publica` \| `corporativa`. Define si los controles de perimetro (WAF, HTTPS/TLS, CORS estricto, IdP/MFA) son exigibles. Si se omite, se difieren al piloto. |
| `--alcance`, `-a` | Destino de la certificacion (indicarlo siempre): `estandares` (pase a QA; desarrollo, arquitectura, BD y seguridad, sin pruebas) \| `completo` (pase a produccion: agrega pruebas/cobertura como exigibles). Si se omite se asume `estandares` con advertencia; un valor no reconocido (incluido vacio) termina con exit 3. Ver [Destino de la certificacion](#destino-de-la-certificacion). |
| `--idioma`, `-i` | Idioma del informe ejecutivo: `es` (por defecto) \| `en`. |
| `--responsable-devops` | `proyecto` (por defecto): el pipeline y el despliegue puntuan. `intelix`: DEVOPS1, DEVOPS2 y R5 abiertos se informan con el estado `responsabilidad-intelix` y no restan puntos al proyecto. Un valor no reconocido termina con exit 3. |
| `--excepciones` | Ruta del archivo de excepciones (por defecto `.intelix/certification-exceptions.json` si existe). Una ruta inexistente o un archivo invalido termina con exit 3. Ver [Excepciones de certificacion](#excepciones-de-certificacion). |
| `--sin-excepciones` | Ignora el archivo de excepciones y reproduce el resultado puro del motor. |
| `--aplicabilidad` | `auto` (por defecto): evalua solo los controles aplicables al stack detectado. `completa`: evalua todos los controles del perfil, sin exclusiones (comportamiento anterior). Un valor no reconocido termina con exit 3. |
| `--help`, `-h` | Ayuda. |

Ejemplo:

```bash
node scripts/verificacion/analizador.js -p C:/temp/Proyecto/Mayoreo/Cartera/Fuentes
```

## Auditar un proyecto descargado o una rama

El comando de la seccion Uso asume que `scripts/verificacion/` esta dentro del proyecto. Eso solo
ocurre en proyectos generados con `intelix-cli`. En un proyecto recibido de un tercero o descargado
de un repositorio no existe, y el comando falla:

```
Error: Cannot find module '<proyecto>\scripts\verificacion\analizador.js'   (MODULE_NOT_FOUND)
```

No hay que instalar nada en el proyecto ni copiarle esta carpeta. El motor se ejecuta desde la
plantilla y `--proyecto` indica que auditar. La auditoria es de solo lectura.

### 1. Preparar el motor (una sola vez)

Clonar la plantilla en un **tag publicado** `vX.Y.Z`, en una carpeta aparte del proyecto:

```powershell
git ls-remote --tags https://git.intelix.biz/grupomayoreo/template_base      # elegir el vX.Y.Z mas reciente
git clone --branch vX.Y.Z --depth 1 https://git.intelix.biz/grupomayoreo/template_base C:\ruta\motor-certificacion
```

Para actualizar el motor, borrar `C:\ruta\motor-certificacion` y clonar de nuevo con el tag nuevo.
Si ya hay una copia local de `template_base`, tambien sirve clonar desde ella:
`git clone --branch vX.Y.Z --depth 1 file:///c:/ruta/template_base C:\ruta\motor-certificacion`.

El tag es lo que hace oficial al informe: el motor lee el tag del repositorio donde corre. Un motor
ejecutado desde `develop`, desde una copia suelta de `scripts/verificacion/` o con cambios locales
produce un informe con el aviso "version no publicada" o "no se pudo determinar la version
publicada", y no debe usarse como certificacion oficial.

### 2. Fijar que se va a certificar (rama, feature o copia local)

El motor audita los archivos que hay en la carpeta indicada. No tiene una opcion de rama y el
informe no registra la rama ni el commit del proyecto. Por eso se fija el commit antes de ejecutar.

Para certificar una rama sin tocar la copia de trabajo, usar una carpeta aparte con `git worktree`:

```powershell
git -C C:\ruta\proyecto fetch origin --prune
git -C C:\ruta\proyecto worktree add C:\ruta\cert\proyecto-rama origin/<rama>
git -C C:\ruta\cert\proyecto-rama log --format="%H %s" -1        # anotar el commit certificado
```

Usar `origin/<rama>` y no la rama local, que puede estar atrasada. Si se certifica la copia local
tal como esta, comprobar que `git status --short` no muestre cambios y que `git log -1` sea el
commit esperado: lo que no esta confirmado no es evidencia.

### 3. Ejecutar el motor

```powershell
node C:\ruta\motor-certificacion\templates\scripts\verificacion\analizador.js `
  --proyecto C:\ruta\cert\proyecto-rama `
  --exposicion corporativa `
  --alcance estandares `
  --formato json,md,html `
  --salida C:\ruta\certificaciones\proyecto-rama
```

| Decision | Opcion |
|----------|--------|
| Pase a QA | `--alcance estandares` |
| Pase a produccion | `--alcance completo` |
| App solo en red corporativa | `--exposicion corporativa` |
| App expuesta a internet | `--exposicion publica` |
| Intelix administra el CI/CD | `--responsable-devops intelix` (si no, omitir) |
| Informe en ingles | `--idioma en` |

Usar siempre `--salida` con una carpeta fuera del proyecto. Sin ella, el motor crea
`<proyecto>/docs/certificaciones/` dentro del proyecto auditado.

### 4. Leer el resultado

- La consola muestra la identidad del motor. Debe decir `publicada (vX.Y.Z)`:
  `Motor de certificacion: vX.Y.Z | commit abc1234 | publicada (vX.Y.Z) | huella ...`.
  Si dice `no-publicada`, `no-determinada` o `con-cambios-locales`, repetir desde un clon en el tag.
- Codigos de salida: 0 Apto, 1 Con observaciones, 2 No apto, 3 error de uso.
- Un control que exige una arquitectura distinta a la del proyecto aparece como incumplido aunque
  el codigo funcione. Ejemplo: un proyecto con servidor Node.js y `Dockerfile`, sin `template.yaml`
  ni pipeline, obtiene No apto con INFRA1 (critico) abierto, mas INFRA2 y COD1 por diferir del
  estandar (SAM, serverless, backend Python hexagonal). Son diferencias de arquitectura: aceptarlas
  lo decide Arquitectura, no el motor. Los hallazgos de seguridad (por ejemplo R6, CORS abierto) y
  de pipeline (R5, DEVOPS1) se corrigen aparte.

### 5. Dejar constancia y limpiar

Guardar junto al informe un `TRAZABILIDAD.txt` con lo que el informe no registra:

```
Repositorio       : <url del repositorio>
Rama              : <rama>
Commit            : <hash completo>
Destino           : QA (--alcance estandares)
Exposicion        : corporativa
Responsable CI/CD : proyecto | Intelix
Motor             : intelix-cli vX.Y.Z (publicada)
Ejecutada el      : <fecha y hora>
```

Retirar la carpeta de trabajo cuando termine:

```powershell
git -C C:\ruta\proyecto worktree remove C:\ruta\cert\proyecto-rama
```

### Errores frecuentes

| Mensaje | Causa | Solucion |
|---------|-------|----------|
| `Cannot find module '...\scripts\verificacion\analizador.js'` | El proyecto no trae el motor | Ejecutar desde el clon de la plantilla (paso 3) |
| `ADVERTENCIA: el motor no es una version publicada` | El motor corre desde `develop` o con cambios locales | Clonar la plantilla en un tag (paso 1) |
| "No se pudo determinar si los estandares aplicados corresponden a una version publicada" | Se copio `scripts/verificacion/` fuera de un repositorio | No copiar la carpeta; usar el clon en el tag |
| El informe aparece dentro del proyecto auditado | Falto `--salida` | Indicar una carpeta fuera del proyecto |
| Exit 3 | Opcion invalida (`--alcance`, `--exposicion`, `--idioma`...) | Revisar la tabla de Opciones |

## Aplicabilidad por stack

`lib/ingesta.js` detecta el stack a partir de los `package.json`, `requirements.txt`/`pyproject.toml`,
Gradle/Kotlin e IaC del repositorio, sin contar los archivos que copia Intelix (`.intelix/`, skills
y overlays de agentes, `scripts/verificacion/`). `lib/aplicabilidad.js` decide con esa deteccion y
con la politica declarada que controles aplican:

| Senal ausente | Controles que no se evaluan |
|---------------|-----------------------------|
| Infraestructura como codigo (SAM, Docker, Terraform, CDK, Serverless, Amplify) y politica AWS | INFRA1–INFRA6, R4 |
| Infraestructura propia y frontend web | P1, P2, P2b, P4 |
| Backend Python o backend Node desplegado en infraestructura AWS | COD1 |
| Frontend (web o React Native) | COD2 |
| Frontend web (una app React Native no cuenta como web) | COD3, C5, C6, C9, C13 |
| Frontend web y servidor propio | C4, C4b, C7, C7b, C12, R3, R6, P3 |
| Servidor propio e infraestructura | DEVOPS3 |

Los controles que no aplican se retiran del dictamen y del informe: el acta solo muestra lo que se
evaluo. Quedan registrados en `resultado.json`, en `aplicabilidad.evaluacion` (`modo`,
`stack_detectado` y `controles_excluidos` con su motivo). `inventario` suma `tiene_react_native`,
`tiene_expo`, `tiene_frontend_web`, `tiene_servidor_node`, `tiene_servidor_python`, `tiene_kmp` y
`tiene_iac_otra`. `proyecto.perfil_tecnico` vale `aws-web-sam-react` cuando no se excluye ningun
control, `por-stack` cuando se excluye alguno y `mobile-kmp` en la ruta movil.

En una app Expo, `eas.json` con dos o mas perfiles de build cumple DEVOPS2 (despliegue
parametrizado por ambiente). Para reproducir la evaluacion completa anterior, usar
`--aplicabilidad completa`.

### Pipeline a cargo de Intelix

Cuando Intelix provee el CI/CD del cliente, `--responsable-devops intelix` evita que el pipeline
reste puntos al codigo del proyecto. DEVOPS1 (pipeline), DEVOPS2 (despliegue por ambiente) y R5
(SAST y escaneo de dependencias en CI) que esten `no-cumplido` o `parcial` pasan a
`responsabilidad-intelix`: aparecen en la seccion 6 del acta con su evidencia, pero no penalizan,
igual que `no-verificable`. Los cumplidos se conservan. `resultado.json` guarda `estado_original`
en cada hallazgo reasignado y la lista en `aplicabilidad.evaluacion.controles_responsabilidad_intelix`.

## Perfil de exposicion (publica vs corporativa)

La exposicion cambia como se evaluan los controles de **perimetro**:

| Control | `--exposicion corporativa` | `--exposicion publica` |
|---------|----------------------------|------------------------|
| WAF (P1) | N/A (no exigible) | Exigible (Alto) |
| HTTPS/TLS + cookie secure (P2) | N/A | Exigible (Critico) |
| CORS estricto por dominios (P3) | N/A | Exigible (Critico) |
| IdP gestionado / MFA (P4) | N/A | Exigible (Alto) |
| CORS abierto / CSP off (R6) | Alto | **Critico** (sube por exposicion) |

- **corporativa** (interna): los controles de perimetro publico se marcan `na-justificado` y no penalizan.
- **publica** (internet): se vuelven exigibles; un CORS que refleja cualquier origen o una cookie no-secure pasan a **critico**.
- **omitido**: los controles de perimetro se difieren al piloto (`diferido-piloto`) y el motor avisa que conviene declarar el perfil.

Ejemplo:

```bash
node scripts/verificacion/analizador.js -p ./mi-app --exposicion publica
```

## Controles de navegador y cliente (norma de Seguridad v1.2)

Ademas de R1–R7 y el perimetro P1–P4, el verificador de seguridad evalua por analisis estatico un
subconjunto de los controles de navegador/cliente de la norma del equipo de Seguridad de Intelix
(`docs/estandares/seguridad-equipo-intelix-v1.2.md`). Solo marcan `no-cumplido` ante evidencia real en
el codigo o el artefacto; sin senal devuelven `no-verificable` o `cumplido`, de modo que no penalizan a
un proyecto por ausencia de evidencia.

| Control | Que detecta | `no-cumplido` cuando |
|---------|-------------|----------------------|
| C5 | Datos sensibles en el cliente | `localStorage`/`sessionStorage` guarda token, credencial o PII |
| C9 | Renderizado inseguro / DOM-XSS | `innerHTML`, `dangerouslySetInnerHTML`, `insertAdjacentHTML` o `document.write` |
| C14 | Higiene de artefactos | `.env` versionado, sourcemaps (`*.js.map`) o modo depuracion en el artefacto |
| C6 | Integridad de recursos externos (SRI) | `<script>`/`<link rel=stylesheet>` de CDN de terceros sin `integrity` |
| C4 / C4b | Atributos de cookie y exposicion del identificador de sesion | `HttpOnly`/`Secure`/`SameSite` inseguros o sesion accesible desde JavaScript |
| C7 / C7b | CSP, cabeceras de aislamiento y clickjacking | CSP insegura/desactivada o `X-Frame-Options` distinto de `DENY`/`SAMEORIGIN` |
| C12 | Integridad de JWT / BA-3 | `jwt.decode` usado como autenticacion, firma desactivada, algoritmo `none` o tomado del token |
| C13 | Mensajeria entre contextos | `postMessage` con `*`/origen no explicito, listener sin `event.origin` o iframe externo sin `sandbox` |
| P2b | HSTS en aplicaciones publicas | Ausencia de HSTS o `max-age` insuficiente sin señal de Amplify |

Los controles C4/C7/C12/C13/P2b devuelven `no-verificable` cuando la evidencia efectiva solo puede
obtenerse en runtime; en una app publica P2b es exigible. C12 es Critico y representa BA-3 ante una
verificacion propia desactivada.

Los controles restantes de la norma (C1–C3, C8, C10, C11, C15 y las verificaciones de diseño,
IDOR, multiinquilino, SSRF, DAST, penetracion, rotacion y monitoreo) se verifican manualmente o quedan
como verificaciones diferidas; su detalle esta en la norma v1.2.

## Linter incremental antes del commit

El linter es un aviso temprano sobre el cambio staged; no certifica el proyecto ni reemplaza a
`intelix-certificacion` ni a los equipos Intelix de Seguridad, Base de Datos e Infraestructura.

```bash
git diff --name-only --cached \
  | node scripts/verificacion/lib/linter-incremental.js --staged
```

Detecta evidencia explicita de R1–R7 y de C4/C4b, C5, C6, C7/C7b, C9, C12, C13 y C14. El exit code
`1` significa que hay un HARD-STOP temprano abierto; `0` significa que no hay HARD-STOP en el diff.
No equivale a `Apto` ni a `No apto`. P2b/HSTS y cualquier control cuya evidencia dependa del dominio,
la infraestructura o la aplicacion desplegada se revisan con la certificacion y los equipos responsables.

Al terminar el desarrollo, ejecuta siempre `intelix-certificacion` con la exposicion y el destino
correctos para generar el informe final de aptitud para QA o produccion.

## Alcance de la certificacion (estandares vs completo)

La certificacion de **cumplimiento de estandares** (desarrollo, arquitectura, BD y
seguridad) es distinta de la **puerta a produccion**, que ademas exige pruebas.

| Alcance | Que evalua | COD6 (pruebas) |
|---------|------------|----------------|
| `estandares` (pase a QA; por defecto) | Desarrollo, arquitectura, BD, seguridad, DevOps | `na-justificado` (fuera de alcance, no penaliza) |
| `completo` | Todo lo anterior **+ pruebas/cobertura** | Exigible (penaliza si faltan) |

- Certificar estandares no mide pruebas: "tener suite de pruebas" es madurez de QA,
  no conformidad con el patron arquitectonico o de seguridad.
- Para **promover a produccion**, re-certificar con `--alcance completo`: las
  pruebas y la cobertura >= 80% pasan a ser exigibles.

Ejemplo:

```bash
# Certificacion de estandares (por defecto)
node scripts/verificacion/analizador.js -p ./mi-app --exposicion publica

# Puerta a produccion (exige pruebas)
node scripts/verificacion/analizador.js -p ./mi-app --exposicion publica --alcance completo
```

### Destino de la certificacion

El alcance define el **destino** de la certificacion y debe indicarse siempre (la
skill `intelix-certificacion` lo consulta antes de ejecutar el motor):

| `--alcance` | Destino (`proyecto.destino`) | Fila del acta "Destino de la certificación" |
|-------------|------------------------------|---------------------------------------------|
| `estandares` | `qa` | Pase a QA |
| `completo` | `produccion` | Pase a producción |
| (omitido) | `qa` | Pase a QA + nota "Destino asumido por defecto (no se indicó el alcance)." |
| otro valor o vacio | — | — (exit 3, no genera artefactos) |

- **Sin `--alcance`**: el motor certifica con `estandares` y escribe por **stderr**
  `ADVERTENCIA: no se indico --alcance; se certifica para el pase a QA (estandares).`
  El stdout y el exit code del dictamen no cambian.
- **Alcance invalido**: `ERROR: valor de --alcance no reconocido ...` por stderr y
  exit 3 (antes de 0.10.0 se trataba como `estandares`).
- **`resultado.json`**: `proyecto.alcance` es el alcance efectivo (`estandares` o
  `completo`), `proyecto.alcance_indicado` indica si se paso `--alcance` (`true`/`false`)
  y `proyecto.destino` es `qa` o `produccion`.
- **Acta .md/.html**: la ficha tecnica muestra la fila "Destino de la certificación"
  entre Fecha y Estado del dictamen (en ingles: "Certification target", "Promotion to QA" /
  "Promotion to production"). La nota de destino asumido solo aparece si
  `alcance_indicado` es `false`.
- Un `resultado.json` previo sin `destino` ni `alcance_indicado` sigue generando el
  acta: el destino se deriva de `proyecto.alcance` y no se muestra la nota.

## Excepciones de certificacion

Una excepcion es una decision documentada (alcance, responsabilidad o riesgo aceptado) que cambia el estado de
un control **sin ocultar lo que detecto el motor**. Reemplaza los ajustes manuales sobre `resultado.json`: es
repetible y auditable.

**Cuando usarla.** Decisiones: el proyecto opera con dos ambientes (INFRA5 `na-justificado`), el CI/CD lo provee
Intelix (R5, DEVOPS1 `responsabilidad-intelix`), un riesgo aceptado con fecha limite. **Cuando no.** Un falso
positivo del motor (por ejemplo, un detector que marca algo correcto) se corrige en el motor, no con una excepcion.

Archivo versionado del proyecto: `.intelix/certification-exceptions.json` (se carga solo si existe; `update` no lo toca).

```json
{
  "schemaVersion": 1,
  "exceptions": [
    {
      "id": "EXC-001",
      "control": "INFRA5",
      "estado_resultante": "na-justificado",
      "motivo": "El proyecto opera con dos ambientes (dev y prod); no existe ambiente qa.",
      "responsable": "persona@intelix.biz",
      "aprobado_por": "otra.persona@intelix.biz",
      "fecha": "2026-11-17",
      "vence": "2027-02-15",
      "evidencia": ["docs/despliegue/ambientes.md", "samconfig.toml"],
      "pendiente_confirmar": "Confirmar con el cliente que no habra ambiente qa.",
      "aplica_a": ["qa"]
    }
  ]
}
```

| Campo | Obligatorio | Regla |
|---|---|---|
| `id` | si | `EXC-NNN`, unico. |
| `control` | si | Debe existir en los estandares del perfil. |
| `estado_resultante` | si | `na-justificado`, `responsabilidad-intelix`, `diferido-piloto`, `parcial` o `cumplido`. |
| `motivo` | si | Minimo 20 caracteres. |
| `responsable` | si | Quien propone la excepcion. |
| `aprobado_por` | si, para controles Critico o Alto o estado `cumplido` | Distinto de `responsable`. |
| `fecha`, `vence` | si | `YYYY-MM-DD`. Vigencia maxima: 180 dias (`umbrales.json`). |
| `evidencia` | si | Lista no vacia. Las entradas que parecen rutas se verifican en el repositorio. |
| `pendiente_confirmar` | no | Marca la excepcion como pendiente de confirmacion y lo avisa en el informe. |
| `aplica_a` | no | `["qa"]` (por defecto), `["produccion"]` o ambos. |

Reglas del motor:

- El dictamen del motor se calcula siempre sin excepciones y se guarda en `dictamen_motor`. `dictamen` incluye las excepciones aplicadas. El **codigo de salida** sigue `dictamen`.
- Cada hallazgo exceptuado conserva `estado_original` y `evidencia_motor`, y lleva `excepcion` con el id.
- Una excepcion vencida **no se aplica**: queda en `excepciones.vencidas` y el informe lo avisa.
- Quedan `sin_efecto` las excepciones sobre un control fuera de alcance para el stack, que ya no esta abierto (por ejemplo, ya pasado a `responsabilidad-intelix` con `--responsable-devops intelix`) o que ya tiene ese estado. Las que no aplican al destino quedan en `no_aplica`.
- Un control Critico no puede pasar a `cumplido`. Los controles de `controles_no_excepcionables` (inicialmente `R1`) no admiten excepcion.
- Cualquier error de validacion termina con exit 3 y no genera informes. Los mensajes no repiten el motivo ni la evidencia.
- `resultado.json` suma `dictamen_motor` y `excepciones` (archivo, huella SHA-256, aplicadas, vencidas, sin efecto, no aplica y pendientes). Solo aparecen si el archivo existe.
- El informe agrega la fila de huella en la ficha, la comparacion con el dictamen del motor, avisos de vencidas o pendientes y la subseccion «Excepciones aprobadas» en la seccion 6.

Opciones: `--excepciones <ruta>` usa otro archivo; `--sin-excepciones` lo ignora y reproduce el resultado puro del motor.

## IAM: comodin en interfaces de red de Lambda en VPC

INFRA4 y R4 no marcan `Resource: "*"` cuando **todas** las acciones de esa misma sentencia son las de interfaces
de red que una Lambda necesita dentro de una VPC (`ec2:CreateNetworkInterface`, `ec2:DescribeNetworkInterfaces`,
`ec2:DeleteNetworkInterface`, `ec2:AssignPrivateIpAddresses`, `ec2:UnassignPrivateIpAddresses`). Es el permiso
estandar de ese caso, equivalente a la politica administrada `AWSLambdaVPCAccessExecutionRole`. La lista es cerrada y
vive en `lib/iam-comodines.js`. Cualquier otra accion en la sentencia, `NotAction` o `Action: "*"` mantiene el
hallazgo. Cuando solo hay sentencias eximidas, INFRA4 queda `cumplido` y la evidencia lo indica.

## Identidad del motor en el informe

Cada informe indica con que motor se genero: version de `intelix-cli`, commit, fecha de publicacion
(UTC) y huella SHA-256 del motor. Sirve para saber con que version se certifico y para detectar un
motor modificado despues de instalarse. No interviene en la puntuacion, el dictamen ni el codigo de
salida.

| Campo de `motor` en `resultado.json` | Origen |
|---|---|
| `origen` | `repositorio-plantilla` (package.json y Git), `template-lock` (lock junto al motor), `calculado` o `no-determinado` |
| `intelixCli`, `commit`, `publicadoUtc`, `rama`, `tag` | Del repositorio de la plantilla o del lock junto al motor (nunca del proyecto auditado) |
| `publicacion` | `publicada` (tag `vX.Y.Z`), `prerelease` (tag `vX.Y.Z-sufijo`), `no-publicada`, `con-cambios-locales` o `no-determinada` |
| `huellaSha256` | Calculada al ejecutar sobre los `.js`, `.json` y `.md` de `scripts/verificacion` (sin `README.md`), con saltos de linea normalizados |
| `coincideConLock` | `true` o `false` al comparar con `engineSha256` del lock; `null` si el lock no la trae |
| `proyecto.plantilla` | Lock del proyecto auditado: `tieneLock`, version, commit y `mismaVersionQueMotor` (informativo) |

- La huella la calcula `lib/identidad-motor.js`, la misma funcion que usa el build del CLI
  (`scripts/write-template-metadata.mjs`) para registrarla en el lock; por eso son comparables.
- Sin lock (proyectos anteriores) el informe declara "No determinada" y muestra solo la huella calculada.
- Si `coincideConLock` es `false`, el informe lleva un aviso: el motor se modifico despues de instalarse.
- El informe no consulta la red. Para confirmar que es la version mas reciente, comparar version, commit
  y fecha con el ultimo release del repositorio oficial; para actualizar, `intelix-cli update`.

## Ejemplos de mitigacion en los hallazgos

Cada hallazgo abierto de las secciones 4 y 5 incluye "Ejemplo de mitigación / Código referencial": un
fragmento antes/despues del catalogo `lib/mitigaciones.md`, que lee `lib/mitigaciones.js`.

- Un `## ID` por control (varios separados por comas) y bloques de codigo con `lenguaje` y `antes` o `despues`.
- Los bloques consecutivos del mismo rol se rotulan una sola vez. Un control sin `antes` se rotula
  "Configuración esperada".
- Son referenciales, no se ejecutan, no son evidencia y no cambian el dictamen.
- Un control sin entrada no muestra ejemplo.
- El catalogo es `.md` a proposito: los verificadores inspeccionan el codigo del proyecto y un mal ejemplo
  dentro de un `.js` o `.json` se leeria como un hallazgo real.
- Sin secretos literales (marcadores como `<valor-en-claro>`) y sin marcadores de plantilla con llaves dobles.
- `npm run test:certificacion-reportes` valida que cada ID exista en los estandares del motor.

## Salidas

En la carpeta de salida se generan tres artefactos:

- `certificacion-<proyecto>-<fecha>.json` — evidencia estructurada (para CI / el skill).
- `certificacion-<proyecto>-<fecha>.md` — acta legible.
- `certificacion-<proyecto>-<fecha>.html` — informe ejecutivo visual con las mismas ocho secciones del Markdown y el logo Beconsult INTELIX embebido.

## Dictamen y codigos de salida

| Dictamen | Regla | Exit code |
|----------|-------|-----------|
| **Apto** | Puntuacion ponderada >= 85% y sin criticos abiertos | 0 |
| **Con observaciones** | 70-84% y a lo sumo un Alto por categoria | 1 |
| **No apto** | < 70%, o >= 1 critico no cumplido, o multiples altos | 2 |
| (error de uso) | ruta invalida / falta argumento / `--alcance` no reconocido | 3 |

El codigo del dictamen en `resultado.json` (`dictamen.dictamen`) es **neutro**: es
el de esta tabla, esta definido en `DICTAMENES` (`lib/dictamen.js`) y no cambia con
`--alcance`. Desde 0.10.0 ya no va en mayusculas sostenidas ni lleva la puerta: los
pipelines deben usar el exit code.

La puerta se deriva de `proyecto.alcance` (`estandares`, o ausente/desconocido en un
`resultado.json` previo = QA; `completo` = produccion) y se muestra en:

| Donde | `estandares` | `completo` |
|-------|--------------|------------|
| Consola | `DICTAMEN: <codigo> para QA` | `DICTAMEN: <codigo> para produccion` |
| `dictamen.motivo` | "... para calidad." | "... para producción." |
| Acta .md/.html | Apto para QA / Con observaciones / No apto para QA | Apto para producción / Con observaciones / No apto para producción |

Los motivos de "Con observaciones" y "sin controles evaluables" no citan la puerta.

### Controles pendientes de evidencia (solo `--alcance completo`)

Con `--alcance estandares` (pase a QA) los controles `diferido-piloto` y `no-verificable` no
restan puntos ni bloquean: se listan para cerrarlos en las puertas G2, G4 y G5. Con
`--alcance completo` (pase a produccion) esos mismos controles quedan **pendientes de
evidencia** y el dictamen es **No apto** mientras haya alguno, porque POL-DES-001 v1.1
no admite veredicto favorable sin evidencia (9.1 y 9.6). Cada pendiente se cierra con
evidencia, se justifica como `na-justificado` con evidencia o se registra como desviacion
que bloquea. La lista queda en `dictamen.calculo.pendientes_evidencia` de `resultado.json`
y el motivo cita los ids. Si no se declara `--exposicion`, los controles de perimetro
(`P1` a `P4`) quedan diferidos y, por tanto, pendientes.

El bloqueo se controla con `reglas_dictamen.pendientes_bloquean_produccion` en
`umbrales.json` (`true` por defecto). Validar con el Lider de Ciberseguridad antes de
desactivarlo.
Los reportes leen tambien un `resultado.json` previo con los codigos viejos
(`APTO PARA QA`, `NO APTO PARA QA`, `Apto para QA`, ...) y los normalizan al codigo
neutro (`normalizarDictamen`).

Un hallazgo **Critico no cumplido** fija su categoria en 0% y fuerza **No apto**,
con independencia del agregado. Los estados **`na-justificado`**, **`diferido-piloto`**,
**`no-verificable`** y **`responsabilidad-intelix`** no penalizan la puntuacion, pero se listan.

## Ponderacion por categoria

| Categoria | Peso |
|-----------|------|
| Infraestructura (IaC/SAM, serverless, SQS, IAM) | 30% |
| Codigo (Python hexagonal, React, Design System, pruebas) | 25% |
| Seguridad (baseline R1-R7 verificable estaticamente) | 35% |
| DevOps (CI con SAST, despliegue por ambiente, health, deps) | 10% |

Para `mobile-kmp` se usa una categoría aislada **Móvil Kotlin/KMP** con peso 100%; las categorías
AWS/web no participan en ese dictamen.

Los pesos y umbrales viven en `umbrales.json` y se editan sin tocar codigo.

### Justificacion de la calificacion

`lib/dictamen.js` registra en `resultado.json` → `dictamen.calculo` el desglose que produce la
nota: por categoria, los controles que puntuaron (estado, peso por criticidad y puntos), el
porcentaje antes de aplicar la regla del critico abierto (`porcentaje_base`), la regla aplicada
y los controles que la dispararon (`disparadores`), y los que no puntuan (`no_puntuan`). Tambien
guarda la formula final (`terminos`, `suma_pesos`, `valor_exacto` y `puntuacion_total`). Las
categorias excluidas por aplicabilidad no entran en el promedio.

Cuando hay criticos abiertos, `dictamen.calculo.sin_criticos` guarda la nota y el dictamen que
resultarian al corregirlos. Con esos datos, el parrafo del dictamen de la seccion 2 explica en
una o dos frases por que no pasa: el control critico que lo bloquea y la nota que tendria al
corregirlo, o, sin criticos, el umbral que no alcanza y los controles abiertos que mas restan. El
formato del acta no cambia y los reportes no recalculan la nota. Un `resultado.json` previo sin
`dictamen.calculo` se sigue renderizando sin esa explicacion.

## Estandares como datos

Las reglas verificadas viven en `estandares/*.json` (una por categoria), con `id`,
`nombre`, `criticidad`, `regla` y `descripcion`, trazables a las fuentes vinculantes
(`docs/estandares/estandares-desarrollo-intelix.md`, `docs/estandares/seguridad-baseline.md`).
Agregar o ajustar un estandar es editar su JSON; el motor de puntuacion no cambia.

## Estructura del modulo

```
scripts/verificacion/
├── analizador.js            # CLI / orquestador (punto de entrada)
├── umbrales.json            # pesos, umbrales y reglas de dictamen
├── estandares/              # definiciones de estandares (datos)
│   ├── infraestructura.json
│   ├── codigo.json
│   ├── seguridad.json
│   └── devops.json
├── verificadores/           # un verificador por categoria
│   ├── infraestructura.js
│   ├── codigo.js
│   ├── seguridad.js
│   └── devops.js
├── reportes/                # generadores de salida
│   ├── markdown.js          # informe ejecutivo en ocho secciones
│   ├── html.js              # misma estructura con identidad visual INTELIX
│   ├── idiomas.js           # textos en espanol e ingles
│   └── logo-beconsult.png   # logo embebido en el HTML
└── lib/                     # utilidades y motor
    ├── fs-scan.js           # escaneo seguro (no vuelca secretos)
    ├── ingesta.js           # deteccion de artefactos
    ├── dictamen.js          # puntuacion y dictamen
    ├── identidad-motor.js   # version, fecha de publicacion y huella del motor
    ├── mitigaciones.js      # lee el catalogo de ejemplos de mitigacion
    └── mitigaciones.md      # catalogo de ejemplos (revisable como documento)
```

## Uso como puerta en CI

El motor devuelve un exit code por dictamen, asi que puede usarse como gate:

```yaml
certificacion_estandares:
  stage: test
  script:
    - node scripts/verificacion/analizador.js --proyecto . --formato json,html
  # exit 0/1 pasan; exit 2 (No apto) falla el job
  artifacts:
    paths:
      - docs/certificaciones/
```

## Que es y que no es

- **Es** analisis estatico: detecta ausencia de IaC, framework de frontend,
  concatenacion de SQL, CORS abierto, secretos embebidos, falta de CI de seguridad, etc.
- **No es** analisis dinamico: no hace DAST, pentest ni prueba la app corriendo.
  Esos controles se marcan **diferidos al piloto** y se resuelven con la app desplegada.
- Los hallazgos **`no-verificable`** requieren revision manual (para eso esta el skill).

## Limitaciones

- Las reglas son heuristicas: pueden producir falsos positivos/negativos en bordes.
  El skill `/intelix-certificacion` existe justamente para interpretar esos casos.
- La puntuacion es una guia objetiva reproducible; el criterio final sobre
  excepciones (p. ej. un stack no estandar aprobado por Arquitectura) lo aporta el
  humano via el skill, registrando un ADR.
