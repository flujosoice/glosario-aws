// Textos del informe. Cada idioma trae su gramatica y su ortografia.
// El informe se arma solo con el resultado de esta ejecucion.
import { DICTAMENES, normalizarDictamen, alcanceEfectivo, destinoCertificacion } from '../lib/dictamen.js'

// Mapeo unico (codigo neutro de dictamen, alcance, idioma) -> etiqueta visible del acta.
// El codigo de resultado.json es neutro y no cambia con el alcance; la puerta
// (QA o produccion) la agrega la etiqueta. El alcance se resuelve con alcanceEfectivo
// ('completo' o, ausente/desconocido, 'estandares').
const ETIQUETAS_DICTAMEN = Object.freeze({
  es: Object.freeze({
    estandares: Object.freeze({
      [DICTAMENES.APTO]: 'Apto para QA',
      [DICTAMENES.CON_OBSERVACIONES]: 'Con observaciones',
      [DICTAMENES.NO_APTO]: 'No apto para QA'
    }),
    completo: Object.freeze({
      [DICTAMENES.APTO]: 'Apto para producción',
      [DICTAMENES.CON_OBSERVACIONES]: 'Con observaciones',
      [DICTAMENES.NO_APTO]: 'No apto para producción'
    })
  }),
  en: Object.freeze({
    estandares: Object.freeze({
      [DICTAMENES.APTO]: 'Fit for QA',
      [DICTAMENES.CON_OBSERVACIONES]: 'With observations',
      [DICTAMENES.NO_APTO]: 'Not fit for QA'
    }),
    completo: Object.freeze({
      [DICTAMENES.APTO]: 'Fit for production',
      [DICTAMENES.CON_OBSERVACIONES]: 'With observations',
      [DICTAMENES.NO_APTO]: 'Not fit for production'
    })
  })
})

// Destino de la promocion segun el alcance, para las frases del resumen.
const DESTINO = Object.freeze({
  es: Object.freeze({ estandares: 'calidad', completo: 'producción' }),
  en: Object.freeze({ estandares: 'quality', completo: 'production' })
})

// Fila "Destino de la certificación" de la ficha tecnica, indexada por el codigo
// estable de proyecto.destino ('qa' | 'produccion') y la nota de destino asumido.
const DESTINO_CERTIFICACION = Object.freeze({
  es: Object.freeze({
    campo: 'Destino de la certificación',
    qa: 'Pase a QA',
    produccion: 'Pase a producción',
    asumido: 'Destino asumido por defecto (no se indicó el alcance).'
  }),
  en: Object.freeze({
    campo: 'Certification target',
    qa: 'Promotion to QA',
    produccion: 'Promotion to production',
    asumido: 'Target assumed by default (scope was not specified).'
  })
})

/**
 * Fila del destino para la ficha tecnica. Usa proyecto.destino; si falta o no
 * es reconocido (resultado.json previos), lo deriva de proyecto.alcance.
 * La nota solo aplica si alcance_indicado es estrictamente false.
 */
export function filaDestino (proyecto, idioma) {
  const p = proyecto || {}
  const tabla = DESTINO_CERTIFICACION[idiomaDe(idioma)]
  const codigo = p.destino === 'qa' || p.destino === 'produccion'
    ? p.destino
    : destinoCertificacion(p.alcance)
  return {
    campo: tabla.campo,
    valor: tabla[codigo],
    nota: p.alcance_indicado === false ? tabla.asumido : null
  }
}

