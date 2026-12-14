#!/usr/bin/env python3
"""Convierte la plantilla de actividades de equipos en un aporte JSON validado."""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

try:
    import openpyxl
except ImportError as error:  # pragma: no cover - depende del entorno del proyecto
    raise SystemExit("ERROR: instala templates/skills/intelix-estimacion/requirements.txt para usar el importador Excel.") from error

ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{1,79}$")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
TEAMS = {"Aplicaciones", "Base de datos", "Infraestructura", "Seguridad", "Comunicaciones", "Proveedores"}
CONFIDENCES = {"baja", "media", "alta"}


def error(message: str) -> None:
    raise ValueError(message)


def clean(value) -> str:
    return str(value or "").strip()


def split_values(value) -> list[str]:
    return sorted({item.strip() for item in re.split(r"[,;\n]+", clean(value)) if item.strip()})


def require(value, label: str) -> str:
    result = clean(value)
    if not result:
        error(f"falta {label}")
    return result


def read_key_values(sheet) -> dict[str, str]:
    values: dict[str, str] = {}
    for row in sheet.iter_rows(min_row=1, max_col=2, values_only=True):
        label = clean(row[0])
        if label:
            values[label] = clean(row[1])
            values[label.lower()] = values[label]
    return values


def load_roster(estimation_dir: Path) -> dict[str, str]:
    path = estimation_dir / "roster.json"
    if not path.is_file():
        error(f"no existe el roster: {path}")
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, json.JSONDecodeError) as exc:
        error(f"roster invalido: {exc}")
    people = data.get("people") if isinstance(data, dict) else None
    if not isinstance(people, list):
        error("roster.json requiere people[]")
    by_email: dict[str, str] = {}
    for index, person in enumerate(people, 1):
        if not isinstance(person, dict):
            error(f"persona invalida en roster, indice {index}")
        person_id = require(person.get("id"), f"roster.people[{index}].id")
        email = clean(person.get("email")).lower()
        if not EMAIL_RE.fullmatch(email):
            error(f"el correo de {person_id} es invalido o falta en el roster")
        if email in by_email:
            error("el roster contiene correos duplicados")
        by_email[email] = person_id
    return by_email


def next_task_id(deliverable_id: str, used: set[str]) -> str:
    prefix = f"{deliverable_id}-T"
    number = 1
    while f"{prefix}{number:02d}" in used:
        number += 1
    return f"{prefix}{number:02d}"


def read_activities(sheet, deliverable_id: str, revision: int, roster: dict[str, str]) -> list[dict]:
    headers = [clean(cell.value).lower() for cell in sheet[1]]
    required = {
        "id de tarea", "título de tarea", "hh", "fase",
        "responsable (correo)", "roles", "depende de",
    }
    missing = required - set(headers)
    if missing:
        error("faltan columnas en Actividades: " + ", ".join(sorted(missing)))
    indexes = {header: index for index, header in enumerate(headers)}
    tasks: list[dict] = []
    used: set[str] = set()
    for row_number, row in enumerate(sheet.iter_rows(min_row=2, values_only=True), 2):
        values = {header: row[index] if index < len(row) else None for header, index in indexes.items()}
        if not any(clean(value) for value in values.values()):
            continue
        task_id = clean(values["id de tarea"])
        if not task_id:
            if revision > 1:
                error(f"fila {row_number}: una revision debe conservar el ID de cada tarea")
            task_id = next_task_id(deliverable_id, used)
        if not ID_RE.fullmatch(task_id):
            error(f"fila {row_number}: ID de tarea invalido: {task_id}")
        if task_id in used:
            error(f"fila {row_number}: ID de tarea repetido: {task_id}")
        used.add(task_id)
        title = require(values["título de tarea"], f"fila {row_number}, Título de tarea")
        try:
            hours = float(values["hh"])
        except (TypeError, ValueError):
            error(f"fila {row_number}: HH debe ser numerica")
        if hours < 0:
            error(f"fila {row_number}: HH no puede ser negativa")
        phase = require(values["fase"], f"fila {row_number}, Fase")
        email = require(values["responsable (correo)"], f"fila {row_number}, Responsable (correo)").lower()
        if not EMAIL_RE.fullmatch(email):
            error(f"fila {row_number}: correo de responsable invalido")
        if email not in roster:
            error(f"fila {row_number}: el correo del responsable no existe en el roster: {title}")
        roles = split_values(values["roles"])
        if not roles:
            error(f"fila {row_number}: Roles no puede quedar vacio")
        tasks.append({
            "id": task_id,
            "title": title,
            "hours": hours,
            "phase": phase,
            "responsible": roster[email],
            "roles": roles,
            "dependsOn": split_values(values["depende de"]),
        })
    if not tasks:
        error("Actividades no contiene tareas")
    return tasks


