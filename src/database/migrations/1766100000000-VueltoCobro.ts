import type { MigrationInterface, QueryRunner } from 'typeorm';

/* Cobro con excedente (regla de Elis 2026-12-14): si lo recibido supera el
   total, el cobro se procesa y el excedente queda como vuelto auditable en
   la ÚLTIMA parte del cobro (pagos.vuelto_usd / vuelto_bs, con la tasa de
   ese cobro). Si lo recibido no alcanza, la API rechaza: no se cobra
   incompleto. monto_usd/monto_bs siguen guardando lo RECIBIDO por parte;
   el ingreso neto (cierre) es monto - vuelto.
   schema.sql ya trae las columnas (base nueva): entonces no hace nada. */
export class VueltoCobro1766100000000 implements MigrationInterface {
  name = 'VueltoCobro1766100000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table pagos add column if not exists vuelto_usd numeric(12,2)
        not null default 0 check (vuelto_usd >= 0);
      alter table pagos add column if not exists vuelto_bs numeric(14,2)
        check (vuelto_bs >= 0);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table pagos drop column if exists vuelto_bs;
      alter table pagos drop column if exists vuelto_usd;
    `);
  }
}
