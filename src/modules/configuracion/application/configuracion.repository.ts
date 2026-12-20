import type {
  Cartelera,
  ConfigNegocio,
  PlatoTv,
  ResultadoLimpieza,
  ResultadoReinicio,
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
  /**
   * Reinicio de datos de prueba: borra platos, pedidos, pagos y jornadas
   * (cierres) en una transacción. Conserva categorías, usuarios, roles,
   * métodos de pago, configuración, cartelera (secciones) y tasa.
   */
  abstract reiniciarDatosPrueba(): Promise<ResultadoReinicio>;
  abstract inventario(): Promise<Record<string, number>>;
  abstract respaldo(): Promise<Record<string, unknown>>;
  abstract limpiarPruebas(usuarioId: string): Promise<ResultadoLimpieza>;
}
