# ADR — Decisiones de Arquitectura

Proyecto: Glosario de Términos Mayoreo (`glosario-aws`)
Clase (Menor/Intermedio/Mayor): Intermedio (cronograma de 3 semanas; pendiente registrar en `.intelix/project-profile.json`)
Fecha: 2026-11-30
Autor / Arquitecto: Sistemas (RT de Personal) y Procesos · Pendiente revisión Arquitectura Intelix [nombre por confirmar]
Estado: BORRADOR — propuesto, sin aprobar (destino: QA; sin pase a producción en este alcance)

> Puerta previa a Construction / validación para pase a QA.
> Estándar de referencia: `docs/estandares/estandares-desarrollo-intelix.md` (`intelix-cli`, plantilla `arquitectura_gate.py`).
> Procedencia: consolidado desde `DECISIONES.md` (D01–D20 y pendientes D-P1…D-P11), `HANDOFF.md`, `PROJECT_REPORT.md`, `backend/template.yaml`, `backend/samconfig.toml`, `deploy/config.yaml`, `frontend/amplify.yml` y `frontend/src/main.tsx`. Lo no respaldado en repositorio queda marcado **[por confirmar]**. (`DECISIONES.md` cita `docs/adr/0001-acceso-sin-cognito.md` del 09/11/2026, que no está en esta copia del repositorio; este ADR consolida el diseño vigente).

---

## 1. Contexto y problema

El Glosario de Términos de Mayoreo vivía en una aplicación de `claude.ai` alimentada manualmente con hojas de cálculo. Para llevarlo al entorno QA de AWS bajo los estándares de Intelix, se reconstruyó como una aplicación web y API serverless sobre Aurora PostgreSQL.

- **Usuarios:** equipo de **Procesos** (administra términos, etiquetas, maestros y coincidencias con el Diccionario de Softland) y personal de las compañías del grupo (**Cofersa, Febeca, Sillaca, Beval y Mundi Partes**) para consulta en solo lectura.
- **Acceso:** la aplicación se abre embebida desde dos enlaces del **Portal Interno Mayoreo**: un enlace general (solo lectura) y un enlace de administración para Procesos.
- **Ingesta:** los catálogos de soporte (matrices de atributos de Artículos y Clientes en Google Sheets y Diccionario de datos de Softland) se cargan por una API de ingesta alimentada desde **n8n** (`docs/ingesta-n8n.md`, decisión D03). Los términos no se sincronizan desde fuentes externas: se editan directamente en Administración.

---

## 2. Capas (arquitectura hexagonal)

El backend en `backend/src/` separa estrictamente dominio, aplicación, infraestructura y puntos de entrada. El dominio no depende de `boto3`, de HTTP ni de PostgreSQL.

- **Domain (`backend/src/domain/`):** entidades (`access.py`, `catalog.py`, `dictionary.py`, `glossary.py`, `sync.py`), objetos de valor, excepciones y servicios de dominio puros (reglas de negocio, normalización de filas de ingesta, validación de campos y borrado lógico).
- **Application (`backend/src/application/`):** casos de uso (`access.py`, `catalogs.py`, `dictionary.py`, `glossary.py`, `sync.py`, `resolve_current_user.py`, `common.py`), DTOs (`dto/principal.py`) y puertos/interfaces (`ports/unit_of_work.py`, `ports/app_unit_of_work.py`, `ports/glossary.py`, `ports/app_user_repository.py`), incluyendo la lógica de autorización por llave (`require_admin`, `require_ingest`, `require_grant`).
- **Infrastructure (`backend/src/infrastructure/`):**
  - Adaptadores PostgreSQL (`infrastructure/database/postgresql/`): repositorios (`term_repository.py`, `catalog_repository.py`, `dictionary_repository.py`, `sync_run_repository.py`, `app_user_repository.py`), unidades de trabajo (`unit_of_work.py`, `app_unit_of_work.py`), conexión con `psycopg` 3 (`connection.py`) y mapeo de errores (`errors.py`). Todo el SQL parametrizado vive exclusivamente en estos adaptadores.
  - Adaptador AWS (`infrastructure/aws/secrets.py`): lectura cacheada de secretos en AWS Secrets Manager.
- **Entrypoints (`backend/src/entrypoints/lambda_handlers/`):** 24 funciones Lambda (23 endpoints HTTP + tarea programada `ExpireStaleSyncRunsJob`), con cableado central en `container.py` y adaptador HTTP en `http_adapter.py`.

---

## 3. Cómputo: Lambda vs ECS

