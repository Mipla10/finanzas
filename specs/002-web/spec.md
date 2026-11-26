# Spec 002 — Web

- **Estado:** Aprobada
- **Fecha:** 2026-11-26
- **Roadmap:** segunda versión funcional (002 de 008)
- **Depende de:** spec 001 (núcleo implementado)

## 1. Contexto y objetivo

### Contexto
La spec 001 dejó listo el núcleo: cuentas, movimientos, categorías y
saldos, exactos y auditables. Pero solo se usa con peticiones a la API
o desde la documentación técnica (`/docs`), y solo en mi computador.
Para el uso diario eso es todavía más lento que el Excel, así que la app
aún no cumple su razón de ser (constitución, principio 1).

### Objetivo
Construir una **app web mobile-first, instalable como PWA y publicada en
internet**, que me permita llevar mis finanzas desde el celular sin
volver a usar `/docs`. Al terminar esta spec debo poder:

1. Instalar la app en mi celular y abrirla como cualquier otra app.
2. Registrar un gasto en **máximo 3 toques**.
3. Ver de un vistazo cuánto dinero tengo y cuánto he gastado este mes.
4. Revisar, filtrar, corregir y anular mis movimientos.
5. Cuadrar el saldo de una cuenta con lo que veo en el banco.
6. Crear y administrar mis cuentas y categorías.

### Qué no es esta versión
No es el dashboard de análisis. La visión final incluye una pantalla
bonita e interactiva con ingresos, gastos, categorías, tablas, promedios,
variación mes a mes por categoría, ahorro, metas y recomendaciones. Eso
llega en la spec 003, y las metas de ahorro, en una spec propia (D-3).
Esta versión deja una pantalla de inicio simple y una navegación
**diseñada para que el dashboard se añada después sin rehacerla**.

## 2. Usuarios

| Usuario | Descripción |
|---------|-------------|
| **Yo (propietario)** | Único usuario en esta versión. Uso la app sobre todo desde el celular, muchas veces de pie o en movimiento, justo después de pagar. |
| **Conocidos (futuros)** | Llegan con la spec 004. La web no debe asumir nada que impida tener varios usuarios después (p. ej., datos de un usuario guardados en el dispositivo sin poder borrarse). |

## 3. Historias de usuario

- **HU-1:** Como propietario, quiero instalar la app en mi celular para
  abrirla desde la pantalla de inicio como una app normal.
- **HU-2:** Como propietario, quiero escribir la contraseña una sola vez
  por dispositivo para no perder tiempo cada vez que registro algo.
- **HU-3:** Como propietario, quiero registrar un gasto escribiendo solo
  el monto y eligiendo la categoría, con la cuenta y la fecha ya
  propuestas, para que registrar me tome segundos.
- **HU-4:** Como propietario, quiero registrar también ingresos,
  transferencias y rendimientos desde el mismo lugar.
- **HU-5:** Como propietario, quiero escribir los montos como los
  escribo normalmente («25.000») y verlos siempre en formato de pesos.
- **HU-6:** Como propietario, quiero que el comercio se autocomplete con
  los que ya he usado para escribir menos.
- **HU-7:** Como propietario, quiero ver al abrir la app mi saldo total,
  el gasto y el ingreso del mes y mis últimos movimientos.
- **HU-8:** Como propietario, quiero ver el saldo de cada cuenta, con
  Lulo y sus bolsillos agrupados, y el total.
- **HU-9:** Como propietario, quiero indicar el saldo real que veo en el
  banco para que la app cree el ajuste por mí.
- **HU-10:** Como propietario, quiero listar y filtrar mis movimientos y
  ver sus totales para revisar en qué se va mi dinero.
- **HU-11:** Como propietario, quiero abrir un movimiento, corregirlo,
  anularlo y ver su historial de cambios.
- **HU-12:** Como propietario, quiero crear, renombrar, archivar y borrar
  cuentas y categorías desde la app.
- **HU-13:** Como propietario, quiero que la app me avise claramente si
  algo falló, si una cuenta quedó en negativo o si no tengo conexión.

## 4. Requisitos funcionales

Los criterios de aceptación siguen la notación EARS, igual que la spec
001. Las referencias a la spec anterior se escriben «001/RF-12».

