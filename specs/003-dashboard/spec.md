# Spec 003 — Dashboard y reportes

- **Estado:** Aprobada (2027-01-01)
- **Fecha:** 2027-01-01
- **Roadmap:** tercera versión funcional (003 de 009)
- **Depende de:** specs 001 (núcleo) y 002 (web), implementadas

## 1. Contexto y objetivo

### Contexto
Con la 002 ya registro mis movimientos desde el celular y veo cuánto
tengo. Pero la app todavía no me dice **en qué se va mi dinero, si voy
mejor o peor que antes ni si me estoy pasando**. Para eso tendría que
filtrar y comparar a mano, que es lo que hacía en el Excel.

Los datos reales empiezan el 1 de enero de 2027. El Excel se dejó de
actualizar en octubre de 2026 y llegará, si acaso, con la spec 006. Por
eso esta versión debe **servir desde el primer mes** y decir con claridad
cuándo todavía no hay historia suficiente para comparar.

### Objetivo
Construir una pestaña **Reportes** que, para cualquier mes, me permita:

1. Ver cuánto entró, cuánto gasté y cuánto ahorré.
2. Saber en qué categorías se fue el dinero y llegar a los movimientos.
3. Compararme con el mes anterior y con mi promedio.
4. Poner topes de gasto por categoría y ver cómo voy.
5. Recibir pocos consejos, claros y basados en reglas que puedo entender.

Además, podré consultar mis saldos en una fecha pasada.

### Qué no es esta versión
No predice ni aprende de mis datos: las recomendaciones con ML son de la
spec 008, y las metas de ahorro, de la 009.

## 2. Usuarios

| Usuario | Descripción |
|---------|-------------|
| **Yo (propietario)** | Único usuario. Miro el reporte en el celular, unos segundos entre semana y con más calma al cerrar el mes. |
| **Conocidos (futuros)** | Llegan con la spec 004. Cada uno tendrá sus propios topes y reportes. |

## 3. Historias de usuario

- **HU-1:** Como propietario, quiero ver lo que entró, lo que gasté y lo
  que ahorré en un mes para saber cómo me fue.
- **HU-2:** Como propietario, quiero ver mis gastos por categoría, de
  mayor a menor, para saber en qué se va mi dinero.
- **HU-3:** Como propietario, quiero tocar una categoría y ver sus
  movimientos para entender de dónde sale el número.
- **HU-4:** Como propietario, quiero comparar un mes con el anterior y con
  mi promedio para saber si voy mejor o peor.
- **HU-5:** Como propietario, quiero poner un tope mensual a las
  categorías que elija, que se repita solo, para no volver a escribirlo.
- **HU-6:** Como propietario, quiero ver cuánto me queda de cada tope
  para decidir antes de gastar.
- **HU-7:** Como propietario, quiero consejos cortos cuando algo se salga
  de lo normal, para no tener que buscarlo yo.
- **HU-8:** Como propietario, quiero saber cuánto tenía en una fecha
  pasada para compararlo con un extracto o recordar cómo estaba.

## 4. Requisitos funcionales

Los criterios siguen la notación EARS. Las referencias a otras specs se
escriben «001/RF-12» o «002/RF-13».

**Verificación.** Todo RF se verifica con pruebas automatizadas, salvo
las viñetas marcadas **[revisión]**.

**Quién calcula.** Toda cifra de esta spec (totales, porcentajes,
promedios, variaciones, topes y consejos) la calcula el **núcleo**. La web
solo la muestra (002, sección 4).

### 4.1 Definiciones

**RF-1. Qué cuenta en un mes**
- Un **mes** es un mes calendario, del día 1 al último, según la fecha de
  cada movimiento. «Hoy» y el **mes en curso** se calculan en
  `America/Bogota` (001/RF-2).
- El sistema deberá calcular, para cada mes:
  - **ingresos:** ingresos más rendimientos;
  - **gastos;**
  - **ahorro:** ingresos − gastos. Puede ser negativo.
- Transferencias, ajustes, saldos iniciales y movimientos anulados no
  suman en ninguna de estas cifras (001/RF-17).
