# Spec 002 — Web

- **Estado:** Implementada (2027-01-01), con las excepciones de la
  sección 8.1
- **Fecha:** 2026-11-26
- **Roadmap:** segunda versión funcional (002 de 009)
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
2. Registrar un gasto en **3 toques más escribir el monto**.
3. Ver de un vistazo cuánto dinero tengo y cuánto he gastado este mes.
4. Revisar, filtrar, corregir y anular mis movimientos.
5. Cuadrar el saldo de una cuenta con lo que veo en el banco.
6. Crear y administrar mis cuentas y categorías.

### Qué no es esta versión
No es el dashboard de análisis. La visión final incluye una pantalla
bonita e interactiva con ingresos, gastos, categorías, tablas, promedios,
variación mes a mes por categoría, ahorro, metas y recomendaciones. Eso
llega en la spec 003, y las metas de ahorro, en la 009 (D-3).
Esta versión deja una pantalla de inicio simple y una navegación
**diseñada para que el dashboard se añada después sin rehacerla**.

## 2. Usuarios

| Usuario | Descripción |
|---------|-------------|
| **Yo (propietario)** | Único usuario en esta versión. Uso la app sobre todo desde mi celular (iPhone 16), muchas veces de pie o en movimiento, justo después de pagar. |
| **Conocidos (futuros)** | Llegan con la spec 004. La web no debe asumir nada que impida tener varios usuarios después (p. ej., datos de un usuario guardados en el dispositivo sin poder borrarse). |

## 3. Historias de usuario

- **HU-1:** Como propietario, quiero instalar la app en mi celular para
  abrirla desde la pantalla de inicio como una app normal.
- **HU-2:** Como propietario, quiero escribir la contraseña como máximo
  una vez cada 30 días por dispositivo, salvo que cierre la sesión o
  cambie la contraseña, para no perder tiempo cada vez que registro algo.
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

**Verificación.** Todo RF se verifica con pruebas automatizadas
(unitarias, de componente o E2E). Las viñetas marcadas **[revisión]**
se verifican, en cambio, por revisión manual (en mi iPhone 16 cuando
dependen del celular), porque son subjetivas o no pueden correr en la
integración continua (RNF-8).

La web **no duplica reglas de negocio**: el núcleo sigue siendo quien
valida y calcula (saldos, totales, ajustes, advertencias, cambios de una
corrección). La web puede validar el formato antes de enviar para dar
respuestas inmediatas, pero ante cualquier diferencia o conflicto manda
la respuesta del núcleo.

### 4.1 Acceso y sesión

**RF-1. Sesión de 30 días por dispositivo**
- Cuando abra la app en un dispositivo sin sesión, el sistema deberá
  pedirme la contraseña única de la app (001/RNF-4) antes de mostrar
  cualquier dato.
- Mientras el aviso de despertar (RF-3) no responda, el botón «Entrar»
  deberá mostrar «conectando…» y quedar desactivado.
- Si la contraseña escrita contiene caracteres que no sean ASCII
  imprimibles o espacios (p. ej., «ñ», tildes), entonces el sistema
  deberá rechazarla antes de enviarla y explicar que la contraseña de la
  app no puede contenerlos.
- Cuando la contraseña sea correcta, el núcleo deberá abrir una sesión de
  30 días en ese navegador. El plazo no se renueva con el uso.
- El sistema no deberá guardar la contraseña en el dispositivo. Al
  abrirse, deberá borrar la que haya dejado una versión anterior
  (`finanzas.v1.password`).
- El login deberá permitir que el gestor de contraseñas del celular
  guarde y rellene la contraseña. **[revisión]** Se comprueba en mi
  iPhone 16, en Safari y en la app instalada.
- Si la contraseña es incorrecta, entonces el sistema deberá decirlo sin
  revelar nada más y permitirme intentarlo de nuevo.
- Si el núcleo responde que hubo demasiados intentos fallidos (RF-27),
  entonces el sistema deberá mostrar su mensaje en español e indicar que
  espere antes de reintentar.
- Si la sesión venció o se cerró, entonces el sistema deberá pedir la
  contraseña sin perder lo que estaba escribiendo.

**RF-2. Cerrar sesión**
- Cuando cierre sesión, el núcleo deberá borrar esa sesión, y el sistema,
  los datos míos guardados en el dispositivo (incluidas las últimas
  cuentas usadas, RF-9, y los comercios cargados, RF-11).
- Cuando elija «Cerrar todas las sesiones», el sistema deberá pedir
  confirmación y el núcleo borrar todas las mías, incluida la actual.
- Si el núcleo no confirma el cierre, entonces el sistema deberá decirlo y
  no dar la sesión por cerrada.
- Cambiar `APP_PASSWORD` o `SESSION_SECRET` (RNF-5) deberá invalidar todas
  las sesiones.

### 4.2 Conexión

**RF-3. Despertar el servidor**
- En esta spec, **abrir la app** significa abrirla desde cero o que
  vuelva a primer plano (p. ej., al regresar a ella desde otra app).
- Cada vez que se abra la app, el sistema deberá:
  - avisar al núcleo de inmediato con una consulta a
    `GET /api/v1/health`, para que «despierte» si estaba dormido,
    mientras yo escribo el monto;
  - recargar los datos de la pantalla actual (RF-24) y la lista de
    comercios (RF-11).
- Mientras esa consulta no responda, el sistema deberá permitirme
  escribir en el formulario, pero mantener «guardar» desactivado y
  mostrar «conectando…».
- Si la consulta no responde en 90 s, entonces el sistema deberá mostrar
  «No se pudo conectar con el servidor» y un botón «Reintentar» que la
  repita, conservando lo escrito.
