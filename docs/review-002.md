# Revisión manual de la spec 002

Lo que un robot no puede comprobar: se revisa en el iPhone 16 y en la app ya
publicada (fase 6). Los pasos para publicar están en [deploy.md](deploy.md).

**Cómo llenarla**

- Escribe la fecha y «cumple» o «no cumple». Si algo no cumple, describe qué
  pasó en «Notas».
- **Nunca** escribas aquí contraseñas, cadenas de conexión, nombres de comercios,
  montos ni saldos reales: este archivo está en git.
- Hasta que V-5 y V-6 cumplan y V-9 esté resuelta, no crees cuentas ni
  movimientos en la app publicada.

## Revisión en el celular

| # | Qué se revisa | Spec | Tarea | Fecha | Resultado |
|---|---------------|------|-------|-------|-----------|
| P-1 | Se instala desde Safari, con nombre e ícono, y abre a pantalla completa | RF-25 | T64 | 2026-12-30 | cumple |
| P-2 | Al tocar «+», el teclado se abre solo o con un toque extra en el campo (aceptado) | RF-8 | T64 | 2026-12-30 | cumple |
| P-3 | Velocidad con datos 4G: los tiempos de la tabla de abajo | RNF-3 | T67 | 2027-01-01 | no se midió (ver Notas) |
| P-4 | Entradas, salidas y negativos se distinguen en tema claro y oscuro | RF-6 | T67 | 2027-01-01 | sin confirmar (ver Notas) |
| P-5 | La confirmación al guardar es breve y no interrumpe | RF-12 | T67 | 2027-01-01 | sin confirmar (ver Notas) |
| P-6 | Se puede usar en una pantalla ancha (computador) | RF-23 | T64 | 2026-12-30 | cumple |
| P-7 | Los mensajes de error dicen qué pasó y qué hacer, en modo avión y con el servidor caído (simulado en local, nunca apagando producción) | RF-24 | T64 | 2026-12-30 | cumple |
| P-8 | `S002 CL-28`: con la app abierta aparece el aviso de versión nueva; al abrirla desde cero ya es la nueva | RF-25 | T65 | 2027-01-01 | cumple |
| P-9 | El ping de cron-job.org está activo y Render no se durmió en 24 h | RF-3 | T63 | 2027-01-01 | cumple (ver Notas) |
| P-10 | El selector de fecha no deja elegir fechas futuras, o la app las rechaza al instante | RF-7, R-4 | T64 | 2026-12-30 | cumple |
| P-11 | Neon se apaga solo: en «Monitoring» queda en `Idle` 5 min después del último uso, con el ping activo | R-2 | T63 | 2027-01-01 | cumple |
| P-12 | V-1 a V-9 de la tabla «Verificación al publicar» | RF-26, RF-27 | T60 a T62 | 2026-12-29 | cumple |
| P-13 | La estructura permite añadir Reportes sin reescribir (revisión del código) | RNF-11 | T64 | 2026-12-30 | cumple |
| P-14 | Funciona en el iPhone 16 con iOS al día y en un Android o Chrome de escritorio | RNF-2 | T64 | 2027-01-01 | cumple |
| P-15 | El gestor de contraseñas ofrece guardar la contraseña al entrar y la rellena después, en Safari y en la app instalada. Si no la rellena en la app instalada, se copia desde la app Contraseñas | RF-1 | T64 | 2027-01-01 | cumple |
| P-16 | Una copia de la base publicada se restaura en `finanzas_restore` y su resumen coincide con la app. Aquí va solo «cumple» y la fecha | RNF-12 | T72, T67 | 2026-12-29 | cumple |

### Tiempos de P-3

Cinco intentos con datos 4G y el núcleo despierto, medidos con una grabación de
pantalla. Cumple solo si los cinco quedan por debajo del límite.

| Qué se mide | Límite | 1 | 2 | 3 | 4 | 5 |
|-------------|--------|---|---|---|---|---|
| Abrir en frío hasta ver Inicio con datos | 3 s | | | | | |
| Tocar «+» hasta el formulario listo | 1 s | | | | | |
| Tocar «Guardar» hasta la confirmación | 1 s | | | | | |