- El sistema deberá usar el estado actual de los movimientos: corregir o
  anular uno cambia el reporte de su mes, aunque ya haya terminado.

**RF-2. Meses que sirven para comparar**
- Un mes es **comparable** si cumple las tres condiciones:
  - ya terminó;
  - está completo: su día 1 no es anterior a la fecha de inicio más
    antigua de mis cuentas;
  - tiene al menos un gasto, ingreso o rendimiento vigente.
- El sistema no deberá usar meses no comparables en promedios ni
  comparaciones, para que un mes a medias o sin registrar no haga parecer
  que gasté menos.

**RF-3. Redondeo**
- El sistema deberá calcular los porcentajes a partir de centavos enteros
  y redondearlos al entero más cercano; la mitad exacta se aleja de cero
  (12,5 % → 13 %; −12,5 % → −13 %).
- El sistema deberá redondear los promedios al peso más cercano con la
  misma regla, porque son una referencia y no un saldo.
- Los porcentajes de una lista pueden no sumar exactamente 100.
- Las decisiones (p. ej., si se superó un tope) deberán tomarse con los
  centavos exactos, nunca con el porcentaje redondeado.

### 4.2 Reporte del mes

**RF-4. Pestaña Reportes y selector de mes**
- El sistema deberá añadir «Reportes» como quinta pestaña, entre Cuentas
  y Más, sin cambiar las otras cuatro (002/RF-23).
- Cuando abra la pestaña, el sistema deberá mostrar el mes en curso.
- El sistema deberá permitir pasar al mes anterior y al siguiente, desde
  el mes de la fecha de inicio más antigua de mis cuentas hasta el mes en
  curso. No deberá ofrecer meses futuros.
- Mientras la app siga abierta, el sistema deberá conservar el mes
  elegido aunque cambie de pestaña.
- Donde el mes sea el mes en curso, el sistema deberá indicar que aún no
  termina («1 al 10 de marzo»).

**RF-5. Resumen del mes**
- El sistema deberá mostrar los ingresos (con los rendimientos también
  aparte), los gastos y el ahorro del mes.
- Donde los ingresos sean mayores que cero, el sistema deberá mostrar qué
  porcentaje de ellos ahorré. Si no, deberá omitirlo.
- Si el ahorro es negativo, entonces el sistema deberá decirlo con
  palabras («gastaste más de lo que entró»), no solo con color.
- Donde el mes tenga ajustes vigentes, el sistema deberá mostrar cuánto
  sumaron los de entrada y los de salida, y aclarar que no cuentan como
  ingreso ni como gasto.

**RF-6. Gastos e ingresos por categoría**
- El sistema deberá mostrar cada categoría con gasto en el mes, de mayor
  a menor, con su monto y su porcentaje del gasto total. Los empates van
  en orden alfabético, sin distinguir tildes ni mayúsculas.
- El sistema deberá incluir las categorías archivadas que tengan gasto en
  ese mes, marcadas como archivadas.
- El sistema deberá mostrar del mismo modo los ingresos por categoría, con
  los rendimientos como un renglón propio.
- El sistema deberá representar los gastos por categoría también con un
  gráfico.

**RF-7. Detalle de una categoría**
- Cuando toque una categoría de gasto o de ingreso, el sistema deberá
  mostrar, para el mes elegido:
  - su total, su comparación (RF-8) y su promedio (RF-9);
  - su tope y su avance, si es de gasto y tiene uno (RF-12);
  - su total en cada mes de la evolución (RF-10);
  - sus movimientos vigentes de ese mes, en el orden de 001/RF-17.
- Cuando toque un movimiento, el sistema deberá abrir su ficha
  (002/RF-18), y «atrás» deberá volver a este detalle.
- El sistema no deberá cambiar los filtros de la pestaña Movimientos.

### 4.3 Comparaciones

**RF-8. Variación frente al mes anterior**
- El sistema deberá mostrar cuánto cambiaron los ingresos, los gastos, el
  ahorro y cada categoría frente al mes anterior, en pesos y, donde
  aplique, en porcentaje.
- Donde el mes elegido haya terminado, el sistema deberá comparar los dos
  meses completos.