- **[revisión]** Un servicio externo gratuito de tareas programadas
  (p. ej., cron-job.org) deberá consultar `GET /api/v1/health` del núcleo
  publicado cada 10 minutos para que no se duerma. Esa ruta es pública y
  no consulta la base de datos (001/RNF-4), así que el ping no expone
  datos ni gasta las horas gratis de Neon. Las 750 horas gratis al mes de
  Render son por *workspace* y alcanzan para **un solo** servicio
  encendido todo el mes (un mes tiene como máximo 744 horas); por eso en
  Render solo va el núcleo.

**RF-4. Sin conexión**
- Mientras no haya conexión a internet, el sistema deberá mostrar un
  aviso visible e impedir guardar, conservando lo que haya escrito en el
  formulario.
- El sistema no deberá guardar movimientos en el dispositivo para
  enviarlos después (fuera de alcance, sección 7).

### 4.3 Montos y fechas en la interfaz

**RF-5. Escribir montos**
- El sistema deberá aceptar montos escritos en formato colombiano: punto
  como separador de miles y coma como separador decimal, con uno o dos
  decimales. Por ejemplo, «25000», «25.000» y «$ 25.000» son `2500000`
  centavos; «1.234,56» es `123456`, y «25,5» es `2550` ($ 25,50).
- El sistema deberá ignorar el signo «$» y todos los espacios.
- Donde el texto use puntos, el sistema deberá exigir que el primer grupo
  tenga de 1 a 3 dígitos y cada grupo siguiente exactamente 3. Si no
  (p. ej., «25.5», «1.2345» o «1234.567»), entonces deberá rechazarlo
  como ambiguo y pedirme que lo escriba de nuevo.
- Si la parte entera empieza por cero y no es exactamente «0» (p. ej.,
  «05.000» o «007»), entonces el sistema deberá rechazarla. «0,50» sí es
  válido (`50`).
- Si el texto lleva el signo «+», termina en coma («25,»), tiene más de
  dos decimales o no es un número, entonces el sistema deberá rechazarlo
  antes de enviarlo.
- Si el monto de un movimiento es cero o negativo, entonces el sistema
  deberá rechazarlo antes de enviarlo.
- Donde el campo sea un saldo (saldo inicial de una cuenta o saldo real de
  un ajuste), el sistema deberá:
  - aceptar también cero y valores negativos;
  - ofrecer un botón «±» que cambie el signo, porque el teclado numérico
    del celular no tiene «-»;
  - aceptar el signo escrito o pegado como «-$ 5.000» o «$ -5.000».
- El sistema deberá convertir el monto a centavos enteros sin usar
  números decimales con pérdida de precisión (constitución, principio 2).
- En el celular, el campo de monto deberá abrir el teclado numérico.
- El campo deberá ofrecer siempre un botón «,», porque en algunas regiones
  ese teclado solo muestra el punto. Cuando lo toque, el sistema deberá
  agregar la coma al final de lo escrito, sin cerrar el teclado:
  - si todavía no hay dígitos, escribe «0,»;
  - si lo escrito termina en punto, la coma lo reemplaza;
  - si ya hay una coma, no cambia nada.

**RF-6. Mostrar montos**
- El sistema deberá mostrar todo monto y saldo en pesos colombianos con
  formato colombiano: «$ 25.000», «$ 1.234,56», «-$ 5.000». Los
  centavos se muestran solo si son distintos de cero, y entonces siempre
  con dos dígitos («$ 1.234,50»).
- **[revisión]** El sistema deberá distinguir visualmente entradas y
  salidas (p. ej., un gasto frente a un ingreso) y los saldos negativos.
  El signo sí se verifica con pruebas (RNF-9).

**RF-7. Fechas**
- El sistema deberá calcular «hoy» siempre en la zona `America/Bogota`,
  sin importar la zona horaria del celular.
- El sistema deberá proponer como fecha de un movimiento nuevo el «hoy»
  calculado en el momento de abrir el formulario, y recalcularlo cada vez
  que lo abra.
- El sistema deberá permitir cambiar la fecha con un acceso directo a
  «ayer» y un selector de fecha que no ofrezca fechas futuras. El núcleo
  sigue siendo quien valida las fechas futuras (001/RF-2).
- El sistema deberá mostrar las fechas en español (p. ej., «hoy», «ayer»,
  «lun. 23 nov.») y añadir el año solo si no es el año actual
  («mié. 24 dic. 2025»).

### 4.4 Registro rápido

**RF-8. Registrar un gasto en 3 toques más el monto**
- El sistema deberá ofrecer en todas las pestañas principales (RF-23) un
  botón central «+» siempre visible para registrar.
- Cuando lo toque, el sistema deberá abrir el formulario de gasto con el
  cursor en el monto.
- El sistema deberá permitir guardar un gasto con estos pasos, partiendo
  de la pantalla de inicio: (1) tocar «+», escribir el monto, (2) tocar
  una categoría y (3) tocar «guardar». Escribir no cuenta como toque.
  Tocar un botón, una opción o un campo sí cuenta. Cerrar el teclado no
  cuenta.
- **[revisión]** Si el sistema operativo exige un toque extra en el campo
  para abrir el teclado, se acepta; se comprueba en mi iPhone 16. El
  conteo de los 3 toques lo verifica la prueba E2E (RNF-1).
- El sistema deberá mostrar las categorías activas del tipo elegido como
  opciones grandes que se tocan directamente, en el orden que calcula el
  núcleo:
  - de más a menos movimientos vigentes del usuario autenticado que las
    usaron con fecha en los últimos 90 días (contando hoy);
  - los empates y las categorías sin uso, en orden alfabético sin
    distinguir tildes ni mayúsculas.
  Aplica igual a las categorías de gasto y de ingreso (D-4).

