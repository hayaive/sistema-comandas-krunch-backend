import type { MigrationInterface, QueryRunner } from 'typeorm';

/* Pago mixto: un pedido puede pagarse con varios métodos (una fila en pagos
   por parte). Se retira el UNIQUE de pagos.pedido_id y queda un índice.
   schema.sql ya lo trae así (base nueva): entonces no hace nada. */
export class PagoMixto1765800000000 implements MigrationInterface {
  name = 'PagoMixto1765800000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'alter table pagos drop constraint if exists pagos_pedido_id_key',
    );
    await queryRunner.query(
      'create index if not exists pagos_pedido_idx on pagos (pedido_id)',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('drop index if exists pagos_pedido_idx');
    await queryRunner.query(
      'alter table pagos add constraint pagos_pedido_id_key unique (pedido_id)',
    );
  }
}
