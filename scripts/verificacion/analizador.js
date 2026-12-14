#!/usr/bin/env node
// analizador.js — orquestador del motor de verificacion/certificacion INTELIX
// Uso: node scripts/verificacion/analizador.js --proyecto <ruta> [--salida <dir>] [--formato json,md,html]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { ingestar } from './lib/ingesta.js'
import { calcularDictamen, DICTAMENES, puertaConsola, ALCANCES, destinoCertificacion } from './lib/dictamen.js'
import { verificarInfraestructura } from './verificadores/infraestructura.js'
import { verificarCodigo } from './verificadores/codigo.js'
import { verificarSeguridad } from './verificadores/seguridad.js'
import { verificarDevops } from './verificadores/devops.js'
import { verificarMovil } from './verificadores/movil.js'
import { generarMarkdown } from './reportes/markdown.js'
import { generarHtml } from './reportes/html.js'
import { leerIdentidadMotor, leerPlantillaProyecto } from './lib/identidad-motor.js'
import {
  RUTA_EXCEPCIONES, ExcepcionesInvalidas, leerExcepciones, validarExcepciones,
  aplicarExcepciones, hoyUtc, mapaControles
} from './lib/excepciones.js'
import {
  resolverAplicabilidad, aplicarExclusiones, aplicarResponsabilidad,
  MODOS_APLICABILIDAD, RESPONSABLES_DEVOPS
} from './lib/aplicabilidad.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function parseArgs (argv) {
  // alcance null = no se indico --alcance; main() aplica el default 'estandares' y avisa.
  const args = { proyecto: null, salida: null, formato: 'json,md,html', exposicion: 'desconocida', alcance: null, idioma: 'es', aplicabilidad: 'auto', responsableDevops: 'proyecto', excepciones: null, sinExcepciones: false }
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--proyecto' || a === '-p') args.proyecto = argv[++i]
    else if (a === '--salida' || a === '-o') args.salida = argv[++i]
    else if (a === '--formato' || a === '-f') args.formato = argv[++i]
    else if (a === '--exposicion' || a === '-e') args.exposicion = String(argv[++i] || '').toLowerCase()
    else if (a === '--alcance' || a === '-a') args.alcance = String(argv[++i] || '').toLowerCase()
    else if (a === '--idioma' || a === '-i') args.idioma = String(argv[++i] || 'es').toLowerCase()
    else if (a === '--aplicabilidad') args.aplicabilidad = String(argv[++i] || '').toLowerCase()
    else if (a === '--responsable-devops') args.responsableDevops = String(argv[++i] || '').toLowerCase()
    else if (a === '--excepciones') args.excepciones = String(argv[++i] || '')
    else if (a === '--sin-excepciones') args.sinExcepciones = true
    else if (a === '--help' || a === '-h') args.help = true
    else if (!args.proyecto) args.proyecto = a
  }
  return args
}

function ayuda () {
  console.log(`
Motor de Verificacion y Certificacion de Estandares INTELIX

Uso:
  node scripts/verificacion/analizador.js --proyecto <ruta> [opciones]

Opciones:
  --proyecto, -p <ruta>   Ruta del proyecto a auditar (requerido)
  --salida,   -o <dir>    Carpeta de salida de los reportes (por defecto: <proyecto>/docs/certificaciones)
  --formato,  -f <lista>  Formatos separados por coma: json,md,html (por defecto: todos)
  --exposicion,-e <perfil> Exposicion de la app: publica | corporativa (por defecto: se pregunta/desconocida)
  --alcance,   -a <nivel>  Destino de la certificacion (indicarlo siempre):
                            estandares = pase a QA (sin pruebas; destino "qa")
                            completo   = pase a produccion (exige pruebas; destino "produccion")
                          Sin --alcance se asume estandares (pase a QA) con advertencia.
                          Cualquier otro valor es error de uso (exit 3).
  --idioma,    -i <codigo> Idioma del informe: es (por defecto) | en
  --aplicabilidad <modo>  auto (por defecto): evalua solo los controles aplicables al stack
                            detectado (React Native, frontend web, servidor, IaC, KMP).
                          completa: evalua todos los controles del perfil, sin exclusiones.
  --responsable-devops <r> proyecto (por defecto): el pipeline y el despliegue puntuan.
                          intelix: DEVOPS1, DEVOPS2 y R5 se informan como responsabilidad
                            de Intelix y no restan puntos al proyecto.
  --excepciones <ruta>    Archivo de excepciones (por defecto: <proyecto>/.intelix/certification-exceptions.json,
                          si existe). El informe muestra el dictamen del motor y el dictamen con excepciones.
  --sin-excepciones       Ignora el archivo de excepciones (resultado puro del motor).
  --help,     -h          Muestra esta ayuda

Ejemplo:
  node scripts/verificacion/analizador.js --proyecto C:/ruta/proyecto

Dictamen posible (codigo en resultado.json): ${DICTAMENES.APTO} | ${DICTAMENES.CON_OBSERVACIONES} | ${DICTAMENES.NO_APTO}
La puerta se deriva del alcance: estandares = "para QA", completo = "para produccion".
Consola: DICTAMEN: <codigo> para QA | DICTAMEN: <codigo> para produccion
Codigos de salida (segun el dictamen con excepciones, si las hay):
  0 = Apto, 1 = Con observaciones, 2 = No apto, 3 = error de uso.
`)
}

