import type { MigrationInterface, QueryRunner } from 'typeorm';

/* Origen de cada tasa (semilla | manual | bcv) para la sincronización automática
   con el BCV, que no tiene usuario. Las filas existentes se rellenan con la regla
   anterior: cambiado_por_id null = semilla. tasa_historial es inmutable por
   trigger, así que el relleno lo desactiva SOLO dentro de esta transacción.
   schema.sql ya trae la columna (base nueva): entonces no hace nada. */
export class TasaOrigen1765500000000 implements MigrationInterface {
  name = 'TasaOrigen1765500000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      do $$ begin
        if not exists (select 1 from information_schema.columns
                        where table_name = 'tasa_historial' and column_name = 'origen') then
          alter table tasa_historial add column origen text;
          alter table tasa_historial disable trigger trg_tasa_historial_inmutable;
          update tasa_historial
             set origen = case when cambiado_por_id is null then 'semilla' else 'manual' end;
          alter table tasa_historial enable trigger trg_tasa_historial_inmutable;
          alter table tasa_historial
            alter column origen set not null,
            add check (origen in ('semilla','manual','bcv')),
            add constraint tasa_historial_autor_ck
              check ((origen = 'manual') = (cambiado_por_id is not null));
        end if;
      end $$;
    `);
  }

  /* Las filas «bcv» quedan con cambiado_por_id null: con la regla vieja se leerían
     como semilla. Se acepta: es la única forma de revertir sin borrar historial. */
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table tasa_historial
        drop constraint if exists tasa_historial_autor_ck,
        drop column if exists origen;
    `);
  }
}