La web **no duplica reglas de negocio**: el núcleo sigue siendo quien
valida y calcula (saldos, totales, ajustes, advertencias). La web puede
validar antes de enviar para dar respuestas inmediatas, pero ante
cualquier diferencia manda la respuesta del núcleo.

### 4.1 Acceso y sesión

**RF-1. Contraseña recordada por dispositivo**
- Cuando abra la app en un dispositivo sin sesión, el sistema deberá
  pedirme la contraseña única de la app (001/RNF-4) antes de mostrar
  cualquier dato.
- Cuando la contraseña sea correcta, el sistema deberá recordarla en ese
  dispositivo y no volver a pedirla hasta que cierre sesión o deje de ser
  válida.
- Si la contraseña es incorrecta, entonces el sistema deberá decirlo sin
  revelar nada más y permitirme intentarlo de nuevo.
- Si el núcleo rechaza la contraseña recordada (p. ej., porque la
  cambié), entonces el sistema deberá olvidarla y volver a pedirla, sin
  perder lo que estaba escribiendo en el formulario abierto.

**RF-2. Cerrar sesión**
- Cuando cierre sesión, el sistema deberá borrar del dispositivo la
  contraseña y cualquier dato mío que haya guardado (incluida la última
  cuenta usada, RF-9).

### 4.2 Conexión

**RF-3. Despertar el servidor**
- Cuando se abra la app, el sistema deberá avisar al núcleo de inmediato
  para que «despierte» si estaba dormido (el plan gratuito lo apaga tras
  un rato sin uso), mientras yo escribo el monto.
- Mientras el núcleo no responda, el sistema deberá mostrar que se está
  conectando, sin bloquear la escritura del formulario.
- Un servicio externo gratuito de tareas programadas (p. ej.,
  cron-job.org) deberá consultar `GET /api/v1/health` del núcleo
  publicado cada 10 minutos para que no se duerma. Esa ruta es pública
  y no consulta la base de datos (001/RNF-4), así que el ping no expone
  datos ni mantiene encendida la base de datos. Las 750 horas gratis al
  mes de Render alcanzan para un servicio encendido todo el mes (un mes
  tiene como máximo 744 horas).

**RF-4. Sin conexión**
- Mientras no haya conexión a internet, el sistema deberá mostrar un
  aviso visible e impedir guardar, conservando lo que haya escrito en el
  formulario.
- El sistema no deberá guardar movimientos en el dispositivo para
  enviarlos después (fuera de alcance, sección 7).

### 4.3 Montos y fechas en la interfaz

**RF-5. Escribir montos**
- El sistema deberá aceptar montos escritos en formato colombiano: punto
  como separador de miles y coma como separador decimal, con hasta dos
  decimales. Por ejemplo, «25000», «25.000» y «$ 25.000» son
  `2500000` centavos, y «1.234,56» es `123456`.
- El sistema deberá ignorar el signo «$» y los espacios.
- Si el texto tiene un punto que no va seguido de exactamente tres
  dígitos (p. ej., «25.5»), entonces el sistema deberá rechazarlo como
  ambiguo y pedirme que lo escriba de nuevo.
- Si el monto de un movimiento es cero, negativo, tiene más de dos
  decimales o no es un número, entonces el sistema deberá rechazarlo antes
  de enviarlo.
- Donde el campo sea un saldo (saldo inicial de una cuenta o saldo real de
  un ajuste), el sistema deberá aceptar también cero y valores negativos
  con el signo «-».
- El sistema deberá convertir el monto a centavos enteros sin usar
  números decimales con pérdida de precisión (constitución, principio 2).
- En el celular, el campo de monto deberá abrir el teclado numérico.

**RF-6. Mostrar montos**
- El sistema deberá mostrar todo monto y saldo en pesos colombianos con
  formato colombiano: «$ 25.000», «$ 1.234,56», «-$ 5.000». Los
  centavos se muestran solo si son distintos de cero.
- El sistema deberá distinguir visualmente entradas y salidas (p. ej., un
  gasto frente a un ingreso) y los saldos negativos.

**RF-7. Fechas**
- El sistema deberá proponer como fecha de un movimiento nuevo el día de
  hoy en Bogotá, y permitir cambiarla con un acceso directo a «ayer» y un
  selector de fecha.
