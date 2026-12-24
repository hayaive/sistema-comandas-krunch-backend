-- ==========================================================================
-- KRUNCH · Esquema de referencia para el backend NestJS (PostgreSQL 16)
-- Fuente de verdad del modelo: backend/docs/data-model.md
-- El backend es el único cliente de la base: sin RLS.
-- Montos: USD numeric(10,2) · Bs numeric(14,2) · tasa numeric(14,4).
-- gen_random_uuid() es nativo desde PG 13 (no hace falta pgcrypto).
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- Funciones de integridad
-- ---------------------------------------------------------------------------

-- Bloqueo genérico: se usa en triggers sobre tablas o filas inmutables.
-- TG_ARGV[0] = mensaje.
create function fn_inmutable() returns trigger language plpgsql as $$
begin
  raise exception '%', tg_argv[0] using errcode = 'check_violation';
end $$;

-- Un pedido sólo se crea o modifica mientras su jornada está abierta (§7.6).
-- FOR SHARE choca con el FOR UPDATE del cierre: o el cierre espera a que
-- termine este cambio, o este cambio ve la jornada ya cerrada y falla.
create function fn_pedido_jornada_abierta() returns trigger language plpgsql as $$
declare v_cerrada timestamptz;
begin
  select cerrada_el into v_cerrada from jornadas where id = new.jornada_id for share;
  if v_cerrada is not null then
    raise exception 'la jornada del pedido ya está cerrada' using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- Lo mismo para los pagos (se registran contra la jornada de su pedido).
create function fn_pago_jornada_abierta() returns trigger language plpgsql as $$
declare v_cerrada timestamptz;
begin
  select j.cerrada_el into v_cerrada
    from pedidos p join jornadas j on j.id = p.jornada_id
   where p.id = new.pedido_id
   for share of j;
  if v_cerrada is not null then
    raise exception 'la jornada del pedido ya está cerrada' using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Seguridad: permisos, roles, usuarios, sesiones
-- ---------------------------------------------------------------------------

-- Catálogo fijo: cada clave la referencia el código (Guard / @RequierePermiso).
-- Un permiso nuevo llega por migración, nunca desde la UI.
create table permisos (
  clave     text primary key check (clave ~ '^[a-z_]+$'),
  etiqueta  text not null,
  corto     text not null,
  orden     int  not null default 0
);

create table roles (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (btrim(nombre) <> ''),
  es_sistema  boolean not null default false,   -- Mesero/Caja/Admin: no se borran
  creado_el   timestamptz not null default now()
);
create unique index roles_nombre_uq on roles (lower(nombre));

create trigger trg_roles_sistema_no_borrar
  before delete on roles
  for each row when (old.es_sistema)
  execute function fn_inmutable('los roles de sistema no se pueden borrar');

create table rol_permisos (
  rol_id         uuid not null references roles(id) on delete cascade,
  permiso_clave  text not null references permisos(clave) on delete restrict,
  primary key (rol_id, permiso_clave)          -- consulta del Guard
);

create table usuarios (
  id             uuid primary key default gen_random_uuid(),
  -- Se guarda ya en minúsculas: login case-insensitive con un índice simple.
  username       text not null unique
                   check (username = lower(username) and username ~ '^[a-z0-9._-]{3,32}$'),
  nombre         text not null check (btrim(nombre) <> ''),
  password_hash  text not null check (password_hash like '$argon2id$%'),
  rol_id         uuid not null references roles(id) on delete restrict,
  activo         boolean not null default true,  -- se desactiva, no se borra
  creado_el      timestamptz not null default now()
);

-- Una fila por login (= una familia de refresh tokens). El refresh rota
-- dentro de la misma fila, así que contar filas = contar logins.
create table sesiones (
  id                  uuid primary key default gen_random_uuid(),
  usuario_id          uuid not null references usuarios(id) on delete cascade,
  creado_el           timestamptz not null default now(),
  ip                  inet,
  user_agent          text,
  refresh_token_hash  text not null,            -- SHA-256 hex del secreto vigente
  ultimo_uso_el       timestamptz not null default now(),
  expira_el           timestamptz not null,
  revocada_el         timestamptz,
  check (expira_el > creado_el)
);
-- Última sesión, sesiones por día de un usuario, revocar todas al desactivar.
create index sesiones_usuario_creado_idx on sesiones (usuario_id, creado_el desc);

-- ---------------------------------------------------------------------------
-- Catálogo: categorías, platos, métodos de pago
-- ---------------------------------------------------------------------------

create table categorias (
  id      uuid primary key default gen_random_uuid(),
  nombre  text not null check (btrim(nombre) <> ''),
  orden   int  not null default 0,
  icono   text check (icono ~ '^[a-z0-9-]{1,40}$')
);
create unique index categorias_nombre_uq on categorias (lower(nombre));

