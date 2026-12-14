// lib/linter-incremental.js — linter de seguridad INCREMENTAL INTELIX (Cyber Neo)
//
// Aviso TEMPRANO de seguridad sobre un conjunto reducido de archivos (un diff, un
// commit en preparacion, un MR). Reusa los patrones y el escaneo seguro del motor
// de certificacion (lib/fs-scan.js + verificadores/seguridad.js) para dar feedback
// rapido ANTES de que el codigo llegue a CI.
//
// REGLA INQUEBRANTABLE: este linter NO emite el dictamen de certificacion ni
// recalcula puntuaciones. La fuente de verdad del dictamen (Apto / Con
// observaciones / No apto) sigue siendo el motor (analizador.js), que corre en CI
// y lo interpreta la skill intelix-certificacion. Aqui solo advertimos temprano.
//
// Solo lectura, sin dependencias nuevas (node puro + fs-scan del propio motor). Los avisos incluyen
// R1-R7 y los controles estaticos C4/C4b, C5, C6, C7/C7b, C9, C12, C13 y C14.
//
// Uso directo:
//   node scripts/verificacion/lib/linter-incremental.js <archivo...> [--json] [--staged]
//   git diff --name-only --cached | node scripts/verificacion/lib/linter-incremental.js --staged
//
// Exit codes: 0 = sin hallazgos HARD abiertos; 1 = hay hallazgos HARD (R1/R3/R6/C12).

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { leerTextoSeguro, esArchivoSensible, sanearEvidencia } from './fs-scan.js'
import { detectarSecretosIA, clasificarOrigen, esAdministrado } from './secretos-ia.js'
import { evaluarJwt } from './jwt-integridad.js'

// Tipos del detector del Canal_IA aplicables a codigo fuente: se excluye `log-crudo`
// para no marcar asignaciones legitimas (p. ej. `const token = response.data.token`).
const TIPOS_CODIGO_IA = ['jwt', 'connection-string', 'curl-credenciales']
const RECOMENDACION_CANAL_IA =
  'Retirar el secreto del archivo, rotarlo y seguir el anexo de docs/estandares/seguridad-baseline.md.'

