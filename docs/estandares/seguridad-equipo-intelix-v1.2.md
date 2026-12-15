# Checklist de seguridad del equipo de desarrollo — norma del equipo de Seguridad de Intelix

> **Norma de seguridad, no de aplicaciones.** Este documento es la **norma del equipo de Seguridad de
> Intelix** para el desarrollo de aplicaciones. Rige la gobernanza de seguridad: sus controles,
> puertas y bloqueos son de cumplimiento obligatorio y prevalecen sobre cualquier practica local del
> proyecto. Es la version adoptada en la plantilla del *Checklist de seguridad del equipo de desarrollo
> de aplicaciones* v1.2; si difiere del repositorio normativo corporativo, **prevalece el repositorio
> normativo**.

| Campo | Valor |
| --- | --- |
| Documento | Checklist de seguridad del equipo de desarrollo de aplicaciones |
| Instrumento | Skill `intelix-certificacion`, en modo de solo lectura |
| Version | 1.2 |
| Fecha de emision | 5 de noviembre de 2026 |
| Elaborado por | Wilberth Monge — Lider de Ciberseguridad, Intelix |
| Documento rector | POL-DES-001 — Politica de desarrollo seguro, version 1.1 |
| Referencias | NOR-DES-001 v2.0 · NOR-SEG-DES-01 v1.1 · NIST SSDF SP 800-218 · OWASP ASVS 5.0.0 L1 |
| Clasificacion | Confidencial — uso interno |

Instrumento en la plantilla: la verificacion automatica de solo lectura la ejecuta el motor
`scripts/verificacion/` y la interpreta el skill `intelix-certificacion`. El baseline operativo R1–R14
(`docs/estandares/seguridad-baseline.md`) mapea a esta norma mediante la tabla de equivalencias de su
seccion correspondiente.

## 1. Proposito y alcance

El checklist es el registro de cumplimiento que firma la Definicion de Terminado de cada unidad de
construccion. Ninguna unidad cruza una puerta con el checklist incompleto o con un N/A sin justificar.
Constituye la evidencia de la puerta **G3** y se adjunta al Merge Request.

El skill verifica los 26 controles sobre codigo, configuracion versionada e infraestructura como
codigo, en **modo de solo lectura**. No verifica lo que exige ejecucion, datos reales o juicio
profesional: modelo de amenazas, revision de diseno, autorizacion a nivel de objeto, segregacion
multiinquilino, falsificacion de peticiones desde el servidor, pruebas dinamicas, pruebas de
penetracion y eficacia de los controles en operacion. Esos puntos figuran como **verificaciones
diferidas** en la seccion 6 y se cierran en las puertas G2, G4 y G5, con la funcion de seguridad como
responsable. Un control aprobado por el skill no sustituye una prueba: demuestra que la medida esta
presente, no que resiste un ataque.

Las puertas G0 a G5 corresponden a las fases homonimas de POL-DES-001 §5. La puerta G3 equivale a la
puerta G2 de NOR-DES-001.

## 2. Modo de uso

1. Completar el perfil de la unidad en la seccion 4: perfil de exposicion, rigor, nivel ASVS, datos
   sensibles, exposicion y multiinquilino.
2. Aplicar el bloque de la fase en curso y los bloques anteriores que sigan vigentes. Las fases 0 y 5
   no terminan: se revisan en cada entrega.
3. Adjuntar la evidencia indicada en cada item: URL del job, numero de Merge Request, ruta del archivo
   o salida del comando.
4. Marcar cada casilla con CUMPLIDO, NO CUMPLIDO o N/A (justificado).
5. Emitir el resumen de cierre de la seccion 7, firmado por el autor y revisado en el Merge Request.

El N/A no es una exencion: declara que el control no aplica al sistema porque este no reune la
condicion que lo activa, con el motivo escrito y la evidencia del alcance que lo sustenta. Lo revisa el
revisor de seguridad y lo valida la auditoria anual. Una declaracion de no aplicabilidad que no resiste
la revision se convierte en desviacion.

