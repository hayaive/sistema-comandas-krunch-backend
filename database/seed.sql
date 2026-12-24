-- ==========================================================================
-- KRUNCH · Semilla de referencia (aplicar UNA vez sobre la base recién creada)
-- Origen: sistema/src/data/seed.ts y sistema/src/lib/perms.ts
--
-- USUARIOS: esta semilla NO crea usuarios ni hashes. El seed de la app
-- (NestJS, al arrancar) crea el admin inicial si no existe ningún usuario:
--   username = ADMIN_USERNAME, password = ADMIN_PASSWORD (variables de
--   entorno), hasheado con argon2id por la app, rol = 'Admin'.
-- ==========================================================================

begin;

-- Permisos (catálogo fijo; clave estable = la que usa el Guard)
insert into permisos (clave, etiqueta, corto, orden) values
  ('pedidos',  'Tomar pedidos',          'Pedidos',  1),
  ('cocina',   'Marcar listo en cocina', 'Cocina',   2),
  ('cobrar',   'Cobrar',                 'Cobro',    3),
  ('cierre',   'Cierre del día',         'Cierre',   4),
  ('cifras',   'Ver cifras del negocio', 'Cifras',   5),
  ('platos',   'Editar platos y menú',   'Platos',   6),
  ('tasa',     'Tasa BCV e histórico',   'Tasa BCV', 7),
  ('tv',       'Pantalla TV',            'TV',       8),
  ('usuarios', 'Gestionar usuarios',     'Usuarios', 9);

-- Roles de sistema (los presets de perms.ts)
insert into roles (nombre, es_sistema) values
  ('Mesero', true), ('Caja', true), ('Admin', true);

insert into rol_permisos (rol_id, permiso_clave)
select r.id, x.permiso
  from (values
          ('Mesero', 'pedidos'),
          ('Caja',   'cocina'), ('Caja', 'cobrar'), ('Caja', 'cierre')
       ) as x(rol, permiso)
  join roles r on r.nombre = x.rol
union all
select r.id, p.clave from roles r cross join permisos p where r.nombre = 'Admin';

-- Categorías y platos
insert into categorias (nombre, orden) values
  ('Comidas', 1), ('Extras', 2), ('Bebidas', 3);

insert into platos (nombre, categoria_id, precio_usd, foto_url, disponible, en_tv, orden)
select x.nombre, c.id, x.precio, x.foto, true, true, x.orden
  from (values
    ('Pepito Krunch especial', 'Comidas', 6.50, '/platos/plato-pepito.jpg',   1),
    ('Hamburguesa Krunch',     'Comidas', 5.00, '/platos/plato-burger.jpg',   2),
    ('Perro caliente full',    'Comidas', 3.50, '/platos/plato-perro.jpg',    3),
    ('Alitas BBQ (8 pzas)',    'Comidas', 7.00, '/platos/plato-alitas.jpg',   4),
    ('Papas rústicas',         'Extras',  2.50, '/platos/plato-papas.jpg',    5),
    ('Tequeños (6 und)',       'Extras',  3.00, '/platos/plato-tequenos.jpg', 6),
    ('Malta 355 ml',           'Bebidas', 1.50, '/platos/plato-malta.jpg',    7),
    ('Refresco 1.5 L',         'Bebidas', 2.00, '/platos/plato-refresco.jpg', 8),
    ('Jugo de parchita',       'Bebidas', 2.50, '/platos/plato-jugo.jpg',     9)
  ) as x(nombre, categoria, precio, foto, orden)
  join categorias c on c.nombre = x.categoria;

-- Métodos de pago
insert into metodos_pago (clave, nombre, moneda, orden) values
  ('efectivo_usd', 'Efectivo $',  'usd', 1),
  ('efectivo_bs',  'Efectivo Bs', 'bs',  2),
  ('pago_movil',   'Pago móvil',  'bs',  3);

-- Configuración (fila única) y cartelera
insert into configuracion (nombre_negocio, datos_ticket, ticket_ancho_mm, tv_activa,
                           cartelera_plantilla, cartelera_titulo, cartelera_mostrar_precios,
                           cartelera_incluir_pedidos_listos, cartelera_segundos_por_pantalla,
                           cartelera_perfiles)
values ('Krunch', 'Puesto de comida', 80, true, 'grid', 'NUESTRO MENÚ', true, true, 9,
        '[{"id":"tv1","nombre":"TV 1","plantilla":"grid","titulo":"NUESTRO MENÚ","mostrarPrecios":true,"incluirPedidosListos":true,"segundosPorPantalla":9},
          {"id":"tv2","nombre":"TV 2","plantilla":"menu","titulo":"NUESTRO MENÚ","mostrarPrecios":true,"incluirPedidosListos":true,"segundosPorPantalla":9}]'::jsonb);

with s as (
  insert into cartelera_secciones (titulo, orden) values ('Menú', 1) returning id
)
insert into cartelera_seccion_platos (seccion_id, plato_id, orden)
select s.id, p.id, p.orden from s cross join platos p where p.en_tv;

-- Tasa BCV inicial
insert into tasa_historial (tasa, origen) values (124.50, 'semilla');

-- Jornada 1 abierta (la "jornada actual")
insert into jornadas (numero) values (1);

commit;
