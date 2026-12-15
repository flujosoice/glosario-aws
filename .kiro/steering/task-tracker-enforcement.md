---
inclusion: always
---

# Regla obligatoria de Task Tracker (AI-DLC)

1. Al iniciar cualquier tarea del plan de implementación, actualizar `INDICE-PROGRESO.md` a `🔄` con fecha/hora real de inicio.
2. Al finalizar la implementación, actualizar `INDICE-PROGRESO.md` a `🟡` con fecha/hora real de fin. Reservar `✅` exclusivamente para verificación humana explícita.
3. Resolver la carpeta `tracking/` mediante `.intelix/scripts/aidlc_paths.py`: `<record>/tracking/` en AI-DLC v2 o `aidlc-docs/tracking/` en v1. Si coexisten, v2 tiene prioridad.
4. Nunca escribir el tracker en una ruta ignorada por `.gitignore`; el avance debe viajar versionado en Git.
