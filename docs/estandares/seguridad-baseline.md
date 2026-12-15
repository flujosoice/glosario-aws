# Baseline de seguridad INTELIX (R1–R14)

Documento compartible del equipo. Cada unidad de trabajo cierra estos controles como
**cumplido**, **no-cumplido**, **N/A-justificado** o **diferido-piloto**.

Los marcados HARD-STOP bloquean el cierre de la unidad o el despliegue.

> **Gobernanza: norma del equipo de Seguridad de Intelix.** Este baseline es el instrumento operativo
> de la plantilla para aplicar la norma del equipo de Seguridad de Intelix. La norma completa —26
> controles, 6 fases (G0–G5), bloqueos absolutos y desarrollo asistido por IA— vive en
> `docs/estandares/seguridad-equipo-intelix-v1.2.md` y es **de seguridad, no de aplicaciones**. Ante
> discrepancia, prevalece esa norma (y, sobre ella, el repositorio normativo corporativo). Los
> esquemas de identificadores conviven y **no se renumeran**: R1–R14 (este baseline), R#/P#/C# (norma
> v1.2) y S/M/D (`SEGURIDAD.md`, el check de cada commit).

| ID | Control | Fase | Stop |
|----|---------|------|------|
| R1 | Gestion de secretos (codigo, configuracion y canal de IA) | Construccion | HARD |
| R2 | Validacion de entradas y consultas parametrizadas | Construccion | — |
| R3 | Autenticacion y autorizacion de endpoints | Construccion | HARD |
| R4 | IAM de minimo privilegio | Construccion | — |
| R5 | SAST y escaneo de dependencias / CVE | Construccion | HARD |
| R6 | Revision de seguridad en la Definicion de Terminado | Construccion | HARD |
| R7 | Evidencia sanitizada (sin datos sensibles, tambien en el canal de IA) | Construccion | — |
| R8 | Threat modeling STRIDE al inicio de Construccion | Construccion | — |
| R9 | Cifrado en transito y en reposo (zero-trust) | Operacion | — |
| R10 | Logs y auditoria sin datos sensibles (sin credenciales, con enmascaramiento) | Operacion | — |
| R11 | Puerta de calidad Pre-Deploy | Operacion | HARD |
| R12 | Lista explicita de controles diferidos al piloto | Operacion | — |
| R13 | Escalamiento a DevSecOps | Transversal | — |
| R14 | Trazabilidad con el estandar y el steering | Transversal | — |

## Alcance de R1, R7 y R10

El canal de interaccion con agentes de IA (el prompt que se envia al agente y la respuesta que
el agente devuelve) es una via de salida de secretos, igual que el codigo o un commit.

**R1 — Gestion de secretos (HARD-STOP).** Ningun secreto en el codigo, en la configuracion
versionada, en el prompt del agente ni en la respuesta del agente. Cubre:

- Tokens de API y de sesion (JWT).
- Contrasenas.
- Connection strings.
- Hosts y usuarios reales de infraestructura.

Prohibido pegar en el canal de IA un log crudo (salida de consola o de aplicacion sin
sanitizar) o un comando cURL con credenciales (cabecera `Authorization`, cookie de sesion,
credenciales en la opcion `-u` o token en la URL). En su lugar se usa un marcador (`<TOKEN>`,
`<CONNECTION_STRING>`) o una variable de entorno (`$API_TOKEN`), por ejemplo
`curl -H "Authorization: Bearer $API_TOKEN" <URL>`.

**R7 — Evidencia sanitizada.** Toda evidencia se sanitiza antes de pegarla en el canal de IA,
incluidos logs crudos y comandos cURL: cada credencial, token, connection string, host o
usuario real se reemplaza por un marcador o una variable de entorno antes de enviar el prompt.

**R10 — Logs sin credenciales.** Las aplicaciones no escriben credenciales en sus logs
(contrasenas, tokens, connection strings ni cabeceras de autorizacion) y aplican
enmascaramiento de datos sensibles en los logs de aplicacion. Asi la evidencia que luego se
copia al canal de IA nace sin secretos.

## Sub-controles R1.a-R1.f

