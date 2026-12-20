import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import type { CierreVista, PagoCobrado, ResumenCierre } from '../domain/cierre';

export interface JornadaActual {
  id: string;
  numero: number;
  abiertaEl: Date;
  /** Pedidos tomados (último correlativo asignado). */
  ultimoNumero: number;
  /** Resumen del día por estado (data-model.md). */
  porEstado: { estado: string; cantidad: number; totalUsd: number }[];
}

/** Pasos del cierre en UNA transacción, con la jornada bloqueada (FOR UPDATE). */
export interface CierreTx {
  bloquearJornadaAbierta(): Promise<{ id: string; numero: number } | null>;
  contarPendientes(jornadaId: string): Promise<number>;
  /** Pedidos tomados en la jornada (cualquier estado): 0 = sin movimientos. */
  contarPedidos(jornadaId: string): Promise<number>;
  /** Último cierre registrado, para la idempotencia del reintento. */
  ultimoCierre(): Promise<{ id: string; cerradaEl: Date } | null>;
  pagosCobrados(jornadaId: string): Promise<PagoCobrado[]>;
  cerrar(
    jornadaId: string,
    usuarioId: string,
    resumen: ResumenCierre,
  ): Promise<void>;
  abrir(numero: number): Promise<void>;
}

export abstract class JornadasRepository {
  abstract transaccionCierre<T>(fn: (tx: CierreTx) => Promise<T>): Promise<T>;
  abstract actual(): Promise<JornadaActual | null>;
  abstract obtenerCierre(id: string): Promise<CierreVista | null>;
  abstract cierres(page: PageRequest): Promise<Paginated<CierreVista>>;
}