## Verificación al publicar

Cómo se hace cada una: [deploy.md](deploy.md).

| # | Qué se comprueba | Tarea | Fecha | Resultado |
|---|------------------|-------|-------|-----------|
| V-1 | El núcleo está vivo | T60 | 2026-12-29 | cumple |
| V-2 | La documentación está apagada | T60 | 2026-12-29 | cumple |
| V-3 | Sin sesión no se ven los saldos | T60 | 2026-12-29 | cumple |
| V-4 | Un cambio desde otra página se rechaza | T61 | 2026-12-29 | cumple |
| V-5 | `S002 CL-46`: inventar la dirección IP no evita el bloqueo | T62 | 2026-12-29 | cumple al repetirla (ver Notas) |
| V-6 | Ese bloqueo no afecta al iPhone ni a una sesión ya abierta | T62 | 2026-12-29 | cumple |
| V-7 | `http://` lleva a `https://` | T61 | 2026-12-29 | cumple |
| V-8 | La cookie llega con todos sus atributos y nada queda en caché | T61 | 2026-12-29 | cumple |
| V-9 | El bloqueo también actúa a través de Vercel | T62 | 2026-12-29 | cumple con el contador general (ver Notas) |
| — | `S002 CL-40`: una *preview* de Vercel no puede iniciar sesión | T61 | 2026-12-29 | cumple |

## Notas

**V-5, 2026-12-29: no cumple.** Se hicieron 11 inicios de sesión con contraseña
inventada, directo a Render y con un `X-Forwarded-For` falso distinto en cada uno.
Los 11 respondieron `401`; el último debía responder `429`. El bloqueo por
intentos fallidos no actuó (RF-27, R-1). V-6 no se hizo, porque necesita ese
bloqueo. Hasta resolverlo, no se guardan datos reales en la app publicada.

**Causa de V-5:** según el registro de Render, los 11 intentos llegaron desde tres
direcciones internas, con 5, 5 y 1 fallos, así que ningún contador llegó a 10. La T73
cambia la forma de identificar la conexión. V-5 se repite cuando esté publicada.

**V-5 repetida con la T73 publicada, 2026-12-29: cumple.** Los intentos 1 a 10
respondieron `401` y el 11, `429`. Uno más con una `CF-Connecting-IP` inventada
recibió `403` de Cloudflare. V-6 se hizo durante ese bloqueo.

**V-9, 2026-12-29: no se bloquea.** Los 11 intentos a través de Vercel respondieron
`401`. Los fallos se repartieron entre varios contadores, porque Vercel llama al
núcleo desde más de una dirección. La T74 agrega un contador general de 30 fallos
entre todas las conexiones. V-9 se repite cuando esté publicada, y mientras tanto no
se guardan datos reales.

**V-9 repetida con la T74 publicada, 2026-12-29.** Los 31 intentos por Vercel
respondieron `401`, salvo el 29 y el 31, que respondieron `429`. El directo, que debía
dar `429`, dio `401`. Uno directo más dio `429`, con un bloqueo que empezó justo en el
anterior.

La cuenta explica la diferencia: los `429` no suman al contador general (plan §5.2).
Por Vercel hubo 29 fallos contados y el primer directo fue el número 30, el que activa
el bloqueo. El segundo directo venía de una conexión con un solo fallo, así que lo
frenó el contador general.

**Conclusión: V-9 cumple.** La guía esperaba el bloqueo en el intento 31 sin descontar
los `429`. Se corrigió: se cuentan solo los `401` y, con 30, cualquier conexión recibe
`429`. Con eso la T62 queda completa.

**T75 publicada, 2026-12-29.** `SESSION_SECRET` está creada en Render y el núcleo
arranca con ella: V-1 y V-3 siguen cumpliendo. El iPhone y el computador volvieron a
pedir la contraseña, como se esperaba, y los dos pudieron entrar.