**RF-9. Valores por defecto inteligentes**
- El sistema deberá proponer como cuenta la última que usé para ese tipo
  de movimiento en un registro nuevo hecho desde ese dispositivo; en una
  transferencia, el último origen y el último destino. Las correcciones y
  los registros hechos en otros dispositivos no cuentan.
- Si no hay una última cuenta o ya no está activa, entonces el sistema
  deberá proponer la primera cuenta activa en el orden en que la devuelve
  el núcleo y, si no tengo ninguna, invitarme a crear una.
- El sistema deberá mostrar la cuenta propuesta y permitir cambiarla con
  un toque antes de guardar.
- El botón de guardar deberá nombrar la cuenta elegida: «Guardar en
  Nequi». En una transferencia deberá nombrar el destino: «Transferir a
  Nequi». Si el nombre no cabe, se recorta con «…».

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
- Cada vez que se abra la app (RF-3), el sistema deberá cargar la lista
  de comercios más usados con el límite máximo que permite el núcleo
  (001/RF-13), sin cambiar la API.
- Mientras escriba el comercio, el sistema deberá sugerir los de esa
  lista que coincidan con lo escrito. Los comercios que no estén en esa
  lista no se sugieren.

**RF-12. Confirmación, advertencias y doble envío**
- Cuando el núcleo guarde el movimiento, el sistema deberá confirmarlo de
  forma breve (monto, categoría o cuentas) y volver a la pantalla desde
  la que abrí el registro.
- El botón «atrás» no deberá volver al formulario de un movimiento ya
  guardado.
- **[revisión]** La confirmación es breve y no interrumpe.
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
  - el gasto, el ingreso y el neto del mes en curso (en Bogotá), tal como
    los devuelve el núcleo para ese rango (001/RF-17);
  - mis últimos 10 movimientos, con acceso al listado completo.
- El sistema deberá permitir actualizar los datos de la pantalla
  manualmente.
- Esta pantalla será la que crezca hasta el dashboard de la spec 003.

### 4.6 Cuentas, saldos y ajuste

**RF-14. Saldos**
- El sistema deberá mostrar el saldo propio de cada cuenta, el subtotal
  de cada banco con sus bolsillos (los bolsillos agrupados bajo su banco)
  y el total general, tal como los devuelve el núcleo (001/RF-16).
- El sistema deberá mostrar las cuentas archivadas con saldo distinto de
  cero, marcadas como archivadas.
- Cuando toque una cuenta, el sistema deberá abrir su pantalla de cuenta
  (RF-15).

**RF-15. Pantalla de cuenta**
- El sistema deberá mostrar en una sola pantalla:
  - nombre, tipo, banco padre (si es bolsillo), saldo propio, saldo
    inicial, fecha de inicio y estado;
  - sus movimientos (el listado de RF-17 filtrado por esa cuenta), con
    filtros propios, independientes de los de la pestaña Movimientos;
  - sus acciones: ajustar (RF-16), renombrar, archivar o desarchivar y
    borrar (RF-21).
- Donde la cuenta esté archivada, el sistema no deberá ofrecer
  «ajustar».

**RF-16. Ajustar al saldo real**
- Cuando elija ajustar una cuenta, el sistema deberá mostrarme su saldo
  actual propio como referencia y pedirme el saldo real que veo en el
  banco.
- Donde la cuenta sea un banco con bolsillos, el sistema deberá aclarar
  que se compara solo el saldo propio, sin los bolsillos (001/RF-12).
- El sistema no deberá calcular la diferencia. Cuando confirme, deberá
  enviar el saldo real y mostrar el resultado del núcleo: el ajuste
  creado (monto y si fue de entrada o de salida, con sus advertencias) o
  que la cuenta ya cuadra.

### 4.7 Movimientos

**RF-17. Listar y filtrar**
- El sistema deberá listar los movimientos en el orden del núcleo
  (001/RF-17), agrupados por día, mostrando tipo, monto, categoría o
  cuentas, comercio y fecha.
- El sistema deberá permitir filtrar por rango de fechas (con atajos
  «este mes», «mes pasado» y un rango personalizado), cuentas, categorías
  y tipos, y mostrar u ocultar los anulados.
- Donde se filtre por un banco, el sistema deberá aclarar en pantalla
  que el filtro no incluye sus bolsillos (001/RF-17).
- El sistema deberá conservar los filtros elegidos en la pestaña
  Movimientos mientras la app siga abierta, aunque cambie de pestaña.
- Cuando vuelva a la pestaña Movimientos, el sistema deberá recargar la
  lista desde el principio, con los filtros conservados (RF-24).
- El sistema deberá mostrar los totales del conjunto filtrado (ingresos
  con rendimientos por separado, gastos y neto) tal como los devuelve el
  núcleo.
- Mientras siga en la lista, el sistema deberá cargar más resultados a
  medida que avance, sin recargar los que ya veo.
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
- El sistema no deberá detectar por su cuenta si la corrección cambia
  algo: deberá enviarla y mostrar lo que responda el núcleo, también
  cuando no haya cambios (001/RF-19).

**RF-20. Anular**
- Cuando elija anular un movimiento, el sistema deberá pedirme
  confirmación, explicarme que la anulación es definitiva y permitirme
  escribir un motivo opcional.
- El sistema no deberá ofrecer anular un movimiento ya anulado ni ninguna
  forma de borrar un movimiento.

### 4.8 Administrar cuentas y categorías

**RF-21. Administrar cuentas**
- El sistema deberá permitir crear una cuenta con nombre, tipo, saldo
  inicial y fecha de inicio (por defecto, hoy), y elegir el banco padre
  solo cuando el tipo sea bolsillo, entre los bancos activos.
