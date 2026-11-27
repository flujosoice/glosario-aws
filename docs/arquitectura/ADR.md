# ADR-001 — Arquitectura del Glosario de Términos Mayoreo en AWS y excepción de acceso sin Cognito

| Campo | Valor |
|---|---|
| **Estado** | **BORRADOR — propuesto, sin aprobar** |
| Proyecto | Glosario de Términos Mayoreo (`glosario-aws`) |
| Fecha del borrador | 27/11/2026 |
| Destino de la certificación | **QA** (no hay pase a producción en este alcance) |
| Exposición | **Pública** (API Gateway regional alcanzable desde internet; la app se embebe en el Portal Interno Mayoreo) |
| Aprobación requerida | Arquitectura Intelix [nombre por confirmar] |
| Responsable en Mayoreo | Sistemas (RT de Personal) y Procesos |

> **Procedencia.** Este borrador se armó a partir de `DECISIONES.md` (D01–D20 y pendientes D-P1…D-P11), `HANDOFF.md`,
> `PROJECT_REPORT.md`, `backend/template.yaml`, `backend/samconfig.toml` y `frontend/amplify.yml`. Lo que no tiene respaldo
> en esos archivos va marcado **[por confirmar]**. `DECISIONES.md` menciona un ADR previo
> (`docs/adr/0001-acceso-sin-cognito.md`, estado *propuesto*, 09/11/2026) que **no está en el repositorio**; si el desarrollador
> anterior lo entrega, hay que conciliarlo con este documento antes de enviarlo a Arquitectura.

---

## 1. Contexto

El glosario de términos de Mayoreo vivía en una aplicación de claude.ai alimentada con hojas de cálculo. Para llegar a QA se
reconstruyó con el estándar de desarrollo de Intelix. Los usuarios son el equipo de Procesos (administra) y el personal de las
empresas del grupo (consulta: Cofersa, Febeca, Sillaca, Beval y Mundi Partes). La app se abre desde dos enlaces del Portal
Interno Mayoreo: uno general, de solo lectura, y otro de administración para Procesos.

Los datos de apoyo (matrices de atributos de Artículos y Clientes, y el diccionario de datos de Softland) llegan por una API de
ingesta que alimenta **n8n** (D03). Los términos no se sincronizan: se editan en la pantalla de administración.

## 2. Decisión principal: acceso sin Cognito (excepción al estándar)

### 2.1 Decisión
La aplicación **no usa Amazon Cognito ni inicio de sesión por persona**. El control de acceso se reparte así:

| Quién | Cómo entra | Qué puede hacer |
|---|---|---|
| Cualquier persona con el enlace general | Sin llave | Leer el glosario (`GET /terms`, `/catalogs`, `/me`, `/health`) |
| Procesos | Enlace de administración `…/administracion#llave=<llave>` | Crear, editar y eliminar términos, etiquetas y maestros; revisar coincidencias con Softland |
| n8n (proceso automático) | Cabecera `Authorization: Llave <llave>` | Cargar los orígenes por la API de ingesta (`/ingest/sync-runs*`) |

El **Portal Interno decide quién recibe cada enlace**; la app no duplica ese control (D02).

### 2.2 Contexto de la excepción
- El negocio no quiere un segundo inicio de sesión sobre el que ya hace el Portal.
- n8n necesita escribir sin un usuario humano.
- Federar Cognito con el proveedor de identidad del Portal depende de Sistemas y no cabía en el plazo del proyecto.

### 2.3 Alternativas consideradas
| Alternativa | Motivo de descarte |
|---|---|
| Cognito con un usuario por persona | Segundo inicio de sesión que el negocio no quiere; alta y baja manual de usuarios |
| Cognito federado con el IdP del Portal | Depende de Sistemas; no cabía en el plazo. **Es la ruta de salida natural** (ver 2.6) |
| API privada | No es viable sin VPN para el uso desde el Portal |

### 2.4 Controles compensatorios (verificados en el repositorio)
1. **Llaves guardadas solo como SHA-256** en `tbl_llaves_acceso` (propósito, etiqueta, hash, activa, revocada_en). El texto
   de la llave se muestra una sola vez al crearla y se guarda en AWS Secrets Manager (`/<amb>/glosario/llaves/*`).
2. **Dos propósitos separados**: la llave de ingesta no sirve para administrar y la de administración no sirve para ingerir
   (respuesta 403 cruzada, probada en dev el 26/11/2026).
