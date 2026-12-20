import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env.validation';
import { ForbiddenError } from '../../../shared/domain/errors';
import {
  type Cartelera,
  type ConfigNegocio,
  type InventarioSistema,
  type ResultadoLimpieza,
  type ResultadoReinicio,
  validarSecciones,
  type VistaTv,
} from '../domain/configuracion';
import { ConfiguracionRepository } from './configuracion.repository';

@Injectable()
export class ConfiguracionService {
  private readonly logger = new Logger('ReinicioDatos');

  constructor(
    private readonly repo: ConfiguracionRepository,
    @Optional()
    private readonly config?: ConfigService<Env, true>,
  ) {}

  /**
   * Borra platos, ventas y cierres de prueba; deja categorías y el resto.
   * REACTIVADO TEMPORALMENTE (2026-12-20, orden de Elis): el sistema aún
   * está en pruebas y toca la limpieza completa sin tocar el VPS, así que
   * la guarda queda activada por defecto (solo ALLOW_DATA_RESET=false la
   * apaga). Siguen exigidos permiso `usuarios`, confirmación escrita y
   * auditoría en log. TRAS LA LIMPIEZA se revierte con otro PR a la guarda
   * dura de la auditoría (deshabilitado por defecto).
   */
  async reiniciarDatosPrueba(usuarioId: string): Promise<ResultadoReinicio> {
    const habilitado =
      this.config?.get('ALLOW_DATA_RESET', { infer: true }) !== 'false';
    if (!habilitado) {
      this.logger.warn(
        `Reinicio de datos RECHAZADO (ALLOW_DATA_RESET=false); usuario=${usuarioId}`,
      );
      throw new ForbiddenError(
        'El reinicio de datos está deshabilitado en este servidor (ALLOW_DATA_RESET). ' +
          'Para usarlo hay que habilitarlo a propósito en el entorno y volver a intentarlo.',
      );
    }
    this.logger.warn(
      `Reinicio de datos EJECUTÁNDOSE a petición del usuario=${usuarioId}`,
    );
    const resultado = await this.repo.reiniciarDatosPrueba();
    this.logger.warn(
      `Reinicio de datos COMPLETADO por usuario=${usuarioId}: ` +
        `pagos=${resultado.pagos} pedidos=${resultado.pedidos} ` +
        `jornadas=${resultado.jornadas} platos=${resultado.platos}`,
    );
    return resultado;
  }

  inventario(): Promise<InventarioSistema> {
    return this.repo.inventario();
  }
  respaldo(): Promise<Record<string, unknown>> {
    return this.repo.respaldo();
  }
  async limpiarPruebas(usuarioId: string): Promise<ResultadoLimpieza> {
    const habilitado =
      this.config?.get('ALLOW_DATA_RESET', { infer: true }) !== 'false';
    if (!habilitado) {
      this.logger.warn(
        `Limpieza de pruebas RECHAZADA (ALLOW_DATA_RESET=false); usuario=${usuarioId}`,
      );
      throw new ForbiddenError(
        'La limpieza de pruebas está deshabilitada en este servidor (ALLOW_DATA_RESET).',
      );
    }
    this.logger.warn(
      `Limpieza de pruebas EJECUTÁNDOSE a petición del usuario=${usuarioId}`,
    );
    const r = await this.repo.limpiarPruebas();
    this.logger.warn(
      `Limpieza de pruebas COMPLETADA por usuario=${usuarioId}: pedidos=${r.pedidos} pagos=${r.pagos} jornadas=${r.jornadas} usuarios=${r.usuarios}`,
    );
    return r;
  }

  negocio(): Promise<ConfigNegocio> {
    return this.repo.negocio();
  }

  actualizarNegocio(
    cambios: Partial<Omit<ConfigNegocio, 'zonaHoraria'>>,
  ): Promise<ConfigNegocio> {
    return this.repo.actualizarNegocio(cambios);
  }

  cartelera(): Promise<Cartelera> {
    return this.repo.cartelera();
  }

  async guardarCartelera(cartelera: Cartelera): Promise<Cartelera> {
    await this.repo.guardarCartelera(
      cartelera,
      validarSecciones(cartelera.secciones),
    );
    return this.repo.cartelera();
  }

  /** Vista pública de la TV del local (sin login). */
  async vistaTv(): Promise<VistaTv> {
    const [negocio, cartelera] = await Promise.all([
      this.repo.negocio(),
      this.repo.cartelera(),
    ]);
    if (!cartelera.tvActiva)
      return { activa: false, nombreNegocio: negocio.nombreNegocio };

    const [secciones, tasa, vivos] = await Promise.all([
      this.repo.seccionesConPlatos(),
      cartelera.mostrarPrecios
        ? this.repo.tasaVigente()
        : Promise.resolve(null),
      cartelera.incluirPedidosListos
        ? this.repo.pedidosVivos()
        : Promise.resolve(null),
    ]);
    return {
      activa: true,
      nombreNegocio: negocio.nombreNegocio,
      plantilla: cartelera.plantilla,
      titulo: cartelera.titulo,
      mostrarPrecios: cartelera.mostrarPrecios,
      segundosPorPantalla: cartelera.segundosPorPantalla,
      tasaBcv: tasa,
      secciones,
      pedidos: vivos && {
        enCocina: vivos
          .filter((p) => p.estado === 'cocina')
          .map((p) => p.numeroDia),
        listos: vivos
          .filter((p) => p.estado === 'cobrar')
          .map((p) => p.numeroDia),
      },
    };
  }
}
