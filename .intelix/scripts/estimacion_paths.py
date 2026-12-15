"""Resolucion y publicacion del baseline FINAL de estimacion INTELIX."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
import shutil
from typing import Any

SCHEMA_VERSION = 1
MANIFEST_REL = Path("docs/estimacion/baselines/baseline.json")
BASELINES_REL = MANIFEST_REL.parent
_FINAL_RE = re.compile(r"^PLAN-ESTIMACION-(?P<code>.+)-v(?P<version>[0-9]+)-FINAL[.]xlsx$", re.IGNORECASE)


class BaselineError(RuntimeError):
    """El baseline no existe, es ambiguo o no supera las verificaciones."""


@dataclass(frozen=True)
class Baseline:
    path: Path
    project_code: str
    plan_version: int
    plan_sha256: str
    input_sha256: str | None = None
    source_commit: str | None = None
    approved_at: str | None = None
    manifest_path: Path | None = None
    legacy: bool = False


def file_sha256(path: Path) -> str:
    digest = sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _read_manifest(path: Path) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise BaselineError(f"No se pudo leer {path}: {exc}") from exc
    if not isinstance(data, dict):
        raise BaselineError(f"{path} debe contener un objeto JSON.")
    return data


def read_baseline_manifest(root: Path) -> dict[str, Any] | None:
    path = root.resolve() / MANIFEST_REL
    return _read_manifest(path) if path.is_file() else None


def _validate_manifest(root: Path, data: dict[str, Any], manifest_path: Path, code: str | None) -> Baseline:
    required = ("schemaVersion", "projectCode", "planVersion", "file", "planSha256", "approvedAt")
    missing = [field for field in required if field not in data]
    if missing:
        raise BaselineError(f"{manifest_path} no contiene: {', '.join(missing)}.")
    if data["schemaVersion"] != SCHEMA_VERSION:
        raise BaselineError(f"schemaVersion no soportado en {manifest_path}: {data['schemaVersion']}.")
    project_code = data["projectCode"]
    if not isinstance(project_code, str) or not project_code.strip():
        raise BaselineError("projectCode del baseline es invalido.")
    if code and project_code.casefold() != code.casefold():
        raise BaselineError(f"El baseline pertenece a {project_code}, no a {code}.")
    version = data["planVersion"]
    if not isinstance(version, int) or version < 1:
        raise BaselineError("planVersion del baseline debe ser un entero positivo.")
    filename = data["file"]
    if not isinstance(filename, str) or not filename or Path(filename).name != filename:
        raise BaselineError("file debe ser un nombre relativo sin directorios.")
    match = _FINAL_RE.match(filename)
    if not match:
        raise BaselineError("file no cumple PLAN-ESTIMACION-<CODIGO>-v<N>-FINAL.xlsx.")
    if match.group("code").casefold() != project_code.casefold() or int(match.group("version")) != version:
        raise BaselineError("file, projectCode y planVersion no coinciden.")
    plan_path = manifest_path.parent / filename
    if not plan_path.is_file():
        raise BaselineError(f"No existe el plan aprobado: {plan_path}.")
    expected_hash = data["planSha256"]
    actual_hash = file_sha256(plan_path)
    if not isinstance(expected_hash, str) or expected_hash.casefold() != actual_hash:
        raise BaselineError(f"El hash del plan no coincide con {manifest_path}.")
    return Baseline(
        path=plan_path,
        project_code=project_code,
        plan_version=version,
        plan_sha256=actual_hash,
        input_sha256=data.get("inputSha256"),
        source_commit=data.get("sourceCommit"),
        approved_at=data.get("approvedAt"),
        manifest_path=manifest_path,
        legacy=False,
    )


def _legacy_candidates(root: Path, code: str | None) -> list[Baseline]:
    roots = [root / ".intelix/outputs/estimacion", root / "docs", root / BASELINES_REL]
    candidates: list[Baseline] = []
    seen: set[Path] = set()
    for directory in roots:
        if not directory.is_dir():
            continue
        for path in sorted(directory.glob("PLAN-ESTIMACION-*-v*-FINAL.xlsx")):
            resolved = path.resolve()
            if resolved in seen or path.name.startswith("~$"):
                continue
            seen.add(resolved)
            match = _FINAL_RE.match(path.name)
            if not match:
                continue
            project_code = match.group("code")
            if code and project_code.casefold() != code.casefold():
                continue
            candidates.append(
                Baseline(
                    path=path,
                    project_code=project_code,
                    plan_version=int(match.group("version")),
                    plan_sha256=file_sha256(path),
                    legacy=True,
                )
            )
    return candidates


def resolve_final_baseline(root: Path, code: str | None = None, allow_legacy: bool = True) -> Baseline:
    root = root.resolve()
    manifest_path = root / MANIFEST_REL
    if manifest_path.is_file():
        return _validate_manifest(root, _read_manifest(manifest_path), manifest_path, code)
    if not allow_legacy:
        raise BaselineError(f"No existe {manifest_path}.")
    candidates = _legacy_candidates(root, code)
    if not candidates:
        suffix = f" para {code}" if code else ""
        raise BaselineError(f"No se encontro un plan FINAL{suffix}.")
    max_version = max(item.plan_version for item in candidates)
    latest = [item for item in candidates if item.plan_version == max_version]
    hashes = {item.plan_sha256 for item in latest}
    codes = {item.project_code.casefold() for item in latest}
    if len(hashes) > 1 or len(codes) > 1:
        paths = ", ".join(str(item.path) for item in latest)
        raise BaselineError(f"Baseline legacy ambiguo para v{max_version}: {paths}.")
    return sorted(latest, key=lambda item: str(item.path))[0]


def _atomic_write_json(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    temporary.replace(path)


def publish_final_baseline(
    source_xlsx: Path,
    root: Path,
    *,
    project_code: str,
    plan_version: int,
    source_commit: str,
    input_sha256: str | None = None,
    approved_at: str | None = None,
) -> Baseline:
    root = root.resolve()
    source_xlsx = source_xlsx.resolve()
    expected_name = f"PLAN-ESTIMACION-{project_code}-v{plan_version}-FINAL.xlsx"
    if source_xlsx.name.casefold() != expected_name.casefold():
        raise BaselineError(f"El archivo FINAL debe llamarse {expected_name}.")
    if not source_xlsx.is_file():
        raise BaselineError(f"No existe el archivo FINAL: {source_xlsx}.")
    if not isinstance(source_commit, str) or not source_commit.strip():
        raise BaselineError("source_commit es obligatorio para publicar el baseline.")
    approved = approved_at or datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    destination_dir = root / BASELINES_REL
    destination_dir.mkdir(parents=True, exist_ok=True)
    destination = destination_dir / expected_name
    source_hash = file_sha256(source_xlsx)
    if destination.exists() and file_sha256(destination) != source_hash:
        raise BaselineError(f"Ya existe un baseline distinto con el mismo nombre: {destination}.")
    if source_xlsx != destination:
        temporary = destination.with_name(f".{destination.name}.tmp")
        shutil.copy2(source_xlsx, temporary)
        temporary.replace(destination)
    manifest = {
        "schemaVersion": SCHEMA_VERSION,
        "projectCode": project_code,
        "planVersion": plan_version,
        "file": destination.name,
        "sourceCommit": source_commit,
        "inputSha256": input_sha256,
        "planSha256": source_hash,
        "approvedAt": approved,
    }
    manifest_path = root / MANIFEST_REL
    existing = read_baseline_manifest(root)
    if existing:
        current_version = existing.get("planVersion")
        if isinstance(current_version, int) and current_version > plan_version:
            raise BaselineError(f"No se puede reemplazar el baseline v{current_version} por v{plan_version}.")
    _atomic_write_json(manifest_path, manifest)
    return _validate_manifest(root, manifest, manifest_path, project_code)
