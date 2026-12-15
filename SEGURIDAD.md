# SEGURIDAD.md — Check obligatorio en cada commit

**Norma del equipo de Seguridad de Intelix.** Este archivo lo define el equipo de Seguridad de Intelix
y se copia en la raiz de cada repositorio y se commitea con el codigo. Es una norma de seguridad, no
de aplicaciones. No es una guia: es la puerta que se cruza en cada `git commit`. Un commit que no
declara su cumplimiento se rechaza.

**Version:** 1.0 · **Vigencia:** 4 de noviembre de 2026 · **Dueno:** Lider de Ciberseguridad, Intelix
**Base normativa:** `NOR-DES-001` v2.0 §15.1 y `NOR-SEG-DES-01` v1.1 §12.4 · Checklist de 26 controles
v1.2 (`docs/estandares/seguridad-equipo-intelix-v1.2.md`)
**Si esta copia difiere del repositorio normativo, prevalece el repositorio normativo.**

---

## 1. Como funciona, en una linea

Antes de cada commit revisas el **bloque S** (ocho casillas, menos de un minuto) y escribes
`Seguridad: S1-S8` en el mensaje. Antes del merge completas el **bloque M**. Antes de cerrar la
entrega, el **bloque D**, que es el checklist de 26 controles.

Las casillas del bloque S no son burocracia: son los ocho defectos que hoy llegan a produccion y que
un `git diff` de treinta segundos habria detenido.

## 2. Las nueve prohibiciones absolutas

No admiten excepcion, ni `N/A`, ni "lo vemos despues". Estan en `NOR-DES-001` §15.1 y `NOR-SEG-DES-01`
§12.4, y se aplican de forma acumulativa.

| # | Prohibido | Fuente |
| --- | --- | --- |
| 1 | Secretos, credenciales o claves en el codigo, el historial o la configuracion versionada | ND §15.1 · NSD §12.4 |
| 2 | Datos productivos sin anonimizar fuera de produccion | ND §15.1 · NSD §12.4 |
| 3 | Merge sin revision por pares | ND §15.1 |
| 4 | Ejecucion de codigo generado sin revision humana | ND §15.1 |
| 5 | Aprobacion, firma o promocion automatica de un cambio por un agente de IA | NSD §12.4 |
| 6 | Ausencia de autorizacion verificada en el servidor | NSD §12.4 |
| 7 | Desactivacion del segundo factor en cuentas administrativas | NSD §12.4 |
| 8 | Datos de tarjeta o datos sensibles en los registros | NSD §12.4 |
| 9 | Criptografia propia o algoritmos obsoletos en sistemas de criticidad alta | NSD §12.4 |

Si el commit toca alguno de los nueve puntos, no se commitea: se corrige.

## 3. Bloque S — antes de cada commit

Copia este bloque al cuerpo del commit o marcalo en el MR. Ocho casillas.

- [ ] **S1 · Sin secretos.** `git diff` revisado: sin claves, tokens, contrasenas, cadenas de
  conexion, certificados ni `.env`. `gitleaks` local en verde.
- [ ] **S2 · Sin datos reales.** Sin volcados de produccion, sin PII en fixtures, tests, capturas ni
  archivos de ejemplo.
- [ ] **S3 · Entrada validada.** Toda entrada nueva se valida por tipo, longitud y formato en el
  servidor. Ninguna consulta construida por concatenacion.
- [ ] **S4 · Salida segura.** Sin `innerHTML`, `dangerouslySetInnerHTML` ni equivalente con datos no
  confiables. Codificacion por contexto.
- [ ] **S5 · Registros limpios.** Lo que se escribe en el log no contiene PII, secretos, tokens ni
  cuerpos de request completos.
- [ ] **S6 · Autorizacion en servidor.** Todo endpoint o accion nueva verifica permiso en el servidor.
  Ocultar el boton en la UI no es autorizacion.
- [ ] **S7 · Dependencia nueva controlada.** Version fijada, archivo de bloqueo actualizado, origen y
  licencia verificados. Nada instalado desde una URL no aprobada.
- [ ] **S8 · Superficie de sesion.** Si el commit toca login, sesion, cookies o cabeceras:
  `HttpOnly`/`Secure`/`SameSite` presentes, sin token en `localStorage`, y CSRF resuelto si la sesion
  va por cookie.

**Declaracion en el mensaje de commit.** Ultima linea del mensaje, literal:

```
Seguridad: S1-S8
```

Si alguna casilla no aplica, se declara igual y se justifica entre parentesis:

```
Seguridad: S1-S8 (S7 N/A: sin dependencias nuevas)
```

**Nunca** se escribe `Seguridad: OK` sin las casillas, ni se omite la linea. El hook del anexo A
rechaza el commit.

## 4. Bloque M — antes del merge request

