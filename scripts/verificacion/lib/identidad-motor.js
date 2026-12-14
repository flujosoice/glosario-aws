// lib/identidad-motor.js — identidad verificable del motor de certificacion y de la plantilla
// con que se construyo el proyecto auditado.
//
// Separa dos preguntas que el informe responde por separado:
//   1. Con que estandares se evaluo: el motor que corrio (version, commit, fecha, huella y si es
//      una version publicada).
//   2. Como se construyo el proyecto auditado: si tiene lock de intelix-cli y con que version.
// Ninguna interviene en la puntuacion, el dictamen ni el codigo de salida.
//
// Una sola implementacion de la huella y del criterio de publicacion: la usan el motor al
// ejecutar y el build del CLI (scripts/write-template-metadata.mjs), asi los datos del lock y los
// de la ejecucion son comparables. No consulta la red. Es tolerante a fallos: lo que no se puede
// determinar queda en null y la certificacion continua; nunca se inventa un valor.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

// Contenido que define al motor: codigo, datos y el catalogo de ejemplos. El README se excluye
// porque es documentacion y el CLI puede reemplazar marcadores en los .md al copiarlos.
const EXTENSIONES = new Set(['.js', '.json', '.md'])
const EXCLUIDOS = new Set(['README.md'])
const DIRS_IGNORADOS = new Set(['node_modules', '__pycache__'])
const LONGITUD_COMMIT = 7
const NOMBRE_PAQUETE_PLANTILLA = '@intelix/intelix-cli'
const RUTA_MOTOR_EN_PLANTILLA = ['templates', 'scripts', 'verificacion']

/** Estados de publicacion del motor que genero el informe. */
export const PUBLICACION = Object.freeze({
  PUBLICADA: 'publicada', // tag vX.Y.Z igual a la version, sin cambios locales
  PRERELEASE: 'prerelease', // tag vX.Y.Z-sufijo (por ejemplo -dev.1), sin cambios locales
  NO_PUBLICADA: 'no-publicada', // ningun tag de la version apunta al commit
  CAMBIOS_LOCALES: 'con-cambios-locales', // el motor difiere de su commit o de su lock
  NO_DETERMINADA: 'no-determinada'
})

function listarArchivos (dir, base = dir, acumulado = []) {
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entrada.name)
    if (entrada.isDirectory()) {
      if (!DIRS_IGNORADOS.has(entrada.name)) listarArchivos(abs, base, acumulado)
    } else if (entrada.isFile() && EXTENSIONES.has(path.extname(entrada.name)) && !EXCLUIDOS.has(entrada.name)) {
      acumulado.push(path.relative(base, abs).split(path.sep).join('/'))
    }
  }
  return acumulado
}

