import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { AnchoTicket, PerfilTv, Plantilla } from '../domain/configuracion';

/** Fila única: `id boolean PK CHECK (id)`. Se lee con findOneByOrFail({ id: true }). */
@Entity('configuracion')
export class ConfiguracionEntity {
  @PrimaryColumn({ type: 'boolean' })
  id: boolean;

  @Column({ name: 'nombre_negocio', type: 'text' })
  nombreNegocio: string;

  @Column({ name: 'datos_ticket', type: 'text' })
  datosTicket: string;

  @Column({ name: 'ticket_ancho_mm', type: 'int' })
  ticketAnchoMm: AnchoTicket;

  @Column({ name: 'zona_horaria', type: 'text' })
  zonaHoraria: string;

  @Column({ name: 'tv_activa', type: 'boolean' })
  tvActiva: boolean;

  @Column({ name: 'cartelera_plantilla', type: 'text' })
  plantilla: Plantilla;

  @Column({ name: 'cartelera_titulo', type: 'text' })
  titulo: string;

  @Column({ name: 'cartelera_mostrar_precios', type: 'boolean' })
  mostrarPrecios: boolean;

  @Column({ name: 'cartelera_incluir_pedidos_listos', type: 'boolean' })
  incluirPedidosListos: boolean;

  @Column({ name: 'cartelera_segundos_por_pantalla', type: 'int' })
  segundosPorPantalla: number;

  /* Perfiles TV (tv1/tv2) en jsonb; las columnas cartelera_* de arriba son
     el espejo de compatibilidad de tv1. */
  @Column({ name: 'cartelera_perfiles', type: 'jsonb' })
  perfiles: PerfilTv[];
}
