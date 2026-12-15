#!/usr/bin/env python3
"""Quality Gate 0 — valida Product-Definition para AI-DLC V2."""

from __future__ import annotations

import argparse
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

# Script vive en .intelix/scripts/ → raiz del proyecto = parents[2]
ROOT = Path(__file__).resolve().parents[2]
PD = ROOT / "Product-Definition"
AUDIT = ROOT / ".aidlc" / "audit"
REPORT = AUDIT / "gate0-latest.md"

STATE_FILE = ROOT / ".aidlc" / "aidlc-state.md"

# Nombres canónicos + aliases del documento fuente
VISION_CANDIDATES = ("vision-document.md", "vision.md")
TECH_CANDIDATES = ("technical-environment.md", "tech-env.md")
OPEN_Q = "open-questions.md"
HANDOFF = "HANDOFF_PROMPT.md"

PLACEHOLDER_HINTS = (
    "<!--",
    "Completar con Discovery",
    "Modo plantilla",
    "{{AIDLC_",
)


def find_file(names: tuple[str, ...]) -> Path | None:
    for name in names:
        path = PD / name
        if path.is_file():
            return path
    return None


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


def _strip_comments(text: str) -> str:
    return re.sub(r"<!--.*?-->", "", text, flags=re.S)


def _is_empty_table_row(line: str) -> bool:
    s = line.strip()
    if not s.startswith("|"):
        return False
    if re.match(r"^\|[\s:|-]+\|?$", s):
        return True
    cells = [c.strip() for c in s.strip("|").split("|")]
    # Si todas las celdas están vacías, o solo la primera tiene etiqueta fija (p.ej. "| PII | | |")
    non_empty = [c for c in cells if c]
    if not non_empty:
        return True
    if len(cells) >= 2 and all(c == "" for c in cells[1:]):
        return True
    return False


def _is_boilerplate_line(line: str) -> bool:
    s = line.strip()
    if not s or s.startswith("#") or s.startswith(">") or s.startswith("<!--"):
        return True
    if re.match(r"^(?:[-*]|\d+\.)\s*$", s):
        return True
    if re.match(r"^[-*]\s+\*\*[^*]+:\*\*\s*$", s):
        return True
    if _is_empty_table_row(s):
        return True
    return False


def _useful_body(text: str) -> str:
    cleaned = _strip_comments(text)
    lines = []
    skip_table_header = False
    for line in cleaned.splitlines():
        s = line.strip()
        if s.startswith("|") and re.match(r"^\|[\s:|-]+\|?$", s):
            # La línea anterior era cabecera de tabla; no la contamos como contenido
            if lines and lines[-1].strip().startswith("|"):
                lines.pop()
            skip_table_header = True
            continue
        skip_table_header = False
        if _is_boilerplate_line(line):
            continue
        lines.append(line)
    return "\n".join(lines)


def looks_like_stub(text: str) -> bool:
    stripped = text.strip()
    if len(stripped) < 120:
        return True
    hits = sum(1 for h in PLACEHOLDER_HINTS if h in text)
    # stubs de plantilla suelen tener varios placeholders o viñetas vacías
    if hits >= 2 and len(re.findall(r"^\s*-\s*$", text, re.M)) >= 3:
        return True
    empty_items = len(re.findall(r"^\s*(?:[-*]|\d+\.)\s*$", text, re.M))
    if (hits >= 1 or "{{projectName}}" in text or "{{today}}" in text) and empty_items >= 2:
        core = ("Problema", "Objetivos", "Casos de uso", "Stack", "Integraciones")
        if not any(section_nonempty(text, c) for c in core):
            return True
    return False


# ---------------------------------------------------------------------------
# Secretos en el Canal_IA (R1). Replica en Python de la especificacion canonica del
# detector Node (templates/scripts/verificacion/lib/secretos-ia.js, seccion C4 del diseno).
# Todas las regex usan re.ASCII para que \w, \s y \b tengan la semantica ASCII de JS
# (paridad Node/Python). Nunca se reproduce el valor del secreto: solo <SECRETO:tipo>.
# ---------------------------------------------------------------------------

# Orden canonico de tipos (tambien orden de desempate al ordenar hallazgos de una linea).
SECRET_TIPOS = ("jwt", "connection-string", "curl-credenciales", "log-crudo")

