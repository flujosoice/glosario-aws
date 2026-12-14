# Despliegue dev — GLOSARIO (Virginia / us-east-1)

Fecha: 2026-12-14 · Región: `us-east-1` · Cuenta: `331384579644`

| Paso | Estado | Detalle |
|---|---|---|
| verificación del proyecto | OK | PROJECT COMPLETE |
| plataforma | OK | `dev-glosario-platform` · VPC `vpc-0ccacdacc538449f3` (`subnet-0c632929459884e89,subnet-014a0b74bd79a5367`) · RDS DM Integraciones `may-sbx-dms-integrations` (PostgreSQL 17.9, SG `sg-0104b711dbdc22b25`) · Lambda SG `sg-028a23113e9fe4212` · frontend `https://dev.d1ztuq0kb8fsky.amplifyapp.com` |
| base de datos | OK | `may_dev_glosario_db` (`may_dev_glosario_sch_core`): migración completa desde `dev-desarrollos-medida-aurora` hacia `may-sbx-dms-integrations`, validación `TOTAL_FALTA=0`, `0` diferencias (15 tablas, 4 funciones, 6 secuencias) |
| backend | OK | `dev-glosario-api` · 24/24 Lambdas apuntando a `may-sbx-dms-integrations.cm1kkqu6qbjk.us-east-1.rds.amazonaws.com` · API `https://wp56pmk0ya.execute-api.us-east-1.amazonaws.com/dev` |
| frontend | OK | `https://dev.d1ztuq0kb8fsky.amplifyapp.com` (Amplify `d1ztuq0kb8fsky`, rama `dev`, job `1`) |
| verificación en vivo | OK | `GET /health` → `{"estado":"ok","baseDeDatos":"ok"}`, `/terms` → `1246`, `/catalogs` → `24` etiquetas y `4` maestros, `/me` (admin) → `true`, `/admin/dictionary-matches` → `171`, `/sync-runs` → `4`, frontend HTTP `200` |

Horario de servicio deshabilitado (`service_hours.enabled: false`): no se apaga la instancia compartida `may-sbx-dms-integrations` (DM Integraciones).
La base de datos previa en `dev-desarrollos-medida-aurora` se conserva intacta sin modificaciones.
