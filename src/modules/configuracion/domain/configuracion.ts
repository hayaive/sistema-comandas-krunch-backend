import { InvalidInputError } from '../../../shared/domain/errors';

/* Elegidas por Elis 2026-12-24: grid, heroe, menu (pizarra), burbujas.
   destacado/foto quedan aceptadas por compatibilidad con perfiles guardados. */
export const PLANTILLAS = [
  'grid',
  'heroe',
  'menu',
  'burbujas',
  'destacado',
  'foto',
] as const;
export type Plantilla = (typeof PLANTILLAS)[number];
export const ANCHOS_TICKET = [58, 80] as const;
export type AnchoTicket = (typeof ANCHOS_TICKET)[number];

/** Dos pantallas físicas del local; cada una elige su perfil con ?perfil=. */
export const PERFILES_TV = ['tv1', 'tv2'] as const;
export type PerfilTvId = (typeof PERFILES_TV)[number];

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

/** Ajustes de una pantalla TV; cada perfil elige qué secciones muestra. */
export interface PerfilTv {
  id: PerfilTvId;
  nombre: string;
  plantilla: Plantilla;
  titulo: string;
  mostrarPrecios: boolean;
  incluirPedidosListos: boolean;
  /** Rotación de pantallas: mínimo 3 s (menos es ilegible). */
  segundosPorPantalla: number;
  /**
   * Secciones que muestra ESTA pantalla (ej. tv1 comidas, tv2 bebidas).
   * null = sin selección, muestra TODAS; [] = ninguna, explícito (desmarcar
   * la última NO invierte a todas); [ids] = solo esas. Los ids de sección
   * son estables entre guardados.
   */
  seccionIds: string[] | null;
}

export interface Cartelera {
  tvActiva: boolean;
  /* Raíz = espejo de compatibilidad del perfil tv1 (clientes anteriores a
     los perfiles leen/escriben estos campos; tv1 manda). */
  plantilla: Plantilla;
  titulo: string;
  mostrarPrecios: boolean;
  incluirPedidosListos: boolean;
  segundosPorPantalla: number;
  perfiles: PerfilTv[];
  secciones: SeccionCartelera[];
}

/**
 * Entrada de PUT /cartelera: la raíz (compatibilidad, apunta a tv1) y/o
 * `perfiles` son opcionales; lo que no viene conserva su valor actual.
 */
export interface GuardarCarteleraInput {
  tvActiva: boolean;
  plantilla?: Plantilla;
  titulo?: string;
  mostrarPrecios?: boolean;
  incluirPedidosListos?: boolean;
  segundosPorPantalla?: number;
  perfiles?: Array<
    Omit<PerfilTv, 'seccionIds'> & { seccionIds?: string[] | null }
  >;
  /* seccionIds ausente en un perfil = conserva su selección; null = todas; [] = ninguna. */
  secciones: SeccionCartelera[];
}

type AjustesTv = Pick<
  PerfilTv,
  | 'plantilla'
  | 'titulo'
  | 'mostrarPrecios'
  | 'incluirPedidosListos'
  | 'segundosPorPantalla'
>;

const ajustesRaiz = (c: AjustesTv): AjustesTv => ({
  plantilla: c.plantilla,
  titulo: c.titulo,
  mostrarPrecios: c.mostrarPrecios,
  incluirPedidosListos: c.incluirPedidosListos,
  segundosPorPantalla: c.segundosPorPantalla,
});

/**
 * Perfiles por defecto a partir de los ajustes raíz actuales: tv1 conserva
 * tal cual la cartelera de siempre (plantilla `grid` en una base nueva) y
 * tv2 nace como menú (`menu`) con el resto de ajustes copiados.
 */
export function perfilesPorDefecto(raiz: AjustesTv): PerfilTv[] {
  /* ajustesRaiz recorta campos ajenos si llega la cartelera completa. */
  const ajustes = ajustesRaiz(raiz);
  return [
    { id: 'tv1', nombre: 'TV 1', ...ajustes, seccionIds: null },
    {
      id: 'tv2',
      nombre: 'TV 2',
      ...ajustes,
      plantilla: 'menu',
      seccionIds: null,
    },
  ];
}

const esPlantilla = (v: unknown): v is Plantilla =>
  typeof v === 'string' && (PLANTILLAS as readonly string[]).includes(v);

/**
 * Lee los perfiles guardados (jsonb) sin confiar en su forma: descarta lo
 * inválido, completa lo que falte con los valores por defecto y deja tv1
 * espejando la raíz (la raíz es la fuente de compatibilidad de tv1).
 * Siempre devuelve [tv1, tv2] en ese orden.
 */
