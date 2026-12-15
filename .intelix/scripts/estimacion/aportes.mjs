#!/usr/bin/env node

import { createHash } from "node:crypto";
import { readFile, readdir, rename, mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const SCHEMA_VERSION = 1;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{1,79}$/;
const COMMIT_RE = /^[0-9a-f]{7,64}$/i;
const CLASIFICACIONES = new Set(["menor", "intermedio", "mayor"]);
const CODIGO_SOLICITUD_PLACEHOLDER = "PENDIENTE-APROBACION";
const CONFIANZAS = new Set(["baja", "media", "alta"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sortDeep(value) {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort((a, b) => a.localeCompare(b))
      .map((key) => [key, sortDeep(value[key])]),
  );
}

export function canonicalJson(value) {
  return `${JSON.stringify(sortDeep(value), null, 2)}\n`;
}

export function canonicalSha256(value) {
  return createHash("sha256").update(canonicalJson(value), "utf8").digest("hex");
}

function finding(code, path, detail) {
  return { code, level: "error", path, detail };
}

function requireString(value, field, path, findings, { id = false } = {}) {
  if (typeof value !== "string" || value.trim() === "") {
    findings.push(finding("CAMPO_REQUERIDO", path, `${field} debe ser texto no vacio.`));
    return null;
  }
  const normalized = value.trim();
  if (id && !ID_RE.test(normalized)) {
    findings.push(
      finding("ID_INVALIDO", path, `${field} debe usar 2-80 caracteres alfanumericos, punto, guion o guion bajo.`),
    );
  }
  return normalized;
}

function stringArray(value, field, path, findings, { required = false } = {}) {
  if (value === undefined && !required) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || item.trim() === "")) {
    findings.push(finding("TIPO_INVALIDO", path, `${field} debe ser una lista de textos no vacios.`));
    return [];
  }
  const result = value.map((item) => item.trim());
  if (required && result.length === 0) {
    findings.push(finding("CAMPO_REQUERIDO", path, `${field} debe contener al menos un valor.`));
  }
  return [...new Set(result)].sort((a, b) => a.localeCompare(b));
}

function normalizeDedication(value, path, findings) {
  let number = value;
  if (typeof number === "string") {
    const cleaned = number.trim().replace(/%$/, "");
    number = Number(cleaned);
  }
  if (typeof number !== "number" || !Number.isFinite(number)) {
    findings.push(finding("DEDICACION_INVALIDA", path, "dedication debe ser un numero entre 0 y 1, o entre 1 y 100."));
    return 0;
  }
  const normalized = number > 1 ? number / 100 : number;
  if (normalized <= 0 || normalized > 1) {
    findings.push(finding("DEDICACION_INVALIDA", path, "dedication debe ser mayor que 0 y menor o igual que 100%."));
  }
  return normalized;
}

function validateProjectConfig(raw, path, findings) {
  if (!isObject(raw)) {
    findings.push(finding("CONFIG_INVALIDA", path, "project-config.json debe contener un objeto JSON."));
    return null;
  }
  if (raw.schemaVersion !== SCHEMA_VERSION) {
    findings.push(finding("SCHEMA_NO_SOPORTADO", `${path}#schemaVersion`, `schemaVersion debe ser ${SCHEMA_VERSION}.`));
  }
  const codeRaw = typeof raw.code === "string" ? raw.code.trim() : "";
  const code = codeRaw || CODIGO_SOLICITUD_PLACEHOLDER;
  if (codeRaw && !ID_RE.test(codeRaw)) {
    findings.push(
      finding("ID_INVALIDO", `${path}#code`, "code debe usar 2-80 caracteres alfanumericos, punto, guion o guion bajo."),
    );
  }
  const name = requireString(raw.name, "name", `${path}#name`, findings, { id: false });
  const clasificacion = requireString(raw.clasificacion, "clasificacion", `${path}#clasificacion`, findings);
  if (clasificacion && !CLASIFICACIONES.has(clasificacion.toLowerCase())) {
    findings.push(finding("CLASIFICACION_INVALIDA", `${path}#clasificacion`, "clasificacion debe ser menor, intermedio o mayor."));
  }
  const canonicalBranch = raw.canonicalBranch === undefined
    ? "develop"
    : requireString(raw.canonicalBranch, "canonicalBranch", `${path}#canonicalBranch`, findings);
  if (!code || !name || !clasificacion || !canonicalBranch) return null;
  return {
    schemaVersion: SCHEMA_VERSION,
    code,
    name,
    clasificacion: clasificacion.toLowerCase(),
    canonicalBranch,
  };
}

