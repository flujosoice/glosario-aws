// lib/mitigaciones.js — catalogo de ejemplos de mitigacion por control.
// Los ejemplos viven en mitigaciones.md (un documento que Seguridad puede revisar). Este
// modulo solo lo lee. Son datos estaticos por ID de control: el mismo hallazgo produce
// siempre el mismo ejemplo, asi el informe sigue siendo reproducible.
//
// El catalogo es un .md a proposito: los verificadores inspeccionan el codigo del proyecto,
// y un ejemplo de mala practica dentro de un .js o .json se leeria como un hallazgo real.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ARCHIVO_CATALOGO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mitigaciones.md')

const TITULO = /^##\s+(.+?)\s*$/
const APERTURA = /^```(\w+)\s+(antes|despues)\s*$/
const CIERRE = /^```\s*$/

/**
 * Convierte el texto del catalogo en un mapa ID -> bloques [{ rol, lenguaje, codigo }].
 * Un titulo puede nombrar varios controles separados por comas; todos comparten los bloques.
 * Lo que no sigue el formato (introduccion, texto suelto) se ignora.
 */
export function parsearMitigaciones (texto) {
  const mapa = new Map()
  let ids = []
  let abierto = null
  for (const linea of String(texto).split(/\r?\n/)) {
    if (abierto) {
      if (CIERRE.test(linea)) {
        const codigo = abierto.lineas.join('\n')
        for (const id of ids) {
          if (!mapa.has(id)) mapa.set(id, [])
          mapa.get(id).push({ rol: abierto.rol, lenguaje: abierto.lenguaje, codigo })
        }
        abierto = null
      } else {
        abierto.lineas.push(linea)
      }
      continue
    }
    const titulo = TITULO.exec(linea)
    if (titulo) {
      ids = titulo[1].split(',').map(s => s.trim()).filter(Boolean)
      continue
    }
    const apertura = APERTURA.exec(linea)
    if (apertura && ids.length) abierto = { lenguaje: apertura[1], rol: apertura[2], lineas: [] }
  }
  return mapa
}

let cache = null

function catalogo () {
  if (!cache) {
    try {
      cache = parsearMitigaciones(fs.readFileSync(ARCHIVO_CATALOGO, 'utf8'))
    } catch {
      cache = new Map()
    }
  }
  return cache
}

/** Bloques de ejemplo del control, en el orden del catalogo. Vacio si no hay ejemplo. */
export function mitigacionesDe (id) {
  return catalogo().get(id) || []
}

/**
 * Bloques del control agrupados por rol consecutivo, para rotular cada grupo una sola vez.
 * rotulo: 'antes', 'despues' o 'esperada' (control sin bloque 'antes': solo muestra la
 * configuracion esperada, no un "despues" sin su "antes").
 */
export function gruposMitigacion (id) {
  const bloques = mitigacionesDe(id)
  const conAntes = bloques.some(b => b.rol === 'antes')
  const grupos = []
  for (const b of bloques) {
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && ultimo.rol === b.rol) ultimo.bloques.push(b)
    else grupos.push({ rol: b.rol, rotulo: b.rol === 'antes' ? 'antes' : (conAntes ? 'despues' : 'esperada'), bloques: [b] })
  }
  return grupos
}

/** IDs de control que tienen ejemplo en el catalogo. */
export function idsConMitigacion () {
  return [...catalogo().keys()]
}