// Patrones alineados con verificadores/seguridad.js (misma semantica R1-R7).
const PAT_SECRETO_ASIGNADO = /(secret|password|passwd|api[_-]?key|token|access[_-]?key|private[_-]?key)\s*[:=]\s*["'][^"'\s<>${}]{8,}["']/i
const PAT_PLACEHOLDER = /(<[^>]+>|example|placeholder|cambiar|changeme|xxx+|\*\*\*|process\.env|os\.environ|\$\{)/i
const PAT_AWS_KEY = /AKIA[0-9A-Z]{16}/
const PAT_CONCAT_SQL = /(SELECT|INSERT|UPDATE|DELETE|WHERE|FROM)\b[^;]*(\+\s*\w+|\$\{|%\s*\(|['"]\s*\+)/i
const PAT_QUERY_BUILDER = /knex|sequelize|typeorm|prisma|sqlalchemy|psycopg2|\.query\(\s*[`'"][^`'"]*\$\d/i
const PAT_AUTH_NONE = /AuthorizationType:\s*NONE/i
const PAT_IAM_WILDCARD = /["']?(Action|Resource)["']?\s*:\s*["']\*["']/i
const PAT_CORS_ABIERTO = /cors\(\s*\{[^}]*origin\s*:\s*true|cors\(\s*\{[^}]*origin\s*:\s*["']\*["']|Access-Control-Allow-Origin["']?\s*[:,]\s*["']\*/i
const PAT_CSP_OFF = /contentSecurityPolicy\s*:\s*false/i
const PAT_LOG_PII = /(console\.(log|info|debug)|print|logger\.\w+)\s*\([^)]*(password|secret|token|salario|costo)/i
const PAT_COOKIE_INSEGURA = /(?:httpOnly|httponly|secure)\s*[:=]\s*false|(?:sameSite|samesite)\s*[:=]\s*["']?none["']?(?![^\n]*(?:secure)\s*[:=]\s*true)/i
const PAT_SESION_CLIENTE = /document\.cookie|(?:local|session)Storage\.(?:setItem|getItem)\(\s*["'][^"']*(session|token|auth|jwt|credential)/i
const PAT_CSP_INSEGURA = /content-security-policy[^\n]*(unsafe-inline|unsafe-eval)|contentSecurityPolicy\s*:\s*false/i
const PAT_XFO_INSEGURO = /x-frame-options["']?\s*[,=:]\s*["']?(?!deny\b|sameorigin\b)[^"';\n]+/i
const PAT_POSTMESSAGE_INSEGURO = /\.postMessage\s*\([^,]+\)|\.postMessage\s*\([^,]+,\s*["']\*["']/i
const PAT_MESSAGE_LISTENER = /addEventListener\s*\(\s*["']message["']/i
const PAT_EXTERNAL_IFRAME = /<iframe\b[^>]*\bsrc\s*=\s*["']https?:\/\/[^"']+["'][^>]*>/i

const EXT_CODIGO = /\.(js|mjs|cjs|ts|tsx|jsx|py)$/i
const EXT_HTML = /\.html?$/i
const EXT_IAC = /\.(json|yaml|yml)$/i

// (id, control, hard_stop) — hard_stop alineado con el baseline R1-R14.
const REGLAS_META = {
  R1: { control: 'Secretos embebidos', hard: true },
  R2: { control: 'SQL sin parametrizar', hard: false },
  R3: { control: 'Endpoint sin autenticacion (AuthorizationType: NONE)', hard: true },
  R4: { control: 'IAM con comodin (Action/Resource: *)', hard: false },
  R6: { control: 'CORS abierto / CSP desactivada', hard: true },
  R7: { control: 'Log de datos sensibles / PII', hard: false },
  C4: { control: 'Cookie de sesion insegura', hard: false },
  C4b: { control: 'Sesion expuesta a JavaScript', hard: false },
  C5: { control: 'Datos sensibles en almacenamiento del cliente', hard: false },
  C6: { control: 'Recurso externo sin SRI', hard: false },
  C7: { control: 'CSP o cabeceras de aislamiento inseguras', hard: false },
  C7b: { control: 'X-Frame-Options inseguro', hard: false },
  C9: { control: 'Renderizado inseguro / DOM-XSS', hard: false },
  C12: { control: 'Integridad JWT / BA-3', hard: true },
  C13: { control: 'Mensajeria entre contextos insegura', hard: false },
  C14: { control: 'Higiene de artefactos', hard: false },
}

function listarDesdeGitStaged (raiz) {
  try {
    const out = execFileSync('git', ['diff', '--name-only', '--cached', '--diff-filter=ACM'], {
      cwd: raiz, encoding: 'utf8'
    })
    return out.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  } catch {
    return []
  }
}

function leerStdin () {
  try {
    const data = fs.readFileSync(0, 'utf8')
    return data.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  } catch {
    return []
  }
}

// Analiza un conjunto de archivos (rutas relativas a raiz) y devuelve hallazgos.
export function lintArchivos (raiz, archivosRel) {
  const hallazgos = []
  const push = (id, archivo, linea, evidencia, recomendacion) => {
    const meta = REGLAS_META[id] || { control: id, hard: false }
    hallazgos.push({
      id,
      control: meta.control,
      hard_stop: meta.hard,
      archivo,
      linea,
      evidencia: sanearEvidencia(evidencia),
      recomendacion,
    })
  }

  for (const rel of archivosRel) {
    const norm = rel.replace(/\\/g, '/')
    // Nunca volcar contenido de archivos sensibles; pero si alertar que existen.
    if (esArchivoSensible(norm)) {
      push('R1', norm, 0, `Archivo sensible en el cambio: ${norm}`,
        'Confirmar que no se versiona (.gitignore) y que no contiene secretos.')
      if (/\/\.env(?:\.(?:prod|production))?$/i.test(norm)) {
        push('C14', norm, 0, `Archivo de entorno versionado en el cambio: ${norm}`,
          'No versionar .env ni credenciales de compilacion; excluir el archivo del artefacto.')
      }
      continue
    }
    const contenido = leerTextoSeguro(raiz, norm)
    if (contenido == null) continue
    const esCodigo = EXT_CODIGO.test(norm)
    const esHtml = EXT_HTML.test(norm)
    const esIac = EXT_IAC.test(norm)
    const esDockerfile = /(^|\/)Dockerfile$/i.test(norm)
    const esExample = /\.env\.example$/i.test(norm) || /example/i.test(norm)
    const lineas = contenido.split(/\r?\n/)

    // R1 — secretos embebidos (por linea; ignora .example y placeholders)
    const lineasR1 = new Set()
    if (!esExample) {
      for (let i = 0; i < lineas.length; i++) {
        const ln = lineas[i]
        if (PAT_AWS_KEY.test(ln)) {
          push('R1', norm, i + 1, `${norm}:${i + 1} posible AWS key`,
            'Mover a Secrets Manager/SSM; rotar la clave si fue expuesta.')
          lineasR1.add(i + 1)
        } else if (PAT_SECRETO_ASIGNADO.test(ln) && !PAT_PLACEHOLDER.test(ln)) {
          push('R1', norm, i + 1, `${norm}:${i + 1}`,
            'No embeber secretos; usar variables de entorno / Secrets Manager.')
          lineasR1.add(i + 1)
        }
      }
    }

    // R1 — patrones del Canal_IA (JWT, cadena de conexion, cURL con credenciales,
    // log crudo). Omite administrados; *.example ya devuelve [] en el detector.
    // La evidencia sale enmascarada (<SECRETO:tipo>) y nunca incluye el valor.
    if (!esAdministrado(norm)) {
      const opciones = esCodigo ? { tipos: TIPOS_CODIGO_IA } : {}
      for (const h of detectarSecretosIA(contenido, norm, clasificarOrigen(norm), opciones)) {
        if (lineasR1.has(h.linea)) continue
        lineasR1.add(h.linea)
        push('R1', norm, h.linea, `${h.subcontrol} ${h.evidencia}`, RECOMENDACION_CANAL_IA)
      }
    }

    if (esCodigo) {
      // R2 — concatenacion SQL (si no se ve query builder en el mismo archivo)
      if (PAT_CONCAT_SQL.test(contenido) && !PAT_QUERY_BUILDER.test(contenido)) {
        push('R2', norm, 0, `Posible concatenacion de SQL en ${norm}`,
          'Usar consultas parametrizadas o query builder; nunca concatenar entrada.')
      }
      // R6 — CORS abierto / CSP off
      if (PAT_CORS_ABIERTO.test(contenido)) {
        push('R6', norm, 0, `CORS abierto en ${norm}`,
          'CORS por lista de dominios; jamas reflejar cualquiera con credentials.')
      }
      if (PAT_CSP_OFF.test(contenido)) {
        push('R6', norm, 0, `CSP desactivada en ${norm}`,
          'Habilitar Content-Security-Policy (p. ej. Helmet).')
      }
      // R7 — log de PII/secretos
      if (PAT_LOG_PII.test(contenido)) {
        push('R7', norm, 0, `Posible log de datos sensibles en ${norm}`,
          'No registrar secretos ni PII (costos/salarios/personal) en logs.')
      }
    }

    if (esIac) {
      // R4 — comodin IAM
      if (PAT_IAM_WILDCARD.test(contenido)) {
        push('R4', norm, 0, `Comodin IAM (Action/Resource: *) en ${norm}`,
          'Usar acciones y ARNs concretos (minimo privilegio).')
      }
    }

    // R3 — AuthorizationType: NONE en templates SAM/YAML
    if (/\.(ya?ml)$/i.test(norm) && PAT_AUTH_NONE.test(contenido)) {
      push('R3', norm, 0, `AuthorizationType: NONE en ${norm}`,
        'Prohibido en endpoints protegidos; usar authorizer/Cognito.')
    }

    // C4/C4b — cookies y sesion accesible desde JavaScript.
    if (esCodigo) {
      const lineaCookie = lineas.findIndex(ln => PAT_COOKIE_INSEGURA.test(ln))
      if (lineaCookie >= 0) {
        push('C4', norm, lineaCookie + 1, `${norm}:${lineaCookie + 1} configura una cookie de sesion con atributos inseguros`,
          'Usar HttpOnly, Secure, SameSite y expiracion explicita; acotar Domain y Path.')
      }
      const lineaSesion = lineas.findIndex(ln => PAT_SESION_CLIENTE.test(ln))
      if (lineaSesion >= 0) {
        push('C4b', norm, lineaSesion + 1, `${norm}:${lineaSesion + 1} expone material de sesion a JavaScript`,
          'Transportar la sesion en cookie HttpOnly; no usar document.cookie ni localStorage/sessionStorage.')
        if (/(?:local|session)Storage/i.test(lineas[lineaSesion])) {
          push('C5', norm, lineaSesion + 1, `${norm}:${lineaSesion + 1} guarda material de sesion en almacenamiento del cliente`,
            'No guardar tokens ni credenciales en localStorage/sessionStorage.')
        }
      }

      const lineaCsp = lineas.findIndex(ln => PAT_CSP_INSEGURA.test(ln))
      if (lineaCsp >= 0) {
        push('C7', norm, lineaCsp + 1, `${norm}:${lineaCsp + 1} contiene CSP insegura o desactivada`,
          'Configurar CSP sin unsafe-inline/unsafe-eval y cabeceras de aislamiento.')
      }
      const lineaXfo = lineas.findIndex(ln => PAT_XFO_INSEGURO.test(ln))
      if (lineaXfo >= 0) {
        push('C7b', norm, lineaXfo + 1, `${norm}:${lineaXfo + 1} contiene X-Frame-Options inseguro`,
          'Usar X-Frame-Options DENY o SAMEORIGIN.')
      }

      const jwt = evaluarJwt(contenido, norm)
      const lineaJwt = jwt.estado === 'inseguro' ? jwt.linea - 1 : -1
      if (lineaJwt >= 0) {
        push('C12', norm, lineaJwt + 1, `${norm}:${lineaJwt + 1} contiene una verificacion JWT insegura [BA-3]`,
          'Verificar firma, algoritmo permitido, exp, aud e iss; en JS/TS no usar jwt.decode como autenticacion (en PyJWT jwt.decode con algorithms fijos si verifica).')
      }

      let lineaPost = lineas.findIndex(ln => PAT_POSTMESSAGE_INSEGURO.test(ln))
      if (lineaPost < 0 && lineas.some(ln => PAT_MESSAGE_LISTENER.test(ln)) && !/(?:event|e|messageEvent)\.origin/i.test(contenido)) {
        lineaPost = lineas.findIndex(ln => PAT_MESSAGE_LISTENER.test(ln))
      }
      if (lineaPost >= 0) {
        push('C13', norm, lineaPost + 1, `${norm}:${lineaPost + 1} contiene mensajeria entre contextos sin origen seguro`,
          'Usar targetOrigin explicito y validar event.origin.')
      }
    }

    // C6 — recursos externos de HTML sin integrity (SRI).
    if (esHtml) {
      const tags = contenido.match(/<(script|link)\b[^>]*\b(?:src|href)\s*=\s*["']https?:\/\/[^"']+["'][^>]*>/gi) || []
      if (tags.some(tag => !/<link\b/i.test(tag) || /rel\s*=\s*["']?stylesheet/i.test(tag)) &&
          tags.some(tag => (!/<link\b/i.test(tag) || /rel\s*=\s*["']?stylesheet/i.test(tag)) && !/\bintegrity\s*=/i.test(tag))) {
        push('C6', norm, 0, `Recurso de terceros sin integrity (SRI) en ${norm}`,
          'Agregar integrity y crossorigin a scripts y hojas de estilo servidos desde CDN.')
      }
      const lineaIframe = lineas.findIndex(ln => PAT_EXTERNAL_IFRAME.test(ln) && !/\bsandbox\b/i.test(ln))
      if (lineaIframe >= 0) {
        push('C13', norm, lineaIframe + 1, `${norm}:${lineaIframe + 1} contiene iframe externo sin sandbox`,
          'Aplicar sandbox a iframes de terceros y validar su origen.')
      }
    }

    // C9 — renderizado inseguro / DOM-XSS.
    if (esCodigo) {
      const lineaHtml = lineas.findIndex(ln => /dangerouslySetInnerHTML|\.innerHTML\s*=|insertAdjacentHTML\s*\(|document\.write\s*\(/i.test(ln))
      if (lineaHtml >= 0) {
        push('C9', norm, lineaHtml + 1, `${norm}:${lineaHtml + 1} inserta HTML sin codificar`,
          'Evitar innerHTML/dangerouslySetInnerHTML con datos no confiables; usar APIs seguras o sanitizar por contexto.')
      }
    }

    // C14 — artefactos inseguros presentes en el cambio.
    if (/\.(?:js|css)\.map$/i.test(norm)) {
      push('C14', norm, 0, `Sourcemap incluido en el cambio: ${norm}`,
        'No publicar sourcemaps ni credenciales de compilacion en el artefacto.')
    }
    if (esDockerfile && /NODE_ENV\s*=?\s*["']?development|FLASK_DEBUG\s*=?\s*1|DEBUG\s*=?\s*["']?true|--inspect\b/i.test(contenido)) {
      push('C14', norm, 0, `Modo depuracion en el artefacto: ${norm}`,
        'Desactivar el modo debug y excluir credenciales del artefacto publicado.')
    }
  }

  return hallazgos
}

function resolverArchivos (raiz, args) {
  if (args.staged) {
    const porStdin = leerStdin()
    if (porStdin.length) return porStdin
    return listarDesdeGitStaged(raiz)
  }
  if (args.rutas.length) return args.rutas
  // Sin argumentos: leer de stdin (modo pipe), si no hay nada, vacio.
  return leerStdin()
}

function parseArgs (argv) {
  const args = { rutas: [], json: false, staged: false, raiz: process.cwd() }
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--json') args.json = true
    else if (a === '--staged') args.staged = true
    else if (a === '--proyecto' || a === '-p') args.raiz = argv[++i]
    else if (a === '--help' || a === '-h') args.help = true
    else args.rutas.push(a)
  }
  return args
}

function main () {
  const args = parseArgs(process.argv)
  if (args.help) {
    console.log(`Linter de seguridad incremental INTELIX (Cyber Neo)

Uso:
  node scripts/verificacion/lib/linter-incremental.js <archivo...> [--json]
  git diff --name-only --cached | node scripts/verificacion/lib/linter-incremental.js --staged

Opciones:
  --staged        Toma los archivos staged (git) o los recibidos por stdin
  --proyecto, -p  Raiz del proyecto (por defecto: cwd)
  --json          Salida JSON

AVISO TEMPRANO: no emite el dictamen de certificacion. El dictamen oficial
(Apto/Con observaciones/No apto) lo fija el motor (analizador.js) en CI.
`)
    process.exit(0)
  }

  const raiz = path.resolve(args.raiz)
  const archivos = resolverArchivos(raiz, args)
  const hallazgos = lintArchivos(raiz, archivos)
  const hard = hallazgos.filter(h => h.hard_stop)

  if (args.json) {
    console.log(JSON.stringify({
      archivos_analizados: archivos.length,
      hallazgos,
      hard_stop_abiertos: hard.length,
      nota: 'Aviso temprano. El dictamen oficial lo fija el motor de certificacion en CI.'
    }, null, 2))
  } else {
    console.log(`Linter de seguridad incremental — ${archivos.length} archivo(s) analizado(s)`)
    if (!hallazgos.length) {
      console.log('Sin hallazgos de seguridad en el cambio. (Aviso temprano; el dictamen oficial lo fija el motor en CI.)')
    } else {
      for (const h of hallazgos) {
        const tag = h.hard_stop ? 'HARD' : 'warn'
        console.log(`  [${tag}] ${h.id} ${h.control} — ${h.evidencia}`)
        console.log(`         -> ${h.recomendacion}`)
      }
      console.log(`\n${hard.length} hallazgo(s) HARD-STOP abierto(s). Recordatorio: el dictamen oficial lo emite el motor (scripts/verificacion/analizador.js) en CI.`)
    }
  }

  process.exit(hard.length ? 1 : 0)
}

// Solo ejecutar como CLI si se invoca directamente (no al importarlo).
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main()
}