- El sistema deberá permitir renombrar una cuenta.
- El sistema no deberá permitir editar el saldo inicial ni la fecha de
  inicio. Para corregir un saldo, deberá ofrecerme hacer un ajuste
  (RF-16).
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
- El sistema deberá tener una barra de navegación inferior siempre
  visible con cuatro pestañas principales (Inicio, Movimientos, Cuentas
  y Más) y un botón central «+» para registrar (RF-8).
- La pestaña «Más» deberá contener solo: categorías, la versión de la
  app, cerrar sesión y cerrar todas las sesiones.
- En la spec 003, Reportes deberá poder entrar como quinta pestaña sin
  cambiar las cuatro existentes. **[revisión]**
- **[revisión]** Cuando use la app en una pantalla ancha (computador), el
  sistema deberá seguir siendo usable, aunque el diseño esté pensado para
  el celular.
- El botón o gesto «atrás» del celular deberá volver a la pantalla
  anterior dentro de la app.
- El sistema deberá mostrarse en tema claro u oscuro según el tema del
  sistema del dispositivo, y cambiar si este cambia (D-1).

**RF-24. Datos, mensajes y estados**
- Cuando abra una pantalla, el sistema deberá volver a pedir sus datos al
  núcleo, para no mostrar datos viejos de otra sesión o de otro
  dispositivo. Ante cualquier conflicto, manda la respuesta del núcleo.
- El sistema deberá mostrar en español los mensajes de error que
  devuelve el núcleo, junto al campo que falló cuando el núcleo lo indique.
- Si el error no viene del núcleo (sin conexión, servidor caído, error
  inesperado), entonces el sistema deberá mostrar un mensaje en español.
  **[revisión]** El mensaje dice qué pasó y qué puedo hacer.
- Mientras se cargan datos, el sistema deberá indicarlo, y cuando no haya
  datos (sin cuentas, sin movimientos), deberá explicarlo y sugerir el
  siguiente paso.
- El sistema deberá cortar con «…» los textos que no quepan (nombres,
  comercios, notas) en listas y tarjetas, y mostrarlos completos, en
  varios renglones, en las fichas de una cuenta y de un movimiento.
- El sistema deberá mostrar montos hasta el límite técnico (001/RF-1) sin
  romper el diseño a 360 px de ancho.

**RF-25. Instalación y versiones nuevas**
- **[revisión]** El sistema deberá poder instalarse en la pantalla de
  inicio del celular (Safari en iPhone y Chrome en Android), con nombre e
  ícono propios, y abrirse a pantalla completa, sin la barra del
  navegador.
- Cuando haya una versión nueva publicada mientras uso la app, el sistema
  deberá mostrar un aviso y actualizarse solo cuando toque ese aviso.
- El sistema nunca deberá recargarse solo con un formulario abierto.
- **[revisión]** Cuando abra la app desde cero, el sistema deberá usar la
  última versión publicada, sin que tenga que reinstalarla.

### 4.10 Publicación

**RF-26. App publicada** **[revisión]**, salvo lo indicado
- El sistema deberá estar publicado en internet con HTTPS: la web en
  Vercel, el núcleo en Render (único servicio en esa cuenta, RF-3) y la
  base de datos en Neon, todos en plan gratuito (constitución,
  principio 7).
- El núcleo publicado deberá ejecutarse en modo producción: contraseña
  obligatoria y documentación de la API desactivada (001/RNF-4).
- La web y la API deberán compartir dirección: Vercel reenvía `/api/` al
  núcleo. El núcleo no habilita CORS y deberá rechazar los cambios
  enviados por un navegador desde un origen no autorizado, incluidas las
  *previews* (versiones de prueba) de Vercel. Esta regla se verifica con
  pruebas automatizadas (CL-29, CL-40).
- El esquema de la base de datos en producción deberá crearse y
  actualizarse con las migraciones de Alembic, nunca a mano.
- Los secretos (contraseña, conexión a la base de datos) deberán
  configurarse en los paneles de cada proveedor, nunca en git.
- Publicar una versión nueva deberá ser reproducible siguiendo una guía
  escrita en el repositorio. La guía incluye cómo configurar el ping
  externo de RF-3, por qué las 750 horas de Render (por *workspace*)
  alcanzan solo para un servicio todo el mes, y el riesgo aceptado de
  dejar una sesión abierta en el dispositivo (D-5).

### 4.11 Cambios en el núcleo

**RF-27. Contraseña fuerte y límite de intentos fallidos**
- La fuerza de la contraseña es la defensa principal y el límite de
  intentos es una capa extra. Donde el entorno sea producción, el núcleo
  deberá exigir que `APP_PASSWORD` tenga al menos 16 caracteres; si no,
  no arranca. En local sigue valiendo el mínimo de 12 (001/RNF-4).
- **[revisión]** La contraseña de producción deberá ser una de estas dos:
  - al azar, de unos 32 caracteres, guardada en un gestor de contraseñas;
  - una frase que pueda recordar, de al menos 5 palabras sin relación entre
    sí y no usada en otro sitio.
- El límite aplica solo al inicio de sesión. Tras 10 fallos en 15 minutos
  desde una misma conexión, el núcleo deberá rechazar con `429` y un
  mensaje en español los inicios de sesión desde ella durante 15 minutos,
  incluso con la contraseña correcta. Las sesiones abiertas siguen
  funcionando.
- Además, tras 30 fallos en 15 minutos sumando **todas** las conexiones, el
  núcleo deberá rechazar igual todos los inicios de sesión durante 15
  minutos. Un inicio correcto no reinicia este contador general.