def build_contribution(workbook, estimation_dir: Path, args) -> dict:
    if "Aporte" not in workbook.sheetnames or "Actividades" not in workbook.sheetnames:
        error("la plantilla requiere las hojas Aporte y Actividades")
    metadata = read_key_values(workbook["Aporte"])
    contribution_id = args.contribution_id or require(metadata.get("contributionId"), "contributionId")
    revision = args.revision if args.revision is not None else int(require(metadata.get("revision") or "1", "revision"))
    if not ID_RE.fullmatch(contribution_id) or revision < 1:
        error("contributionId o revision invalidos")
    confidence = (args.confidence or require(metadata.get("confidence"), "confidence")).lower()
    if confidence not in CONFIDENCES:
        error("confidence debe ser baja, media o alta")
    branch = args.branch or require(metadata.get("branch"), "branch")
    team = require(metadata.get("equipo de origen"), "Equipo de origen")
    if team not in TEAMS:
        error("Equipo de origen debe ser uno de: " + ", ".join(sorted(TEAMS)))
    deliverable_id = require(metadata.get("deliverableId"), "deliverableId")
    if not ID_RE.fullmatch(deliverable_id):
        error("deliverableId invalido")
    roster = load_roster(estimation_dir)
    tasks = read_activities(workbook["Actividades"], deliverable_id, revision, roster)
    contribution = {
        "schemaVersion": 1,
        "contributionId": contribution_id,
        "revision": revision,
        "source": {"branch": branch},
        "deliverable": {
            "id": deliverable_id,
            "title": require(metadata.get("deliverableTitle"), "deliverableTitle"),
            "scope": require(metadata.get("scope"), "scope"),
            "doneCriteria": require(metadata.get("doneCriteria"), "doneCriteria"),
        },
        "tasks": tasks,
        "dependsOn": split_values(metadata.get("dependsOn")),
        "assumptions": split_values(metadata.get("assumptions")),
        "exclusions": split_values(metadata.get("exclusions")),
        "risks": split_values(metadata.get("risks")),
        "confidence": confidence,
    }
    if args.commit or clean(metadata.get("commit")):
        contribution["source"]["commit"] = args.commit or clean(metadata.get("commit"))
    supersedes = args.supersedes or clean(metadata.get("supersedes"))
    if supersedes:
        contribution["supersedes"] = supersedes
    return contribution


def validate_with_node(estimation_dir: Path) -> None:
    project_root = estimation_dir.parent.parent
    validator = project_root / ".intelix" / "scripts" / "estimacion" / "aportes.mjs"
    if not validator.is_file():
        error(f"no existe el validador de aportes: {validator}")
    result = subprocess.run(
        ["node", str(validator), "validate", "--dir", str(estimation_dir)],
        cwd=str(project_root), capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    if result.returncode != 0:
        error("el aporte no paso la validacion de aportes.mjs:\n" + (result.stdout or result.stderr).strip())


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description="Importa actividades de un equipo a un aporte JSON.")
    parser.add_argument("--input", required=True, help="Libro plantilla del equipo.")
    parser.add_argument("--dir", default="docs/estimacion", help="Directorio de estimacion del proyecto.")
    parser.add_argument("--output", default=None, help="Ruta del aporte JSON de salida.")
    parser.add_argument("--branch", default=None)
    parser.add_argument("--commit", default=None)
    parser.add_argument("--contribution-id", default=None)
    parser.add_argument("--revision", type=int, default=None)
    parser.add_argument("--confidence", default=None)
    parser.add_argument("--supersedes", default=None)
    return parser.parse_args(argv)


def main(argv=None) -> int:
    args = parse_args(argv)
    estimation_dir = Path(args.dir).resolve()
    output = None
    try:
        input_path = Path(args.input).resolve()
        if not input_path.is_file():
            error(f"no existe la plantilla: {input_path}")
        output = Path(args.output).resolve() if args.output else estimation_dir / "aportes" / f"{args.contribution_id or 'aporte-importado'}.json"
        if output.exists():
            error(f"ya existe el aporte {output}; usa una revision y --supersedes, o una salida distinta")
        workbook = openpyxl.load_workbook(input_path, data_only=True, read_only=True)
        try:
            contribution = build_contribution(workbook, estimation_dir, args)
        finally:
            workbook.close()
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(contribution, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        try:
            validate_with_node(estimation_dir)
        except Exception:
            output.unlink(missing_ok=True)
            raise
        print(f"Aporte generado y validado: {output}")
        print("Envia el JSON al merge request; no edites el plan FINAL directamente.")
        return 0
    except (OSError, ValueError, RuntimeError) as exc:
        if output is not None and output.exists():
            output.unlink(missing_ok=True)
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