- Donde sea el mes en curso, el sistema deberá comparar **los mismos
  días**: del 1 a hoy, contra el 1 al mismo día del mes anterior (o su
  último día, si es más corto), e indicarlo en pantalla.
- El sistema deberá mostrar el porcentaje solo si el valor anterior es
  mayor que cero. El ahorro se compara solo en pesos.
- El sistema deberá incluir las categorías con gasto en cualquiera de los
  dos periodos: una que bajó a cero también es un cambio.
- Si el mes anterior no es comparable (RF-2), entonces el sistema no
  deberá mostrar variaciones y deberá explicar por qué («Aún no hay un
  mes anterior completo para comparar»).

**RF-9. Promedio mensual**
- El sistema deberá calcular el promedio de ingresos, gastos, ahorro y de
  cada categoría con los **últimos 6 meses comparables anteriores** al mes
  elegido, o los que haya, con un mínimo de 2.
- Donde una categoría no tenga movimientos en uno de esos meses, el
  sistema deberá contar ese mes como cero.
- El sistema deberá decir con cuántos meses hizo el promedio.
- Si hay menos de 2 meses comparables, entonces el sistema no deberá
  mostrar promedios y deberá decir cuántos meses faltan.

**RF-10. Evolución**
- El sistema deberá mostrar en un gráfico los ingresos, los gastos y el
  ahorro del mes elegido y los 5 anteriores, sin ir más atrás del primer
  mes de RF-4.
- El sistema deberá distinguir los meses no comparables: el mes en curso,
  los incompletos y los que no tienen registros.
- Cuando toque un mes del gráfico, el sistema deberá mostrar sus cifras y
  permitir abrir ese mes.

### 4.4 Presupuesto

**RF-11. Poner, cambiar y quitar un tope**
- El sistema deberá permitir poner un **tope mensual** a cualquier
  categoría activa de gasto. Poner topes es opcional.
- El sistema deberá exigir un monto entero en centavos mayor que cero
  (001/RF-1), escrito con las reglas de 002/RF-5.
- Cuando ponga o cambie un tope, el sistema deberá aplicarlo al mes en
  curso completo y a los siguientes, hasta que lo cambie o lo quite.
- Cuando quite un tope, el sistema deberá dejar de aplicarlo desde el mes
  en curso.
- El sistema deberá conservar en los meses terminados el tope que tenían,
  y no deberá permitir cambiarlo.
- Si la categoría es de ingreso o está archivada, entonces el sistema
  deberá rechazar el tope.
- Cuando archive una categoría con tope, el sistema deberá mantenerlo en
  el mes en curso y quitarlo desde el siguiente. Desarchivarla no lo
  recupera.
- Un tope no cuenta como «uso» de la categoría: si nunca tuvo
  movimientos, se puede borrar (001/RF-6) y sus topes se borran con ella.

**RF-12. Presupuesto frente a lo gastado**
- El sistema deberá mostrar, por cada categoría con tope en el mes: lo
  gastado, el tope, el porcentaje usado y cuánto queda o por cuánto me
  pasé.
- El sistema deberá indicar con texto, no solo con color, uno de estos
  estados:
  - **vas bien:** menos del 80 % del tope;
  - **cerca del tope:** desde el 80 % hasta el 100 %, inclusive;
  - **te pasaste:** más del 100 %.
- El sistema deberá ordenar las categorías por porcentaje usado, de mayor
  a menor.
- El sistema deberá mostrar la suma de los topes, lo gastado en esas
  categorías y, aparte, lo gastado en categorías sin tope.
- Si el mes no tiene topes, entonces el sistema deberá explicar para qué
  sirven. Donde sea el mes en curso, deberá ofrecer poner el primero.
- El sistema nunca deberá impedir registrar un gasto por superar un tope.

### 4.5 Consejos

**RF-13. Consejos con reglas simples**
- El sistema deberá generar los consejos del mes elegido con estas
  reglas, en este orden de importancia:

| # | Cuándo aparece | Ejemplo |
|---|----------------|---------|
| 1 | Una categoría superó su tope | «Te pasaste del tope de Domicilios por $ 30.000.» |
| 2 | Mes en curso: una categoría con al menos 2 gastos vigentes en el mes está cerca del tope | «Llevas el 85 % del tope de Transporte y faltan 12 días.» |
| 3 | Mes terminado: los gastos superan a los ingresos | «Gastaste $ 120.000 más de lo que entró.» |
| 4 | Una categoría supera su promedio (RF-9) en al menos 30 % **y** $ 20.000 | «En Ropa gastaste $ 90.000 más que tu promedio.» |
| 5 | Los ajustes de salida del mes suman $ 20.000 o más | «Ajustaste $ 45.000 de salida. Puede haber gastos sin registrar.» |
| 6 | Mes terminado: ahorré algo | «Ahorraste el 18 % de lo que entró.» |

- La regla 2 exige 2 gastos para que un pago fijo, como el arriendo, no
  ocupe todo el mes el único consejo de Inicio (RF-14). El estado «cerca
  del tope» de RF-12 no depende del número de gastos.
- Cuando sea el último día del mes, el consejo de la regla 2 deberá decir
  «es el último día» en lugar de cuántos días faltan. Si falta uno, «falta
  1 día».
- El sistema deberá mostrar como máximo **3** consejos. Dentro de una
  misma regla van primero los de mayor diferencia en pesos; en la regla 2,
  los de mayor porcentaje usado.
- El sistema deberá mostrar como máximo un consejo por categoría: el de
  la regla más importante.
- Cuando toque un consejo sobre una categoría, el sistema deberá abrir su
  detalle (RF-7).
- Si ninguna regla se cumple, entonces el sistema no deberá mostrar la
  sección.
- El sistema deberá describir hechos y montos, sin juzgar ni inventar
  causas. **[revisión]**

### 4.6 Inicio y saldos pasados

**RF-14. Inicio**
- El sistema deberá llamar «Ahorro» al neto del mes en la pantalla de
  inicio, para usar la misma palabra que en Reportes.
- Donde el mes en curso tenga consejos, el sistema deberá mostrar solo el
  primero, con acceso al reporte.
- El sistema deberá conservar el resto de la pantalla (002/RF-13) y el
  registro en 3 toques (002/RF-8).
- Si el reporte no carga, entonces el sistema deberá mostrar igual los
  saldos y los movimientos.

**RF-15. Saldos en una fecha pasada**
- El sistema deberá permitir, desde la pestaña Cuentas, elegir una fecha
  y ver el saldo de cada cuenta, los subtotales por banco y el total **al
  terminar ese día**.
- El sistema deberá calcularlos igual que los actuales (001/RF-15 y
  001/RF-16), contando solo los movimientos vigentes hasta esa fecha,
  inclusive.
- El sistema no deberá incluir las cuentas cuya fecha de inicio es
  posterior a esa fecha, y deberá decir cuántas dejó por fuera.
- Si la fecha es futura, entonces el sistema deberá rechazar la consulta.
- Mientras muestre una fecha pasada, el sistema deberá indicarlo de forma
  visible y ofrecer volver a hoy, para no confundirla con mi saldo actual.

### 4.7 Estados

**RF-16. Sin datos y errores**
- Donde el mes no tenga movimientos que sumen, el sistema deberá decirlo
  y no mostrar gráficos vacíos.
- Aplican 002/RF-3, 002/RF-4 y 002/RF-24: conexión, recarga al abrir una
  pantalla, carga y mensajes en español.

## 5. Requisitos no funcionales

- **RNF-1. Exactitud (test):** un escenario sintético fijo de varios meses
  produce exactamente los totales, promedios, variaciones, topes y
  consejos escritos de antemano en la prueba. Ningún cálculo de dinero usa
  números decimales con pérdida de precisión.
- **RNF-2. Coherencia (test):** para un mismo mes, los totales del reporte
  coinciden con los del listado de movimientos (001/RF-17), la suma de las
  categorías coincide con el total, y los saldos con fecha de hoy, con los
  saldos actuales.