## 3. Reglas de cumplimiento obligatorio

El cumplimiento es binario: cumple o no cumple. Las **nueve conductas** siguientes estan prohibidas en
todo perfil y en toda modalidad de desarrollo, con independencia de la urgencia, el costo, el
compromiso comercial, el calendario o la instruccion jerarquica que medie (POL-DES-001 §10.2):

1. Secretos, credenciales o claves en el codigo, en el historial o en repositorios de acceso publico o
   compartido.
2. Datos productivos sin anonimizar en ambientes que no son de produccion.
3. Ausencia de revision por pares antes de fusionar.
4. Ejecucion de codigo generado sin revision humana.
5. Aprobacion, firma o promocion automatica de un cambio por un agente de IA.
6. Ausencia de autorizacion verificada en el servidor sobre funciones o datos.
7. Desactivacion del segundo factor en cuentas administrativas.
8. Divulgacion de datos de tarjeta o de datos sensibles en los registros.
9. Uso de criptografia propia o de algoritmos obsoletos en sistemas de criticidad alta.

Una unidad que incurre en cualquiera de estas conductas no se libera, no se despliega y, si ya esta en
produccion, corrige la condicion o retira la funcion afectada. La lista no se pondera contra el plazo
de entrega ni contra el costo: cuando el cumplimiento no es posible en el plazo, la decision es
suspender la promocion o reducir el alcance.

**Desviaciones.** Fuera de esas nueve conductas, un requisito incumplido se registra como desviacion:
hallazgo con dueno tecnico, causa, medida de contencion y plazo de correccion. La desviacion no
autoriza nada y bloquea la promocion mientras subsista; no se renueva ni se prorroga por acuerdo entre
areas, y una desviacion vencida se trata como incumplimiento grave y se escala a la Direccion de
Tecnologia. No existe aceptacion de riesgo, exencion ni dispensa que habilite operar fuera de estos
requisitos.

**Bloqueos absolutos.** Tres condiciones impiden la liberacion y no admiten desviacion (POL-DES-001
§7.2):

- **BA-1** — secreto o credencial valida en codigo o historial.
- **BA-2** — cambio promovido sin revision humana, o codigo generado ejecutado sin revision.
- **BA-3** — verificacion de firma de token desactivada cuando el sistema valida tokens por cuenta
  propia.

En los tres casos se suspende la promocion hasta corregir la condicion.

## 4. Perfil de la unidad

```
Perfil: E__ | Rigor: N_ | Nivel ASVS: L_ | Datos sensibles: Si/No | Endpoint publico: Si/No | Multiinquilino: Si/No
Unidad / MR: ____________ | Autor: ____________ | Revisor: ____________ | Fecha: __________
```

### Fase 0 — Preparacion · puerta G0

- [ ] **C15 (a)** Rama principal protegida: revision obligatoria y prohibicion de que un agente
  promueva su propio cambio sin aprobacion humana. **BA-2** — evidencia: reglas del repositorio
  exportadas.
- [ ] **C15 (b)** SBOM generado y adjunto por cada version construida — evidencia: `sbom.json` de la
  version.
- [ ] **C15 (c)** Firma y procedencia del artefacto verificables — evidencia: attestation o firma del
  artefacto.
- [ ] **P4** Identidad gestionada y segundo factor obligatorio para el acceso al repositorio y a la
  canalizacion — evidencia: configuracion del proveedor de identidad.

### Fase 1 — Requisitos · puerta G1

- [ ] Clasificacion de datos de la unidad: publico, interno, personal, sensible y datos de tarjeta —
  evidencia: matriz de datos.
- [ ] Matriz de regulaciones aplicables con obligacion concreta y control que la atiende: Ley 8968 y
  Decreto Ejecutivo 37554-JP; RGPD solo si hay residentes en la Union Europea; PCI DSS v4.0.1 solo si
  hay datos de tarjeta — evidencia: matriz firmada.
