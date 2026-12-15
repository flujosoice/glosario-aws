#!/usr/bin/env node

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const FINAL_RE = /^PLAN-ESTIMACION-(.+)-v([0-9]+)-FINAL[.]xlsx$/i;

async function sha256File(path) {
  return createHash("sha256").update(await readFile(path)).digest("hex");
}

export async function validateBaseline(manifestPath) {
  const findings = [];
  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch (error) {
    return [{ code: "MANIFEST_ILEGIBLE", detail: error instanceof Error ? error.message : String(error) }];
  }
  const required = ["schemaVersion", "projectCode", "planVersion", "file", "sourceCommit", "planSha256", "approvedAt"];
  for (const field of required) {
    if (manifest[field] === undefined || manifest[field] === null || manifest[field] === "") {
      findings.push({ code: "CAMPO_REQUERIDO", detail: `Falta ${field}.` });
    }
  }
  if (manifest.schemaVersion !== 1) findings.push({ code: "SCHEMA_NO_SOPORTADO", detail: "schemaVersion debe ser 1." });
  if (!Number.isInteger(manifest.planVersion) || manifest.planVersion < 1) {
    findings.push({ code: "VERSION_INVALIDA", detail: "planVersion debe ser un entero positivo." });
  }
  if (typeof manifest.file !== "string" || basename(manifest.file) !== manifest.file) {
    findings.push({ code: "RUTA_INVALIDA", detail: "file debe ser un nombre sin directorios." });
    return findings;
  }
  const match = FINAL_RE.exec(manifest.file);
  if (!match) findings.push({ code: "NOMBRE_INVALIDO", detail: "file no cumple PLAN-ESTIMACION-<CODIGO>-v<N>-FINAL.xlsx." });
  else if (match[1].toLowerCase() !== String(manifest.projectCode).toLowerCase() || Number(match[2]) !== manifest.planVersion) {
    findings.push({ code: "IDENTIDAD_INCONSISTENTE", detail: "file, projectCode y planVersion no coinciden." });
  }
  const planPath = resolve(dirname(manifestPath), manifest.file);
  try {
    const actual = await sha256File(planPath);
    if (actual.toLowerCase() !== String(manifest.planSha256).toLowerCase()) {
      findings.push({ code: "HASH_INVALIDO", detail: "planSha256 no coincide con el archivo FINAL." });
    }
  } catch (error) {
    findings.push({ code: "PLAN_ILEGIBLE", detail: error instanceof Error ? error.message : String(error) });
  }
  return findings;
}

export async function runCli(argv) {
  const manifestPath = resolve(argv[0] ?? "docs/estimacion/baselines/baseline.json");
  const findings = await validateBaseline(manifestPath);
  const report = { status: findings.length === 0 ? "ok" : "blocked", manifestPath, findings };
  return { exitCode: findings.length === 0 ? 0 : 1, output: `${JSON.stringify(report, null, 2)}\n` };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  runCli(process.argv.slice(2))
    .then(({ exitCode, output }) => {
      process.stdout.write(output);
      process.exitCode = exitCode;
    })
    .catch((error) => {
      process.stderr.write(`ERROR: ${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    });
}
