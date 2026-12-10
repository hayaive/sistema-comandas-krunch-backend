import type { MigrationInterface, QueryRunner } from 'typeorm';

/* Fotos subidas de los platos: bytes en la base (ya reducidos a máx. 900 px
   por el frontend); platos.foto_url apunta a /platos/:id/foto?v=…
   schema.sql ya trae la tabla (base nueva): entonces no hace nada. */
export class PlatoFotos1765700000000 implements MigrationInterface {
  name = 'PlatoFotos1765700000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      create table if not exists plato_fotos (
        plato_id       uuid primary key references platos(id) on delete cascade,
        tipo           text not null check (tipo in ('image/jpeg','image/png','image/webp')),
        datos          bytea not null,
        actualizado_el timestamptz not null default now()
      );
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`drop table if exists plato_fotos;`);
  }
}