- [ ] Requisitos de privacidad verificables: minimizacion, plazo de retencion, base de licitud,
  derechos del titular, cifrado en transito y en reposo — evidencia: matriz de requisitos.
- [ ] Perfil E1–E4, rigor N1–N3 y nivel ASVS objetivo declarados y firmados — evidencia: seccion 4.
- [ ] Componentes de terceros identificados, con los requisitos de seguridad que se les exigen —
  evidencia: inventario de dependencias y contratos.

### Fase 2 — Diseno · puerta G2

- [ ] Modelo de amenazas sobre el flujo de datos y los limites de confianza, con activos, actores y
  amenazas priorizadas — evidencia: documento versionado.
- [ ] Cada amenaza priorizada se traduce en un control concreto o en una desviacion registrada con
  medida de contencion y plazo — evidencia: matriz amenaza-control.
- [ ] Linea base segura por componente: cifrado, sesion, cabeceras, registro y valores por defecto —
  evidencia: documento de linea base.
- [ ] Autorizacion por objeto y por funcion, con matriz rol × operacion × recurso — evidencia: matriz
  de autorizacion.
- [ ] Revision de diseno por un par calificado, con hallazgos y su resolucion registrados — evidencia:
  acta de revision.

### Fase 3 — Codificacion · puerta G3

**3.1 Secretos, identidad de carga y configuracion**

- [ ] **R1** Sin secretos, credenciales ni claves en codigo, configuracion versionada ni historial;
  almacen dedicado con acceso restringido, cifrado y registro de uso; identidades de carga de trabajo y
  credenciales de corta duracion. **BA-1** — evidencia: escaneo de secretos verde sobre arbol e
  historial, mas referencia al almacen.
- [ ] **R4** Politica IAM de minimo privilegio: sin comodines en Action ni en Resource, permisos por
  recurso y por operacion — evidencia: politica versionada y su diff.
- [ ] **C14** Higiene de despliegue y artefactos: sin `.env`, mapas de fuente, credenciales de
  compilacion, usuarios por defecto ni modo de depuracion en el artefacto — evidencia: contenido del
  artefacto publicado.

**3.2 Entrada, salida y datos**

- [ ] **R2** Entradas validadas por tipo, longitud, formato y rango; consultas parametrizadas o
  mapeadas, sin concatenacion de SQL — evidencia: revision de codigo y pruebas del validador.
- [ ] **C3** Validacion de esquema de entrada y manejo de errores: rechazo por defecto, mensajes
  genericos al cliente y detalle solo en el registro del servidor — evidencia: esquema y captura de una
  respuesta de error.
- [ ] **C5** Datos en el cliente: sin tokens, credenciales ni datos personales en `localStorage` o
  `sessionStorage`; expiracion y borrado al cerrar sesion — evidencia: revision del almacenamiento del
  navegador.
- [ ] **C8** Divulgacion de informacion: sin trazas, versiones, rutas internas ni nombres de tabla en
  las respuestas — evidencia: captura de respuestas de error.
- [ ] **C9** Renderizado seguro: sin `innerHTML`, `dangerouslySetInnerHTML` ni equivalentes con datos
  no confiables; codificacion de salida por contexto — evidencia: revision de los puntos de insercion.
- [ ] **C6** Integridad de recursos externos: `integrity` y `crossorigin` en scripts y hojas de estilo
  de terceros — evidencia: etiquetas del documento.

**3.3 Identidad, sesion y autorizacion**

- [ ] **R3** Autenticacion y autorizacion declaradas en infraestructura como codigo, con denegacion por
  defecto y verificacion en el servidor — evidencia: definicion del autorizador o politica.
- [ ] **C2** Politica de credenciales: longitud minima, lista de contrasenas comprometidas, sin reglas
  de composicion ni rotacion forzada — evidencia: configuracion del proveedor y del validador.