export function normalizarPerfiles(
  guardados: unknown,
  raiz: AjustesTv,
): PerfilTv[] {
  const porDefecto = perfilesPorDefecto(raiz);
  const lista: unknown[] = Array.isArray(guardados) ? guardados : [];
  return porDefecto
    .map((defecto) => {
      const crudo = lista.find(
        (p): p is Record<string, unknown> =>
          typeof p === 'object' &&
          p !== null &&
          (p as Record<string, unknown>).id === defecto.id,
      );
      if (!crudo) return defecto;
      const segundos = crudo.segundosPorPantalla;
      return {
        id: defecto.id,
        nombre:
          typeof crudo.nombre === 'string' && crudo.nombre.trim()
            ? crudo.nombre.trim().slice(0, 60)
            : defecto.nombre,
        plantilla: esPlantilla(crudo.plantilla)
          ? crudo.plantilla
          : defecto.plantilla,
        titulo:
          typeof crudo.titulo === 'string'
            ? crudo.titulo.slice(0, 80)
            : defecto.titulo,
        mostrarPrecios:
          typeof crudo.mostrarPrecios === 'boolean'
            ? crudo.mostrarPrecios
            : defecto.mostrarPrecios,
        incluirPedidosListos:
          typeof crudo.incluirPedidosListos === 'boolean'
            ? crudo.incluirPedidosListos
            : defecto.incluirPedidosListos,
        segundosPorPantalla:
          typeof segundos === 'number' &&
          Number.isInteger(segundos) &&
          segundos >= 3 &&
          segundos <= 120
            ? segundos
            : defecto.segundosPorPantalla,
        /* Legado: [] guardado antes de distinguir significaba «todas» y
           pasa a null; [] solo es «ninguna» si el guardado nuevo lo marcó
           con seleccionExplicita (ver repositorio). null/ausente = todas. */
        seccionIds: Array.isArray(crudo.seccionIds)
          ? crudo.seccionIds.length === 0 && crudo.seleccionExplicita !== true
            ? null
            : [
                ...new Set(
                  crudo.seccionIds.filter(
                    (x): x is string => typeof x === 'string' && x.length > 0,
                  ),
                ),
              ].slice(0, 30)
          : null,
      };
    })
    .map((perfil) =>
      /* tv1 espeja la raíz: si un cliente viejo cambió la raíz, manda ella. */
      perfil.id === 'tv1' ? { ...perfil, ...ajustesRaiz(raiz) } : perfil,
    );
}

/**
 * Valida los perfiles que llegan en un PUT y los funde sobre los actuales:
 * un perfil no enviado conserva su valor; ids repetidos o desconocidos y
 * segundosPorPantalla < 3 se rechazan (el DTO ya valida la forma; esto es
 * la red del dominio).
 */
export function fundirPerfiles(
  actuales: PerfilTv[],
  entrantes:
    | Array<Omit<PerfilTv, 'seccionIds'> & { seccionIds?: string[] | null }>
    | undefined,
  raizEntrante: Partial<AjustesTv>,
): PerfilTv[] {
  const porId = new Map(actuales.map((p) => [p.id, { ...p }]));
  /* Primero la raíz de compatibilidad sobre tv1; si también vienen
     perfiles, estos mandan (son el dato nuevo y más específico). */
  Object.assign(porId.get('tv1')!, raizEntrante);
  if (entrantes) {
    const vistos = new Set<string>();
    for (const p of entrantes) {
      if (!(PERFILES_TV as readonly string[]).includes(p.id))
        throw new InvalidInputError(`Perfil TV desconocido: ${p.id}`, {
          perfil: p.id,
        });
      if (vistos.has(p.id))
        throw new InvalidInputError(`El perfil ${p.id} viene repetido`, {
          perfil: p.id,
        });
      vistos.add(p.id);
      porId.set(p.id, {
        ...p,
        nombre: p.nombre.trim(),
        /* Ausente = conserva la selección; null = todas; [] = ninguna. */
        seccionIds:
          p.seccionIds === undefined
            ? porId.get(p.id)!.seccionIds
            : p.seccionIds === null
              ? null
              : [...new Set(p.seccionIds)],
      });
    }
  }
  const perfiles = PERFILES_TV.map((id) => porId.get(id)!);
  for (const p of perfiles) {
    if (!esPlantilla(p.plantilla))
      throw new InvalidInputError(
        `La plantilla del perfil ${p.id} no es válida`,
        { perfil: p.id },
      );
    if (
      !Number.isInteger(p.segundosPorPantalla) ||
      p.segundosPorPantalla < 3 ||
      p.segundosPorPantalla > 120
    )
      throw new InvalidInputError(
        `segundosPorPantalla del perfil ${p.id} debe estar entre 3 y 120`,
        { perfil: p.id, segundosPorPantalla: p.segundosPorPantalla },
      );
    if (!p.nombre.trim())
      throw new InvalidInputError(`El perfil ${p.id} necesita un nombre`, {
        perfil: p.id,
      });
    if (
      p.seccionIds !== null &&
      (!Array.isArray(p.seccionIds) ||
        p.seccionIds.length > 30 ||
        p.seccionIds.some((x) => typeof x !== 'string' || !x))
    )
      throw new InvalidInputError(
        `seccionIds del perfil ${p.id} no es válido`,
        { perfil: p.id },
      );
  }
  return perfiles;
}

/** Cartelera completa a partir de los perfiles ya resueltos (raíz = tv1). */
export function carteleraConPerfiles(
  tvActiva: boolean,
  perfiles: PerfilTv[],
  secciones: SeccionCartelera[],
): Cartelera {
  const tv1 = perfiles.find((p) => p.id === 'tv1')!;
  return { tvActiva, ...ajustesRaiz(tv1), perfiles, secciones };
}

export interface PlatoTv {
  id: string;
  nombre: string;
  /** Monto en su moneda + moneda; precioUsd es alias de compatibilidad. */
  precio: number;
  moneda: 'usd' | 'bs';
  precioUsd: number;
  fotoUrl: string;
  /** Efectiva en TV: interruptor manual y stock (stock 0 = no disponible). */
  disponible: boolean;
  /** null = sin control de stock. */
  stockCantidad: number | null;
  agotadoPorStock: boolean;
}

export type VistaTv =
  | { activa: false; nombreNegocio: string; perfil: PerfilTv }
  | {
      activa: true;
      nombreNegocio: string;
      /** Perfil elegido (?perfil=tv1|tv2; sin parámetro, tv1). */
      perfil: PerfilTv;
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
  stockMovimientos: number;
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
