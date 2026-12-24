import {
  ConflictError,
  InvalidInputError,
  NotFoundError,
} from '../../../shared/domain/errors';
import {
  aCentavos,
  bsAUsd,
  deCentavos,
  usdABs,
} from '../../../shared/domain/money';

export type MonedaPrecio = 'usd' | 'bs';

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
  /** Monto en su moneda. */
  precioUsd: number;
  moneda: MonedaPrecio;
  disponible: boolean;
  /** Stock opcional: null = sin control; 0 = agotado. */
  stockCantidad: number | null;
}

/** 409 de stock insuficiente (mismo texto en el chequeo previo y en la transacción). */
export function errorStockInsuficiente(
  platoId: string,
  nombre: string,
  stockCantidad: number,
  solicitado: number,
): ConflictError {
  return new ConflictError(
    `Stock insuficiente de «${nombre}»: quedan ${stockCantidad} y se pidieron ${solicitado}`,
    { platoId, stockCantidad, solicitado },
  );
}

/** Item con la copia del nombre y el precio al momento de vender (§9). */
export interface ItemNuevo {
  platoId: string;
  nombrePlato: string;
  /** Moneda en que se fijó el precio del plato al vender. */
  moneda: MonedaPrecio;
  /** Precio en su moneda (snapshot). */
  precio: number;
  /** Equivalente en $ con la tasa del pedido (snapshot). */
  precioUsd: number;
  /** Equivalente en Bs con la tasa del pedido; null si no había tasa. */
  precioBs: number | null;
  cantidad: number;
  nota: string;
}

export interface PedidoNuevo {
  tipo: TipoPedido;
  referencia: string;
  notaGeneral: string;
  totalUsd: number;
  /** Total en Bs con la tasa del pedido; null si no había tasa registrada. */
  totalBs: number | null;
  /** Tasa vigente al crear/editar el pedido (snapshot para el histórico). */
  tasaBcv: number | null;
  items: ItemNuevo[];
}

export interface PagoEnPedido {
  id: string;
  metodo: string;
  moneda: 'usd' | 'bs';
  montoUsd: number;
  montoBs: number | null;
  tasaBcv: number;
  vueltoUsd: number;
  vueltoBs: number | null;
  creadoEl: string;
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
  totalBs: number | null;
  tasaBcv: number | null;
  creadoEl: Date;
  listoEl: Date | null;
  cobradoEl: Date | null;
  anuladoEl: Date | null;
  motivoAnulacion: string | null;
  tomadoPor: { id: string; nombre: string };
  anuladoPor: { id: string; nombre: string } | null;
  editadoEn: Date | null;
  editadoPor: { id: string; nombre: string } | null;
  /** Primera parte del cobro (compatibilidad); todas las partes en `pagos`. */
  pago: PagoEnPedido | null;
  /** Todas las partes del cobro (mixto = varias); [] sin cobrar. */
  pagos: PagoEnPedido[];
  items: (ItemNuevo & { id: string; platoId: string | null })[];
}

/**
 * Totales de una línea en ambas monedas, coherentes por cantidad: la
 * moneda ancla manda exacta (3 × Bs 1.000 = Bs 3.000) y la otra se
 * convierte sobre el TOTAL de la línea, no sumando el unitario redondeado
 * (3 × $1,06 = $3,18 descuadraba contra Bs 3.000 / 939 = $3,19: vuelto
 * fantasma de un centavo o rechazo al cobrar en Bs).
 */
