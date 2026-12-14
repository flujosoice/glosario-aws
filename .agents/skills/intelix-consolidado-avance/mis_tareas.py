#!/usr/bin/env python3
"""Genera la vista personal de tareas desde el plan FINAL y el tracking local."""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import unicodedata
from dataclasses import asdict
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from typing import Optional

try:
    from consolidado_core import (
        GitError,
        PlanEntregable,
        PlanTask,
        STATE_MAP,
        leer_plan_estimacion,
        localizar_plan_final,
        parse_indice_unidades,
        resolver_indice_rel,
        leer_indice_working_tree,
    )
except ImportError:  # pragma: no cover - permite ejecutar por ruta absoluta
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from consolidado_core import (  # type: ignore[no-redef]
        GitError,
        PlanEntregable,
        PlanTask,
        STATE_MAP,
        leer_plan_estimacion,
        localizar_plan_final,
        parse_indice_unidades,
        resolver_indice_rel,
        leer_indice_working_tree,
    )

OUTPUT_REL = Path(".intelix") / "outputs" / "mis-tareas"
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _norm(value: object) -> str:
    text = unicodedata.normalize("NFKD", str(value or ""))
    text = "".join(char for char in text if not unicodedata.combining(char))
    return " ".join(text.lower().split())


def _read_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, json.JSONDecodeError) as error:
        raise RuntimeError(f"no se pudo leer {path}: {error}") from error


def _project_root(path: Path) -> Path:
    root = path.resolve()
    if not root.is_dir():
        raise RuntimeError(f"no existe el directorio del proyecto: {root}")
    return root


def _roster_people(root: Path) -> list[dict]:
    estimation = root / "docs" / "estimacion"
    roster_path = estimation / "roster.json"
    if roster_path.is_file():
        data = _read_json(roster_path)
        people = data.get("people") if isinstance(data, dict) else None
    else:
        phases_path = estimation / "estimacion-fases.json"
        data = _read_json(phases_path) if phases_path.is_file() else {}
        people = data.get("personas") if isinstance(data, dict) else None
    if not isinstance(people, list):
        raise RuntimeError("no existe una lista de personas en docs/estimacion/roster.json")

    normalized: list[dict] = []
    emails: dict[str, str] = {}
    for index, raw in enumerate(people, 1):
        if not isinstance(raw, dict):
            continue
        person_id = str(raw.get("id") or raw.get("identificador") or "").strip()
        name = str(raw.get("name") or raw.get("nombre") or "").strip()
        email = str(raw.get("email") or raw.get("correo") or "").strip().lower()
        if not person_id or not name:
            continue
        if email and not EMAIL_RE.fullmatch(email):
            raise RuntimeError(f"el correo de la persona {person_id} no tiene formato valido")
        if email and email in emails:
            raise RuntimeError("el roster contiene correos duplicados")
        if email:
            emails[email] = person_id
        normalized.append({"id": person_id, "name": name, "email": email})
    if not normalized:
        raise RuntimeError("el roster no contiene personas validas")
    return normalized


