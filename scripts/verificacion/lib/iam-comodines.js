// lib/iam-comodines.js — deteccion de `Resource: "*"` en politicas IAM (INFRA4 / R4).
//
// Una funcion Lambda dentro de una VPC necesita permisos sobre interfaces de red (ENI).
// Esas acciones se otorgan habitualmente con `Resource: "*"` (es lo que hace la politica
// administrada AWSLambdaVPCAccessExecutionRole), asi que ese comodin no es un exceso
// de permisos. Solo se exime cuando TODAS las acciones de la misma sentencia pertenecen
// a la lista cerrada de abajo; cualquier otra accion, `NotAction` o `Action: "*"` en la
// sentencia mantiene el hallazgo.

export const ACCIONES_ENI_LAMBDA_VPC = Object.freeze([
  'ec2:CreateNetworkInterface',
  'ec2:DescribeNetworkInterfaces',
  'ec2:DeleteNetworkInterface',
  'ec2:AssignPrivateIpAddresses',
  'ec2:UnassignPrivateIpAddresses'
])

const PERMITIDAS = new Set(ACCIONES_ENI_LAMBDA_VPC.map(a => a.toLowerCase()))
// servicio:Accion. Descarta ARNs (arn:aws:...) y claves como Fn::GetAtt por la forma del patron.
const PAT_ACCION = /(?<![A-Za-z0-9:_-])([A-Za-z][A-Za-z0-9-]*):([A-Za-z0-9*]+)(?![A-Za-z0-9:])/g

function indentacion (linea) {
  return linea.length - linea.trimStart().length
}

function vacia (linea) {
  const t = linea.trim()
  return t === '' || t.startsWith('#')
}

/** Sentencia en estilo JSON o YAML de flujo: el objeto `{ ... }` mas cercano que contiene el indice. */
function sentenciaPorLlaves (texto, idx) {
  let inicio = -1
  let prof = 0
  for (let i = idx - 1; i >= 0; i--) {
    const ch = texto[i]
    if (ch === '}') prof++
    else if (ch === '{') {
      if (prof === 0) { inicio = i; break }
      prof--
    }
  }
  if (inicio < 0) return null
  prof = 0
  for (let i = idx; i < texto.length; i++) {
    const ch = texto[i]
    if (ch === '{') prof++
    else if (ch === '}') {
      if (prof === 0) return texto.slice(inicio, i + 1)
      prof--
    }
  }
  return null
}

/** Sentencia en YAML de bloque: desde su primera clave hasta la siguiente con menor indentacion. */
function sentenciaPorBloque (texto, idx) {
  const lineas = texto.split('\n')
  let acum = 0
  let nLinea = 0
  for (; nLinea < lineas.length; nLinea++) {
    if (idx <= acum + lineas[nLinea].length) break
    acum += lineas[nLinea].length + 1
  }
  const columna = idx - acum
  let inicio = nLinea
  if (indentacion(lineas[nLinea]) >= columna) {
    for (let i = nLinea - 1; i >= 0; i--) {
      if (vacia(lineas[i])) continue
      inicio = i
      if (indentacion(lineas[i]) < columna) break
    }
  }
  let fin = nLinea + 1
  for (; fin < lineas.length; fin++) {
    if (vacia(lineas[fin])) continue
    if (indentacion(lineas[fin]) < columna) break
  }
  return lineas.slice(inicio, fin).join('\n')
}

function esSentenciaEni (sentencia) {
  if (/NotAction/i.test(sentencia)) return false
  const acciones = []
  for (const m of sentencia.matchAll(PAT_ACCION)) {
    if (m[1].toLowerCase() === 'arn') continue
    acciones.push(`${m[1]}:${m[2]}`.toLowerCase())
  }
  return acciones.length > 0 && acciones.every(a => PERMITIDAS.has(a))
}

/**
 * Cuenta los `Resource: "*"` que NO estan exentos.
 * @param {string} texto contenido del template o politica
 * @param {RegExp} patron expresion global que reconoce el comodin de Resource
 * @param {string} [archivo] ruta (solo se usa la extension para elegir el modo de lectura)
 * @returns {{ total: number, exentos: number, noExentos: number }}
 */
export function resourceComodines (texto, patron, archivo = '') {
  const re = new RegExp(patron.source, patron.flags.includes('g') ? patron.flags : patron.flags + 'g')
  let total = 0
  let exentos = 0
  for (const m of texto.matchAll(re)) {
    total++
    const inicioLinea = texto.lastIndexOf('\n', m.index) + 1
    const finLinea = texto.indexOf('\n', m.index)
    const linea = texto.slice(inicioLinea, finLinea < 0 ? texto.length : finLinea)
    const usaLlaves = /\.json$/i.test(archivo) || /[{}]/.test(linea)
    const sentencia = (usaLlaves ? sentenciaPorLlaves(texto, m.index) : null) ?? sentenciaPorBloque(texto, m.index)
    if (esSentenciaEni(sentencia)) exentos++
  }
  return { total, exentos, noExentos: total - exentos }
}
