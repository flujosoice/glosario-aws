#!/bin/sh
# commit-msg — declaracion obligatoria de Seguridad de Intelix.
# Norma del equipo de Seguridad: SEGURIDAD.md, anexo A.
msg_file="$1"
if ! grep -qE '^Seguridad: S1-S8( \([^)]*\))?$' "$msg_file"; then
  echo "COMMIT RECHAZADO: falta la declaracion de seguridad." >&2
  echo "Agrega como ultima linea del mensaje:" >&2
  echo "  Seguridad: S1-S8" >&2
  echo "Y si algo no aplica:" >&2
  echo "  Seguridad: S1-S8 (S7 N/A: sin dependencias nuevas)" >&2
  echo "Ver SEGURIDAD.md, bloque S." >&2
  exit 1
fi
exit 0