- [ ] **C4** Cookies de sesion con `HttpOnly`, `Secure`, `SameSite` y prefijo `__Host-` cuando aplique;
  `Domain` y `Path` acotados al minimo, `Max-Age` o `Expires` explicito, y ninguna cookie de sesion
  emitida por un dominio de tercero — evidencia: `Set-Cookie` capturado y listado de cookies del sitio.
- [ ] **C4 (b)** Transporte de la sesion en cookie `HttpOnly` y no en `localStorage`/`sessionStorage`:
  el identificador de sesion no puede ser legible por JavaScript. Un token de sesion accesible desde
  script es hallazgo, aunque exista cookie en paralelo. Con sesion por cookie, C11 pasa a ser
  dependencia obligatoria — evidencia: `document.cookie` sin el identificador, `Set-Cookie` con
  `HttpOnly` y prueba de C11.
- [ ] **C10** Ciclo de vida de la sesion: cierre que invalida en el servidor, expiracion absoluta y por
  inactividad, rotacion del identificador al autenticar — evidencia: pruebas de sesion y configuracion.
- [ ] **C12** Integridad de tokens autocontenidos: firma verificada, algoritmo permitido y no tomado
  del token, `exp`, `aud` e `iss` comprobados. **BA-3** solo si la verificacion es propia del
  repositorio y esta desactivada — evidencia: codigo de verificacion y prueba con token manipulado.
- [ ] **C1** Anti-automatizacion en autenticacion: limite de intentos, retardo progresivo o bloqueo
  temporal, y registro de los intentos fallidos — evidencia: configuracion y prueba de fuerza bruta
  controlada.
- [ ] **C11** Falsificacion de peticiones entre sitios: token anti-falsificacion validado en el
  servidor o separacion estricta de origen, con `SameSite` como defensa adicional y no unica —
  evidencia: codigo y prueba con origen ajeno.

**3.4 Navegador y perimetro**

- [ ] **R6** CORS y cabeceras de seguridad del perimetro: origen permitido por lista, metodos y
  cabeceras acotados, sin `*` con credenciales — evidencia: preflight capturado.
- [ ] **P2** HTTPS forzado con TLS 1.2 o superior y redireccion permanente desde HTTP — evidencia:
  `curl -I` y configuracion del terminador.
- [ ] **P2 (b)** `Strict-Transport-Security` con `max-age` de al menos seis meses, `includeSubDomains`
  y `preload` cuando el dominio lo admita; presente en el dominio raiz, no solo en subdominios —
  evidencia: cabecera `Strict-Transport-Security` capturada del dominio principal.
- [ ] **P3** CORS estricto por lista de dominios, con rechazo explicito de origenes no listados —
  evidencia: prueba con origen malicioso.
- [ ] **C7** CSP y cabeceras de aislamiento: sin `unsafe-inline` ni `unsafe-eval` en produccion,
  `frame-ancestors`, `X-Content-Type-Options` y `Referrer-Policy` — evidencia: cabeceras capturadas.
- [ ] **C7 (b)** `X-Frame-Options: DENY` o `SAMEORIGIN` como respaldo de `frame-ancestors`, para
  clientes y revisiones que no interpretan CSP — evidencia: cabeceras capturadas.
- [ ] **C13** Mensajeria entre contextos: `postMessage` con `targetOrigin` explicito y validacion de
  `event.origin`; iframes de terceros con `sandbox` — evidencia: codigo y prueba de origen no
  autorizado.

**3.5 Registro y canalizacion**

- [ ] **R7** Registros sin datos personales, secretos ni tokens; identificadores seudonimizados y
  retencion declarada — evidencia: plantilla de registro y muestra redactada.
- [ ] **R5** Analisis estatico, de composicion y de secretos en cada cambio, con umbral de severidad
  declarado y sin hallazgos criticos o altos abiertos — evidencia: URL del job y umbral en la
  configuracion.