- En producción, la conexión se identifica con `CF-Connecting-IP`, la
  cabecera donde Cloudflare, que está delante de Render, anota quién se
  conectó. Nunca con `X-Forwarded-For` ni con cabeceras de Vercel. Quienes
  entran por Vercel pueden compartir contador.
- Si `CF-Connecting-IP` falta, viene repetida o no es una IP válida,
  entonces todas esas peticiones deberán compartir un solo contador.
- Cuando llegue un inicio de sesión correcto fuera de un bloqueo, el
  núcleo deberá reiniciar el conteo de fallos de esa conexión.
- `GET /api/v1/health` sigue siendo público y no cuenta para este límite.
- **Riesgo aceptado (D-7):** los fallos de otras personas podrían impedirme
  iniciar sesión 15 minutos, y volver a hacerlo mientras insistan.

**RF-28. Uso de categorías**
- El núcleo deberá ofrecer, para el usuario autenticado, el orden de sus
  categorías activas según RF-8 (uso en los últimos 90 días y luego orden
  alfabético), por clase (gasto o ingreso).
- El cálculo deberá contar solo movimientos vigentes del usuario
  autenticado, nunca de otros usuarios.

## 5. Requisitos no funcionales

- **RNF-1. Rapidez de registro (test E2E):** una prueba de punta a punta
  registra un gasto desde la pantalla de inicio con 3 toques más escribir
  el monto (RF-8), y comprueba que aparece en el listado y que el saldo
  cambió.
- **RNF-2. Mobile-first (test y revisión):** todas las pantallas se usan
  sin desplazamiento horizontal desde 360 px de ancho, con zonas táctiles
  de al menos 44 × 44 px (test). Funciona en las dos últimas versiones
  mayores de Chrome y Safari (test en los motores que las emulan), con
  revisión en mi iPhone 16.
- **RNF-3. Rendimiento (medición obligatoria):** con el núcleo despierto,
  en mi iPhone 16 con datos móviles 4G, se mide y **debe cumplirse**:
  - desde abrir la app en frío hasta ver Inicio con sus datos: menos
    de 3 s;
  - desde tocar «+» hasta ver el formulario listo para escribir: menos
    de 1 s, sin contar el toque extra que exija el iPhone para abrir el
    teclado;
  - tras tocar «guardar», la confirmación aparece en menos de 1 s.
  La espera al despertar el núcleo del plan gratuito queda fuera de esta
  medida; se mitiga con RF-3 y se documenta.
- **RNF-4. Dinero exacto (test):** la conversión de texto a centavos y de
  centavos a pesos se prueba con pruebas unitarias que cubren todos los
  casos de RF-5 y RF-6 y los casos límite de la sección 6. Ningún cálculo
  de dinero usa números decimales.
- **RNF-5. Seguridad (test y revisión):**
  - la web y el núcleo publicados solo se sirven por HTTPS;
  - la contraseña nunca viaja en la URL;
  - la base guarda solo el *hash* (una huella que no se puede revertir)
    del token de sesión. Ni el token ni la contraseña se escriben en
    registros;
  - la cookie de sesión va firmada con `SESSION_SECRET`, una clave al azar
    distinta de la contraseña y guardada solo en Render. En producción, si
    falta o tiene menos de 32 caracteres, el núcleo no arranca y el error
    nombra la variable sin mostrar su valor;
  - el núcleo rechaza los cambios enviados por un navegador desde orígenes
    no autorizados (RF-26);
  - el núcleo limita los inicios de sesión fallidos (RF-27);
  - ninguna página de la web muestra datos sin una sesión válida.
- **RNF-6. Datos sintéticos (revisión):** las pruebas, capturas y demos
  usan datos inventados. Los datos reales viven solo en la base de datos
  de producción; nunca entran a git ni a los registros de CI.
- **RNF-7. Idioma y formato (test):** toda la interfaz está en español,
  con montos y fechas en formato colombiano.
- **RNF-8. Verificabilidad (test):** cada RF tiene al menos una prueba
  automatizada, salvo las viñetas marcadas **[revisión]** (sección 4).
  La fecha de «hoy» se puede fijar en las pruebas. La integración
  continua ejecuta lint, pruebas y compilación de la web además de lo del
  backend, y la cobertura del backend sigue ≥ 90 %.
- **RNF-9. Accesibilidad básica (test):** cada campo tiene su etiqueta;
  el contraste del texto cumple WCAG AA, medido con una herramienta
  automática en los temas claro y oscuro; y la información no se
  transmite solo con color (p. ej., un gasto lleva signo, no solo rojo).
- **RNF-10. Aislamiento (test):** la web no añade lecturas ni escrituras
  que se salten el filtro por usuario del núcleo. Cada funcionalidad del
  backend que esta spec añade o cambia (RF-28 y las sesiones de RF-1 y
  RF-2) incluye su prueba de aislamiento entre dos usuarios (001/RNF-5).
  El límite de intentos de RF-27 queda exento porque no lee ni escribe
  datos de usuarios.
- **RNF-11. Preparada para crecer (revisión):** la estructura de
  pantallas y componentes permite añadir el dashboard (003), los usuarios
  (004) y nuevas secciones sin reescribir lo existente.
- **RNF-12. Copias de seguridad** **[revisión]**, salvo los comandos, que
  llevan pruebas: deberá existir una forma gratuita y repetible de copiar
  la base publicada y de comprobar que la copia se puede restaurar en una
  base local aparte.
  - La copia queda cifrada y fuera de git, y no incluye las sesiones.
  - La cadena de conexión no se muestra ni se guarda.
  - Cada copia lleva fecha y hora en el nombre y nunca sobrescribe una
    anterior.
  - La guía de publicación indica guardar una segunda copia cifrada en
    Google Drive o iCloud, con la clave en un gestor de contraseñas
    accesible también desde el celular.