function cargarJson (rel) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, rel), 'utf8'))
}

function cargarPoliticaAplicabilidad (raiz) {
  const ruta = path.join(raiz, '.intelix', 'applicability-policy.json')
  if (!fs.existsSync(ruta)) return null
  let politica
  try {
    politica = JSON.parse(fs.readFileSync(ruta, 'utf8'))
  } catch (error) {
    throw new Error(`No se pudo leer ${ruta}: ${error.message}`)
  }
  if (politica.schemaVersion !== 1 || !politica.certification?.status) {
    throw new Error(`Politica de aplicabilidad no soportada o incompleta: ${ruta}`)
  }
  return politica
}

function main () {
  const args = parseArgs(process.argv)
  if (args.help) { ayuda(); process.exit(0) }
  if (!args.proyecto) { console.error('ERROR: falta --proyecto <ruta>.'); ayuda(); process.exit(3) }

  // Alcance: explicito y valido, o ausente (default 'estandares' con advertencia).
  const alcanceIndicado = args.alcance !== null
  if (alcanceIndicado && !ALCANCES.includes(args.alcance)) {
    console.error(`ERROR: valor de --alcance no reconocido: "${args.alcance}". Valores validos: ${ALCANCES.join(' | ')} (estandares = pase a QA, completo = pase a produccion).`)
    process.exit(3)
  }
  if (!MODOS_APLICABILIDAD.includes(args.aplicabilidad)) {
    console.error(`ERROR: valor de --aplicabilidad no reconocido: "${args.aplicabilidad}". Valores validos: ${MODOS_APLICABILIDAD.join(' | ')}.`)
    process.exit(3)
  }
  if (!RESPONSABLES_DEVOPS.includes(args.responsableDevops)) {
    console.error(`ERROR: valor de --responsable-devops no reconocido: "${args.responsableDevops}". Valores validos: ${RESPONSABLES_DEVOPS.join(' | ')}.`)
    process.exit(3)
  }
  if (!alcanceIndicado) {
    args.alcance = 'estandares'
    console.warn('ADVERTENCIA: no se indico --alcance; se certifica para el pase a QA (estandares).')
  }

  const raiz = path.resolve(args.proyecto)
  if (!fs.existsSync(raiz) || !fs.statSync(raiz).isDirectory()) {
    console.error(`ERROR: la ruta no existe o no es un directorio: ${raiz}`); process.exit(3)
  }

  let politicaAplicabilidad
  try {
    politicaAplicabilidad = cargarPoliticaAplicabilidad(raiz)
  } catch (error) {
    console.error(`ERROR: ${error.message}`); process.exit(3)
  }
  if (politicaAplicabilidad?.certification.status === 'unsupported') {
    console.error(
      `ERROR: la certificacion no esta soportada para el perfil declarado. ${politicaAplicabilidad.certification.reason}`
    )
    console.error('No se emitio un dictamen AWS/React que pueda confundirse con una certificacion integral del proyecto.')
    process.exit(3)
  }
  if (politicaAplicabilidad?.certification.status === 'review-required') {
    console.warn(`ADVERTENCIA: aplicabilidad pendiente de revision. ${politicaAplicabilidad.certification.reason}`)
  }

  // Cargar definiciones y config
  const defInfra = cargarJson('estandares/infraestructura.json')
  const defCod = cargarJson('estandares/codigo.json')
  const defSeg = cargarJson('estandares/seguridad.json')
  const defDev = cargarJson('estandares/devops.json')
  const defMovil = cargarJson('estandares/movil.json')
  const cfg = cargarJson('umbrales.json')

  // Identidad del motor que genera este informe (version, fecha de publicacion y huella).
  // No interviene en el dictamen: solo permite saber con que version se certifico.
  const motor = leerIdentidadMotor({ dirMotor: __dirname })

  console.log(`\nAuditando: ${raiz}`)
  const ingesta = ingestar(raiz)
  console.log(`Archivos escaneados: ${ingesta.total_archivos}`)
  const plantilla = leerPlantillaProyecto(raiz, motor)
  console.log(`Motor de certificacion: ${motor.intelixCli ? 'v' + motor.intelixCli : 'version no determinada'} | commit ${motor.commit ?? 'n/d'} | ${motor.publicacion}${motor.tag ? ' (' + motor.tag + ')' : ''} | huella ${motor.huellaSha256 ? motor.huellaSha256.slice(0, 16) : 'n/d'} (${motor.origen})`)
  console.log(`Plantilla del proyecto auditado: ${plantilla.tieneLock ? (plantilla.intelixCli ? 'v' + plantilla.intelixCli : 'lock sin version') : 'sin lock de intelix-cli'}`)
  if (motor.coincideConLock === false) {
    console.warn('ADVERTENCIA: la huella del motor no coincide con la registrada en el lock; el motor se modifico despues de instalarse.')
  } else if (motor.publicacion === 'con-cambios-locales' || motor.publicacion === 'no-publicada') {
    console.warn(`ADVERTENCIA: el motor no es una version publicada (${motor.publicacion}); no usar este informe como certificacion oficial.`)
  }

  const aplicabilidad = resolverAplicabilidad(politicaAplicabilidad, ingesta.presencia, args.aplicabilidad)
  const esMovil = aplicabilidad.ruta === 'movil'
  const evaluados = esMovil
    ? { movil: verificarMovil(raiz, ingesta, defMovil, args.alcance) }
    : {
        infraestructura: verificarInfraestructura(raiz, ingesta, defInfra),
        codigo: verificarCodigo(raiz, ingesta, defCod, args.alcance),
        seguridad: verificarSeguridad(raiz, ingesta, defSeg, args.exposicion),
        devops: verificarDevops(raiz, ingesta, defDev)
      }
  const { hallazgosPorCategoria, excluidos } = aplicarExclusiones(evaluados, aplicabilidad.excluir)
  console.log(`Stack detectado: ${aplicabilidad.stack.join(', ') || 'sin senales'}`)
  if (excluidos.length) {
    console.log(`Controles fuera de alcance para este stack (${excluidos.length}): ${excluidos.map(x => x.id).join(', ')}`)
  }
  const reasignados = aplicarResponsabilidad(hallazgosPorCategoria, args.responsableDevops)
  if (reasignados.length) {
    console.log(`Controles a cargo de Intelix, sin penalizar (${reasignados.length}): ${reasignados.map(x => x.id).join(', ')}`)
  }

  // Excepciones versionadas: el dictamen del motor se calcula siempre sin ellas.
  const dictamenMotor = calcularDictamen(hallazgosPorCategoria, cfg, args.alcance)
  let hallazgosFinales = hallazgosPorCategoria
  let excepciones = null
  if (!args.sinExcepciones) {
    const rutaEx = args.excepciones ? path.resolve(args.excepciones) : path.join(raiz, RUTA_EXCEPCIONES)
    try {
      if (args.excepciones && !fs.existsSync(rutaEx)) throw new ExcepcionesInvalidas([`No existe el archivo indicado en --excepciones: ${rutaEx}`])
      const leido = leerExcepciones(rutaEx)
      if (leido) {
        const controles = mapaControles([defInfra, defCod, defSeg, defDev, defMovil])
        const errores = validarExcepciones(leido.datos, { controles, raiz, cfg })
        if (errores.length) throw new ExcepcionesInvalidas(errores)
        const aplicado = aplicarExcepciones(hallazgosPorCategoria, leido.datos, {
          destino: destinoCertificacion(args.alcance),
          hoy: hoyUtc(),
          archivo: path.relative(raiz, rutaEx).split(path.sep).join('/') || path.basename(rutaEx),
          sha256: leido.sha256
        })
        hallazgosFinales = aplicado.hallazgosPorCategoria
        excepciones = aplicado.resumen
      }
    } catch (error) {
      if (!(error instanceof ExcepcionesInvalidas)) throw error
      console.error(`ERROR: ${error.message}`)
      for (const e of error.errores) console.error(`  - ${e}`)
      process.exit(3)
    }
  }
  const dictamen = excepciones ? calcularDictamen(hallazgosFinales, cfg, args.alcance) : dictamenMotor
  const todosHallazgos = Object.values(hallazgosFinales).flat()
  if (excepciones) {
    console.log(`Excepciones: ${excepciones.aplicadas.length} aplicada(s), ${excepciones.vencidas.length} vencida(s), ${excepciones.sin_efecto.length + excepciones.no_aplica.length} sin efecto (${excepciones.archivo})`)
    for (const v of excepciones.vencidas) console.warn(`ADVERTENCIA: la excepcion ${v.id} (${v.control}) vencio el ${v.vence}; no se aplica.`)
    for (const id of excepciones.pendientes_confirmar) console.warn(`ADVERTENCIA: la excepcion ${id} esta pendiente de confirmacion.`)
  }

  const resultado = {
    proyecto: {
      nombre: path.basename(raiz),
      ruta: raiz,
      fecha: new Date().toISOString().slice(0, 10),
      exposicion: args.exposicion,
      alcance: args.alcance,
      alcance_indicado: alcanceIndicado,
      destino: destinoCertificacion(args.alcance),
      idioma: args.idioma === 'en' ? 'en' : 'es',
      perfil_tecnico: aplicabilidad.perfil,
      plantilla
    },
    motor,
    inventario: ingesta.presencia,
    aplicabilidad: {
      ...(politicaAplicabilidad?.certification || {
        status: 'legacy',
        reason: 'Proyecto sin politica de aplicabilidad; el alcance se deriva del stack detectado.'
      }),
      evaluacion: {
        modo: args.aplicabilidad,
        stack_detectado: aplicabilidad.stack,
        controles_excluidos: excluidos,
        responsable_devops: args.responsableDevops,
        controles_responsabilidad_intelix: reasignados
      }
    },
    dictamen,
    ...(excepciones ? { dictamen_motor: dictamenMotor, excepciones } : {}),
    hallazgos: todosHallazgos,
    diferidos_piloto: defSeg.diferidos_piloto || []
  }

  // Salida
  const dirSalida = args.salida ? path.resolve(args.salida) : path.join(raiz, 'docs', 'certificaciones')
  fs.mkdirSync(dirSalida, { recursive: true })
  const fecha = resultado.proyecto.fecha
  const base = `certificacion-${resultado.proyecto.nombre}-${fecha}`
  const formatos = args.formato.split(',').map(s => s.trim().toLowerCase())

  if (formatos.includes('json')) {
    fs.writeFileSync(path.join(dirSalida, `${base}.json`), JSON.stringify(resultado, null, 2), 'utf8')
  }
  if (formatos.includes('md')) {
    fs.writeFileSync(path.join(dirSalida, `${base}.md`), generarMarkdown(resultado), 'utf8')
  }
  if (formatos.includes('html')) {
    fs.writeFileSync(path.join(dirSalida, `${base}.html`), generarHtml(resultado), 'utf8')
  }

  // Consola
  console.log(`\n===== DICTAMEN: ${dictamen.dictamen} ${puertaConsola(args.alcance)} =====`)
  console.log(`Puntuacion ponderada: ${dictamen.puntuacion_total ?? 'N/D'}%`)
  if (excepciones && excepciones.aplicadas.length) {
    console.log(`Dictamen del motor (sin excepciones): ${dictamenMotor.dictamen}, ${dictamenMotor.puntuacion_total ?? 'N/D'}%`)
  }
  for (const [cat, d] of Object.entries(dictamen.categorias)) {
    console.log(`  - ${cat}: ${d.porcentaje === null ? 'N/D' : d.porcentaje + '%'} (peso ${d.peso}%)`)
  }
  const criticos = todosHallazgos.filter(h => h.criticidad === 'Critico' && h.estado === 'no-cumplido')
  if (criticos.length) {
    console.log(`\nHallazgos CRITICOS abiertos (${criticos.length}):`)
    criticos.forEach(h => console.log(`  [${h.id}] ${h.nombre}`))
  }
  console.log(`\nReportes en: ${dirSalida}`)

  const exit = dictamen.dictamen === DICTAMENES.APTO ? 0 : dictamen.dictamen === DICTAMENES.CON_OBSERVACIONES ? 1 : 2
  process.exit(exit)
}

main()