- [ ] **M1 · Canalizacion en verde.** `secret-scan`, `sast`, `deps`, `iac` y `test` sin hallazgos
  `Critical` ni `High` abiertos. Evidencia: URL del job.
- [ ] **M2 · Revision por pares.** Al menos una aprobacion de alguien distinto del autor, y de
  CODEOWNERS si el cambio toca seguridad.
- [ ] **M3 · Checklist de entrega adjunto.** El checklist de 26 controles v1.2
  (`docs/estandares/seguridad-equipo-intelix-v1.2.md`) completado, con `CUMPLIDO` / `NO CUMPLIDO` /
  `N/A` justificado por item.
- [ ] **M4 · Prueba de lo negativo.** Para autorizacion y sesion: existe una prueba que demuestra la
  denegacion, no solo el acceso permitido.
- [ ] **M5 · Migracion y reversion.** Si hay cambio de esquema o de configuracion: migracion
  versionada y plan de reversion escrito.
- [ ] **M6 · Desviaciones registradas.** Toda desviacion tiene requisito, justificacion, riesgo,
  medida de contencion, alcance, dueno tecnico y plazo de correccion (POL-DES-001).
- [ ] **M7 · Sin promocion automatica.** Ningun agente de IA aprueba, firma ni promueve este cambio.
  La aprobacion es de una persona identificada. (BA-2)
- [ ] **M8 · Rastro de decision.** El MR explica que se cambio, por que, y que riesgo introduce. Un
  diff sin explicacion no se revisa: se adivina.

## 5. Bloque D — cierre de la entrega

Es el checklist de 26 controles v1.2 (`docs/estandares/seguridad-equipo-intelix-v1.2.md`), con sus
53 casillas. No se duplica aqui para que no existan dos versiones del mismo requisito.

Se completa cuando la unidad cruza la puerta **G3 (G2 de ND)** y se adjunta al MR de cierre:

- [ ] Las 53 casillas del checklist v1.2 marcadas, sin excepcion tacita.
- [ ] Las nueve prohibiciones de la seccion 2 verificadas una por una.
- [ ] Los tres bloqueos absolutos (BA-1, BA-2, BA-3) conformes.
- [ ] Resultado de la puerta firmado por el autor y revisado en el MR.
- [ ] Diferidas (IDOR, multiinquilino, SSRF, DAST, penetracion, rotacion de secretos, monitoreo) con
  dueno y fecha, aunque no las ejecute el equipo.

## 6. Desviaciones

Una desviacion no es un `N/A`. El `N/A` declara que el control no aplica al sistema; la desviacion
declara que aplica y se registra el hallazgo con contencion y plazo. **No existe aceptacion de riesgo,
exencion ni dispensa** que habilite operar fuera de los requisitos: las nueve prohibiciones y los tres
bloqueos absolutos no admiten desviacion.

| Campo | Contenido |
| --- | --- |
| Requisito afectado | Casilla o control exacto |
| Justificacion | Por que no se puede cumplir ahora |
| Riesgo | Que puede pasar y con que probabilidad |
| Medida de contencion | Que reduce el riesgo mientras tanto |
| Alcance | Repositorios, servicios y entornos |
| Dueno tecnico | Persona que responde, no un equipo |
| Plazo de correccion | Fecha; una desviacion vencida es incumplimiento grave y se escala |

Una desviacion bloquea la promocion mientras subsista y no se renueva por acuerdo entre areas.

## 7. Como esto se vuelve obligatorio de verdad

Un archivo que dice "obligatorio" no obliga a nada. Lo que obliga es esto, y se configura una vez por
repositorio:

1. **Proteccion de rama principal.** Merge solo por MR, al menos una aprobacion, y descartar
   aprobaciones obsoletas ante cada push nuevo. En esta plantilla lo prepara el skill
   `intelix-git-flow` (capa 2 de GitLab).
2. **Checks requeridos.** `secret-scan`, `sast`, `deps`, `iac` y `test` marcados como obligatorios en
   la rama protegida.
3. **CODEOWNERS** sobre las rutas sensibles (`**/auth/**`, `**/infra/**`, `SEGURIDAD.md`, este
   archivo), de modo que el cambio de seguridad exija revisor de seguridad.
4. **Hook `commit-msg`.** Rechaza el commit sin la linea `Seguridad:`. Codigo en el anexo A.
   > **Instalacion en esta plantilla (adaptacion tecnica, no de politica).** La plantilla ya administra
   > un hook `prepare-commit-msg` de git-flow en `.git/hooks/`. El hook `commit-msg` de Seguridad se
   > instala **junto a el en `.git/hooks/`**, reutilizando el instalador de git-flow. Son eventos
   > distintos y conviven. **No** se usa `git config core.hooksPath`, porque desactivaria el hook de
   > git-flow. La logica del hook es la del anexo A, sin cambios. Ejecutar una vez por clon:
   > `node .intelix/scripts/git-flow/install-hook-commit.cjs` (o `.intelix/install-hook-commit.bat/.sh`).
