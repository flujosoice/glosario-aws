// verificadores/seguridad.js — baseline R1-R7 + perimetro segun exposicion
import { leerTextoSeguro, esArchivoSensible } from '../lib/fs-scan.js'
import { evaluarJwt } from '../lib/jwt-integridad.js'
import { resourceComodines } from '../lib/iam-comodines.js'
import { escanearCanalIA } from '../lib/secretos-ia.js'

const PAT_SECRETO_ASIGNADO = /(secret|password|passwd|api[_-]?key|token|access[_-]?key|private[_-]?key)\s*[:=]\s*["'][^"'\s<>${}]{8,}["']/i
const PAT_PLACEHOLDER = /(<[^>]+>|example|placeholder|cambiar|changeme|xxx+|\*\*\*|process\.env|os\.environ|\$\{)/i
const PAT_AWS_KEY = /AKIA[0-9A-Z]{16}/

const MAX_CITAS_R1 = 5
export const NOTA_AMPLIFY_R1 = ' Las variables de entorno del frontend Amplify se configuran en la consola: su manejo de secretos se audita alli, no en el repositorio.'
const NOTA_DETECTOR_ERROR = 'Nota: no se pudo escanear el rastro del Canal_IA (error del detector); se omitio ese escaneo.'
const REC_R1A = 'Mover secretos a Secrets Manager/SSM o variables de entorno; nunca en codigo.'
const REC_CANAL_IA = 'Tratar como comprometido y rotar o revocar el secreto en origen; retirarlo del artefacto y seguir el anexo "Procedimiento de respuesta ante Secreto en el Canal_IA" de docs/estandares/seguridad-baseline.md.'

/**
 * Consolida el unico hallazgo R1 (Req 7.19-7.21). Pura: no lee disco.
 * @param {string[]} hallazgosR1a  citas de la logica R1.a existente (`archivo:linea` o `archivo:linea (posible AWS key)`)
 * @param {{subcontrol: string, evidencia: string}[]} hallazgosIA  hallazgos del detector (ya enmascarados)
 * @param {string[]} notas  notas informativas de layout/resolvedor; no cambian el estado
 * @param {string} notaAmplify  `NOTA_AMPLIFY_R1` o ''
 * @returns {{estado: 'cumplido'|'no-cumplido', evidencia: string, recomendacion: string}}
 */
export function consolidarR1 (hallazgosR1a = [], hallazgosIA = [], notas = [], notaAmplify = '') {
  const notaLayout = notas.length ? ` ${notas.join(' ')}` : ''
  if (hallazgosIA.length === 0 && hallazgosR1a.length > 0) {
    // Solo R1.a: texto identico al previo (no regresion), sin prefijo de sub-control
    return {
      estado: 'no-cumplido',
      evidencia: `Posibles secretos embebidos: ${hallazgosR1a.slice(0, MAX_CITAS_R1).join('; ')}.${notaLayout}`,
      recomendacion: REC_R1A
    }
  }
  if (hallazgosIA.length > 0) {
    const citas = [
      ...hallazgosR1a.map(c => `R1.a ${c}`),
      ...hallazgosIA.map(x => `${x.subcontrol} ${x.evidencia}`)
    ].slice(0, MAX_CITAS_R1)
    const recomendacion = hallazgosR1a.length > 0 ? `${REC_CANAL_IA} ${REC_R1A}` : REC_CANAL_IA
    return {
      estado: 'no-cumplido',
      evidencia: `Posibles secretos: ${citas.join('; ')}.${notaLayout}`,
      recomendacion
    }
  }
  return {
    estado: 'cumplido',
    evidencia: `No se detectan secretos embebidos (placeholders y env vars no cuentan).${notaAmplify}${notaLayout}`,
    recomendacion: notaAmplify ? 'Verificar en la consola de AWS Amplify que las variables de entorno y secretos del frontend no queden expuestos.' : '-'
  }
}

// exposicion: 'publica' | 'corporativa' | 'desconocida'
export function verificarSeguridad (raiz, ingesta, def, exposicion = 'desconocida') {
  const h = []
  const archivos = ingesta._archivos
  const push = (id, estado, evidencia, recomendacion, criticidadOverride) => {
    const d = def.estandares.find(e => e.id === id) || def.perimetro_publico?.find(e => e.id === id) || {}
    h.push({ id, categoria: 'seguridad', nombre: d.nombre, estado, criticidad: criticidadOverride || d.criticidad, hard_stop: d.hard_stop, evidencia, recomendacion })
  }

  const fuentesCodigo = archivos.filter(f => /\.(js|mjs|cjs|ts|tsx|jsx|py|json|yaml|yml|env|toml)$/i.test(f) && !esArchivoSensible(f))
  const leerTodo = () => fuentesCodigo.map(f => ({ f, c: leerTextoSeguro(raiz, f) || '' }))
  const cuerpos = leerTodo()

  // R1 — sin secretos embebidos
  const hallazgosSecretos = []
  for (const { f, c } of cuerpos) {
    if (/\.env\.example$/i.test(f) || /example/i.test(f)) continue
    const lineas = c.split(/\r?\n/)
    for (let i = 0; i < lineas.length; i++) {
      const ln = lineas[i]
      if (PAT_AWS_KEY.test(ln)) { hallazgosSecretos.push(`${f}:${i + 1} (posible AWS key)`); continue }
      if (PAT_SECRETO_ASIGNADO.test(ln) && !PAT_PLACEHOLDER.test(ln)) hallazgosSecretos.push(`${f}:${i + 1}`)
    }
    if (hallazgosSecretos.length >= 5) break
  }
  // R1.b/R1.c — rastro del Canal_IA (fail-soft: un error del detector no aborta la certificacion)
  let canalIA
  try {
    canalIA = escanearCanalIA(raiz)
  } catch {
    canalIA = { hallazgos: [], notas: [NOTA_DETECTOR_ERROR] }
  }
  const notaAmplify = (ingesta.artefactos.amplify || []).length > 0 ? NOTA_AMPLIFY_R1 : ''
  const r1 = consolidarR1(hallazgosSecretos, canalIA.hallazgos, canalIA.notas, notaAmplify)
  push('R1', r1.estado, r1.evidencia, r1.recomendacion)

  // R2 — SQL parametrizado
  const patConcatSql = /(SELECT|INSERT|UPDATE|DELETE|WHERE|FROM)\b[^;]*(\+\s*\w+|\$\{|%\s*\(|['"]\s*\+)/i
  const usaQueryBuilder = /knex|sequelize|typeorm|prisma|sqlalchemy|psycopg2|\.query\(\s*[`'"][^`'"]*\$\d/i
  let concatEncontrada = null, usaBuilder = false
  for (const { f, c } of cuerpos.filter(x => /\.(js|mjs|cjs|ts|py)$/i.test(x.f))) {
    if (usaQueryBuilder.test(c)) usaBuilder = true
    if (patConcatSql.test(c) && !concatEncontrada) concatEncontrada = f
  }
  if (concatEncontrada && !usaBuilder) push('R2', 'no-cumplido', `Posible concatenacion de SQL en ${concatEncontrada}.`, 'Usar consultas parametrizadas o query builder; nunca concatenar entrada de usuario.')
  else if (usaBuilder) push('R2', 'cumplido', 'Se usa query builder / consultas parametrizadas (knex/sequelize/orm/placeholders).', '-')
  else push('R2', 'no-verificable', 'No se detectan consultas SQL directas para evaluar.', 'Revisar manualmente el acceso a datos.')

  // R3 — auth de endpoints
  let authNone = null
  for (const f of ingesta.artefactos.template_sam) {
    const c = leerTextoSeguro(raiz, f) || ''
    if (/AuthorizationType:\s*NONE/i.test(c)) authNone = f
  }
  const usaAuthMw = cuerpos.some(({ c }) => /requiereAuth|requireAuth|authenticate|jwt\.verify|passport|@login_required|Authorizer|cognito/i.test(c))
  if (authNone) push('R3', 'no-cumplido', `AuthorizationType: NONE en endpoints (${authNone}).`, 'Prohibido AuthorizationType: NONE en endpoints protegidos.')
  else if (usaAuthMw) push('R3', 'cumplido', 'Se detecta middleware/authorizer de autenticacion (JWT/Cognito/login).', exposicion === 'publica' ? 'App publica: verificar ademas aislamiento por tenant/IDOR (revision manual/pentest).' : 'Aislamiento por tenant/IDOR y authZ fina quedan diferidos al piloto.')
  else push('R3', 'no-verificable', 'No se detecta esquema de autenticacion; requiere revision manual.', 'Confirmar que los endpoints protegidos exigen autenticacion.')

  // R4 — IAM sin comodines
  let comodinIam = null
  for (const f of archivos.filter(x => /\.(json|yaml|yml)$/i.test(x))) {
    const c = leerTextoSeguro(raiz, f) || ''
    const accionComodin = /["']?Action["']?\s*:\s*["']\*["']/i.test(c)
    // Resource:* se exime solo en sentencias de interfaces de red de Lambda en VPC (lib/iam-comodines.js).
    const rc = resourceComodines(c, /["']?Resource["']?\s*:\s*["']\*["']/i, f)
    if (accionComodin || rc.noExentos > 0) { comodinIam = f; break }
  }
  if (comodinIam) push('R4', 'no-cumplido', `Comodin IAM (Action/Resource: *) en ${comodinIam}.`, 'Usar acciones y ARNs concretos.')
  else push('R4', 'cumplido', 'No se detectan comodines IAM en politicas.', '-')

  // R5 — SAST + dependencias en CI
  const senalesAmplify = ingesta.artefactos.amplify || []
  const tieneAmplify = senalesAmplify.length > 0
  let ciSeguridad = false
  for (const f of ingesta.artefactos.gitlab_ci) {
    const c = leerTextoSeguro(raiz, f) || ''
    if (/sast|dependency[_-]?scanning|secret[_-]?detection|trivy|snyk|npm audit|safety|bandit|semgrep/i.test(c)) ciSeguridad = true
  }
  if (ingesta.artefactos.gitlab_ci.length === 0) {
    if (tieneAmplify) {
      // Sin pipeline en el repositorio pero con AWS Amplify: el build/deploy del
      // frontend vive en la consola de Amplify. No se bloquea el dictamen (no es
      // hard_stop aqui): se difiere a verificacion en consola y se advierte.
      push('R5', 'diferido-piloto', `No hay pipeline en el repositorio, pero se detecta AWS Amplify (${senalesAmplify.join(', ')}). El build/deploy del frontend lo gestiona Amplify.`, 'Verificar en los build settings de AWS Amplify (o en un pipeline del backend) la presencia de SAST, escaneo de dependencias/CVE y secret-scan.')
    } else {
      push('R5', 'no-cumplido', 'No hay pipeline CI donde correr SAST/escaneo de dependencias.', 'Agregar pipeline con SAST + escaneo de dependencias/CVE + secret-scan.')
    }
  } else if (ciSeguridad) push('R5', 'cumplido', 'El pipeline incluye etapas de seguridad (SAST/dependencias/secret-scan).', '-')
  else push('R5', 'no-cumplido', 'El pipeline CI no incluye SAST ni escaneo de dependencias.', 'Agregar SAST + escaneo de dependencias/CVE + secret-scan al pipeline.')

  // R6 — CORS estricto y headers. En app publica, un CORS abierto sube a Critico.
  let corsAbierto = null, sinCsp = null, tieneHelmet = false
  for (const { f, c } of cuerpos.filter(x => /\.(js|mjs|cjs|ts|py)$/i.test(x.f))) {
    if (/cors\(\s*\{[^}]*origin\s*:\s*true|cors\(\s*\{[^}]*origin\s*:\s*["']\*["']|Access-Control-Allow-Origin["']?\s*[:,]\s*["']\*/i.test(c)) corsAbierto = f
    if (/helmet\(/i.test(c)) tieneHelmet = true
    if (/contentSecurityPolicy\s*:\s*false/i.test(c)) sinCsp = f
  }
  const critR6 = exposicion === 'publica' ? 'Critico' : 'Alto'
  if (corsAbierto || sinCsp) {
    const probs = [corsAbierto ? `CORS abierto en ${corsAbierto}` : null, sinCsp ? `CSP desactivada en ${sinCsp}` : null].filter(Boolean).join('; ')
    const extra = exposicion === 'publica' ? ' [CRITICO por exposicion publica]' : ''
    push('R6', 'no-cumplido', probs + extra, 'CORS estricto por lista de dominios (jamas reflejar cualquiera con credentials); habilitar CSP.', critR6)
  } else if (tieneHelmet) {
    push('R6', 'cumplido', 'Headers de seguridad via Helmet y CORS sin reflejo abierto detectado.', exposicion === 'publica' ? 'App publica: validar CSP/HSTS efectivos y CORS por lista.' : 'CORS/WAF de perimetro completos quedan diferidos al piloto.')
  } else {
    push('R6', 'no-verificable', 'No se detecta configuracion de CORS/headers; requiere revision manual.', 'Configurar CORS estricto y headers de seguridad (CSP, HSTS).')
  }

  // R7 — logs sin PII
  let logPii = null
  for (const { f, c } of cuerpos.filter(x => /\.(js|mjs|cjs|ts|py)$/i.test(x.f))) {
    if (/(console\.(log|info|debug)|print|logger\.\w+)\s*\([^)]*(password|secret|token|salario|costo)/i.test(c)) { logPii = f; break }
  }
  if (logPii) push('R7', 'no-cumplido', `Posible log de datos sensibles en ${logPii}.`, 'No registrar secretos ni PII (costos/salarios/personal) en logs.')
  else push('R7', 'cumplido', 'No se detectan logs de secretos ni PII evidentes.', '-')

  // ── Controles de navegador/cliente (norma v1.2: C5, C6, C9, C14) ──────────
  // Solo marcan no-cumplido ante evidencia real en el codigo/artefacto; sin senal
  // devuelven no-verificable o cumplido para no penalizar por ausencia de evidencia.
  const fuentesWeb = cuerpos.filter(x => /\.(js|mjs|cjs|ts|tsx|jsx)$/i.test(x.f))
  const archivosHtml = archivos.filter(f => /\.html?$/i.test(f) && !esArchivoSensible(f))

  // C5 — datos sensibles en localStorage/sessionStorage del cliente
  let clienteSecreto = null
  const patAlmacenCliente = /(local|session)Storage\.setItem\(\s*['"][^'"]*(token|secret|password|passwd|jwt|api[_-]?key|credential|auth)[^'"]*['"]/i
  for (const { f, c } of fuentesWeb) {
    if (patAlmacenCliente.test(c)) { clienteSecreto = f; break }
  }
  if (clienteSecreto) push('C5', 'no-cumplido', `Token/credencial guardado en localStorage/sessionStorage en ${clienteSecreto}.`, 'No guardar tokens ni credenciales en el almacenamiento del navegador; usar cookie HttpOnly y borrar al cerrar sesion.')
  else if (fuentesWeb.length === 0) push('C5', 'no-verificable', 'No se detecta codigo de cliente (frontend) para evaluar el almacenamiento del navegador.', 'Si hay frontend, revisar manualmente localStorage/sessionStorage.')
  else push('C5', 'cumplido', 'No se detectan tokens ni credenciales en localStorage/sessionStorage.', '-')

  // C9 — renderizado inseguro / DOM-XSS
  let renderInseguro = null
  const patRenderInseguro = /dangerouslySetInnerHTML|\.innerHTML\s*=|insertAdjacentHTML\s*\(|document\.write\s*\(/i
  for (const { f, c } of fuentesWeb) {
    if (patRenderInseguro.test(c)) { renderInseguro = f; break }
  }
  if (renderInseguro) push('C9', 'no-cumplido', `Insercion de HTML sin codificar (innerHTML/dangerouslySetInnerHTML/document.write) en ${renderInseguro}.`, 'Evitar innerHTML/dangerouslySetInnerHTML con datos no confiables; usar APIs seguras (textContent, JSX) o sanitizar la salida por contexto.')
  else if (fuentesWeb.length === 0) push('C9', 'no-verificable', 'No se detecta codigo de cliente (frontend) para evaluar el renderizado.', 'Si hay frontend, revisar manualmente los puntos de insercion en el DOM.')
  else push('C9', 'cumplido', 'No se detectan patrones de insercion de HTML no confiable.', '-')

  // C14 — higiene de artefactos: .env versionado, sourcemaps o modo debug activado
  let higiene = null
  const envVersionado = archivos.find(f => /(^|\/)\.env$/i.test(f) || /(^|\/)\.env\.(prod|production)$/i.test(f))
  if (envVersionado) higiene = `archivo de entorno versionado (${envVersionado})`
  if (!higiene) {
    const sourcemap = archivos.find(f => /\.(js|css)\.map$/i.test(f))
    if (sourcemap) higiene = `sourcemap incluido en el artefacto (${sourcemap})`
  }
  if (!higiene) {
    for (const f of ingesta.artefactos.dockerfile) {
      const c = leerTextoSeguro(raiz, f) || ''
      if (/NODE_ENV\s*=?\s*['"]?development|FLASK_DEBUG\s*=?\s*['"]?1|DEBUG\s*=?\s*['"]?[Tt]rue|--inspect\b/i.test(c)) { higiene = `modo de depuracion en ${f}`; break }
    }
  }
  if (higiene) push('C14', 'no-cumplido', `Higiene de artefactos: ${higiene}.`, 'No versionar .env ni publicar sourcemaps/credenciales de build ni modo debug en el artefacto; excluirlos del empaquetado.')
  else push('C14', 'cumplido', 'No se detecta .env versionado, sourcemaps ni modo de depuracion en el artefacto.', '-')

  // C6 — integridad de recursos externos (SRI) en scripts/estilos de terceros desde CDN
  let sriFaltante = null
  let evaluablesSri = 0
  const patTagExterno = /<(script|link)\b[^>]*\b(?:src|href)\s*=\s*["']https?:\/\/[^"']+["'][^>]*>/gi
  for (const f of archivosHtml) {
    const c = leerTextoSeguro(raiz, f) || ''
    const tags = c.match(patTagExterno) || []
    for (const tag of tags) {
      // Solo recursos ejecutables/estilo de terceros (script con src, link rel=stylesheet)
      if (/<link\b/i.test(tag) && !/rel\s*=\s*["']?stylesheet/i.test(tag)) continue
      evaluablesSri++
      if (!/\bintegrity\s*=/i.test(tag)) { sriFaltante = sriFaltante || f }
    }
  }
  if (sriFaltante) push('C6', 'no-cumplido', `Recurso de terceros por URL sin atributo integrity (SRI) en ${sriFaltante}.`, 'Agregar integrity y crossorigin a los <script>/<link rel="stylesheet"> servidos desde CDN de terceros.')
  else if (evaluablesSri === 0) push('C6', 'no-verificable', 'No se detectan scripts/estilos de terceros por URL en HTML para evaluar SRI.', 'Si se cargan recursos desde CDN, agregar integrity y crossorigin.')
  else push('C6', 'cumplido', 'Los recursos de terceros por URL declaran integrity (SRI).', '-')

  // ── Controles de sesion, headers, JWT y mensajeria (norma v1.2) ───────────
  const webTexto = fuentesWeb.map(x => x.c).join('\n')
  const sesionTexto = cuerpos.filter(x => /\.(js|mjs|cjs|ts|tsx|jsx|py)$/i.test(x.f)).map(x => x.c).join('\n')

  // C4 — atributos inseguros de cookie. Solo marca defecto ante opciones
  // explicitas; la ausencia de una captura runtime queda no-verificable.
  const lineasCookie = sesionTexto.split(/\r?\n/)
  let cookieInseguraC4 = null
  for (const linea of lineasCookie) {
    if (/(?:httpOnly|httponly|http_only)\s*[:=]\s*false/i.test(linea)) cookieInseguraC4 = 'HttpOnly=false'
    if (/(?:secure)\s*[:=]\s*false/i.test(linea)) cookieInseguraC4 = cookieInseguraC4 || 'Secure=false'
    if (/(?:sameSite|samesite)\s*[:=]\s*['"]?none['"]?/i.test(linea) && !/(?:secure)\s*[:=]\s*true/i.test(linea)) cookieInseguraC4 = cookieInseguraC4 || 'SameSite=None sin Secure'
  }
  const cookieSeguraExplicita = /(?:httpOnly|httponly)\s*[:=]\s*true/i.test(sesionTexto) &&
    /(?:secure)\s*[:=]\s*true/i.test(sesionTexto) &&
    /(?:sameSite|samesite)\s*[:=]\s*['"]?(?:lax|strict|none)['"]?/i.test(sesionTexto) &&
    /(?:maxAge|max-age|expires)\s*[:=]/i.test(sesionTexto)
  if (cookieInseguraC4) push('C4', 'no-cumplido', `Atributo inseguro de cookie de sesion: ${cookieInseguraC4}.`, 'Configurar HttpOnly, Secure, SameSite y expiracion explicita; acotar Domain y Path al minimo.')
  else if (cookieSeguraExplicita) push('C4', 'cumplido', 'Se detectan HttpOnly, Secure, SameSite y expiracion explicita en la configuracion de cookies.', '-')
  else push('C4', 'no-verificable', 'No hay evidencia estatica suficiente para verificar todos los atributos de la cookie de sesion.', 'Aportar Set-Cookie capturado y verificar HttpOnly, Secure, SameSite, alcance y expiracion.')

  // C4(b) — exposicion del identificador de sesion a JavaScript.
  const sessionClientExposure = /document\.cookie|(?:local|session)Storage\.(?:setItem|getItem)\(\s*['"][^'"]*(session|token|auth|jwt|credential)/i.test(webTexto)
  if (sessionClientExposure) push('C4b', 'no-cumplido', 'El identificador o material de sesion queda accesible desde JavaScript.', 'Transportar la sesion en cookie HttpOnly; no leerla desde document.cookie ni guardarla en localStorage/sessionStorage.')
  else if (cookieSeguraExplicita) push('C4b', 'cumplido', 'La configuracion analizada transporta la sesion mediante cookie HttpOnly y no expone el identificador al cliente.', '-')
  else push('C4b', 'no-verificable', 'No hay evidencia estatica suficiente para verificar el transporte de la sesion.', 'Aportar document.cookie y Set-Cookie capturados, mas la prueba de C11.')

  // C7 — CSP y cabeceras de aislamiento. La ausencia de cabeceras de runtime
  // no se trata como incumplimiento sin una respuesta capturada.
  const cspUnsafe = /content-security-policy[^\n]*(unsafe-inline|unsafe-eval)|contentSecurityPolicy\s*:\s*false/i.test(webTexto)
  const cspCompleta = /content-security-policy/i.test(webTexto) &&
    !/(unsafe-inline|unsafe-eval)/i.test(webTexto) && /frame-ancestors/i.test(webTexto) &&
    /x-content-type-options/i.test(webTexto) && /referrer-policy/i.test(webTexto)
  if (cspUnsafe) push('C7', 'no-cumplido', 'CSP insegura o desactivada (unsafe-inline, unsafe-eval o contentSecurityPolicy=false).', 'Configurar CSP sin unsafe-inline/unsafe-eval, frame-ancestors, X-Content-Type-Options y Referrer-Policy.')
  else if (cspCompleta) push('C7', 'cumplido', 'Se detecta CSP sin unsafe-inline/unsafe-eval y cabeceras de aislamiento requeridas.', '-')
  else push('C7', 'no-verificable', 'No hay evidencia estatica completa de las cabeceras CSP y aislamiento efectivas.', 'Aportar cabeceras capturadas del dominio y verificar CSP, frame-ancestors, X-Content-Type-Options y Referrer-Policy.')

  // C7(b) — respaldo contra clickjacking.
  const xfo = webTexto.match(/x-frame-options['"]?\s*[,=:]\s*['"]?([^'";\n]+)/i)
  if (xfo && !/\b(?:deny|sameorigin)\b/i.test(xfo[1])) push('C7b', 'no-cumplido', `X-Frame-Options invalido: ${xfo[1].trim()}.`, 'Usar X-Frame-Options DENY o SAMEORIGIN como respaldo de frame-ancestors.')
  else if (xfo) push('C7b', 'cumplido', 'X-Frame-Options usa DENY o SAMEORIGIN.', '-')
  else push('C7b', 'no-verificable', 'No se detecta X-Frame-Options en el codigo/configuracion analizados.', 'Aportar cabecera capturada con X-Frame-Options DENY o SAMEORIGIN.')

  // C12 / BA-3 - integridad de JWT. En JS/TS jwt.decode solo decodifica; en
  // Python (PyJWT) jwt.decode(..., algorithms=[...]) ES la verificacion.
  let jwtInseguro = null
  let jwtValido = false
  let jwtParcial = false
  for (const { f, c } of cuerpos.filter(x => /\.(js|mjs|cjs|ts|tsx|jsx|py)$/i.test(x.f))) {
    const r = evaluarJwt(c, f)
    if (r.estado === 'inseguro') {
      jwtInseguro = f
      break
    }
    if (r.estado === 'valido') jwtValido = true
    if (r.estado === 'parcial') jwtParcial = true
    if (/(?:jwt\.verify|jwtVerify|verifyToken)\s*\(/i.test(c) && /algorithms?\s*:/i.test(c) && /issuer\s*:/i.test(c) && /audience\s*:/i.test(c) && /(?:exp|expiration|expiresIn)/i.test(c)) jwtValido = true
  }
  if (jwtInseguro) push('C12', 'no-cumplido', `Verificacion de JWT insegura o desactivada en ${jwtInseguro}. [BA-3]`, 'Verificar la firma con algoritmo permitido fijo y validar exp, aud e iss; en JS/TS no usar jwt.decode como autenticacion (en PyJWT, jwt.decode con algorithms fijos si verifica).', 'Critico')
  else if (jwtValido) push('C12', 'cumplido', 'Se detecta verificacion de firma JWT con algoritmo, issuer, audience y expiracion configurados.', '-')
  else if (jwtParcial) push('C12', 'parcial', 'La firma JWT se verifica con algoritmos fijos, pero no se detecta validacion de issuer y/o audience.', 'Agregar issuer y audience a la verificacion (p. ej. jwt.decode(..., issuer=..., audience=...)) o exigir iss/aud en options["require"].')
  else push('C12', 'no-verificable', 'No hay evidencia estatica suficiente para verificar la integridad de tokens autocontenidos.', 'Revisar el verificador y aportar una prueba con token manipulado.')
  // C13 — postMessage e iframes de terceros.
  let postMessageVisto = false
  let postMessageInseguro = null
  let listenerSinOrigen = null
  for (const { f, c } of [...fuentesWeb, ...archivosHtml.map(f => ({ f, c: leerTextoSeguro(raiz, f) || '' }))]) {
    for (const linea of c.split(/\r?\n/)) {
      if (/\.postMessage\s*\(/i.test(linea)) {
        postMessageVisto = true
        const llamada = linea.match(/\.postMessage\s*\((.*)\)/i)?.[1] || ''
        if (!/,\s*(?:['"][^'"]+['"]|window\.location\.origin)\s*[,)]/i.test(`,${llamada}`) || /\.postMessage\s*\([^,]+\)/i.test(linea) || /\.postMessage\s*\([^,]+,\s*['"]\*['"]/i.test(linea)) postMessageInseguro = f
      }
    }
    if (/addEventListener\s*\(\s*['"]message['"]/i.test(c) && !/(?:event|e|messageEvent)\.origin/i.test(c)) listenerSinOrigen = f
    if (/<iframe\b[^>]*\bsrc\s*=\s*['"]https?:\/\/[^'"]+['"][^>]*>/i.test(c) && !/<iframe\b[^>]*\bsandbox\b/i.test(c)) postMessageInseguro = postMessageInseguro || f
  }
  if (postMessageInseguro || listenerSinOrigen) push('C13', 'no-cumplido', `Mensajeria entre contextos sin control de origen en ${postMessageInseguro || listenerSinOrigen}.`, 'Usar targetOrigin explicito, validar event.origin y aplicar sandbox a iframes de terceros.')
  else if (postMessageVisto) push('C13', 'cumplido', 'postMessage usa un origen explicito y no se detectan listeners sin validacion de origen.', '-')
  else push('C13', 'no-verificable', 'No se detectan flujos postMessage o iframes de terceros para evaluar.', 'Si existen, revisar targetOrigin, event.origin y sandbox.')

  // ── Perimetro segun exposicion ──────────────────────────────
  // IMPORTANTE: solo IaC/codigo real (no documentacion .md, que menciona controles como "recomendados").
  const infraTexto = [...ingesta.artefactos.template_sam, ...ingesta.artefactos.dockerfile].map(f => leerTextoSeguro(raiz, f) || '').join('\n')
  const codigoTexto = cuerpos.filter(x => /\.(js|mjs|cjs|ts|tsx|jsx|py)$/i.test(x.f)).map(x => x.c).join('\n')

  if (exposicion === 'publica') {
    // P1 — WAF: solo cuenta si esta declarado en IaC real
    const tieneWaf = /AWS::WAFv2|AWS::WAF::|WebACLId|WebACLArn|associate[-_]?web[-_]?acl/i.test(infraTexto)
    if (tieneWaf) {
      push('P1', 'cumplido', 'WAF/WebACL declarado en IaC.', 'App publica: activar WAF (OWASP Managed Rules + rate limiting) en el borde.')
    } else if (tieneAmplify) {
      // El WAF del frontend Amplify se integra desde la consola de Amplify, no en
      // IaC del repositorio. No se marca como amenaza ni bloqueo: se difiere y se advierte.
      push('P1', 'diferido-piloto', `App publica sin WAF en IaC, pero se detecta AWS Amplify (${senalesAmplify.join(', ')}). El WAF del frontend se integra desde Amplify.`, 'Verificar en la consola de AWS Amplify que el WAF del frontend este activo (OWASP Managed Rules + rate limiting).')
    } else {
      push('P1', 'no-cumplido', 'App publica sin WAF declarado en IaC (menciones en documentacion no cuentan).', 'App publica: activar WAF (OWASP Managed Rules + rate limiting) en el borde.')
    }

    // P2 — HTTPS/TLS + cookie secure. La cookie insegura manda (evidencia real de codigo).
    const cookieInsegura = /COOKIE_SECURE\s*[:=]\s*['"]?false|(?:cookie[^;]*)?secure\s*:\s*false/i.test(codigoTexto) ||
      /COOKIE_SECURE\s*=\s*false/i.test(infraTexto)
    const tlsEnIac = /Certificate(Arn)?|AWS::CertificateManager|ACM|Protocol:\s*HTTPS|Port:\s*443|listener.*443/i.test(infraTexto)
    if (cookieInsegura) push('P2', 'no-cumplido', 'Cookies con secure=false (COOKIE_SECURE=false) en app que sera publica.', 'App publica: forzar HTTPS/TLS (ALB+ACM) y cookies secure=true.', 'Critico')
    else if (tlsEnIac) push('P2', 'cumplido', 'Terminacion TLS/HTTPS declarada en IaC (Certificate/ACM/HTTPS/443).', '-', 'Critico')
    else if (tieneAmplify) {
      // Hosting/TLS/dominio del frontend gestionados por Amplify Hosting (SSL/TLS y
      // distribucion viven en la consola). Se difiere a verificacion en consola.
      push('P2', 'diferido-piloto', `No se detecta TLS/HTTPS en IaC, pero se detecta AWS Amplify (${senalesAmplify.join(', ')}). El hosting, el certificado SSL/TLS y el dominio del frontend los gestiona Amplify.`, 'Verificar en la consola de AWS Amplify el certificado SSL/TLS, el dominio y el redireccionamiento HTTPS del frontend.', 'Critico')
    } else push('P2', 'no-cumplido', 'No se detecta terminacion TLS/HTTPS en IaC para una app que sera publica.', 'App publica: forzar HTTPS (ALB+ACM) y cookies secure=true.', 'Critico')

    // P2(b) — HSTS en el dominio raiz. Con Amplify la evidencia queda diferida
    // a consola, igual que el hosting/TLS del control P2.
    const hstsTexto = `${infraTexto}\n${webTexto}`
    const hstsHeader = hstsTexto.match(/strict-transport-security[^\n]*/i)?.[0] || ''
    const hstsMaxAge = hstsHeader.match(/max-age\s*=\s*(\d+)/i)?.[1]
    const hstsValido = Boolean(hstsMaxAge && Number(hstsMaxAge) >= 15552000 && /includeSubDomains/i.test(hstsHeader))
    if (hstsValido) push('P2b', 'cumplido', 'Strict-Transport-Security detectado con max-age minimo e includeSubDomains.', '-')
    else if (tieneAmplify) push('P2b', 'diferido-piloto', `No se detecta HSTS en el repositorio, pero se detecta AWS Amplify (${senalesAmplify.join(', ')}). La cabecera del dominio se verifica en consola.`, 'Verificar Strict-Transport-Security del dominio raiz en AWS Amplify, con max-age minimo, includeSubDomains y preload cuando aplique.', 'Critico')
    else if (hstsHeader) push('P2b', 'no-cumplido', 'Strict-Transport-Security tiene max-age insuficiente o no incluye includeSubDomains.', 'Configurar HSTS en el dominio raiz con max-age >= 15552000, includeSubDomains y preload cuando aplique.', 'Critico')
    else push('P2b', 'no-cumplido', 'No se detecta Strict-Transport-Security para una app publica.', 'Configurar HSTS en el dominio raiz con max-age >= 15552000, includeSubDomains y preload cuando aplique.', 'Critico')

    // P3 — CORS lista de dominios
    if (corsAbierto) push('P3', 'no-cumplido', `CORS refleja cualquier origen (${corsAbierto}) en app publica.`, 'App publica: CORS por lista blanca de dominios; jamas reflejar cualquiera con credentials.', 'Critico')
    else push('P3', 'cumplido', 'No se detecta CORS que refleje cualquier origen.', 'Confirmar lista blanca de dominios en runtime.', 'Critico')

    // P4 — IdP gestionado / MFA: solo cuenta si esta usado en codigo/IaC real
    const tieneIdp = /cognito|CognitoUserPool|oidc|openid|passport-saml|auth0|okta|\bmfa\b|multi[-_]?factor/i.test(codigoTexto + infraTexto)
    if (tieneIdp) {
      push('P4', 'cumplido', 'IdP gestionado / MFA usado en codigo o IaC.', 'App publica: usar IdP gestionado con MFA para el acceso externo (menciones en documentacion no cuentan).', 'Alto')
    } else if (tieneAmplify) {
      // La autenticacion del frontend puede estar gestionada por Amplify Auth (Cognito)
      // sin dejar rastro directo en el codigo auditado. Se difiere a verificacion en consola.
      push('P4', 'diferido-piloto', `No se detecta IdP gestionado en codigo/IaC, pero se detecta AWS Amplify (${senalesAmplify.join(', ')}). Amplify Auth puede gestionar la identidad (Cognito) desde la consola.`, 'Verificar en la consola de AWS Amplify si Amplify Auth/Cognito y MFA cubren el acceso externo del frontend.', 'Alto')
    } else {
      push('P4', 'no-cumplido', 'No se usa IdP gestionado (Cognito/OIDC) ni MFA; el login es propio (email+password).', 'App publica: usar IdP gestionado con MFA para el acceso externo (menciones en documentacion no cuentan).', 'Alto')
    }
  } else if (exposicion === 'corporativa') {
    push('P1', 'na-justificado', 'Exposicion corporativa (interna): WAF de borde no exigible.', 'Si cambia a publica, activar WAF.')
    push('P2', 'na-justificado', 'Exposicion corporativa: TLS igual recomendado, pero perimetro publico no aplica.', 'Mantener HTTPS interno cuando sea posible.')
    push('P2b', 'na-justificado', 'Exposicion corporativa: HSTS del dominio publico no aplica.', 'Mantener HSTS si el servicio usa un dominio accesible por navegador.')
    push('P3', 'na-justificado', 'Exposicion corporativa: CORS de perimetro publico no aplica.', 'Aun asi, evitar CORS abierto.')
    push('P4', 'na-justificado', 'Exposicion corporativa: IdP publico/MFA externo no exigible.', 'La identidad corporativa (SSO) puede cubrir el acceso.')
  } else {
    // desconocida: se difieren al piloto (no penalizan) pero se listan
    for (const p of (def.perimetro_publico || [])) {
      push(p.id, 'diferido-piloto', 'Exposicion no declarada: control de perimetro diferido al piloto. Declarar --exposicion publica|corporativa.', 'Declarar el perfil de exposicion para evaluar el perimetro.')
    }
  }

  return h
}