_ESQUEMAS_URI = r"(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqps?|mssql|sqlserver|oracle)"

SECRET_PATTERNS: dict[str, tuple[re.Pattern[str], ...]] = {
    # JWT: case-sensitive; el valor capturado es el token completo.
    "jwt": (
        re.compile(r"(eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})", re.ASCII),
    ),
    # URI con credenciales (valor = contrasena) y URI usuario@host (valor = usuario).
    # La variante clave-valor ADO/libpq se evalua aparte (_RE_KV_HOST_USER + _RE_KV_PASSWORD).
    "connection-string": (
        re.compile(r"\b" + _ESQUEMAS_URI + r"://[^\s:@/]+:([^\s@/]+)@[^\s/\"'<>]+", re.I | re.ASCII),
        re.compile(r"\b" + _ESQUEMAS_URI + r"://([^\s:@/]+)@[^\s/\"'<>]+", re.I | re.ASCII),
    ),
    # cURL: se evalua sobre el comando logico (lineas unidas por continuacion `\`).
    "curl-credenciales": (
        re.compile(r"-H\s*[\"']?Authorization:\s*(?:Bearer|Basic)\s+(\S+)", re.I | re.ASCII),
        re.compile(r"(?:-u|--user)\s+(\S+:\S+)", re.I | re.ASCII),
        re.compile(r"x-api-key:\s*(\S+)", re.I | re.ASCII),
        re.compile(r"[?&](?:token|access_token|api_key|apikey)=([^&\s]+)", re.I | re.ASCII),
    ),
    # Asignacion sin comillas; cubre claves camelCase terminadas en Password/Token/Secret.
    "log-crudo": (
        re.compile(
            r"\b(?:[A-Za-z0-9_]*(?:password|passwd|token|secret)|api[_-]?key)\s*[:=]\s*([^\s\"',;]+)",
            re.I | re.ASCII,
        ),
    ),
}

_RE_CURL = re.compile(r"\bcurl\b", re.I | re.ASCII)
_RE_KV_HOST_USER = re.compile(r"(?:Host|Server)\s*=|(?:User Id|Username|user)\s*=", re.I | re.ASCII)
_RE_KV_PASSWORD = re.compile(r"Password\s*=\s*([^;\s]+)", re.I | re.ASCII)

# Base: PAT_PLACEHOLDER de verificadores/seguridad.js (marcadores, placeholders y env).
_RE_PLACEHOLDER = re.compile(
    r"(<[^>]+>|example|placeholder|cambiar|changeme|xxx+|\*\*\*|process\.env|os\.environ|\$\{)",
    re.I | re.ASCII,
)

# Ampliaciones de exclusion propias del detector. Separada de PLACEHOLDER_HINTS a proposito:
# PLACEHOLDER_HINTS alimenta looks_like_stub y no debe cambiar.
SECRET_EXCLUSION_HINTS: dict[str, tuple[str, ...]] = {
    # marcadores de plantilla: subcadenas
    "marcadores": ("{{AIDLC_", "{{"),
    # variables de entorno: prefijo `$VAR` / `${VAR}`; `%VAR%` se valida con _RE_ENV_WINDOWS
    "env": ("$",),
    # anotaciones de tipo y literales no secretos (exactos, case-insensitive, con o sin ?/|)
    "literales": ("string", "number", "boolean", "null", "undefined", "true", "false"),
    # referencias a almacenes de secretos o parametros: prefijos
    "almacenes": ("arn:", "{{resolve:", "!Ref", "!Sub", "!GetAtt", "ssm:", "secretsmanager:"),
}

_RE_ENV_WINDOWS = re.compile(r"^%[A-Za-z_][A-Za-z0-9_]*%$", re.ASCII)
_RE_MASCARA = re.compile(r"^<SECRETO:[a-z-]+>$", re.ASCII)

# Referencias de codigo (a)-(e), solo para log-crudo.
_RE_REF_A_RUTA = re.compile(r"^[A-Za-z_$][\w$]*(?:\.[\w$]+)+$", re.ASCII)
_RE_REF_E_IDENT = re.compile(r"^[A-Za-z_][A-Za-z_]*$", re.ASCII)
_RE_REF_C_PREFIJO = re.compile(r"^(?:await|new) ", re.ASCII)
_REF_D_OPERADORES = (" + ", " ? ", " && ", " || ")

