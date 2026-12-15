#!/usr/bin/env node
/*
 * prepare-commit-msg.cjs
 *
 * Pre-rellena el mensaje de commit con el ID jerarquico deducido del nombre
 * de la rama. Nunca bloquea el commit.
 */

'use strict';

const fs = require('fs');
const { execFileSync } = require('child_process');

const TIPO_COMMIT_POR_RAMA = {
  feature: 'feat',
  bugfix: 'fix',
  hotfix: 'fix',
  release: 'chore',
};

const RAMAS_PERMANENTES = new Set(['master', 'qa', 'develop', 'main']);

function mensajeYaTieneTexto(contenido) {
  return contenido
    .split(/\r?\n/)
    .some((linea) => linea.trim() && !linea.trim().startsWith('#'));
}

function ramaActiva() {
  try {
    return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      encoding: 'utf8',
    }).trim();
  } catch (e) {
    return '';
  }
}

function extraerDeRama(rama) {
  if (!rama || RAMAS_PERMANENTES.has(rama)) return { tipoRama: null, id: null };

  const m = rama.match(/^(feature|bugfix|hotfix|release)\/(.+)$/);
  if (!m) return { tipoRama: null, id: null };

  const tipoRama = m[1];
  const resto = m[2];
  const jer = resto.match(/^([A-Za-z]{2,5}-\d{3}(?:-\d{3})?)/);
  if (jer) return { tipoRama, id: jer[1].toUpperCase() };

  const tic = resto.match(/^([A-Za-z]+-\d+|\d+)/);
  if (tic) return { tipoRama, id: tic[1].toUpperCase() };

  return { tipoRama, id: null };
}

function main() {
  const archivoMsg = process.argv[2];
  if (!archivoMsg) return 0;

  let contenido = '';
  try {
    contenido = fs.readFileSync(archivoMsg, 'utf8');
  } catch (e) {
    return 0;
  }

  if (mensajeYaTieneTexto(contenido)) return 0;

  const rama = ramaActiva();
  const { tipoRama, id } = extraerDeRama(rama);
  const tipoCommit = TIPO_COMMIT_POR_RAMA[tipoRama] || 'feat';
  const prefijo = id ? `${tipoCommit}(${id}): ` : `${tipoCommit}(<ID>): `;
  const ayuda = id
    ? `# ID jerárquico "${id}" tomado de la rama "${rama}". Completa la descripción.\n`
    : `# No se detectó ID en la rama "${rama}". Reemplaza <ID> por el ID jerárquico (ej. PAR-002-014) o quítalo.\n`;

  try {
    fs.writeFileSync(archivoMsg, `${prefijo}\n${ayuda}${contenido}`, 'utf8');
  } catch (e) {
    // Degradacion elegante: el hook nunca bloquea el commit.
  }
  return 0;
}

process.exit(main());