def _git_email(root: Path) -> str:
    result = subprocess.run(
        ["git", "config", "user.email"],
        cwd=str(root), capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    if result.returncode != 0 or not result.stdout.strip():
        raise RuntimeError("no hay user.email configurado; usa --persona <id>")
    return result.stdout.strip().lower()


def resolver_persona(root: Path, persona_id: Optional[str]) -> dict:
    people = _roster_people(root)
    if persona_id:
        matches = [person for person in people if person["id"] == persona_id]
        if not matches:
            raise RuntimeError(f"no existe la persona '{persona_id}' en el roster")
        return matches[0]
    email = _git_email(root)
    matches = [person for person in people if person["email"] == email]
    if not matches:
        raise RuntimeError("el user.email de git no esta registrado en el roster; usa --persona <id>")
    return matches[0]


def _resource_components(value: object) -> list[str]:
    raw = str(value or "")
    components: list[str] = []
    for part in re.split(r"[;\n]+", raw):
        for component in re.split(r"\s+\+\s+", part):
            component = re.sub(r"\[[^\]]*\]", "", component)
            component = re.split(r"\s*/\s*", component, maxsplit=1)[0]
            component = re.sub(r"\s*\([^)]*\)", "", component).strip(" ,;")
            if component and _norm(component) not in {"agente", "agentes", "kiro", "cursor", "amazon q"}:
                components.append(component)
    return components


def _assigned(resource: str, person_name: str) -> bool:
    target = _norm(person_name)
    return any(_norm(component) == target for component in _resource_components(resource))


def _tracking(root: Path) -> tuple[dict[str, object], str]:
    try:
        index_rel = resolver_indice_rel(root)
    except (GitError, RuntimeError):
        return {}, "sin tracking resoluble"
    content = leer_indice_working_tree(root, index_rel)
    if content is None:
        return {}, index_rel
    tasks: dict[str, object] = {}
    for unit in parse_indice_unidades(content):
        for task in unit.tasks:
            tasks[task.id] = task
    return tasks, index_rel


def _task_status(task: object | None) -> tuple[str, str]:
    if task is None:
        return "Sin tracking", ""
    state = getattr(task, "state", "")
    info = STATE_MAP.get(state)
    if info is None:
        return "Desconocido", ""
    weight = info[1]
    return info[0], "" if weight is None else str(round(weight * 100))


def collect_tasks(plan: list[PlanEntregable], person: dict, tracking: dict[str, object]) -> list[dict]:
    rows: list[dict] = []
    for deliverable in plan:
        for task in deliverable.tasks:
            if not _assigned(task.colaborador, person["name"]):
                continue
            tracked = tracking.get(task.id_tracker or "")
            fallback = False
            if tracked is None and task.id_jerarquico:
                tracked = tracking.get(task.id_jerarquico)
                fallback = tracked is not None
            status, percentage = _task_status(tracked)
            rows.append({
                "entregable": deliverable.nombre,
                "id_tracker": task.id_tracker or "",
                "id_jerarquico": task.id_jerarquico or "",
                "tarea": task.nombre,
                "horas": task.horas,
                "recursos": task.colaborador,
                "inicio": task.inicio_plan,
                "fin": task.fin_plan,
                "estado": status,
                "porcentaje": percentage,
                "observacion": "Cruce por ID jerarquico legacy" if fallback else ("Sin estado en tracking" if tracked is None else ""),
            })
    return rows


def _safe_id(value: str) -> str:
    safe = re.sub(r"[^A-Za-z0-9._-]+", "-", value).strip("-")
    return safe or "persona"


def _escape(value: object) -> str:
    return str(value or "").replace("|", "\\|").replace("\n", " ")


def build_markdown(report: dict, generated: str) -> str:
    rows = report["tareas"]
    counts = report["resumen"]
    lines = [
        f"# Mis tareas — {report['persona']['name']}",
        "",
        f"- ID de persona: `{report['persona']['id']}`",
        f"- Generado: {generated}",
        f"- Plan final: `{report['plan']}`",
        f"- Tracking: `{report['tracking']}`",
        "",
        "## Resumen",
        "",
        f"- Total: {counts['total']}",
        f"- Pendientes: {counts['pendientes']}",
        f"- En progreso: {counts['en_progreso']}",
        f"- Completadas: {counts['completadas']}",
        f"- Sin tracking: {counts['sin_tracking']}",
        "",
        "## Tareas asignadas",
        "",
        "| Entregable | ID Tracker | ID Jerarquico | Tarea | HH | Inicio | Fin | Estado | % | Observacion |",
        "|---|---|---|---|---:|---|---|---|---:|---|",
    ]
    for row in rows:
        lines.append("| " + " | ".join(_escape(row[key]) for key in (
            "entregable", "id_tracker", "id_jerarquico", "tarea", "horas", "inicio", "fin", "estado", "porcentaje", "observacion"
        )) + " |")
    if not rows:
        lines.append("| — | — | — | No hay tareas asignadas | — | — | — | — | — | — |")
    lines.extend(["", "## Avisos", "", "- El correo se uso solo para resolver la persona y no se incluye en este archivo."])
    if any(row["observacion"] for row in rows):
        lines.append("- Hay tareas con cruce legacy o sin estado en el tracking; revise la columna Observacion.")
    lines.append("")
    return "\n".join(lines)


def _write_excel(path: Path, report: dict, generated: str) -> None:
    try:
        import openpyxl
        from openpyxl.styles import Font, PatternFill
    except ImportError as error:
        raise RuntimeError("openpyxl no esta instalado") from error
    workbook = openpyxl.Workbook()
    summary = workbook.active
    summary.title = "Resumen"
    summary.append(["Campo", "Valor"])
    summary.append(["Persona", report["persona"]["name"]])
    summary.append(["ID persona", report["persona"]["id"]])
    summary.append(["Plan final", report["plan"]])
    summary.append(["Tracking", report["tracking"]])
    summary.append(["Generado", generated])
    for key, label in (("total", "Total"), ("pendientes", "Pendientes"), ("en_progreso", "En progreso"), ("completadas", "Completadas"), ("sin_tracking", "Sin tracking")):
        summary.append([label, report["resumen"][key]])

    sheet = workbook.create_sheet("Mis tareas")
    headers = ["Entregable", "ID Tracker", "ID Jerarquico", "Tarea", "HH", "Recursos", "Inicio", "Fin", "Estado", "%", "Observacion"]
    sheet.append(headers)
    for row in report["tareas"]:
        sheet.append([row[key] for key in ("entregable", "id_tracker", "id_jerarquico", "tarea", "horas", "recursos", "inicio", "fin", "estado", "porcentaje", "observacion")])
    source = workbook.create_sheet("Origen")
    source.append(["Campo", "Valor"])
    source.append(["Plan final", report["plan"]])
    source.append(["Tracking", report["tracking"]])
    for sheet_item in workbook.worksheets:
        for cell in sheet_item[1]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="1F4E78")
        sheet_item.freeze_panes = "A2"
        sheet_item.auto_filter.ref = sheet_item.dimensions
        for column in sheet_item.columns:
            width = min(max(len(str(cell.value or "")) for cell in column) + 2, 45)
            sheet_item.column_dimensions[column[0].column_letter].width = width
    workbook.save(path)


