---
name: intelix-prueba-funcionamiento
description: >-
  Prueba de funcionamiento de una app web o API con cobertura en capas y
  presupuesto operable. Detecta y reutiliza el ejecutor de pruebas (runner) del proyecto (Playwright en
  web, Pytest + HTTPX en API), propone un plan acotado (techo de 15 escenarios
  funcionales), espera la confirmación humana, ejecuta solo lo confirmado y deja
  evidencia trazable con medidor de créditos. Si las historias de usuario fijan
  acuerdos de tiempo de respuesta, concurrencia o usabilidad, propone esas pruebas
  en una capa no funcional con cupo propio; para carga masiva elabora el guion, lo
  valida con 1 usuario contra QA y lo deriva al equipo de rendimiento. Sugiere la
  configuración del MCP de Playwright solo para explorar, avisando que consume
  créditos. El dictamen lo da el ejecutor de pruebas con la app levantada. No cierra la unidad,
  no recalcula la certificación ni autoriza despliegue: entrega la evidencia a
  intelix-qa-gate. Usar cuando el usuario pida: prueba de funcionamiento, prueba
  mínima, verificar que la app funciona, probar la app, validar criterios de
  aceptación contra la app levantada, propuesta de cobertura de pruebas, pruebas de
  tiempo de respuesta o concurrencia, guion de carga, evidencia de funcionamiento
  antes de QA.
---

# Skill: Prueba de Funcionamiento

Verifica que una app **funciona de verdad**: la levanta, la recorre con el ejecutor de pruebas (runner) del
proyecto y deja evidencia trazable. Propone cobertura según el contexto, con un
presupuesto operable, y no genera ni ejecuta nada sin la confirmación humana del plan.

> **Principio (no lo rompas): la IA propone, el humano confirma, el ejecutor de pruebas demuestra.**
> - La **confianza** del producto sale de la **corrida del ejecutor de pruebas** con la app levantada,
>   nunca de que la IA haya escrito pruebas.
> - El **gasto de créditos** queda con tope: se mide, se informa y, al llegar al tope,
>   la ejecución se detiene.
> - Este skill **aporta evidencia**; no sustituye a `intelix-qa-gate`, a
>   `intelix-certificacion` ni al sign-off humano.

## Cuándo se activa

- El usuario pide una **prueba de funcionamiento** de una app, o una **Prueba mínima**
  (que la app arranque y responda lo básico).
- Antes de cerrar una unidad o de pedir el pase a QA, cuando falta evidencia de que los
  criterios de aceptación se cumplen contra la app levantada.
- Cuando las historias fijan acuerdos de tiempo de respuesta, concurrencia o usabilidad
  y hace falta probarlos o preparar su guion de carga.

No se activa para certificar estándares (eso es `intelix-certificacion`) ni para decidir
si una unidad se cierra (eso es `intelix-qa-gate`).

## Vocabulario

Usar siempre **Prueba mínima** para referirse al arranque y a la respuesta básica de la
app. No emplear otros nombres para ese concepto.

Usar **ejecutor de pruebas (runner)** en la primera mención y **ejecutor de pruebas** o
**ejecutor** después: es la herramienta que corre las pruebas y emite el pass/fail. No
confundir con el **runner de GitLab**, el agente que ejecuta los pipelines de CI.

## Entradas mínimas (pedir las que falten)

1. **App o ruta del proyecto** que se va a probar.
2. **Cómo se levanta**: URL, comando o pantalla de entrada. Debe ser un ambiente de QA o
   local, nunca producción.
3. **Criterios de aceptación** o unidad a verificar.
4. **Ejecutor de pruebas existente** o declaración expresa de que hay que generar el mínimo necesario.

Si falta alguna, pedirla antes de estimar. No inventar criterios ni rutas.

**Fuentes de historias y acuerdos** que el skill lee en la fase de contexto:

- `Product-Definition/vision-document.md` y `Product-Definition/technical-environment.md`.
- Historias y requisitos que AI-DLC deja en `aidlc-docs/` durante Inception.
- `.kiro/specs/*/requirements.md`, si existen.
- Los criterios de la unidad o de la ficha de solicitud.

## Modelo de cobertura en capas (obligatorio)

**Capas funcionales** (comparten el techo de 15):

