import type { MigrationInterface, QueryRunner } from 'typeorm';

/* Edición de pedidos: guarda la última edición (cuándo y quién) en el propio
   pedido. Columnas nullable, sin reescritura de la tabla.
   schema.sql ya las incluye (es la fuente de verdad y la migración inicial lo
   ejecuta tal cual), así que en una base nueva esta migración no hace nada:
   por eso los IF NOT EXISTS. */
export class PedidoEditado1765400000000 implements MigrationInterface {
  name = 'PedidoEditado1765400000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table pedidos
        add column if not exists editado_el timestamptz,
        add column if not exists editado_por_id uuid references usuarios(id) on delete restrict;
      do $$ begin
        if not exists (select 1 from pg_constraint where conname = 'pedidos_editado_ck') then
          alter table pedidos add constraint pedidos_editado_ck
            check ((editado_el is null) = (editado_por_id is null));
        end if;
      end $$;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table pedidos
        drop constraint if exists pedidos_editado_ck,
        drop column if exists editado_por_id,
        drop column if exists editado_el;
    `);
  }
}