| Sub-control | Enunciado | HARD-STOP |
|-------------|-----------|-----------|
| R1.a | Ningun secreto embebido en el codigo o en la configuracion versionada | Si |
| R1.b | Ningun secreto pegado en el prompt del agente (tokens, contrasenas, cURL con credenciales, logs crudos) | Si |
| R1.c | Ninguna respuesta del agente devuelve connection strings, hosts o usuarios reales | Si |
| R1.d | Secretos gestionados por variable de entorno o gestor de secretos, no por el canal de IA | No |
| R1.e | Tokens con TTL acotado; sin tokens de larga duracion para uso interactivo | No |
| R1.f | Procedimiento de rotacion disponible y probado por tipo de secreto | No |

R1.a-R1.c heredan el HARD-STOP de R1; R1.d-R1.f son controles de proceso que se registran por
unidad. La certificacion automatica detecta R1.a-R1.c y reporta todo bajo R1.

## Las nueve prohibiciones absolutas (equipo de Seguridad de Intelix)

No admiten excepcion, ni `N/A`, ni "lo vemos despues". Se aplican en todo perfil y toda modalidad de
desarrollo (POL-DES-001 §10.2). Son la norma del equipo de Seguridad; la plantilla las repite aqui y
las detecta donde el analisis estatico lo permite.

| # | Prohibido | Detectado por |
|---|-----------|---------------|
| 1 | Secretos, credenciales o claves en codigo, historial o config versionada | Motor R1 / BA-1 (automatico) |
| 2 | Datos productivos sin anonimizar fuera de produccion | Proceso humano |
| 3 | Merge sin revision por pares | Proceso humano / GitLab (git-flow capa 2) |
| 4 | Ejecucion de codigo generado sin revision humana | Proceso humano / BA-2 |
| 5 | Aprobacion, firma o promocion automatica por un agente de IA | Proceso humano / BA-2 |
| 6 | Ausencia de autorizacion verificada en el servidor | Motor R3 (parcial) |
| 7 | Desactivacion del segundo factor en cuentas administrativas | Proceso humano |
| 8 | Datos de tarjeta o datos sensibles en los registros | Motor R7 (parcial) |
| 9 | Criptografia propia o algoritmos obsoletos en sistemas de criticidad alta | Proceso humano |

## Equivalencias con la norma v1.2 (BA-1/2/3, puertas G0–G5)

La norma v1.2 usa **bloqueos absolutos** y **puertas**. Este baseline usa HARD-STOP y fases propias.
Equivalencia, sin renumerar ningun esquema:

| Baseline (plantilla) | Norma v1.2 (equipo de Seguridad) |
|----------------------|----------------------------------|
| HARD-STOP | Bloqueo que impide la promocion mientras exista |
| R1 / R1.a–R1.c | **BA-1** (secreto en codigo o historial) + control R1 |
| Revision humana obligatoria (sin aprobacion por IA) | **BA-2** (cambio sin revision o codigo generado sin revisar) |
| Verificacion de firma de token (si el sistema valida tokens propios) | **BA-3** + control C12 |
| Fase Construccion | Puerta **G3** (equivale a G2 de NOR-DES-001) |
| Fase Operacion / Pre-Deploy (R11) | Puertas **G4** (pruebas) y **G5** (respuesta) |
| Gate 0 (antes de Inception) | Puertas **G0** (preparacion) y **G1** (requisitos) |
| `diferido-piloto` | Verificaciones diferidas (G2/G4/G5), con dueno y plazo |

El detalle de los 26 controles y su mapeo a NOR-DES-001 / NOR-SEG-DES-01 esta en
`docs/estandares/seguridad-equipo-intelix-v1.2.md`, seccion 8.

## Desarrollo asistido por IA (norma del equipo de Seguridad)

Requisitos **adicionales** al desarrollo tradicional cuando la IA propone requisitos, diseno, codigo,
pruebas, documentacion o configuraciones. No lo sustituyen ni lo relajan. Varios se apoyan en
capacidades que la plantilla ya tiene (R1.b/R1.c para el canal de IA, R5 para dependencias, R14 para
trazabilidad).

