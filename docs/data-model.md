# Krunch · Modelo de datos (PostgreSQL 16)

DDL de referencia: `backend/database/schema.sql` · Semilla: `backend/database/seed.sql`.
Ambos se validaron contra un `postgres:16` efímero, junto con las reglas de abajo puestas a prueba.

## Convenciones

- Tablas y columnas en **español snake_case**, igual que el dominio y el frontend (`pedidos`, `numero_dia`, `tasa_bcv`). Las columnas técnicas de auth también van en español (`sesiones`, `refresh_token_hash` se queda así porque es un término técnico).
- PK `uuid default gen_random_uuid()` (nativo de PG 16). **Excepciones**: `permisos.clave` (clave natural estable que lee el Guard) y `configuracion.id boolean` (fila única).
- `timestamptz` en todo. El "día" de negocio se calcula con `configuracion.zona_horaria` (`America/Caracas`), nunca con la zona del servidor.
- Montos: USD `numeric(10,2)`, Bs `numeric(14,2)`, tasa `numeric(14,4)`. En TypeORM declara `numeric` con un transformer a `number` (o mejor a string/decimal.js); por defecto llega como string.
- Nada se borra en las tablas de negocio: usuarios, roles en uso, métodos y platos se **desactivan**. Las FK hacia el historial son `ON DELETE RESTRICT`.
- Las reglas que importan están en la base (CHECK, UNIQUE y triggers), no solo en la app: si la app se equivoca, la base devuelve error `23514` (check_violation) o `23505` (unique_violation). Tradúcelos a 409/422.

## Tablas

### Seguridad

| Tabla | Columnas clave | Notas |
|---|---|---|
| `permisos` | `clave` PK, `etiqueta`, `corto`, `orden` | Catálogo fijo con los 9 permisos de `perms.ts`. Un permiso nuevo llega **por migración**, que además se lo asigna a Admin. La UI solo los lee. |
| `roles` | `id`, `nombre` (único sin distinguir mayúsculas), `es_sistema` | Mesero/Caja/Admin vienen con `es_sistema = true`. Un trigger impide borrarlos. Un rol que algún usuario tiene asignado tampoco se puede borrar (la FK de `usuarios` es RESTRICT). |
| `rol_permisos` | PK `(rol_id, permiso_clave)` | El Admin tiene los 9 como filas explícitas. |
| `usuarios` | `id`, `username` UNIQUE, `nombre`, `password_hash`, `rol_id` NOT NULL, `activo` | `username` se guarda **en minúsculas** (CHECK `username = lower(username)`, regex `^[a-z0-9._-]{3,32}$`). La app hace `lower(trim())` antes de insertar y antes de buscar. CHECK `password_hash LIKE '$argon2id$%'`. |
| `sesiones` | `id`, `usuario_id`, `creado_el`, `ip inet`, `user_agent`, `refresh_token_hash`, `ultimo_uso_el`, `expira_el`, `revocada_el` | Un registro **por login**. |

**Un rol por usuario** (`usuarios.rol_id`), tal como se recomendaba: los presets ya son excluyentes, la UI se queda en un select y el Guard en una sola consulta. Si mañana alguien necesita "Caja + platos", se crea un rol nuevo para eso. Pasar a varios roles por usuario más adelante es una migración aditiva (tabla `usuario_roles` + backfill).

**Guard** (en cada request; la consulta va por PK y tarda microsegundos):
```sql
SELECT 1 FROM usuarios u
JOIN rol_permisos rp ON rp.rol_id = u.rol_id
WHERE u.id = $1 AND u.activo AND rp.permiso_clave = $2;
```
No metas los permisos en el JWT: así, desactivar a un usuario o cambiar su rol surte efecto en el siguiente request, sin esperar a que caduque el access token. Si algún día se mide que esta consulta pesa, se cachea en memoria por `rol_id` con un TTL corto.

**Regla de la app (no está en la base):** no se permite dejar el sistema sin ningún usuario activo con el permiso `usuarios`, ya sea quitándoselo al rol Admin, desactivando al último admin o cambiándole el rol. Sin esa regla, el sistema queda bloqueado.