### Fase 4 — Pruebas · puerta G4

- [ ] Pruebas dinamicas sobre la version candidata, con triaje de hallazgos — evidencia: informe.
- [ ] Prueba de penetracion con reproduccion, impacto y remediacion por hallazgo — evidencia: informe.
- [ ] **IDOR** con dos identidades de distinto titular: el acceso a recurso ajeno responde 403 o 404,
  nunca 200 — evidencia: prueba automatizada y capturas. Instrumento: funcion de seguridad; el skill no
  lo verifica (NOR-DES-001 §8.4.17).
- [ ] **Multiinquilino** con datos de dos inquilinos: ninguna consulta cruza el limite del inquilino —
  evidencia: prueba con dos juegos de datos. Instrumento: funcion de seguridad (NOR-DES-001 §8.4.18).
- [ ] **SSRF** en integraciones, con destinos controlados y bloqueo de rangos internos y de metadatos —
  evidencia: prueba y configuracion.
- [ ] Eficacia real de la limitacion de frecuencia, del cierre de sesion y de la exigencia del segundo
  factor — evidencia: prueba de cada mecanismo.
- [ ] Configuracion del proveedor de identidad revisada, mas firma del artefacto y SBOM de la version
  probada — evidencia: informe de revision.
- [ ] **P1** WAF activo con conjunto de reglas OWASP CRS y limitacion de frecuencia, asociado al
  entorno — evidencia: configuracion del WebACL. Instrumento: funcion de seguridad; se exige como
  evidencia y no emite veredicto.

### Fase 5 — Respuesta · puerta G5

- [ ] Senales de R7 en el registro revisadas y conectadas al triaje — evidencia: consulta o panel.
- [ ] Rotacion efectiva de secretos ejecutada y verificada al menos una vez en el periodo — evidencia:
  registro de rotacion. Instrumento: funcion de seguridad (NOR-DES-001 §8.1.4).
- [ ] Centralizacion y alertas de seguridad activas, con destinatario y umbral definidos — evidencia:
  configuracion y prueba de alerta. Instrumento: operacion (NOR-DES-001 §8.7.37).
- [ ] Monitoreo de abuso con metrica, umbral y responsable — evidencia: panel o regla de deteccion.
  Instrumento: operacion (NOR-DES-001 §8.9.46).
- [ ] Causa raiz del defecto, barrido de la clase de defecto y revision del proceso — evidencia: acta
  de causa raiz.

## 5. Desarrollo asistido por IA

El desarrollo asistido por IA es aquel en el que la inteligencia artificial propone requisitos, diseno,
codigo, pruebas, documentacion o configuraciones, y una persona autorizada los revisa, decide y
aprueba. Los requisitos de POL-DES-001 §6 se aplican de forma **adicional** al desarrollo tradicional y
no lo sustituyen ni lo relajan. El skill no emite veredicto sobre estos puntos: los verifica el equipo
y los revisa la funcion de seguridad.

- [ ] Ninguna aprobacion, firma ni promocion de cambio por un agente de IA; el historial de
  aprobaciones identifica siempre a una persona — evidencia: historial de aprobaciones y reglas de la
  rama principal.
- [ ] El aprobador de un artefacto generado responde por su cumplimiento y queda registrado con nombre,
  fecha y referencia al artefacto — evidencia: registro de aprobacion.
- [ ] Toda propuesta de IA que llega a un artefacto entregable cita su fuente: el requisito o la
  definicion de producto de origen — evidencia: referencia en el artefacto.
- [ ] Sin secretos, credenciales, datos personales, codigo propietario critico ni informacion de
  clientes en herramientas de IA no autorizadas; minimizacion y anonimizacion previas cuando el caso lo
  requiera — evidencia: declaracion de uso aceptable y revision de consultas registradas.