| Capa | Contenido | Se incluye |
|------|-----------|------------|
| **1. Obligatoria (núcleo)** | Prueba mínima + camino crítico + 1 caso de fallo | Siempre |
| **2. Recomendada** | Criterios de aceptación de la solicitud o unidad | Por defecto |
| **3. Opcional (residual)** | Riesgos residuales: otros módulos, bordes, regresiones vecinas | Solo con ampliación justificada |

**Capa no funcional** (cupo propio, fuera del techo de 15):

| Capa | Contenido | Se incluye |
|------|-----------|------------|
| **4. Acuerdos no funcionales** | Tiempo de respuesta, concurrencia y usabilidad **fijados en una historia o criterio** | Solo si existe el acuerdo; cada prueba cita la historia que la origina |

Sin un acuerdo escrito en las fuentes, el skill no propone pruebas no funcionales.

## Presupuesto contextual

### Capas funcionales

El skill **estima** la cobertura ideal del contexto (puede ser 20, 30 o más) y **propone**
un presupuesto operable según la complejidad:

| Contexto de la app | Operable | Qué entra en la propuesta |
|--------------------|---------:|---------------------------|
| API / cambio acotado | 3–5 | Núcleo y 1–2 de la solicitud |
| Web / un flujo principal | 5–8 | Núcleo y criterios de la solicitud o unidad |
| Multi-módulo / varios criterios | 8–12 | Núcleo y solicitud; residual solo si se justifica ampliar |
| **Techo absoluto del skill** | **15** | Nunca se propone ni se ejecuta por encima |

**Alerta de brecha.** Si el ideal supera lo operable, la propuesta lo dice con claridad.
Ejemplo: «para cobertura completa se estiman ~30; esta corrida propone 12; quedan ~18
fuera». La brecha se muestra en la propuesta y en el informe final.

**Ampliación.** Si el humano pide más cobertura de la propuesta, se **exige justificación
escrita**. La justificación se registra en el plan y en el informe. Si el ideal sigue sin
quedar cubierto, la brecha residual sigue visible. Nunca se supera el techo de 15.

### Capa no funcional

- Tiene **cupo propio**: una prueba por acuerdo encontrado, sin consumir el techo funcional.
- Se confirma por separado en el mismo paso de confirmación humana.
- **Reutilización de evidencia técnica:** si el equipo técnico ya probó la funcionalidad, el
  **líder funcional decide** si esa evidencia le basta o si quiere volver a ejecutar las pruebas
  funcionales con este skill. La decisión se registra en el plan y en el informe.

## Ejecutores de pruebas por tipo de prueba

| Tipo de prueba | Herramienta | Cuándo |
|----------------|--------|--------|
| Web funcional / E2E | **Playwright** | Emula al usuario; valida el camino crítico y registra tiempos por paso, red y traza |
| API funcional y de contrato | **Pytest + HTTPX** | Endpoints, códigos, validaciones y contrato contra OpenAPI |
| API que nace en el navegador | Peticiones de Playwright (`request`) | Cuando el escenario parte de una sesión web |
| Tiempo de respuesta de un usuario | Playwright (tiempos por paso y Web Vitals) | Acuerdo tipo «la pantalla carga en < 2 s» |
| Latencia de un endpoint | Pytest + HTTPX en varias iteraciones | Acuerdo tipo «p95 < 300 ms» |
| Concurrencia baja | Pytest + HTTPX asíncrono (2 a 10 peticiones simultáneas) | Bloqueos, carreras, doble envío |
| Accesibilidad (aproximación a usabilidad) | Playwright + `@axe-core/playwright` | Acuerdo de accesibilidad o usabilidad |
| Carga alta o masividad | **k6** o **Locust** (JMeter si el equipo ya lo usa) | Acuerdo tipo «500 usuarios simultáneos»: se elabora el guion y se deriva |

Reglas de selección:

- **Reutilizar antes de generar.** Si el repositorio ya usa Cypress, WebdriverIO, Selenium,
  Newman, Bruno o RestAssured, el skill usa ese ejecutor. Solo genera con Playwright o
  Pytest + HTTPX cuando no hay ejecutor.
- **Los agentes de navegador con IA no son ejecutores de pruebas.** No son deterministas y consumen créditos:
  sirven, como mucho, para explorar en la propuesta.