// Identidad del motor que genero el informe y plantilla del proyecto auditado. Texto unico
// para Markdown y HTML. Si un dato no se pudo determinar se dice; nunca se inventa.
const MOTOR = Object.freeze({
  es: Object.freeze({
    campoVersion: 'Versión del motor de certificación',
    campoPublicacion: 'Estado de publicación del motor',
    campoHuella: 'Huella del motor (SHA-256)',
    campoPlantilla: 'Plantilla del proyecto auditado',
    nd: 'n/d',
    commit: 'Commit',
    fechaPublicacion: 'Fecha de publicación',
    fechaCommit: 'Fecha del commit',
    sinIdentidad: 'No determinada: no hay repositorio de la plantilla ni lock junto al motor que se ejecutó',
    huellaNd: 'No determinada',
    coincide: 'coincide con la huella registrada en el lock',
    noCoincide: 'NO coincide con la huella registrada en el lock',
    sinReferencia: 'el lock no trae huella de referencia',
    calculada: 'calculada al ejecutar',
    fuente: 'fuente',
    fuentes: Object.freeze({
      'repositorio-plantilla': 'repositorio de la plantilla',
      'template-lock': 'lock de plantilla junto al motor',
      calculado: 'sin repositorio ni lock junto al motor',
      'no-determinado': 'sin datos'
    }),
    estados: Object.freeze({
      publicada: tag => `✅ Versión publicada (tag ${tag})`,
      prerelease: tag => `🟡 Versión de prueba (tag ${tag})`,
      'no-publicada': (v, rama) => `🟡 Versión no publicada: sin tag v${v}${rama ? ` (rama ${rama})` : ''}`,
      'con-cambios-locales': () => '🛑 Con cambios locales sin publicar',
      'no-determinada': () => 'Publicación no determinada'
    }),
    estadosCortos: Object.freeze({
      publicada: 'publicada',
      prerelease: 'versión de prueba',
      'no-publicada': 'no publicada',
      'con-cambios-locales': 'con cambios locales',
      'no-determinada': 'publicación no determinada'
    }),
    plantillaSinLock: 'Sin lock de intelix-cli: no generado con intelix-cli o anterior a la versión con lock',
    plantillaIlegible: 'El lock de intelix-cli del proyecto no se pudo leer',
    avisoModificado: 'El motor instalado difiere del publicado: fue modificado después de instalarse. No usar este informe como certificación oficial sin una revisión.',
    avisoCambiosRepo: 'El motor se ejecutó con cambios locales sin commitear: los estándares aplicados no están publicados. No usar este informe como certificación oficial.',
    avisoArbol: 'La plantilla de origen tenía cambios locales sin publicar cuando se instaló. No usar este informe como certificación oficial sin una revisión.',
    avisoNoPublicada: v => `Los estándares aplicados no corresponden a una versión publicada (tag v${v}). No usar este informe como certificación oficial.`,
    avisoPrerelease: tag => `Informe generado con una versión de prueba (tag ${tag}): válido para pruebas, no como certificación oficial.`,
    avisoNoDeterminada: 'No se pudo determinar si los estándares aplicados corresponden a una versión publicada.',
    avisoPlantilla: (p, m) => `El proyecto se generó con la plantilla v${p} y se evaluó con los estándares del motor v${m}.`,
    pie: 'Motor de certificación',
    pieSinIdentidad: 'versión no determinada',
    pieCommit: 'commit',
    pieHuella: 'huella'
  }),
  en: Object.freeze({
    campoVersion: 'Certification engine version',
    campoPublicacion: 'Engine release status',
    campoHuella: 'Engine fingerprint (SHA-256)',
    campoPlantilla: 'Template of the audited project',
    nd: 'n/a',
    commit: 'Commit',
    fechaPublicacion: 'Release date',
    fechaCommit: 'Commit date',
    sinIdentidad: 'Not determined: there is no template repository or lock next to the engine that ran',
    huellaNd: 'Not determined',
    coincide: 'matches the fingerprint recorded in the lock',
    noCoincide: 'does NOT match the fingerprint recorded in the lock',
    sinReferencia: 'the lock has no reference fingerprint',
    calculada: 'computed at run time',
    fuente: 'source',
    fuentes: Object.freeze({
      'repositorio-plantilla': 'template repository',
      'template-lock': 'template lock next to the engine',
      calculado: 'no repository or lock next to the engine',
      'no-determinado': 'no data'
    }),
    estados: Object.freeze({
      publicada: tag => `✅ Released version (tag ${tag})`,
      prerelease: tag => `🟡 Test version (tag ${tag})`,
      'no-publicada': (v, rama) => `🟡 Unreleased version: no tag v${v}${rama ? ` (branch ${rama})` : ''}`,
      'con-cambios-locales': () => '🛑 With unreleased local changes',
      'no-determinada': () => 'Release status not determined'
    }),
    estadosCortos: Object.freeze({
      publicada: 'released',
      prerelease: 'test version',
      'no-publicada': 'unreleased',
      'con-cambios-locales': 'with local changes',
      'no-determinada': 'release status not determined'
    }),
    plantillaSinLock: 'No intelix-cli lock: not generated with intelix-cli or older than the lock',
    plantillaIlegible: 'The project intelix-cli lock could not be read',
    avisoModificado: 'The installed engine differs from the published one: it was modified after installation. Do not use this report as an official certificate without a review.',
    avisoCambiosRepo: 'The engine ran with uncommitted local changes: the standards applied are not released. Do not use this report as an official certificate.',
    avisoArbol: 'The source template had unpublished local changes when it was installed. Do not use this report as an official certificate without a review.',
    avisoNoPublicada: v => `The standards applied are not a released version (tag v${v}). Do not use this report as an official certificate.`,
    avisoPrerelease: tag => `Report generated with a test version (tag ${tag}): valid for testing, not as an official certificate.`,
    avisoNoDeterminada: 'It could not be determined whether the standards applied are a released version.',
    avisoPlantilla: (p, m) => `The project was generated with template v${p} and assessed with engine standards v${m}.`,
    pie: 'Certification engine',
    pieSinIdentidad: 'version not determined',
    pieCommit: 'commit',
    pieHuella: 'fingerprint'
  })
})

