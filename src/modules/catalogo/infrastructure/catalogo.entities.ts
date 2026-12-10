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

  @Column({ name: 'precio_usd', type: 'numeric', precision: 10, scale: 2 })
  precioUsd: number;

  @Column({ name: 'foto_url', type: 'text' })
  fotoUrl: string;

  @Column({ type: 'boolean' })
  disponible: boolean;

  @Column({ name: 'en_tv', type: 'boolean' })
  enTv: boolean;

  @Column({ type: 'int' })
  orden: number;

  @Column({
    name: 'creado_el',
    type: 'timestamptz',
    insert: false,
    update: false,
  })
  creadoEl: Date;
}
