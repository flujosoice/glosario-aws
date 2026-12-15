---
trigger: always_on
description: Reglas permanentes de gobierno AI-DLC y estandares Intelix para Antigravity.
---

# AI-DLC e Intelix en Antigravity

Antigravity lee las skills de Intelix desde `.agents/skills/` y esta regla desde
`.agents/rules/`. AI-DLC 2.8.2 no publica un harness estable para Antigravity: si el proyecto usa
AI-DLC, su runtime pertenece al agente registrado en `.intelix/config.json`.

- Leer `.intelix/project-profile.json` antes de elegir stack o infraestructura y preservar las
  decisiones declaradas para proyectos existentes.
- Leer `.intelix/applicability-policy.json` y respetar la aplicabilidad tecnica, las limitaciones
  de certificacion y la propiedad de actualizacion alli declaradas.
- Leer `Product-Definition/` y el estado AI-DLC activo antes de disenar o implementar.
- Al reanudar en otra estacion o sesion: correr `python .intelix/scripts/aidlc_paths.py --check-resume`, leer el `aidlc-state.md` del intent activo/canonico y `memory/project.md` (`## Decided`); continuar desde la etapa registrada sin reiniciar `intent-capture` ni repetir preguntas ya contestadas.
- Respetar Gate 0 antes de Inception cuando el modo de entrada lo exija.
- Aplicar `docs/estandares/estandares-desarrollo-intelix.md` y
  `docs/estandares/seguridad-baseline.md` segun el perfil tecnologico del proyecto.
- No hardcodear secretos (R1). Canal de IA (prompt, respuesta y adjuntos del agente):
  - No pegar secretos (tokens, claves, contrasenas, cadenas de conexion) en el prompt del agente.
  - No aceptar ni devolver secretos en la respuesta del agente.
  - Prohibido pegar logs crudos o comandos cURL con credenciales; sanitizar antes de compartir.
  - Usar el marcador `<TOKEN>` o una referencia a variable de entorno en lugar del valor real.
  - Si un secreto llega al chat se considera comprometido: rotarlo de inmediato y registrar el
    incidente segun el anexo de `docs/estandares/seguridad-baseline.md`.
- Usar IAM de minimo privilegio (R4).
- Antes de codificar un cambio Intermedio/Mayor, pasar el gate de diseno
  `intelix-arquitectura-gate` (ADR aprobado).
- Durante Construction, pasar el diff por `intelix-seguridad-linter` antes del
  commit/MR y cerrar la unidad con `intelix-qa-gate` (DoD R1–R8).
- Consultar `docs/guides/gobierno-iadlc-intelix.md` para el flujo completo.
- Consultar `docs/guides/prompting-por-fase-aidlc.md` para estructurar prompts por fase.
- Usar las skills `.agents/skills/intelix-*` cuando corresponda.
- `intelix-cli update` repone esta regla sin administrar reglas ajenas del proyecto.