- Los ejecutores se detectan en `package.json`, `requirements*.txt`, `pyproject.toml`,
  `playwright.config.*`, `pytest.ini`, colecciones de Postman o Bruno, `openapi.*` y los
  jobs de `.gitlab-ci.yml`.

## Instalación del ejecutor de pruebas

- El ejecutor se instala **en el proyecto**, no en el IDE: `npm i -D @playwright/test`,
  o `pytest` y `httpx` en las dependencias de prueba.
- **Versiones fijas**, nunca rangos abiertos (control DEP1). La instalación llega en el diff
  revisable.
- Los navegadores de Playwright se descargan de internet (`npx playwright install`); en la red
  corporativa puede requerir proxy. En CI, preferir la imagen oficial de Playwright, que ya los trae.
- Las extensiones del IDE (Playwright, Python) son comodidad del desarrollador; el skill no
  depende de ellas.

## MCP de Playwright (lo sugiere el skill; consume créditos)

El skill **puede sugerir** el MCP de Playwright en la fase de propuesta cuando explorar la app
aporte valor (por ejemplo, para descubrir el camino crítico de una pantalla desconocida). No
lo instala ni lo exige.

Al sugerirlo, la propuesta incluye siempre este aviso:

> ⚠️ El MCP de Playwright consume créditos de modelo por cada acción del agente y no es
> determinista. Úsalo solo para explorar. Las pruebas se ejecutan con el ejecutor de pruebas (0 créditos en CI).

Configuración sugerida (`.kiro/settings/mcp.json` en Kiro, `.cursor/mcp.json` en Cursor):

```json
{
  "mcpServers": {
    "playwright": {
      "command": "npx",
      "args": ["@playwright/mcp@<versión-fija>", "--headless", "--isolated"],
      "disabled": false
    }
  }
}
```

Reglas:

- **Versión fija**, nunca `@latest`. Confirmar los flags contra la versión fijada.
- **Sin credenciales** en el archivo; la sesión entra por `storageState` o variables de entorno.
- **Solo contra QA o local**, nunca producción. Limitar orígenes si la versión lo permite.
- **Sin aprobación automática** de acciones: cada acción del agente debe quedar visible.
- El uso del MCP **cuenta en el medidor y en el tope de créditos** de la corrida.

## Acuerdos no funcionales (tiempo, concurrencia, usabilidad)

1. **Detectar.** Buscar en las fuentes de historias marcadores como: tiempo de respuesta,
   segundos, ms, p95, usuarios simultáneos, concurrencia, TPS, SLA, usabilidad, accesibilidad.
2. **Trazar.** Cada prueba no funcional cita la historia o el criterio y el valor acordado.
3. **Clasificar** y actuar:

| Acuerdo | Qué hace el skill |
|---------|-------------------|
| Tiempo de respuesta de un usuario o de un endpoint | Lo prueba y lo ejecuta |
| Concurrencia baja (2 a 10 simultáneos) | Lo prueba y lo ejecuta |
| Accesibilidad | Lo prueba y lo ejecuta; la usabilidad real requiere personas y se informa como riesgo residual |
| Concurrencia alta o masividad | **Elabora** el guion de carga, lo **valida con 1 usuario** y lo **deriva** |

### Guion de carga: elaborar, validar con 1 usuario y derivar

- **Elaborar:** guion de k6 o Locust con el perfil del acuerdo (usuarios, rampa, duración) y
  el SLO como umbral (p95, tasa de error), reutilizando los escenarios funcionales ya validados.
- **Validar con 1 usuario:** tras confirmación humana explícita, una sola corrida con **1 usuario
  y pocas iteraciones, solo contra QA** (por ejemplo `k6 run --vus 1 --iterations 1 guion.js`).
  Solo comprueba que el guion funciona (URL, sesión, datos). **No es una prueba de carga** y su
  resultado no dictamina el acuerdo.
- **Derivar:** entregar una **ficha de derivación** al equipo de rendimiento.
- **Nunca** ejecutar el guion a escala desde el equipo del desarrollador ni desde el CI
  compartido. Equivale a una denegación de servicio y dispara el WAF.

### Ficha de derivación de carga

