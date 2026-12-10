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
  editadoEn: Date | null;
  editadoPor: { id: string; nombre: string } | null;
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
  return {
    ...encabezado(referencia, notaGeneral),
    totalUsd: deCentavos(totalCentavos),
    items,
  };
}

/** Con referencia = «para llevar», igual que actions.ts. */
function encabezado(
  referencia: string,
  notaGeneral: string,
): Pick<PedidoNuevo, 'tipo' | 'referencia' | 'notaGeneral'> {
  const ref = referencia.trim();
  return {
    tipo: ref ? 'para llevar' : 'mostrador',
    referencia: ref,
    notaGeneral: notaGeneral.trim(),
  };
}

export const ESTADOS_EDITABLES: readonly EstadoPedido[] = ['cocina', 'cobrar'];

/** Línea del PATCH: con itemId edita un item existente; sin itemId, agrega uno. */
export interface LineaEdicion extends LineaPedido {
  itemId?: string;
}

export interface ItemActual {
  id: string;
  platoId: string | null;
  nombrePlato: string;
  precioUsd: number;
}

export interface PedidoEditado extends Omit<PedidoNuevo, 'items'> {
  /** Items que se conservan (con su id) y nuevos (sin id). Los demás se borran. */
  items: (Omit<ItemNuevo, 'platoId'> & {
    id?: string;
    platoId: string | null;
  })[];
}

/**
 * Edición de un pedido vivo. Los items existentes conservan nombre y precio
 * copiados al vender (§9: el pedido no cambia si cambia el menú); los nuevos
 * copian los del plato actual. Total y tipo se recalculan igual que al crear.
 */
export function editarPedido(
  estado: EstadoPedido,
  actuales: ItemActual[],
  lineas: LineaEdicion[],
  platos: PlatoVendible[],
  referencia: string,
  notaGeneral: string,
): PedidoEditado {
  if (!ESTADOS_EDITABLES.includes(estado)) {
    throw new ConflictError(
      `No se puede editar: el pedido está en «${estado}» y se requiere «cocina» o «cobrar»`,
      { estado },
    );
  }
  if (lineas.length === 0)
    throw new InvalidInputError('El pedido no tiene platos');
  const porItem = new Map(actuales.map((i) => [i.id, i]));
  const usados = new Set<string>();
  const nuevos = lineas.filter((l) => !l.itemId);
  const base = nuevos.length
    ? armarPedido(nuevos, platos, referencia, notaGeneral).items
    : [];
  let n = 0;
  let totalCentavos = 0;
  const items = lineas.map((l) => {
    let item: PedidoEditado['items'][number];
    if (!l.itemId) {
      item = base[n++];
    } else {
      const actual = porItem.get(l.itemId);
      if (!actual)
        throw new NotFoundError(`El item ${l.itemId} no es de este pedido`);
      if (usados.has(l.itemId))
        throw new InvalidInputError(`El item ${l.itemId} viene repetido`);
      if (actual.platoId !== null && actual.platoId !== l.platoId)
        throw new InvalidInputError(
          `El item ${l.itemId} es de otro plato: para cambiarlo, quítalo y agrega uno nuevo`,
        );
      usados.add(l.itemId);
      item = {
        id: actual.id,
        platoId: actual.platoId,
        nombrePlato: actual.nombrePlato,
        precioUsd: actual.precioUsd,
        cantidad: l.cantidad,
        nota: l.nota.trim(),
      };
    }
    totalCentavos += aCentavos(item.precioUsd) * item.cantidad;
    return item;
  });
  return {
    ...encabezado(referencia, notaGeneral),
    totalUsd: deCentavos(totalCentavos),
    items,
  };
}
