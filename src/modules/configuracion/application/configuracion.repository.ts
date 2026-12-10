import type {
  Cartelera,
  ConfigNegocio,
  PlatoTv,
} from '../domain/configuracion';

export abstract class ConfiguracionRepository {
  abstract negocio(): Promise<ConfigNegocio>;
  abstract actualizarNegocio(
    cambios: Partial<Omit<ConfigNegocio, 'zonaHoraria'>>,
  ): Promise<ConfigNegocio>;
  abstract cartelera(): Promise<Cartelera>;
  /**
   * Reemplaza la cartelera completa en una transacción y sincroniza `platos.en_tv`
   * con los platos que quedan en alguna sección.
   */
  abstract guardarCartelera(
    cartelera: Cartelera,
    platosEnTv: string[],
  ): Promise<void>;
  abstract seccionesConPlatos(): Promise<
    { id: string; titulo: string; platos: PlatoTv[] }[]
  >;
  abstract tasaVigente(): Promise<number | null>;
  abstract pedidosVivos(): Promise<
    { numeroDia: number; estado: 'cocina' | 'cobrar' }[]
  >;
}