- El sistema no deberá permitir elegir fechas futuras.
- El sistema deberá mostrar las fechas en español (p. ej., «hoy», «ayer»,
  «lun. 23 nov.»).

### 4.4 Registro rápido

**RF-8. Registrar un gasto en 3 toques**
- El sistema deberá ofrecer, desde cualquier pantalla principal, un botón
  siempre visible para registrar.
- Cuando lo toque, el sistema deberá abrir el formulario de gasto con el
  cursor en el monto y el teclado numérico abierto.
- El sistema deberá permitir guardar un gasto con estos pasos, partiendo
  de la pantalla de inicio: (1) tocar «registrar», escribir el monto,
  (2) tocar una categoría y (3) tocar «guardar». Escribir no cuenta como
  toque; tocar un botón, una opción o un campo sí.
- El sistema deberá mostrar las categorías de gasto activas como opciones
  grandes que se tocan directamente, con las que más uso primero.
- El núcleo deberá calcular ese orden: las categorías se ordenan por
  cuántos movimientos vigentes las usaron en los últimos 90 días, de
  más a menos, contando solo los movimientos del usuario autenticado
  (D-4).

**RF-9. Valores por defecto inteligentes**
- El sistema deberá proponer como cuenta la última que usé para ese tipo
  de movimiento en ese dispositivo; en una transferencia, el último origen
  y el último destino.
- Si no hay una última cuenta o ya no está activa, entonces el sistema
  deberá proponer la primera cuenta activa y, si no tengo ninguna, invitarme
  a crear una.
- El sistema deberá mostrar la cuenta propuesta y permitir cambiarla con
  un toque antes de guardar.

**RF-10. Otros tipos de movimiento**
- El sistema deberá permitir cambiar el tipo en el formulario de
  registro entre gasto, ingreso, transferencia y rendimiento, conservando
  el monto escrito.
- Cuando el tipo sea ingreso, el sistema deberá mostrar solo categorías
  de ingreso; en transferencia y rendimiento, ninguna categoría.
- Cuando el tipo sea transferencia, el sistema deberá pedir origen y
  destino, y no deberá permitir que sean la misma cuenta.
- El sistema deberá mostrar las cuentas activas indicando cuáles son
  bolsillos y de qué banco.
- El ajuste no se registra desde aquí, sino desde la cuenta (RF-16).

**RF-11. Comercio y nota**
- El sistema deberá permitir añadir, de forma opcional y sin que estorbe
  al flujo de 3 toques, un comercio y una nota.
- Mientras escriba el comercio, el sistema deberá sugerir los comercios
  que ya he usado que coincidan con lo escrito.

**RF-12. Confirmación, advertencias y doble envío**
- Cuando el núcleo guarde el movimiento, el sistema deberá confirmarlo de
  forma breve (monto, categoría o cuentas) y dejarme listo para registrar
  otro o volver.
- Cuando el núcleo devuelva advertencias (001/RF-14), el sistema deberá
  mostrarlas junto a la confirmación con la cuenta y su saldo resultante.
- Mientras un guardado esté en curso, el sistema deberá impedir enviarlo
  de nuevo, para no crear duplicados por un doble toque.
- Si la conexión se pierde después de enviar y no se sabe si el núcleo lo
  guardó, entonces el sistema deberá decírmelo así y sugerirme revisar los
  movimientos antes de reintentar, sin reintentar por su cuenta.
- Si el núcleo rechaza el movimiento, entonces el sistema deberá mostrar
  el mensaje junto al campo que falló y conservar lo escrito.

### 4.5 Inicio

**RF-13. Pantalla de inicio**
- Cuando abra la app con sesión, el sistema deberá mostrar:
  - el saldo total (001/RF-16);
  - el gasto, el ingreso y el neto del mes en curso, con los mismos
    totales del listado (001/RF-17);
  - mis últimos movimientos, con acceso al listado completo.
- El sistema deberá permitir actualizar los datos de la pantalla
  manualmente.
- Esta pantalla será la que crezca hasta el dashboard de la spec 003.

### 4.6 Saldos y ajuste

**RF-14. Saldos**
- El sistema deberá mostrar el saldo propio de cada cuenta, el subtotal
  de cada banco con sus bolsillos (los bolsillos agrupados bajo su banco)
  y el total general, tal como los devuelve el núcleo (001/RF-16).