create table platos (
  id            uuid primary key default gen_random_uuid(),
  nombre        text not null check (btrim(nombre) <> ''),
  categoria_id  uuid not null references categorias(id) on delete restrict,
  precio_usd    numeric(10,2) not null check (precio_usd >= 0),
  foto_url      text not null default '',
  disponible    boolean not null default true,
  en_tv         boolean not null default true,
  orden         int not null default 0,
  creado_el     timestamptz not null default now()
);

-- Foto subida del plato (bytes reducidos a máx. 900 px por el frontend);
-- platos.foto_url apunta a /platos/:id/foto?v=… cuando hay foto subida.
create table plato_fotos (
  plato_id       uuid primary key references platos(id) on delete cascade,
  tipo           text not null check (tipo in ('image/jpeg','image/png','image/webp')),
  datos          bytea not null,
  actualizado_el timestamptz not null default now()
);
-- Menú por categoría en orden; también evita seq scan en el RESTRICT de categorias.
create index platos_categoria_orden_idx on platos (categoria_id, orden);

create table metodos_pago (
  id      uuid primary key default gen_random_uuid(),
  clave   text not null unique check (clave ~ '^[a-z_]+$'),
  nombre  text not null check (btrim(nombre) <> ''),
  moneda  text not null check (moneda in ('usd','bs')),
  activo  boolean not null default true,
  orden   int not null default 0
);

-- ---------------------------------------------------------------------------
-- Tasa BCV: historial inmutable; la vigente es la fila más reciente
-- ---------------------------------------------------------------------------

create table tasa_historial (
  id               uuid primary key default gen_random_uuid(),
  tasa             numeric(14,4) not null check (tasa > 0),
  -- semilla = seed.sql · manual = POST /tasa · bcv = sincronización automática (migración 1765500000000)
  origen           text not null check (origen in ('semilla','manual','bcv')),
  cambiado_por_id  uuid references usuarios(id) on delete restrict,  -- solo en «manual»
  creado_el        timestamptz not null default now(),
  constraint tasa_historial_autor_ck check ((origen = 'manual') = (cambiado_por_id is not null))
);
-- Tasa vigente (en cada cobro) e histórico paginado.
create index tasa_historial_creado_idx on tasa_historial (creado_el desc);

create trigger trg_tasa_historial_inmutable
  before update or delete on tasa_historial
  for each row execute function fn_inmutable('tasa_historial es inmutable: solo se agregan registros');

-- ---------------------------------------------------------------------------
-- Jornadas (incluye el cierre del día)
-- ---------------------------------------------------------------------------

create table jornadas (
  id                uuid primary key default gen_random_uuid(),
  numero            int  not null unique check (numero > 0),  -- historial de cierres
  abierta_el        timestamptz not null default now(),
  ultimo_numero     int  not null default 0 check (ultimo_numero >= 0),  -- correlativo
  -- Cierre (todo null mientras está abierta; todo lleno al cerrar)
  cerrada_el        timestamptz,
  cerrada_por_id    uuid references usuarios(id) on delete restrict,
  total_usd         numeric(12,2),
  num_pedidos       int,
  desglose_metodos  jsonb,  -- [{metodo, moneda, cantidad, monto_usd, monto_bs}]
  check (
    (cerrada_el is null and cerrada_por_id is null and total_usd is null
       and num_pedidos is null and desglose_metodos is null)
    or
    (cerrada_el is not null and cerrada_por_id is not null and total_usd is not null
       and num_pedidos is not null and desglose_metodos is not null)
  )
);
-- Como máximo UNA jornada abierta: es la "jornada actual".
create unique index jornadas_una_abierta_uq on jornadas ((true)) where cerrada_el is null;

create trigger trg_jornada_cerrada_inmutable
  before update or delete on jornadas
  for each row when (old.cerrada_el is not null)
  execute function fn_inmutable('una jornada cerrada no se modifica');

-- ---------------------------------------------------------------------------
-- Pedidos, items y pagos
-- ---------------------------------------------------------------------------

