import type { MigrationInterface, QueryRunner } from 'typeorm';

/* Plantillas TV nuevas en la raíz (v1.15.1): la v1.14.2 aceptó `heroe` y
   `burbujas` en el dominio/DTO, pero el CHECK de
   configuracion.cartelera_plantilla (espejo de tv1) seguía con las 4
   viejas: guardar tv1 con una plantilla nueva rebotaba en Postgres
   (23514 → «Los datos no cumplen las reglas del negocio»). tv2 sí guardaba
   porque vive solo en el jsonb de perfiles. Esta migración reemplaza el
   CHECK por uno con las 6 plantillas aceptadas. */
export class PlantillasTvNuevasCheck1766400000000
  implements MigrationInterface
{
  name = 'PlantillasTvNuevasCheck1766400000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      do $$
      declare c record;
      begin
        for c in
          select conname from pg_constraint
           where conrelid = 'configuracion'::regclass
             and contype = 'c'
             and pg_get_constraintdef(oid) like '%cartelera_plantilla%'
        loop
          execute format('alter table configuracion drop constraint %I', c.conname);
        end loop;
        alter table configuracion
          add constraint configuracion_cartelera_plantilla_ck
          check (cartelera_plantilla in
            ('grid','heroe','menu','burbujas','destacado','foto'));
      end $$;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      update configuracion
         set cartelera_plantilla = 'grid'
       where cartelera_plantilla in ('heroe','burbujas');
      alter table configuracion
        drop constraint if exists configuracion_cartelera_plantilla_ck,
        add constraint configuracion_cartelera_plantilla_ck
        check (cartelera_plantilla in ('grid','destacado','menu','foto'));
    `);
  }
}