- El sistema deberá mostrar las cuentas archivadas con saldo distinto de
  cero, marcadas como archivadas.
- Cuando toque una cuenta, el sistema deberá llevarme a sus movimientos
  (filtro por esa cuenta, RF-17) y a sus acciones (ajustar, editar,
  archivar).

**RF-15. Ver una cuenta**
- El sistema deberá mostrar de cada cuenta su nombre, tipo, banco padre
  (si es bolsillo), saldo propio, saldo inicial, fecha de inicio y estado.

**RF-16. Ajustar al saldo real**
- Cuando elija ajustar una cuenta, el sistema deberá mostrarme su saldo
  actual propio y pedirme el saldo real que veo en el banco.
- Donde la cuenta sea un banco con bolsillos, el sistema deberá aclarar
  que se compara solo el saldo propio, sin los bolsillos (001/RF-12).
- Antes de confirmar, el sistema deberá mostrar la diferencia y si será
  un ajuste de entrada o de salida.
- Cuando el núcleo informe que la cuenta ya cuadra, el sistema deberá
  decirlo sin crear nada.

### 4.7 Movimientos

**RF-17. Listar y filtrar**
- El sistema deberá listar los movimientos en el orden del núcleo
  (001/RF-17), agrupados por día, mostrando tipo, monto, categoría o
  cuentas, comercio y fecha.
- El sistema deberá permitir filtrar por rango de fechas (con atajos
  «este mes», «mes pasado» y un rango personalizado), cuentas, categorías
  y tipos, y mostrar u ocultar los anulados.
- El sistema deberá mostrar los totales del conjunto filtrado (ingresos
  con rendimientos por separado, gastos y neto) tal como los devuelve el
  núcleo.
- El sistema deberá cargar más resultados a medida que avance por la
  lista, sin recargar los que ya veo.
- El sistema deberá mostrar los anulados marcados como tales y
  distinguir los ajustes, que no suman en los totales.
- Donde un filtro no tenga resultados, el sistema deberá decirlo y
  ofrecer quitar los filtros.

**RF-18. Ver un movimiento y su historial**
- Cuando toque un movimiento, el sistema deberá mostrar todos sus datos,
  su estado (vigente o anulado, con momento y motivo) y las acciones
  permitidas para él.
- El sistema deberá mostrar su historial de versiones en orden
  cronológico, resaltando qué cambió en cada una (001/RF-20).

**RF-19. Corregir**
- Cuando corrija un movimiento, el sistema deberá mostrar el mismo
  formulario de registro con los datos actuales y permitir cambiar todo
  excepto el tipo.
- El sistema no deberá ofrecer corregir un ajuste ni un movimiento
  anulado.
- El sistema deberá mostrar como opciones la cuenta y la categoría que
  el movimiento ya tiene aunque estén archivadas, marcadas así, y solo
  cuentas y categorías activas como opciones nuevas (001/RF-19).
- Si la corrección no cambia nada, entonces el sistema deberá decirlo
  sin enviarla como cambio.

**RF-20. Anular**
- Cuando elija anular un movimiento, el sistema deberá pedirme
  confirmación, explicarme que la anulación es definitiva y permitirme
  escribir un motivo opcional.
- El sistema no deberá ofrecer anular un movimiento ya anulado ni ninguna
  forma de borrar un movimiento.

### 4.8 Cuentas y categorías

**RF-21. Administrar cuentas**
- El sistema deberá permitir crear una cuenta con nombre, tipo, saldo
  inicial y fecha de inicio (por defecto, hoy), y elegir el banco padre
  solo cuando el tipo sea bolsillo, entre los bancos activos.
- El sistema deberá permitir renombrar una cuenta y, solo si no tiene
  movimientos, editar su saldo inicial y su fecha de inicio. Si los tiene,
  deberá explicarme que el saldo se corrige con un ajuste y ofrecerme
  hacerlo.
- El sistema deberá permitir archivar, desarchivar y borrar cuentas,
  mostrando el motivo en español cuando el núcleo lo rechace (p. ej., qué
  bolsillos archivar primero).
- El sistema deberá permitir ver las cuentas archivadas aparte de las
  activas.

