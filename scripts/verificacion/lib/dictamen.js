// lib/dictamen.js — motor de puntuacion y dictamen
// Estados: cumplido | no-cumplido | parcial | na-justificado | diferido-piloto | no-verificable |
//          responsabilidad-intelix (se informa pero no penaliza: lo provee Intelix, no el proyecto)

const PUNTaje_ESTADO = {
  'cumplido': 1,
  'parcial': 0.5,
  'no-cumplido': 0
}
// Estados sin evidencia: no restan puntos, pero en alcance completo bloquean el dictamen favorable.
const ESTADOS_PENDIENTES = new Set(['diferido-piloto', 'no-verificable'])
const NO_PENALIZA = new Set(['na-justificado', 'diferido-piloto', 'no-verificable', 'responsabilidad-intelix'])

// Codigos de dictamen que el motor escribe en resultado.json y en consola.
// Fuente unica: el resto del motor importa esta tabla en vez de repetir el texto.
// El codigo es neutro: no lleva la puerta. La puerta (calidad/QA o produccion)
// se deriva de proyecto.alcance ('estandares' por defecto, 'completo').
export const DICTAMENES = Object.freeze({
  APTO: 'Apto',
  CON_OBSERVACIONES: 'Con observaciones',
  NO_APTO: 'No apto'
})

// Compatibilidad de lectura: codigos previos (mayusculas sostenidas y variante
// con "para QA") mapeados al codigo neutro. Solo para leer resultados existentes.
export const COMPAT_DICTAMENES = Object.freeze({
  'APTO PARA QA': DICTAMENES.APTO,
  'CON OBSERVACIONES': DICTAMENES.CON_OBSERVACIONES,
  'NO APTO PARA QA': DICTAMENES.NO_APTO,
  'Apto para QA': DICTAMENES.APTO,
  'No apto para QA': DICTAMENES.NO_APTO
})

// Devuelve el codigo neutro para un codigo vigente o legacy; cualquier otro valor se devuelve tal cual.
export function normalizarDictamen (codigo) {
  return Object.prototype.hasOwnProperty.call(COMPAT_DICTAMENES, codigo) ? COMPAT_DICTAMENES[codigo] : codigo
}

// Alcance efectivo: 'completo' (puerta a produccion); cualquier otro valor,
// ausente o desconocido se trata como 'estandares' (puerta a calidad).
export function alcanceEfectivo (alcance) {
  return alcance === 'completo' ? 'completo' : 'estandares'
}

// Valores aceptados por --alcance. El analizador rechaza cualquier otro (exit 3).
export const ALCANCES = Object.freeze(['estandares', 'completo'])

// Destino de la certificacion (codigo estable en resultado.json): 'produccion' con
// alcance 'completo'; 'qa' con 'estandares', ausente o desconocido (via alcanceEfectivo).
export function destinoCertificacion (alcance) {
  return alcanceEfectivo(alcance) === 'completo' ? 'produccion' : 'qa'
}

// Puerta en texto de negocio (con acentos RAE) para el motivo.
function puertaMotivo (alcance) {
  return alcanceEfectivo(alcance) === 'completo' ? 'producción' : 'calidad'
}

// Puerta en consola (sin acentos).
export function puertaConsola (alcance) {
  return alcanceEfectivo(alcance) === 'completo' ? 'para produccion' : 'para QA'
}

// Ponderar por criticidad: Critico=3, Alto=2, Medio=1, Bajo=0.5
const PESO_CRITICIDAD = { 'Critico': 3, 'Alto': 2, 'Medio': 1, 'Bajo': 0.5 }

// Desglose de una categoria: que controles puntuaron, cuanto valio cada uno y
// que regla fijo el resultado. Es la justificacion de la nota que imprime el acta.
export function desglosarCategoria (hallazgos, cfg) {
  const evaluables = hallazgos.filter(h => !NO_PENALIZA.has(h.estado))
  const controles = evaluables.map(h => {
    const peso = PESO_CRITICIDAD[h.criticidad] || 1
    return { id: h.id, estado: h.estado, criticidad: h.criticidad, peso, puntos: (PUNTaje_ESTADO[h.estado] ?? 0) * peso }
  })
  const puntos = controles.reduce((s, c) => s + c.puntos, 0)
  const posibles = controles.reduce((s, c) => s + c.peso, 0)
  const base = posibles > 0 ? Math.round((puntos / posibles) * 100) : null
  const disparadores = evaluables.filter(h => h.criticidad === 'Critico' && h.estado === 'no-cumplido').map(h => h.id)
  const fijaCero = disparadores.length > 0 && cfg.reglas_dictamen.critico_no_cumplido_fija_categoria_en_cero
  return {
    controles,
    no_puntuan: hallazgos.filter(h => NO_PENALIZA.has(h.estado)).map(h => ({ id: h.id, estado: h.estado })),
    puntos,
    posibles,
    porcentaje_base: base,
    porcentaje: fijaCero ? 0 : base,
    regla: fijaCero ? 'critico-abierto-fija-cero' : null,
    disparadores: fijaCero ? disparadores : []
  }
}

// Calcula el % de una categoria: promedio ponderado de los estados que si penalizan.
// Un critico no-cumplido fija la categoria en 0.
export function puntuarCategoria (hallazgos, cfg) {
  const d = desglosarCategoria(hallazgos, cfg)
  if (d.controles.length === 0) return { porcentaje: null, evaluados: 0 }
  if (d.regla) return { porcentaje: 0, evaluados: d.controles.length, critico_abierto: true }
  return { porcentaje: d.porcentaje, evaluados: d.controles.length, critico_abierto: false }
}

