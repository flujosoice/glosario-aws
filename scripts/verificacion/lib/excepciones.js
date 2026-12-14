// lib/excepciones.js — excepciones de certificacion versionadas y auditables.
//
// Una excepcion es una decision documentada (alcance, responsabilidad o riesgo aceptado)
// que cambia el estado de un hallazgo SIN ocultar lo que detecto el motor: el hallazgo
// conserva `estado_original` y `evidencia_motor`, y el informe muestra ambos dictamenes.
// Los falsos positivos del motor NO se resuelven aqui: se corrigen en el motor.
//
// Archivo: <proyecto>/.intelix/certification-exceptions.json (schemaVersion 1).

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

export const RUTA_EXCEPCIONES = path.join('.intelix', 'certification-exceptions.json')
export const ESTADOS_RESULTANTES = Object.freeze(['na-justificado', 'responsabilidad-intelix', 'diferido-piloto', 'parcial', 'cumplido'])
export const DESTINOS = Object.freeze(['qa', 'produccion'])

const ESTADOS_ABIERTOS = new Set(['no-cumplido', 'parcial'])
const PAT_ID = /^EXC-\d{3,}$/
const PAT_FECHA = /^\d{4}-\d{2}-\d{2}$/
// Evidencia que parece una ruta del repositorio: sin espacios y con separador o extension.
const PAT_RUTA = /^[^\s]+$/
const MIN_MOTIVO = 20
const DIA_MS = 86400000

export class ExcepcionesInvalidas extends Error {
  constructor (errores) {
    super(`Archivo de excepciones invalido (${errores.length} problema${errores.length === 1 ? '' : 's'}).`)
    this.errores = errores
  }
}

/** Lee el archivo. Devuelve null si no existe. Lanza ExcepcionesInvalidas si no es JSON. */
export function leerExcepciones (ruta) {
  if (!fs.existsSync(ruta)) return null
  const bruto = fs.readFileSync(ruta)
  let datos
  try {
    datos = JSON.parse(bruto.toString('utf8'))
  } catch (error) {
    throw new ExcepcionesInvalidas([`No se pudo leer ${path.basename(ruta)} como JSON: ${error.message}`])
  }
  return { ruta, sha256: crypto.createHash('sha256').update(bruto).digest('hex'), datos }
}

function fechaValida (s) {
  if (typeof s !== 'string' || !PAT_FECHA.test(s)) return null
  const ms = Date.parse(`${s}T00:00:00Z`)
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== s) return null
  return ms
}

function mismaPersona (a, b) {
  return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()
}

function pareceRuta (s) {
  return PAT_RUTA.test(s) && (/[\\/]/.test(s) || /\.[A-Za-z0-9]{1,8}$/.test(s)) && !/^[a-z]+:\/\//i.test(s)
}

/**
 * Valida el contenido. Devuelve la lista de errores (vacia si es valido).
 * @param {object} datos contenido del JSON
 * @param {{ controles: Map<string,string>, raiz: string, cfg: object }} ctx
 *        controles: id -> criticidad de todos los controles de los estandares del perfil.
 */
export function validarExcepciones (datos, ctx) {
  const errores = []
  const cfgEx = ctx.cfg?.excepciones || {}
  const noExcepcionables = new Set(cfgEx.controles_no_excepcionables || [])
  const maxDias = Number.isFinite(cfgEx.max_vigencia_dias) ? cfgEx.max_vigencia_dias : 180

  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return ['El archivo debe ser un objeto JSON.']
  if (datos.schemaVersion !== 1) errores.push('schemaVersion debe ser 1.')
  if (!Array.isArray(datos.exceptions)) return [...errores, '"exceptions" debe ser una lista.']

  const ids = new Set()
  const vistos = []
  datos.exceptions.forEach((e, i) => {
    const et = e && typeof e.id === 'string' && e.id ? e.id : `#${i + 1}`
    const err = (m) => errores.push(`${et}: ${m}`)
    if (!e || typeof e !== 'object' || Array.isArray(e)) { errores.push(`#${i + 1}: la excepcion debe ser un objeto.`); return }

    if (typeof e.id !== 'string' || !PAT_ID.test(e.id)) err('id obligatorio con formato EXC-NNN.')
    else if (ids.has(e.id)) err('id duplicado.')
    else ids.add(e.id)

    const criticidad = ctx.controles.get(e.control)
    if (typeof e.control !== 'string' || !criticidad) err(`control inexistente en los estandares del perfil: "${String(e.control)}".`)
    if (noExcepcionables.has(e.control)) err(`el control ${e.control} no admite excepciones.`)

    if (!ESTADOS_RESULTANTES.includes(e.estado_resultante)) err(`estado_resultante debe ser uno de: ${ESTADOS_RESULTANTES.join(', ')}.`)
    if (e.estado_resultante === 'cumplido' && criticidad === 'Critico') err('un control Critico no puede pasar a "cumplido" por excepcion.')

    if (typeof e.motivo !== 'string' || e.motivo.trim().length < MIN_MOTIVO) err(`motivo obligatorio (minimo ${MIN_MOTIVO} caracteres).`)
    if (typeof e.responsable !== 'string' || !e.responsable.trim()) err('responsable obligatorio.')

    const exigeAprobador = criticidad === 'Critico' || criticidad === 'Alto' || e.estado_resultante === 'cumplido'
    if (exigeAprobador) {
      if (typeof e.aprobado_por !== 'string' || !e.aprobado_por.trim()) err('aprobado_por obligatorio (control Critico/Alto o estado "cumplido").')
      else if (mismaPersona(e.aprobado_por, e.responsable)) err('aprobado_por debe ser distinto de responsable.')
    } else if (e.aprobado_por !== undefined && typeof e.aprobado_por !== 'string') err('aprobado_por debe ser texto.')

    const f = fechaValida(e.fecha)
    const v = fechaValida(e.vence)
    if (f === null) err('fecha obligatoria con formato YYYY-MM-DD.')
    if (v === null) err('vence obligatorio con formato YYYY-MM-DD.')
    if (f !== null && v !== null) {
      if (v < f) err('vence no puede ser anterior a fecha.')
      else if ((v - f) / DIA_MS > maxDias) err(`la vigencia maxima es de ${maxDias} dias desde fecha.`)
    }

    if (!Array.isArray(e.evidencia) || e.evidencia.length === 0 || e.evidencia.some(x => typeof x !== 'string' || !x.trim())) {
      err('evidencia obligatoria: lista no vacia de textos.')
    } else {
      for (const x of e.evidencia) {
        if (!pareceRuta(x.trim())) continue
        const destino = path.resolve(ctx.raiz, x.trim())
        const rel = path.relative(ctx.raiz, destino)
        if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(destino)) err(`la ruta de evidencia no existe en el repositorio: "${x.trim().slice(0, 120)}".`)
      }
    }

    if (e.pendiente_confirmar !== undefined && (typeof e.pendiente_confirmar !== 'string' || !e.pendiente_confirmar.trim())) err('pendiente_confirmar debe ser un texto no vacio.')

    let aplicaA = ['qa']
    if (e.aplica_a !== undefined) {
      if (!Array.isArray(e.aplica_a) || e.aplica_a.length === 0 || e.aplica_a.some(d => !DESTINOS.includes(d))) err(`aplica_a debe ser una lista con valores de: ${DESTINOS.join(', ')}.`)
      else aplicaA = e.aplica_a
    }
    for (const otro of vistos) {
      if (otro.control === e.control && otro.aplicaA.some(d => aplicaA.includes(d))) err(`control ${e.control} ya tiene una excepcion (${otro.id}) para el mismo destino.`)
    }
    vistos.push({ id: et, control: e.control, aplicaA })
  })
  return errores
}