### Sesiones y refresh token

- Formato del refresh token: `<sesion_id>.<secreto>`, donde el secreto son 32 bytes aleatorios en base64url. En la base solo se guarda `sha256(secreto)` en hex. No hace falta argon2 porque el secreto ya tiene alta entropía. La búsqueda es por PK, así que el hash no lleva índice.
- **Login:** `INSERT INTO sesiones (usuario_id, ip, user_agent, refresh_token_hash, expira_el) ...`
- **Refresh (rotación dentro de la misma fila):**
  ```sql
  UPDATE sesiones SET refresh_token_hash = $nuevo, ultimo_uso_el = now()
  WHERE id = $id AND refresh_token_hash = $viejo AND revocada_el IS NULL AND expira_el > now()
  RETURNING usuario_id;
  ```
  Si devuelve 0 filas y la sesión existe con otro hash, es **reuso** de un token viejo: hay que revocar la sesión (`SET revocada_el = now()`). Comprueba también `usuarios.activo`.
- **Logout:** `revocada_el = now()`. **Al desactivar un usuario:** `UPDATE sesiones SET revocada_el = now() WHERE usuario_id = $1 AND revocada_el IS NULL`.
- Como el refresh rota sobre la misma fila, **una fila = un login**, y eso es lo que se cuenta.

**Decisión: no hay tabla agregada `sesiones_diarias`.** Con unos 10 usuarios y pocos logins al día salen unas 3–5 mil filas al año. El índice `(usuario_id, creado_el DESC)` resuelve las dos lecturas con un range scan de pocas filas. Una tabla agregada añadiría una escritura extra en cada login y un segundo dato que puede desincronizarse, sin ganar nada a este volumen.

Última sesión de un usuario:
```sql
SELECT creado_el, ip, user_agent FROM sesiones
WHERE usuario_id = $1 ORDER BY creado_el DESC LIMIT 1;
```
Última sesión de todos (listado de usuarios), un Index Scan por usuario:
```sql
SELECT u.id, u.username, s.creado_el AS ultima_sesion
FROM usuarios u
LEFT JOIN LATERAL (
  SELECT creado_el FROM sesiones WHERE usuario_id = u.id ORDER BY creado_el DESC LIMIT 1
) s ON true;
```
Sesiones por día de un usuario, en hora local. El filtro va sobre `creado_el` sin envolverlo en funciones, para que use el índice:
```sql
SELECT (s.creado_el AT TIME ZONE c.zona_horaria)::date AS dia, count(*) AS sesiones
FROM sesiones s CROSS JOIN configuracion c
WHERE s.usuario_id = $1
  AND s.creado_el >= (($desde::date)::timestamp AT TIME ZONE c.zona_horaria)
  AND s.creado_el <  ((($hasta::date) + 1)::timestamp AT TIME ZONE c.zona_horaria)
GROUP BY 1 ORDER BY 1 DESC;
```
Si algún día el volumen justifica el agregado (miles de logins diarios o un dashboard global que se refresca constantemente), se añade sin tocar nada más. La actualización es atómica en la misma transacción que el INSERT de la sesión:
```sql
CREATE TABLE sesiones_diarias (usuario_id uuid REFERENCES usuarios(id) ON DELETE CASCADE,
  dia date, total int NOT NULL DEFAULT 0, PRIMARY KEY (usuario_id, dia));
INSERT INTO sesiones_diarias (usuario_id, dia, total)
VALUES ($1, (now() AT TIME ZONE 'America/Caracas')::date, 1)
ON CONFLICT (usuario_id, dia) DO UPDATE SET total = sesiones_diarias.total + 1;
```
El `ON CONFLICT ... DO UPDATE` bloquea la fila y suma sobre el valor vigente, así que dos logins simultáneos no pierden ningún conteo. Las filas de los días anteriores se cargan una vez con un `INSERT ... SELECT ... GROUP BY` desde `sesiones`.

### Catálogo

