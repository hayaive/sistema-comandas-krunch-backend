import type { MigrationInterface, QueryRunner } from 'typeorm';

/* Huella de idempotencia (auditoría 2026-12-24): la misma clave con un
   payload distinto ya no descarta la venta en silencio, responde 409.
   schema.sql ya trae la columna (base nueva): entonces no hace nada.
   Exige `npm run migration:run` al desplegar. */
export class IdempotenciaHuella1766500000000 implements MigrationInterface {
  name = 'IdempotenciaHuella1766500000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table pedidos add column if not exists clave_idempotencia_huella text;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table pedidos drop column if exists clave_idempotencia_huella;
    `);
  }
}