const LONGITUD_HUELLA_VISIBLE = 16
const PUBLICADAS = new Set(['publicada', 'prerelease'])

function fechaVisible (iso) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(String(iso || ''))
  return m ? `${m[1]} ${m[2]} UTC` : null
}

function versionVisible (v) {
  return v ? `v${String(v).replace(/^v/i, '')}` : null
}

function filaPlantilla (m, plantilla) {
  if (!plantilla || typeof plantilla !== 'object') return null
  if (!plantilla.tieneLock) return m.plantillaSinLock
  if (plantilla.legible === false) return m.plantillaIlegible
  const fecha = fechaVisible(plantilla.publicadoUtc)
  return `${versionVisible(plantilla.intelixCli) ?? m.nd} | ${m.commit}: ${plantilla.commit ?? m.nd} | ${m.fechaCommit}: ${fecha ?? m.nd}`
}

/**
 * Filas, avisos y pie con la identidad del motor y la plantilla del proyecto auditado.
 * Devuelve null si el resultado no trae el bloque `motor` (resultado.json previos): el informe
 * se genera igual, sin esas filas. Cada aviso trae nivel 'alerta' o 'aviso'.
 */
export function filasMotor (motor, idioma, plantilla = null) {
  if (!motor || typeof motor !== 'object') return null
  const m = MOTOR[idiomaDe(idioma)]
  const version = versionVisible(motor.intelixCli)
  const v = version ? version.slice(1) : null
  const commit = motor.commit || null
  const fecha = fechaVisible(motor.publicadoUtc)
  const huella = motor.huellaSha256 ? String(motor.huellaSha256).slice(0, LONGITUD_HUELLA_VISIBLE) : null
  const estado = Object.prototype.hasOwnProperty.call(m.estados, motor.publicacion) ? motor.publicacion : 'no-determinada'
  const etiquetaFecha = PUBLICADAS.has(estado) ? m.fechaPublicacion : m.fechaCommit
  const fuente = m.fuentes[motor.origen] || m.fuentes['no-determinado']

  const valorVersion = version || commit || fecha
    ? `${version ?? m.nd} | ${m.commit}: ${commit ?? m.nd} | ${etiquetaFecha}: ${fecha ?? m.nd}`
    : m.sinIdentidad

  let textoEstado
  if (estado === 'publicada' || estado === 'prerelease') textoEstado = m.estados[estado](motor.tag || m.nd)
  else if (estado === 'no-publicada') textoEstado = m.estados[estado](v ?? m.nd, motor.rama)
  else textoEstado = m.estados[estado]()
  const valorPublicacion = `${textoEstado} · ${m.fuente}: ${fuente}`

  let estadoHuella = m.calculada
  if (motor.origen === 'template-lock') {
    if (motor.coincideConLock === true) estadoHuella = m.coincide
    else if (motor.coincideConLock === false) estadoHuella = m.noCoincide
    else estadoHuella = m.sinReferencia
  }
  const valorHuella = huella ? `${huella} · ${estadoHuella}` : m.huellaNd

  const filas = [
    [m.campoVersion, valorVersion],
    [m.campoPublicacion, valorPublicacion],
    [m.campoHuella, valorHuella]
  ]
  const valorPlantilla = filaPlantilla(m, plantilla)
  if (valorPlantilla) filas.push([m.campoPlantilla, valorPlantilla])

  const avisos = []
  if (motor.coincideConLock === false) avisos.push({ nivel: 'alerta', texto: m.avisoModificado })
  else if (estado === 'con-cambios-locales') {
    avisos.push({ nivel: 'alerta', texto: motor.origen === 'repositorio-plantilla' ? m.avisoCambiosRepo : m.avisoArbol })
  } else if (estado === 'no-publicada') avisos.push({ nivel: 'alerta', texto: m.avisoNoPublicada(v ?? m.nd) })
  else if (estado === 'prerelease') avisos.push({ nivel: 'aviso', texto: m.avisoPrerelease(motor.tag || m.nd) })
  else if (estado === 'no-determinada') avisos.push({ nivel: 'aviso', texto: m.avisoNoDeterminada })
  if (plantilla && plantilla.mismaVersionQueMotor === false) {
    avisos.push({ nivel: 'aviso', texto: m.avisoPlantilla(String(plantilla.intelixCli).replace(/^v/i, ''), v) })
  }

  const corto = m.estadosCortos[estado]
  const pie = version || commit || fecha
    ? `${m.pie} ${version ?? m.nd} · ${corto} · ${m.pieCommit} ${commit ?? m.nd} · ${etiquetaFecha.toLowerCase()} ${fecha ?? m.nd} · ${m.pieHuella} ${huella ?? m.nd}`
    : `${m.pie}: ${m.pieSinIdentidad} · ${m.pieHuella} ${huella ?? m.nd}`

  return { filas, avisos, pie, alerta: avisos.some(a => a.nivel === 'alerta') }
}
/**
 * Etiqueta visible del dictamen. Acepta el codigo neutro o uno previo
 * (mayusculas o con "para QA"), que se normaliza antes de buscar.
 * Codigo desconocido: se devuelve tal cual.
 */