function validateRoster(raw, path, findings) {
  if (!isObject(raw) || raw.schemaVersion !== SCHEMA_VERSION || !Array.isArray(raw.people)) {
    findings.push(finding("ROSTER_INVALIDO", path, `roster.json requiere schemaVersion ${SCHEMA_VERSION} y people[].`));
    return { people: [], byId: new Map(), roles: new Set() };
  }
  const people = [];
  const byId = new Map();
  const emailOwners = new Map();
  const roles = new Set();
  raw.people.forEach((person, index) => {
    const itemPath = `${path}#people/${index}`;
    if (!isObject(person)) {
      findings.push(finding("PERSONA_INVALIDA", itemPath, "Cada persona debe ser un objeto."));
      return;
    }
    const id = requireString(person.id, "id", `${itemPath}/id`, findings, { id: true });
    const name = requireString(person.name, "name", `${itemPath}/name`, findings);
    const personRoles = stringArray(person.roles, "roles", `${itemPath}/roles`, findings, { required: true });
    const dedication = normalizeDedication(person.dedication, `${itemPath}/dedication`, findings);
    let startDate = null;
    if (person.startDate !== undefined && person.startDate !== null && person.startDate !== "") {
      startDate = requireString(person.startDate, "startDate", `${itemPath}/startDate`, findings);
      if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
        findings.push(finding("FECHA_INVALIDA", `${itemPath}/startDate`, "startDate debe usar YYYY-MM-DD."));
      }
    }
    let email = null;
    if (person.email !== undefined && person.email !== null) {
      if (typeof person.email !== "string") {
        findings.push(finding("CORREO_INVALIDO", `${itemPath}/email`, "email debe ser un correo de texto valido."));
      } else {
        const normalizedEmail = person.email.trim().toLowerCase();
        if (normalizedEmail !== "") {
          if (!EMAIL_RE.test(normalizedEmail)) {
            findings.push(finding("CORREO_INVALIDO", `${itemPath}/email`, "email debe tener un formato de correo valido."));
          } else {
            email = normalizedEmail;
            if (emailOwners.has(email)) {
              findings.push(finding("CORREO_DUPLICADO", `${itemPath}/email`, "El correo ya esta asignado a otra persona del roster."));
            } else {
              emailOwners.set(email, id || `persona-${index + 1}`);
            }
          }
        }
      }
    }
    if (id && byId.has(id)) {
      findings.push(finding("PERSONA_DUPLICADA", `${itemPath}/id`, `La persona ${id} aparece mas de una vez.`));
    }
    if (id && name) {
      const normalized = { id, name, roles: personRoles, dedication, startDate };
      if (email) normalized.email = email;
      people.push(normalized);
      byId.set(id, normalized);
      personRoles.forEach((role) => roles.add(role));
    }
  });
  people.sort((a, b) => a.id.localeCompare(b.id));
  return { people, byId, roles };
}