**RF-22. Administrar categorías**
- El sistema deberá listar mis categorías separadas en gasto e ingreso, y
  las archivadas aparte.
- El sistema deberá permitir crear (nombre y clase), renombrar, archivar,
  desarchivar y borrar categorías, mostrando el motivo cuando el núcleo
  lo rechace (p. ej., una categoría ya usada no se borra; se archiva).

### 4.9 Navegación, mensajes e instalación

**RF-23. Navegación preparada para crecer**
- El sistema deberá tener una navegación principal siempre a mano en el
  celular, con acceso directo a: Inicio, Movimientos, Registrar, Cuentas
  (saldos) y Más (categorías, cerrar sesión y datos de la app).
- La navegación deberá admitir una sección nueva (Reportes, spec 003) sin
  reorganizar las existentes.
- Cuando use la app en una pantalla ancha (computador), el sistema deberá
  seguir siendo usable, aunque el diseño esté pensado para el celular.
- El botón «atrás» del celular deberá volver a la pantalla anterior
  dentro de la app.
- El sistema deberá mostrarse en tema claro u oscuro según el tema del
  sistema del dispositivo, y cambiar si este cambia (D-1).

**RF-24. Mensajes y estados**
- El sistema deberá mostrar en español los mensajes de error que
  devuelve el núcleo, junto al campo que falló cuando el núcleo lo indique.
- Si el error no viene del núcleo (sin conexión, servidor caído, error
  inesperado), entonces el sistema deberá mostrar un mensaje en español
  que diga qué pasó y qué puedo hacer.
- Mientras se cargan datos, el sistema deberá indicarlo, y cuando no haya
  datos (sin cuentas, sin movimientos), deberá explicarlo y sugerir el
  siguiente paso.

**RF-25. Instalación como PWA**
- El sistema deberá poder instalarse en la pantalla de inicio del celular
  (Android con Chrome e iPhone con Safari), con nombre, ícono propio y
  abriéndose a pantalla completa, sin la barra del navegador.
- Cuando haya una versión nueva publicada, el sistema deberá usarla la
  siguiente vez que abra la app, sin que tenga que reinstalarla.

### 4.10 Publicación

**RF-26. App publicada**
- El sistema deberá estar publicado en internet con HTTPS: la web en
  Vercel, el núcleo en Render y la base de datos en Neon, todos en plan
  gratuito (constitución, principio 7).
- El núcleo publicado deberá ejecutarse en modo producción: contraseña
  obligatoria y documentación de la API desactivada (001/RNF-4).
- El núcleo deberá aceptar peticiones del navegador solo desde la web
  publicada (y desde la web local en desarrollo), no desde cualquier
  sitio.
- El esquema de la base de datos en producción deberá crearse y
  actualizarse con las migraciones de Alembic, nunca a mano.
- Los secretos (contraseña, conexión a la base de datos) deberán
  configurarse en los paneles de cada proveedor, nunca en git.
- Publicar una versión nueva deberá ser reproducible siguiendo una guía
  escrita en el repositorio. La guía incluye cómo configurar el ping
  externo de RF-3 y por qué las 750 horas gratis de Render alcanzan para
  todo el mes.

## 5. Requisitos no funcionales

- **RNF-1. Rapidez de registro (test E2E):** una prueba de punta a punta
  registra un gasto desde la pantalla de inicio en 3 toques o menos
  (RF-8) y comprueba que aparece en el listado y que el saldo cambió.
- **RNF-2. Mobile-first (test y revisión):** todas las pantallas se usan
  sin desplazamiento horizontal desde 360 px de ancho, con zonas táctiles
  de al menos 44 × 44 px. Funciona en las versiones recientes de Chrome
  (Android) y Safari (iOS).
- **RNF-3. Rendimiento (medición):** con el núcleo despierto, en un
  celular de gama media con 4G:
  - la app abre y el formulario de registro es usable en menos de 3 s;
  - tras tocar «guardar», la confirmación aparece en menos de 1 s.
  La espera al despertar el núcleo del plan gratuito (puede superar los
  30 s) queda fuera de esta medida, pero se mitiga con RF-3 (ping
  externo y aviso al abrir) y se documenta.
