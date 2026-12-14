// Deteccion estatica de integridad JWT (C12 / BA-3), compartida por el
// verificador de seguridad y el linter incremental.
//
// Semantica por lenguaje:
//  - JS/TS: `jwt.decode(...)` solo decodifica (no verifica); se marca inseguro.
//  - Python (PyJWT): `jwt.decode(token, clave, algorithms=[...])` ES la
//    verificacion. Solo es inseguro si no fija algoritmos o desactiva
//    explicitamente firma/expiracion (verify_signature, verify, verify_exp)
//    o usa algorithms=["none"] / el algoritmo del propio token.

const PAT_INSEGURO_GENERAL = /verifySignature\s*:\s*false|ignoreExpiration\s*:\s*true|algorithms?\s*:\s*\[?\s*['"]none['"]|algorithms?\s*:\s*(?:token|header|decoded)|alg(?:orithm)?\s*:\s*(?:token|header|decoded)/i
const PAT_DECODE_JS = /jwt\.decode\s*\(/i
const PAT_DECODE_PY = /\b(?:jwt|pyjwt)\.decode\s*\(/gi
const PAT_PY_DESACTIVA = /verify_signature['"]?\s*[:=]\s*False|\bverify\s*=\s*False|verify_exp['"]?\s*[:=]\s*False|algorithms\s*=\s*\[?\s*['"]none['"]|algorithms\s*=\s*\[?[^\]]*(?:get_unverified_header|\bheader\b|\[\s*['"]alg['"]\s*\])/i

const MAX_LLAMADA = 2000

/** @param {string} texto @param {number} idx */
function numeroLinea(texto, idx) {
  let n = 1
  for (let i = 0; i < idx; i++) if (texto.charCodeAt(i) === 10) n++
  return n
}

/** Devuelve el texto entre parentesis balanceados a partir del `(` en `idxParen`. */
function extraerLlamada(texto, idxParen) {
  let prof = 0
  const fin = Math.min(texto.length, idxParen + MAX_LLAMADA)
  for (let i = idxParen; i < fin; i++) {
    const ch = texto[i]
    if (ch === '(') prof++
    else if (ch === ')' && --prof === 0) return texto.slice(idxParen, i + 1)
  }
  return texto.slice(idxParen, fin)
}

/**
 * Evalua un archivo de codigo.
 * @param {string} contenido
 * @param {string} archivo ruta (solo se usa la extension)
 * @returns {{ estado: 'inseguro'|'valido'|'parcial'|null, linea: number }}
 */
export function evaluarJwt(contenido, archivo) {
  const esPy = /\.py$/i.test(archivo)

  if (!esPy) {
    const m = PAT_DECODE_JS.exec(contenido) ?? PAT_INSEGURO_GENERAL.exec(contenido)
    if (m) return { estado: 'inseguro', linea: numeroLinea(contenido, m.index) }
    return { estado: null, linea: 0 }
  }

  // Python: analizar cada llamada a jwt.decode(...)
  let hayVerificacion = false
  let hayCompleta = false
  for (const m of contenido.matchAll(PAT_DECODE_PY)) {
    const idxParen = m.index + m[0].length - 1
    const llamada = extraerLlamada(contenido, idxParen)
    const linea = numeroLinea(contenido, m.index)
    if (PAT_PY_DESACTIVA.test(llamada)) return { estado: 'inseguro', linea }
    if (!/algorithms\s*=/.test(llamada)) return { estado: 'inseguro', linea }
    hayVerificacion = true
    const tieneIss = /issuer\s*=|['"]iss['"]/.test(llamada)
    const tieneAud = /audience\s*=|['"]aud['"]/.test(llamada)
    if (tieneIss && tieneAud) hayCompleta = true
  }
  // Opciones inseguras fuera de una llamada jwt.decode directa (p. ej. dict de opciones compartido)
  const sueltas = /verify_signature['"]?\s*[:=]\s*False|verify_exp['"]?\s*[:=]\s*False|algorithms\s*=\s*\[?\s*['"]none['"]/i.exec(contenido)
  if (sueltas) return { estado: 'inseguro', linea: numeroLinea(contenido, sueltas.index) }
  if (hayVerificacion) return { estado: hayCompleta ? 'valido' : 'parcial', linea: 0 }
  return { estado: null, linea: 0 }
}