function validateTask(raw, path, roster, findings) {
  if (!isObject(raw)) {
    findings.push(finding("TAREA_INVALIDA", path, "Cada tarea debe ser un objeto."));
    return null;
  }
  const id = requireString(raw.id, "id", `${path}/id`, findings, { id: true });
  const title = requireString(raw.title, "title", `${path}/title`, findings);
  const phase = requireString(raw.phase, "phase", `${path}/phase`, findings);
  const responsible = requireString(raw.responsible, "responsible", `${path}/responsible`, findings, { id: true });
  const roles = stringArray(raw.roles, "roles", `${path}/roles`, findings);
  const dependsOn = stringArray(raw.dependsOn, "dependsOn", `${path}/dependsOn`, findings);
  const hours = raw.hours;
  if (typeof hours !== "number" || !Number.isFinite(hours) || hours < 0) {
    findings.push(finding("HH_INVALIDAS", `${path}/hours`, "hours debe ser un numero finito mayor o igual que 0."));
  }
  if (responsible && !roster.byId.has(responsible)) {
    findings.push(finding("RESPONSABLE_INEXISTENTE", `${path}/responsible`, `No existe ${responsible} en roster.json.`));
  }
  roles.forEach((role) => {
    if (!roster.roles.has(role)) {
      findings.push(finding("ROL_INEXISTENTE", `${path}/roles`, `El rol ${role} no existe en roster.json.`));
    }
  });
  if (!id || !title || !phase || !responsible || typeof hours !== "number" || !Number.isFinite(hours) || hours < 0) {
    return null;
  }
  return { id, title, hours, phase, responsible, roles, dependsOn };
}

function validateContribution(raw, path, roster, findings) {
  if (!isObject(raw)) {
    findings.push(finding("APORTE_INVALIDO", path, "El aporte debe contener un objeto JSON."));
    return null;
  }
  if (raw.schemaVersion !== SCHEMA_VERSION) {
    findings.push(finding("SCHEMA_NO_SOPORTADO", `${path}#schemaVersion`, `schemaVersion debe ser ${SCHEMA_VERSION}.`));
  }
  const contributionId = requireString(raw.contributionId, "contributionId", `${path}#contributionId`, findings, { id: true });
  if (!Number.isInteger(raw.revision) || raw.revision < 1) {
    findings.push(finding("REVISION_INVALIDA", `${path}#revision`, "revision debe ser un entero mayor o igual que 1."));
  }
  let supersedes = null;
  if (raw.supersedes !== undefined && raw.supersedes !== null && raw.supersedes !== "") {
    supersedes = requireString(raw.supersedes, "supersedes", `${path}#supersedes`, findings, { id: true });
  }
  if (!isObject(raw.source)) {
    findings.push(finding("ORIGEN_INVALIDO", `${path}#source`, "source debe contener branch y, opcionalmente, commit."));
  }
  const branch = requireString(raw.source?.branch, "source.branch", `${path}#source/branch`, findings);
  let commit = null;
  if (raw.source?.commit !== undefined && raw.source?.commit !== null && raw.source?.commit !== "") {
    commit = requireString(raw.source.commit, "source.commit", `${path}#source/commit`, findings);
    if (commit && !COMMIT_RE.test(commit)) {
      findings.push(finding("COMMIT_INVALIDO", `${path}#source/commit`, "source.commit debe ser un SHA Git hexadecimal de 7-64 caracteres."));
    }
  }
  if (!isObject(raw.deliverable)) {
    findings.push(finding("ENTREGABLE_INVALIDO", `${path}#deliverable`, "deliverable debe ser un objeto."));
  }
  const deliverableId = requireString(raw.deliverable?.id, "deliverable.id", `${path}#deliverable/id`, findings, { id: true });
  const deliverableTitle = requireString(raw.deliverable?.title, "deliverable.title", `${path}#deliverable/title`, findings);
  const scope = requireString(raw.deliverable?.scope, "deliverable.scope", `${path}#deliverable/scope`, findings);
  const doneCriteria = requireString(raw.deliverable?.doneCriteria, "deliverable.doneCriteria", `${path}#deliverable/doneCriteria`, findings);
  const dependsOn = stringArray(raw.dependsOn, "dependsOn", `${path}#dependsOn`, findings);
  const assumptions = stringArray(raw.assumptions, "assumptions", `${path}#assumptions`, findings);
  const exclusions = stringArray(raw.exclusions, "exclusions", `${path}#exclusions`, findings);
  const risks = stringArray(raw.risks, "risks", `${path}#risks`, findings);
  const confidence = requireString(raw.confidence, "confidence", `${path}#confidence`, findings);
  if (confidence && !CONFIANZAS.has(confidence.toLowerCase())) {
    findings.push(finding("CONFIANZA_INVALIDA", `${path}#confidence`, "confidence debe ser baja, media o alta."));
  }
  if (!Array.isArray(raw.tasks) || raw.tasks.length === 0) {
    findings.push(finding("TAREAS_REQUERIDAS", `${path}#tasks`, "tasks debe contener al menos una tarea."));
  }
  const tasks = Array.isArray(raw.tasks)
    ? raw.tasks.map((task, index) => validateTask(task, `${path}#tasks/${index}`, roster, findings)).filter(Boolean)
    : [];
  const localIds = new Set();
  tasks.forEach((task) => {
    if (localIds.has(task.id)) findings.push(finding("TAREA_DUPLICADA", path, `La tarea ${task.id} se repite dentro del aporte.`));
    localIds.add(task.id);
  });
  if (!contributionId || !Number.isInteger(raw.revision) || raw.revision < 1 || !branch || !deliverableId || !deliverableTitle || !scope || !doneCriteria || !confidence) {
    return null;
  }
  return {
    path,
    schemaVersion: SCHEMA_VERSION,
    contributionId,
    revision: raw.revision,
    supersedes,
    source: { branch, commit },
    deliverable: { id: deliverableId, title: deliverableTitle, scope, doneCriteria },
    tasks: tasks.sort((a, b) => a.id.localeCompare(b.id)),
    dependsOn,
    assumptions,
    exclusions,
    risks,
    confidence: confidence.toLowerCase(),
  };
}