```
Historia / criterio:   [ID y texto del acuerdo]
Objetivo:              [usuarios, rampa, duración] · SLO: [p95, tasa de error]
Guion:                 [ruta del guion k6/Locust] · validado con 1 usuario: [sí, fecha]
Escenarios base:       [pruebas funcionales que lo originan]
Ambiente y datos:      [ambiente de rendimiento, volumen de datos]
Infraestructura:       [granja, contenedores o servicios distribuidos]
Coordinación:          [WAF / limitador de frecuencia, ventana autorizada]
Responsable:           [equipo de rendimiento]
```

Mientras la corrida a escala no se haga, el criterio queda **«no verificado, derivado»** y no
puede marcarse `pass`.

## Reglas que NO se pueden romper

1. La IA analiza, propone, genera y repara. El **dictamen de funcionamiento lo da el
   ejecutor de pruebas** con la app levantada.
2. **Un archivo de test generado no cuenta como evidencia.** Solo cuenta su corrida.
3. **Confirmación humana del plan y del presupuesto antes de generar.** Sin confirmación,
   no se genera ni se corrige nada.
4. **Una llamada** para la propuesta de cobertura.
5. **Máximo 2 correcciones** por escenario fallido; el error se recorta a **40 líneas**.
6. **CI y re-verificación: 0 créditos de modelo.** Solo pruebas deterministas ya
   generadas.
7. Preferir **CLI o snapshot acotado**. Sin capturas de pantalla por defecto.
8. **Reutilizar sesión y login.** No reexplorar la app en cada verificación.
9. **Un fallo de criterio es un defecto de producto.** No se «cura» el assert para que
   pase; se reporta. Un umbral no funcional incumplido también es defecto.
10. **Toda reparación llega como diff revisable.** Nada se aplica en silencio.
11. **Medidor de tokens y créditos** en el informe, incluido el uso del MCP; al llegar al
    tope, la ejecución se detiene y se informa lo que quedó sin correr.
12. Este skill **no cierra la unidad, no recalcula la certificación y no autoriza el
    despliegue.** Entrega la evidencia a `intelix-qa-gate`.
13. **Evidencia sanitizada**: sin secretos ni PII (cumple R7 de
    `docs/estandares/seguridad-baseline.md`).
14. **Nunca contra producción**, ni las pruebas funcionales ni las no funcionales.
15. **El guion de carga solo se valida con 1 usuario**, contra QA y con confirmación; la corrida
    a escala siempre se deriva.

## Flujo

1. **Encargo.** Confirmar las entradas mínimas (app, arranque, criterios, ejecutor de pruebas).
2. **Contexto.** Detectar ejecutores existentes y leer las historias en busca de acuerdos no
   funcionales. No reexplorar lo que ya está cubierto.
3. **Propuesta.** Con **una sola llamada**, armar la propuesta: capas funcionales con ideal,
   operable y brecha; capa no funcional con su cupo y la historia de origen; tope de créditos;
   y, si aporta, la sugerencia del MCP con su aviso.
4. **Confirmación humana.** El humano acepta, recorta o amplía, y el líder funcional decide si
   reutiliza la evidencia técnica. Si amplía, registrar la justificación. **No continuar sin una
   respuesta explícita.**
5. **Generación.** Generar solo lo confirmado, con el ejecutor del proyecto o con la plantilla mínima.
6. **Ejecución.** Levantar la app y correr el ejecutor. Reutilizar sesión y login. Validar el guion
   de carga con 1 usuario si fue confirmado.
7. **Reparación acotada.** Si un escenario falla por la prueba (no por el criterio), corregir
   hasta 2 veces, mostrando cada cambio como diff y el error recortado a 40 líneas. Un fallo de
   criterio no se repara: se reporta como defecto.
8. **Informe y entrega.** Emitir la matriz, las derivaciones y el consumo, y entregar la evidencia
   a `intelix-qa-gate`.

## Propuesta de cobertura (formato)