_MIN_LONGITUD_SECRETO = 8


def enmascarar_secreto(valor: str, tipo: str) -> str:
    """Devuelve siempre `<SECRETO:tipo>` sin fragmento del valor; idempotente."""
    if _RE_MASCARA.match(valor or ""):
        return valor
    return f"<SECRETO:{tipo}>"


def _limpiar_valor(valor: str) -> str:
    return valor.strip().strip("\"'")


def _es_literal(valor: str) -> bool:
    partes = [p.strip().rstrip("?").strip() for p in valor.lower().split("|")]
    return all(p in SECRET_EXCLUSION_HINTS["literales"] for p in partes) and any(partes)


def _es_marcador_o_env(valor: str) -> bool:
    if _RE_PLACEHOLDER.search(valor):
        return True
    if any(h in valor for h in SECRET_EXCLUSION_HINTS["marcadores"]):
        return True
    if valor.startswith(SECRET_EXCLUSION_HINTS["env"]):
        return True
    return bool(_RE_ENV_WINDOWS.match(valor))


def _es_almacen(valor: str) -> bool:
    return valor.startswith(SECRET_EXCLUSION_HINTS["almacenes"])


def _es_referencia_codigo(valor: str, expresion: str | None = None) -> bool:
    """Reglas (a)-(e) de C4 para log-crudo.

    `valor` es el token capturado por el patron (sin espacios); `expresion` es el resto de la
    linea desde el inicio del valor, necesario para (c) y (d), que involucran espacios.
    """
    expr = (expresion if expresion is not None else valor).strip()
    if _RE_REF_A_RUTA.match(valor):  # (a) ruta con al menos un punto
        return True
    if "(" in valor or "[" in valor:  # (b) llamada o acceso con corchetes
        return True
    if _RE_REF_C_PREFIJO.match(expr):  # (c) await / new
        return True
    if any(op in expr for op in _REF_D_OPERADORES):  # (d) operador separado por espacios
        return True
    return bool(_RE_REF_E_IDENT.match(valor))  # (e) identificador sin digitos


def _es_excluido(valor: str, tipo: str, expresion: str | None = None) -> bool:
    """Orden: literales, marcadores/env, almacenes, longitud (log-crudo), referencias (log-crudo).

    La longitud minima aplica solo al valor de una asignacion (log-crudo, Req 7.14).

    Un log-crudo de 8+ caracteres con digito o simbolo que no cae en ninguna exclusion devuelve
    False (regla positiva): solo un valor sin digitos ni simbolos cae en (e).
    """
    v = _limpiar_valor(valor)
    if not v:
        return True
    if _es_literal(v):
        return True
    if _es_marcador_o_env(v):
        return True
    if _es_almacen(v):
        return True
    if tipo == "log-crudo" and len(v) < _MIN_LONGITUD_SECRETO:
        return True
    if tipo == "log-crudo" and _es_referencia_codigo(v, expresion):
        return True
    return False


def _es_ruta_example(archivo: str) -> bool:
    return archivo.lower().endswith(".example")


def _primer_valor_no_excluido(patrones: tuple[re.Pattern[str], ...], linea: str, tipo: str) -> bool:
    for pat in patrones:
        for m in pat.finditer(linea):
            expresion = linea[m.start(1):] if tipo == "log-crudo" else None
            if not _es_excluido(m.group(1), tipo, expresion):
                return True
    return False


def _comandos_logicos(lineas: list[str]) -> list[tuple[int, str]]:
    """Une lineas terminadas en `\\` en un comando logico; devuelve (linea_inicio, texto)."""
    comandos: list[tuple[int, str]] = []
    i = 0
    while i < len(lineas):
        inicio = i
        partes = [lineas[i]]
        while partes[-1].rstrip().endswith("\\") and i + 1 < len(lineas):
            partes[-1] = partes[-1].rstrip()[:-1]
            i += 1
            partes.append(lineas[i])
        comandos.append((inicio + 1, " ".join(partes)))
        i += 1
    return comandos