## 6. Casos límite

Montos en centavos: `2500000` = $ 25.000.

| # | Caso | Comportamiento esperado |
|---|------|------------------------|
| CL-1 | Escribo «25000», «25.000», «$ 25.000» o «25 000» | `2500000`. |
| CL-2 | Escribo «1.234,56» | `123456`. |
| CL-3 | Escribo «25.5» o «1.2345» | Rechazado como ambiguo; pide escribirlo de nuevo. |
| CL-4 | Escribo «25,555» (tres decimales) | Rechazado. |
| CL-5 | Escribo «0», «-5.000» o «abc» como monto de un gasto | Rechazado antes de enviar. |
| CL-6 | En un saldo real: «5.000» y toco «±», o escribo «-$ 5.000» o «$ -5.000» | Aceptado: `-500000`. |
| CL-7 | Monto que supera el límite técnico (001/RF-1) | Rechazado con mensaje en español. |
| CL-8 | Toco «guardar» dos veces muy rápido | Se crea un solo movimiento. |
| CL-9 | Se cae la conexión justo después de tocar «guardar» | Aviso de que no se sabe si se guardó; no reintenta solo; conserva lo escrito. |
| CL-10 | Abro la app sin internet | Aviso de sin conexión; no deja guardar. |
| CL-11 | Abro la app con el núcleo dormido | Muestra «conectando…» y me deja escribir; «guardar» (o «Entrar») queda desactivado hasta que responda el aviso de despertar. |
| CL-12 | La última cuenta usada fue archivada | Propone la primera cuenta activa en el orden del núcleo. |
| CL-13 | Abro el registro sin tener cuentas | Me invita a crear una cuenta. |
| CL-14 | Transferencia con origen = destino | La web no lo permite. |
| CL-15 | Gasto que deja la cuenta en negativo | Se guarda y muestra la advertencia con el saldo resultante. |
| CL-16 | Fecha de mañana | No se puede elegir. |
| CL-17 | Fecha anterior al inicio de la cuenta | El núcleo la rechaza; el mensaje aparece junto a la fecha. |
| CL-18 | Cambio de gasto a ingreso en el formulario con monto escrito | Conserva el monto; cambia a categorías de ingreso. |
| CL-19 | Abro un ajuste o un anulado | No aparece la opción de corregir; el ajuste sí puede anularse. |
| CL-20 | Corrijo un gasto con categoría archivada sin cambiarla | Se permite; la categoría aparece marcada como archivada. |
| CL-21 | Ajuste de Lulo con bolsillos | Compara solo el saldo propio; la pantalla lo aclara. |
| CL-22 | Ajuste cuando el saldo real coincide | Muestra que la cuenta cuadra, según el núcleo; no crea nada. |
| CL-23 | Archivar Lulo con bolsillos activos | Muestra el rechazo del núcleo indicando qué bolsillos archivar primero. |
| CL-24 | Borrar una categoría ya usada | Muestra por qué no se puede y sugiere archivarla. |
| CL-25 | Cambié la contraseña en el servidor | Todas las sesiones dejan de valer: la app pide la contraseña y conserva el formulario abierto. |
| CL-26 | Cierro sesión | El núcleo borra esa sesión, y del dispositivo se borran las últimas cuentas usadas y los comercios cargados. |
| CL-27 | Filtro sin resultados | Lo dice y ofrece quitar los filtros. |
| CL-28 | Publico una versión nueva **[revisión]** | Con la app abierta aparece un aviso; al tocarlo se actualiza. Al abrirla desde cero se usa la nueva. |
| CL-29 | Una página externa intenta llamar al núcleo publicado desde el navegador | Un cambio se rechaza con `403`. Una lectura llega sin la cookie y responde `401`. |
| CL-30 | Escribo «25,5» | `2550` ($ 25,50). |
| CL-31 | Escribo «+5.000» o «25,» | Rechazado. |
| CL-32 | Escribo «-$ 5.000» en el monto de un gasto | Rechazado (el signo solo vale en saldos). |
| CL-33 | Escribo una contraseña con «ñ», tildes o espacios | Rechazada antes de enviarla, con explicación. |
| CL-34 | 11.º inicio de sesión fallido desde la misma conexión en 15 min | El núcleo responde `429`; la app muestra el mensaje y pide esperar. |
| CL-35 | El celular está en otra zona horaria y en Bogotá ya es otro día | La fecha propuesta es el «hoy» de Bogotá. |
| CL-36 | Abro el formulario a las 11:59 p. m. y guardo a las 12:01 a. m. | Se guarda con la fecha propuesta al abrir (ayer); la próxima vez que abra el formulario propone el día nuevo. |
| CL-37 | Toco «atrás» después de guardar un movimiento | No vuelve al formulario guardado. |
| CL-38 | Abro una cuenta archivada con saldo distinto de cero | No aparece «ajustar». |
| CL-39 | Comercio de longitud máxima y monto cercano al límite técnico a 360 px | En listas y tarjetas el texto se corta con «…»; en la ficha del movimiento se lee completo. El monto se ve completo sin romper el diseño. |
| CL-40 | Una *preview* de Vercel intenta iniciar sesión o enviar un cambio al núcleo publicado | El núcleo lo rechaza con `403`. |
| CL-41 | Hay una versión nueva mientras tengo un formulario abierto | La app no se recarga sola; muestra el aviso. |
| CL-42 | El núcleo no responde al aviso de despertar en 90 s | «No se pudo conectar con el servidor» y botón «Reintentar»; conserva lo escrito. |
| CL-43 | Escribo «05.000», «007» o «1234.567» | Rechazado. «0,50» se acepta: `50`. |
| CL-44 | Vuelvo a la app desde otra app | Cuenta como abrirla: aviso de despertar, recarga de la pantalla actual y de los comercios. |
| CL-45 | Durante un bloqueo por intentos fallidos llega un inicio de sesión con la contraseña correcta desde esa conexión | Rechazado con `429` hasta que pasen los 15 minutos. |
| CL-46 | Un inicio de sesión trae un `X-Forwarded-For` o un `CF-Connecting-IP` inventado por el cliente | El núcleo ignora el primero. El segundo se rechaza o no evita el bloqueo (se comprueba en producción). |
| CL-47 | En producción, `APP_PASSWORD` tiene 15 caracteres | El núcleo no arranca. |
| CL-48 | Vuelvo a la pestaña Movimientos con filtros puestos | Conserva los filtros y recarga la lista desde el principio. |
| CL-49 | Filtro los movimientos dentro de la pantalla de una cuenta | No cambian los filtros de la pestaña Movimientos. |
| CL-50 | La sesión cumple 30 días | Pide la contraseña y conserva lo escrito. |
| CL-51 | Cierro todas las sesiones | Los demás dispositivos piden la contraseña en su siguiente petición. |
| CL-52 | Alguien reutiliza la cookie de una sesión cerrada | `401`. |
| CL-53 | El navegador tenía `finanzas.v1.password` | Se borra al abrir. |
| CL-54 | Hay un bloqueo y tengo una sesión abierta | Sigo usando la app. |
| CL-55 | En producción, `CF-Connecting-IP` falta, viene repetida o no es una IP válida | Todas esas peticiones comparten un solo contador; `X-Forwarded-For` no cambia nada. |
| CL-56 | 30 inicios de sesión fallidos en 15 min repartidos entre varias conexiones, ninguna con 10 | El siguiente se rechaza con `429` desde cualquier conexión, incluso con la contraseña correcta. Las sesiones abiertas siguen funcionando. |
| CL-57 | En producción falta `SESSION_SECRET` | El núcleo no arranca y el error dice que falta esa variable. |
| CL-58 | El teclado del celular no tiene coma: escribo «25.000», toco «,» y escribo «50» | `2500050` ($ 25.000,50). Con el campo vacío, «,» y «50» dan `50`. Un segundo toque en «,» no agrega otra. |