```
Contexto:             [API | Web | Multi-módulo] — [complejidad en una línea]
Ejecutor:             [detectado: … | a generar: Playwright / Pytest + HTTPX]
Cobertura ideal:      ~[N] escenarios funcionales
Presupuesto operable: [M] escenarios (techo del skill: 15)
Brecha:               [N − M] escenarios fuera de esta corrida   (si N > M)
No funcional:         [K] pruebas (cupo propio), desde [historias]
Tope de créditos:     [valor acordado]
MCP sugerido:         [sí/no] — ⚠️ consume créditos; solo para explorar

| # | Capa | Escenario | Criterio / historia que cubre |
|---|------|-----------|-------------------------------|
| 1 | Obligatoria | Prueba mínima | Arranque y respuesta básica |
| 2 | Obligatoria | Camino crítico: [...] | [...] |
| 3 | Obligatoria | Caso de fallo: [...] | [...] |
| 4 | Recomendada | [...] | [criterio de la solicitud] |
| 5 | No funcional | [p95 < X ms en ...] | [historia y valor acordado] |
| 6 | No funcional | Guion de carga (validación con 1 usuario) | [historia: N usuarios] → derivación |

Evidencia técnica previa: [ ] Basta  [ ] Volver a ejecutar   (decide el líder funcional)
Confirmación humana: [ ] Acepto  [ ] Recorto  [ ] Amplío (justificación: ______)
```

## Salidas obligatorias

- Propuesta de cobertura en capas, con la capa no funcional cuando aplique.
- Cobertura ideal estimada frente a presupuesto operable, y alerta de brecha cuando aplique.
- Confirmación humana, justificación si hubo ampliación y decisión del líder funcional.
- **Matriz** criterio/riesgo/historia → resultado (`pass`/`fail`/`derivado`) → evidencia.
- Tiempos medidos frente a los acuerdos, cuando existan.
- **Fichas de derivación** de carga, con el resultado de la validación con 1 usuario.
- **Riesgo residual**: escenarios no corridos, usabilidad no automatizable y por qué.
- **Consumo** de tokens y créditos de la corrida, incluido el MCP, frente al tope.
- **Diffs** de cualquier reparación o instalación.

## Informe (plantilla)

```
# Prueba de funcionamiento — [app] — [fecha]

1. Alcance: app, forma de arranque, criterios, ejecutor de pruebas, historias leídas.
2. Cobertura: ideal / operable / brecha / ampliación justificada / no funcional.
3. Matriz de resultados
   | Criterio / historia | Escenario | Resultado | Evidencia |
4. Acuerdos no funcionales: valor acordado / valor medido / resultado
5. Derivaciones de carga (fichas)
6. Defectos de producto (fallos de criterio)
7. Reparaciones aplicadas (diffs) — máximo 2 por escenario
8. Riesgo residual (escenarios no corridos, usabilidad)
9. Consumo: tokens/créditos usados (incluido MCP) / tope
```

El resultado de cada fila lo fija el ejecutor de pruebas. Nunca se escribe un `pass` que no salga de una
corrida, y un acuerdo de carga derivado nunca se escribe como `pass`.

## CI y re-verificación

Una vez generadas y aprobadas, las pruebas se re-ejecutan en CI **sin llamar al modelo**
(0 créditos). El guion de carga no se ejecuta en el CI compartido. Si cambia el alcance, vuelve
a empezar desde la propuesta.

## Relación con otros skills

| Skill o equipo | Relación |
|----------------|----------|
| `intelix-qa-gate` | Recibe la evidencia como insumo de la DoD. Un acuerdo derivado queda pendiente de evidencia. |
| `intelix-certificacion` | Independiente: certifica estándares con análisis estático. No se recalcula aquí. |
| `intelix-seguridad-linter` | Aviso temprano de seguridad; no sustituye la prueba de funcionamiento. |
| `intelix-task-tracker` | El avance de la unidad se registra allí, no en este skill. |
| Equipo de rendimiento | Recibe las fichas de derivación y ejecuta la carga a escala en su infraestructura. |

## Alcance

- **Versión 1:** web o API con punto de entrada conocido, reutilizando los ejecutores de pruebas y pipelines
  existentes (por ejemplo, los de ATE).
- **Versión 2 (proyección):** móvil con Maestro, o Detox para React Native.
- **Fuera de alcance:** la corrida de carga a escala, el baseline R1–R14, el dictamen de
  certificación y el sign-off humano.

## Restricciones

- No ejecutar ni generar nada sin la confirmación humana del plan.
- No superar el techo de 15 escenarios funcionales ni el tope de créditos acordado.
- No incluir secretos, tokens, credenciales ni PII en la evidencia ni en la configuración del MCP.
- No marcar como aprobada una prueba que no se corrió.
- No probar contra producción.