---
inclusion: always
---

# Seguridad baseline INTELIX (R1–R14)

Fuente canonica compartible: `docs/estandares/seguridad-baseline.md`.
Norma del equipo de Seguridad de Intelix (26 controles, G0–G5, BA-1/2/3): `docs/estandares/seguridad-equipo-intelix-v1.2.md`.
Check de cada commit (bloques S/M/D): `SEGURIDAD.md` en la raiz del proyecto.

- HARD-STOP: R1, R3, R5, R6, R11. No cerrar unidad ni desplegar con estos abiertos.
- Registrar cada control: cumplido | no-cumplido | N/A-justificado | diferido-piloto.
- No inventar integraciones ni secretos. Leer `Product-Definition/technical-environment.md`.
- Antes de Inception: Gate 0 (`python .intelix/scripts/validate_discovery_gate.py`).
- Trazabilidad R14: este steering + el estandar de desarrollo en `docs/estandares/`.

## Bloqueos absolutos y rol del agente (norma del equipo de Seguridad)

Son norma de seguridad, no de aplicaciones. No admiten excepcion ni N/A.

- **BA-2 — nunca apruebes, firmes ni promuevas un cambio como agente.** La aprobacion, el merge y la
  promocion los decide y los firma una persona identificada. No ejecutes codigo generado sin que haya
  pasado revision humana.
- **BA-1 — ningun secreto en codigo, historial ni en el canal de IA** (ver seccion siguiente).
- **BA-3 — no desactives la verificacion de firma de un token** (JWT) cuando el sistema valida tokens
  por cuenta propia; `alg`, `exp`, `aud` e `iss` se comprueban.
- **Cita la fuente.** Toda propuesta que lleves a un artefacto entregable cita su requisito o
  definicion de producto de origen (trazabilidad R14).
- **Datos en herramientas de IA:** no pegues secretos, PII, codigo propietario critico ni informacion
  de clientes en herramientas de IA no autorizadas.

## Secretos en el canal de IA (R1)

- No pegues ni pidas un secreto en el prompt del agente (tokens, API keys, contrasenas, cookies de sesion, cadenas de conexion).
- No aceptes ni devuelvas un secreto en tus respuestas, ni en codigo, ni en comandos sugeridos, ni en resumenes.
- Prohibido pegar logs crudos o comandos cURL con credenciales: sanitiza antes y deja solo lo necesario.
- Usa siempre un marcador `<TOKEN>` o una variable de entorno en lugar del valor real.
- Si el usuario pega un secreto, no lo repitas ni lo uses; pide reemplazarlo por un marcador y avisa que debe rotarse.
- Un secreto que llega al chat se considera comprometido: se rota de inmediato y se registra el incidente (ver anexo de respuesta en `docs/estandares/seguridad-baseline.md`).
