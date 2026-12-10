import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MigrationInterface, QueryRunner } from 'typeorm';

/* Ejecuta tal cual el DDL de referencia (backend/database/schema.sql), validado
   por J.O.R.B.I. Funciona desde src/ y desde dist/ porque ambos quedan a la
   misma profundidad respecto de backend/. */
const SCHEMA = join(__dirname, '..', '..', '..', 'database', 'schema.sql');

export class EsquemaInicial1765300000000 implements MigrationInterface {
  name = 'EsquemaInicial1765300000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(readFileSync(SCHEMA, 'utf8'));
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      drop table if exists cartelera_seccion_platos, cartelera_secciones, configuracion,
        pagos, pedido_items, pedidos, jornadas, tasa_historial, metodos_pago, platos,
        categorias, sesiones, usuarios, rol_permisos, roles, permisos cascade;
      drop function if exists fn_inmutable(), fn_pedido_jornada_abierta(), fn_pago_jornada_abierta();
    `);
  }
}
