import type { MigrationInterface, QueryRunner } from 'typeorm';

/* Idempotencia al crear pedidos (auditoría 2026-12-20): el cliente puede
   mandar una clave opcional (campo claveIdempotencia o header
   Idempotency-Key); reintentar el envío con la misma clave devuelve el
   pedido ya creado en vez de duplicarlo. Única por usuario que lo tomó.
   schema.sql ya trae la columna y el índice (base nueva): entonces no
   hace nada. */
export class IdempotenciaPedido1766200000000 implements MigrationInterface {
  name = 'IdempotenciaPedido1766200000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table pedidos add column if not exists clave_idempotencia text;
      create unique index if not exists pedidos_idempotencia_uq
        on pedidos (tomado_por_id, clave_idempotencia)
        where clave_idempotencia is not null;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      drop index if exists pedidos_idempotencia_uq;
      alter table pedidos drop column if exists clave_idempotencia;
    `);
  }
}