5. **Plantilla de MR.** Anexo B, copiada a `.gitlab/merge_request_templates/` o
   `.github/pull_request_template.md`.
6. **Prohibiciones de rama.** Sin push directo a `main`/`master`; sin merge automatico por bot.
7. **Verificacion en servidor.** Un trabajo de CI recorre los commits del MR y falla si alguno no
   declara. Cierra el hueco de `git commit --no-verify`, que salta el hook local sin dejar rastro.
   Anexo C.

Los siete puntos se configuran una vez por repositorio. Mientras falten, este archivo es una
intencion; su presencia se audita en la revision trimestral.

## 8. Anexo A — hook `commit-msg`

Guardar como `scripts/hooks/commit-msg`. En esta plantilla se instala en `.git/hooks/commit-msg`
junto al `prepare-commit-msg` de git-flow (ver seccion 7, punto 4): **no** se activa con
`core.hooksPath` para no desactivar el hook administrado por git-flow.

```sh
#!/bin/sh
# Rechaza commits sin declaracion de seguridad. Intelix · SEGURIDAD.md v1.0
msg_file="$1"
if ! grep -qE '^Seguridad: S1-S8( \([^)]*\))?$' "$msg_file"; then
  echo "COMMIT RECHAZADO: falta la declaracion de seguridad." >&2
  echo "Agrega como ultima linea del mensaje:" >&2
  echo "  Seguridad: S1-S8" >&2
  echo "Y si algo no aplica:" >&2
  echo "  Seguridad: S1-S8 (S7 N/A: sin dependencias nuevas)" >&2
  echo "Ver SEGURIDAD.md, bloque S." >&2
  exit 1
fi
exit 0
```

Verificacion: `git commit --allow-empty -m "prueba"` debe fallar; con la linea, pasar.

## 9. Anexo B — plantilla de merge request

En esta plantilla vive en `.gitlab/merge_request_templates/seguridad.md`.

```markdown
## Que cambia
<!-- Una frase. Si no cabe en una frase, el MR es demasiado grande. -->

## Por que
<!-- El problema, no la solucion. -->

## Riesgo que introduce
<!-- Que superficie nueva queda expuesta, o "ninguna". -->

## Checklist
- [ ] Bloque S declarado en todos los commits (`Seguridad: S1-S8`)
- [ ] Canalizacion en verde sin Critical/High abiertos
- [ ] Revision por pares de alguien distinto del autor
- [ ] Prueba de denegacion incluida si toca autorizacion o sesion
- [ ] Checklist de 26 controles adjunto (si cierra entrega)
- [ ] Desviaciones registradas con dueno y plazo

## Evidencia
<!-- URLs de jobs, rutas de archivo, salida de comandos. -->
```

## 10. Anexo C — verificacion en servidor (GitLab CI)

Cierra el hueco del hook local. En esta plantilla se incluye desde el fragmento aditivo
`.gitlab/intelix-ci.yml`, no desde el `.gitlab-ci.yml` del proyecto.

```yaml
verificar-declaracion:
  stage: test
  script:
    - |
      faltan=0
      for c in $(git rev-list "origin/$CI_MERGE_REQUEST_TARGET_BRANCH_NAME..HEAD"); do
        mensaje=$(git log -1 --format=%B "$c")
        if ! printf '%s\n' "$mensaje" | grep -qE '^Seguridad: S1-S8( \([^)]*\))?$'; then
          echo "SIN DECLARACION: $(git log -1 --format='%h %s' "$c")"
          faltan=1
        fi
      done
      test "$faltan" -eq 0
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
```

En GitHub Actions el equivalente es `actions/checkout` con `fetch-depth: 0`, la misma logica en bash y
el job como *required status check*.

## 11. Anexo D — registro de cambios

| Version | Fecha | Cambio |
| --- | --- | --- |
| 1.0 | 2026-11-04 | Emision inicial. Bloque S de ocho casillas, bloques M y D, nueve prohibiciones absolutas, hook, plantilla de MR y verificacion en servidor. |

**Nota sobre los identificadores.** Las casillas de este archivo usan los prefijos `S` (commit),
`M` (merge) y `D` (entrega) para no colisionar con los `R1–R14` del baseline ni con los `R1–R7`,
`P1–P4` y `C1–C15` del checklist de 26 controles. Los esquemas conviven y no se renumeran.

**Nota sobre el nombre del archivo.** `SEGURIDAD.md` en mayusculas queda visible en la raiz del
repositorio. Si el repositorio ya usa `SECURITY.md`, este archivo se enlaza desde alli en la primera
linea para que no haya dos rutas de entrada.