3. **WAF regional** delante de la API: límite de peticiones por IP (`RateLimitPerIp`, bloqueo), reglas administradas de AWS
   (`AWSManagedRulesCommonRuleSet`, `AWSManagedRulesKnownBadInputsRuleSet`) y límite de 8 KB por cuerpo en toda la API, con
   excepción solo del endpoint de lotes de ingesta (D16).
4. **CORS restringido** al origen de la aplicación (parámetro `AllowedOrigins`).
5. **CSP y cabeceras de seguridad** en el frontend, incluido HSTS y `X-Content-Type-Options`.
6. **Auditoría** con la etiqueta de la llave en las operaciones de escritura.
7. **Revocación inmediata**: desactivar una llave (`activa = false`) la invalida sin desplegar código.
8. La llave viaja en el **fragmento** (`#llave=`) del enlace, que el navegador no envía al servidor, y la app la guarda en
   `sessionStorage`.

### 2.5 Riesgos aceptados
| Riesgo | Mitigación / estado |
|---|---|
| Quien tenga el enlace de administración es administrador; no hay identidad por persona | Una llave por persona o grupo con etiqueta propia (D-P9); el Portal limita quién ve el enlace |
| Una llave filtrada da acceso hasta que se revoque | Revocación inmediata; rotación manual (D19, las llaves no vencen solas) |
| El enlace con llave queda en el historial del navegador | Uso desde el Portal; rotar si un equipo se pierde |
| API alcanzable desde internet sin sesión | WAF, CORS, límite por IP y llaves en toda escritura |

### 2.6 Plan de salida
Si Arquitectura exige identidad por persona: (a) emitir una llave por persona sin cambios de código, o (b) federar Cognito con
el proveedor de identidad del Portal. El user pool de Cognito que crea la plantilla de plataforma **no se usa** y puede
eliminarse junto con la aprobación de este ADR (D-P8).

---

## 3. Checklist de diseño de la puerta de arquitectura

### ADR-1 · Capas hexagonales
El backend se organiza en `backend/src/{domain,application,infrastructure,entrypoints}`. El dominio y los casos de uso no
dependen de AWS ni de la base; el SQL vive solo en los adaptadores de `infrastructure/database/postgresql/`; los handlers de
`entrypoints/lambda_handlers/` solo traducen la petición. 24 funciones Lambda con casos de uso propios. Pruebas: 84 en verde,
cobertura 92 %, `ruff` limpio. El frontend sigue Page → Controller → Api → `axiosApiGateway`.

### ADR-2 · Lambda frente a ECS
Se usa **Lambda** (Python 3.13, 512 MB, tiempo máximo 30 s). Justificación **[por confirmar con el equipo]**:
- cada petición es corta (la carga completa del diccionario, 15.656 filas, tarda unos 30 s repartida en 16 peticiones);
- el uso es de oficina y el servicio se apaga fuera de horario (05:00–17:00), por lo que pagar por petición y escalar a cero
  encaja mejor que un contenedor encendido;
- no hay procesos de larga duración ni conexiones persistentes;
- es lo que fija el estándar Intelix (D01).

### ADR-3 · Parametrización por ambiente
Una sola plantilla SAM (`backend/template.yaml`) con `samconfig.toml` para `dev`, `qa` y `prod` (pilas
`<amb>-glosario-api` y `<amb>-glosario-platform`). Lo que cambia por ambiente va por parámetros y SSM
(`/<amb>/glosario/network/subnets`, `/lambda-sg`, `/db/proxy-endpoint`, `/frontend/origin`), nunca en el código. Retención de
logs 7 días fuera de producción y 30 en producción. Ramas GitLab: `develop` → dev, `qa` → QA, `master` → prod (D14).

### ADR-4 · Secretos fuera del código
- Credenciales de la base en **Secrets Manager**: `/<amb>/glosario/db/{app,deploy,dba,report}`; la Lambda solo puede leer el
  secreto de la aplicación (`ReadDbSecret`).
- Llaves de acceso: solo su SHA-256 en la base; texto en `/<amb>/glosario/llaves/{administracion,ingesta}`.
- Parámetros de infraestructura en SSM.
- Credenciales de despliegue en `.env.aws`, ignorado por git. No hay secretos en el repositorio.