- **RNF-3. Rendimiento (test):** consultar el reporte de un mes y los
  saldos a una fecha tiene un p95 menor a 300 ms con 10.000 movimientos,
  en el entorno local.
- **RNF-4. Aislamiento (test):** cada consulta y escritura nueva incluye
  su prueba con dos usuarios sintéticos (001/RNF-5). Nadie ve ni cambia
  los topes o reportes de otro.
- **RNF-5. Accesibilidad (test):** se cumple 002/RNF-9. Además, toda cifra
  de un gráfico está también como texto, y ningún gráfico depende solo del
  color.
- **RNF-6. Mobile-first (test y revisión):** todo se usa desde 360 px de
  ancho, sin desplazamiento horizontal y con las cinco pestañas de al
  menos 44 × 44 px. **[revisión]** Los gráficos se entienden de un vistazo
  en mi iPhone 16, en tema claro y oscuro.
- **RNF-7. Datos reales protegidos (test y revisión):** la base publicada
  ya tiene datos reales.
  - Las migraciones de esta spec solo **agregan**: no cambian ni borran
    datos existentes.
  - Antes de publicar una migración se hace una copia de seguridad y se
    comprueba que se puede restaurar (002/RNF-12).
  - Los topes entran en las copias de seguridad.
  - Las pruebas usan solo datos sintéticos y nunca la base publicada.
- **RNF-8. Verificabilidad (test):** cada RF y cada caso límite tiene al
  menos una prueba, salvo lo marcado **[revisión]**, y la cobertura del
  backend sigue ≥ 90 %.

## 6. Casos límite

Montos en centavos: `2500000` = $ 25.000.