- **Decisión:** **AWS Lambda** (Python 3.13, arquitectura `x86_64`, `512 MB`, timeout `30 s`) detrás de **API Gateway REST (`REGIONAL`)**, en lugar de ECS/Fargate.
- **Justificación (duración, carga, costo y estándar) [por confirmar con el equipo de Arquitectura]:**
  - Peticiones cortas y acotadas: incluso la carga del Diccionario completo (15.656 columnas) se procesa en 16 lotes HTTP de hasta 1.000 filas (unos 30 s en total, bien por debajo del timeout de 30 s por invocación).
  - Uso de horario de oficina (`05:00–17:00` hora Costa Rica): fuera de horario las Lambdas pasan a concurrencia reservada `0` y Aurora se detiene, evitando costo fijo de contenedores ECS/Fargate encendidos.
  - Sin procesos de larga duración, WebSockets ni estado en memoria entre invocaciones.
  - Alineado al estándar serverless de Intelix (D01).

---

## 4. Ambientes y parametrización

Una sola plantilla SAM (`backend/template.yaml`) parametrizada para los tres ambientes (`dev`, `qa`, `prod`) mediante `backend/samconfig.toml` y `deploy/config.yaml`:

- **Pilas CloudFormation/SAM:** `<amb>-glosario-platform` (red, Aurora, Amplify, runner de BD) y `<amb>-glosario-api` (API Gateway, WAF, Lambdas, EventBridge Scheduler).
- **Parámetros por ambiente (`backend/template.yaml`):** `Environment` (`dev | qa | prod`), `VpcSubnetIds`, `LambdaSecurityGroupId`, `DbProxyEndpoint`, `DbSecretName`, `DbName`, `AllowedOrigins`, `CognitoUserPoolArn`, `AlarmTopicArn`, `LogLevel`, `WafRateLimit`.
- **Nombres de base de datos por ambiente:** `may_dev_glosario_db` (dev), `may_qa_glosario_db` (qa), `may_prd_glosario_db` (prod), todos en región `us-west-2` en `samconfig.toml` (QA/prod por confirmar según cuenta destino, D-P4).
- **Red y cómputo por ambiente (`deploy/config.yaml`):**
  - `dev`: VPC propia `10.40.0.0/16`, `use_rds_proxy: false`, Aurora `0.5–2` ACU.
  - `qa`: VPC propia `10.41.0.0/16`, `use_rds_proxy: false`, Aurora `0.5–2` ACU.
  - `prod`: VPC propia `10.42.0.0/16`, `use_rds_proxy: true`, Aurora `0.5–8` ACU.
- **Observabilidad y horario:** retención de logs de 7 días fuera de producción y 30 días en `prod`; `GET /health` valida conectividad a Aurora; horario de servicio `05:00–17:00` (`America/Costa_Rica`, warmup `04:45`).
- **Control de versiones y promoción (D14):** flujo GitLab (`git.intelix.biz`) con ramas protegidas `develop` → dev, `qa` → QA y `master` → prod (tag `vX.Y.Z`). *(Pendiente crear repositorio en GitLab e incorporar `.gitlab-ci.yml` y `.intelix/` en esta carpeta).*

---

## 5. Secretos y configuración

- **Credenciales de base de datos en AWS Secrets Manager:** `/<amb>/glosario/db/{app,deploy,dba,report}`. El rol de ejecución de las Lambdas únicamente tiene permiso `secretsmanager:GetSecretValue` sobre el secreto de aplicación (`ReadDbSecret`).
- **Llaves de acceso:** en Aurora (`tbl_llaves_acceso`) se almacena únicamente la huella **SHA-256** de cada llave; los textos en claro se resguardan en Secrets Manager (`/<amb>/glosario/llaves/{administracion,ingesta}`) y nunca en el repositorio.
- **Parámetros de configuración en AWS SSM Parameter Store:** `/<amb>/glosario/network/subnets`, `/<amb>/glosario/network/lambda-sg`, `/<amb>/glosario/db/proxy-endpoint` y `/<amb>/glosario/frontend/origin`.
- **Variables de entorno en `UPPER_SNAKE_CASE`:** `ENVIRONMENT`, `SERVICE_NAME`, `LOG_LEVEL`, `DB_SECRET_NAME`, `DB_NAME`, `DB_PROXY_ENDPOINT`, `DB_PORT`, `DB_SSLMODE`, `ALLOWED_ORIGINS`. Sin credenciales ni ARNs hardcodeados en código ni en `samconfig.toml`.
- **Credenciales de despliegue local:** en `.env.aws` (excluido por `.gitignore`).

---

## 6. Exposición y seguridad

- **Exposición:** `publica` (pública). API Gateway REST `REGIONAL` accesible desde internet porque el acceso se realiza embebido desde el Portal Interno Mayoreo sin VPN corporativa.
- **Excepción principal al estándar — acceso sin Cognito (D02):** la aplicación **no utiliza Amazon Cognito ni sesión por usuario**; el control de quién ve cada enlace reside en el Portal Interno Mayoreo:

| Actor | Mecanismo de acceso | Alcance autorizado |
|---|---|---|
| Colaborador con enlace general | Sin llave (`Authorizer: NONE`) | Solo lectura del glosario (`GET /terms`, `/catalogs`, `/me`, `/health`) |
| Departamento de Procesos | Enlace con fragmento `…/administracion#llave=<llave>` | Escritura en términos, etiquetas, maestros y revisión del Diccionario |
| n8n (ingesta automática) | Cabecera `Authorization: Llave <llave>` | Endpoints de carga por lotes (`/ingest/sync-runs*`) |

- **Alternativas descartadas y plan de salida:**
  - *Cognito con usuario por persona:* descartado por generar un segundo inicio de sesión no deseado por el negocio.
  - *Cognito federado con el IdP del Portal:* descartado por dependencia de Sistemas fuera del plazo inicial; queda definido como **ruta de salida natural** si Arquitectura exige identidad nominal. (El `UserPool` / `UserPoolClient` que hoy crea `backend/template.yaml` cuando `CognitoUserPoolArn` está vacío no es usado por la aplicación y puede retirarse al aprobarse este ADR, pendiente D-P8).
  - *API privada:* descartada por requerir VPN para usuarios finales.
- **Controles compensatorios verificados:**
  1. Llaves almacenadas solo como **SHA-256** en `tbl_llaves_acceso`; revocación inmediata (`activa = false`) sin redespliegue.
  2. Separación estricta de propósitos (`403` cruzado entre llave de administración e ingesta, verificado en dev el 26/11/2026).
  3. **AWS WAFv2 (`ApiWebAcl`)** delante de API Gateway: límite de peticiones por IP (`RateLimitPerIp`, bloqueo), reglas administradas (`AWSManagedRulesCommonRuleSet`, `AWSManagedRulesKnownBadInputsRuleSet`) y regla `BodySizeLimit` (máximo 8 KB por cuerpo en toda la API, exceptuando únicamente `POST /ingest/sync-runs/{runId}/rows`, D16).
  4. **CORS estricto** mediante parámetro SSM `AllowedOrigins` (`/<amb>/glosario/frontend/origin`).
  5. **CSP y cabeceras de seguridad** en `frontend/amplify.yml` (HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `frame-ancestors`).
  6. La llave de administración viaja en el fragmento `#llave=` (el navegador no lo envía en la URL al servidor) y se conserva en `sessionStorage`; toda operación de escritura audita la etiqueta de la llave.
- **IAM de mínimo privilegio (`LambdaExecutionRole` en `backend/template.yaml`):**
  - Política administrada `AWSLambdaVPCAccessExecutionRole` para interfaces de red en VPC (reemplazó el comodín anterior `INFRA4`).
  - Política inline `least-privilege` limitada exclusivamente a escribir logs en los Log Groups propios del servicio y leer el secreto de BD de la aplicación (`ReadDbSecret`).

---

## 7. Datos

- **Motor y versión:** **Aurora PostgreSQL Serverless v2**, versión **`16.15`** (fijada en `deploy/config.yaml` tras validar disponibilidad en `us-west-2`, D08).
- **Comparación Aurora vs. RDS [por confirmar si Arquitectura la solicita]:** se adoptó Aurora Serverless v2 conforme al estándar Intelix para ambientes serverless y escalado a `0.5–2` ACU en dev/QA (apagado fuera de horario); queda pendiente documentar una comparativa formal de costo/concurrencia frente a RDS si Arquitectura lo exige.
- **Nomenclatura estándar Intelix:** base `may_<amb>_glosario_db`, esquema `may_<amb>_glosario_sch_core`, 14 tablas con prefijo `tbl_` (`tbl_terminos`, `tbl_etiquetas`, `tbl_maestros`, `tbl_diccionario_softland`, `tbl_sincronizaciones`, `tbl_llaves_acceso`, etc.), 4 roles (`ro_/rw_/ddl_/admin_glosario`) y 4 usuarios (`usr_glosario_{report,app,deploy,dba}`).
- **Scripts por ambiente (`database/environments/qa/` y `prd/`):** `provisioning`, `schema`, `data`, `validation` (`TOTAL_FALTA = 0`), `rollback` y `migration`, validados en PostgreSQL efímero.
- **Integración con fuentes:** AWS no se conecta directamente a Softland ni a Google Sheets (D04); n8n envía lotes transaccionales a `/ingest/sync-runs*` y un job horario (`ExpireStaleSyncRunsJob`) marca como fallidas cargas abiertas por más de 2 horas.

---

## 8. Frontend (si aplica)