export function etiquetaDictamen (codigo, alcance, idioma) {
  const normal = normalizarDictamen(codigo)
  const tabla = ETIQUETAS_DICTAMEN[idiomaDe(idioma)][alcanceEfectivo(alcance)]
  return Object.prototype.hasOwnProperty.call(tabla, normal) ? tabla[normal] : codigo
}

/** Destino de la promocion ("calidad"/"producción", "quality"/"production"). */
export function destinoDe (alcance, idioma) {
  return DESTINO[idiomaDe(idioma)][alcanceEfectivo(alcance)]
}

const es = {
  nd: 'N/D',
  titulo: 'Acta de Certificación de Cumplimiento de Estándares INTELIX',
  proyecto: 'Proyecto',
  ruta: 'Ruta auditada',
  exposicion: 'Exposición declarada',
  alcance: 'Alcance de la certificación',
  fecha: 'Fecha',
  metodo: 'Método',
  metodoValor: 'Verificación estática de solo lectura de este desarrollo. No ejecuta ni modifica el proyecto auditado.',
  dictamen: 'Dictamen',
  resumen: 'Resumen ejecutivo',
  puntuacion: 'Puntuación por categoría',
  categoria: 'Categoría',
  peso: 'Peso',
  cumplimiento: 'Cumplimiento',
  total: 'Total ponderado',
  criticos: 'Hallazgos críticos',
  detalle: 'Detalle de hallazgos',
  notas: 'Notas metodológicas',
  colId: 'ID',
  colCategoria: 'Categoría',
  colEstado: 'Estado',
  colCriticidad: 'Criticidad',
  colEvidencia: 'Evidencia',
  colRecomendacion: 'Corrección',
  cumplimiento: 'Cumplimiento',
  kicker: 'Certificación de estándares',
  bloquea: 'Qué impide promover a calidad',
  sinCriticos: 'Esta certificación no tiene hallazgos críticos abiertos.',
  sinAbiertos: 'No hay otros controles abiertos en esta certificación.',
  registro: 'Registro de controles',
  abiertos: 'Controles abiertos',
  resto: 'Controles que no penalizan esta certificación',
  filtrar: 'Ver',
  filtroTodos: 'Todos',
  filtroCriticos: 'Críticos',
  filtroAltos: 'Altos',
  filtroMedios: 'Medios',
  filtroAbiertos: 'Abiertos',
  pie: 'INTELIX · Análisis estático de solo lectura · El dictamen lo fija el motor de verificación',
  puntuacionLinea: (total, frase) => `Puntuación ponderada: **${total} %**. ${frase}`,
  categorias: { infraestructura: 'Infraestructura', codigo: 'Código', seguridad: 'Seguridad', devops: 'DevOps', movil: 'Móvil Kotlin/KMP' },
  estados: {
    'cumplido': 'Cumplido',
    'no-cumplido': 'No cumplido',
    'parcial': 'Parcial',
    'na-justificado': 'N/A justificado',
    'diferido-piloto': 'Diferido al piloto',
    'no-verificable': 'No verificable',
    'responsabilidad-intelix': 'Responsabilidad de Intelix'
  },
  criticidad: { 'Critico': 'Crítico', 'Alto': 'Alto', 'Medio': 'Medio', 'Bajo': 'Bajo' },
  alcances: {
    'estandares': 'Estándares (desarrollo, arquitectura, base de datos y seguridad)',
    'completo': 'Completo (estándares y pruebas de esta ejecución)'
  },
  exposiciones: {
    'publica': 'Pública (expuesta a Internet)',
    'corporativa': 'Corporativa (solo red interna)',
    'desconocida': 'No declarada'
  },
  notasLista: [
    'La evaluación es un análisis estático de este desarrollo. Los hallazgos marcados como **No verificable** requieren revisión manual.',
    'Los controles **N/A justificado** y **Diferido al piloto** no penalizan la puntuación y quedan listados en esta certificación.',
    'La auditoría se realizó en modo de solo lectura.'
  ],
  resumenDe (r) {
    const nombre = r.proyecto.nombre
    const total = r.dictamen.puntuacion_total ?? 'N/D'
    const alcance = this.alcances[r.proyecto.alcance] || this.alcances.estandares
    const expo = this.exposiciones[r.proyecto.exposicion] || this.exposiciones.desconocida
    const criticos = contar(r, 'Critico')
    const altos = contar(r, 'Alto')
    const codigo = normalizarDictamen(r.dictamen.dictamen)
    const etiqueta = etiquetaDictamen(r.dictamen.dictamen, r.proyecto.alcance, 'es')
    const destino = destinoDe(r.proyecto.alcance, 'es')
    let dictamen
    if (codigo === DICTAMENES.APTO) {
      dictamen = `El dictamen es ${etiqueta}. Este desarrollo puede promoverse a ${destino}.`
    } else if (codigo === DICTAMENES.CON_OBSERVACIONES) {
      dictamen = `El dictamen es ${etiqueta}. La promoción a ${destino} queda sujeta al plan de corrección de los hallazgos de esta certificación.`
    } else {
      dictamen = `El dictamen es ${etiqueta}. Este desarrollo no se promueve a ${destino}.`
    }
    const porQue = porQueEs(r)
    if (porQue) dictamen += ` ${porQue}`
    let frase = `Se certifica **${nombre}**. Alcance: ${alcance}. Exposición: ${expo}. Puntuación ponderada: ${total} %. ${dictamen}`
    if (criticos === 1) frase += ' En este desarrollo hay 1 hallazgo crítico abierto.'
    else if (criticos > 1) frase += ` En este desarrollo hay ${criticos} hallazgos críticos abiertos.`
    if (altos === 1) frase += ' En este desarrollo hay 1 hallazgo de severidad alta abierto.'
    else if (altos > 1) frase += ` En este desarrollo hay ${altos} hallazgos de severidad alta abiertos.`
    frase += ' El detalle figura en las secciones siguientes.'
    return { texto: frase, dictamen }
  }
}