def escanear_secretos_ia(text: str, archivo: str) -> list[dict]:
    """Detecta secretos del Canal_IA en `text`. Pura, determinista y sin efectos laterales.

    Devuelve dicts {archivo, linea, tipo, evidencia} ordenados por linea; a lo sumo un hallazgo
    por (linea, tipo). La evidencia nunca contiene el valor: `archivo:linea (tipo) <SECRETO:tipo>`.
    """
    archivo = archivo.replace("\\", "/")
    if _es_ruta_example(archivo):
        return []

    lineas = re.split(r"\r?\n", text)
    encontrados: set[tuple[int, str]] = set()

    for idx, linea in enumerate(lineas, start=1):
        if _primer_valor_no_excluido(SECRET_PATTERNS["jwt"], linea, "jwt"):
            encontrados.add((idx, "jwt"))
        if _primer_valor_no_excluido(SECRET_PATTERNS["connection-string"], linea, "connection-string"):
            encontrados.add((idx, "connection-string"))
        elif _RE_KV_HOST_USER.search(linea) and _primer_valor_no_excluido(
            (_RE_KV_PASSWORD,), linea, "connection-string"
        ):
            encontrados.add((idx, "connection-string"))
        if _primer_valor_no_excluido(SECRET_PATTERNS["log-crudo"], linea, "log-crudo"):
            encontrados.add((idx, "log-crudo"))

    for inicio, comando in _comandos_logicos(lineas):
        if _RE_CURL.search(comando) and _primer_valor_no_excluido(
            SECRET_PATTERNS["curl-credenciales"], comando, "curl-credenciales"
        ):
            encontrados.add((inicio, "curl-credenciales"))

    orden = {t: n for n, t in enumerate(SECRET_TIPOS)}
    return [
        {
            "archivo": archivo,
            "linea": linea,
            "tipo": tipo,
            "evidencia": f"{archivo}:{linea} ({tipo}) {enmascarar_secreto('', tipo)}",
        }
        for linea, tipo in sorted(encontrados, key=lambda e: (e[0], orden[e[1]]))
    ]


def has_kpi_signal(text: str) -> bool:
    body = _useful_body(text)
    patterns = (
        r"\bKPI",
        r"métrica",
        r"metric",
        r"<\s*\d",
        r"\d+\s*(ms|s|%|usuarios|tx|/min)",
    )
    return any(re.search(p, body, re.I) for p in patterns)


def has_integration_signal(text: str) -> bool:
    body = _useful_body(text)
    # Excluir la sección estática de "Restricciones tecnicas (no negociables Intelix)"
    body = re.sub(r"IaC en SAM/CloudFormation.*|Backend: hexagonal.*", "", body)
    patterns = (r"API", r"integraci", r"base de datos", r"database", r"SaaS", r"servicio")
    return any(re.search(p, body, re.I) for p in patterns)


def has_compliance_signal(text: str) -> bool:
    body = _useful_body(text)
    body = re.sub(r"IaC en SAM/CloudFormation.*|Backend: hexagonal.*", "", body)
    patterns = (r"PII", r"GDPR", r"PCI", r"cumplimiento", r"sensibl", r"auth", r"seguridad")
    return any(re.search(p, body, re.I) for p in patterns)


def section_nonempty(text: str, heading_substr: str) -> bool:
    # Heurística: tras un heading que contenga el texto y hasta el siguiente heading, hay contenido útil
    lines = _strip_comments(text).splitlines()
    for i, line in enumerate(lines):
        if line.startswith("#") and heading_substr.lower() in line.lower():
            chunk_lines: list[str] = []
            for nxt in lines[i + 1 :]:
                if nxt.startswith("#"):
                    break
                chunk_lines.append(nxt)
            useful = _useful_body("\n".join(chunk_lines)).splitlines()
            return len(useful) >= 1
    return False


def read_gate_status() -> str:
    if not STATE_FILE.is_file():
        return "pending"
    text = read_text(STATE_FILE)
    m = re.search(r"\*\*gate_status\*\*\s*:\s*`?([a-zA-Z_-]+)`?", text)
    return m.group(1).lower() if m else "pending"


def secret_error(hallazgo: dict) -> str:
    """Mensaje R1 del Gate 0; solo usa la evidencia enmascarada (nunca el valor)."""
    return f"R1: {hallazgo['evidencia']} - secreto del Canal_IA; rotar y retirar del artefacto"


