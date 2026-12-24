import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('categorias')
export class CategoriaEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  nombre: string;

  @Column({ type: 'int' })
  orden: number;

  @Column({ type: 'text', nullable: true })
  icono: string | null;
}

/* numeric llega como number gracias al parser global de database/pg-types.ts. */
@Entity('platos')
export class PlatoEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  nombre: string;

  @Column({ name: 'categoria_id', type: 'uuid' })
  categoriaId: string;

  /* Monto en la moneda del plato (moneda): la columna conserva su nombre
     histórico precio_usd; el equivalente se calcula con la tasa al vender. */
  @Column({ name: 'precio_usd', type: 'numeric', precision: 14, scale: 2 })
  precioUsd: number;

  @Column({ type: 'text', default: 'usd' })
  moneda: 'usd' | 'bs';

  @Column({ name: 'foto_url', type: 'text' })
  fotoUrl: string;

  @Column({ type: 'boolean' })
  disponible: boolean;

  @Column({ name: 'en_tv', type: 'boolean' })
  enTv: boolean;

  @Column({ type: 'int' })
  orden: number;

  /* Stock opcional: null = sin control; >= 0 = control activo. */
  @Column({ name: 'stock_cantidad', type: 'int', nullable: true })
  stockCantidad: number | null;

  @Column({
    name: 'creado_el',
    type: 'timestamptz',
    insert: false,
    update: false,
  })
  creadoEl: Date;
}
