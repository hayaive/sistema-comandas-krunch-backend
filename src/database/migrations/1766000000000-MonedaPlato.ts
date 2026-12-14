import type { MigrationInterface, QueryRunner } from 'typeorm';

/* Moneda por plato (pedido de Elis 2026-12-14): el admin fija en la ficha
   de cada plato si su precio se ancla a dólares o a bolívares.
   - platos.moneda ('usd'|'bs'); el monto sigue en precio_usd (nombre
     histórico) y se interpreta en esa moneda.
   - pedido_items guarda snapshot: moneda, precio (en su moneda) y los
     equivalentes precio_usd / precio_bs con la tasa del pedido.
   - pedidos guarda total_bs y tasa_bcv al crear/editar: cada venta del
     histórico conserva total en Bs, total en $ y la tasa de ese día.
   Backfill: todo lo existente era en $; la tasa de cada pedido se toma
   del pago si existe, si no de la vigente al crearse; sin tasa, null. */
export class MonedaPlato1766000000000 implements MigrationInterface {
  name = 'MonedaPlato1766000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table platos add column if not exists moneda text not null default 'usd'
        check (moneda in ('usd','bs'));
      alter table platos alter column precio_usd type numeric(14,2);
      alter table pedido_items add column if not exists moneda text not null default 'usd'
        check (moneda in ('usd','bs'));
      alter table pedido_items add column if not exists precio numeric(14,2);
      alter table pedido_items add column if not exists precio_bs numeric(14,2);
      alter table pedidos add column if not exists total_bs numeric(14,2);
      alter table pedidos add column if not exists tasa_bcv numeric(14,4);
    `);
    // El trigger de jornada abierta bloquea actualizar pedidos de jornadas
    // cerradas: se apaga solo para el backfill y se vuelve a encender.
    await queryRunner.query(
      'alter table pedidos disable trigger trg_pedido_jornada_abierta',
    );
    await queryRunner.query(`
      update pedidos p set tasa_bcv = coalesce(
        (select pg.tasa_bcv from pagos pg where pg.pedido_id = p.id order by pg.creado_el limit 1),
        (select t.tasa from tasa_historial t where t.creado_el <= p.creado_el
          order by t.creado_el desc limit 1)
      ) where p.tasa_bcv is null;
      update pedidos p set total_bs = round(p.total_usd * p.tasa_bcv, 2)
       where p.total_bs is null and p.tasa_bcv is not null;
    `);
    await queryRunner.query(
      'alter table pedidos enable trigger trg_pedido_jornada_abierta',
    );
    await queryRunner.query(`
      update pedido_items i set precio = i.precio_usd where i.precio is null;
      update pedido_items i set precio_bs = round(i.precio_usd * p.tasa_bcv, 2)
        from pedidos p
       where p.id = i.pedido_id and i.precio_bs is null and p.tasa_bcv is not null;
      alter table pedido_items alter column precio set not null;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table pedidos drop column if exists tasa_bcv;
      alter table pedidos drop column if exists total_bs;
      alter table pedido_items drop column if exists precio_bs;
      alter table pedido_items drop column if exists precio;
      alter table pedido_items drop column if exists moneda;
      alter table platos drop column if exists moneda;
    `);
  }
}
