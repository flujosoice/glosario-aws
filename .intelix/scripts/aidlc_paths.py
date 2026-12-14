"""Contrato canonico de rutas AI-DLC v1/v2 para consumidores Python de INTELIX.

Resolucion v2 compatible con AI-DLC 2.8.2:
  space: argumento explicito > ``aidlc/active-space`` > ``aidlcCanonicalSpace`` (.intelix/config.json) > ``default``;
  intent: argumento explicito > cursor por space (``active-intent``) > intent canonico (``canonical-intent`` o ``aidlcCanonicalIntent``) > unico intent disponible.

Nunca se elige "el mas reciente" cuando hay varios intents sin cursor ni intent canonico: hacerlo
podria escribir tracking o leer estado de otra pieza de trabajo.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional


class AidlcLayoutAmbiguityError(RuntimeError):
    """Hay varios intents y falta una seleccion inequivoca."""


@dataclass(frozen=True)
class AidlcLayout:
    version: str
    project_root: Path
    docs_root: Path
    record_dir: Optional[Path]
    space: Optional[str]
    intent: Optional[str]
    selection_source: str
    state_file: Path
    audit_files: tuple[Path, ...]
    tracking_dir: Path
    plan_files: tuple[Path, ...] = field(default_factory=tuple)

    @property
    def progress_index(self) -> Path:
        return self.tracking_dir / "INDICE-PROGRESO.md"

    @property
    def adjustments_index(self) -> Path:
        return self.tracking_dir / "INDICE-AJUSTES.md"

    @property
    def progress_index_relative(self) -> str:
        return self.progress_index.relative_to(self.project_root).as_posix()


def find_project_root(start: Path) -> Path:
    current = Path(start).resolve()
    if current.is_file():
        current = current.parent
    original = current
    while True:
        if any((current / marker).exists() for marker in (".git", ".intelix", "aidlc", "aidlc-docs")):
            return current
        if current.parent == current:
            return original
        current = current.parent


def _read_cursor(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8").strip()
    except OSError:
        return ""


def _validate_selector(value: str, label: str) -> str:
    allowed = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-"
    if not value or any(char not in allowed for char in value):
        raise ValueError(f"Selector AI-DLC invalido para {label}: {value!r}")
    return value


def _read_config_canonical(root: Path) -> tuple[str, str]:
    cfg_path = root / ".intelix" / "config.json"
    if not cfg_path.is_file():
        return "", ""
    try:
        data = json.loads(cfg_path.read_text(encoding="utf-8"))
        space = str(data.get("aidlcCanonicalSpace") or "").strip()
        intent = str(data.get("aidlcCanonicalIntent") or "").strip()
        return space, intent
    except (OSError, ValueError):
        return "", ""


def _active_space(root: Path, explicit: Optional[str]) -> tuple[str, str]:
    if explicit:
        return _validate_selector(explicit, "space"), "explicit"
    cursor = _read_cursor(root / "aidlc" / "active-space")
    if cursor:
        return _validate_selector(cursor, "active-space"), "cursor"
    cfg_space, _ = _read_config_canonical(root)
    if cfg_space:
        return _validate_selector(cfg_space, "aidlcCanonicalSpace"), "canonical"
    return "default", "default"


def _intent_records(intents_dir: Path) -> list[Path]:
    if not intents_dir.is_dir():
        return []
    return sorted(
        (entry for entry in intents_dir.iterdir()
         if entry.is_dir() and (entry / "aidlc-state.md").is_file()),
        key=lambda entry: entry.name,
    )


def _active_v2_record(
    root: Path,
    *,
    space: Optional[str] = None,
    intent: Optional[str] = None,
) -> Optional[tuple[Path, str, str]]:
    space_name, _ = _active_space(root, space)
    intents_dir = root / "aidlc" / "spaces" / space_name / "intents"
    records = _intent_records(intents_dir)

    if intent:
        intent_name = _validate_selector(intent, "intent")
        record = intents_dir / intent_name
        if not (record / "aidlc-state.md").is_file():
            raise FileNotFoundError(f"El intent explicito {space_name}/{intent_name} no existe o no tiene estado.")
        return record, space_name, "explicit"

    cursor = _read_cursor(intents_dir / "active-intent")
    if cursor:
        cursor = _validate_selector(cursor, "active-intent")
        record = intents_dir / cursor
        if (record / "aidlc-state.md").is_file():
            return record, space_name, "cursor"

    canonical = _read_cursor(intents_dir / "canonical-intent")
    if canonical:
        canonical = _validate_selector(canonical, "canonical-intent")
        record = intents_dir / canonical
        if (record / "aidlc-state.md").is_file():
            return record, space_name, "canonical"

    cfg_space, cfg_intent = _read_config_canonical(root)
    if cfg_intent and (not cfg_space or _validate_selector(cfg_space, "aidlcCanonicalSpace") == space_name):
        cfg_intent = _validate_selector(cfg_intent, "aidlcCanonicalIntent")
        record = intents_dir / cfg_intent
        if (record / "aidlc-state.md").is_file():
            return record, space_name, "canonical"

    if len(records) == 1:
        return records[0], space_name, "lone-intent"
    if len(records) > 1:
        raise AidlcLayoutAmbiguityError(
            f"Hay {len(records)} intents en el space {space_name} y no existe active-intent ni canonical-intent valido."
        )
    return None


def _plan_files(record: Path, version: str) -> tuple[Path, ...]:
    if version == "v1":
        plans = record / "construction" / "plans"
        return tuple(sorted(plans.glob("*code-generation-plan.md"))) if plans.is_dir() else ()
    construction = record / "construction"
    return tuple(sorted(construction.glob("*/code-generation/code-generation-plan.md"))) if construction.is_dir() else ()


def resolve_layout(
    project_root: Path,
    *,
    allow_legacy_fallback: bool = True,
    space: Optional[str] = None,
    intent: Optional[str] = None,
) -> AidlcLayout:
    root = Path(project_root).resolve()
    active = _active_v2_record(root, space=space, intent=intent)
    if active is not None:
        record, space_name, source = active
        audit_dir = record / "audit"
        audit = tuple(sorted(audit_dir.glob("*.md"))) if audit_dir.is_dir() else ()
        return AidlcLayout(
            version="v2",
            project_root=root,
            docs_root=record,
            record_dir=record,
            space=space_name,
            intent=record.name,
            selection_source=source,
            state_file=record / "aidlc-state.md",
            audit_files=audit,
            tracking_dir=record / "tracking",
            plan_files=_plan_files(record, "v2"),
        )

    legacy = root / "aidlc-docs"
    if legacy.is_dir() or allow_legacy_fallback:
        return AidlcLayout(
            version="v1",
            project_root=root,
            docs_root=legacy,
            record_dir=None,
            space=None,
            intent=None,
            selection_source="legacy" if legacy.is_dir() else "legacy-fallback",
            state_file=legacy / "aidlc-state.md",
            audit_files=(legacy / "audit.md",),
            tracking_dir=legacy / "tracking",
            plan_files=_plan_files(legacy, "v1"),
        )

    raise FileNotFoundError(
        f"No se detecto AI-DLC en {root}: se esperaba aidlc-docs/ o un intent v2 activo."
    )


def detect_layout(project_root: Path) -> AidlcLayout:
    """Alias estricto conservado para intelix-task-tracker."""
    return resolve_layout(project_root, allow_legacy_fallback=False)


def unit_name_from_plan(plan_path: Path, version: str) -> str:
    if version == "v2":
        return Path(plan_path).parent.parent.name
    return Path(plan_path).stem.replace("-code-generation-plan", "")


def default_project_root_from_skill(skill_file: Path) -> Path:
    return find_project_root(Path(skill_file))


def _is_gitignored(root: Path, rel_path: str) -> Optional[bool]:
    try:
        chk = subprocess.run(
            ["git", "check-ignore", "-q", "--no-index", rel_path],
            cwd=str(root),
            capture_output=True,
            text=True,
            check=False,
        )
        if chk.returncode == 0:
            return True
        if chk.returncode == 1:
            return False
        return None
    except FileNotFoundError:
        return None


def check_resume(
    project_root: Path,
    *,
    space: Optional[str] = None,
    intent: Optional[str] = None,
) -> dict:
    """Diagnostica si el proyecto puede reanudarse en otra estacion sin perder estado."""
    root = Path(project_root).resolve()
    warnings: list[str] = []
    errors: list[str] = []

    overlay_state = root / ".aidlc" / "aidlc-state.md"
    gate_status = "missing"
    if overlay_state.is_file():
        m = re.search(r"\*\*gate_status\*\*\s*:\s*`?([a-zA-Z_-]+)`?", overlay_state.read_text(encoding="utf-8", errors="replace"))
        gate_status = m.group(1).lower() if m else "unknown"
    else:
        warnings.append("Falta .aidlc/aidlc-state.md.")

    try:
        layout = resolve_layout(root, allow_legacy_fallback=False, space=space, intent=intent)
    except (AidlcLayoutAmbiguityError, FileNotFoundError, ValueError) as exc:
        return {
            "ok": False,
            "version": None,
            "space": space,
            "intent": intent,
            "selection_source": None,
            "gate_status": gate_status,
            "progress_index": None,
            "warnings": warnings,
            "errors": [str(exc)],
        }

    if layout.version == "v2" and layout.record_dir is not None:
        intents_dir = layout.record_dir.parent
        records = _intent_records(intents_dir)
        has_canonical = (intents_dir / "canonical-intent").is_file() or bool(_read_config_canonical(root)[1])
        if len(records) > 1 and not has_canonical and layout.selection_source == "cursor":
            warnings.append(
                f"Hay {len(records)} intents en {layout.space} y active-intent esta ignorado por Git; "
                "fije canonical-intent o aidlcCanonicalIntent para clones nuevos."
            )
        if (root / "aidlc-docs" / "aidlc-state.md").is_file():
            warnings.append(
                "Coexisten aidlc-docs/aidlc-state.md (v1) y registro v2; revise con `intelix-cli migrate aidlc-state --from v1 --to v2 --dry-run`."
            )

    progress_rel = layout.progress_index_relative
    if _is_gitignored(root, progress_rel) is True:
        errors.append(f"El tracker '{progress_rel}' esta ignorado por .gitignore; no viajara entre estaciones.")

    return {
        "ok": len(errors) == 0,
        "version": layout.version,
        "space": layout.space,
        "intent": layout.intent,
        "selection_source": layout.selection_source,
        "gate_status": gate_status,
        "progress_index": progress_rel,
        "warnings": warnings,
        "errors": errors,
    }


def _cli(argv: list[str]) -> int:
    if "--check-resume" not in argv:
        print("Uso: python .intelix/scripts/aidlc_paths.py --check-resume [--json]", file=sys.stderr)
        return 2
    as_json = "--json" in argv
    res = check_resume(find_project_root(Path.cwd()))
    if as_json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
    else:
        print(
            f"Resume check: ok={res['ok']} version={res['version']} space={res['space']} "
            f"intent={res['intent']} source={res['selection_source']} gate_status={res['gate_status']}"
        )
        for w in res["warnings"]:
            print(f"WARN: {w}")
        for e in res["errors"]:
            print(f"ERROR: {e}")
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    sys.exit(_cli(sys.argv[1:]))