| Tabla | Notas |
|---|---|
| `categorias` | `nombre` único sin distinguir mayúsculas, `orden`. |
| `platos` | `categoria_id` RESTRICT, `precio_usd >= 0`, `disponible`, `en_tv`, `orden`, `stock_cantidad` (null = sin control de stock; entero ≥ 0 = control activo, 0 = agotado). Si un plato se creó por error se puede borrar: sus items vendidos quedan con `plato_id = NULL`, pero conservan la copia del nombre y del precio. |
| `stock_movimientos` | Historial de stock por plato: `delta` con signo, `saldo_resultante`, `motivo` (`venta`, `anulacion`, `edicion`, `inicial`, `ajuste` o el texto del ajuste manual), `pedido_id`/`usuario_id` (SET NULL) y `numero` identity para ordenar el historial. `plato_id` CASCADE: borrar el plato borra su historial. |
| `metodos_pago` | `clave` única, `moneda in ('usd','bs')`, `activo`, `orden`. Se configuran desde la UI y se desactivan, no se borran. |

### Tasa BCV

`tasa_historial (id, tasa, origen, cambiado_por_id, creado_el)` es **inmutable** (un trigger bloquea UPDATE y DELETE). **La tasa vigente es la fila más reciente**, y no hay copia en `configuracion`, así que no pueden contradecirse.
```sql
SELECT tasa FROM tasa_historial ORDER BY creado_el DESC LIMIT 1;   -- usa el índice (creado_el DESC)
```
"Tasa anterior → nueva" para la UI: `lag(tasa) OVER (ORDER BY creado_el)`. Cambiar la tasa es un solo INSERT. Si llega igual a la vigente, la app no inserta nada. `origen` dice de dónde vino cada fila: `semilla` (seed.sql), `manual` (`POST /tasa`, con `cambiado_por_id`) o `bcv` (sincronización automática, sin usuario). Un CHECK obliga a que `cambiado_por_id` exista **si y solo si** el origen es `manual` (migración `1765500000000-TasaOrigen`; antes, `cambiado_por_id NULL` era la semilla y así se rellenó).

**Sincronización con el BCV**: a las 00:00 y 12:00 de Caracas (UTC-4 fijo) y al arrancar si la vigente es anterior al último corte, la API lee `<div id="dolar"> <strong>` de bcv.org.ve (respaldo: `promedio` de ve.dolarapi.com), redondea a 4 decimales (`numeric(14,4)`) e inserta con `origen = 'bcv'` solo si cambió. Descarta valores ≤ 0, no numéricos o que se alejen más de ±50 % de la vigente. `POST /tasa/sincronizar` la fuerza. El timer vive en el proceso: con varias réplicas, pasar a un cron externo o a `pg_advisory_lock`.

### Jornadas y cierre del día

`jornadas` cubre a la vez la jornada operativa y su cierre (lo que antes eran `config.jornadaActual` y `cierres`):

- `numero` es único y el seed crea la 1. La **jornada actual** es la que tiene `cerrada_el IS NULL`, y un índice único parcial garantiza que haya **como máximo una**.
- `ultimo_numero` es el contador del correlativo diario.
- Columnas del cierre: `cerrada_el`, `cerrada_por_id`, `total_usd`, `num_pedidos` y `desglose_metodos jsonb`. Un CHECK obliga a que estén todas en null o todas llenas. `ticket_promedio` no se guarda: es `total_usd / nullif(num_pedidos, 0)`. La "fecha" del cierre es `(cerrada_el AT TIME ZONE zona_horaria)::date`.
- Una vez cerrada, un trigger impide modificar o borrar la jornada (§7.6). Otro trigger en `pedidos` y otro en `pagos` (este, en INSERT) rechazan cualquier cambio cuando la jornada del pedido está cerrada. Usan `FOR SHARE` sobre la jornada, y eso los serializa con el `FOR UPDATE` del cierre: no puede colarse ningún cobro a mitad del cierre.