## 7. Fuera de alcance

- **Dashboard y análisis (003):** gráficos, tablas de análisis,
  promedios, variación mes a mes por categoría, ahorro, presupuesto vs.
  real, saldo a una fecha pasada y recomendaciones basadas en reglas
  simples (p. ej., «este mes gastaste 30 % más en Alimentación»).
- **Recomendaciones con ML:** spec 008.
- **Metas de ahorro:** spec 009 (D-3).
- **Sin conexión:** registrar sin internet y sincronizar después. La app
  requiere conexión (puede añadirse en una spec futura).
- **Usuarios (004):** registro, inicio de sesión por usuario,
  recuperación de contraseña.
- **Otras specs:** WhatsApp (005), importar el Excel (006), conciliación
  (007) y sugerencias de categoría (008).
- **Interfaz:** notificaciones, atajos de monto como «25k», desbloqueo
  con huella, otros idiomas, exportar datos, elegir el orden de las
  cuentas a mano, editar el saldo inicial o la fecha de inicio de una
  cuenta (se usa un ajuste), ver la diferencia de un ajuste antes de
  confirmarlo, detectar en la web una corrección sin cambios, y buscar
  comercios fuera de los más usados.
- **Núcleo:** cambios de reglas de negocio. Los únicos cambios en la API
  son los de la sección 4.11 y la sección 10.

## 8. Criterios de finalización

La spec 002 está terminada cuando:

1. Cada RF (RF-1 a RF-28) tiene pruebas automatizadas que pasan, salvo
   las viñetas **[revisión]**, que están revisadas; y cada caso límite de
   la sección 6 está cubierto por al menos una prueba o revisión.
2. La prueba E2E del registro rápido pasa (RNF-1).
3. La integración continua corre lint, pruebas y compilación de la web y
   del backend, en verde; la cobertura del backend sigue ≥ 90 %.
4. La app está publicada (RF-26): la instalo en mi iPhone 16, inicio
   sesión, creo mis cuentas reales y registro un gasto real en 3 toques
   más el monto.
5. RNF-3 se mide en mi iPhone 16 y cumple ambos umbrales.
6. Por revisión: no hay datos reales en el repositorio, la documentación
   de la API está desactivada en producción y existe la guía de
   publicación.

### 8.1 Excepciones al cierre (2027-01-01)

Por decisión del propietario, la spec se cierra sin comprobar en el
iPhone estos puntos. Los requisitos no cambian y **ninguno se da por
cumplido**:

- **Criterio 5:** RNF-3 no se midió con 4G. Solo hay una impresión de
  uso («carga bien»), sin tiempos.
- **Criterio 4, en parte:** la app está publicada e instalada y tiene las
  cuentas reales, pero el primer movimiento real fue un ingreso. El gasto
  en 3 toques está comprobado por la prueba E2E (RNF-1), no todavía con
  un gasto real.
- **Criterio 1, en parte:** faltan las revisiones con datos reales de
  RF-6 (P-4, colores) y RF-12 (P-5, confirmación).

Se pueden completar después en `docs/review-002.md`, sin reabrir la spec.

## 9. Dudas resueltas

- **D-1** La app sigue el tema claro u oscuro del sistema (RF-23).
- **D-2** Se acepta que Render gratis duerma el núcleo, con dos
  mitigaciones: avisar al núcleo al abrir la app y un ping externo cada
  10 minutos a `/api/v1/health` (RF-3). Se revisa en la 005, cuando el
  núcleo pase a Railway.