// Orden por codigo de caracter, no por locale: el resultado no depende del equipo.
function comparar (a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

/**
 * SHA-256 del contenido del motor. Normaliza BOM y saltos de linea (CRLF a LF) para que
 * Windows y Linux obtengan la misma huella del mismo contenido.
 */
export function calcularHuellaMotor (dirMotor) {
  const hash = crypto.createHash('sha256')
  for (const rel of listarArchivos(dirMotor).sort(comparar)) {
    const texto = fs.readFileSync(path.join(dirMotor, rel), 'utf8')
      .replace(/^\uFEFF/, '')
      .replace(/\r\n/g, '\n')
    hash.update(rel, 'utf8')
    hash.update('\0', 'utf8')
    hash.update(texto, 'utf8')
    hash.update('\0', 'utf8')
  }
  return hash.digest('hex')
}

function escaparRegex (texto) {
  return String(texto).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Elige, entre los tags que apuntan al commit, el que corresponde a la version del paquete.
 * Prefiere el tag exacto (vX.Y.Z) sobre una pre-release (vX.Y.Z-sufijo). Devuelve '' si no hay.
 */
export function elegirTagPublicacion (version, tags = []) {
  const v = String(version || '').replace(/^v/i, '').trim()
  if (!v) return ''
  const lista = (Array.isArray(tags) ? tags : []).map(t => String(t).trim()).filter(Boolean)
  const exacto = `v${v}`
  if (lista.includes(exacto)) return exacto
  const pre = new RegExp(`^v${escaparRegex(v)}-[0-9A-Za-z][0-9A-Za-z.-]*$`)
  return lista.filter(t => pre.test(t)).sort(comparar)[0] || ''
}

/**
 * Criterio de publicacion: el tag vX.Y.Z en el commit es la version aprobada.
 * Una pre-release (vX.Y.Z-dev.N, -rc.N...) es una version de prueba. Cualquier cambio local
 * anula la publicacion: el motor que corrio no es exactamente el del tag.
 */
export function clasificarPublicacion ({ version, tag, cambiosLocales }) {
  if (cambiosLocales === true) return PUBLICACION.CAMBIOS_LOCALES
  if (!version) return PUBLICACION.NO_DETERMINADA
  const v = String(version).replace(/^v/i, '')
  if (tag === `v${v}`) return PUBLICACION.PUBLICADA
  if (tag && tag.startsWith(`v${v}-`)) return PUBLICACION.PRERELEASE
  return PUBLICACION.NO_PUBLICADA
}

function leerJson (ruta) {
  try {
    return JSON.parse(fs.readFileSync(ruta, 'utf8'))
  } catch {
    return null
  }
}

function textoValido (valor) {
  return typeof valor === 'string' && valor.trim() && valor.trim().toLowerCase() !== 'unknown' ? valor.trim() : null
}

function fechaUtc (valor) {
  const texto = textoValido(valor)
  if (!texto) return null
  const fecha = new Date(texto)
  return Number.isNaN(fecha.getTime()) ? null : fecha.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function git (cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: 5000,
    windowsHide: true
  }).trim()
}

function mismaRuta (a, b) {
  const norm = p => {
    const r = path.resolve(p)
    return process.platform === 'win32' ? r.toLowerCase() : r
  }
  return norm(a) === norm(b)
}

/**
 * Raiz del repositorio de la plantilla si el motor corre desde su fuente
 * (<raiz>/templates/scripts/verificacion de un repo cuyo package.json es intelix-cli).
 * Un motor instalado en un proyecto nunca cumple esta forma.
 */
function raizRepoPlantilla (dirMotor) {
  const raiz = path.resolve(dirMotor, '..', '..', '..')
  if (!mismaRuta(path.join(raiz, ...RUTA_MOTOR_EN_PLANTILLA), dirMotor)) return null
  const paquete = leerJson(path.join(raiz, 'package.json'))
  if (!paquete || paquete.name !== NOMBRE_PAQUETE_PLANTILLA) return null
  try {
    if (!mismaRuta(git(raiz, ['rev-parse', '--show-toplevel']), raiz)) return null
  } catch {
    return null
  }
  return { raiz, version: textoValido(paquete.version) }
}

function base (huella) {
  return {
    esquema: 1,
    origen: 'no-determinado',
    intelixCli: null,
    commit: null,
    publicadoUtc: null,
    rama: null,
    tag: null,
    publicacion: PUBLICACION.NO_DETERMINADA,
    huellaSha256: huella,
    coincideConLock: null,
    arbolModificado: null
  }
}

function desdeLock (lock, huella) {
  const intelixCli = textoValido(lock.cliVersion)
  const commit = textoValido(lock.templateCommit)
  const coincideConLock = textoValido(lock.engineSha256) ? lock.engineSha256 === huella : null
  const arbolModificado = typeof lock.templateWorktreeDirty === 'boolean' ? lock.templateWorktreeDirty : null
  const cambiosLocales = coincideConLock === false || arbolModificado === true
  // Un lock anterior a este campo no permite saber si la version estaba publicada.
  const conoceTag = Object.prototype.hasOwnProperty.call(lock, 'templateReleaseTag')
  const tag = conoceTag ? (textoValido(lock.templateReleaseTag) || null) : null
  let publicacion = clasificarPublicacion({ version: intelixCli, tag, cambiosLocales })
  if (!conoceTag && !cambiosLocales) publicacion = PUBLICACION.NO_DETERMINADA
  return {
    ...base(huella),
    origen: 'template-lock',
    intelixCli,
    commit: commit ? commit.slice(0, LONGITUD_COMMIT) : null,
    publicadoUtc: fechaUtc(lock.templateCommitDate),
    tag,
    publicacion,
    coincideConLock,
    arbolModificado
  }
}

function desdeRepositorio ({ raiz, version }, huella) {
  const rel = RUTA_MOTOR_EN_PLANTILLA.join('/')
  const commit = textoValido(git(raiz, ['rev-parse', 'HEAD']))
  let rama = null
  try { rama = textoValido(git(raiz, ['rev-parse', '--abbrev-ref', 'HEAD'])) } catch {}
  let fecha = null
  try { fecha = git(raiz, ['show', '-s', '--format=%cI', 'HEAD']) } catch {}
  let tags = []
  try { tags = git(raiz, ['tag', '--points-at', 'HEAD']).split(/\r?\n/) } catch {}
  let cambiosLocales = null
  try { cambiosLocales = git(raiz, ['status', '--porcelain', '--untracked-files=all', '--', rel]).length > 0 } catch {}
  const tag = elegirTagPublicacion(version, tags) || null
  return {
    ...base(huella),
    origen: 'repositorio-plantilla',
    intelixCli: version,
    commit: commit ? commit.slice(0, LONGITUD_COMMIT) : null,
    publicadoUtc: fechaUtc(fecha),
    rama: rama === 'HEAD' ? null : rama,
    tag,
    publicacion: cambiosLocales === null && !version
      ? PUBLICACION.NO_DETERMINADA
      : clasificarPublicacion({ version, tag, cambiosLocales }),
    arbolModificado: cambiosLocales
  }
}

/**
 * Identidad del motor que genera el informe, segun donde corre:
 *   - Instalado en un proyecto: lee <proyecto>/.intelix/template-lock.json, junto al motor.
 *   - Fuente de la plantilla (template_base / intelix-cli): version del package.json y commit,
 *     fecha, rama, tag y cambios locales desde Git.
 *   - Copiado a otro lugar: solo la huella calculada.
 * El lock se busca junto al motor, nunca en el proyecto auditado: describe el motor que corrio.
 */
export function leerIdentidadMotor ({ dirMotor } = {}) {
  let huella = null
  try {
    huella = calcularHuellaMotor(dirMotor)
  } catch {
    return base(null)
  }
  try {
    const lock = leerJson(path.resolve(dirMotor, '..', '..', '.intelix', 'template-lock.json'))
    if (lock && typeof lock === 'object') return desdeLock(lock, huella)
    const repo = raizRepoPlantilla(dirMotor)
    if (repo) return desdeRepositorio(repo, huella)
    return { ...base(huella), origen: 'calculado' }
  } catch {
    return { ...base(huella), origen: 'calculado' }
  }
}

/**
 * Plantilla con que se construyo el proyecto auditado, segun su propio lock. Es informativo:
 * un proyecto hecho sin intelix-cli se certifica con las mismas reglas.
 */
export function leerPlantillaProyecto (raizProyecto, motor = null) {
  const vacia = {
    esquema: 1,
    tieneLock: false,
    legible: null,
    intelixCli: null,
    commit: null,
    publicadoUtc: null,
    tag: null,
    mismaVersionQueMotor: null
  }
  try {
    const ruta = path.join(raizProyecto, '.intelix', 'template-lock.json')
    if (!fs.existsSync(ruta)) return vacia
    const lock = leerJson(ruta)
    if (!lock || typeof lock !== 'object') return { ...vacia, tieneLock: true, legible: false }
    const intelixCli = textoValido(lock.cliVersion)
    const commit = textoValido(lock.templateCommit)
    const versionMotor = motor && motor.intelixCli ? String(motor.intelixCli) : null
    return {
      ...vacia,
      tieneLock: true,
      legible: true,
      intelixCli,
      commit: commit ? commit.slice(0, LONGITUD_COMMIT) : null,
      publicadoUtc: fechaUtc(lock.templateCommitDate),
      tag: textoValido(lock.templateReleaseTag),
      mismaVersionQueMotor: intelixCli && versionMotor ? intelixCli === versionMotor : null
    }
  } catch {
    return vacia
  }
}