// alcance: 'estandares' (por defecto) o 'completo'; solo cambia la puerta citada en motivo.
export function calcularDictamen (hallazgosPorCategoria, cfg, alcance = 'estandares', simular = true) {
  const puerta = puertaMotivo(alcance)
  const pesos = cfg.pesos
  const categorias = {}
  const desglose = {}
  const terminos = []
  let totalPonderado = 0
  let pesoAcumulado = 0
  let hayCriticoAbierto = false

  for (const [cat, hallazgos] of Object.entries(hallazgosPorCategoria)) {
    const r = puntuarCategoria(hallazgos, cfg)
    categorias[cat] = { peso: pesos[cat] ?? 0, ...r }
    desglose[cat] = { peso: pesos[cat] ?? 0, ...desglosarCategoria(hallazgos, cfg) }
    if (r.critico_abierto) hayCriticoAbierto = true
    if (r.porcentaje !== null) {
      totalPonderado += r.porcentaje * (pesos[cat] ?? 0)
      pesoAcumulado += (pesos[cat] ?? 0)
      terminos.push({ categoria: cat, porcentaje: r.porcentaje, peso: pesos[cat] ?? 0 })
    }
  }

  const puntuacionTotal = pesoAcumulado > 0 ? Math.round(totalPonderado / pesoAcumulado) : null
  // Justificacion de la nota: mismos numeros del calculo, sin recalcular en los reportes.
  const calculo = {
    umbrales: { ...cfg.umbrales },
    categorias: desglose,
    formula: {
      terminos,
      suma_ponderada: totalPonderado,
      suma_pesos: pesoAcumulado,
      valor_exacto: pesoAcumulado > 0 ? Math.round((totalPonderado / pesoAcumulado) * 10) / 10 : null,
      puntuacion_total: puntuacionTotal
    }
  }

  // contar altos no cumplidos por categoria
  let categoriasConVariosAltos = false
  for (const hallazgos of Object.values(hallazgosPorCategoria)) {
    const altos = hallazgos.filter(h => h.criticidad === 'Alto' && h.estado === 'no-cumplido').length
    if (altos > cfg.reglas_dictamen.max_altos_por_categoria_con_observaciones) categoriasConVariosAltos = true
  }

  // POL-DES-001 v1.1 (9.1, 9.6): sin evidencia no hay veredicto favorable para produccion.
  // En alcance completo, un control diferido o no verificable queda "pendiente de evidencia".
  const pendientesEvidencia = alcanceEfectivo(alcance) === 'completo'
    ? Object.values(hallazgosPorCategoria).flat()
      .filter(h => ESTADOS_PENDIENTES.has(h.estado)).map(h => ({ id: h.id, estado: h.estado }))
    : []
  const pendientesBloquean = cfg.reglas_dictamen.pendientes_bloquean_produccion === true && pendientesEvidencia.length > 0
  calculo.pendientes_evidencia = pendientesEvidencia
  let dictamen, motivo
  if (hayCriticoAbierto && cfg.reglas_dictamen.critico_no_cumplido_fuerza_no_apto) {
    dictamen = DICTAMENES.NO_APTO
    motivo = `Hay hallazgos críticos abiertos en este desarrollo. El dictamen es No apto para ${puerta}.`
  } else if (pendientesBloquean) {
    dictamen = DICTAMENES.NO_APTO
    motivo = `Hay ${pendientesEvidencia.length} controles pendientes de evidencia (${pendientesEvidencia.map(p => p.id).join(', ')}). Cada uno se cierra con evidencia, se justifica como no aplica con evidencia o se registra como desviacion. El dictamen es No apto para ${puerta}.`
  } else if (puntuacionTotal !== null && puntuacionTotal >= cfg.umbrales.apto) {
    dictamen = DICTAMENES.APTO
    motivo = `Puntuación ${puntuacionTotal} %. No hay hallazgos críticos abiertos. El dictamen es Apto para ${puerta}.`
  } else if (puntuacionTotal !== null && puntuacionTotal >= cfg.umbrales.con_observaciones && !categoriasConVariosAltos) {
    dictamen = DICTAMENES.CON_OBSERVACIONES
    motivo = `Puntuación ${puntuacionTotal} %. El dictamen es Con observaciones. Corresponde un plan de corrección de los hallazgos de esta certificación.`
  } else {
    dictamen = DICTAMENES.NO_APTO
    motivo = puntuacionTotal === null
      ? 'No hay controles evaluables suficientes para emitir dictamen sobre este desarrollo.'
      : `Puntuación ${puntuacionTotal} %. El dictamen es No apto para ${puerta}.`
  }

  // Que pasaria si se corrigen los criticos abiertos: explica en el acta por que no pasa.
  if (simular && hayCriticoAbierto) {
    const criticos = Object.values(hallazgosPorCategoria).flat()
      .filter(h => h.criticidad === 'Critico' && h.estado === 'no-cumplido').map(h => h.id)
    const corregidos = Object.fromEntries(Object.entries(hallazgosPorCategoria).map(([cat, hs]) => [
      cat, hs.map(h => criticos.includes(h.id) ? { ...h, estado: 'cumplido' } : h)
    ]))
    const sim = calcularDictamen(corregidos, cfg, alcance, false)
    calculo.sin_criticos = { criticos, puntuacion_total: sim.puntuacion_total, dictamen: sim.dictamen }
  }

  return { puntuacion_total: puntuacionTotal, dictamen, motivo, categorias, critico_abierto: hayCriticoAbierto, calculo }
}