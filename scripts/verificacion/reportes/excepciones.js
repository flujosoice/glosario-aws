// reportes/excepciones.js — textos y bloques del informe para las excepciones de certificacion.
// Comparte Markdown y HTML. Si resultado.json no trae el bloque `excepciones`, no aporta nada.
import { idiomaDe, etiquetaDictamen } from './idiomas.js'

const T = {
  es: {
    titulo: 'Excepciones aprobadas',
    intro: 'Decisiones documentadas que cambian el estado de un control sin modificar lo que detectó el motor. El estado original y la evidencia del motor se conservan en resultado.json.',
    campoArchivo: 'Excepciones',
    campoMotor: 'Dictamen del motor (sin excepciones)',
    lineaMotor: (etiq, pct) => `Dictamen del motor, sin excepciones: ${etiq}${pct === null || pct === undefined ? '' : ` (${pct} %)`}. El dictamen de este informe incluye las excepciones aprobadas.`,
    avisoVencidas: (ids) => `Hay excepciones vencidas que no se aplicaron: ${ids}. Renovarlas o corregir el hallazgo antes de usar este informe.`,
    avisoPendientes: (ids) => `Hay excepciones pendientes de confirmación: ${ids}. Este informe no debe usarse como certificación definitiva hasta confirmarlas.`,
    cols: ['Id', 'Control', 'Estado original', 'Estado resultante', 'Motivo', 'Responsable', 'Aprobado por', 'Fecha', 'Vence', 'Evidencia', 'Confirmación'],
    pendiente: 'Pendiente: ',
    confirmada: '—',
    sinAprobador: '—',
    subVencidas: 'Excepciones vencidas (no aplicadas)',
    subSinEfecto: 'Excepciones sin efecto en este informe',
    colsOtras: ['Id', 'Control', 'Vence', 'Razón']
  },
  en: {
    titulo: 'Approved exceptions',
    intro: 'Documented decisions that change a control state without altering what the engine detected. The original state and the engine evidence are kept in resultado.json.',
    campoArchivo: 'Exceptions',
    campoMotor: 'Engine verdict (without exceptions)',
    lineaMotor: (etiq, pct) => `Engine verdict, without exceptions: ${etiq}${pct === null || pct === undefined ? '' : ` (${pct} %)`}. The verdict in this report includes the approved exceptions.`,
    avisoVencidas: (ids) => `Expired exceptions were not applied: ${ids}. Renew them or fix the finding before using this report.`,
    avisoPendientes: (ids) => `Exceptions pending confirmation: ${ids}. Do not use this report as a final certification until they are confirmed.`,
    cols: ['Id', 'Control', 'Original status', 'Resulting status', 'Reason', 'Owner', 'Approved by', 'Date', 'Expires', 'Evidence', 'Confirmation'],
    pendiente: 'Pending: ',
    confirmada: '—',
    sinAprobador: '—',
    subVencidas: 'Expired exceptions (not applied)',
    subSinEfecto: 'Exceptions with no effect in this report',
    colsOtras: ['Id', 'Control', 'Expires', 'Reason']
  }
}

function tx (r) { return T[idiomaDe(r.proyecto?.idioma)] }

/** Hay bloque de excepciones con algo que mostrar. */
export function hayExcepciones (r) {
  const e = r.excepciones
  return Boolean(e) && (e.aplicadas?.length || e.vencidas?.length || e.sin_efecto?.length || e.no_aplica?.length)
}

/** Linea de comparacion con el dictamen del motor; '' si no hubo excepciones aplicadas. */
export function lineaDictamenMotor (r) {
  if (!r.excepciones?.aplicadas?.length || !r.dictamen_motor) return ''
  const t = tx(r)
  const etiq = etiquetaDictamen(r.dictamen_motor.dictamen, r.proyecto.alcance, r.proyecto.idioma)
  return t.lineaMotor(etiq, r.dictamen_motor.puntuacion_total)
}

/** Filas de ficha tecnica y avisos. null si no hay bloque de excepciones. */
export function filasExcepciones (r) {
  const e = r.excepciones
  if (!e) return null
  const t = tx(r)
  const filas = [[t.campoArchivo, `${e.archivo} (sha256 ${String(e.sha256 || '').slice(0, 16)})`]]
  if (e.aplicadas?.length && r.dictamen_motor) {
    const etiq = etiquetaDictamen(r.dictamen_motor.dictamen, r.proyecto.alcance, r.proyecto.idioma)
    filas.push([t.campoMotor, `${etiq}${r.dictamen_motor.puntuacion_total === null ? '' : ` (${r.dictamen_motor.puntuacion_total} %)`}`])
  }
  const avisos = []
  if (e.vencidas?.length) avisos.push({ nivel: 'alerta', texto: t.avisoVencidas(e.vencidas.map(x => x.id).join(', ')) })
  if (e.pendientes_confirmar?.length) avisos.push({ nivel: 'alerta', texto: t.avisoPendientes(e.pendientes_confirmar.join(', ')) })
  return { filas, avisos }
}

/**
 * Datos de las tablas de la subseccion, ya traducidos.
 * @param {(estado: string) => string} nombreEstado
 */
export function tablasExcepciones (r, nombreEstado) {
  const e = r.excepciones
  if (!hayExcepciones(r)) return null
  const t = tx(r)
  const aplicadas = (e.aplicadas || []).map(x => [
    x.id, x.control, nombreEstado(x.estado_original), nombreEstado(x.estado_resultante), x.motivo,
    x.responsable, x.aprobado_por || t.sinAprobador, x.fecha, x.vence, x.evidencia.join('; '),
    x.pendiente_confirmar ? `${t.pendiente}${x.pendiente_confirmar}` : t.confirmada
  ])
  const otras = (lista) => lista.map(x => [x.id, x.control, x.vence, x.razon])
  return {
    titulo: t.titulo,
    intro: t.intro,
    cols: t.cols,
    aplicadas,
    subVencidas: t.subVencidas,
    subSinEfecto: t.subSinEfecto,
    colsOtras: t.colsOtras,
    vencidas: otras(e.vencidas || []),
    sinEfecto: otras([...(e.sin_efecto || []), ...(e.no_aplica || [])])
  }
}