- **D-3** Las metas de ahorro van en la spec 009. La 003 pasa a llamarse
  «Dashboard y reportes» (roadmap de `AGENTS.md`).
- **D-4** El núcleo calcula el orden de las categorías por uso en los
  últimos 90 días, con un endpoint nuevo y su prueba de aislamiento
  (RF-8, RF-28, RNF-10).
- **D-5** La contraseña no se guarda en el dispositivo. **Riesgo
  aceptado:** quien use mi celular desbloqueado, o un código malicioso
  mientras la app esté abierta, puede actuar con mi sesión, pero no leer
  la contraseña ni el token, salvo la contraseña, si la escribo o se
  rellena mientras ese código está activo. Quien además copie la cookie
  puede usar esa sesión hasta que venza o se cierre, pero no le sirve para
  adivinar la contraseña: va firmada con una clave aparte (RNF-5).
- **D-6** Recortes del QA de clarificación (2026-11-26): la web no
  muestra la diferencia del ajuste antes de confirmarlo (RF-16), no
  detecta correcciones sin cambios (RF-19), sugiere comercios solo de la
  lista de los más usados sin cambiar la API (RF-11), no edita el saldo
  inicial ni la fecha de inicio (RF-21), y «Más» no tiene «datos de la
  app» (RF-23).
- **D-7** Se acepta que fallos ajenos bloqueen inicios de sesión nuevos
  (RF-27), también a propósito: con el contador general bastan 30 fallos
  cada 15 minutos. No da acceso a mis datos ni cierra mis sesiones, y
  reiniciar el servicio en Render borra los contadores. La defensa principal
  es la contraseña: el núcleo exige al menos 16 caracteres y la guía de
  publicación explica las dos opciones de RF-27. Con una frase, el límite
  importa más que con una al azar.
- **D-8** Vercel reenvía `/api/` al núcleo, para que Safari acepte la
  cookie (RF-26).

## 10. Cambios en otros documentos y en el núcleo

Aprobados el 2026-11-26:

1. **Núcleo (API):** CORS que permite peticiones del navegador solo desde
   la URL de producción de la web y desde `localhost` (RF-26, D-8).
2. **Núcleo (API):** un endpoint nuevo con el orden de las categorías por
   uso (RF-28). Lleva sus pruebas, incluida la de aislamiento entre dos
   usuarios (RNF-10).
3. **Núcleo (API):** límite de intentos fallidos de contraseña por IP
   (tomada de `X-Forwarded-For` según RF-27), con respuesta `429` y
   mensaje en español, y su prueba (RF-27).
4. **Núcleo (configuración):** en producción, `APP_PASSWORD` exige al
   menos 16 caracteres (RF-27). Amplía 001/RNF-4 sin editar la spec 001.
5. **AGENTS.md, roadmap:** la 003 pasa a «Dashboard y reportes» (con
   recomendaciones basadas en reglas simples), la 008 incluye las
   recomendaciones con ML y se añade la 009 (metas de ahorro).
   **Aplicado.**
6. **AGENTS.md, convención «Dueño»:** la prueba de aislamiento aplica a
   cada funcionalidad del backend. **Aplicado.**
7. **Constitución, principio 6:** «cada spec del roadmap», sin rango de
   números. **Aplicado.**
8. **Constitución, principio 1:** en la web, máximo 3 toques además de
   escribir el monto; un toque que exija el sistema operativo para abrir
   el teclado no cuenta. **Aplicado.**

Aprobados el 2026-12-29 (sesión con cookie; reemplazan los puntos 1 y 3):

9. **Núcleo (acceso):** la contraseña abre una sesión de 30 días con
   cookie y ya no va en cada petición (RF-1, RF-2, D-5). Amplía
   001/RNF-4 sin editar la spec 001. Añade la tabla de sesiones y tres
   endpoints: iniciar sesión, cerrar esta sesión y cerrar todas.
10. **Núcleo (API):** sin CORS; se rechazan los cambios de orígenes no
    autorizados (RF-26, D-8). Reemplaza el punto 1.
11. **Núcleo (API):** el límite de intentos aplica solo al inicio de
    sesión (RF-27, D-7). Reemplaza el punto 3.
12. **AGENTS.md y plan 001:** el comentario de `session/` y dos notas que
    remiten a esta spec. **Aplicado.**
13. **Núcleo (herramientas):** dos comandos para copiar la base y probar
    la copia (RNF-12). No cambian la API ni el esquema de datos.

Aprobado el 2026-12-29 (V-5 no cumplió en producción):

14. **Núcleo (API):** el límite de intentos identifica la conexión con
    `CF-Connecting-IP` y ya no con `X-Forwarded-For` (RF-27, CL-46, CL-55).

Aprobado el 2026-12-29 (V-9 no se bloqueó a través de Vercel):

15. **Núcleo (API):** contador general de 30 fallos en 15 minutos entre todas
    las conexiones (RF-27, D-7, CL-56).
16. **Contraseña de producción:** al azar, o una frase de al menos 5 palabras
    sin relación (RF-27, D-7).

Aprobado el 2026-12-29 (riesgo R-16 del plan):

17. **Núcleo (configuración):** variable nueva `SESSION_SECRET` para firmar
    la cookie de sesión, obligatoria en producción (RNF-5, RF-2, CL-57).

Propuesto el 2027-01-01; se aprueba al fusionar su pull request (mejora M-2,
encontrada al usar la app):

18. **Web:** botón «,» en los campos de dinero (RF-5, CL-58). No cambia el
    núcleo ni el registro en 3 toques: usarlo es opcional.
