import type { SesionVista } from '../domain/sesion';

export abstract class SesionesRepository {
  abstract existeUsuario(usuarioId: string): Promise<boolean>;
  abstract ultima(usuarioId: string): Promise<SesionVista | null>;
  /** Completa los extremos que falten: hasta = hoy (hora local), desde = hasta − 29 días. */
  abstract resolverRango(
    desde?: string,
    hasta?: string,
  ): Promise<{ desde: string; hasta: string }>;
  abstract contarPorDia(
    usuarioId: string,
    desde: string,
    hasta: string,
  ): Promise<{ dia: string; sesiones: number }[]>;
}
