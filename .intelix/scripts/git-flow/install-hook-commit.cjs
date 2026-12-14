#!/usr/bin/env node
/*
 * install-hook-commit.cjs
 *
 * Instala los hooks Git prepare-commit-msg y commit-msg. El primero pre-rellena
 * el mensaje con el ID de la rama; el segundo exige Seguridad: S1-S8.
 * Ambos conviven en .git/hooks/ y no se usa core.hooksPath.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function repoRoot() {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
    }).trim();
  } catch (e) {
    return path.resolve(__dirname, '..', '..', '..');
  }
}

const ROOT = repoRoot();
const HOOKS_DIR = path.join(ROOT, '.git', 'hooks');
const HOOK_FILE = path.join(HOOKS_DIR, 'prepare-commit-msg');
const SECURITY_HOOK_FILE = path.join(HOOKS_DIR, 'commit-msg');
const LOGICA_REL = '.intelix/scripts/git-flow/prepare-commit-msg.cjs';
const SEGURIDAD_LOGICA_REL = '.intelix/scripts/git-flow/commit-msg-security.sh';

const hookContent = `#!/bin/sh
# prepare-commit-msg — pre-rellena el mensaje con el ID jerarquico de la rama.
# Instalado por: node .intelix/scripts/git-flow/install-hook-commit.cjs
# Logica versionada en: ${LOGICA_REL}
REPO_ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
command -v node >/dev/null 2>&1 || exit 0
node "$REPO_ROOT/${LOGICA_REL}" "$1" "$2" "$3" 2>/dev/null || exit 0
`;

const securityHookContent = `#!/bin/sh
# commit-msg — declaracion obligatoria de Seguridad de Intelix.
# Instalado por: node .intelix/scripts/git-flow/install-hook-commit.cjs
# Logica versionada en: ${SEGURIDAD_LOGICA_REL}
REPO_ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
command -v sh >/dev/null 2>&1 || exit 0
sh "$REPO_ROOT/${SEGURIDAD_LOGICA_REL}" "$1"
`;

function avisarSiHookEsDistinto(file, rel, nombre) {
  if (!fs.existsSync(file)) return;
  const actual = fs.readFileSync(file, 'utf8');
  if (!actual.includes(rel)) {
    console.error(`AVISO: ya existe un hook ${nombre} distinto. Se sobrescribe.`);
    console.error(`  Respáldalo si lo necesitas: .git/hooks/${path.basename(file)}`);
  }
}

function main() {
  if (!fs.existsSync(path.join(ROOT, '.git'))) {
    console.error('ERROR: no se encontró .git en ' + ROOT + '. ¿Es un clon git?');
    return 1;
  }
  if (!fs.existsSync(HOOKS_DIR)) fs.mkdirSync(HOOKS_DIR, { recursive: true });

  for (const rel of [LOGICA_REL, SEGURIDAD_LOGICA_REL]) {
    if (!fs.existsSync(path.join(ROOT, rel))) {
      console.error('AVISO: no se encontró ' + rel + '. Haz git pull para traerlo.');
    }
  }

  avisarSiHookEsDistinto(HOOK_FILE, LOGICA_REL, 'prepare-commit-msg');
  avisarSiHookEsDistinto(SECURITY_HOOK_FILE, SEGURIDAD_LOGICA_REL, 'commit-msg');

  fs.writeFileSync(HOOK_FILE, hookContent, { mode: 0o755 });
  fs.writeFileSync(SECURITY_HOOK_FILE, securityHookContent, { mode: 0o755 });

  console.log('');
  console.log('  Hooks prepare-commit-msg y commit-msg instalados.');
  console.log('  commit-msg exige la linea Seguridad: S1-S8.');
  console.log('  Ambos hooks viven en .git/hooks/; no se usa core.hooksPath.');
  console.log('');
  return 0;
}

process.exit(main());