const en = {
  nd: 'N/A',
  titulo: 'INTELIX Standards Compliance Certificate',
  proyecto: 'Project',
  ruta: 'Audited path',
  exposicion: 'Declared exposure',
  alcance: 'Certification scope',
  fecha: 'Date',
  metodo: 'Method',
  metodoValor: 'Read-only static verification of this development. It does not run or modify the audited project.',
  dictamen: 'Verdict',
  resumen: 'Executive summary',
  puntuacion: 'Score by category',
  categoria: 'Category',
  peso: 'Weight',
  cumplimiento: 'Compliance',
  total: 'Weighted total',
  criticos: 'Critical findings',
  detalle: 'Findings',
  notas: 'Method notes',
  colId: 'ID',
  colCategoria: 'Category',
  colEstado: 'Status',
  colCriticidad: 'Severity',
  colEvidencia: 'Evidence',
  colRecomendacion: 'Correction',
  cumplimiento: 'Compliance',
  kicker: 'Standards certification',
  bloquea: 'What blocks promotion to quality',
  sinCriticos: 'This certificate has no open critical findings.',
  sinAbiertos: 'There are no other open controls in this certificate.',
  registro: 'Control register',
  abiertos: 'Open controls',
  resto: 'Controls that do not reduce this score',
  filtrar: 'Show',
  filtroTodos: 'All',
  filtroCriticos: 'Critical',
  filtroAltos: 'High',
  filtroMedios: 'Medium',
  filtroAbiertos: 'Open',
  pie: 'INTELIX · Read-only static analysis · The engine sets the verdict',
  puntuacionLinea: (total, frase) => `Weighted score: **${total}%**. ${frase}`,
  categorias: { infraestructura: 'Infrastructure', codigo: 'Code', seguridad: 'Security', devops: 'DevOps', movil: 'Kotlin/KMP mobile' },
  estados: {
    'cumplido': 'Met',
    'no-cumplido': 'Not met',
    'parcial': 'Partial',
    'na-justificado': 'N/A, justified',
    'diferido-piloto': 'Deferred to pilot',
    'no-verificable': 'Not verifiable',
    'responsabilidad-intelix': 'Intelix responsibility'
  },
  criticidad: { 'Critico': 'Critical', 'Alto': 'High', 'Medio': 'Medium', 'Bajo': 'Low' },
  alcances: {
    'estandares': 'Standards (development, architecture, database, and security)',
    'completo': 'Full (standards and the tests in this run)'
  },
  exposiciones: {
    'publica': 'Public (exposed to the Internet)',
    'corporativa': 'Corporate (internal network only)',
    'desconocida': 'Not declared'
  },
  notasLista: [
    'This assessment is a static analysis of this development. Findings marked **Not verifiable** require a manual review.',
    'Controls marked **N/A, justified** and **Deferred to pilot** do not reduce the score and are listed in this certificate.',
    'The audit was read-only.'
  ],
  resumenDe (r) {
    const nombre = r.proyecto.nombre
    const total = r.dictamen.puntuacion_total ?? 'N/A'
    const alcance = this.alcances[r.proyecto.alcance] || this.alcances.estandares
    const expo = this.exposiciones[r.proyecto.exposicion] || this.exposiciones.desconocida
    const criticos = contar(r, 'Critico')
    const altos = contar(r, 'Alto')
    const codigo = normalizarDictamen(r.dictamen.dictamen)
    const etiqueta = etiquetaDictamen(r.dictamen.dictamen, r.proyecto.alcance, 'en')
    const destino = destinoDe(r.proyecto.alcance, 'en')
    let dictamen
    if (codigo === DICTAMENES.APTO) {
      dictamen = `The verdict is ${etiqueta}. This development may be promoted to ${destino}.`
    } else if (codigo === DICTAMENES.CON_OBSERVACIONES) {
      dictamen = `The verdict is ${etiqueta}. Promotion to ${destino} depends on the correction plan for the findings in this certificate.`
    } else {
      dictamen = `The verdict is ${etiqueta}. This development is not promoted to ${destino}.`
    }
    const porQue = porQueEn(r)
    if (porQue) dictamen += ` ${porQue}`
    let frase = `This certificate covers **${nombre}**. Scope: ${alcance}. Exposure: ${expo}. Weighted score: ${total}%. ${dictamen}`
    if (criticos === 1) frase += ' This development has 1 open critical finding.'
    else if (criticos > 1) frase += ` This development has ${criticos} open critical findings.`
    if (altos === 1) frase += ' This development has 1 open high-severity finding.'
    else if (altos > 1) frase += ` This development has ${altos} open high-severity findings.`
    frase += ' The detail is in the sections below.'
    return { texto: frase, dictamen }
  }
}