**T64, revisión en el iPhone, 2026-12-30.** Con la app instalada y sin guardar nada:
P-1, P-2 y P-10 cumplen. En modo avión la app avisa, y al quitarlo se reconecta (P-7).
También se revisaron el comercio y la nota con el teclado abierto, y los temas claro y
oscuro. P-4 sigue pendiente: necesita movimientos (T67).

**T64, revisión en el computador, 2026-12-30.** En local, con datos sintéticos:

- **P-6:** en Chromium 159, a 1440 × 900 y en los dos temas, se ven bien Inicio,
  Movimientos, la ficha de un movimiento, Cuentas, Más, Categorías y el registro, sin
  desplazamiento lateral. Se registró un gasto con teclado y ratón.
- **P-7, servidor caído:** con una dirección equivocada del núcleo, la app dice «No se
  pudo conectar con el servidor» y ofrece «Reintentar», antes y después de entrar. Si
  el núcleo se cae justo al guardar, dice «No sabemos si se guardó. Revisa tus
  movimientos antes de volver a intentarlo.» y conserva lo escrito.
- **P-13:** Reportes entra con una línea en `app/nav.ts`, su ruta en `app/routes.tsx` y
  una carpeta en `features/`. Un test ya dibuja la barra con cinco pestañas.
- **P-14, escritorio:** cumple en ese mismo Chromium 159.

**T63, ping, 2027-01-01.** Según el registro de Render:

- **P-9 cumple:** el núcleo estuvo encendido sin interrupciones 47 horas, del 29 de
  diciembre a las 9:40 p. m. al 31 a las 8:57 p. m. Todas las llamadas del ping que
  llegaron al núcleo recibieron `200`.
- **Pausa de 85 minutos:** se apagó el 31 a las 8:57 p. m. y volvió solo a las
  10:22 p. m. No se durmió por falta de visitas: el último ping había llegado 7 minutos
  antes. Render no registró la causa. Desde entonces el ping volvió a llegar, y el 1 de
  enero a las 11:40 a. m. seguía activo.
- **P-11 cumple:** el 1 de enero a las 11:54 a. m. Neon aparecía en `Idle`, con el ping
  activo.
- **cron-job.org:** en su historial, los únicos fallos son los de esa pausa. El aviso por
  correo cuando falla está activado. Con esto la T63 queda completa.

**T64, cierre de la revisión, 2027-01-01.** P-14 cumple en el iPhone 16 con iOS 27.2.1.
P-15 cumple: el iPhone guarda la contraseña y la rellena con Face ID.

**T67, parte adelantada, 2027-01-01.** Las cuentas reales se crearon hoy, antes de cerrar
la T65 y la T66, por decisión del propietario. Las cuentas de prueba se borraron antes.
Desde hoy la base publicada tiene datos reales: no se usa para pruebas. La primera copia
de seguridad real se restauró con `check` y coincide con la app (P-16). La segunda copia,
cifrada, está en Google Drive.

**T65, `S002 CL-28`, 2027-01-01: cumple.** Se publicó la 0.2.1 con la 0.2.0 abierta en el
iPhone.

- **App instalada:** apareció «Hay una versión nueva» y, al tocar «Actualizar», pasó a la
  0.2.1.
- **Safari, sin tocar el aviso:** siguió en la 0.2.0. Al cerrar la pestaña y abrir la app
  desde cero, ya era la 0.2.1.

**T67, cierre con excepciones, 2027-01-01.** El primer movimiento real, un ingreso, se
registró bien desde la app. El propietario la ve bien y dice que carga bien, y decidió
cerrar la spec sin completar esto (spec §8.1):

- **P-3:** no se midió. No hay tiempos, así que no se sabe si cumple RNF-3.
- **P-4:** falta comparar una salida real con una entrada, en los dos temas.
- **P-5:** falta confirmar que el mensaje al guardar es breve y no interrumpe.
- **Primer gasto real:** falta. Los 3 toques los comprueba la prueba E2E.

Si se completan después, se anotan aquí con su fecha.
