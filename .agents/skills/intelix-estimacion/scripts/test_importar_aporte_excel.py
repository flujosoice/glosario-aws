import importlib.util
import json
import tempfile
import unittest
from argparse import Namespace
from pathlib import Path

import openpyxl

SCRIPT = Path(__file__).with_name("importar_aporte_excel.py")
spec = importlib.util.spec_from_file_location("importar_aporte_excel", SCRIPT)
importador = importlib.util.module_from_spec(spec)
spec.loader.exec_module(importador)


class ImportadorAporteExcelTest(unittest.TestCase):
    def _input(self, root: Path, email: str = "ana@example.com") -> Path:
        estimation = root / "docs" / "estimacion"
        estimation.mkdir(parents=True)
        (estimation / "roster.json").write_text(json.dumps({
            "schemaVersion": 1,
            "people": [{
                "id": "ana-backend",
                "name": "Ana Perez",
                "email": "ana@example.com",
                "roles": ["backend"],
                "dedication": 0.9,
            }],
        }), encoding="utf-8")
        path = root / "aporte.xlsx"
        workbook = openpyxl.Workbook()
        aporte = workbook.active
        aporte.title = "Aporte"
        for row in [
            ["Campo", "Valor", "Ayuda"],
            ["Equipo de origen", "Base de datos", ""],
            ["contributionId", "BD-001", ""],
            ["revision", 1, ""],
            ["branch", "feature/BD-001", ""],
            ["commit", "", ""],
            ["supersedes", "", ""],
            ["confidence", "media", ""],
            ["deliverableId", "BD-001", ""],
            ["deliverableTitle", "Persistencia", ""],
            ["scope", "Crear persistencia", ""],
            ["doneCriteria", "Pruebas aprobadas", ""],
            ["dependsOn", "", ""],
            ["assumptions", "", ""],
            ["exclusions", "", ""],
            ["risks", "", ""],
        ]:
            aporte.append(row)
        activities = workbook.create_sheet("Actividades")
        activities.append(["ID de tarea", "Título de tarea", "HH", "Fase", "Responsable (correo)", "Roles", "Depende de"])
        activities.append(["", "Crear tablas", 8, "construccion", email, "backend", ""])
        activities.append(["BD-001-T02", "Probar tablas", 4, "construccion", email, "backend", "BD-001-T01"])
        workbook.save(path)
        return path

    def test_genera_ids_y_resuelve_responsable(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = self._input(root)
            workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
            try:
                args = Namespace(contribution_id=None, revision=None, confidence=None, branch=None, commit=None, supersedes=None)
                result = importador.build_contribution(workbook, root / "docs" / "estimacion", args)
            finally:
                workbook.close()
            self.assertEqual([task["id"] for task in result["tasks"]], ["BD-001-T01", "BD-001-T02"])
            self.assertEqual(result["tasks"][0]["responsible"], "ana-backend")
            self.assertEqual(result["tasks"][1]["dependsOn"], ["BD-001-T01"])

    def test_correo_desconocido_bloquea(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = self._input(root, "desconocido@example.com")
            workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
            try:
                args = Namespace(contribution_id=None, revision=None, confidence=None, branch=None, commit=None, supersedes=None)
                with self.assertRaisesRegex(ValueError, "correo.*no existe"):
                    importador.build_contribution(workbook, root / "docs" / "estimacion", args)
            finally:
                workbook.close()


if __name__ == "__main__":
    unittest.main()
