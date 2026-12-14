---
name: intelix-certificacion
description: "Certifica si un desarrollo entregado cumple con los estandares INTELIX de desarrollo, infraestructura y seguridad, y emite un dictamen Apto / Con observaciones / No apto para QA o producción. Ejecuta el motor determinista de verificacion (scripts/verificacion/), interpreta los hallazgos ambiguos, valida los N/A justificados y redacta un acta de certificacion. Usar para: certificar proyecto, certificacion de cumplimiento, verificar estandares INTELIX, es apto para QA, auditoria de cumplimiento, dictamen de estandares, revisar proyecto entregado, certificar despliegue."
---

# Skill: Certificacion de Cumplimiento de Estandares INTELIX

Este skill es la **capa interpretativa (para humanos)** del framework hibrido de
verificacion y certificacion. Conduce la certificacion de un desarrollo entregado
contra los estandares INTELIX y produce un **acta legible** con el dictamen.

> **Modelo hibrido (no lo rompas):**
> - El **motor** (`scripts/verificacion/`) es **determinista**: mismo input, mismo
>   dictamen. Es la fuente de verdad de la puntuacion. Tambien corre solo en CI.
> - Este **skill** es **interpretativo**: ejecuta el motor, aplica criterio en los
>   bordes que el analisis estatico no resuelve y redacta el acta.
> - **Regla inquebrantable:** el skill **NUNCA recalcula** la puntuacion ni el
>   dictamen. Consume el `resultado.json` del motor tal cual.

## Cuando se activa

El usuario pide certificar/verificar un proyecto entregado, o pregunta si un
desarrollo es apto para QA respecto a los estandares INTELIX.

## Entradas requeridas

- **Ruta del proyecto a auditar** (carpeta o repo clonado). Si falta, pedirla.
- **Exposicion de la app** (OBLIGATORIO preguntar si no se indica): `publica`
  (expuesta a internet) o `corporativa` (solo red interna). Determina si los
  controles de perimetro (WAF, HTTPS/TLS, CORS estricto, IdP/MFA) son exigibles.
  En `publica` un CORS abierto o una cookie no-secure pasan a **critico**; en
  `corporativa` esos controles se marcan N/A. Se pasa al motor con `--exposicion`.
- **Destino de la certificacion** (OBLIGATORIO preguntar, siempre, antes de
  ejecutar el motor): preguntar textualmente
  "¿La certificación es para el pase a QA o para el pase a producción?".
  - No inferir el destino del contexto, del nombre de la rama, de certificaciones
    anteriores ni de la forma del pedido, y no asumir el default del motor.
  - Si el usuario no responde o la respuesta es ambigua, repreguntar; mientras no
    haya respuesta explicita, **no se ejecuta la certificacion**.
  - Mapeo unico al motor (el alcance se pasa siempre explicito con `--alcance`):

    | Destino indicado | `--alcance` | Exigibles |
    |------------------|-------------|-----------|
    | Pase a QA | `estandares` | Desarrollo, arquitectura, BD y seguridad, SIN pruebas |
    | Pase a produccion | `completo` | Lo anterior mas pruebas/cobertura |

  - El acta deja constancia del destino: fila "Destino de la certificación" en la
    ficha tecnica (seccion 1 del informe) y campo `proyecto.destino` (`qa` |
    `produccion`) en `resultado.json`. El motor deriva ambos del alcance; el skill
    no los recalcula.
- **Idioma del informe** (preguntar si no se indica): `es` o `en`. Se pasa al motor
  con `--idioma`. El acta se redacta en ese idioma, con su gramatica y su
  ortografia. Espanol: acentos y puntuacion del castellano. Ingles: ortografia
  estandar. No mezclar los dos en el mismo informe.

## Fuentes de verdad (vinculantes)

En proyectos generados con `intelix-cli` (esta plantilla):

- `.intelix/applicability-policy.json` — perfiles técnicos aplicables, dominios disponibles y
  estado de soporte de la certificación. Leerlo antes de ejecutar el motor. Si
  `certification.status` es `unsupported`, no emitir ni reinterpretar un dictamen AWS/React como
  certificación integral del proyecto.
- `docs/estandares/estandares-mobile-kmp-intelix.md` — controles MOB1–MOB8 para preparación
  técnica móvil. Su dictamen no equivale a aprobación de Google Play o App Store.