function detectCycles(nodes, edges, code, path, findings) {
  const visiting = new Set();
  const visited = new Set();
  const stack = [];
  function visit(node) {
    if (visited.has(node)) return;
    if (visiting.has(node)) {
      const start = stack.indexOf(node);
      findings.push(finding(code, path, `Ciclo detectado: ${[...stack.slice(start), node].join(" -> ")}.`));
      return;
    }
    visiting.add(node);
    stack.push(node);
    for (const dependency of edges.get(node) ?? []) visit(dependency);
    stack.pop();
    visiting.delete(node);
    visited.add(node);
  }
  [...nodes].sort((a, b) => a.localeCompare(b)).forEach(visit);
}

function topologicalTasks(tasks) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const localIds = new Set(byId.keys());
  const pending = new Map(tasks.map((task) => [
    task.id,
    new Set(task.dependsOn.filter((dependency) => localIds.has(dependency))),
  ]));
  const ordered = [];
  while (pending.size > 0) {
    const ready = [...pending.entries()]
      .filter(([, dependencies]) => dependencies.size === 0)
      .map(([id]) => id)
      .sort((a, b) => a.localeCompare(b));
    if (ready.length === 0) return [...tasks].sort((a, b) => a.id.localeCompare(b.id));
    for (const id of ready) {
      ordered.push(byId.get(id));
      pending.delete(id);
      for (const dependencies of pending.values()) dependencies.delete(id);
    }
  }
  return ordered;
}

function topologicalContributions(contributions) {
  const byDeliverable = new Map(contributions.map((item) => [item.deliverable.id, item]));
  const pending = new Map(
    contributions.map((item) => [item.deliverable.id, new Set(item.dependsOn)]),
  );
  const ordered = [];
  while (pending.size > 0) {
    const ready = [...pending.entries()]
      .filter(([, dependencies]) => dependencies.size === 0)
      .map(([id]) => id)
      .sort((a, b) => a.localeCompare(b));
    if (ready.length === 0) return [...contributions].sort((a, b) => a.deliverable.id.localeCompare(b.deliverable.id));
    for (const id of ready) {
      ordered.push(byDeliverable.get(id));
      pending.delete(id);
      for (const dependencies of pending.values()) dependencies.delete(id);
    }
  }
  return ordered;
}