- [ ] Codigo generado sometido al mismo analisis estatico, de composicion y de pruebas que el codigo de
  autoria humana, con revision de los patrones habituales de la generacion automatica: validacion
  ausente, errores que revelan informacion, consultas concatenadas, dependencias inexistentes o de
  nombre similar a una legitima y configuracion permisiva copiada de un ejemplo — evidencia: resultado
  de la canalizacion y revision del revisor de codigo.
- [ ] Dependencias, plantillas y componentes sugeridos validados contra el origen real, la licencia y
  el mantenimiento antes de incorporarse — evidencia: registro de validacion de origen y licencia.
- [ ] Agentes de construccion aislados por ejecucion, con identidad propia, sin credenciales
  persistentes ni acceso a proyectos distintos del suyo; conjunto de herramientas acotado y acciones
  irreversibles sobre entornos compartidos con aprobacion humana previa registrada — evidencia:
  configuracion del agente y politica de ejecucion.

## 6. Verificaciones diferidas

Estas obligaciones se ejecutan igual que las demas. Cambia el instrumento de verificacion, no la
exigencia. La columna «Clausula» remite a NOR-DES-001 v2.0.

| Clausula | Obligacion | Donde se verifica | Motivo de la delegacion |
| --- | --- | --- | --- |
| §8.1.4 | Rotacion efectiva de secretos y credenciales | Fase 5, registro de rotacion | Requiere observar el tiempo y el uso real del secreto |
| §8.4.17 | Autorizacion a nivel de objeto | Fase 4, prueba con dos titulares | Requiere dos identidades y dos objetos reales |
| §8.4.18 | Segregacion multiinquilino | Fase 4, prueba con dos inquilinos | Requiere datos y sesiones de dos inquilinos |
| §8.7.37 | Centralizacion de registros y alertas | Fase 5, configuracion y prueba de alerta | Requiere el entorno en ejecucion |
| §8.9.46 | Monitoreo de abuso | Fase 5, metrica y umbral | Requiere serie temporal de trafico |

## 7. Resumen de cierre

| Campo | Valor |
| --- | --- |
| Perfil aplicado | E__ · rigor N_ · ASVS L_ |
| Resultado de la puerta G3 | CUMPLIDO / NO CUMPLIDO / N/A |
| Bloqueos absolutos BA-1 · BA-2 · BA-3 | Todos conformes / no conforme: la promocion se suspende |
| Desviaciones vigentes | Si / No — referencia al inventario, con dueno tecnico y plazo |
| Justificacion de los N/A | ____________ |
| Firmado por el autor | ____________ |
| Revisado en el Merge Request por | ____________ |

Un Merge Request sin este checklist firmado no es aprobable cuando la unidad toca datos, autenticacion,
sesion o endpoints expuestos. La firma no declara que el sistema sea seguro: declara que los controles
se aplicaron sobre la unidad y que lo que no pudo verificarse quedo registrado con responsable y plazo.

## 8. Trazabilidad de los 26 controles

Clase de verificacion: **E** binaria por evidencia · **M** mixta, confirmable en ejecucion · **D**
documental o de proveedor.

Bloqueo: **BA-1/BA-2/BA-3** bloqueo absoluto, sin desviacion · **B** bloquea mientras exista desviacion
registrada · **—** no bloquea la promocion. Las dos ultimas columnas remiten a NOR-DES-001 v2.0 y a
NOR-SEG-DES-01 v1.1.