// ── Por que no pasa: explicacion breve del dictamen ────────────────────────
// Usa solo resultado.dictamen.calculo (lo produce lib/dictamen.js); no recalcula.
// Un resultado.json previo sin calculo no lleva esta explicacion.
const ORDEN_CRIT_PQ = { 'Critico': 0, 'Alto': 1, 'Medio': 2, 'Bajo': 3 }

function abiertosQueMasRestan (r, max = 3) {
  return r.hallazgos
    .filter(h => h.estado === 'no-cumplido' || h.estado === 'parcial')
    .sort((a, b) => (ORDEN_CRIT_PQ[a.criticidad] ?? 9) - (ORDEN_CRIT_PQ[b.criticidad] ?? 9) ||
      (a.estado === 'no-cumplido' ? -1 : 1) - (b.estado === 'no-cumplido' ? -1 : 1))
    .slice(0, max)
}

function conNombre (r, id, lang = 'es') {
  const h = r.hallazgos.find(x => x.id === id)
  if (!h?.nombre) return id
  return lang === 'en' ? `${id} "${h.nombre}"` : `${id} «${h.nombre}»`
}

function porQueEs (r) {
  const c = r.dictamen?.calculo
  const total = r.dictamen?.puntuacion_total
  if (!c || total === null || total === undefined) return ''
  const codigo = normalizarDictamen(r.dictamen.dictamen)
  if (codigo === DICTAMENES.APTO) return ''
  const sc = c.sin_criticos
  if (codigo === DICTAMENES.NO_APTO && sc?.criticos?.length) {
    const uno = sc.criticos.length === 1
    const lista = sc.criticos.map(id => conNombre(r, id)).join(', ')
    let s = `No pasa por ${lista}: ${uno ? 'es un control crítico y no se cumple' : 'son controles críticos y no se cumplen'}. ` +
      `Un control crítico sin cumplir deja su dominio en 0 % y el dictamen en No apto, sin importar el resto; por eso la calificación queda en ${total} %.`
    if (sc.puntuacion_total !== null && sc.puntuacion_total !== undefined) {
      const etiquetaSim = etiquetaDictamen(sc.dictamen, r.proyecto.alcance, 'es')
      s += ` Si ${uno ? 'se corrige' : 'se corrigen'} ${sc.criticos.join(', ')}, la calificación sería ${sc.puntuacion_total} % (${etiquetaSim}).`
    }
    return s
  }
  const restan = abiertosQueMasRestan(r).map(h => conNombre(r, h.id)).join(', ')
  const umbral = codigo === DICTAMENES.NO_APTO ? c.umbrales?.con_observaciones : c.umbrales?.apto
  const meta = codigo === DICTAMENES.NO_APTO ? 'el mínimo para no quedar No apto' : 'el mínimo para Apto'
  let s = umbral !== undefined
    ? `${codigo === DICTAMENES.NO_APTO ? 'No pasa' : 'No llega a Apto'} porque la calificación (${total} %) no alcanza el ${umbral} %, ${meta}.`
    : ''
  if (restan) s += ` Los controles abiertos que más restan son: ${restan}.`
  return s.trim()
}