`desglose_metodos` se guarda como **snapshot jsonb**: es un reporte congelado que nunca se consulta por dentro y que debe mostrar el nombre del método tal como era ese día. Su forma: `[{metodo, moneda, cantidad, monto_usd, monto_bs}]`.

**Correlativo atómico**, en la misma transacción que crea el pedido:
```sql
UPDATE jornadas SET ultimo_numero = ultimo_numero + 1
WHERE cerrada_el IS NULL
RETURNING id, ultimo_numero;      -- 0 filas => no hay jornada abierta (error 409)
```
El UPDATE bloquea la fila: dos meseros que envían a la vez reciben 7 y 8, nunca dos veces el 7. `UNIQUE (jornada_id, numero_dia)` sirve de red de seguridad. **No uses `count(*) + 1`** (es lo que hace hoy `actions.ts`), porque tiene condición de carrera.

**Cierre** (una transacción):
1. `SELECT id, numero FROM jornadas WHERE cerrada_el IS NULL FOR UPDATE;`
2. Si hay pedidos en `cocina` o `cobrar` en esa jornada, **rechazar** (ver la pregunta abierta 1).
3. Calcular sobre `pagos JOIN pedidos` (`pedidos.jornada_id = $j AND estado = 'pagado'`) el total, el número de pedidos y el desglose por método (`JOIN metodos_pago`, `GROUP BY nombre, moneda`). Hacer `UPDATE jornadas SET cerrada_el = now(), cerrada_por_id, total_usd, num_pedidos, desglose_metodos`.
4. `INSERT INTO jornadas (numero) VALUES (numero + 1);`

Los pedidos anulados no suman, aunque se hubieran cobrado, porque se filtra `estado = 'pagado'`. Esto replica lo que hace `cerrarDia` hoy.

### Pedidos, items y pagos

**`pedidos`**: `jornada_id`, `numero_dia`, `estado ('cocina','cobrar','pagado','anulado')`, `tipo`, `referencia`, `nota_general`, `tomado_por_id`, `total_usd`, `creado_el`, `listo_el`, `cobrado_el`, `anulado_el`, `anulado_por_id`, `motivo_anulacion`, `editado_el`, `editado_por_id`.
- CHECKs: si el estado es `cobrar`, `listo_el` no puede ser null; si es `pagado`, `cobrado_el` no puede ser null; y el estado es `anulado` **si y solo si** hay fecha, autor y motivo no vacío.
- Las transiciones se protegen en el WHERE para que dos clics no pisen el estado:
  - `UPDATE pedidos SET estado='cobrar', listo_el=now() WHERE id=$1 AND estado='cocina'`
  - cobro: `... WHERE id=$1 AND estado='cobrar'` (si se puede cobrar desde `cocina`, añadirlo al WHERE)
  - anulación: `... WHERE id=$1 AND estado <> 'anulado'`
  - edición (`PATCH /pedidos/:id`): `SELECT estado ... FOR UPDATE` y solo si está en `cocina` o `cobrar` (si no, 409)

  Si afecta 0 filas, la app responde 409.
- `total_usd` es el snapshot de `sum(precio_usd * cantidad)` de sus items. Lo calcula la app en la misma transacción.
- **Edición** (migración `1765400000000-PedidoEditado`): solo se guarda la **última** edición, `editado_el` + `editado_por_id` (CHECK: las dos o ninguna). La UI solo muestra «Editado HH:MM · quién», así que una tabla de auditoría sería peso muerto; si algún día hace falta el historial de cambios (qué línea cambió), se añade `pedido_ediciones` sin tocar esto. En una transacción: bloquea el pedido con `FOR UPDATE` (así un cobro o una anulación simultáneos esperan y ven el total nuevo, o la edición ve el estado nuevo y da 409), borra los items que ya no vienen, actualiza cantidad/nota de los que se conservan (su `nombre_plato` y `precio_usd` copiados no cambian, §9), inserta los nuevos con el nombre y precio actuales del plato, y recalcula `total_usd` y `tipo` igual que al crear. No toca `numero_dia`, `jornada_id`, `estado`, `creado_el` ni `tomado_por_id`. `pedido_items` no tiene triggers; el de `pedidos` (jornada abierta) aplica igual a la edición.
- Quién hizo qué se guarda como **FK a `usuarios`**, no como copia del nombre. Los usuarios no se borran, así que el historial siempre resuelve el nombre. Si se renombra a alguien, el historial muestra el nombre nuevo (se acepta ese trade-off).