def validate(mode: str) -> tuple[list[str], list[str], dict]:
    # La firma se mantiene en 3 valores: los hallazgos de secretos (R1) viajan en
    # meta["secret_errors"] (lista de mensajes enmascarados, sin el valor del secreto) para que
    # main() los agregue a `errors` DESPUES de la degradacion de no-discovery (no se degradan).
    errors: list[str] = []
    warnings: list[str] = []
    secret_errors: list[str] = []
    meta: dict = {"mode": mode, "files": {}, "secret_errors": secret_errors}

    if not PD.is_dir():
        errors.append("Falta directorio Product-Definition/")
        return errors, warnings, meta

    vision = find_file(VISION_CANDIDATES)
    tech = find_file(TECH_CANDIDATES)
    open_q = PD / OPEN_Q
    handoff = PD / HANDOFF

    # Lectura unica por archivo: se reutiliza en las validaciones de contenido y en el escaneo R1.
    textos: dict[Path, str] = {}

    def leer(path: Path) -> str:
        if path not in textos:
            textos[path] = read_text(path)
        return textos[path]

    for path in (vision, tech, open_q, handoff):
        if path is not None and path.is_file():
            archivo = f"{PD.name}/{path.name}"
            secret_errors.extend(secret_error(h) for h in escanear_secretos_ia(leer(path), archivo))

    meta["files"]["vision"] = f"{PD.name}/{vision.name}" if vision else None
    meta["files"]["tech"] = f"{PD.name}/{tech.name}" if tech else None
    meta["files"]["open_questions"] = open_q.is_file()
    meta["files"]["handoff"] = handoff.is_file()

    if vision is None:
        errors.append(f"Falta visión ({' | '.join(VISION_CANDIDATES)})")
    else:
        v = leer(vision)
        if looks_like_stub(v) and mode == "with-discovery":
            errors.append(f"{vision.name}: parece stub de plantilla (with-discovery exige contenido real)")
        if not (section_nonempty(v, "Problema") or section_nonempty(v, "casos de uso") or section_nonempty(v, "Objetivos")):
            (errors if mode == "with-discovery" else warnings).append(
                f"{vision.name}: problema/objetivos/casos de uso insuficientes"
            )
        if not has_kpi_signal(v):
            (errors if mode == "with-discovery" else warnings).append(
                f"{vision.name}: no se detectan KPIs / métricas cuantificables"
            )
        if not section_nonempty(v, "Out of Scope") and not section_nonempty(v, "Fuera de alcance"):
            warnings.append(f"{vision.name}: Out of Scope recomendado ausente o vacío")

    if tech is None:
        errors.append(f"Falta entorno técnico ({' | '.join(TECH_CANDIDATES)})")
    else:
        t = leer(tech)
        if looks_like_stub(t) and mode == "with-discovery":
            errors.append(f"{tech.name}: parece stub de plantilla")
        if not has_integration_signal(t):
            (errors if mode == "with-discovery" else warnings).append(
                f"{tech.name}: no se detectan integraciones/sistemas"
            )
        if not has_compliance_signal(t):
            (errors if mode == "with-discovery" else warnings).append(
                f"{tech.name}: no se detecta cumplimiento/seguridad/datos sensibles"
            )

    if not open_q.is_file():
        errors.append(f"Falta {OPEN_Q}")
    else:
        # archivo presente basta; contenido vacío es warning
        if len(leer(open_q).strip()) < 40:
            warnings.append(f"{OPEN_Q}: muy corto; confirme si no hay preguntas abiertas")

    if mode == "with-discovery":
        if not handoff.is_file():
            errors.append(f"Falta {HANDOFF} (obligatorio en with-discovery)")
        else:
            h = leer(handoff)
            if "init-inception" not in h and "/aidlc" not in h:
                warnings.append(f"{HANDOFF}: no parece contener un prompt de orquestador")
            if "{{AIDLC_" in h:
                warnings.append(f"{HANDOFF}: aún contiene placeholders de plantilla")
    else:
        if not handoff.is_file():
            warnings.append(f"{HANDOFF} ausente (opcional en no-discovery)")

    entry = PD / "ENTRY_MODE.md"
    if entry.is_file():
        em = read_text(entry)
        if mode == "with-discovery" and "no-discovery" in em and "with-discovery" not in em.split("```")[-1]:
            # heurística suave
            if re.search(r"^no-discovery\s*$", em, re.M) and not re.search(
                r"^with-discovery\s*$", em, re.M
            ):
                warnings.append("ENTRY_MODE.md declara no-discovery pero CI/mode es with-discovery")

    return errors, warnings, meta