- **RNF-4. Dinero exacto (test):** la conversión de texto a centavos y de
  centavos a pesos se prueba con pruebas unitarias que cubren todos los
  casos de RF-5 y RF-6 y los casos límite de la sección 6. Ningún cálculo
  de dinero usa números decimales.
- **RNF-5. Seguridad (test y revisión):**
  - la web y el núcleo publicados solo se sirven por HTTPS;
  - la contraseña nunca viaja en la URL ni se escribe en registros;
  - el núcleo rechaza peticiones de navegador desde orígenes no
    permitidos (RF-26);
  - ninguna página de la web muestra datos sin una sesión válida.
- **RNF-6. Datos sintéticos (revisión):** las pruebas, capturas y demos
  usan datos inventados. Los datos reales viven solo en la base de datos
  de producción; nunca entran a git ni a los registros de CI.
- **RNF-7. Idioma y formato (test):** toda la interfaz está en español,
  con montos y fechas en formato colombiano.
- **RNF-8. Verificabilidad (test):** cada RF tiene al menos una prueba
  automatizada (unitaria, de componente o E2E), salvo los marcados «por
  revisión». La fecha de «hoy» se puede fijar en las pruebas. La
  integración continua ejecuta lint, pruebas y compilación de la web
  además de lo del backend, y la cobertura del backend sigue ≥ 90 %.
- **RNF-9. Accesibilidad básica (test y revisión):** cada campo tiene su
  etiqueta, el contraste del texto cumple WCAG AA y la información no se
  transmite solo con color (p. ej., un gasto lleva signo, no solo rojo).
- **RNF-10. Aislamiento (test):** la web no añade lecturas ni escrituras
  que se salten el filtro por usuario del núcleo. Si esta spec añade o
  cambia un endpoint, este incluye su prueba de aislamiento entre dos
  usuarios (001/RNF-5).
- **RNF-11. Preparada para crecer (revisión):** la estructura de
  pantallas y componentes permite añadir el dashboard (003), los usuarios
  (004) y nuevas secciones sin reescribir lo existente.

## 6. Casos límite

Montos en centavos: `2500000` = $ 25.000.

| # | Caso | Comportamiento esperado |
|---|------|------------------------|
| CL-1 | Escribo «25000», «25.000» o «$ 25.000» | `2500000`. |
| CL-2 | Escribo «1.234,56» | `123456`. |
| CL-3 | Escribo «25.5» | Rechazado como ambiguo; pide escribirlo de nuevo. |
| CL-4 | Escribo «25,555» (tres decimales) | Rechazado. |
| CL-5 | Escribo «0», «-5.000» o «abc» como monto de un gasto | Rechazado antes de enviar. |
| CL-6 | Escribo «-5.000» como saldo real de un ajuste | Aceptado: `-500000`. |
| CL-7 | Monto que supera el límite técnico (001/RF-1) | Rechazado con mensaje en español. |
| CL-8 | Toco «guardar» dos veces muy rápido | Se crea un solo movimiento. |
| CL-9 | Se cae la conexión justo después de tocar «guardar» | Aviso de que no se sabe si se guardó; no reintenta solo; conserva lo escrito. |
| CL-10 | Abro la app sin internet | Aviso de sin conexión; no deja guardar. |
| CL-11 | Abro la app con el núcleo dormido | Muestra «conectando…», me deja escribir el monto y guarda cuando el núcleo responde. |
| CL-12 | La última cuenta usada fue archivada | Propone la primera cuenta activa. |
| CL-13 | Abro el registro sin tener cuentas | Me invita a crear una cuenta. |
| CL-14 | Transferencia con origen = destino | La web no lo permite. |
| CL-15 | Gasto que deja la cuenta en negativo | Se guarda y muestra la advertencia con el saldo resultante. |
| CL-16 | Fecha de mañana | No se puede elegir. |
| CL-17 | Fecha anterior al inicio de la cuenta | El núcleo la rechaza; el mensaje aparece junto a la fecha. |
| CL-18 | Cambio de gasto a ingreso en el formulario con monto escrito | Conserva el monto; cambia a categorías de ingreso. |
| CL-19 | Abro un ajuste o un anulado | No aparece la opción de corregir; el ajuste sí puede anularse. |
| CL-20 | Corrijo un gasto con categoría archivada sin cambiarla | Se permite; la categoría aparece marcada como archivada. |
| CL-21 | Ajuste de Lulo con bolsillos | Compara solo el saldo propio; la pantalla lo aclara. |
| CL-22 | Ajuste cuando el saldo real coincide | Informa que la cuenta cuadra; no crea nada. |
| CL-23 | Archivar Lulo con bolsillos activos | Muestra el rechazo del núcleo indicando qué bolsillos archivar primero. |
| CL-24 | Borrar una categoría ya usada | Muestra por qué no se puede y sugiere archivarla. |
| CL-25 | Cambié la contraseña en el servidor | La app la olvida, la pide de nuevo y conserva el formulario abierto. |
| CL-26 | Cierro sesión | Se borran la contraseña y la última cuenta usada del dispositivo. |
| CL-27 | Filtro sin resultados | Lo dice y ofrece quitar los filtros. |
| CL-28 | Publico una versión nueva | Al reabrir la app instalada se usa la nueva. |
| CL-29 | Una página externa intenta llamar al núcleo publicado desde el navegador | El núcleo no lo permite. |

