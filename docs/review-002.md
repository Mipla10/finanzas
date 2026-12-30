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
| P-1 | Se instala desde Safari, con nombre e ícono, y abre a pantalla completa | RF-25 | T64 | | |
| P-2 | Al tocar «+», el teclado se abre solo o con un toque extra en el campo (aceptado) | RF-8 | T64 | | |
| P-3 | Velocidad con datos 4G: los tiempos de la tabla de abajo | RNF-3 | T67 | | |
| P-4 | Entradas, salidas y negativos se distinguen en tema claro y oscuro | RF-6 | T67 | | |
| P-5 | La confirmación al guardar es breve y no interrumpe | RF-12 | T67 | | |
| P-6 | Se puede usar en una pantalla ancha (computador) | RF-23 | T64 | | |
| P-7 | Los mensajes de error dicen qué pasó y qué hacer, en modo avión y con el servidor caído (simulado en local, nunca apagando producción) | RF-24 | T64 | | |
| P-8 | `S002 CL-28`: con la app abierta aparece el aviso de versión nueva; al abrirla desde cero ya es la nueva | RF-25 | T65 | | |
| P-9 | El ping de cron-job.org está activo y Render no se durmió en 24 h | RF-3 | T63 | | |
| P-10 | El selector de fecha no deja elegir fechas futuras, o la app las rechaza al instante | RF-7, R-4 | T64 | | |
| P-11 | Neon se apaga solo: en «Monitoring» queda en `Idle` 5 min después del último uso, con el ping activo | R-2 | T63 | | |
| P-12 | V-1 a V-9 de la tabla «Verificación al publicar» | RF-26, RF-27 | T60 a T62 | 2026-12-29 | cumple |
| P-13 | La estructura permite añadir Reportes sin reescribir (revisión del código) | RNF-11 | T64 | | |
| P-14 | Funciona en el iPhone 16 con iOS al día y en un Android o Chrome de escritorio | RNF-2 | T64 | | |
| P-15 | El gestor de contraseñas ofrece guardar la contraseña al entrar y la rellena después, en Safari y en la app instalada. Si no la rellena en la app instalada, se copia desde la app Contraseñas | RF-1 | T64 | | |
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
