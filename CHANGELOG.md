# Changelog

Formato: [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) · Versionado: [SemVer](https://semver.org/lang/es/).
Para publicar una versión: `npm version patch|minor|major --no-git-tag-version` y añade su entrada aquí.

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
