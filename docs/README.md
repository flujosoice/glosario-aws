# Documentacion del proyecto

Este proyecto fue configurado con la plantilla INTELIX · IA-DLC (`intelix-cli`).

## Empieza aqui

Si acabas de recibir este repositorio, no copies la carpeta de la plantilla (`template_base` para internos o `intelix-cli` para externos) ni pidas a una IA que reconstruya
la plantilla. Sigue la guia de primeros pasos:

- [Primeros pasos con INTELIX CLI](guides/primeros-pasos-intelix-cli.md)
- [Certificacion al finalizar](guides/primeros-pasos-intelix-cli.md#cierre-y-certificacion)
- [Norma de Seguridad de Intelix](estandares/seguridad-equipo-intelix-v1.2.md)
- [`SEGURIDAD.md` en la raiz](../SEGURIDAD.md)

La plantilla ayuda a prevenir errores desde el inicio. No reemplaza la certificacion de los equipos
Intelix de Seguridad, Base de Datos e Infraestructura ni el informe final de `intelix-certificacion`.

## Que es esta plantilla

El repositorio de la plantilla (`template_base` para internos o `intelix-cli` para externos) es el **núcleo reutilizable** con el que INTELIX estandariza el
desarrollo. El comando o wizard `intelix-cli` se llama igual para todos asistido por agentes: metodologia **AI-DLC** (ciclo de vida asistido por
IA), **skills corporativas** (prefijo `intelix-`), **estandares** (desarrollo,
seguridad R1–R14, base de datos), **gobierno de ramas GitLab**, trazabilidad de
avance y **certificacion** de cumplimiento. No es la aplicacion de negocio: es el
ADN comun que se aplica tanto a proyectos nuevos como existentes, con un rigor
proporcional al riesgo del cambio.

## Como se aplica (y como se actualiza)

La plantilla la instala y mantiene el CLI `intelix-cli`. Comandos esenciales:

| Accion | Comando |
|--------|---------|
| Configurar un proyecto nuevo | `intelix-cli init` |
| Auditar un repositorio existente sin escribir | `intelix-cli adopt --analyze` |
| Adoptar un repositorio existente con snapshot/rollback | `intelix-cli adopt --apply` |
| Configurar el repo actual directamente (avanzado) | `intelix-cli init --here` |
| **Actualizar a una nueva version** de skills/docs | `intelix-cli update` |
| Verificar el versionado de la plantilla | [guides/versionado-plantilla-intelix.md](guides/versionado-plantilla-intelix.md) |
| Ver personalizaciones y conflictos tras `update` | `intelix-cli managed-files --status` |

> **Para actualizar un proyecto ya configurado:** primero fija la versión/tag aprobada de
> la plantilla (`template_base` o `intelix-cli`) y ejecuta `intelix-cli update` en una rama del proyecto. El
> `update` actualiza skills, docs, reglas/steering y el fragmento CI; preserva personalizaciones locales
> y, ante un cambio simultaneo, genera `.intelix-new` en vez de sobrescribir (resolver con
> `managed-files --accept-local` / `--accept-template`). No toca el codigo fuente del proyecto.
> Usa `--template-only` si no quieres tocar el runtime AI-DLC.

## Por donde empezar

| Si necesita… | Lea |
|--------------|-----|
| Saber **todo lo que incluye** la plantilla | [FUNCIONALIDADES_PRINCIPALES.md](FUNCIONALIDADES_PRINCIPALES.md) · [HTML](FUNCIONALIDADES_PRINCIPALES.html) |
| Entender o revisar el perfil del proyecto | [guides/perfiles-proyecto-intelix.md](guides/perfiles-proyecto-intelix.md) |
| Revisar el estándar Kotlin/KMP para QA | [estandares/estandares-mobile-kmp-intelix.md](estandares/estandares-mobile-kmp-intelix.md) |
| Aplicar el estándar de frontend del grupo Mayoreo | [estandares/estandares-frontend-mayoreo.md](estandares/estandares-frontend-mayoreo.md) |
| Operar el dia a dia (Discovery, gates, roles) | [guides/gobierno-iadlc-intelix.md](guides/gobierno-iadlc-intelix.md) |
| Pasar los gates de calidad (diseno, seguridad del diff, DoD) | [guides/gobierno-iadlc-intelix.md](guides/gobierno-iadlc-intelix.md) (seccion 5.1) |
| Diagnosticar un log de CI/CD o ver patrones de avance | [guides/gobierno-iadlc-intelix.md](guides/gobierno-iadlc-intelix.md) (seccion 5.1) |
| Estructurar prompts por fase (anti-alucinacion) | [guides/prompting-por-fase-aidlc.md](guides/prompting-por-fase-aidlc.md) |
| Clasificar un cambio y estimar segun la clase | [guides/gobierno-iadlc-intelix.md](guides/gobierno-iadlc-intelix.md) |
| Operar el ciclo completo: perfil, estimación, equipos, baseline, tracking y actualización | [guides/flujo-operativo-proyecto-intelix.md](guides/flujo-operativo-proyecto-intelix.md) |
| Consolidar estimaciones y tracking de varias ramas | [guides/estimacion-multirrama.md](guides/estimacion-multirrama.md) |
| Consultar tareas propias y reportes del consolidado | [guides/flujo-operativo-proyecto-intelix.md](guides/flujo-operativo-proyecto-intelix.md#8-desarrollo-y-seguimiento-diario) · [guides/estimacion-multirrama.md](guides/estimacion-multirrama.md) |
| Arrancar con Discovery | [guides/path-with-discovery.md](guides/path-with-discovery.md) |
| Arrancar sin Discovery | [guides/path-without-discovery.md](guides/path-without-discovery.md) |
| Validar el handoff (Gate 0) | [guides/quality-gate-0.md](guides/quality-gate-0.md) |
| Contar iteraciones de Inception / rework de alcance | [guides/inception-iterations.md](guides/inception-iterations.md) |
| Diseñar acceso seguro entre cuentas AWS | [guides/guia-cross-account-aws.md](guides/guia-cross-account-aws.md) |
| Entregar como PO | [guides/po-cheatsheet.md](guides/po-cheatsheet.md) |
| Optimizar Kiro (contexto y tokens) | [guides/guia-optimizar-kiro.md](guides/guia-optimizar-kiro.md) |
| Configurar steering + AI-DLC a mano (sin power) | [guides/guia-configuracion-steering-aidlc-manual.md](guides/guia-configuracion-steering-aidlc-manual.md) |
| Propiedad de AGENTS.md, steering y reglas por agente | [guides/contrato-propiedad-instrucciones.md](guides/contrato-propiedad-instrucciones.md) |
| Migrar AGENTS.md cuando el framework reclama su propiedad | [guides/migracion-propiedad-agents-md.md](guides/migracion-propiedad-agents-md.md) |
| Integrar CI sin reemplazar el pipeline existente | [guides/integracion-ci-aditiva.md](guides/integracion-ci-aditiva.md) |
| Revisar personalizaciones y conflictos de `update` | [guides/archivos-administrados-intelix.md](guides/archivos-administrados-intelix.md) |
| Migrar estado AI-DLC v1 a v2 | [guides/migracion-estado-aidlc.md](guides/migracion-estado-aidlc.md) |
| Entender cómo se selecciona el layout o intent activo | [guides/resolucion-layout-aidlc.md](guides/resolucion-layout-aidlc.md) |

## Cómo leer esta carpeta

No todos los documentos aplican a todos los proyectos. La carpeta contiene el núcleo común y
material condicionado por el perfil, el stack o el rol:

| Necesidad | Documentos principales | Aplicabilidad |
|---|---|---|
| Arrancar o adoptar | `guides/primeros-pasos-intelix-cli.md`, `guides/matriz-soporte-intelix.md` | Todo proyecto |
| Operar el ciclo completo | `guides/flujo-operativo-proyecto-intelix.md` | Todo proyecto; el detalle cambia por stack |
| Clasificar y corregir el perfil | `guides/perfiles-proyecto-intelix.md` | Todo proyecto |
| Discovery, Inception y gates | `guides/path-with-discovery.md`, `path-without-discovery.md`, `quality-gate-0.md`, `gobierno-iadlc-intelix.md` | Según el recorrido |
| Estimar y coordinar varios equipos | `guides/estimacion-multirrama.md`, `intelix-estimacion/SKILL.md` | Proyectos con plan o varios colaboradores |
| Seguir tareas y avance | `intelix-task-tracker`, `intelix-seguimiento-plan`, `intelix-consolidado-avance` | Proyectos con tracking |
| Desarrollo web Mayoreo | `estandares/estandares-frontend-mayoreo.md` | Solo clientes del grupo Mayoreo y soluciones web |
| Desarrollo móvil | `estandares/estandares-mobile-kmp-intelix.md` | KMP/Android/Kotlin |
| Bases de datos | `README-solucion-base-de-datos.md` y estándares de BD | Solo si el proyecto tiene BD |
| GitLab y roles | `estrategia-control-versiones.md`, `guia-configuracion-gitlab.md`, `roles-y-accesos-gitlab.md` | Líderes y Maintainers |
| Seguridad y certificación | `estandares/seguridad-*`, `SEGURIDAD.md`, `scripts/verificacion/` | Todo proyecto, con controles por aplicabilidad |

`README.md` es el índice operativo. `FUNCIONALIDADES_PRINCIPALES.md` es el inventario para onboarding
y gerencia; `FUNCIONALIDADES_PRINCIPALES.html` es su presentación visual equivalente. Los dos deben
actualizarse juntos. `README-solucion-base-de-datos.md` es una guía de dominio, no un requisito para
proyectos sin base de datos.


Antes de adoptar INTELIX en un repositorio existente, consultar
[guides/matriz-soporte-intelix.md](guides/matriz-soporte-intelix.md) y ejecutar
`intelix-cli adopt --analyze`.

## Estandares (no negociables)

| Documento | Tema |
|-----------|------|
| [estandares/estandares-desarrollo-intelix.md](estandares/estandares-desarrollo-intelix.md) | IaC, SAM, React, Lambda/ECS, hexagonal |
| [estandares/estandares-mobile-kmp-intelix.md](estandares/estandares-mobile-kmp-intelix.md) | Kotlin/KMP y preparación técnica para QA (`MOB1`–`MOB8`) |
| [estandares/estandares-frontend-mayoreo.md](estandares/estandares-frontend-mayoreo.md) | Identidad visual web del grupo Mayoreo (solo si el perfil lo declara) |
| [estandares/seguridad-baseline.md](estandares/seguridad-baseline.md) | Controles R1–R14 (baseline operativo) |
| [estandares/seguridad-equipo-intelix-v1.2.md](estandares/seguridad-equipo-intelix-v1.2.md) | Norma del equipo de Seguridad de Intelix: 26 controles, puertas G0–G5, bloqueos BA-1/2/3 |
| [../SEGURIDAD.md](../SEGURIDAD.md) | Check de seguridad de cada commit (bloques S/M/D); vive en la raiz del proyecto |

> La copia canonica de desarrollo esta en `docs/estandares/`. Si existe
> `docs/estandares-desarrollo-intelix.md` en la raiz de docs, es un alias legado:
> use siempre la ruta bajo `estandares/`.

## Base de datos (nomenclatura y aprovisionamiento)

| Documento | Tema |
|-----------|------|
| [README-solucion-base-de-datos.md](README-solucion-base-de-datos.md) | Guia practica (OLTP / lago / bridge) |
| [estandares-base-de-datos.md](estandares-base-de-datos.md) | Marco general por naturaleza |
| [estandares-base-de-datos-oltp-intelix.md](estandares-base-de-datos-oltp-intelix.md) | OLTP multi-motor |
| [estandares-lago-de-datos-intelix.md](estandares-lago-de-datos-intelix.md) | Lago (bronze → silver → gold → ssot) |
| [estandares-datawarehouse-intelix.md](estandares-datawarehouse-intelix.md) | Modelo dimensional (DWH) |
| [estandares-bridge-intelix.md](estandares-bridge-intelix.md) | Bridge / interface |

Skills: `intelix-db-provisioning` (OLTP) y `intelix-datalake-naming` (validador).

## Gobierno GitLab

| Documento | Tema |
|-----------|------|
| [estrategia-control-versiones.md](estrategia-control-versiones.md) | develop · qa · master |
| [protocolo-hotfixes.md](protocolo-hotfixes.md) | Emergencias y backport |
| [guia-configuracion-gitlab.md](guia-configuracion-gitlab.md) | Proteccion de ramas |
| [roles-y-accesos-gitlab.md](roles-y-accesos-gitlab.md) | Roles |
| [guia-seguimiento-gitlab.md](guia-seguimiento-gitlab.md) | Seguimiento |
| [guia-nuevo-proyecto-lider.md](guia-nuevo-proyecto-lider.md) | Alta de proyecto (lider) |

## Herramientas

| Herramienta | Donde |
|-------------|--------|
| Gate 0 | `python .intelix/scripts/validate_discovery_gate.py` |
| Gate de arquitectura (diseno) | `python .intelix/scripts/arquitectura_gate.py` |
| Linter de seguridad incremental | `node scripts/verificacion/lib/linter-incremental.js --staged` |
| Diagnostico de logs de CI/CD | `python .intelix/scripts/devops_diagnostico.py --stdin` |
| Observador de tareas (patrones) | `python .intelix/scripts/observador_tareas.py` |
| Iteraciones Inception / impacto Construction | `python .intelix/scripts/inception_iterations.py` |
| Validar aportes de estimación | `node .intelix/scripts/estimacion/aportes.mjs validate --dir docs/estimacion` |
| Consolidar aportes de estimación | `node .intelix/scripts/estimacion/aportes.mjs consolidate --dir docs/estimacion` |
| Certificacion | `node scripts/verificacion/analizador.js --proyecto .` |
| Contrato de producto | `Product-Definition/` |
| Pin AI-DLC | `.intelix/config.json` → `aidlcVersion` |
| Asegurar plantilla + runtime autorizados | [guides/fuente-autorizada-plantilla-y-aidlc.md](guides/fuente-autorizada-plantilla-y-aidlc.md) |
| Chequeo local | `python .intelix/scripts/verify_authorized_stack.py` |

Las skills se invocan desde el agente de codigo (prefijo `intelix-`). Listado completo en [FUNCIONALIDADES_PRINCIPALES.md](FUNCIONALIDADES_PRINCIPALES.md) seccion 4.

## Catalogo de skills (que hacen y como se usan)

Las skills viven en la carpeta nativa del agente elegido (p. ej. `.kiro/`,
`.cursor/skills/`, `.claude/skills/`, `.agents/skills/`). Se **invocan desde el chat
del agente** describiendo la tarea; algunas traen un motor/script que se corre en la
terminal. Varias skills con scripts Python traen su `requirements.txt`: instalarlo
antes de usarlas.

### Planificacion y requerimientos

| Skill | Para que sirve | Como se usa |
|-------|----------------|-------------|
| `intelix-objetivos-y-plan-trabajo` | Objetivos y plan segun la clase (Menor/Intermedio/Mayor) | Pedir en el agente "definir objetivos / plan de trabajo" |
| `intelix-ficha-de-solicitud` | Ficha de solicitud trazable desde el pedido | "crear/completar una ficha de solicitud" |
| `intelix-estimacion` | Estimacion de esfuerzo (HH) en Excel; aportes multi-rama, baseline FINAL e importador de actividades de equipos externos | "estimar", "plan de trabajo" o "importar actividades de Base de datos/Infraestructura"; ver `guides/estimacion-multirrama.md` |
| `intelix-requirements-matrix-excel` | Matriz de requerimientos en Excel | "matriz de requerimientos en Excel" |
| `intelix-requirements-matrix-pdf` | La misma matriz en PDF | "matriz de requerimientos en PDF" |

### Documentacion y conversion

| Skill | Para que sirve | Como se usa |
|-------|----------------|-------------|
| `intelix-project-docs-html` | Documentacion HTML del proyecto + Swagger UI | "generar documentacion HTML" |
| `intelix-file-to-markdown` | Convierte PDF/Word/Excel/etc. a Markdown | "convertir este archivo a Markdown" |

### Seguimiento y avance

| Skill | Para que sirve | Como se usa |
|-------|----------------|-------------|
| `intelix-task-tracker` | Avance por tarea con verificacion humana | Trabaja sobre el tracking AI-DLC; "ver avance / tareas pendientes" |
| `intelix-seguimiento-plan` | Snapshot baseline vs real (% agente / verificado) | "reporte de seguimiento del plan" |
| `intelix-roadmap-generator-html` | Roadmap/linea de tiempo en HTML | "generar un roadmap" desde el Excel del plan |
| `intelix-consolidado-avance` | Avance consolidado multi-rama / multi-dev y vista personal de tareas | "avance consolidado" o `intelix-cli mis-tareas` |
| `intelix-inception-iterations` | Vueltas de Inception y rework de alcance (HH) | `python .intelix/scripts/inception_iterations.py` |

### Gates de calidad del ciclo (Oleada A)

| Skill | Para que sirve | Como se usa |
|-------|----------------|-------------|
| `intelix-arquitectura-gate` | Valida el diseno (ADR) antes de codificar | `python .intelix/scripts/arquitectura_gate.py --scaffold` y luego sin flags |
| `intelix-seguridad-linter` | Aviso temprano de seguridad (R1–R7 y controles estaticos C4–C14) sobre el diff; no certifica | `git diff --name-only --cached \| node scripts/verificacion/lib/linter-incremental.js --staged` |
| `intelix-qa-gate` | Definition of Done por unidad y checklist Pre-Deploy (R11) | Pedir "cerrar la unidad / checklist pre-deploy"; orquesta tracker + certificacion |
| `intelix-prueba-funcionamiento` | Prueba de funcionamiento de una app web o API con el ejecutor de pruebas del proyecto; deja evidencia para `intelix-qa-gate` | Pedir "prueba de funcionamiento" o "prueba minima"; propone el plan y espera tu confirmacion |

### Cierre obligatorio de cualquier desarrollo

La plantilla ayuda a prevenir errores, pero no certifica por si sola la aplicacion. Al finalizar el
desarrollo, ejecuta la skill `intelix-certificacion` con el tipo de aplicacion, la exposicion y el
destino QA/produccion. El informe generado indica el estado del proyecto y su aptitud para desplegarse.
Los equipos Intelix de Seguridad, Base de Datos e Infraestructura deben revisar y certificar que el
uso de la plantilla no dejo fuera sus controles especializados.

No se debe pedir a una IA que copie `template_base` / `intelix-cli` o genere skills derivadas. Las mejoras se hacen en
la fuente de verdad, pasan revision y se distribuyen mediante un release de `intelix-cli`.

### Diagnostico y mejora continua (Oleada B, solo lectura)

| Skill | Para que sirve | Como se usa |
|-------|----------------|-------------|
| `intelix-devops-diagnostico` | Clasifica un log de CI/CD y propone fix guiado (no despliega) | `python .intelix/scripts/devops_diagnostico.py --stdin` (pegar el log) o `--archivo <log>` |
| `intelix-observador-tareas` | Patrones de avance/cuellos/rework reusando tracker + ledger | `python .intelix/scripts/observador_tareas.py` |

### Gobierno, certificacion, datos y movil

| Skill | Para que sirve | Como se usa |
|-------|----------------|-------------|
| `intelix-git-flow` | Arbol de ramas y protecciones GitLab | "preparar git flow / proteger ramas" |
| `intelix-certificacion` | Dictamen Apto / Con observaciones / No apto para QA o produccion | Corre el motor `scripts/verificacion/` y redacta el acta |
| `intelix-db-provisioning` | Scripts SQL de aprovisionamiento OLTP multi-motor | "aprovisionar base de datos transaccional" |
| `intelix-datalake-naming` | Valida nomenclatura analitica (lago/DWH/bridge) | "validar nombres de tablas del lago" |
| `intelix-mobile-kmp` | Desarrollo/revision Android Kotlin y KMP (+ estandar AFV) | "feature/correccion/revision en modulo Kotlin o KMP" |
| `intelix-frontend-mayoreo` | Estandar visual web del grupo Mayoreo; solo si el perfil lo declara | "crear pantalla web para Beval" |

Guia de prompts por fase para usar mejor las skills:
[guides/prompting-por-fase-aidlc.md](guides/prompting-por-fase-aidlc.md).
Como encajan los gates en el ciclo: [guides/gobierno-iadlc-intelix.md](guides/gobierno-iadlc-intelix.md) (seccion 5.1).
