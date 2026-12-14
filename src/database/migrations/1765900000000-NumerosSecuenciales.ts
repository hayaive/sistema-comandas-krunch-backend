import type { MigrationInterface, QueryRunner } from 'typeorm';

/* Número secuencial global en históricos (pedido de Elis 2026-12-14):
   cada cobro y cada cambio de tasa quedan guardados con su correlativo
   (1, 2, 3…), además de la fecha completa. Los registros existentes se
   numeran en orden de creación. Pedidos ya tienen jornada + número del
   día y los cierres su número de jornada. */
export class NumerosSecuenciales1765900000000 implements MigrationInterface {
  name = 'NumerosSecuenciales1765900000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const tabla of ['pagos', 'tasa_historial']) {
      await queryRunner.query(
        `alter table ${tabla} add column if not exists numero bigint`,
      );
      if (tabla === 'tasa_historial') {
        await queryRunner.query(
          'alter table tasa_historial disable trigger trg_tasa_historial_inmutable',
        );
      }
      await queryRunner.query(
        `update ${tabla} t set numero = s.n
           from (select id, row_number() over (order by creado_el, id) as n from ${tabla}) s
          where s.id = t.id and t.numero is null`,
      );
      if (tabla === 'tasa_historial') {
        await queryRunner.query(
          'alter table tasa_historial enable trigger trg_tasa_historial_inmutable',
        );
      }
      await queryRunner.query(
        `create sequence if not exists ${tabla}_numero_seq owned by ${tabla}.numero`,
      );
      await queryRunner.query(
        `select setval('${tabla}_numero_seq', coalesce((select max(numero) from ${tabla}), 0) + 1, false)`,
      );
      await queryRunner.query(
        `alter table ${tabla} alter column numero set default nextval('${tabla}_numero_seq')`,
      );
      await queryRunner.query(
        `alter table ${tabla} alter column numero set not null`,
      );
      await queryRunner.query(
        `create unique index if not exists ${tabla}_numero_key on ${tabla} (numero)`,
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const tabla of ['pagos', 'tasa_historial']) {
      await queryRunner.query(`drop index if exists ${tabla}_numero_key`);
      await queryRunner.query(
        `alter table ${tabla} drop column if exists numero`,
      );
      await queryRunner.query(`drop sequence if exists ${tabla}_numero_seq`);
    }
  }
}