export function validateAndConsolidate({ projectConfig, roster: rosterRaw, contributions: rawContributions }) {
  const findings = [];
  const project = validateProjectConfig(projectConfig.data, projectConfig.path, findings);
  const roster = validateRoster(rosterRaw.data, rosterRaw.path, findings);
  const contributions = rawContributions
    .map(({ data, path }) => validateContribution(data, path, roster, findings))
    .filter(Boolean);

  const byContributionId = new Map();
  contributions.forEach((item) => {
    if (byContributionId.has(item.contributionId)) {
      findings.push(finding("APORTE_DUPLICADO", item.path, `contributionId ${item.contributionId} aparece mas de una vez.`));
    } else {
      byContributionId.set(item.contributionId, item);
    }
  });

  const supersededBy = new Map();
  contributions.forEach((item) => {
    if (!item.supersedes) return;
    const previous = byContributionId.get(item.supersedes);
    if (!previous) {
      findings.push(finding("SUPERSEDES_INEXISTENTE", item.path, `supersedes referencia ${item.supersedes}, que no existe.`));
      return;
    }
    if (item.revision <= previous.revision) {
      findings.push(finding("REVISION_NO_ASCENDENTE", item.path, `revision debe ser mayor que la revision ${previous.revision} del aporte reemplazado.`));
    }
    if (supersededBy.has(item.supersedes)) {
      findings.push(finding("SUPERSEDES_BIFURCADO", item.path, `${item.supersedes} tiene mas de un reemplazo.`));
    }
    supersededBy.set(item.supersedes, item.contributionId);
  });

  const supersedeNodes = new Set(contributions.map((item) => item.contributionId));
  const supersedeEdges = new Map(contributions.map((item) => [item.contributionId, item.supersedes ? [item.supersedes] : []]));
  detectCycles(supersedeNodes, supersedeEdges, "SUPERSEDES_CICLICO", "docs/estimacion/aportes", findings);

  let active = contributions.filter((item) => !supersededBy.has(item.contributionId));
  const deliverableIds = new Set();
  const taskIds = new Set();
  active.forEach((item) => {
    if (deliverableIds.has(item.deliverable.id)) {
      findings.push(finding("ENTREGABLE_DUPLICADO", item.path, `El entregable activo ${item.deliverable.id} aparece en mas de un aporte.`));
    }
    deliverableIds.add(item.deliverable.id);
    item.tasks.forEach((task) => {
      if (taskIds.has(task.id)) findings.push(finding("TAREA_GLOBAL_DUPLICADA", item.path, `La tarea activa ${task.id} aparece en mas de un aporte.`));
      taskIds.add(task.id);
    });
  });

  const deliverableEdges = new Map();
  const taskEdges = new Map();
  active.forEach((item) => {
    item.dependsOn.forEach((dependency) => {
      if (!deliverableIds.has(dependency)) findings.push(finding("DEPENDENCIA_ENTREGABLE_INEXISTENTE", item.path, `No existe el entregable ${dependency}.`));
    });
    deliverableEdges.set(item.deliverable.id, item.dependsOn);
    item.tasks.forEach((task) => {
      task.dependsOn.forEach((dependency) => {
        if (!taskIds.has(dependency)) findings.push(finding("DEPENDENCIA_TAREA_INEXISTENTE", item.path, `No existe la tarea ${dependency}.`));
      });
      taskEdges.set(task.id, task.dependsOn);
    });
  });
  detectCycles(deliverableIds, deliverableEdges, "CICLO_ENTREGABLES", "docs/estimacion/aportes", findings);
  detectCycles(taskIds, taskEdges, "CICLO_TAREAS", "docs/estimacion/aportes", findings);

  const blocking = findings.filter((item) => item.level === "error");
  if (blocking.length > 0 || !project) {
    return { valid: false, findings, activeContributions: [], supersededContributions: [], consolidated: null };
  }

  active = topologicalContributions(active);
  const superseded = contributions
    .filter((item) => supersededBy.has(item.contributionId))
    .sort((a, b) => a.contributionId.localeCompare(b.contributionId));
  const rosterPeople = roster.people.map(({ email: _email, ...person }) => person);
  const core = {
    schemaVersion: SCHEMA_VERSION,
    project,
    roster: { schemaVersion: SCHEMA_VERSION, people: rosterPeople },
    contributions: active.map((item) => ({
      contributionId: item.contributionId,
      revision: item.revision,
      source: item.source,
      path: item.path,
    })),
    units: active.map((item) => ({
      id: item.deliverable.id,
      title: item.deliverable.title,
      scope: item.deliverable.scope,
      doneCriteria: item.deliverable.doneCriteria,
      responsible: item.tasks[0]?.responsible ?? null,
      roles: [...new Set(item.tasks.flatMap((task) => task.roles))].sort((a, b) => a.localeCompare(b)),
      dependsOn: item.dependsOn,
      confidence: item.confidence,
      assumptions: item.assumptions,
      exclusions: item.exclusions,
      risks: item.risks,
      tasks: item.tasks,
    })),
  };
  const inputSha256 = canonicalSha256(core);
  return {
    valid: true,
    findings,
    activeContributions: active.map((item) => item.contributionId),
    supersededContributions: superseded.map((item) => item.contributionId),
    consolidated: { ...core, inputSha256 },
  };
}