- **Stack y arquitectura:** React 19 + Vite + TypeScript en `frontend/`, siguiendo el patrón Intelix `Page → Controller → Api → axiosApiGateway` (`src/shared/api/axios-api-gateway.ts`) con módulos por vista en `src/views/{access,catalogs,dictionary,glossary}/`.
- **Hosting y entrega:** **AWS Amplify Hosting** (`amplify-static`, configurado en `frontend/amplify.yml`), con reescritura SPA hacia `/index.html` (código `200`).
- **Fuentes y CSP:** desde el 27/11/2026 las tipografías (`@fontsource/inter` y `@fontsource/ibm-plex-mono`) se empaquetan localmente en `frontend/src/main.tsx` (resolviendo `D-P10`). *Nota operativa:* `frontend/amplify.yml` aún conserva `https://fonts.googleapis.com` / `https://fonts.gstatic.com` en la CSP y `frame-ancestors 'self' https://*.mayoreo.biz` provisional, y en `dev` se observó que Amplify devolvía `frame-ancestors 'none'` / `X-Frame-Options: DENY` bloqueando el iframe; debe confirmarse en QA el dominio exacto del Portal Interno (`D-P7`) y verificar las cabeceras efectivas.
- **Nota de plantilla:** `frontend/src/shared/auth/cognito-auth.ts` y la dependencia `aws-amplify` se conservan en el proyecto porque el validador estático del estándar las requiere, aunque la app no las invoca en tiempo de ejecución.

---

## 9. Riesgos y decisiones abiertas

### Riesgos aceptados (excepción sin Cognito)
| Riesgo | Mitigación / estado |
|---|---|
| Quien tenga el enlace de administración puede escribir (sin identidad individual por usuario) | Emitir una llave por persona o grupo con etiqueta propia (D-P9); el Portal Interno restringe quién recibe el enlace |
| Filtración de llave permite acceso hasta su revocación | Revocación inmediata (`activa = false`) y rotación manual (D19) |
| Enlace con `#llave=` en historial del navegador | Uso embebido desde el Portal; rotación manual ante pérdida de equipo |
| API pública sin autorizador de Cognito en API Gateway | WAFv2 (rate limit + reglas administradas + límite de cuerpo), CORS estricto y validación de hash SHA-256 en toda escritura/ingesta |

### Estado de certificación local (27/11/2026)
- Resultado registrado del motor local: **Apto para QA (97 %)**, **0 hallazgos críticos**, Seguridad **91 %**, 84 pruebas en verde, cobertura **92 %** (`backend/coverage.xml`) y `ruff` limpio.
- **Falso positivo documentado (`R2` — Alto, D12):** el motor marca `domain/entities/sync.py` donde no existe SQL (el operador `+` concatena listas en Python); todas las consultas SQL están parametrizadas con `psycopg` 3 en `infrastructure/database/postgresql/`. Se solicita a Intelix su aceptación formal o corrección en el motor.
- **Controles diferidos al entorno desplegado (fuera de alcance estático):** pipeline CI/CD (`DEVOPS1`, `R5`), TLS/HSTS en dominio (`P2`, `P2b`) y cabeceras efectivas de Amplify (`C7`, `C7b`, `R6`).

### Decisiones abiertas que condicionan el pase a QA
| ID | Tema pendiente | Responsable |
|---|---|---|
| D-P4 | Cuenta AWS y región definitivas para QA (decisión D20 descarta usar la sandbox `331384579644`) | Intelix / Sistemas |
| D-P5 | Creación del repositorio en `git.intelix.biz` (ramas `develop`, `qa`, `master` protegidas) e inclusión de `.gitlab-ci.yml` y `.intelix/` | Intelix |
| D-P6 | Quién y cómo despliega la pila `qa-glosario-platform` (VPC, Aurora, Amplify, runner BD, SSM, Secrets Manager), ya que el pipeline solo ejecuta `sam deploy` | Intelix |
| D-P7 | Dominio exacto del Portal Interno Mayoreo para cerrar CORS (`AllowedOrigins`) y `frame-ancestors` | Sistemas / Procesos |
| D-P8 | Confirmar retiro del `UserPool` de Cognito no utilizado en `backend/template.yaml` | Arquitectura Intelix |
| D-P9 | Confirmar si se exige trazabilidad por persona (llaves individuales vs. federación) | Arquitectura Intelix / Procesos |
| D-P3 | Nombre exacto de vista y usuario de lectura en la réplica de Softland para el flujo n8n del Diccionario | Sistemas |
| D-P2 | Definir si los atributos sincronizados en `tbl_atributos_maestro` se mostrarán en Administración antes de aceptación | Procesos |

### Aprobación (sign-off humano)
| Rol | Nombre | Decisión | Fecha | Firma |
|---|---|---|---|---|
| Arquitectura Intelix | [por confirmar] | | | |
| Calidad Intelix | [por confirmar] | | | |
| Responsable del proyecto (Mayoreo) | [por confirmar] | | | |