### ADR-5 · Exposición e identidad
Exposición **pública** declarada. Autenticación: llaves de acceso según la sección 2; no hay IdP/MFA propios, y el control por
persona lo ejerce el Portal Interno. El frontend se embebe en el Portal por iframe: la política de seguridad debe permitir
únicamente el dominio del Portal en `frame-ancestors`.
- **Estado actual:** provisional `*.mayoreo.biz` (D06, en el repositorio) y los encabezados que hoy envía Amplify en dev
  (`frame-ancestors 'none'`, `X-Frame-Options: DENY`) **impiden el iframe**. Hay que corregirlo en la plantilla de
  plataforma con el **dominio exacto del Portal [por confirmar con Sistemas, D-P7]**.

### ADR-6 · IAM de mínimo privilegio
El rol de las Lambdas usa la política administrada `AWSLambdaVPCAccessExecutionRole` para la red, más una política propia
(`least-privilege`) que permite solo escribir en los grupos de logs de sus propias funciones y leer el secreto de la base de
datos de la aplicación. Sin comodines de recurso salvo las interfaces de red de la VPC (D11, INFRA4).

### ADR-7 · Datos y nomenclatura
- **Aurora PostgreSQL Serverless v2, versión 16.15** (D08), 0,5–2 ACU en dev y QA (hasta 8 ACU en prod).
- Nomenclatura Intelix: base `may_<amb>_glosario_db`, esquema `may_<amb>_glosario_sch_core`, tablas con prefijo `tbl_`, cuatro
  roles y usuarios (aplicación, despliegue, administrador, reporte).
- Scripts por ambiente: aprovisionamiento, esquema, validación (`TOTAL_FALTA = 0`), rollback y migración, validados en
  PostgreSQL efímero.
- **Aurora frente a RDS:** se tomó Aurora como parte del estándar Intelix; **no hay una comparación documentada** contra RDS
  (D01). Si Arquitectura la solicita, hay que agregar aquí la justificación de costo y concurrencia **[por confirmar]**.
- RDS Proxy solo en prod, por costo (D09). Una VPC por ambiente con su NAT Gateway (D10).

---

## 4. Operación y costo
- **Horario de servicio 05:00–17:00 hora de Costa Rica** (D05): Aurora arranca a las 04:45 y fuera de horario las Lambdas quedan
  en concurrencia 0 y la API responde 503.
- Observabilidad: grupos de logs por función, alarmas de CloudWatch y `GET /health` que responde 503 si Aurora no contesta.
- Costos fijos conocidos aunque el servicio esté apagado: NAT Gateway (unos 32 USD/mes por ambiente) y, en prod, RDS Proxy
  (unos 87 USD/mes).

## 5. Hallazgos conocidos de la certificación (motor de verificación local, 27/11/2026)
- Resultado: **Apto para QA, 97 %**; sin hallazgos críticos. Seguridad 91 %.
- **R2 (alto) — falso positivo documentado (D12):** el motor marca `domain/entities/sync.py`, que no contiene SQL (el `+` es una
  suma de listas de Python). Todo el SQL está en los adaptadores y es parametrizado (psycopg 3). Se solicita a Intelix aceptarlo.
- Pendientes de piloto, fuera del alcance estático: pipeline CI/CD (DEVOPS1, R5), HSTS y TLS del dominio (P2, P2b) y cabeceras
  efectivas (C7, C7b, R6).

## 6. Puntos abiertos que condicionan la aprobación
| # | Pregunta | Quién responde |
|---|---|---|
| D-P4 | Cuenta y región de QA (¿dentro de la sandbox o en una cuenta de Intelix?) | Intelix / Sistemas |
| D-P5 | Repositorio en `git.intelix.biz` con ramas `develop`, `qa`, `master` protegidas | Intelix |
| D-P6 | ¿El pipeline despliega también la plataforma (VPC, Aurora, Amplify) o se hace una vez a mano? | Intelix |
| D-P7 | Dominio exacto del Portal Interno para CORS y `frame-ancestors` | Sistemas / José Luis |
| D-P9 | ¿Se exige trazabilidad por persona? | Arquitectura / Procesos |
| D-P3 | Vista de Softland que lee n8n y su disponibilidad en la réplica | Sistemas |

## 7. Aprobación

| Rol | Nombre | Decisión | Fecha | Firma |
|---|---|---|---|---|
| Arquitectura Intelix | [por confirmar] | | | |
| Calidad Intelix | [por confirmar] | | | |
| Responsable Sistemas Mayoreo | | | | |
