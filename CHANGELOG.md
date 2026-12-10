# Changelog

Formato: [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) · Versionado: [SemVer](https://semver.org/lang/es/).
Para publicar una versión: `npm version patch|minor|major --no-git-tag-version` y añade su entrada aquí.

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
