import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('usuarios')
export class UsuarioEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  username: string;

  @Column({ type: 'text' })
  nombre: string;

  @Column({ name: 'password_hash', type: 'text', select: false })
  passwordHash: string;

  @Column({ name: 'rol_id', type: 'uuid' })
  rolId: string;

  @Column({ type: 'boolean' })
  activo: boolean;

  @Column({
    name: 'creado_el',
    type: 'timestamptz',
    insert: false,
    update: false,
  })
  creadoEl: Date;
}