export function totalesLinea(
  moneda: MonedaPrecio,
  precio: number,
  precioUsd: number,
  precioBs: number | null,
  cantidad: number,
  tasaBcv: number | null,
): { usdCentavos: number; bsCentavos: number | null } {
  if (moneda === 'bs') {
    const bsCentavos = aCentavos(precio) * cantidad;
    return {
      bsCentavos,
      usdCentavos:
        tasaBcv !== null && tasaBcv > 0
          ? aCentavos(bsAUsd(deCentavos(bsCentavos), tasaBcv))
          : aCentavos(precioUsd) * cantidad,
    };
  }
  const usdCentavos = aCentavos(precioUsd) * cantidad;
  return {
    usdCentavos,
    bsCentavos:
      tasaBcv !== null && tasaBcv > 0
        ? aCentavos(usdABs(deCentavos(usdCentavos), tasaBcv))
        : precioBs === null
          ? null
          : aCentavos(precioBs) * cantidad,
  };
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
  tasaBcv: number | null = null,
): PedidoNuevo {
  if (lineas.length === 0)
    throw new InvalidInputError('El pedido no tiene platos');
  const porId = new Map(platos.map((p) => [p.id, p]));
  /* Chequeo previo de stock con las líneas del mismo plato sumadas; el
     descuento atómico de la transacción es la red contra carreras. */
  const pedidosPorPlato = new Map<string, number>();
  for (const l of lineas)
    pedidosPorPlato.set(
      l.platoId,
      (pedidosPorPlato.get(l.platoId) ?? 0) + l.cantidad,
    );
  for (const [platoId, cantidad] of pedidosPorPlato) {
    const plato = porId.get(platoId);
    if (
      plato &&
      plato.disponible &&
      plato.stockCantidad !== null &&
      cantidad > plato.stockCantidad
    )
      throw errorStockInsuficiente(
        plato.id,
        plato.nombre,
        plato.stockCantidad,
        cantidad,
      );
  }
  let totalCentavos = 0;
  let totalBsCentavos = 0;
  const items = lineas.map((l): ItemNuevo => {
    const plato = porId.get(l.platoId);
    if (!plato) throw new NotFoundError(`El plato ${l.platoId} no existe`);
    if (!plato.disponible)
      throw new ConflictError(`«${plato.nombre}» no está disponible`);
    const eq = equivalentes(
      plato.precioUsd,
      plato.moneda,
      tasaBcv,
      plato.nombre,
    );
    const linea = totalesLinea(
      plato.moneda,
      plato.precioUsd,
      eq.precioUsd,
      eq.precioBs,
      l.cantidad,
      tasaBcv,
    );
    totalCentavos += linea.usdCentavos;
    if (linea.bsCentavos !== null) totalBsCentavos += linea.bsCentavos;
    return {
      platoId: plato.id,
      nombrePlato: plato.nombre,
      moneda: plato.moneda,
      precio: plato.precioUsd,
      precioUsd: eq.precioUsd,
      precioBs: eq.precioBs,
      cantidad: l.cantidad,
      nota: l.nota.trim(),
    };
  });
  return {
    ...encabezado(referencia, notaGeneral),
    totalUsd: deCentavos(totalCentavos),
    totalBs: tasaBcv === null ? null : deCentavos(totalBsCentavos),
    tasaBcv,
    items,
  };
}

/**
 * Equivalentes de un precio según su moneda y la tasa del momento:
 * plato Bs 1.000 fijo a tasa 939 = $1.06; plato $1 fijo a tasa 939 = Bs 939.
 * Sin tasa, un plato en Bs no se puede vender (no hay equivalente en $).
 */
