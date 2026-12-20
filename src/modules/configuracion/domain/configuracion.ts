import { InvalidInputError } from '../../../shared/domain/errors';

export const PLANTILLAS = ['grid', 'destacado', 'menu', 'foto'] as const;
export type Plantilla = (typeof PLANTILLAS)[number];
export const ANCHOS_TICKET = [58, 80] as const;
export type AnchoTicket = (typeof ANCHOS_TICKET)[number];

export interface ConfigNegocio {
  nombreNegocio: string;
  datosTicket: string;
  ticketAnchoMm: AnchoTicket;
  /** Límite del «día» de negocio (cierres, sesiones por día). */
  zonaHoraria: string;
}

export interface SeccionCartelera {
  id?: string;
  titulo: string;
  platoIds: string[];
}

export interface Cartelera {
  tvActiva: boolean;
  plantilla: Plantilla;
  titulo: string;
  mostrarPrecios: boolean;
  incluirPedidosListos: boolean;
  segundosPorPantalla: number;
  secciones: SeccionCartelera[];
}

export interface PlatoTv {
  id: string;
  nombre: string;
  /** Monto en su moneda + moneda; precioUsd es alias de compatibilidad. */
  precio: number;
  moneda: 'usd' | 'bs';
  precioUsd: number;
  fotoUrl: string;
  disponible: boolean;
}

export type VistaTv =
  | { activa: false; nombreNegocio: string }
  | {
      activa: true;
      nombreNegocio: string;
      plantilla: Plantilla;
      titulo: string;
      mostrarPrecios: boolean;
      segundosPorPantalla: number;
      /** Solo si se muestran precios (para el equivalente en Bs). */
      tasaBcv: number | null;
      secciones: { id: string; titulo: string; platos: PlatoTv[] }[];
      /** Solo números del día: la pantalla es pública. null si no se incluyen. */
      pedidos: { enCocina: number[]; listos: number[] } | null;
    };

/**
 * Regla de la UI (PantallaTv): un plato está en la cartelera ⇔ `en_tv = true`,
 * y aparece como mucho en UNA sección.
 */
export function validarSecciones(secciones: SeccionCartelera[]): string[] {
  const vistos = new Set<string>();
  for (const s of secciones) {
    for (const id of s.platoIds) {
      if (vistos.has(id))
        throw new InvalidInputError(
          `El plato ${id} está en más de una sección`,
          { platoId: id },
        );
      vistos.add(id);
    }
  }
  return [...vistos];
}

/** Conteos de lo borrado al reiniciar los datos de prueba. */
export interface ResultadoReinicio {
  platos: number;
  pedidos: number;
  pagos: number;
  jornadas: number;
}

export interface InventarioSistema {
  platos: number;
  categorias: number;
  pedidos: number;
  pagos: number;
  jornadas: number;
  usuarios: number;
  sesiones: number;
  metodosPago: number;
  tasas: number;
}

export interface ResultadoLimpieza {
  pedidos: number;
  pagos: number;
  jornadas: number;
  usuarios: number;
  sesiones: number;
  tasas: number;
  conservados: { platos: number; categorias: number; admin: string };
}