**`pedido_items`**: copia de `nombre_plato` y `precio_usd` al vender (§9), `cantidad > 0`, `nota`. `pedido_id` es ON DELETE CASCADE; `plato_id` es ON DELETE SET NULL.

**`pagos`**: `pedido_id` **UNIQUE** (un solo método por pedido en v1, §15.3, y además frena el doble cobro por doble clic), `metodo_id`, `monto_usd`, `monto_bs` (solo cuando el método es en Bs), `tasa_bcv` (la de ESE cobro, §7.2), `cobrado_por_id`.
- Un trigger impide modificar o borrar un pago. Si un cobro estuvo mal, se anula el pedido.
- `monto_bs = round(monto_usd * tasa_bcv, 2)`. Se calcula una sola vez, al cobrar. Es dinero que ya entró, así que se congela junto con su tasa.
- Cobro, en una transacción: `UPDATE pedidos ... estado='pagado'` con el WHERE de guarda, luego leer la tasa vigente, luego `INSERT pagos`.
- Para cobros parciales o con varios métodos en v2: quitar el UNIQUE y validar `sum(monto_usd) = total_usd`.

### Configuración y cartelera TV

- `configuracion` es una **fila única** (`id boolean PK CHECK (id)`) con columnas tipadas: `nombre_negocio`, `datos_ticket`, `ticket_ancho_mm in (58,80)`, `zona_horaria`, `tv_activa` y `cartelera_*` (plantilla, título, mostrar precios, incluir pedidos listos, segundos por pantalla entre 3 y 120). Sustituye al clave/valor jsonb del borrador para que cada valor tenga su tipo y su CHECK. `jornada_actual`, `tasa_bcv` y `tv_destacado_plato_id` ya no están aquí: las dos primeras se derivan de otras tablas y la tercera es histórica (la reemplazó la cartelera).
- `cartelera_secciones (id, titulo, orden)` y `cartelera_seccion_platos (seccion_id, plato_id, orden)`, con PK compuesta y CASCADE en ambos lados. Son tablas en lugar de un arreglo jsonb de ids, para que borrar un plato no deje ids colgando en la TV.
- **Perfiles TV** (migración `1766300000000-PerfilesTvStock`): `configuracion.cartelera_perfiles` jsonb con dos perfiles (`tv1`/`tv2`: nombre, plantilla, título, mostrar precios, incluir pedidos listos, segundos por pantalla 3–120). Las columnas `cartelera_*` quedan como espejo de compatibilidad de `tv1` (la raíz manda al leer tv1); las secciones son compartidas por ambas pantallas. La migración rellena tv1 desde la raíz actual y tv2 nace `menu`.
- **Stock opcional** (misma migración): vender descuenta con `UPDATE platos SET stock_cantidad = stock_cantidad - $n WHERE id = $1 AND stock_cantidad >= $n` dentro de la transacción del pedido (0 filas con control activo = 409 y rollback completo); anular devuelve, editar mueve la diferencia neta por plato y cada movimiento deja su fila en `stock_movimientos`. El reintento idempotente devuelve el pedido previo sin descontar de nuevo.
- En TypeORM, `configuracion` se lee con `findOneByOrFail({ id: true })`.

## Índices

Cada índice está justificado por una consulta real. Los volúmenes son de un puesto de comida (cientos de pedidos al día), así que no hay índices "por si acaso". Los índices de las PK no se listan.