async function readJson(path) {
  try {
    const text = await readFile(path, "utf8");
    return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`JSON invalido en ${path}: ${error.message}`);
    throw error;
  }
}

export async function loadEstimationDirectory(directory) {
  const root = resolve(directory);
  const projectPath = resolve(root, "project-config.json");
  const rosterPath = resolve(root, "roster.json");
  const contributionsDir = resolve(root, "aportes");
  const entries = (await readdir(contributionsDir, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".json"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
  if (entries.length === 0) throw new Error(`No hay aportes JSON en ${contributionsDir}.`);
  return {
    root,
    projectConfig: { path: relative(process.cwd(), projectPath).replaceAll("\\", "/"), data: await readJson(projectPath) },
    roster: { path: relative(process.cwd(), rosterPath).replaceAll("\\", "/"), data: await readJson(rosterPath) },
    contributions: await Promise.all(entries.map(async (name) => {
      const path = resolve(contributionsDir, name);
      return { path: relative(process.cwd(), path).replaceAll("\\", "/"), data: await readJson(path) };
    })),
  };
}

async function atomicWrite(path, content) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.tmp-${process.pid}`;
  await writeFile(temporary, content, "utf8");
  await rename(temporary, path);
}

function ensureInsideProject(path, projectRoot) {
  const absolute = isAbsolute(path) ? resolve(path) : resolve(projectRoot, path);
  const rel = relative(projectRoot, absolute);
  if (rel.startsWith("..") || isAbsolute(rel)) throw new Error(`La salida debe quedar dentro del proyecto: ${path}`);
  return absolute;
}

function markdownSummary(consolidated) {
  const lines = [
    `# Resumen consolidado de estimacion — ${consolidated.project.code}`,
    "",
    `- Proyecto: ${consolidated.project.name}`,
    `- Clasificacion: ${consolidated.project.clasificacion}`,
    `- Hash de insumos: \`${consolidated.inputSha256}\``,
    `- Aportes activos: ${consolidated.contributions.length}`,
    `- Entregables: ${consolidated.units.length}`,
    `- HH totales: ${consolidated.units.reduce((total, unit) => total + unit.tasks.reduce((sum, task) => sum + task.hours, 0), 0)}`,
    "",
    "| Entregable | Responsable | HH | Confianza |",
    "|---|---|---:|---|",
  ];
  for (const unit of consolidated.units) {
    const hours = unit.tasks.reduce((sum, task) => sum + task.hours, 0);
    lines.push(`| ${unit.id} — ${unit.title.replaceAll("|", "\\|")} | ${unit.responsible ?? ""} | ${hours} | ${unit.confidence} |`);
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function parseCli(argv) {
  const [operation, ...rest] = argv;
  const options = { operation, dir: "docs/estimacion", output: null, summary: null, report: null, json: false };
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === "--json") options.json = true;
    else if (["--dir", "--output", "--summary", "--report"].includes(arg)) {
      const value = rest[index + 1];
      if (!value || value.startsWith("--")) throw new Error(`Falta el valor de ${arg}.`);
      options[arg.slice(2)] = value;
      index += 1;
    } else throw new Error(`Opcion desconocida: ${arg}`);
  }
  if (!new Set(["validate", "consolidate"]).has(operation)) {
    throw new Error("Se requiere una operacion: validate o consolidate.");
  }
  if (operation === "validate" && (options.output || options.summary)) {
    throw new Error("validate no admite --output ni --summary.");
  }
  return options;
}

async function pathExists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