create table pedidos (
  id                uuid primary key default gen_random_uuid(),
  jornada_id        uuid not null references jornadas(id) on delete restrict,
  numero_dia        int  not null check (numero_dia > 0),
  estado            text not null default 'cocina'
                      check (estado in ('cocina','cobrar','pagado','anulado')),
  tipo              text not null default 'mostrador'
                      check (tipo in ('mostrador','para llevar')),
  referencia        text not null default '',
  nota_general      text not null default '',
  tomado_por_id     uuid not null references usuarios(id) on delete restrict,
  total_usd         numeric(10,2) not null check (total_usd >= 0),
  creado_el         timestamptz not null default now(),
  listo_el          timestamptz,
  cobrado_el        timestamptz,
  anulado_el        timestamptz,
  anulado_por_id    uuid references usuarios(id) on delete restrict,
  motivo_anulacion  text,
  -- Última edición (migración 1765400000000): el frontend muestra «Editado HH:MM · quién».
  editado_el        timestamptz,
  editado_por_id    uuid references usuarios(id) on delete restrict,
  -- Idempotencia de creación (migración 1766200000000): clave opcional del
  -- cliente; reintentar con la misma clave no duplica el pedido.
  clave_idempotencia text,
  -- Huella del payload (migración 1766500000000): misma clave con otro
  -- payload = 409, no una venta descartada.
  clave_idempotencia_huella text,
  unique (jornada_id, numero_dia),
  check (estado <> 'cobrar' or listo_el is not null),
  check (estado <> 'pagado' or cobrado_el is not null),
  check (
    (estado = 'anulado') =
    (anulado_el is not null and anulado_por_id is not null
       and coalesce(btrim(motivo_anulacion), '') <> '')
  ),
  constraint pedidos_editado_ck check ((editado_el is null) = (editado_por_id is null))
);
-- Tablero de cocina / por cobrar: solo los pedidos vivos (pocas filas siempre).
create index pedidos_activos_idx on pedidos (creado_el)
  where estado in ('cocina','cobrar');
create unique index pedidos_idempotencia_uq on pedidos (tomado_por_id, clave_idempotencia)
  where clave_idempotencia is not null;

create trigger trg_pedido_jornada_abierta
  before insert or update on pedidos
  for each row execute function fn_pedido_jornada_abierta();

create table pedido_items (
  id            uuid primary key default gen_random_uuid(),
  pedido_id     uuid not null references pedidos(id) on delete cascade,
  plato_id      uuid references platos(id) on delete set null,  -- nombre/precio quedan copiados
  nombre_plato  text not null,                 -- copia al vender (§9)
  precio_usd    numeric(10,2) not null check (precio_usd >= 0),  -- copia al vender
  cantidad      int  not null check (cantidad > 0),
  nota          text not null default ''        -- «sin cebolla» (§15.7)
);
create index pedido_items_pedido_idx on pedido_items (pedido_id);

create table pagos (
  id              uuid primary key default gen_random_uuid(),
  -- Pago mixto: una fila por parte; el freno al doble cobro es el estado del pedido.
  pedido_id       uuid not null references pedidos(id) on delete restrict,
  metodo_id       uuid not null references metodos_pago(id) on delete restrict,
  monto_usd       numeric(10,2) not null check (monto_usd >= 0),  -- lo RECIBIDO en esta parte
  monto_bs        numeric(14,2) check (monto_bs >= 0),  -- solo métodos en Bs
  -- Excedente devuelto al cliente (regla de Elis): va en la última parte del
  -- cobro; el ingreso neto es monto - vuelto. vuelto_bs = vuelto_usd * tasa.
  vuelto_usd      numeric(12,2) not null default 0 check (vuelto_usd >= 0),
  vuelto_bs       numeric(14,2) check (vuelto_bs >= 0),
  tasa_bcv        numeric(14,4) not null check (tasa_bcv > 0),  -- la de ESE cobro (§7.2)
  cobrado_por_id  uuid not null references usuarios(id) on delete restrict,
  creado_el       timestamptz not null default now()
);

create index pagos_pedido_idx on pagos (pedido_id);

create trigger trg_pago_jornada_abierta
  before insert on pagos
  for each row execute function fn_pago_jornada_abierta();

create trigger trg_pagos_inmutables
  before update or delete on pagos
  for each row execute function fn_inmutable('los pagos no se modifican: se anula el pedido');

-- ---------------------------------------------------------------------------
-- Configuración del negocio (fila única) y cartelera TV
-- ---------------------------------------------------------------------------

create table configuracion (
  id                       boolean primary key default true check (id),  -- fila única
  nombre_negocio           text not null,
  datos_ticket             text not null default '',
  ticket_ancho_mm          int  not null default 80 check (ticket_ancho_mm in (58, 80)),
  zona_horaria             text not null default 'America/Caracas',  -- límite del "día"
  tv_activa                boolean not null default true,
  cartelera_plantilla      text not null default 'grid'
                             check (cartelera_plantilla in ('grid','heroe','menu','burbujas','destacado','foto')),
  cartelera_titulo         text not null default '',
  cartelera_mostrar_precios      boolean not null default true,
  cartelera_incluir_pedidos_listos boolean not null default true,
  cartelera_segundos_por_pantalla int not null default 9
                             check (cartelera_segundos_por_pantalla between 3 and 120)
);

create table cartelera_secciones (
  id      uuid primary key default gen_random_uuid(),
  titulo  text not null,
  orden   int  not null default 0
);

create table cartelera_seccion_platos (
  seccion_id  uuid not null references cartelera_secciones(id) on delete cascade,
  plato_id    uuid not null references platos(id) on delete cascade,
  orden       int  not null default 0,
  primary key (seccion_id, plato_id)
);
