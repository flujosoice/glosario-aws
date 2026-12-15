// lib/secretos-ia.js — deteccion de Secretos del Canal_IA. Solo lectura; no ejecuta codigo
// del repositorio auditado (el resolvedor se carga solo junto al motor, ver AD-4).

import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { IGNORAR_DIRS, EXT_TEXTO, listarArchivos, leerTextoSeguro } from './fs-scan.js'

/** @typedef {'jwt'|'connection-string'|'curl-credenciales'|'log-crudo'} TipoSecreto */
/** @typedef {'R1.a'|'R1.b'|'R1.c'} SubcontrolIA */
/**
 * @typedef {Object} HallazgoSecretoIA
 * @property {string} archivo        ruta relativa normalizada con '/'
 * @property {number} linea          1-indexed (primera linea del comando en cURL multilinea)
 * @property {TipoSecreto} tipo
 * @property {SubcontrolIA} subcontrol
 * @property {string} evidencia      "archivo:linea (tipo) <SECRETO:tipo>"; nunca el valor
 */
/**
 * @typedef {Object} OpcionesDeteccion
 * @property {TipoSecreto[]} [tipos] tipos a evaluar; por defecto todos
 */

// Formato propio del enmascarado; se reconoce para que la funcion sea idempotente
const PAT_MASCARA = /^<SECRETO:[a-z-]+>$/

// Normaliza una ruta relativa: separador '/', sin './' ni '/' iniciales
function normalizarRuta (archivoRel) {
  return String(archivoRel || '').replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '')
}

/** Devuelve siempre `<SECRETO:tipo>`; si recibe ya ese formato lo devuelve igual. */
export function enmascararSecreto (valor, tipo) {
  if (typeof valor === 'string' && PAT_MASCARA.test(valor)) return valor
  // Nunca se incluye fragmento, prefijo ni longitud del valor
  return `<SECRETO:${tipo}>`
}

// Un segmento de ruta que representa un shard de audit (audit.md, audit/, audit-2026.md, ...)
const PAT_SEGMENTO_AUDIT = /^audit(?:$|[-_.])/i

// Raices de registros AI-DLC: v1 `aidlc-docs/`, v2 `aidlc/spaces/`
function esRegistroAidlc (ruta) {
  return ruta.startsWith('aidlc-docs/') || ruta.startsWith('aidlc/spaces/')
}

/** 'R1.b' Artefacto_Entrada_Humana; 'R1.c' Artefacto_Producido_Agente; 'R1.a' fuera del alcance del Canal_IA. */
export function clasificarOrigen (archivoRel) {
  const ruta = normalizarRuta(archivoRel)
  const segmentos = ruta.split('/')
  const nombre = segmentos[segmentos.length - 1] || ''

  // Entrada humana: prompts y material de discovery pegado por el tecnico
  if (ruta.startsWith('.aidlc/audit/')) return 'R1.b'
  if (ruta.startsWith('Product-Definition/')) return 'R1.b'
  if (/HANDOFF_PROMPT/i.test(nombre)) return 'R1.b'
  if (esRegistroAidlc(ruta) && segmentos.slice(1).some(s => PAT_SEGMENTO_AUDIT.test(s))) return 'R1.b'

  // Producido por el agente: registros AI-DLC (incluye tracking) del layout v1/v2
  if (esRegistroAidlc(ruta)) return 'R1.c'

  // Fuera del alcance AI-DLC: codigo y configuracion (solo lo usa el Linter_Incremental)
  return 'R1.a'
}

// Prefijos de Artefacto_Administrado_Intelix (ver skillsDir de src/agents.ts y MANAGED_OVERLAYS)
const PREFIJOS_ADMINISTRADOS = [
  'docs/estandares/',
  // carpetas de skills de agentes
  '.claude/skills/', '.agents/skills/', '.github/skills/', '.cursor/skills/',
  '.kiro/skills/', '.aidlc/skills/',
  // Overlay_Reglas_Agente
  '.kiro/steering/', '.cursor/rules/', '.agents/rules/',
  // motor de certificacion
  'scripts/verificacion/'
]

/** True si la ruta pertenece a un Artefacto_Administrado_Intelix. */
export function esAdministrado (archivoRel) {
  const ruta = normalizarRuta(archivoRel)
  return PREFIJOS_ADMINISTRADOS.some(p => ruta.startsWith(p))
}

// ---------------------------------------------------------------------------
// Exclusiones (Req 7.10-7.15). Paridad estricta con validate_discovery_gate.py
// (`_es_excluido` y auxiliares). Las regex JS sin flag `u` ya tienen \w ASCII.
// ---------------------------------------------------------------------------

