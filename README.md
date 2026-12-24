# Krunch · API (NestJS 12 + PostgreSQL 16)

Backend del sistema de comandas. Modelo de datos: [`docs/data-model.md`](docs/data-model.md).
El DDL es [`database/schema.sql`](database/schema.sql) y se aplica como migración inicial.

## Levantar en local

```bash
cp .env.example .env            # y ajusta claves/secretos
docker compose up -d            # postgres:16 en 127.0.0.1:5434 (+ base krunch_test para e2e)
npm install
npm run migration:run           # compila y ejecuta las migraciones (synchronize: false)
npm run seed                    # seed.sql + admin inicial (ADMIN_USERNAME / ADMIN_PASSWORD)
npm run start:dev               # http://localhost:3100  ·  Swagger en /docs (fuera de producción)
```

Calidad: `npm run lint` · `npm run build` · `npm test` (unitarios) · `npm run test:e2e`
(recrea `krunch_test` en cada corrida: necesita el contenedor arriba).

> Nest 12 se publica solo como ESM; por eso los scripts de test corren Jest con
> `--experimental-vm-modules`.

## Variables de entorno

| Variable | Uso |
|---|---|
| `PORT` | Puerto HTTP (3100) |
| `DATABASE_URL` | Postgres de la API |
| `DATABASE_URL_TEST` | Base de los e2e (debe terminar en `_test`; se borra en cada corrida) |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` / `POSTGRES_PORT` | docker-compose |
| `JWT_SECRET` | Secreto HS256, ≥ 32 caracteres |
| `JWT_ACCESS_TTL_SECONDS` | Vida del access token (900) |
| `REFRESH_TTL_DAYS` | Vida del refresh token / sesión (7) |
| `THROTTLE_LIMIT` | Peticiones por minuto por IP y ruta (100). El login va fijo a 5/min |
| `CORS_ORIGIN` | Orígenes del frontend, separados por coma |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | Admin inicial que crea `npm run seed` si no hay usuarios |

La API valida las variables al arrancar y no arranca si falta alguna.

## Convenciones

- **Respuesta uniforme**, también en errores:
  `{ status, path, data, metadata }`. En errores `data = { message, details? }`.
  Los listados aceptan `?page=&limit=` (límite máx. 100) y devuelven
  `metadata = { page, limit, total, totalPages }`; el resto, `metadata: null`.
- **Auth**: `POST /auth/login` → `accessToken` (JWT 15 min) + `refreshToken`
  (`<sesion_id>.<secreto>`, rota en cada refresh; reusar uno viejo revoca la sesión).
  Header: `Authorization: Bearer <accessToken>`.
- **Permisos**: se consultan en la base en cada request (no viajan en el JWT).
  Cuando un endpoint lista varios permisos basta con **uno** (igual que las pestañas de la UI).
- Errores de Postgres: UNIQUE/FK/CHECK/triggers → 409; formato inválido → 400.

## Endpoints → permiso

`auth` = solo requiere sesión válida. `público` = sin token.

| Método y ruta | Permiso |
|---|---|
| `POST /auth/login` (5/min por IP) · `POST /auth/refresh` | público |
| `POST /auth/logout` · `GET /auth/me` | auth |
| `GET /usuarios` · `GET /usuarios/:id` · `POST /usuarios` · `PATCH /usuarios/:id` | usuarios |
| `GET /usuarios/:id/sesiones/ultima` · `GET /usuarios/:id/sesiones/por-dia?desde&hasta` | usuarios |
| `GET /roles` · `GET /roles/permisos` · `GET /roles/:id` · `POST /roles` · `PATCH /roles/:id` · `DELETE /roles/:id` | usuarios |
| `GET /categorias` · `GET /platos` · `GET /platos/:id` | auth |
| `POST/PATCH/DELETE /categorias[/:id]` · `POST/PATCH/DELETE /platos[/:id]` | platos |
| `POST /platos/:id/stock/ajuste` · `GET /platos/:id/stock/historial` | platos |
| `GET /metodos-pago` | auth |
| `POST /metodos-pago` · `PATCH/DELETE /metodos-pago/:id` | usuarios |
| `POST /pedidos` | pedidos |
| `GET /pedidos?estado&jornadaId` | cocina, cobrar o cifras |
| `GET /pedidos/:id` | pedidos, cocina, cobrar o cifras |
| `PATCH /pedidos/:id` (editar; solo en `cocina`; autor con `pedidos` o caja) | pedidos, cocina, cobrar, cierre o usuarios |
| `POST /pedidos/:id/anular` (autor con `pedidos` o caja; pagado: `cierre` o `usuarios`; `cifras` no anula) | pedidos, cocina, cobrar, cierre o usuarios |
| `GET /cocina/pedidos` | cocina o cobrar |
| `POST /cocina/pedidos/:id/listo` | cocina |
| `POST /pedidos/:id/cobro` | cobrar |
| `GET /pagos?jornadaId` | cobrar, cierre o cifras |
| `GET /jornadas/actual` | cierre, cifras o cobrar |
| `POST /jornadas/actual/cierre` | cierre |
| `GET /jornadas/cierres` · `GET /jornadas/cierres/:id` | cierre o cifras |
| `GET /tasa` | auth |
| `GET /tasa/historial` · `POST /tasa` · `POST /tasa/sincronizar` (forzar lectura del BCV) | tasa |

La tasa se sincroniza sola con el BCV a las 00:00 y 12:00 de Caracas (y al arrancar si quedó atrás); desactivado con `NODE_ENV=test`.
| `GET /configuracion` | auth |
| `PATCH /configuracion` (nombre del negocio, ticket) | tasa |
| `GET /cartelera` · `PUT /cartelera` | tv |
| `GET /tv?perfil=tv1\|tv2` (pantalla del local; sin perfil, tv1) | público |
| `GET /health` (estado + base de datos) | público |
| `POST /sistema/reiniciar` (solo con `ALLOW_DATA_RESET=true` en el servidor) | usuarios |

## Reglas de negocio aplicadas

- Flujo del pedido: `cocina → cobrar → pagado` (o `anulado` con motivo). Solo se cobra desde `cobrar`.
- Correlativo diario atómico (`UPDATE jornadas … RETURNING`), nunca `count(*) + 1`.
- El cobro congela la tasa vigente y `monto_bs = round(usd × tasa, 2)`; si el cliente manda `montoBs` (lo recibido real en Bs), se guarda tal cual. El vuelto nunca supera lo recibido en cada parte (se redistribuye entre partes): ningún método queda negativo en el cierre, y `numPedidos` cuenta pedidos únicos, no partes.
- El cierre se rechaza (409) si hay pedidos en `cocina` o `cobrar`; abre la jornada siguiente. Reintentar el cierre sobre la jornada nueva vacía devuelve el cierre existente (idempotente, ventana de 10 min).
- Crear pedido acepta `claveIdempotencia` (o header `Idempotency-Key`) con huella del payload: el reintento idéntico devuelve el pedido original; la misma clave con otro payload responde 409.
- Perfiles TV: `tv1`/`tv2` con plantilla, título, precios, pedidos listos y rotación (≥ 3 s) propios; las secciones son compartidas y los campos raíz de la cartelera espejan tv1 (compatibilidad). `seccionIds`: `null` = todas (sin selección), `[]` = ninguna (explícito, no invierte a todas), `[ids]` = solo esas; ausente en el PUT = conserva la selección. Guardar sin ids de sección hereda los actuales por título/posición.
- Stock opcional por plato (`stockCantidad` null = sin control): vender descuenta atómico en la transacción del pedido (409 si no alcanza), anular devuelve, editar mueve la diferencia neta y todo queda en el historial de movimientos; stock 0 = agotado también en la TV. El `PATCH /platos/:id` no toca el stock salvo `actualizarStock: true` explícito (con movimiento «ajuste»); el ajuste diario va por `POST /platos/:id/stock/ajuste`.
- Totales por línea coherentes en ambas monedas: la moneda ancla manda exacta y la otra convierte el total de la línea (3 × Bs 1.000 a tasa 939 = Bs 3.000 / $3.19).
- `GET /ventas/historial?desde&hasta`: fecha sola = día completo en America/Caracas (hasta incluido); sin zona = Caracas; con desfase se respeta el instante.
- Reinicio/limpieza de datos: guarda dura `ALLOW_DATA_RESET` deshabilitada por defecto; solo `true` exacto la habilita.
- Tasa manual con salto mayor de ±50 % exige `confirmarSalto: true`; precio de plato en 0 exige `permitirPrecioCero: true` y un precio en Bs que redondea a $0.00 se rechaza.
- Los listados paginados traen `metadata.truncado` y `metadata.total` (también el histórico de ventas, con tope de 1.000).
- El rol Admin conserva siempre los 9 permisos; los roles de sistema no se renombran ni se borran.
- Nunca queda el sistema sin un usuario activo con el permiso `usuarios`.
- Desactivar un usuario o cambiarle la contraseña revoca sus sesiones.

## Estructura

```
src/
  config/            validación de env
  database/          data-source (CLI), migraciones, seed
  shared/            errores de dominio, paginación, dinero; interceptor, filtro y pipe HTTP
  modules/<módulo>/
    domain/          entidades y reglas puras (sin Nest ni TypeORM) + sus tests
    application/     casos de uso + puertos (clases abstractas)
    infrastructure/  adaptadores TypeORM, controladores, DTOs
test/                e2e contra Postgres
```
