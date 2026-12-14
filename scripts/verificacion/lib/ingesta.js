// lib/ingesta.js — detecta artefactos clave del proyecto a auditar
import { listarArchivos, buscarArchivos, existe, leerTextoSeguro } from './fs-scan.js'

export function ingestar (raiz) {
  const archivos = listarArchivos(raiz)
  const norm = archivos.map(a => a.replace(/\\/g, '/'))

  const templateSam = buscarArchivos(archivos, [/(^|\/)template\.ya?ml$/i])
  const samconfig = buscarArchivos(archivos, [/(^|\/)samconfig\.toml$/i])
  const dockerfile = buscarArchivos(archivos, [/(^|\/)Dockerfile$/i])
  const gitlabCi = buscarArchivos(archivos, [/(^|\/)\.gitlab-ci\.yml$/i])
  const packageJson = buscarArchivos(archivos, [/(^|\/)package\.json$/i]).filter(p => !p.includes('node_modules'))
  const requirementsTxt = buscarArchivos(archivos, [/(^|\/)requirements\.txt$/i])
  const pyproject = buscarArchivos(archivos, [/(^|\/)pyproject\.toml$/i])

  // Deteccion de AWS Amplify (frontend hospedado/gestionado por Amplify).
  // El CI/CD, el WAF, el hosting/TLS, el dominio y las variables de entorno del
  // frontend viven en la consola de Amplify, no en archivos del repositorio.
  // Se exige al menos una senal fuerte de hosting/infraestructura Amplify:
  //   1) amplify.yml / amplify.yaml (buildSpec del hosting)
  //   2) carpeta amplify/ (proyecto generado por Amplify CLI/Gen2)
  // La dependencia aws-amplify / @aws-amplify/* en package.json se registra como
  // senal complementaria cuando ya existe una senal fuerte (por si sola solo
  // demuestra uso del SDK cliente y no que el frontend este hospedado en Amplify).
  const amplifyBuildspec = buscarArchivos(archivos, [/(^|\/)amplify\.ya?ml$/i])
  const amplifyDir = buscarArchivos(archivos, [/(^|\/)amplify\//i])
  let amplifyDependencia = false
  for (const p of packageJson) {
    try {
      const pkg = JSON.parse(leerTextoSeguro(raiz, p) || '{}')
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }
      if (Object.keys(deps).some(k => /^@?aws-amplify(\/|$)/i.test(k))) { amplifyDependencia = true; break }
    } catch { /* noop */ }
  }
  const senalesFuertesAmplify = []
  if (amplifyBuildspec.length > 0) senalesFuertesAmplify.push(amplifyBuildspec[0].replace(/\\/g, '/'))
  if (amplifyDir.length > 0) senalesFuertesAmplify.push('amplify/')
  const tieneAmplify = senalesFuertesAmplify.length > 0
  const senalesAmplify = tieneAmplify
    ? [...senalesFuertesAmplify, ...(amplifyDependencia ? ['dependencia aws-amplify'] : [])]
    : []

  // Deteccion de artefactos de tests
  const tests = buscarArchivos(archivos, [
    /(^|\/)tests?\//i, /\.test\.[jt]sx?$/i, /\.spec\.[jt]sx?$/i, /(^|\/)test_.*\.py$/i, /_test\.py$/i
  ])

  // Deteccion del stack real: decide que controles aplican (ver lib/aplicabilidad.js).
  const stack = detectarStack(raiz, archivos, packageJson)
  const easJson = buscarArchivos(archivos, [/(^|\/)eas\.json$/i])
  const iacOtra = buscarArchivos(archivos, [
    /\.tf$/i, /(^|\/)cdk\.json$/i, /(^|\/)serverless\.ya?ml$/i, /(^|\/)(cloudformation|cfn)[^/]*\.(ya?ml|json)$/i
  ])

  return {
    total_archivos: archivos.length,
    artefactos: {
      template_sam: templateSam,
      samconfig_toml: samconfig,
      dockerfile: dockerfile,
      gitlab_ci: gitlabCi,
      package_json: packageJson,
      requirements_txt: requirementsTxt,
      pyproject_toml: pyproject,
      tests: tests,
      amplify: senalesAmplify,
      eas_json: easJson,
      iac_otra: iacOtra
    },
    presencia: {
      tiene_iac_sam: templateSam.length > 0,
      tiene_docker: dockerfile.length > 0,
      tiene_ci: gitlabCi.length > 0,
      tiene_backend_node: packageJson.length > 0,
      tiene_backend_python: requirementsTxt.length > 0 || pyproject.length > 0,
      tiene_tests: tests.length > 0,
      tiene_amplify: tieneAmplify,
      tiene_iac_otra: iacOtra.length > 0,
      tiene_react_native: stack.reactNative,
      tiene_expo: stack.expo,
      tiene_frontend_web: stack.frontendWeb,
      tiene_servidor_node: stack.servidorNode,
      tiene_servidor_python: stack.servidorPython,
      tiene_kmp: stack.kmp
    },
    _archivos: norm
  }
}

const DEPS_SERVIDOR_NODE = [
  'express', 'fastify', 'koa', '@nestjs/core', '@hapi/hapi', 'hapi', 'restify',
  'apollo-server', '@apollo/server', 'hono', 'polka', 'micro'
]
const DEPS_FRONTEND_WEB = ['react', 'react-dom', 'next', 'vue', '@angular/core', 'svelte', 'nuxt', 'solid-js']
const DEPS_MOVIL_RN = ['react-native', 'expo']
const PAT_SERVIDOR_PYTHON = /^(fastapi|flask|django|starlette|aiohttp|tornado|sanic|chalice|aws-lambda-powertools)\b/im

/**
 * Clasifica cada package.json por su rol: una app React Native/Expo no cuenta como
 * frontend web aunque declare react-dom (react-native-web), y un frontend sin
 * framework de servidor no cuenta como backend Node.
 */
// Rutas que copia Intelix (skills, overlays, CLI del tablero, el propio motor):
// no describen el stack del producto y no deben activar controles.
const PAT_RUTA_INTELIX = /(^|\/)(\.intelix|\.aidlc|\.claude|\.kiro|\.cursor|\.agents|\.codex|\.opencode|\.github|\.gemini|\.agent)\/|(^|\/)scripts\/verificacion\//i

function detectarStack (raiz, todos, packageJsonTodos) {
  const archivos = todos.filter(f => !PAT_RUTA_INTELIX.test(f.replace(/\\/g, '/')))
  const packageJson = packageJsonTodos.filter(f => !PAT_RUTA_INTELIX.test(f.replace(/\\/g, '/')))
  const stack = { reactNative: false, expo: false, frontendWeb: false, servidorNode: false, servidorPython: false, kmp: false }
  for (const p of packageJson) {
    let deps
    try {
      const pkg = JSON.parse(leerTextoSeguro(raiz, p) || '{}')
      deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }
    } catch { continue }
    const esMovilRn = DEPS_MOVIL_RN.some(d => deps[d])
    if (esMovilRn) stack.reactNative = true
    if (deps.expo) stack.expo = true
    if (!esMovilRn && DEPS_FRONTEND_WEB.some(d => deps[d])) stack.frontendWeb = true
    if (DEPS_SERVIDOR_NODE.some(d => deps[d])) stack.servidorNode = true
  }
  const reqs = buscarArchivos(archivos, [/(^|\/)requirements[^/]*\.txt$/i, /(^|\/)pyproject\.toml$/i])
  stack.servidorPython = reqs.some(f => PAT_SERVIDOR_PYTHON.test(leerTextoSeguro(raiz, f) || '')) ||
    buscarArchivos(archivos, [/(^|\/)(handler|app|main|wsgi|asgi)\.py$/i]).length > 0
  // KMP/Android nativo: build Gradle en Kotlin. Una app React Native tambien genera
  // Gradle al hacer prebuild, por eso no se clasifica como KMP si hay React Native.
  const gradle = buscarArchivos(archivos, [/(^|\/)settings\.gradle(\.kts)?$/i, /(^|\/)build\.gradle\.kts$/i])
  const kotlin = buscarArchivos(archivos, [/\.kts?$/i])
  stack.kmp = !stack.reactNative && gradle.length > 0 && kotlin.length > 0
  return stack
}