// Base: PAT_PLACEHOLDER de verificadores/seguridad.js (marcadores, placeholders y env)
const PAT_PLACEHOLDER = /(<[^>]+>|example|placeholder|cambiar|changeme|xxx+|\*\*\*|process\.env|os\.environ|\$\{)/i

// Ampliaciones propias del detector (mismo contenido que SECRET_EXCLUSION_HINTS de Gate_0)
const EXCLUSION_HINTS = {
  // marcadores de plantilla: subcadenas
  marcadores: ['{{AIDLC_', '{{'],
  // variables de entorno: prefijo `$VAR` / `${VAR}`; `%VAR%` se valida con PAT_ENV_WINDOWS
  env: ['$'],
  // anotaciones de tipo y literales no secretos (exactos, case-insensitive, con o sin ?/|)
  literales: ['string', 'number', 'boolean', 'null', 'undefined', 'true', 'false'],
  // referencias a almacenes de secretos o parametros: prefijos
  almacenes: ['arn:', '{{resolve:', '!Ref', '!Sub', '!GetAtt', 'ssm:', 'secretsmanager:']
}

const PAT_ENV_WINDOWS = /^%[A-Za-z_][A-Za-z0-9_]*%$/

// Referencias de codigo (a)-(e), solo para log-crudo
const PAT_REF_A_RUTA = /^[A-Za-z_$][\w$]*(?:\.[\w$]+)+$/
const PAT_REF_E_IDENT = /^[A-Za-z_][A-Za-z_]*$/
const PAT_REF_C_PREFIJO = /^(?:await|new) /
const REF_D_OPERADORES = [' + ', ' ? ', ' && ', ' || ']

const MIN_LONGITUD_SECRETO = 8

// Equivalente a Python `valor.strip().strip("\"'")`
function limpiarValor (valor) {
  return String(valor ?? '').trim().replace(/^["']+|["']+$/g, '')
}

function esLiteral (valor) {
  // Python: p.strip().rstrip("?").strip()
  const partes = valor.toLowerCase().split('|').map(p => p.trim().replace(/\?+$/, '').trim())
  return partes.every(p => EXCLUSION_HINTS.literales.includes(p)) && partes.some(p => p.length > 0)
}

function esMarcadorOEnv (valor) {
  if (PAT_PLACEHOLDER.test(valor)) return true
  if (EXCLUSION_HINTS.marcadores.some(h => valor.includes(h))) return true
  if (EXCLUSION_HINTS.env.some(h => valor.startsWith(h))) return true
  return PAT_ENV_WINDOWS.test(valor)
}

function esAlmacen (valor) {
  return EXCLUSION_HINTS.almacenes.some(h => valor.startsWith(h))
}

// `valor` es el token capturado (sin espacios); `expresion` es el resto de la linea desde el
// inicio del valor, necesario para (c) y (d), que involucran espacios.
function esReferenciaCodigo (valor, expresion) {
  const expr = String(expresion ?? valor).trim()
  if (PAT_REF_A_RUTA.test(valor)) return true // (a) ruta con al menos un punto
  if (valor.includes('(') || valor.includes('[')) return true // (b) llamada o corchetes
  if (PAT_REF_C_PREFIJO.test(expr)) return true // (c) await / new
  if (REF_D_OPERADORES.some(op => expr.includes(op))) return true // (d) operador con espacios
  return PAT_REF_E_IDENT.test(valor) // (e) identificador sin digitos
}

/** True si la ruta es `*.example` (case-insensitive; cubre `.env.example`). */
export function esRutaExample (archivoRel) {
  return normalizarRuta(archivoRel).toLowerCase().endsWith('.example')
}

/** True si el valor cae en alguna exclusion (marcador, env, literal/tipo, referencia a almacen;
 *  referencia de codigo (a)-(e) y < 8 caracteres solo para log-crudo) o la ruta es *.example.
 *  Un valor log-crudo de 8+ caracteres con digito o simbolo que no cae en ninguna exclusion
 *  devuelve false y se reporta (Req 7.12).
 *  Orden: literales, marcadores/env, almacenes, longitud (log-crudo), referencias (log-crudo).
 *  La longitud minima aplica solo al valor de una asignacion (log-crudo, Req 7.14). */
export function esExcluido (valor, archivoRel, tipo, expresion) {
  if (archivoRel && esRutaExample(archivoRel)) return true
  const v = limpiarValor(valor)
  if (!v) return true
  if (esLiteral(v)) return true
  if (esMarcadorOEnv(v)) return true
  if (esAlmacen(v)) return true
  if (tipo === 'log-crudo' && v.length < MIN_LONGITUD_SECRETO) return true
  if (tipo === 'log-crudo' && esReferenciaCodigo(v, expresion)) return true
  return false
}

// ---------------------------------------------------------------------------
// Patrones (Req 7.5-7.9). Paridad estricta con SECRET_PATTERNS de validate_discovery_gate.py.
// `\s` se expresa como clase ASCII explicita (S) para igualar la semantica re.ASCII de Python
// (en JS `\s` tambien cubre espacios Unicode).
// ---------------------------------------------------------------------------

/** @type {TipoSecreto[]} */
const TIPOS_SECRETO = ['jwt', 'connection-string', 'curl-credenciales', 'log-crudo']

const S = '[ \\t\\n\\r\\f\\v]'
const NS = '[^ \\t\\n\\r\\f\\v]'
const ESQUEMAS_URI = '(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\\+srv)?|redis|rediss|amqps?|mssql|sqlserver|oracle)'

// Cada patron captura el valor en el grupo 1; flag `g` para matchAll
const SECRET_PATTERNS = {
  // JWT: case-sensitive; el valor capturado es el token completo
  jwt: [
    /(eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})/g
  ],
  // URI con credenciales (valor = contrasena) y URI usuario@host (valor = usuario)
  'connection-string': [
    new RegExp(`\\b${ESQUEMAS_URI}://[^ \\t\\n\\r\\f\\v:@/]+:([^ \\t\\n\\r\\f\\v@/]+)@[^ \\t\\n\\r\\f\\v/"'<>]+`, 'gi'),
    new RegExp(`\\b${ESQUEMAS_URI}://([^ \\t\\n\\r\\f\\v:@/]+)@[^ \\t\\n\\r\\f\\v/"'<>]+`, 'gi')
  ],
  // cURL: se evalua sobre el comando logico (lineas unidas por continuacion `\`)
  'curl-credenciales': [
    new RegExp(`-H${S}*["']?Authorization:${S}*(?:Bearer|Basic)${S}+(${NS}+)`, 'gi'),
    new RegExp(`(?:-u|--user)${S}+(${NS}+:${NS}+)`, 'gi'),
    new RegExp(`x-api-key:${S}*(${NS}+)`, 'gi'),
    new RegExp(`[?&](?:token|access_token|api_key|apikey)=([^&${' \\t\\n\\r\\f\\v'}]+)`, 'gi')
  ],
  // Asignacion sin comillas; cubre claves camelCase terminadas en Password/Token/Secret
  'log-crudo': [
    new RegExp(`\\b(?:[A-Za-z0-9_]*(?:password|passwd|token|secret)|api[_-]?key)${S}*[:=]${S}*([^ \\t\\n\\r\\f\\v"',;]+)`, 'dgi')
  ]
}

const RE_CURL = /\bcurl\b/i
const RE_KV_HOST_USER = new RegExp(`(?:Host|Server)${S}*=|(?:User Id|Username|user)${S}*=`, 'i')
const RE_KV_PASSWORD = new RegExp(`Password${S}*=${S}*([^; \\t\\n\\r\\f\\v]+)`, 'gi')

// True si algun match de los patrones tiene un valor capturado no excluido (basta uno)
function primerValorNoExcluido (patrones, linea, tipo) {
  for (const pat of patrones) {
    for (const m of linea.matchAll(pat)) {
      const valor = m[1]
      // `expresion` = resto de la linea desde el inicio del grupo 1 (solo log-crudo; flag `d`)
      const expresion = tipo === 'log-crudo' ? linea.slice(m.indices[1][0]) : undefined
      if (!esExcluido(valor, null, tipo, expresion)) return true
    }
  }
  return false
}

// Une lineas cuyo rstrip termina en `\` en un comando logico; devuelve [lineaInicio, texto]
function comandosLogicos (lineas) {
  const comandos = []
  let i = 0
  while (i < lineas.length) {
    const inicio = i
    const partes = [lineas[i]]
    while (partes[partes.length - 1].trimEnd().endsWith('\\') && i + 1 < lineas.length) {
      partes[partes.length - 1] = partes[partes.length - 1].trimEnd().slice(0, -1)
      i += 1
      partes.push(lineas[i])
    }
    comandos.push([inicio + 1, partes.join(' ')])
    i += 1
  }
  return comandos
}

/** Pura y determinista; hallazgos ordenados por linea. `opciones.tipos` restringe los patrones.
 *  @param {string} texto
 *  @param {string} archivoRel
 *  @param {SubcontrolIA} subcontrol
 *  @param {OpcionesDeteccion} [opciones]
 *  @returns {HallazgoSecretoIA[]} */
export function detectarSecretosIA (texto, archivoRel, subcontrol, opciones = {}) {
  const archivo = normalizarRuta(archivoRel)
  if (esRutaExample(archivo)) return []

  const activos = new Set(Array.isArray(opciones.tipos) ? opciones.tipos : TIPOS_SECRETO)
  const lineas = String(texto ?? '').split(/\r?\n/)
  /** @type {Map<string, [number, TipoSecreto]>} clave "linea|tipo": a lo sumo uno por par */
  const encontrados = new Map()
  const agregar = (linea, tipo) => encontrados.set(`${linea}|${tipo}`, [linea, tipo])

  lineas.forEach((linea, i) => {
    const idx = i + 1
    if (activos.has('jwt') && primerValorNoExcluido(SECRET_PATTERNS.jwt, linea, 'jwt')) {
      agregar(idx, 'jwt')
    }
    if (activos.has('connection-string')) {
      if (primerValorNoExcluido(SECRET_PATTERNS['connection-string'], linea, 'connection-string')) {
        agregar(idx, 'connection-string')
      } else if (RE_KV_HOST_USER.test(linea) &&
        primerValorNoExcluido([RE_KV_PASSWORD], linea, 'connection-string')) {
        agregar(idx, 'connection-string')
      }
    }
    if (activos.has('log-crudo') && primerValorNoExcluido(SECRET_PATTERNS['log-crudo'], linea, 'log-crudo')) {
      agregar(idx, 'log-crudo')
    }
  })

  if (activos.has('curl-credenciales')) {
    for (const [inicio, comando] of comandosLogicos(lineas)) {
      if (RE_CURL.test(comando) &&
        primerValorNoExcluido(SECRET_PATTERNS['curl-credenciales'], comando, 'curl-credenciales')) {
        agregar(inicio, 'curl-credenciales')
      }
    }
  }

  const orden = new Map(TIPOS_SECRETO.map((t, n) => [t, n]))
  return [...encontrados.values()]
    .sort((a, b) => a[0] - b[0] || orden.get(a[1]) - orden.get(b[1]))
    .map(([linea, tipo]) => ({
      archivo,
      linea,
      tipo,
      subcontrol,
      evidencia: `${archivo}:${linea} (${tipo}) ${enmascararSecreto('', tipo)}`
    }))
}

// ---------------------------------------------------------------------------
// Alcance del escaneo del motor (AD-4, Req 7.1-7.4)
// ---------------------------------------------------------------------------

/**
 * @typedef {Object} LayoutAlcance
 * @property {string|null} [docsRoot]    raiz de registros AI-DLC del layout activo (v1 `aidlc-docs`,
 *                                       v2 `recordDir` bajo `aidlc/spaces/`); relativa o absoluta
 * @property {string|null} [trackingDir] directorio de tracking del layout; relativo o absoluto
 * @property {string} [projectRoot]      raiz absoluta, para relativizar rutas absolutas del resolvedor
 */

// Prefijos siempre en alcance, con o sin layout resuelto
const PREFIJOS_ALCANCE_FIJOS = ['Product-Definition/', '.aidlc/audit/']

// Convierte una ruta del layout (absoluta, como la devuelve aidlc-paths.cjs, o relativa) en un
// prefijo relativo normalizado terminado en '/'. Devuelve null si cae fuera de projectRoot.
function prefijoLayout (ruta, projectRoot) {
  if (!ruta) return null
  let rel = String(ruta)
  if (path.isAbsolute(rel)) {
    if (!projectRoot) return null
    rel = path.relative(projectRoot, rel)
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null
  }
  rel = normalizarRuta(rel).replace(/\/+$/, '')
  return rel ? `${rel}/` : null
}

function enDirIgnorado (ruta) {
  return ruta.split('/').slice(0, -1).some(seg => IGNORAR_DIRS.has(seg))
}

/** Filtra rutas al alcance de AD-4 (pura sobre la lista de rutas + layout resuelto).
 *  Conserva Product-Definition/, docsRoot (incluye sus shards de audit), .aidlc/audit/ y
 *  trackingDir; descarta administrados e IGNORAR_DIRS. `layout` null = solo prefijos fijos.
 *  @param {string[]} archivosRel
 *  @param {LayoutAlcance|null} layout
 *  @returns {string[]} rutas normalizadas con '/', ordenadas */
export function seleccionarAlcance (archivosRel, layout) {
  const prefijos = [...PREFIJOS_ALCANCE_FIJOS]
  if (layout) {
    for (const r of [layout.docsRoot, layout.trackingDir]) {
      const p = prefijoLayout(r, layout.projectRoot)
      if (p) prefijos.push(p)
    }
  }
  const vistos = new Set()
  for (const a of archivosRel || []) {
    const ruta = normalizarRuta(a)
    if (!ruta || vistos.has(ruta)) continue
    if (!prefijos.some(p => ruta.startsWith(p))) continue
    if (esAdministrado(ruta) || enDirIgnorado(ruta)) continue
    vistos.add(ruta)
  }
  return [...vistos].sort()
}

// Resolvedor compartido: SOLO la copia distribuida junto al motor. Nunca se construye una ruta
// de carga a partir de `raiz`: cargar codigo del repositorio auditado romperia "no ejecuta codigo".
// lib/ -> verificacion/ -> scripts/ -> raiz de la instalacion del motor
const RESOLVEDOR_URL = new URL('../../../.intelix/scripts/aidlc-paths.cjs', import.meta.url)

let resolvedorCache // undefined = sin intentar; null = ausente o no cargable
function cargarResolvedor () {
  if (resolvedorCache !== undefined) return resolvedorCache
  const ruta = fileURLToPath(RESOLVEDOR_URL)
  try {
    resolvedorCache = existsSync(ruta) ? createRequire(import.meta.url)(ruta) : null
  } catch {
    resolvedorCache = null
  }
  if (resolvedorCache && typeof resolvedorCache.resolveLayout !== 'function') resolvedorCache = null
  return resolvedorCache
}

const NOTA_RESOLVEDOR_AUSENTE = 'Nota: resolvedor de rutas AI-DLC no disponible junto al motor; se asume layout v1 (aidlc-docs/).'
const NOTA_LAYOUT_AMBIGUO = 'Nota: layout AI-DLC ambiguo; se escanearon solo Product-Definition/ y .aidlc/audit/.'
const NOTA_LAYOUT_ERROR = 'Nota: no se pudo resolver el layout AI-DLC; se escanearon solo Product-Definition/ y .aidlc/audit/.'

/** Resuelve layout con el resolvedor junto al motor, selecciona alcance y escanea con leerTextoSeguro.
 *  Fail-soft: archivos ilegibles o sensibles se omiten; errores del resolvedor generan nota.
 *  @param {string} raiz
 *  @returns {{ hallazgos: HallazgoSecretoIA[], notas: string[] }} */
export function escanearCanalIA (raiz) {
  const notas = []
  const projectRoot = path.resolve(raiz)
  /** @type {LayoutAlcance|null} */
  let layout = null

  const resolvedor = cargarResolvedor()
  if (!resolvedor) {
    layout = { docsRoot: 'aidlc-docs', trackingDir: 'aidlc-docs/tracking' }
    notas.push(NOTA_RESOLVEDOR_AUSENTE)
  } else {
    try {
      // resolveLayout solo LEE archivos de la raiz auditada; devuelve rutas absolutas
      const l = resolvedor.resolveLayout(projectRoot)
      layout = { docsRoot: l.docsRoot, trackingDir: l.trackingDir, projectRoot: l.projectRoot || projectRoot }
    } catch (err) {
      const ambiguo = resolvedor.AidlcLayoutAmbiguityError && err instanceof resolvedor.AidlcLayoutAmbiguityError
      // El mensaje del error no se copia: la nota es un texto fijo sin datos del repositorio
      notas.push(ambiguo ? NOTA_LAYOUT_AMBIGUO : NOTA_LAYOUT_ERROR)
      layout = null
    }
  }

  let archivos = []
  try { archivos = listarArchivos(projectRoot) } catch { archivos = [] }
  const alcance = seleccionarAlcance(archivos, layout)
    .filter(r => EXT_TEXTO.has(path.extname(r).toLowerCase()))

  /** @type {HallazgoSecretoIA[]} */
  const hallazgos = []
  for (const ruta of alcance) {
    const texto = leerTextoSeguro(projectRoot, ruta)
    if (texto == null) continue
    const subcontrol = clasificarOrigen(ruta)
    // Defensivo: el alcance del motor solo admite R1.b/R1.c
    if (subcontrol === 'R1.a') continue
    hallazgos.push(...detectarSecretosIA(texto, ruta, subcontrol))
  }
  hallazgos.sort((a, b) => (a.archivo < b.archivo ? -1 : a.archivo > b.archivo ? 1 : a.linea - b.linea))
  return { hallazgos, notas }
}
