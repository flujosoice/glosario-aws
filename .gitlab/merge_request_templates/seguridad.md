<!--
Plantilla de MR de Seguridad — norma del equipo de Seguridad de Intelix (SEGURIDAD.md, anexo B).
Usar cuando el cambio toca datos, autenticacion, sesion, endpoints expuestos o infraestructura.
-->

## Que cambia
<!-- Una frase. Si no cabe en una frase, el MR es demasiado grande. -->

## Por que
<!-- El problema, no la solucion. -->

## Riesgo que introduce
<!-- Que superficie nueva queda expuesta, o "ninguna". -->

## Checklist (bloque M de SEGURIDAD.md)

- [ ] Bloque S declarado en todos los commits (`Seguridad: S1-S8`)
- [ ] Canalizacion en verde sin Critical/High abiertos
- [ ] Revision por pares de alguien distinto del autor (CODEOWNERS si toca seguridad)
- [ ] Prueba de denegacion incluida si toca autorizacion o sesion
- [ ] Checklist de 26 controles v1.2 adjunto si cierra entrega (`docs/estandares/seguridad-equipo-intelix-v1.2.md`)
- [ ] Bloqueos absolutos BA-1 / BA-2 / BA-3 conformes
- [ ] Sin promocion automatica por agente de IA (BA-2)
- [ ] Desviaciones registradas con dueno tecnico y plazo

## Evidencia
<!-- URLs de jobs, rutas de archivo, salida de comandos. -->
