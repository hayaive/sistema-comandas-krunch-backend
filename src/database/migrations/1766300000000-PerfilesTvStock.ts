import type { MigrationInterface, QueryRunner } from 'typeorm';

/* Perfiles TV + stock opcional (v1.14.0):
   - configuracion.cartelera_perfiles jsonb: [{id tv1|tv2, nombre, plantilla,
     titulo, mostrarPrecios, incluirPedidosListos, segundosPorPantalla}].
     Backfill: tv1 copia los ajustes raíz actuales (la cartelera de siempre,
     `grid` en una base nueva) y tv2 nace `menu` con el resto copiado. Las
     columnas cartelera_* quedan como espejo de tv1 para clientes viejos.
   - platos.stock_cantidad int NULL: null = sin control; >= 0 = control
     activo (0 = agotado). Sin backfill: todo plato nace sin control.
   - stock_movimientos: historial por plato (delta, saldo resultante,
     motivo, pedido y usuario que lo movieron). */
export class PerfilesTvStock1766300000000 implements MigrationInterface {
  name = 'PerfilesTvStock1766300000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table configuracion
        add column if not exists cartelera_perfiles jsonb;
      update configuracion
         set cartelera_perfiles = jsonb_build_array(
           jsonb_build_object(
             'id', 'tv1', 'nombre', 'TV 1',
             'plantilla', cartelera_plantilla,
             'titulo', cartelera_titulo,
             'mostrarPrecios', cartelera_mostrar_precios,
             'incluirPedidosListos', cartelera_incluir_pedidos_listos,
             'segundosPorPantalla', cartelera_segundos_por_pantalla),
           jsonb_build_object(
             'id', 'tv2', 'nombre', 'TV 2',
             'plantilla', 'menu',
             'titulo', cartelera_titulo,
             'mostrarPrecios', cartelera_mostrar_precios,
             'incluirPedidosListos', cartelera_incluir_pedidos_listos,
             'segundosPorPantalla', cartelera_segundos_por_pantalla))
       where cartelera_perfiles is null;
      alter table configuracion
        alter column cartelera_perfiles set default
          '[{"id":"tv1","nombre":"TV 1","plantilla":"grid","titulo":"","mostrarPrecios":true,"incluirPedidosListos":true,"segundosPorPantalla":9},
            {"id":"tv2","nombre":"TV 2","plantilla":"menu","titulo":"","mostrarPrecios":true,"incluirPedidosListos":true,"segundosPorPantalla":9}]'::jsonb,
        alter column cartelera_perfiles set not null;
    `);
    await queryRunner.query(`
      do $$
      begin
        if not exists (
          select 1 from pg_constraint
           where conname = 'configuracion_cartelera_perfiles_ck'
        ) then
          alter table configuracion
            add constraint configuracion_cartelera_perfiles_ck
            check (jsonb_typeof(cartelera_perfiles) = 'array');
        end if;
      end $$;
    `);
    await queryRunner.query(`
      alter table platos
        add column if not exists stock_cantidad int
          check (stock_cantidad is null or stock_cantidad >= 0);

      create table if not exists stock_movimientos (
        id               uuid primary key default gen_random_uuid(),
        -- Orden estable del historial (creado_el puede empatar en una tx).
        numero           bigint generated always as identity unique,
        plato_id         uuid not null references platos(id) on delete cascade,
        delta            int not null,
        saldo_resultante int not null check (saldo_resultante >= 0),
        motivo           text not null check (btrim(motivo) <> ''),
        pedido_id        uuid references pedidos(id) on delete set null,
        usuario_id       uuid references usuarios(id) on delete set null,
        creado_el        timestamptz not null default now()
      );
      create index if not exists stock_movimientos_plato_idx
        on stock_movimientos (plato_id, numero desc);
      create index if not exists stock_movimientos_pedido_idx
        on stock_movimientos (pedido_id) where pedido_id is not null;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      drop table if exists stock_movimientos;
      alter table platos drop column if exists stock_cantidad;
      alter table configuracion
        drop constraint if exists configuracion_cartelera_perfiles_ck,
        drop column if exists cartelera_perfiles;
    `);
  }
}