/**
 * Aplica las excepciones validas sobre una COPIA de los hallazgos.
 * @returns {{ hallazgosPorCategoria: object, resumen: object }}
 */
export function aplicarExcepciones (hallazgosPorCategoria, datos, { destino, hoy, archivo, sha256 }) {
  const resumen = { archivo, sha256, aplicadas: [], vencidas: [], sin_efecto: [], no_aplica: [], pendientes_confirmar: [], detalle: [] }
  const copia = {}
  const porId = new Map()
  for (const [cat, lista] of Object.entries(hallazgosPorCategoria)) {
    copia[cat] = lista.map(h => ({ ...h }))
    for (const h of copia[cat]) porId.set(h.id, h)
  }

  for (const e of datos.exceptions) {
    const base = {
      id: e.id, control: e.control, estado_resultante: e.estado_resultante, motivo: e.motivo.trim(),
      responsable: e.responsable.trim(), aprobado_por: e.aprobado_por?.trim() ?? null,
      fecha: e.fecha, vence: e.vence, evidencia: e.evidencia.map(x => x.trim()),
      pendiente_confirmar: e.pendiente_confirmar?.trim() ?? null, aplica_a: e.aplica_a ?? ['qa']
    }
    if (!base.aplica_a.includes(destino)) {
      resumen.no_aplica.push({ ...base, razon: `La excepcion aplica a ${base.aplica_a.join(', ')}; este informe es para ${destino}.` })
      continue
    }
    if (e.vence < hoy) {
      resumen.vencidas.push({ ...base, razon: `Vencio el ${e.vence}; no se aplica.` })
      continue
    }
    const h = porId.get(e.control)
    if (!h) {
      resumen.sin_efecto.push({ ...base, razon: 'El control no esta en este informe (fuera de alcance para el stack).' })
      continue
    }
    if (!ESTADOS_ABIERTOS.has(h.estado)) {
      resumen.sin_efecto.push({ ...base, razon: `El control ya esta en estado "${h.estado}"; no hay nada que exceptuar.` })
      continue
    }
    if (h.estado === e.estado_resultante) {
      resumen.sin_efecto.push({ ...base, razon: `El control ya esta en estado "${h.estado}".` })
      continue
    }
    h.estado_original = h.estado
    h.evidencia_motor = h.evidencia
    h.estado = e.estado_resultante
    h.excepcion = e.id
    h.evidencia = `Excepcion ${e.id}: ${base.motivo} | Evidencia del motor: ${h.evidencia}`
    const ap = { ...base, estado_original: h.estado_original }
    resumen.aplicadas.push(ap)
    if (ap.pendiente_confirmar) resumen.pendientes_confirmar.push(e.id)
  }
  return { hallazgosPorCategoria: copia, resumen }
}

/** Fecha de hoy en UTC (YYYY-MM-DD). */
export function hoyUtc () {
  return new Date().toISOString().slice(0, 10)
}

/** Mapa id -> criticidad con los controles de las definiciones de estandares. */
export function mapaControles (definiciones) {
  const m = new Map()
  for (const d of definiciones) for (const s of d.estandares || []) m.set(s.id, s.criticidad)
  return m
}
