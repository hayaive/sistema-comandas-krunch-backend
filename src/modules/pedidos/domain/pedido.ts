import {
  ConflictError,
  InvalidInputError,
  NotFoundError,
} from '../../../shared/domain/errors';
import { aCentavos, deCentavos } from '../../../shared/domain/money';

export const ESTADOS_PEDIDO = [
  'cocina',
  'cobrar',
  'pagado',
  'anulado',
] as const;
export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];
export type TipoPedido = 'mostrador' | 'para llevar';

export interface LineaPedido {
  platoId: string;
  cantidad: number;
  nota: string;
}

export interface PlatoVendible {
  id: string;
  nombre: string;
  precioUsd: number;
  disponible: boolean;
}

/** Item con la copia del nombre y el precio al momento de vender (§9). */
export interface ItemNuevo {
  platoId: string;
  nombrePlato: string;
  precioUsd: number;
  cantidad: number;
  nota: string;
}

export interface PedidoNuevo {
  tipo: TipoPedido;
  referencia: string;
  notaGeneral: string;
  totalUsd: number;
  items: ItemNuevo[];
}

export interface PedidoVista {
  id: string;
  jornadaId: string;
  jornadaNumero: number;
  numeroDia: number;
  estado: EstadoPedido;
  tipo: TipoPedido;
  referencia: string;
  notaGeneral: string;
  totalUsd: number;
  creadoEl: Date;
  listoEl: Date | null;
  cobradoEl: Date | null;
  anuladoEl: Date | null;
  motivoAnulacion: string | null;
  tomadoPor: { id: string; nombre: string };
  anuladoPor: { id: string; nombre: string } | null;
  pago: {
    id: string;
    metodo: string;
    moneda: 'usd' | 'bs';
    montoUsd: number;
    montoBs: number | null;
    tasaBcv: number;
    creadoEl: string;
  } | null;
  items: (ItemNuevo & { id: string; platoId: string | null })[];
}

/**
 * Arma el pedido a partir del carrito: copia nombre y precio de cada plato,
 * calcula el total en centavos y deduce el tipo (con referencia = «para llevar»,
 * igual que actions.ts). El correlativo lo asigna la base al insertar.
 */
export function armarPedido(
  lineas: LineaPedido[],
  platos: PlatoVendible[],
  referencia: string,
  notaGeneral: string,
): PedidoNuevo {
  if (lineas.length === 0)
    throw new InvalidInputError('El pedido no tiene platos');
  const porId = new Map(platos.map((p) => [p.id, p]));
  let totalCentavos = 0;
  const items = lineas.map((l): ItemNuevo => {
    const plato = porId.get(l.platoId);
    if (!plato) throw new NotFoundError(`El plato ${l.platoId} no existe`);
    if (!plato.disponible)
      throw new ConflictError(`«${plato.nombre}» no está disponible`);
    totalCentavos += aCentavos(plato.precioUsd) * l.cantidad;
    return {
      platoId: plato.id,
      nombrePlato: plato.nombre,
      precioUsd: plato.precioUsd,
      cantidad: l.cantidad,
      nota: l.nota.trim(),
    };
  });
  const ref = referencia.trim();
  return {
    tipo: ref ? 'para llevar' : 'mostrador',
    referencia: ref,
    notaGeneral: notaGeneral.trim(),
    totalUsd: deCentavos(totalCentavos),
    items,
  };
}