- `docs/estandares/estandares-desarrollo-intelix.md` — desarrollo, IaC, React, hexagonal.
- `docs/estandares/seguridad-baseline.md` — baseline R1–R14. R1 cubre codigo, configuracion y
  canal de IA; su anexo de respuesta define como rotar y registrar un secreto expuesto.
- `docs/estandares/seguridad-equipo-intelix-v1.2.md` — norma del equipo de Seguridad de Intelix: los
  26 controles (R#/P#/C#), las puertas G0–G5 y los bloqueos absolutos BA-1/BA-2/BA-3. Es una norma de
  seguridad (no de aplicaciones) y prevalece sobre el baseline ante discrepancia; su seccion 8 mapea
  cada control a NOR-DES-001 / NOR-SEG-DES-01. El motor automatiza el subconjunto verificable por
  analisis estatico; el resto queda como verificacion diferida.
- `SEGURIDAD.md` (raiz del proyecto) — check de seguridad de cada commit (bloques S/M/D). Su bloque D
  es el checklist de 26 controles de la norma v1.2.
- `.kiro/steering/seguridad-baseline.md` — misma baseline para el agente.
- `docs/guides/gobierno-iadlc-intelix.md` — gates, clasificacion y Gate 0.
- Reglas del motor: `scripts/verificacion/estandares/*.json`.
- Ejemplos de mitigacion: `scripts/verificacion/lib/mitigaciones.md` (catalogo referencial; no es fuente de reglas).

No inventes reglas: cada hallazgo cita su fuente (documento/seccion o control R#).

## Frontend con AWS Amplify (CI/CD, WAF, TLS/hosting e identidad gestionados en consola)

El motor detecta AWS Amplify cuando existe al menos una senal fuerte de hosting/infraestructura
(`amplify.yml`/`amplify.yaml` o carpeta `amplify/`), y registra `aws-amplify`/`@aws-amplify/*`
en `package.json` como senal complementaria (la dependencia del SDK por si sola no activa las
excepciones de hosting). Cuando hay Amplify, los controles cuya evidencia vive en la consola de
AWS Amplify (no en archivos del repositorio) **no se marcan como amenaza ni bloquean el dictamen**:
pasan a `diferido-piloto` (igual que los demas controles que exigen app desplegada) con una
advertencia explicita de donde verificarlos.

- **`DEVOPS1`/`R5` — pipeline CI/CD y SAST/escaneo de dependencias:** si no hay
  `.gitlab-ci.yml` pero hay Amplify, el build/deploy del frontend lo gestiona el CI/CD
  integrado de Amplify (buildSpec en consola). `R5` es `hard_stop`; sin esta excepcion forzaria
  **No apto** solo por no encontrar un archivo que, con Amplify, no tiene por que existir.
- **`P1` — WAF:** si la app es `publica` y no hay WAF en IaC pero hay Amplify, el WAF del
  frontend se integra desde la consola de Amplify.
- **`P2` — HTTPS/TLS, hosting y dominio:** si no hay terminacion TLS en IaC pero hay Amplify,
  el certificado SSL/TLS, el dominio y la distribucion los gestiona Amplify Hosting. Una
  cookie insegura detectada en codigo real sigue marcandose `no-cumplido`: eso si es evidencia
  del repositorio, Amplify no la justifica.
- **`P4` — identidad gestionada (Cognito/MFA):** si no se detecta IdP en codigo/IaC pero hay
  Amplify, Amplify Auth puede estar gestionando Cognito/MFA desde la consola sin dejar rastro
  en el codigo auditado.
- **`R1` — secretos:** la auditoria del repositorio no cambia. Si se detecta Amplify, se agrega
  una nota de que las variables de entorno del frontend se configuran en la consola de Amplify
  y deben revisarse alli tambien.

En el acta, estos hallazgos aparecen en la seccion **6. Estado de controles validados y
conformidad**, tabla de no verificables/diferidos — nunca en la seccion de fortalezas ni como
hallazgo critico/alto abierto. El auditor no reclasifica estos estados: los redacta tal como
los entrega el motor y, si hace falta, agrega una interpretacion aparte (ver seccion
**3. Interpretar hallazgos ambiguos**) aclarando que la verificacion efectiva de Amplify queda
pendiente de evidencia de consola (captura de pantalla o export de configuracion), no de
analisis estatico del repositorio.

## R1 en el canal de IA (R1.a / R1.b / R1.c)

R1 no se limita al codigo: cubre tambien el canal de IA. La evidencia de R1 que entrega el motor
puede citar tres variantes:

- **R1.a** — secreto embebido en codigo o configuracion.
- **R1.b** — secreto en un artefacto de entrada humana: Product-Definition, `HANDOFF_PROMPT`
  o audit de AI-DLC.
- **R1.c** — secreto en un artefacto producido por el agente: registros de AI-DLC y tracking.

La evidencia llega siempre enmascarada como `<SECRETO:tipo>`. El skill la redacta tal cual: no
recalcula el dictamen, no reclasifica la variante y no copia ni reconstruye el valor.

- **Limitacion:** el audit de AI-DLC esta gitignoreado. Una certificacion sobre un clon limpio
  (por ejemplo, en CI) puede no verlo; dejarlo explicito en el acta cuando aplique.
- **Respuesta:** si hay un hallazgo R1.b o R1.c, la solucion recomendada incluye el
  procedimiento de respuesta del anexo de `docs/estandares/seguridad-baseline.md`: rotar el
  secreto y registrar el incidente.

## Identidad del motor en el informe (version, fecha de publicacion y huella)

Cada informe indica con que motor se genero, para saber con que version del skill y del motor se
certifico y para detectar un motor alterado. El dato sale de `motor` en `resultado.json`
(`scripts/verificacion/lib/identidad-motor.js`); el skill lo copia y **no lo recalcula**.

El informe responde por separado dos preguntas:

1. **Con que estandares se evaluo** (bloque `motor`): el motor que ejecuto la certificacion.
2. **Como se construyo el proyecto auditado** (`proyecto.plantilla`): si tiene lock de
   `intelix-cli` y con que version. Un proyecto hecho sin `intelix-cli` se certifica con las mismas reglas.

Donde corre el motor determina de donde salen sus datos:

| Donde corre el motor | Fuente | Datos |
|----------------------|--------|-------|
| Repositorio de la plantilla (`template_base` / `intelix-cli`) | `package.json` y Git | Version, commit, fecha, rama, tag y cambios locales |
| Instalado en un proyecto (`<proyecto>/scripts/verificacion`) | `<proyecto>/.intelix/template-lock.json` | Version, commit, fecha y tag del lock; huella comparada |
| Copiado a otro lugar | Ninguna | Solo la huella calculada |

**Version publicada = tag `vX.Y.Z` en el commit**, igual a la version del paquete:

| Estado | Condicion | Uso del informe |
|--------|-----------|-----------------|
| ✅ Versión publicada | Tag `vX.Y.Z` y sin cambios locales | Certificacion oficial |
| 🟡 Versión de prueba | Tag `vX.Y.Z-sufijo` (por ejemplo `-dev.1`) y sin cambios locales | Solo pruebas |
| 🟡 No publicada | Ningun tag de la version apunta al commit | No es certificacion oficial |
| 🛑 Con cambios locales | Cambios sin commitear en el motor, o huella distinta a la del lock | No es certificacion oficial |

Reglas:

- La version **no** es una version propia del skill: skill, motor y reglas se distribuyen juntos en
  cada release de `intelix-cli`, asi que esa version identifica el conjunto.
- El lock del motor se lee junto al motor, nunca del proyecto auditado. El lock del proyecto
  auditado solo informa con que plantilla se construyo.
- Si un dato no se puede determinar se dice; nunca se inventa una version, una fecha ni un estado.
- La identidad no interviene en la puntuacion, el dictamen ni el codigo de salida.
- El acta lleva un aviso si la version no esta publicada, si es de prueba, si hay cambios locales
  o si el proyecto se genero con otra version de la plantilla.

El informe no consulta la red: el tag dice si la version estaba aprobada, no si es la ultima.
Para confirmar que es la mas reciente, comparar el tag con el ultimo release del repositorio oficial.
Para actualizar un proyecto: `intelix-cli update`.

## Ejemplos de mitigacion en los hallazgos

Bajo cada hallazgo abierto (secciones 4 y 5) el informe incluye **Ejemplo de mitigación / Código
referencial**: un fragmento "Antes / Después" que ilustra como resolver la brecha. Por ejemplo, pasar
de `Resource: '*'` a un ARN explicito, o de SQL concatenado a una consulta parametrizada.

- Salen del catalogo `scripts/verificacion/lib/mitigaciones.md`, una entrada por control. Se revisan
  como documento y se amplian editando ese archivo, no el codigo del motor.
- Son referenciales: no se ejecutaron. Se adaptan a los nombres, ARNs y versiones del proyecto.
- Son estaticos por control: el mismo hallazgo produce siempre el mismo ejemplo.
- No son evidencia, no cambian la puntuacion ni el dictamen y no sustituyen la "Solucion recomendada".
- Un control sin entrada en el catalogo no muestra ejemplo; el skill no lo redacta por su cuenta.
- Si el control detecta un patron concreto, el ejemplo empieza por "Antes". Si el control detecta
  una ausencia (falta WAF, falta pipeline), se rotula "Configuración esperada".
- Nunca incluyen secretos: se usan marcadores como `<valor-en-claro>`.

## Flujo del skill

### 1. Preparar
- Confirmar la ruta del proyecto y validar que existe y es legible.
- Leer `.intelix/applicability-policy.json` cuando exista. Un estado `review-required` exige dejar
  explícita la limitación en el acta; un estado `unsupported` detiene la certificación.
- Si `enabledDomains` contiene `mobile-kmp` y el proyecto no es React Native, el motor evalúa
  únicamente MOB1–MOB8 y el acta debe declarar que no cubre firma, publicación ni políticas
  vigentes de tiendas.
- El motor detecta el stack (React Native/Expo, frontend web, servidor Node o Python, IaC, KMP) y
  evalúa solo los controles aplicables. Los que no aplican no aparecen en el acta ni en el
  dictamen; quedan en `resultado.json` → `aplicabilidad.evaluacion.controles_excluidos`. No
  reintroducirlos en el acta ni recalcular el dictamen con ellos. `--aplicabilidad completa`
  reproduce la evaluación anterior solo si el usuario la pide expresamente.
- Responsable del CI/CD (preguntar en cada certificación): preguntar quién administra el pipeline y el
  despliegue de esta aplicación, el proyecto o Intelix. Lo habitual es que Intelix asuma el CI/CD
  (R5, DEVOPS1); sugerirlo como respuesta por defecto, pero la decisión se toma para cada aplicación
  y no se da por supuesta. Dejar la respuesta en el acta.
  - Intelix: ejecutar el motor con `--responsable-devops intelix`. DEVOPS1, DEVOPS2 y R5 abiertos se
    informan como «Responsabilidad de Intelix» y no restan puntos. No presentarlos como brechas del cliente.
  - Proyecto: ejecutar sin la opción; esos controles puntúan al proyecto.
- Ambiente de QA (INFRA5): lo habitual es que el proyecto tenga ambiente `qa`, para que el cliente
  pueda certificar. Preguntar al usuario si el proyecto tendrá ambiente `qa` y dejar la respuesta en el acta:
  - Sí (o sin respuesta): el hallazgo INFRA5 se mantiene como brecha a corregir; no crear excepción.
  - No: registrar una excepción `na-justificado` para INFRA5 en `.intelix/certification-exceptions.json`
    (con motivo, responsable, aprobador, vencimiento y `pendiente_confirmar` para validarlo con el cliente),
    de modo que el acta muestre la decisión y su estado de confirmación.
- No modificar ni ejecutar codigo del proyecto auditado (analisis estatico, solo
  lectura).

- Excepciones de certificación: si existe `.intelix/certification-exceptions.json`, el motor las aplica y el
  informe muestra el dictamen del motor y el dictamen con excepciones. Solo se proponen para **decisiones**
  (alcance, responsabilidad, riesgo aceptado con vencimiento), nunca para tapar un falso positivo del motor:
  un falso positivo se reporta y se corrige en el motor. No crear ni editar excepciones sin que el usuario
  indique motivo, responsable y, en controles Crítico o Alto, un aprobador distinto. No editar
  `resultado.json` a mano. Ver `scripts/verificacion/README.md`, sección «Excepciones de certificacion».

### 1.1 Confirmar que el motor es una version publicada (antes de ejecutar)
El acta solo es certificacion oficial si el motor que la genero tiene el tag `vX.Y.Z` de la plantilla.
Elegir de donde corre el motor segun el caso:
- **Proyecto generado con `intelix-cli`:** correr el motor del propio proyecto
  (`scripts/verificacion/`). Su `.intelix/template-lock.json` registra la version y el tag. Si el lock es
  anterior o no trae tag, actualizar con `intelix-cli update --template-upgrade`.
- **Proyecto sin `intelix-cli` o sin motor propio:** usar un clon de `template_base` posicionado en el tag
  (`git fetch origin --tags` y `git switch --detach vX.Y.Z`, con X.Y.Z la version publicada mas reciente) y
  apuntar al proyecto con `--proyecto <ruta>`. El tag y el repositorio son los que identifican el motor.
- **No** copiar `scripts/verificacion/` a otra carpeta ni extraerlo con `git archive` o un zip: sin
  repositorio ni lock el informe sale con "publicacion no determinada".
Despues de ejecutar, leer la identidad del motor (`motor` en `resultado.json`, filas "Estado de
publicacion del motor" y "Version del motor" del acta):
- **Publicada:** continuar. Dejar el tag en el acta.
- **No publicada, no determinada o con cambios locales:** decirlo al usuario antes de entregar el informe, no
  presentarlo como certificacion oficial y repetir con el motor correcto. Si el tag no existe, pedir al lider o
  Maintainer de `template_base` que lo cree (README del CLI, "Publicar una version").
### 2. Ejecutar el motor determinista
```
node scripts/verificacion/analizador.js --proyecto <ruta> --exposicion <publica|corporativa> --alcance <estandares|completo> --idioma <es|en>
```
- `--alcance` va SIEMPRE explicito, con el valor que sale del destino confirmado
  por el usuario (QA -> `estandares`, produccion -> `completo`). Nunca omitirlo
  para que el motor aplique su default.
- El motor produce `resultado.json` (inventario, hallazgos por estandar,
  puntuaciones por categoria y dictamen) y, si se pide, el informe HTML y el
  Markdown ejecutivo (mismas ocho secciones).
- El motor esta implementado en Node.js (no requiere Python ni dependencias
  externas; corre con el runtime que la plantilla ya exige). Genera en la carpeta
  de salida: `certificacion-<proyecto>-<fecha>.json`, `.md` y `.html`.
- Codigos de salida del motor: 0 = `Apto`, 1 = `Con observaciones`,
  2 = `No apto`, 3 = error de uso. Utiles para usar el motor como puerta
  en CI. En CI compara el exit code, no el texto del dictamen.
- El codigo del dictamen en `resultado.json` (`dictamen.dictamen`) es neutro:
  siempre uno de `Apto`, `Con observaciones` o `No apto`, sin importar el
  alcance. La puerta sale del alcance y se ve en la linea de consola
  (`DICTAMEN: <codigo> para QA` o `... para produccion`), en `dictamen.motivo`
  y en la etiqueta del acta (ver **Reglas del dictamen**).

### 3. Interpretar hallazgos ambiguos (valor del skill)
Sobre el `resultado.json` (sin alterarlo), aplicar criterio en:
- **Posibles falsos positivos:** un `Resource: "*"` que el motor marca critico pero
  que tiene una justificacion legitima documentada.
- **Dependencias dudosas dominio->AWS:** confirmar si es acoplamiento real o un
  patron aceptado.
- **N/A justificado:** exigir SIEMPRE una justificacion explicita antes de aceptar
  un control como N/A, coherente con la precedencia de decision del baseline
  (aplicabilidad -> regla explicita -> severidad -> hard_stop).
- **Diferidos al piloto:** confirmar que los controles que requieren app desplegada
  (WAF, CORS runtime, Cognito/MFA, tenant/IDOR, S3, Guardrails de Bedrock,
  monitoreo) quedan como **diferidos**, nunca como cumplidos. Lo mismo aplica a los
  controles que el motor difiere por deteccion de AWS Amplify (pipeline, WAF, TLS/hosting,
  identidad del frontend): ver seccion **Frontend con AWS Amplify** de este skill.

Registrar cada interpretacion como anotacion aparte; el `resultado.json` de origen
permanece intacto.

### 4. Redactar el acta de certificacion (Markdown y HTML)
El Markdown es el informe ejecutivo. Sigue la seccion interna
**Forma del informe ejecutivo (ocho secciones)** de este mismo skill: ocho
secciones, de la ficha tecnica a la matriz de trazabilidad. El motor ya lo
escribe en `reportes/markdown.js`. El texto sale solo del `resultado.json` de
esta ejecucion. No reutilices redaccion de certificaciones anteriores. Si el
alcance es `estandares`, el informe no habla de pruebas. Si el alcance es
`completo`, informa los controles de prueba de esta ejecucion.

Si el auditor agrega interpretaciones, van dentro de la seccion del hallazgo
que interpretan. No cambian el dictamen, la puntuacion ni la evidencia.

El HTML replica las mismas ocho secciones. Identidad visual, la misma de las
presentaciones INTELIX:

- Tipografia: Segoe UI.
- Tinta `#0A1F44`, azul `#1E5AE8`, cian `#00C2D1`, papel `#F5F7FB`.
- Cabecera: degradado `#100e0c` → `#0c1830` → `#0a3a72` → `#0d78b0` → `#18c8c4`.
- Logo Beconsult INTELIX en banda blanca sobre el degradado.
- Dictamen: verde `#12B886` si es apto, ambar `#F5A524` si hay observaciones,
  rojo `#E5484D` si no es apto.
- Prioridad y estado usan pastillas con el fondo claro de las presentaciones
  (`#E3F8EF`, `#FDF1DC`, `#FCE7E8`, `#E7F0FF`), con texto oscuro. No pintes el
  texto en blanco sobre un color saturado.

Al redactar el Markdown, aplica la seccion **Forma del informe ejecutivo
(ocho secciones)** de este skill.
Nunca incluir secretos, tokens, credenciales ni PII (R7).

## Forma del informe ejecutivo (ocho secciones)

El acta se arma a partir del `resultado.json` del motor (o del acta en bruto).
El dictamen y la puntuacion se copian tal como vienen: no se recalculan. El
motor escribe esta forma en Markdown y en HTML; si redactas a mano, replica las
mismas tablas y las mismas ocho secciones. Forma general: tablas, no muros de
viñetas.

### 1. Encabezado y ficha tecnica

Tabla de dos columnas `Campo` | `Valor`. Filas: Proyecto, Fecha de evaluacion,
Destino de la certificación ("Pase a QA" o "Pase a producción"; en ingles,
"Certification target": "Promotion to QA" / "Promotion to production"; sale de
`proyecto.destino`), Estado del dictamen (simbolo + etiqueta del acta),
Calificacion global (`[n] % / 100 %`). El simbolo acompaña al codigo del motor: 🛑 con
`No apto`, 🟡 con `Con observaciones`, ✅ con `Apto`. La etiqueta visible
depende del alcance:

| Codigo del motor | Alcance `estandares` (es / en) | Alcance `completo` (es / en) |
|------------------|--------------------------------|------------------------------|
| ✅ `Apto` | Apto para QA / Fit for QA | Apto para producción / Fit for production |
| 🟡 `Con observaciones` | Con observaciones / With observations | Con observaciones / With observations |
| 🛑 `No apto` | No apto para QA / Not fit for QA | No apto para producción / Not fit for production |

Sin alcance o con un alcance desconocido se usa la etiqueta de `estandares`.

Ademas, la ficha lleva las filas de identidad. Salen de `motor` y `proyecto.plantilla` de
`resultado.json`: el skill las copia y no las calcula.

- **Versión del motor de certificación:** `v<intelix-cli> | Commit: <7 caracteres> | Fecha de publicación: <AAAA-MM-DD HH:MM UTC>`
  ("Fecha del commit" cuando la version no esta publicada).
- **Estado de publicación del motor:** ✅ publicada, 🟡 versión de prueba, 🟡 no publicada o
  🛑 con cambios locales, mas la fuente del dato.
- **Huella del motor (SHA-256):** los 16 primeros caracteres y su estado (coincide con el lock,
  calculada al ejecutar, o NO coincide).
- **Plantilla del proyecto auditado:** version de `intelix-cli` con que se genero el proyecto, o
  "Sin lock de intelix-cli".

El pie del informe repite la identidad. Si el motor no pudo determinar un dato, el informe lo dice
("No determinada" o "n/d"); no se inventa.

### 2. Resumen ejecutivo y dictamen de calidad (o de producción)

El titulo depende del alcance: "Resumen ejecutivo y dictamen de calidad" con
`estandares` y "Resumen ejecutivo y dictamen de producción" con `completo`.

- Una frase con la puerta que corresponde al alcance (calidad con `estandares`,
  producción con `completo`): autoriza o rechaza la promocion.
- **Fortalezas del sistema evaluado:** tabla `Estandar evaluado` | `Ref` |
  `Evidencia`. Solo controles en estado cumplido.
- **Puntos clave de cierre:** tabla `Estandar evaluado` | `Ref` | `Prioridad` |
  `Evidencia`. Criticos abiertos primero; luego prioridad alta o media. No
  mezclar aqui los no verificables ni los N/A.
- Cada fila sale de un hallazgo del origen. No agregues un riesgo o una
  fortaleza que el informe no traiga.

### 3. Evaluacion por dominio tecnico

Tabla con columnas `Dominio Tecnico` | `Peso Ponderado` | `Cumplimiento (%)` |
`Nivel de Riesgo` | `Estado de la Puerta`. El nivel de riesgo y el estado de la
puerta se leen de la puntuacion y de si el dominio tiene un critico abierto. No
se estiman con otro criterio.

### 4. Hallazgos criticos y bloqueadores (Prioridad 1 - Inmediata)

- Titulo descriptivo en lenguaje de negocio con la referencia al codigo al final
  entre corchetes. Ej: `### Presencia de Secretos y Credenciales Embebidas en Codigo [Ref: R1]`.
  El titulo es el nombre del control en el origen; no lo sustituyas por otro.
- Para cada hallazgo critico, una tabla de dos columnas `Campo` | `Valor`:
  - **Brecha / Evidencia:** detalle exacto extraido del reporte.
  - **Riesgo e impacto:** solo la criticidad registrada por el motor. No añadas
    impacto financiero, operativo o de negocio que el origen no mencione.
  - **Solucion recomendada:** la correccion que trae el reporte.
  - **Ejemplo de mitigación / Código referencial:** bloque "Antes / Después" debajo de la tabla,
    tomado tal cual del catalogo del motor para ese control. No se redacta ni se adapta a mano.

### 5. Hallazgos de riesgo alto y medio (Prioridad 2 - Requerido antes de produccion)

- Agrupar por dominio tecnico (Infraestructura, Seguridad, DevOps, Codigo).
- Una tabla por dominio: `Estandar evaluado` | `Ref` | `Prioridad` |
  `Brecha / Evidencia` | `Solucion recomendada`.
- Un control de prioridad baja que este abierto tambien se lista aqui, con su
  prioridad, para no omitirlo.
- Debajo de cada tabla, el bloque **Ejemplo de mitigación / Código referencial** de cada control
  que tenga entrada en el catalogo del motor.

### 6. Estado de controles validados y conformidad

- Primero, tabla de controles **cumplidos:** `Ref` | `Estandar evaluado` |
  `Evidencia`.
- Despues, tabla de **no verificables, N/A justificados o diferidos:** `Ref` |
  `Estandar evaluado` | `Estado actual` | `Evidencia`. No los presentes como
  fortalezas.

### 7. Plan recomendado de remediacion

- Una linea de ruta:
  `[ Fase 1: Remediacion critica ] ──► [ Fase 2: Robustecimiento ] ──► [ Fase 3: Re-certificacion ]`.
- Tabla `Fase` | `Alcance` | `Controles` con los codigos que correspondan. La
  fase 3 es volver a certificar este desarrollo. No inventes fechas ni
  responsables.

### 8. Anexo: leyenda y matriz de trazabilidad tecnica (obligatorio al final)

Tabla final con TODOS los codigos de control presentes en el informe:
`Codigo de Control` | `Dominio Tecnico` | `Descripcion del Estandar Evaluado` |
`Estado Actual`.

### Reglas de redaccion y calidad

- **No inventar ni omitir datos:** conservar al 100 % la fidelidad de las
  evidencias, porcentajes, rutas y archivos del origen.
- **Ejemplos de mitigacion:** son material de referencia del catalogo del motor, no evidencia ni
  parte del hallazgo. No cambian la puntuacion ni el dictamen. Si un control no tiene ejemplo en el
  catalogo, no se escribe uno por cuenta propia.
- **Tono:** profesional, directo, libre de adjetivos superfluos y orientado a la
  gestion de riesgos.
- **Formato:** solo tablas Markdown simples, viñetas y negritas para jerarquizar.
- No comparar este desarrollo con otro proyecto, con la plantilla, con una
  version anterior ni una categoria con otra. Sin formulaciones de contraste
  ("a diferencia de", "en lugar de", "mientras que", "mejor que", "peor que").
- **Idioma:** el seleccionado en la entrada. Gramatica y acentuacion de ese
  idioma en todo el acta, titulos incluidos. El codigo de dictamen del motor se
  conserva.
- Nunca incluir secretos, tokens, credenciales ni datos personales. Si la
  evidencia cita una ruta, conserva la ruta y no copies el valor secreto. La
  evidencia de R1 (R1.a/R1.b/R1.c) se copia con su marcador `<SECRETO:tipo>`
  tal como la entrega el motor.

## Reglas del dictamen (las fija el motor, el skill solo las explica)

- ✅ **Apto:** puntuacion total >= 85% y cero criticos abiertos.
- 🟡 **Con observaciones:** 70-84% y a lo sumo un Alto por categoria; requiere plan.
- 🛑 **No apto:** < 70% o dos o mas criticos abiertos.
- Cualquier **critico** aplicable no cumplido fuerza su categoria a 0% y dictamen
  **No apto**, sin importar el agregado.
- Para explicar por qué no pasa, usar el párrafo del dictamen de la sección 2 del acta, que sale
  de `dictamen.calculo` en `resultado.json` (incluida la nota que tendría al corregir los
  críticos, `sin_criticos`). No rehacer la cuenta a mano.
- Estos son los codigos neutros del motor (`resultado.json`) y no cambian con el
  alcance. **Puerta:** se deriva del alcance (`estandares`, ausente o desconocido
  = QA; `completo` = producción). Con `estandares` la consola imprime
  `DICTAMEN: <codigo> para QA`, el `motivo` cierra con "para calidad" y el acta
  muestra "Apto para QA" / "No apto para QA"; con `completo`, la consola imprime
  `DICTAMEN: <codigo> para produccion`, el `motivo` cierra con "para producción"
  y el acta muestra "Apto para producción" / "No apto para producción".
- Exit codes: 0 Apto, 1 Con observaciones, 2 No apto, 3 error de uso. En CI
  compara el exit code, no el texto.
- Un control **diferido al piloto** o **N/A justificado** no penaliza, pero se lista.

## Restricciones

- Solo lectura sobre el proyecto auditado; no ejecuta su codigo.
- No avanza el estado del workflow AI-DLC ni aprueba gates.
- No recalcula la puntuacion: el motor es la fuente de verdad.
- El motor debe poder correr sin este skill (puerta de CI).

## Salidas

- `certificacion-<proyecto>-<fecha>.json` (del motor) — evidencia determinista.
- `certificacion-<proyecto>-<fecha>.html` (del motor) — las mismas ocho secciones
  que el Markdown, con la identidad visual INTELIX.
- **Informe ejecutivo en Markdown** (del motor, segun la seccion interna
  **Forma del informe ejecutivo (ocho secciones)**) — ocho secciones para
  gerencia, con la matriz de trazabilidad al final.

Por defecto el motor escribe en `<proyecto>/docs/certificaciones/`.
- Informar al usuario la ruta exacta donde quedaron los archivos al terminar. No dejarlos en carpetas
  temporales ni en Descargas sin avisar.
- Los informes sueltos de `docs/certificaciones/` son locales: la plantilla los ignora en git.
- El **acta de una certificacion que se usara como soporte** (auditorias internas o externas, pase a
  produccion) se conserva en `docs/certificaciones/aprobadas/`, que **si se versiona**. Se confirma en git
  junto con la rama y el commit evaluados, el destino, la exposicion y el tag del motor. No editar el acta.
- Si el proyecto auditado se clono solo para certificar, entregar el acta al responsable del repositorio
  original para que la confirme alli; el clon temporal no es un archivo de evidencia.