def write_report(mode: str, errors: list[str], warnings: list[str], meta: dict) -> None:
    AUDIT.mkdir(parents=True, exist_ok=True)
    status = "APROBADO" if not errors else "REQUIERE_AJUSTES"
    if mode == "no-discovery" and errors:
        # en soft mode los "errors" de contenido se reportan pero el caller decide exit
        pass
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    lines = [
        f"# Gate 0 Report — {status}",
        "",
        f"- timestamp: {now}",
        f"- mode: {mode}",
        f"- files: {meta.get('files')}",
        "",
        "## Errores (bloqueantes)",
    ]
    lines += [f"- {e}" for e in errors] or ["- (ninguno)"]
    lines += ["", "## Warnings"]
    lines += [f"- {w}" for w in warnings] or ["- (ninguno)"]
    lines += [
        "",
        "## Siguiente paso",
        "- Si APROBADO: actualizar `.aidlc/aidlc-state.md` (gate_status=approved, phase=Inception).",
        "- Si REQUIERE_AJUSTES: Review Sync 30 min con PO y re-ejecutar este script.",
        "",
    ]
    content = "\n".join(lines)
    if REPORT.is_file():
        existing = REPORT.read_text(encoding="utf-8", errors="replace")
        norm_new = re.sub(r"^- timestamp: .*$", "- timestamp: <TS>", content, flags=re.M)
        norm_old = re.sub(r"^- timestamp: .*$", "- timestamp: <TS>", existing, flags=re.M)
        if norm_new == norm_old:
            return
    REPORT.write_text(content, encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="AI-DLC Quality Gate 0 validator")
    parser.add_argument(
        "--mode",
        choices=("with-discovery", "no-discovery"),
        default="with-discovery",
        help="Entry mode (default: with-discovery)",
    )
    parser.add_argument(
        "--ci",
        action="store_true",
        help="Exit non-zero on failures (CI)",
    )
    parser.add_argument(
        "--strict-no-discovery",
        action="store_true",
        help="En no-discovery, tratar faltantes de contenido como error (pre-Inception)",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Forzar bloqueo por contenido incompleto incluso si gate_status es approved",
    )
    args = parser.parse_args()

    mode = args.mode
    effective = mode
    if mode == "no-discovery" and args.strict_no_discovery:
        effective = "with-discovery"  # mismos criterios de contenido

    errors, warnings, meta = validate(effective if args.strict_no_discovery else mode)
    gate_status = read_gate_status()
    meta["gate_status"] = gate_status

    # En no-discovery sin --strict: degradar errores de contenido a warnings excepto archivos faltantes
    if mode == "no-discovery" and not args.strict_no_discovery:
        soft_errors = []
        for e in errors:
            if e.startswith("Falta"):
                soft_errors.append(e)
            else:
                warnings.append(f"[soft] {e}")
        errors = soft_errors

    # Decision 6: si gate_status ya es approved (y no se pidio --strict), degradar errores de contenido a warning
    if gate_status == "approved" and not args.strict and errors:
        kept_errors = []
        for e in errors:
            if e.startswith("Falta"):
                kept_errors.append(e)
            else:
                warnings.append(f"[approved] {e}")
        errors = kept_errors

    # R1: secretos del Canal_IA se agregan DESPUES de la degradacion (nunca pasan a warning)
    # y fuerzan exit 1 en todos los modos. Se retiran de meta para no duplicarlos en el reporte.
    secret_errors: list[str] = meta.pop("secret_errors", [])
    errors.extend(secret_errors)

    write_report(mode, errors, warnings, meta)

    print(f"Gate 0 mode={mode}")
    for e in errors:
        print(f"ERROR: {e}")
    for w in warnings:
        print(f"WARN: {w}")
    print(f"Report: {REPORT.relative_to(ROOT)}")

    if secret_errors:
        return 1
    if errors and (args.ci or mode == "with-discovery"):
        return 1
    if errors and args.strict_no_discovery:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