| # | Caso | Comportamiento esperado |
|---|------|------------------------|
| CL-1 | Mes con ingreso `10000`, rendimiento `1000`, gasto `3000`, transferencia `5000` y ajuste de salida `500` | Ingresos `11000` (rendimientos `1000`), gastos `3000`, ahorro `8000` (73 %). El ajuste se muestra aparte. |
| CL-2 | Mes con gastos y sin ingresos | Ahorro negativo, dicho con palabras; sin porcentaje. |
| CL-3 | Abro Reportes el primer mes de uso | Resumen y categorías normales; explica que aún no hay con qué comparar ni promediar. |
| CL-4 | Mes sin movimientos, o solo con transferencias y ajustes | Lo dice; no dibuja gráficos vacíos. |
| CL-5 | Hoy es 10 de marzo | Compara del 1 al 10 de marzo con el 1 al 10 de febrero, y lo indica. |
| CL-6 | Hoy es 31 de marzo de 2027 | Compara con el 1 al 28 de febrero. |
| CL-7 | En el reporte de marzo, ya terminado | Compara marzo completo con febrero completo. |
| CL-8 | Mi primera cuenta empieza el 10 de enero y veo febrero | Enero no es comparable: no hay variación. |
| CL-9 | Mi primera cuenta empieza el 1 de enero y veo febrero | Enero sí es comparable. |
| CL-10 | Un mes terminado no tiene ningún gasto, ingreso ni rendimiento | No entra en promedios ni comparaciones, y la evolución lo marca «sin registros». |
| CL-11 | Solo hay 1 mes comparable | Sin promedio; dice que falta 1 mes. |
| CL-12 | Hay 8 meses comparables antes del elegido | El promedio usa los 6 más recientes. |
| CL-13 | Gasté en Ropa $ 90.000 en uno de 3 meses comparables | Promedio de Ropa: $ 30.000. |
| CL-14 | Gastos de $ 10.000, $ 10.000 y $ 10.001 en 3 meses | Promedio: $ 10.000. |
| CL-15 | Una categoría pasó de $ 0 a $ 50.000 | Muestra + $ 50.000, sin porcentaje. |
| CL-16 | Una categoría pasó de $ 50.000 a $ 0 | Aparece con − $ 50.000 (−100 %). |
| CL-17 | Dos categorías con el mismo gasto | Orden alfabético. |
| CL-18 | Tres categorías con el mismo gasto | 33 % cada una; se acepta que sumen 99. |
| CL-19 | Gasto en una categoría que luego archivé | Sigue en el reporte de ese mes, marcada como archivada. |
| CL-20 | Renombro una categoría | Todos los meses muestran el nombre nuevo (001/RF-6). |
| CL-21 | Corrijo un gasto de enero y le pongo fecha de febrero | Cambian los reportes de los dos meses. |
| CL-22 | Anulo un gasto de un mes terminado | Deja de sumar en ese mes y en los promedios. |
| CL-23 | Tope de `10000000` y gasto de `8000000` | 80 %: cerca del tope. Con `7999999`, vas bien, aunque el porcentaje redondeado diga 80 %. |
| CL-24 | Gasto exactamente igual al tope | 100 %: cerca del tope, queda $ 0. No dice que me pasé. |
| CL-25 | Gasto un centavo por encima del tope | Te pasaste, aunque el porcentaje redondeado diga 100 %. |
| CL-26 | Tope de $ 0, negativo o de ingreso | Rechazado. |
| CL-27 | En marzo cambio un tope que venía de enero | Marzo usa el nuevo; enero y febrero conservan el anterior. |
| CL-28 | Cambio el mismo tope dos veces en un mes | Vale el último. |
| CL-29 | Quito un tope en marzo | Marzo ya no lo tiene; enero y febrero sí. |
| CL-30 | Archivo en marzo una categoría con tope | Marzo lo conserva; abril no lo tiene. |
| CL-31 | La archivo y la desarchivo en marzo, y pongo un tope nuevo | El nuevo vale desde marzo, también en abril. |
| CL-32 | Borro una categoría con tope y sin movimientos | Permitido; su tope desaparece. |
| CL-33 | Registro un gasto que supera el tope | Se guarda en 3 toques, sin bloqueos. |
| CL-34 | Una categoría superó su tope y también su promedio | Un solo consejo: el del tope. |
| CL-35 | Se cumplen cinco consejos | Muestra los 3 más importantes. |
| CL-36 | Una categoría supera su promedio en 50 %, pero solo en $ 5.000 | Sin consejo. |
| CL-37 | Mes en curso con gastos mayores que los ingresos | Sin el consejo 3: puede que aún no me hayan pagado. |
| CL-38 | En Bogotá aún es 31 de enero y en otra zona ya es 1 de febrero | El mes en curso es enero. |
| CL-39 | Saldos al 15 de enero, con un movimiento el 15 y otro el 16 | Incluye el del 15 y no el del 16. |
| CL-40 | Saldos a una fecha anterior al inicio de una cuenta | No la incluye y dice que dejó 1 por fuera. |
| CL-41 | Saldos a una fecha anterior a todas mis cuentas | Explica que aún no había cuentas; no muestra un total de $ 0. |
| CL-42 | Saldos con fecha de mañana | Rechazado. |
| CL-43 | Cuenta archivada hoy que tenía saldo en esa fecha | Aparece con su saldo de entonces, marcada como archivada. |
| CL-44 | Pido un reporte o un tope de una categoría de otro usuario | «Recurso inexistente», igual que si no existiera. |
| CL-45 | Pido el reporte de un mes futuro o mal escrito | Rechazado con mensaje en español. |
| CL-46 | Abro una categoría en Reportes y vuelvo a Movimientos | Los filtros de Movimientos no cambiaron. |
| CL-47 | Montos cercanos al límite técnico a 360 px | Se ven completos, sin romper el diseño. |
| CL-48 | Mes en curso: una categoría llega al 100 % de su tope con un solo gasto | Estado «cerca del tope» en la lista, pero sin consejo. Con un segundo gasto que la deje en el 80 % o más sin pasarse, el consejo aparece. |
| CL-49 | Una categoría con 2 gastos está cerca del tope el último día del mes | El consejo dice «es el último día»; el día anterior, «falta 1 día». |

## 7. Fuera de alcance

- **ML y predicciones (008):** proyectar cuánto gastaré, detectar gastos
  raros o aprender de mis hábitos.
- **Metas de ahorro (009)** y contar como ahorro lo que paso a un
  bolsillo (D-3).
