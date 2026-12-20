import type { MigrationInterface, QueryRunner } from 'typeorm';

/* Icono 3D de categoría: clave de la librería del frontend (ej. «pepito»);
   null = la burbuja del Mesero muestra la foto del primer plato.
   schema.sql ya trae la columna (base nueva): entonces no hace nada. */
export class CategoriaIcono1765600000000 implements MigrationInterface {
  name = 'CategoriaIcono1765600000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      do $$ begin
        if not exists (select 1 from information_schema.columns
                        where table_name = 'categorias' and column_name = 'icono') then
          alter table categorias
            add column icono text check (icono ~ '^[a-z0-9-]{1,40}$');
        end if;
      end $$;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `alter table categorias drop column if exists icono;`,
    );
  }
}
