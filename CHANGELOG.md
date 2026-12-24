# Changelog

Formato: [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) · Versionado: [SemVer](https://semver.org/lang/es/).
Para publicar una versión: `npm version patch|minor|major --no-git-tag-version` y añade su entrada aquí.

## [1.16.0] - 2026-12-24
### Corregido
- **Auditoría 2026-12-24 (backend)**: (1) Secciones TV: `seccionIds` distingue `null` = todas, `[]` = ninguna explícita (desmarcar la última ya no invierte a todas) y `[ids]` = solo esas, sin fallback a todas si la selección quedó huérfana; guardar sin ids de sección hereda los actuales por título/posición y la poda deja `[]`, no «todas». El `[]` legado guardado se lee como `null`. (2) Guarda dura de reinicio/limpieza: `ALLOW_DATA_RESET` deshabilitado por defecto, solo `true` exacto lo habilita. (3) Totales Bs/$ coherentes por cantidad: la moneda ancla manda exacta y la otra convierte el total de la línea (3 × Bs 1.000 a tasa 939 = Bs 3.000 / $3.19, sin vuelto fantasma). (4) Permisos: `cifras` ya no anula (ni pagado ni sin pagar); métodos de pago solo con `usuarios` y renombrar con cobros históricos responde 409; editar/anular exige autor con `pedidos` o caja. (5) Plato borrado o desactivado: no se puede subir su cantidad editando un pedido vivo (mantener/bajar sí). (6) Idempotencia con huella del payload: misma clave con otro pedido responde 409. (7) Histórico de ventas en hora del negocio (America/Caracas): fecha sola = día completo, hasta incluido. (8) `PATCH /platos/:id` no sobrescribe el stock salvo `actualizarStock: true` explícito (con movimiento «ajuste»). (9) Workflow CI (lint, tests y build en PR y push a main) listo en `docs/ci-workflow.yml`: la app de GitHub no tiene permiso `workflows` (403 al crear `.github/workflows/ci.yml`), falta moverlo desde la web. Migración `IdempotenciaHuella1766500000000` (**exige `npm run migration:run` al desplegar**): columna `pedidos.clave_idempotencia_huella`.

## [1.15.1] - 2026-12-24
### Corregido
- **Guardar TV 1 con «Plato héroe» o «Burbujas» rebotaba** («Los datos no cumplen las reglas del negocio»): la v1.14.2 aceptó las plantillas nuevas en dominio/DTO pero el CHECK de `configuracion.cartelera_plantilla` (espejo de tv1) seguía con las 4 viejas; tv2 sí guardaba porque vive en el jsonb de perfiles. Migración `PlantillasTvNuevasCheck1766400000000` (**exige `npm run migration:run` al desplegar**) reemplaza el CHECK por las 6 plantillas aceptadas.

## [1.15.0] - 2026-12-24
### Añadido
- **Secciones por televisor**: cada perfil TV (`tv1`/`tv2`) guarda `seccionIds` — las secciones que muestra esa pantalla (ej. TV 1 comidas, TV 2 bebidas); **vacío = todas**, así los perfiles guardados antes siguen mostrando la cartelera completa. `GET /tv?perfil=tv1|tv2` filtra las secciones según el perfil (si la selección quedó huérfana, responde todas antes que una pantalla en blanco). Los **ids de sección ahora son estables entre guardados** (`PUT /cartelera` acepta `secciones[].id` y lo conserva; antes se regeneraban en cada guardado) y al guardar se podan los `seccionIds` de secciones borradas. Un cliente viejo que no mande `seccionIds` conserva la selección actual. Sin migración (jsonb).

## [1.14.3] - 2026-12-24
### Corregido
- **La venta cuenta cuando se cobra**: `GET /ventas/historial` solo devuelve pedidos «pagado» y el rango de fechas va por `cobrado_el`, no por creación. Antes un pedido en cocina o por cobrar aparecía en el histórico de ventas (y contaba en el total del rango) aunque el dinero no hubiera entrado. Resumen y Cierre ya sumaban solo cobros/pagados; sin migración.

## [1.14.2] - 2026-12-24
### Añadido
- **Plantillas TV «Plato héroe» y «Burbujas»**: `PLANTILLAS` acepta `heroe` y `burbujas` (elegidas por Elis junto a Grid naranja y Menú pizarra) en perfiles tv1/tv2 y raíz; `destacado`/`foto` siguen aceptadas por compatibilidad. Sin migración.

## [1.14.1] - 2026-12-24
### Corregido
- **Editar pedido solo en «cocina»**: `ESTADOS_EDITABLES` pasa a `['cocina']`; editar un pedido en «cobrar» (Por cobrar), «pagado» o «anulado» responde 409 con el estado. Antes «cobrar» también era editable. Sin migración.
- **Auditoría stock vs lógica (2026-12-24)**: (1) editar/anular bloquean la jornada en `FOR SHARE` antes que el pedido y los platos — mismo orden que crear (jornada → pedido → platos); antes un crear simultáneo con una edición/anulación del mismo plato podía interbloquearse (40P01 → 500), y ahora además 40P01/40001 responden 409 reintentable. (2) La devolución de stock al anular/editar se topa en lo que ese pedido descontó neto según sus movimientos: vender sin control y activar el control con el pedido vivo ya no inventa stock al anular. (3) La limpieza de pruebas resiembra un movimiento «limpieza de pruebas: saldo conservado» por plato con control (el `TRUNCATE … CASCADE` borraba el historial pero conservaba el saldo). (4) Un pedido de total $0 (cortesía) ya se puede cobrar sin monto; antes quedaba en «cobrar» y bloqueaba el cierre. (5) El header `Idempotency-Key` ya no se descarta en silencio si es corto (se acepta) ni si supera 128 caracteres (400). Sin migración.

## [1.14.0] - 2026-12-24
### Añadido
- **Perfiles TV (dos pantallas)**: la cartelera guarda `perfiles` (`tv1`/`tv2`, cada uno con nombre, plantilla, título, mostrar precios, incluir pedidos listos y segundos por pantalla ≥ 3) en `configuracion.cartelera_perfiles` jsonb. `GET /tv?perfil=tv1|tv2` responde el perfil elegido + las secciones compartidas (sin parámetro, tv1; perfil desconocido → 400). `PUT /cartelera` acepta `perfiles` y/o los campos raíz de siempre: la raíz es el espejo de compatibilidad de tv1, lo no enviado conserva su valor y `segundosPorPantalla < 3` se rechaza. `GET /cartelera` devuelve raíz + `perfiles` + secciones.
- **Stock opcional por plato**: `platos.stock_cantidad` (null = sin control; entero ≥ 0 = control activo, 0 = agotado). Crear/editar plato acepta `stockCantidad` nullable y la respuesta trae `stockCantidad` + `agotadoPorStock`. Historial en `stock_movimientos` (delta, saldo resultante, motivo, pedido, usuario): `POST /platos/:id/stock/ajuste` `{delta, motivo}` (permiso `platos`, nunca deja saldo negativo, 409 sin control o insuficiente) y `GET /platos/:id/stock/historial` (últimos 50, permiso `platos`). Crear un pedido descuenta atómico en su transacción (409 si no alcanza, motivo `venta`); anular devuelve (`anulacion`), editar mueve la diferencia neta (`edicion`) y el reintento idempotente no descuenta dos veces. En `GET /tv` un plato con stock 0 sale `disponible: false` con `stockCantidad`/`agotadoPorStock` en el payload.
- Migración `PerfilesTvStock1766300000000` (**exige `npm run migration:run` al desplegar**): backfill de perfiles desde la cartelera actual (tv1 conserva los ajustes de siempre —`grid` en base nueva— y tv2 nace `menu`), columna de stock sin backfill (todo plato sigue sin control) y tabla de movimientos.

## [1.13.2] - 2026-12-20
### Cambiado (temporal)
- **Reinicio/limpieza reactivados por defecto** para la limpieza completa de pruebas sin tocar el VPS (orden de Elis): la guarda `ALLOW_DATA_RESET` pasa a activada salvo `false` explícito. Siguen exigidos permiso `usuarios`, confirmación escrita (`REINICIAR`/`LIMPIAR`) y auditoría en log. **Tras la limpieza se revierte con otro PR** a la guarda dura de la auditoría (deshabilitado por defecto).

## [1.13.1] - 2026-12-20
### Añadido
- **Limpieza de pruebas**: `GET /sistema/inventario`, `GET /sistema/respaldo` (sin hashes) y `POST /sistema/limpiar-pruebas` (confirmación `LIMPIAR`, permiso `usuarios`, guarda `ALLOW_DATA_RESET=true`). Borra pedidos, pagos, jornadas/cierres, sesiones, historial de tasas salvo la vigente y usuarios no admin en una transacción; conserva platos con fotos, categorías, admin, métodos de pago y cartelera, y deja jornada n.º 1 abierta.

## [1.13.0] - 2026-12-20
### Corregido (auditoría 2026-12-20, hallazgos backend)
- **Cierre**: `numPedidos` cuenta pedidos únicos, no partes de pago (ticket promedio correcto con cobro mixto).
- **Vuelto**: nunca supera lo recibido en la parte a la que se asigna; si el excedente supera la última parte se redistribuye hacia atrás. Ningún método queda negativo en el desglose.
- **Bs real recibido**: `POST /pedidos/:id/cobro` acepta `montoBs` (cobro simple y por parte) y lo guarda tal cual, sin reconstruirlo desde el $ redondeado (Bs 5.000 a tasa 939 ya no se registra Bs 4.995,48); el vuelto en Bs sale de lo recibido menos lo debido. Compatible con el frontend actual (campo opcional; `montoUsd` sigue mandando para el total, con coherencia validada).
- **Vista de pedido duplicada**: el listado ya no duplica pedidos con cobro mixto (join lateral con la primera parte en `pago`, compatibilidad) y expone todas las partes en el campo nuevo `pagos[]`; la paginación cuadra.
- **Reinicio de datos (TRUNCATE)**: guarda dura de entorno `ALLOW_DATA_RESET` (deshabilitado por defecto en todo entorno, producción incluida; solo `true` exacto lo habilita) y auditoría en log con el usuario en cada intento/ejecución. Sin la variable, responde 403.
- **Anular pedido pagado** exige permiso fuerte (`cierre` o `usuarios`), no solo caja; la guarda va en el UPDATE.
- **Cierre idempotente**: reintentar el cierre sobre la jornada nueva sin movimientos (último cierre hace ≤10 min) devuelve el cierre existente en vez de cerrar la jornada vacía.
- **Crear pedido idempotente** con `claveIdempotencia` opcional (o header `Idempotency-Key`): el reintento devuelve el pedido original. Migración `IdempotenciaPedido1766200000000` (**exige `npm run migration:run` al desplegar**).
- **`totalBs` completo al editar**: se recalcula el `precioBs` de items que no lo traían con la tasa snapshot del pedido y se persiste; si no se puede completar, `totalBs` es `null`, nunca parcial.
- **Precios**: plato en Bs que redondea a $0.00 rechazado (al crear/editar y al vender); precio 0 solo con `permitirPrecioCero: true` explícito.
- **Históricos**: `metadata.truncado` + `metadata.total` en listados paginados (cierres, tasa) y en el histórico de ventas (tope 1.000, antes truncaba en silencio).
- **Tasa manual**: salto mayor de ±50 % vs la vigente se rechaza salvo `confirmarSalto: true` (la semilla no es referencia).
- **Editar pedidos**: el autor edita los suyos; editar el de otro exige `cobrar`, `cierre` o `usuarios`.
- **Producción**: `GET /health` público (estado + base de datos), sin `x-powered-by`, headers de seguridad (nosniff, frame DENY, referrer; HSTS/CSP en producción).
- **CI**: GitHub Actions en PR y main con lint, tests unitarios, build y e2e contra Postgres. Suite e2e reparada (corre todas las migraciones; referencia obligatoria; cobro como lista). Lint: 28 errores → 0. Tests: 88 → 123.

## [1.12.0] - 2026-12-14
### Cambiado
- Regla de cobro de Elis: si lo recibido no alcanza el total, el cobro se rechaza («Faltan $x para completar el total de $y; no se puede cobrar incompleto»); si lo supera, se procesa y el excedente queda como vuelto auditable en la última parte (`pagos.vuelto_usd`/`vuelto_bs`, migración `VueltoCobro1766100000000`, **exige `npm run migration:run` al desplegar**). `pagos.monto_usd`/`monto_bs` guardan lo RECIBIDO por parte; el cierre suma el neto por método (recibido − vuelto), así las ventas siguen siendo el total del pedido. `POST /pedidos/:id/cobro` acepta `montoUsd` (lo recibido) junto a `metodoId` en el cobro simple y `pagos` desde una sola parte; sin monto sigue cobrando el total exacto. `PagoVista`, el histórico de ventas y el pago embebido en el pedido exponen `vueltoUsd`/`vueltoBs`.

## [1.11.0] - 2026-12-14
### Añadido
- Moneda por plato (pedido de Elis): cada plato fija su precio en dólares o en bolívares (`platos.moneda`, editable en su ficha). Al vender, el item guarda moneda, precio y equivalentes en $ y Bs con la tasa del momento, y el pedido guarda `total_bs` y `tasa_bcv` para el histórico. Plato Bs 1.000 a tasa 939 equivale a $1.06; plato $1 a tasa 939 equivale a Bs 939. Migración `MonedaPlato1766000000000` con backfill de ventas existentes (tasa del pago o la vigente al crearse).

## [1.10.0] - 2026-12-14
### Añadido
- `DELETE /usuarios/:id` (permiso usuarios): elimina usuarios sin historial. Si firmó pedidos, cobros, cierres o cambios de tasa responde 409 (desactivar en su lugar); nadie se elimina a sí mismo ni se deja el sistema sin administrador activo (pedido de Elis).

## [1.9.0] - 2026-12-14
### Añadido
- `GET /ventas/historial?desde&hasta` (permiso cifras): histórico de ventas por rango de fechas con el pedido completo — ítems, cobros por método, anulación con motivo y responsables (pedido de Elis).

## [1.8.1] - 2026-12-14
### Corregido
- La migración de números secuenciales fallaba en producción: el trigger de inmutabilidad de `pagos` bloqueaba numerar los cobros existentes. Ahora se apaga durante la migración y se vuelve a encender (igual que ya se hacía con la tasa).

## [1.8.0] - 2026-12-14
### Agregado
- Número secuencial global en los históricos de cobros (`pagos.numero`) y de tasa BCV (`tasa_historial.numero`), con los registros existentes numerados en orden de creación (pedido de Elis).

## [1.7.0] - 2026-12-12
### Cambiado
- El nombre del cliente (`referencia`) es OBLIGATORIO al crear y editar un pedido (orden de Elis: las comandas no se pueden confundir). Sin nombre, la API responde 400.

## [1.6.0] - 2026-12-12
### Agregado
- `DELETE /metodos-pago/:id`: elimina un método sin cobros históricos; si ya tiene cobros responde 409 explicando que se desactiva (la historia de cobros y cierres no se toca).

## [1.5.1] - 2026-12-10
### Corregido
- El reinicio de datos de prueba dejaba el sistema sin jornada abierta («No hay una jornada abierta» al vender): ahora inserta la jornada n.º 1 abierta en la misma transacción, como el seed inicial.

## [1.5.0] - 2026-12-10
### Añadido
- Pago mixto (pedido de Elis): `POST /pedidos/:id/cobro` acepta `{ pagos: [{ metodoId, montoUsd }] }` (2–6 partes que suman el total exacto; cada parte guarda su tasa y monto en Bs) además del cobro simple `{ metodoId }`. Devuelve la lista de pagos. Migración `1765800000000-PagoMixto` retira el UNIQUE de `pagos.pedido_id` (**exige `npm run migration:run` al desplegar**).

## [1.4.0] - 2026-12-10
### Añadido
- Foto de plato subida desde el equipo (pedido de Elis: nada de pegar URL): `PUT /platos/:id/foto` (permiso «platos», base64 ya reducido a máx. 900 px por el frontend) guarda los bytes en la tabla nueva `plato_fotos` y apunta `foto_url` a `/platos/:id/foto?v=…`; `GET /platos/:id/foto` es público y cacheable (la TV lo muestra sin login); `DELETE /platos/:id/foto` la quita. Migración `1765700000000-PlatoFotos` (**exige `npm run migration:run` al desplegar**). Límite JSON subido a 1 MB.

## [1.3.1] - 2026-12-10
### Corregido
- `POST /sistema/reiniciar` fallaba con «los pagos no se modifican: se anula el pedido»: los triggers de inmutabilidad de `pagos` y de jornadas cerradas bloquean el DELETE. Ahora usa `TRUNCATE ... CASCADE` (no dispara triggers por fila; solo alcanza también `pedido_items` y `cartelera_items`).

## [1.3.0] - 2026-12-10
### Añadido
- `POST /sistema/reiniciar` (permiso «usuarios», confirmación escrita `REINICIAR`): borra platos, pedidos, pagos y jornadas/cierres de prueba en una transacción y devuelve los conteos. Conserva categorías (con su icono), usuarios, roles, métodos de pago, configuración, secciones de cartelera y tasa.

## [1.2.0] - 2026-12-10
### Añadido
- `categorias.icono`: clave del icono 3D de la librería del frontend (ej. «pepito»); `null` = la burbuja del Mesero muestra la foto del primer plato. Aceptado en `POST /categorias` y `PATCH /categorias/:id`.

### Migraciones
- `1765600000000-CategoriaIcono` (no destructiva). Ejecutar `npm run migration:run` al desplegar.

## [1.1.0] - 2026-12-09
### Añadido
- `PATCH /pedidos/:id`: editar una comanda en «cocina» o «por cobrar» (conserva precios copiados de las líneas existentes; registra `editado_el` / `editado_por_id`).
- Tasa BCV automática a las 00:00 y 12:00 de Caracas (bcv.org.ve, respaldo ve.dolarapi.com) con control de sanidad ±50 % (no aplica sobre la tasa de la semilla).
- `POST /tasa/sincronizar` para forzar la actualización; `origen` (`semilla | manual | bcv`) en tasa e historial.

### Cambiado
- `POST /pedidos/:id/anular` permitido con `cifras`, `cocina` o `cobrar`.

### Migraciones
- `1765400000000-PedidoEditado` y `1765500000000-TasaOrigen` (no destructivas). Ejecutar `npm run migration:run` al desplegar.

## [1.0.0]
- Versión inicial de la API.