export function equivalentes(
  precio: number,
  moneda: MonedaPrecio,
  tasaBcv: number | null,
  nombrePlato = 'El plato',
): { precioUsd: number; precioBs: number | null } {
  if (moneda === 'bs') {
    if (tasaBcv === null || tasaBcv <= 0)
      throw new ConflictError(
        `«${nombrePlato}» tiene precio en bolívares y no hay tasa BCV registrada para convertirlo`,
      );
    const precioUsd = bsAUsd(precio, tasaBcv);
    if (precio > 0 && precioUsd <= 0)
      throw new InvalidInputError(
        `«${nombrePlato}» cuesta Bs ${precio} y con la tasa ${tasaBcv} redondea a $0.00: ` +
          'sube su precio en Bs para que equivalga al menos a $0.01',
      );
    return { precioUsd, precioBs: precio };
  }
  return {
    precioUsd: precio,
    precioBs: tasaBcv === null ? null : usdABs(precio, tasaBcv),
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

/* Solo En cocina (Elis 2026-12-24): ya en Por cobrar no se edita. */
export const ESTADOS_EDITABLES: readonly EstadoPedido[] = ['cocina'];

/** Línea del PATCH: con itemId edita un item existente; sin itemId, agrega uno. */
export interface LineaEdicion extends LineaPedido {
  itemId?: string;
}

export interface ItemActual {
  id: string;
  platoId: string | null;
  nombrePlato: string;
  moneda: MonedaPrecio;
  precio: number;
  precioUsd: number;
  precioBs: number | null;
  /** Cantidad actual: la edición mueve el stock por la diferencia neta. */
  cantidad: number;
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
  tasaBcv: number | null = null,
  tasaOriginal: number | null = null,
): PedidoEditado {
  if (!ESTADOS_EDITABLES.includes(estado)) {
    throw new ConflictError(
      `No se puede editar: el pedido está en «${estado}» y solo se edita en «cocina»`,
      { estado },
    );
  }
  if (lineas.length === 0)
    throw new InvalidInputError('El pedido no tiene platos');
  const porItem = new Map(actuales.map((i) => [i.id, i]));
  const usados = new Set<string>();
  const nuevos = lineas.filter((l) => !l.itemId);
  /* Sin chequeo previo de stock en las líneas nuevas: manda la diferencia
     neta del pedido completo (quitar 2 y agregar 3 del mismo plato solo
     descuenta 1), y esa la aplica atómica la transacción. */
  const base = nuevos.length
    ? armarPedido(
        nuevos,
        platos.map((p) => ({ ...p, stockCantidad: null })),
        referencia,
        notaGeneral,
        tasaBcv,
      ).items
    : [];
  /* Tasa snapshot para completar el precioBs de items que no lo traen
     (vendidos antes de guardar equivalentes): la del pedido original y,
     si no la hay, la vigente. Sin tasa no se inventa: totalBs queda null. */
  const tasaSnapshot = tasaOriginal ?? tasaBcv;
  const platoPorId = new Map(platos.map((p) => [p.id, p]));
  let n = 0;
  let totalCentavos = 0;
  let totalBsCentavos = 0;
  let bsCompleto = true;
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
      /* Subir la cantidad exige plato vivo y disponible: si se borró
         (platoId null o ya no está) o se desactivó, no se vende más de
         él editando un pedido vivo. Mantener/bajar sí se puede. */
      if (l.cantidad > actual.cantidad) {
        const plato =
          actual.platoId !== null ? platoPorId.get(actual.platoId) : undefined;
        if (!plato || !plato.disponible)
          throw new ConflictError(
            `«${actual.nombrePlato}» ya no está disponible: no se puede subir su cantidad en este pedido`,
            { platoId: actual.platoId },
          );
      }
      item = {
        id: actual.id,
        platoId: actual.platoId,
        nombrePlato: actual.nombrePlato,
        moneda: actual.moneda,
        precio: actual.precio,
        precioUsd: actual.precioUsd,
        /* Sin precioBs guardado se recalcula con la tasa snapshot del
           pedido (plato en Bs: su propio precio; plato en $: equivalente). */
        precioBs:
          actual.precioBs ??
          (actual.moneda === 'bs'
            ? actual.precio
            : tasaSnapshot === null
              ? null
              : usdABs(actual.precioUsd, tasaSnapshot)),
        cantidad: l.cantidad,
        nota: l.nota.trim(),
      };
    }
    /* Tasa de la línea: los items nuevos convierten con la vigente; los
       existentes conservan la snapshot del pedido original. */
    const linea = totalesLinea(
      item.moneda,
      item.precio,
      item.precioUsd,
      item.precioBs,
      item.cantidad,
      l.itemId ? tasaSnapshot : tasaBcv,
    );
    totalCentavos += linea.usdCentavos;
    if (linea.bsCentavos !== null) totalBsCentavos += linea.bsCentavos;
    else bsCompleto = false;
    return item;
  });
  return {
    ...encabezado(referencia, notaGeneral),
    totalUsd: deCentavos(totalCentavos),
    /* Completo o null: nunca un totalBs parcial que suma solo algunos items. */
    totalBs: bsCompleto ? deCentavos(totalBsCentavos) : null,
    // Con items nuevos manda la tasa de hoy; sin ellos se conserva la original.
    tasaBcv: nuevos.length ? tasaBcv : (tasaOriginal ?? tasaBcv),
    items,
  };
}
