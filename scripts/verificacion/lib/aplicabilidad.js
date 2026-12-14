// lib/aplicabilidad.js — decide que controles aplican al proyecto auditado.
//
// Combina dos fuentes:
//   1) La politica declarada (.intelix/applicability-policy.json), si existe.
//   2) El stack detectado en el repositorio (lib/ingesta.js -> presencia).
//
// Los controles que no aplican al stack se retiran del dictamen y del informe:
// el motor solo evalua lo que puede evaluarse en este proyecto. Quedan registrados
// en resultado.json (aplicabilidad.evaluacion.controles_excluidos) para trazabilidad.

export const MODOS_APLICABILIDAD = Object.freeze(['auto', 'completa'])

/**
 * Determina la ruta de verificacion y el alcance de controles.
 *
 * @param {object|null} politica  Politica de aplicabilidad (o null si no existe).
 * @param {object} presencia      ingesta.presencia.
 * @param {string} modo           'auto' (por defecto) | 'completa' (comportamiento anterior).
 * @returns {{ ruta: 'movil'|'general', perfil: string, stack: string[], excluir: Map<string,string> }}
 */
export function resolverAplicabilidad (politica, presencia, modo = 'auto') {
  const politicaMovil = politica?.technicalProfiles?.mobileKmp === 'applicable'
  const politicaAws = politica?.technicalProfiles?.awsWebSamReact === 'applicable'
  const stack = etiquetasStack(presencia)

  if (modo === 'completa') {
    return {
      ruta: politicaMovil ? 'movil' : 'general',
      perfil: politicaMovil ? 'mobile-kmp' : 'aws-web-sam-react',
      stack,
      excluir: new Map()
    }
  }

  // Movil KMP: lo declara la politica o se detecta Gradle/Kotlin sin otro stack.
  // Una app React Native declarada como "mobile" no es KMP: sigue la ruta general.
  const soloKmp = presencia.tiene_kmp && !presencia.tiene_frontend_web &&
    !presencia.tiene_servidor_node && !presencia.tiene_servidor_python
  if ((politicaMovil && !presencia.tiene_react_native) || (!politica && soloKmp)) {
    return { ruta: 'movil', perfil: 'mobile-kmp', stack, excluir: new Map() }
  }

  const infra = politicaAws || presencia.tiene_iac_sam || presencia.tiene_docker ||
    presencia.tiene_iac_otra || presencia.tiene_amplify
  const web = presencia.tiene_frontend_web
  const servidor = presencia.tiene_servidor_node || presencia.tiene_servidor_python
  const frontend = web || presencia.tiene_react_native

  const excluir = new Map()
  const fuera = (ids, motivo) => { for (const id of ids) excluir.set(id, motivo) }

  if (!infra) {
    fuera(['INFRA1', 'INFRA2', 'INFRA3', 'INFRA4', 'INFRA5', 'INFRA6'],
      'Sin infraestructura como codigo ni politica AWS declarada: la infraestructura no forma parte de este repositorio.')
    fuera(['R4'], 'Sin infraestructura como codigo: no hay politicas IAM que evaluar.')
  }
  if (!infra && !web) {
    fuera(['P1', 'P2', 'P2b', 'P4'],
      'Sin frontend web ni infraestructura propia: el perimetro publico (WAF, TLS, HSTS, IdP) no esta en este repositorio.')
  }
  if (!presencia.tiene_servidor_python && !(presencia.tiene_servidor_node && infra)) {
    fuera(['COD1'], 'Sin backend Python ni backend desplegado en infraestructura AWS declarada.')
  }
  if (!frontend) fuera(['COD2'], 'Sin capa de frontend.')
  if (!web) {
    fuera(['COD3'], 'Sin frontend web: el Design System web no aplica.')
    fuera(['C5', 'C6', 'C9', 'C13'], 'Sin frontend web: los controles de navegador no aplican.')
  }
  if (!web && !servidor) {
    fuera(['C4', 'C4b', 'C7', 'C7b', 'C12', 'R3', 'R6', 'P3'],
      'Sin frontend web ni servidor propio: no hay sesion, cabeceras ni endpoints que evaluar.')
  }
  if (!servidor && !infra) fuera(['DEVOPS3'], 'Sin servicio desplegable propio: el health check no aplica.')

  return {
    ruta: 'general',
    perfil: excluir.size === 0 ? 'aws-web-sam-react' : 'por-stack',
    stack,
    excluir
  }
}

export const RESPONSABLES_DEVOPS = Object.freeze(['proyecto', 'intelix'])

// Controles de pipeline y despliegue: cuando Intelix provee el CI/CD, se informan
// en el acta pero no restan puntos al codigo del proyecto.
export const CONTROLES_PIPELINE = Object.freeze(['DEVOPS1', 'DEVOPS2', 'R5'])
const ESTADOS_ABIERTOS = new Set(['no-cumplido', 'parcial'])

/**
 * Con responsable 'intelix', los controles de pipeline abiertos pasan a
 * 'responsabilidad-intelix' (estado que no penaliza). Los cumplidos se conservan.
 * Devuelve los ids reasignados.
 */
export function aplicarResponsabilidad (hallazgosPorCategoria, responsable = 'proyecto') {
  const reasignados = []
  if (responsable !== 'intelix') return reasignados
  for (const hallazgos of Object.values(hallazgosPorCategoria)) {
    for (const h of hallazgos) {
      if (!CONTROLES_PIPELINE.includes(h.id) || !ESTADOS_ABIERTOS.has(h.estado)) continue
      reasignados.push({ id: h.id, estado_original: h.estado })
      h.estado_original = h.estado
      h.estado = 'responsabilidad-intelix'
      h.evidencia = `Pipeline y despliegue a cargo de Intelix; no resta puntos al proyecto. ${h.evidencia}`
    }
  }
  return reasignados
}

/** Retira los controles excluidos y descarta las categorias que quedan vacias. */
export function aplicarExclusiones (hallazgosPorCategoria, excluir) {
  const filtrados = {}
  const excluidos = []
  for (const [cat, hallazgos] of Object.entries(hallazgosPorCategoria)) {
    const quedan = []
    for (const h of hallazgos) {
      if (excluir.has(h.id)) excluidos.push({ id: h.id, categoria: cat, motivo: excluir.get(h.id) })
      else quedan.push(h)
    }
    if (quedan.length > 0) filtrados[cat] = quedan
  }
  return { hallazgosPorCategoria: filtrados, excluidos }
}

function etiquetasStack (p) {
  const s = []
  if (p.tiene_react_native) s.push(p.tiene_expo ? 'react-native-expo' : 'react-native')
  if (p.tiene_kmp) s.push('kotlin-gradle')
  if (p.tiene_frontend_web) s.push('frontend-web')
  if (p.tiene_servidor_node) s.push('servidor-node')
  if (p.tiene_servidor_python) s.push('servidor-python')
  if (p.tiene_iac_sam) s.push('aws-sam')
  if (p.tiene_iac_otra) s.push('iac-otra')
  if (p.tiene_docker) s.push('docker')
  if (p.tiene_amplify) s.push('aws-amplify')
  return s
}