- **Historial anterior a 2027 (006):** importar el Excel.
- **Presupuesto:** un tope total, topes semanales, pasar lo que sobró al
  mes siguiente, topes para un solo mes, y cambiar los de meses pasados.
- **Reportes:** meses que empiezan el día de pago, comparar dos meses
  cualesquiera, reportes por cuenta o comercio, vista anual y exportar a
  PDF o Excel.
- **Consejos:** configurarlos, descartarlos, guardar su historial y
  enviar notificaciones.

## 8. Criterios de finalización

La spec 003 está terminada cuando:

1. Cada RF (RF-1 a RF-16) y cada caso límite (CL-1 a CL-49) tiene al menos
   una prueba que pasa, salvo lo marcado **[revisión]**, que está
   revisado.
2. El escenario de varios meses da los valores exactos de RNF-1, y las
   comprobaciones de RNF-2 y RNF-3 pasan.
3. La prueba E2E del registro en 3 toques sigue pasando (002/RNF-1), y una
   prueba E2E nueva pone un tope, registra un gasto que lo supera y ve el
   consejo.
4. La CI está en verde, con cobertura del backend ≥ 90 %.
5. La versión está publicada, mis datos anteriores siguen iguales después
   de la migración y reviso Reportes en mi iPhone.
6. No hay datos reales en el repositorio.

## 9. Decisiones

Tomadas por el propietario el 2027-01-01:

- **D-1** La 003 va antes que la 006, aunque al principio haya pocos meses
  para comparar.
- **D-2** El mes es el mes calendario.
- **D-3** Ahorro es lo que entró menos lo que gasté.
- **D-4** Hay un tope por categoría que se repite cada mes, y los meses
  terminados conservan el suyo.

Propuestas en el borrador y confirmadas al aprobar la spec:

- **D-5** El mes en curso se compara con los mismos días del mes anterior
  (RF-8).
- **D-6** El promedio usa hasta 6 meses, con un mínimo de 2 (RF-9).
- **D-7** «Cerca del tope» empieza en el 80 % (RF-12).
- **D-8** El consejo por superar el promedio exige 30 % y $ 20.000; el de
  ajustes, $ 20.000 (RF-13).
- **D-9** Los saldos pasados van en Cuentas, y en Inicio solo entra un
  consejo (RF-14, RF-15).
- **D-10** El consejo de «cerca del tope» exige al menos 2 gastos en el
  mes (RF-13).

## 10. Cambios en otros documentos y en el núcleo

Aprobados el 2027-01-01:

1. **Núcleo (API):** consultar el reporte de un mes y el detalle de una
   categoría; poner y quitar topes; y consultar saldos a una fecha.
2. **Núcleo (BD):** una tabla nueva para los topes, con dueño. Los
   reportes no se guardan: se calculan a partir de los movimientos
   (constitución, principio 3).
3. **Núcleo (categorías):** archivar quita el tope desde el mes siguiente,
   y borrar borra sus topes (RF-11). Amplía 001/RF-6 sin editar la spec
   001.
4. **Web:** quinta pestaña, y «Ahorro» en lugar de «Neto» en Inicio.
   Amplía 002/RF-13 y 002/RF-23 sin editar la spec 002.

## 11. Mejoras anotadas

Encontradas al usar la app publicada (2027-01-01). **No forman parte de
esta spec.**

- **M-1. Borrar una cuenta junto con sus movimientos**, con una
  confirmación clara. **Se decide después de la 003.** Hoy solo se borra
  una cuenta nunca usada (001/RF-5) y ningún movimiento se borra
  (001/RF-21; constitución, principio 3). Hacerla exige cambiar antes
  esas reglas y decidir:
  - qué pasa con las transferencias hacia otras cuentas, porque borrarlas
    cambia también el saldo de la otra cuenta;
  - qué pasa con los bolsillos, si la cuenta es un banco;
  - qué pasa con los reportes de meses terminados, que cambiarían.
- **M-2. Botón «,» en los campos de dinero.** **Se hace antes de la 003**,
  como cambio de la spec 002 (versión 0.2.2). Según la región del
  celular, el teclado numérico solo muestra el punto, y entonces no se
  pueden escribir centavos (002/RF-5).
