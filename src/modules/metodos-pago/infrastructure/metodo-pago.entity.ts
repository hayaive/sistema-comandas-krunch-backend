import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { Moneda } from '../domain/metodo-pago';

@Entity('metodos_pago')
export class MetodoPagoEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  clave: string;

  @Column({ type: 'text' })
  nombre: string;

  @Column({ type: 'text' })
  moneda: Moneda;

  @Column({ type: 'boolean' })
  activo: boolean;

  @Column({ type: 'int' })
  orden: number;
}
