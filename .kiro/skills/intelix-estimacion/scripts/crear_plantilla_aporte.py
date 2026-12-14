#!/usr/bin/env python3
"""Crea la plantilla Excel que se entrega a los equipos de soporte."""
from pathlib import Path
import argparse
import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

TEAMS = ["Aplicaciones", "Base de datos", "Infraestructura", "Seguridad", "Comunicaciones", "Proveedores"]


def crear(path: Path) -> None:
    workbook = openpyxl.Workbook()
    instructions = workbook.active
    instructions.title = "Instrucciones"
    rows = [
        ["Plantilla de aporte de actividades — INTELIX"],
        ["Objetivo", "Permitir que cada equipo entregue sus actividades desde el inicio del proyecto para incorporarlas al plan único antes de la aprobación del cliente."],
        ["Momento de uso", "El líder envía esta plantilla al contactar temprano a cada área. El equipo la llena en paralelo al desarrollo y la devuelve sin esperar al cierre."],
        ["Equipos destinatarios", "Aplicaciones; Base de datos; Infraestructura; Seguridad; Comunicaciones; Proveedores"],
        ["Regla", "Un libro contiene un entregable y sus tareas. Cada tarea tiene un solo responsable, identificado por el correo del roster."],
        ["IDs", "Conservar los IDs existentes. Las tareas nuevas sin ID reciben <deliverableId>-TNN. Una revisión usa contributionId nuevo, revision mayor y supersedes."],
        ["Dependencias", "En Depende de use IDs de tareas que deben terminar antes. No use nombres ni posiciones del Excel."],
        ["Entrega", "Guarde el libro, devuélvalo al líder y no edite el PLAN-ESTIMACION FINAL. El líder ejecuta el importador, valida el JSON y lo incorpora mediante MR."],
        ["Importación", "python importar_aporte_excel.py --input <archivo.xlsx> --dir docs/estimacion"],
        ["Seguridad", "No incluya secretos, contraseñas, tokens ni datos sensibles. El correo solo identifica al responsable y no se copia al aporte."],
    ]
    for row in rows:
        instructions.append(row)
    instructions.column_dimensions["A"].width = 24
    instructions.column_dimensions["B"].width = 110
    instructions.freeze_panes = "A2"
    instructions["A1"].font = Font(bold=True, size=14, color="FFFFFF")
    instructions["A1"].fill = PatternFill("solid", fgColor="1F4E78")
    instructions.merge_cells("A1:B1")
    for row in instructions.iter_rows(min_row=2, max_col=2):
        row[0].font = Font(bold=True, color="1F4E78")
        row[0].alignment = Alignment(vertical="top", wrap_text=True)
        row[1].alignment = Alignment(vertical="top", wrap_text=True)
        instructions.row_dimensions[row[0].row].height = 42

    aporte = workbook.create_sheet("Aporte")
    aporte.append(["Campo", "Valor", "Ayuda"])
    fields = [
        ("Equipo de origen", "", "Aplicaciones, Base de datos, Infraestructura, Seguridad, Comunicaciones o Proveedores"),
        ("contributionId", "", "ID estable del aporte, por ejemplo BD-001 o CAMBIO-12-BD"),
        ("revision", 1, "1 para el primer aporte; aumentar en cada revisión"),
        ("branch", "feature/", "Rama que originó el aporte"),
        ("commit", "", "SHA opcional de 7 a 64 caracteres"),
        ("supersedes", "", "contributionId anterior solo en una revisión"),
        ("confidence", "media", "baja, media o alta"),
        ("deliverableId", "", "ID estable del entregable"),
        ("deliverableTitle", "", "Nombre de negocio del entregable"),
        ("scope", "", "Alcance incluido"),
        ("doneCriteria", "", "Criterio verificable de terminado"),
        ("dependsOn", "", "IDs de entregables previos separados por coma"),
        ("assumptions", "", "Supuestos, uno por línea"),
        ("exclusions", "", "Exclusiones, una por línea"),
        ("risks", "", "Riesgos, uno por línea"),
    ]
    for row in fields:
        aporte.append(row)
    aporte.freeze_panes = "A2"
    aporte.column_dimensions["A"].width = 24
    aporte.column_dimensions["B"].width = 58
    aporte.column_dimensions["C"].width = 75
    for cell in aporte[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="1F4E78")
    team_validation = DataValidation(type="list", formula1='"' + ",".join(TEAMS) + '"', allow_blank=False)
    confidence_validation = DataValidation(type="list", formula1='"baja,media,alta"', allow_blank=False)
    aporte.add_data_validation(team_validation)
    aporte.add_data_validation(confidence_validation)
    team_validation.add(aporte["B2"])
    confidence_validation.add(aporte["B8"])

    activities = workbook.create_sheet("Actividades")
    activities.append(["ID de tarea", "Título de tarea", "HH", "Fase", "Responsable (correo)", "Roles", "Depende de"])
    activities.append(["", "", "", "construccion", "", "", ""])
    activities.freeze_panes = "A2"
    widths = [18, 68, 12, 18, 34, 30, 30]
    for index, width in enumerate(widths, 1):
        activities.column_dimensions[openpyxl.utils.get_column_letter(index)].width = width
    for cell in activities[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="1F4E78")
        cell.alignment = Alignment(wrap_text=True)
    phase_validation = DataValidation(type="list", formula1='"construccion,discovery,despliegue,gestion,enlace_soporte"', allow_blank=False)
    activities.add_data_validation(phase_validation)
    phase_validation.add("D2:D500")
    for row in activities.iter_rows(min_row=2, max_row=500, max_col=7):
        for cell in row:
            cell.alignment = Alignment(vertical="top", wrap_text=True)

    areas = workbook.create_sheet("Areas de contacto")
    areas.append(["Área", "Contactar desde", "Qué debe entregar el equipo"])
    area_rows = [
        ["Aplicaciones", "Inicio de Inception", "Actividades de integración o desarrollo que dependan de su equipo"],
        ["Base de datos", "Inicio de Inception", "Motor, esquema, usuarios, scripts, migraciones y pruebas de datos"],
        ["Infraestructura", "Inicio de Inception", "Servidores, VPC, redes, despliegue, DNS y accesos"],
        ["Seguridad", "Inicio de Inception", "Revisión de accesos, secretos, controles y evidencias"],
        ["Comunicaciones", "Inicio de Inception", "VPN, firewall, puertos, enlaces y conectividad"],
        ["Proveedores", "Inicio de Inception", "SaaS, cuotas, contratos, credenciales y SLA"],
    ]
    for row in area_rows:
        areas.append(row)
    for cell in areas[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="1F4E78")
    for col, width in zip(("A", "B", "C"), (24, 24, 85)):
        areas.column_dimensions[col].width = width
    for row in areas.iter_rows():
        for cell in row:
            cell.alignment = Alignment(vertical="top", wrap_text=True)

    path.parent.mkdir(parents=True, exist_ok=True)
    workbook.save(path)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("output", nargs="?", default="../references/plantilla-aporte-equipos.xlsx")
    args = parser.parse_args()
    path = Path(__file__).resolve().parent / args.output if not Path(args.output).is_absolute() else Path(args.output)
    crear(path.resolve())
    print(path.resolve())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