def _summary(rows: list[dict]) -> dict[str, int]:
    return {
        "total": len(rows),
        "pendientes": sum(1 for row in rows if row["estado"] == "Pendiente"),
        "en_progreso": sum(1 for row in rows if row["estado"] == "En progreso"),
        "completadas": sum(1 for row in rows if row["estado"] in {"Verificada", "Completada (agente)", "En ajuste"}),
        "sin_tracking": sum(1 for row in rows if row["estado"] == "Sin tracking"),
    }


def generate(root: Path, persona_id: Optional[str] = None) -> tuple[dict, list[Path], list[str]]:
    root = _project_root(root)
    person = resolver_persona(root, persona_id)
    plan_path = localizar_plan_final(root)
    if plan_path is None:
        raise RuntimeError("no existe un plan FINAL aprobado en el proyecto")
    plan = leer_plan_estimacion(plan_path)
    tracking, tracking_path = _tracking(root)
    rows = collect_tasks(plan, person, tracking)
    report = {
        "persona": person,
        "plan": str(plan_path.relative_to(root)).replace("\\", "/"),
        "tracking": tracking_path,
        "tareas": rows,
        "resumen": _summary(rows),
    }
    output = root / OUTPUT_REL
    output.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    safe = _safe_id(person["id"])
    md_path = output / f"MIS-TAREAS-{safe}-{stamp}.md"
    md_alias = output / f"MIS-TAREAS-{safe}.md"
    generated = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    markdown = build_markdown(report, generated)
    md_path.write_text(markdown, encoding="utf-8")
    md_alias.write_text(markdown, encoding="utf-8")
    written = [md_path, md_alias]
    warnings: list[str] = []
    try:
        xlsx_path = output / f"MIS-TAREAS-{safe}-{stamp}.xlsx"
        xlsx_alias = output / f"MIS-TAREAS-{safe}.xlsx"
        _write_excel(xlsx_path, report, generated)
        _write_excel(xlsx_alias, report, generated)
        written.extend([xlsx_path, xlsx_alias])
    except RuntimeError as error:
        warnings.append(str(error) + "; se genero solo Markdown")
    return report, written, warnings


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Genera las tareas asignadas a una persona.")
    parser.add_argument("--raiz", default=".", help="Raiz del proyecto.")
    parser.add_argument("--persona", default=None, help="ID del roster; evita usar git user.email.")
    return parser


def main(argv: Optional[list[str]] = None) -> int:
    try:
        args = build_parser().parse_args(argv)
        report, written, warnings = generate(Path(args.raiz), args.persona)
        print(f"Mis tareas: {report['persona']['name']} ({report['persona']['id']})")
        print(f"Tareas encontradas: {report['resumen']['total']}")
        for warning in warnings:
            print(f"AVISO: {warning}", file=sys.stderr)
        print("Archivos:")
        for path in written:
            print(f"  {path}")
        return 0
    except (RuntimeError, GitError, OSError, ValueError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