export async function runCli(argv, { cwd = process.cwd() } = {}) {
  const options = parseCli(argv);
  const projectRoot = resolve(cwd);
  const estimationRoot = resolve(projectRoot, options.dir);
  if (options.operation === "validate") {
    const contributionsDir = resolve(estimationRoot, "aportes");
    const baselinePath = resolve(estimationRoot, "baseline.json");
    const hasDir = await pathExists(estimationRoot);
    const hasBaseline = await pathExists(baselinePath);
    const hasContribsDir = await pathExists(contributionsDir);
    const contribEntries = hasContribsDir
      ? (await readdir(contributionsDir, { withFileTypes: true }))
          .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".json"))
      : [];

    if (!hasDir || (!hasBaseline && contribEntries.length === 0)) {
      const report = {
        operation: options.operation,
        status: "skipped",
        inputs: [],
        activeContributions: [],
        supersededContributions: [],
        findings: [],
        inputSha256: null,
      };
      if (options.report) {
        const reportPath = ensureInsideProject(options.report, projectRoot);
        await atomicWrite(reportPath, canonicalJson(report));
      }
      const stdout = options.json
        ? canonicalJson(report)
        : "Sin aportes ni baseline; validacion de estimacion omitida.\n";
      return { exitCode: 0, stdout, report };
    }

    if (hasBaseline && contribEntries.length === 0) {
      const relBaseline = relative(projectRoot, baselinePath).replaceAll("\\", "/");
      const warning = {
        code: "SIN_APORTES_CON_BASELINE",
        level: "warning",
        path: relBaseline,
        detail: "Existe baseline.json pero no hay aportes JSON en aportes/; validacion aprobada con advertencia.",
      };
      const report = {
        operation: options.operation,
        status: "ok",
        inputs: [],
        activeContributions: [],
        supersededContributions: [],
        findings: [warning],
        inputSha256: null,
      };
      if (options.report) {
        const reportPath = ensureInsideProject(options.report, projectRoot);
        await atomicWrite(reportPath, canonicalJson(report));
      }
      const stdout = options.json
        ? canonicalJson(report)
        : `[AVISO] ${warning.detail}\n`;
      return { exitCode: 0, stdout, report };
    }
  }
  const loaded = await loadEstimationDirectory(estimationRoot);
  const result = validateAndConsolidate(loaded);
  const report = {
    operation: options.operation,
    status: result.valid ? "ok" : "blocked",
    inputs: loaded.contributions.map((item) => item.path),
    activeContributions: result.activeContributions,
    supersededContributions: result.supersededContributions,
    findings: result.findings,
    inputSha256: result.consolidated?.inputSha256 ?? null,
  };
  if (options.operation === "consolidate" && result.valid) {
    const code = result.consolidated.project.code;
    const output = ensureInsideProject(options.output ?? `.intelix/outputs/estimacion/ENTRADA-CONSOLIDADA-${code}.json`, projectRoot);
    const summary = ensureInsideProject(options.summary ?? `.intelix/outputs/estimacion/RESUMEN-CONSOLIDADO-${code}.md`, projectRoot);
    await atomicWrite(output, canonicalJson(result.consolidated));
    await atomicWrite(summary, markdownSummary(result.consolidated));
    report.outputPath = relative(projectRoot, output).replaceAll("\\", "/");
    report.summaryPath = relative(projectRoot, summary).replaceAll("\\", "/");
  }
  if (options.report) {
    const reportPath = ensureInsideProject(options.report, projectRoot);
    await atomicWrite(reportPath, canonicalJson(report));
  }
  const serialized = options.json ? canonicalJson(report) : result.valid
    ? `${options.operation === "validate" ? "Aportes validos" : `Consolidacion generada: ${report.outputPath}`}\n`
    : `${result.findings.map((item) => `[${item.code}] ${item.path}: ${item.detail}`).join("\n")}\n`;
  return { exitCode: result.valid ? 0 : 1, stdout: serialized, report };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  runCli(process.argv.slice(2))
    .then(({ exitCode, stdout }) => {
      process.stdout.write(stdout);
      process.exitCode = exitCode;
    })
    .catch((error) => {
      process.stderr.write(`ERROR: ${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    });
}