function porQueEn (r) {
  const c = r.dictamen?.calculo
  const total = r.dictamen?.puntuacion_total
  if (!c || total === null || total === undefined) return ''
  const codigo = normalizarDictamen(r.dictamen.dictamen)
  if (codigo === DICTAMENES.APTO) return ''
  const sc = c.sin_criticos
  if (codigo === DICTAMENES.NO_APTO && sc?.criticos?.length) {
    const uno = sc.criticos.length === 1
    const lista = sc.criticos.map(id => conNombre(r, id, 'en')).join(', ')
    let s = `It does not pass because of ${lista}: ${uno ? 'it is a critical control and it is not met' : 'they are critical controls and they are not met'}. ` +
      `An unmet critical control sets its domain to 0% and the verdict to Not fit, regardless of the rest; that is why the score is ${total}%.`
    if (sc.puntuacion_total !== null && sc.puntuacion_total !== undefined) {
      const etiquetaSim = etiquetaDictamen(sc.dictamen, r.proyecto.alcance, 'en')
      s += ` If ${sc.criticos.join(', ')} ${uno ? 'is' : 'are'} fixed, the score would be ${sc.puntuacion_total}% (${etiquetaSim}).`
    }
    return s
  }
  const restan = abiertosQueMasRestan(r).map(h => conNombre(r, h.id, 'en')).join(', ')
  const umbral = codigo === DICTAMENES.NO_APTO ? c.umbrales?.con_observaciones : c.umbrales?.apto
  const meta = codigo === DICTAMENES.NO_APTO ? 'the minimum to avoid Not fit' : 'the minimum for Fit'
  let s = umbral !== undefined
    ? `${codigo === DICTAMENES.NO_APTO ? 'It does not pass' : 'It does not reach Fit'} because the score (${total}%) is below ${umbral}%, ${meta}.`
    : ''
  if (restan) s += ` The open controls that weigh the most are: ${restan}.`
  return s.trim()
}

function contar (r, criticidad) {
  return r.hallazgos.filter(h => h.criticidad === criticidad && h.estado === 'no-cumplido').length
}

const TEXTOS = { es, en }

export function idiomaDe (codigo) {
  const id = String(codigo || 'es').toLowerCase()
  return TEXTOS[id] ? id : 'es'
}

export function textos (codigo) {
  return TEXTOS[idiomaDe(codigo)]
}