| ID | Control | Fase | Clase | Bloqueo | NOR-DES-001 | NOR-SEG-DES-01 |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | Gestion de secretos en codigo y configuracion | 3 | E | BA-1 | 8.1.1, 8.1.2, 8.1.5 | 8.1 |
| R2 | Validacion de entradas y consultas | 3 | E | B | 8.5.23 | 8.2 |
| R3 | Autenticacion y autorizacion en IaC | 3 | M | B | 8.4.16, 8.4.19 | 8.4, 8.12 |
| R4 | IAM de minimo privilegio | 3 | E | B | 8.1.3, 8.2.8, 8.4.20, 8.8.39–8.8.42 | 8.1, 8.4, 8.5, 8.11 |
| R5 | Analisis estatico, de composicion y de secretos | 3 | E | B | 8.2.6 | 8.9 |
| R6 | Perimetro: CORS y cabeceras | 3 | E | B | 8.6 (dominio) | 8.6 |
| R7 | Registros sin datos sensibles | 3 | M | B | 8.7.33, 8.7.34, 8.7.35 | 8.10 |
| P1 | WAF con CRS y limitacion de frecuencia | 4 | D | — | 8.9 (dominio) | 8.6 |
| P2 | HTTPS y TLS forzado | 3 | E | B | 8.2.7 | 8.5 |
| P3 | CORS estricto por lista de dominios | 3 | E | B | 8.6 (dominio) | 8.6 |
| P4 | Identidad gestionada y segundo factor | 0 | D | — | 8.3.12 | 8.3 |
| C1 | Anti-automatizacion en autenticacion | 3 | M | — | 8.9.43, 8.9.44, 8.9.45 | 8.9 |
| C2 | Politica de credenciales | 3 | E | B | 8.3.11, 8.3.14 | 8.3 |
| C3 | Esquema de entrada y manejo de errores | 3 | E | B | 8.5.21, 8.5.24, 8.5.25, 8.5.26 | 8.2, 8.12 |
| C4 | Atributos de cookie y transporte de sesion sin exposicion a script | 3 | E | B | 8.3 (dominio), 8.6.31 | 8.3, 8.7 |
| C5 | Datos en el cliente y su ciclo de vida | 3 | E | B | 8.6.31 | 8.7 |
| C6 | Integridad de recursos externos (SRI) | 3 | E | — | 8.6.30 | 8.7 |
| C7 | CSP y cabeceras de aislamiento | 3 | E | B | 8.6.27, 8.6.28 | 8.7 |
| C8 | Divulgacion de informacion en respuestas | 3 | E | B | 8.7.36 | 8.10 |
| C9 | Renderizado seguro y DOM-XSS | 3 | E | B | 8.5.22 | 8.2, 8.7 |
| C10 | Ciclo de vida de la sesion | 3 | M | B | 8.2.10, 8.3.13 | 8.3 |
| C11 | Falsificacion de peticiones entre sitios | 3 | E | B | — (GAP-01) | — (GAP-01) |
| C12 | Integridad de tokens autocontenidos (JWT) | 3 | E | BA-3 | 8.3.15 | 8.3 |
| C13 | Mensajeria entre contextos y terceros | 3 | E | B | 8.6.31, 8.6.32 | 8.7 |
| C14 | Higiene de despliegue y artefactos | 3 | E | B | 8.8 (dominio) | 8.11, 8.14 |
| C15 | Seguridad de la canalizacion y rama principal | 0 | E | BA-2 | 8.8.38 | 8.8, 8.9 |

## 9. Registro de cambios

| Version y fecha | Cambio |
| --- | --- |
| 1.1 — 4 de noviembre de 2026 | Incorpora P2 (b) sobre Strict-Transport-Security, C7 (b) sobre X-Frame-Options, el alcance de cookie en C4 y C4 (b) sobre transporte de sesion por cookie HttpOnly |
| 1.2 — 5 de noviembre de 2026 | Alinea el checklist con POL-DES-001 v1.1: bloqueos absolutos BA-1 a BA-3, desviaciones en lugar de excepciones, N/A justificado y verificacion de eficacia en operacion. Incorpora la seccion de desarrollo asistido por IA y unifica la nomenclatura de normas, puertas e instrumentos |

---

*Norma del equipo de Seguridad de Intelix adoptada en la plantilla. Es una norma de seguridad, no de
aplicaciones. El baseline operativo R1–R14 (`seguridad-baseline.md`) y el motor de certificacion
(`scripts/verificacion/`) son los instrumentos que la aplican en esta plantilla.*