## 7. Fuera de alcance

- **Dashboard y análisis (003):** gráficos, tablas de análisis,
  promedios, variación mes a mes por categoría, ahorro, presupuesto vs.
  real y saldo a una fecha pasada.
- **Metas de ahorro:** spec propia después de la 003 (D-3).
- **Recomendaciones:** spec 003; las que usan ML, en la 008.
- **Sin conexión:** registrar sin internet y sincronizar después. La app
  requiere conexión (puede añadirse en una spec futura).
- **Usuarios (004):** registro, inicio de sesión por usuario,
  recuperación de contraseña.
- **Otras specs:** WhatsApp (005), importar el Excel (006), conciliación
  (007) y sugerencias de categoría (008).
- **Interfaz:** notificaciones, atajos de monto como «25k», desbloqueo
  con huella, otros idiomas, exportar datos y elegir el orden de las
  cuentas a mano.
- **Núcleo:** cambios de reglas de negocio. Si la web necesita un cambio
  en la API, se propone primero en esta spec (sección 10).

## 8. Criterios de finalización

La spec 002 está terminada cuando:

1. Cada RF (RF-1 a RF-26) tiene pruebas automatizadas que pasan o, donde
   se indica, revisión, y cada caso límite de la sección 6 está cubierto
   por al menos una.
2. La prueba E2E del registro rápido pasa (RNF-1).
3. La integración continua corre lint, pruebas y compilación de la web y
   del backend, en verde; la cobertura del backend sigue ≥ 90 %.
4. La app está publicada (RF-26): la instalo en mi celular, inicio
   sesión, creo mis cuentas reales y registro un gasto real en 3 toques.
5. RNF-3 se mide en mi celular y se anota el resultado.
6. Por revisión: no hay datos reales en el repositorio, la documentación
   de la API está desactivada en producción y existe la guía de
   publicación.

## 9. Dudas resueltas

- **D-1** La app sigue el tema claro u oscuro del sistema (RF-23).
- **D-2** Se acepta que Render gratis duerma el núcleo, con dos
  mitigaciones: avisar al núcleo al abrir la app y un ping externo cada
  10 minutos a `/api/v1/health` (RF-3). Se revisa en la 005, cuando el
  núcleo pase a Railway.
- **D-3** Las metas de ahorro van en una spec propia después de la 003,
  que pasa a llamarse «Dashboard y reportes» (roadmap de `AGENTS.md`).
- **D-4** El núcleo calcula el orden de las categorías por uso en los
  últimos 90 días, con un endpoint nuevo y su prueba de aislamiento
  (RF-8, RNF-10).

## 10. Cambios en otros documentos

Aprobados el 2026-11-26:

1. **Núcleo (API):** permitir peticiones del navegador desde el origen
   de la web (RF-26). El plan decide si se hace con CORS en el núcleo o
   con un proxy en Vercel que evita necesitarlo.
2. **Núcleo (API):** un endpoint nuevo con el uso de cada categoría en
   los últimos 90 días (D-4). Lleva sus pruebas, incluida la de
   aislamiento entre dos usuarios (RNF-10).
3. **AGENTS.md, roadmap:** la 003 pasa a «Dashboard y reportes» y se
   añade la spec de metas de ahorro (D-3). **Aplicado.**