| Índice | Consulta que lo justifica |
|---|---|
| `usuarios (username)` UNIQUE | Login: `WHERE username = lower($1)` |
| `roles (lower(nombre))` UNIQUE | Evita duplicados tipo "caja" / "Caja" |
| `rol_permisos` PK `(rol_id, permiso_clave)` | Guard (consulta de arriba) y permisos de un rol para la UI |
| `sesiones (usuario_id, creado_el DESC)` | Última sesión, sesiones por día, revocar todas las sesiones de un usuario |
| `jornadas (numero)` UNIQUE | Historial de cierres: `WHERE cerrada_el IS NOT NULL ORDER BY numero DESC LIMIT n` (scan hacia atrás) |
| `jornadas ((true)) WHERE cerrada_el IS NULL` UNIQUE | Como máximo una jornada abierta; también resuelve "jornada actual" |
| `pedidos (jornada_id, numero_dia)` UNIQUE | Correlativo. El mismo índice, por su prefijo `jornada_id`, sirve el **resumen del día**, los **cobros por jornada** y el cálculo del cierre: `WHERE jornada_id = $j [AND estado = ...]` |
| `pedidos (creado_el) WHERE estado IN ('cocina','cobrar')` | **Tablero de cocina y por cobrar**: `WHERE estado IN ('cocina','cobrar') ORDER BY creado_el`. Indexa solo los pedidos vivos, que siempre son pocos aunque el historial crezca |
| `pedido_items (pedido_id)` | Items de un pedido (tablero, ticket) |
| `pagos (pedido_id)` UNIQUE | Join `pedidos → pagos` en el resumen y el cierre, además de impedir el doble cobro |
| `platos (categoria_id, orden)` | Menú por categoría en orden. El filtro `disponible` se aplica en memoria: con menos de 100 platos, un índice parcial no aportaría nada |
| `tasa_historial (creado_el DESC)` | Tasa vigente (en cada cobro) e histórico paginado |

Índices descartados a propósito: `usuarios.rol_id`, `pedidos.tomado_por_id`, `pagos.metodo_id` y `cartelera_seccion_platos.plato_id`. Son FK hacia tablas que casi nunca se borran, o tablas diminutas. Se añaden si aparece un reporte del tipo "ventas por mesero" o "ventas por método" en rangos largos. Un índice sobre `sesiones (creado_el)` solo haría falta para un reporte global de sesiones de todos los usuarios.

**Resumen del día** (consulta de referencia):
```sql
SELECT pe.estado, count(*), sum(pe.total_usd)
FROM pedidos pe JOIN jornadas j ON j.id = pe.jornada_id
WHERE j.cerrada_el IS NULL
GROUP BY pe.estado;
```
**Cobros por jornada:**
```sql
SELECT pg.*, m.nombre, m.moneda FROM pagos pg
JOIN pedidos pe ON pe.id = pg.pedido_id
JOIN metodos_pago m ON m.id = pg.metodo_id
WHERE pe.jornada_id = $1 AND pe.estado = 'pagado'
ORDER BY pg.creado_el;
```

## Semilla

`seed.sql` carga los 9 permisos, los 3 roles de sistema con sus permisos (Mesero: pedidos · Caja: cocina, cobrar, cierre · Admin: todos), las categorías, los 9 platos, los 3 métodos de pago, la configuración, una sección de cartelera con los platos marcados `en_tv`, la tasa inicial de 124.50 y la jornada 1 abierta. Está pensada para ejecutarse **una sola vez** sobre una base vacía. **No crea usuarios.** El bootstrap de NestJS crea el admin inicial si `usuarios` está vacía, con `ADMIN_USERNAME` y `ADMIN_PASSWORD`, argon2id y el rol `Admin`.

## Notas para D.A.N.I (TypeORM)

- Usa migraciones escritas a mano con el SQL de `schema.sql` (`synchronize: false`). TypeORM no sabe generar los triggers, el índice parcial ni el índice único sobre `(true)`, y si se ejecuta `synchronize` los borraría.
- `inet` se mapea a `string`; `jsonb` se tipa con una interfaz `DesgloseMetodo[]`.
- Las operaciones de varios pasos (crear pedido, cobrar, cerrar el día, refresh) van dentro de `dataSource.transaction(...)` y siguen exactamente el orden descrito arriba.