- Ninguna aprobacion, firma ni promocion de cambio por un agente de IA; el historial identifica siempre
  a una persona (BA-2).
- El aprobador de un artefacto generado responde por su cumplimiento y queda registrado con nombre,
  fecha y referencia al artefacto.
- Toda propuesta de IA que llega a un artefacto entregable cita su fuente (requisito o definicion de
  producto de origen) — se apoya en la trazabilidad R14.
- Sin secretos, credenciales, datos personales ni informacion de clientes en herramientas de IA no
  autorizadas; minimizacion y anonimizacion previas — se apoya en R1.b/R1.c y R7.
- Codigo generado sometido al mismo analisis estatico, de composicion y de pruebas que el de autoria
  humana, con revision de patrones de la generacion automatica (validacion ausente, errores que revelan
  informacion, SQL concatenado, dependencias inexistentes o de nombre similar a una legitima,
  configuracion permisiva copiada de un ejemplo) — se apoya en R2/R5.
- Dependencias, plantillas y componentes sugeridos validados contra origen real, licencia y
  mantenimiento antes de incorporarse — se apoya en R5.
- Agentes de construccion aislados por ejecucion, con identidad propia, sin credenciales persistentes
  ni acceso a proyectos ajenos; herramientas acotadas y acciones irreversibles sobre entornos
  compartidos con aprobacion humana previa registrada.

## Como se usa

1. **Cierre de unidad:** registrar R1–R8 (nucleo Construccion) antes de dar la unidad por terminada.
2. **Pre-Deploy:** checklist que consolida DoD y decide **AUTORIZADO** o **BLOQUEADO** (R11). Un HARD-STOP abierto bloquea.
3. **Piloto:** R12 lista lo diferido con dueno y fecha.

## Relacion con otros artefactos

- Norma del equipo de Seguridad (26 controles, G0–G5, BA-1/2/3): `docs/estandares/seguridad-equipo-intelix-v1.2.md`
- Check de cada commit (bloques S/M/D): `SEGURIDAD.md` (raiz del proyecto)
- Estandar de desarrollo: `docs/estandares/estandares-desarrollo-intelix.md`
- Steering Kiro (copia operativa): `.kiro/steering/seguridad-baseline.md`
- Entorno del producto: `Product-Definition/technical-environment.md`
- Gate 0 (antes de Inception): `.intelix/scripts/validate_discovery_gate.py`

## Registro por unidad (plantilla)

| Control | Estado | Evidencia | Notas |
|---------|--------|-----------|-------|
| R1 | | | |
| R1.a | | | |
| R1.b | | | |
| R1.c | | | |
| R1.d | | | |
| R1.e | | | |
| R1.f | | | |
| R2 | | | |
| R3 | | | |
| R4 | | | |
| R5 | | | |
| R6 | | | |
| R7 | | | |
| R8 | | | |
| R9 | | | |
| R10 | | | |
| R11 | | | |
| R12 | | | |
| R13 | | | |
| R14 | | | |

## Anexo: procedimiento de respuesta ante secreto en el canal de IA

Aplica cuando un secreto llego al canal de IA (prompt o respuesta del agente), por ejemplo al
pegar un token, una contrasena, un cURL con credenciales o un log crudo.

1. **Contener:** tratar el secreto como comprometido (criterio por defecto), aunque se haya
   borrado del chat.
2. **Rotar o revocar:** rotar o revocar el secreto en el sistema origen (API key, contrasena,
   clave de firma JWT) e invalidar las sesiones activas asociadas.
3. **Restringir infraestructura:** si se expuso infraestructura (host, puerto, usuario),
   restringir el acceso de red y revisar los accesos registrados desde la fecha y hora de la fuga.
4. **Limpiar la fuente:** purgar los logs y artefactos del repositorio que lo contengan y
   corregir la aplicacion que imprime credenciales (R10).
5. **Registrar y cerrar:** registrar el incidente y cerrar R1 (R1.b o R1.c segun el origen) con
   evidencia, sin copiar el valor.

El valor del secreto nunca se copia en el registro del incidente ni en la evidencia; se cita solo
el tipo y la ubicacion.
