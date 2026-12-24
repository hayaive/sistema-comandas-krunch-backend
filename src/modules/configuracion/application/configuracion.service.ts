import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env.validation';
import {
  ForbiddenError,
  InvalidInputError,
} from '../../../shared/domain/errors';
import { definidos } from '../../../shared/domain/objects';
import {
  carteleraConPerfiles,
  type Cartelera,
  type ConfigNegocio,
  fundirPerfiles,
  type GuardarCarteleraInput,
  type InventarioSistema,
  normalizarPerfiles,
  PERFILES_TV,
  type PerfilTvId,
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

  /**
   * Guarda la cartelera fundiendo lo recibido sobre lo actual: la raíz de
   * compatibilidad apunta a tv1, `perfiles` puede traer tv1 y/o tv2 (manda
   * sobre la raíz si ambos vienen) y lo no enviado conserva su valor.
   */
  async guardarCartelera(entrada: GuardarCarteleraInput): Promise<Cartelera> {
    const actual = await this.repo.cartelera();
    const perfiles = fundirPerfiles(
      normalizarPerfiles(actual.perfiles, actual),
      entrada.perfiles,
      definidos({
        plantilla: entrada.plantilla,
        titulo: entrada.titulo,
        mostrarPrecios: entrada.mostrarPrecios,
        incluirPedidosListos: entrada.incluirPedidosListos,
        segundosPorPantalla: entrada.segundosPorPantalla,
      }),
    );
    const cartelera = carteleraConPerfiles(
      entrada.tvActiva,
      perfiles,
      entrada.secciones,
    );
    await this.repo.guardarCartelera(
      cartelera,
      validarSecciones(cartelera.secciones),
    );
    return this.repo.cartelera();
  }

  /**
   * Vista pública de la TV del local (sin login). `perfil` elige la
   * pantalla (tv1|tv2); sin parámetro, tv1. Las secciones son compartidas;
   * plantilla/título/precios/pedidos/rotación salen del perfil elegido.
   */
  async vistaTv(perfilId?: string): Promise<VistaTv> {
    if (
      perfilId !== undefined &&
      !(PERFILES_TV as readonly string[]).includes(perfilId)
    )
      throw new InvalidInputError(
        `Perfil TV desconocido: ${perfilId} (usa tv1 o tv2)`,
        { perfil: perfilId },
      );
    const id = (perfilId ?? 'tv1') as PerfilTvId;
    const [negocio, cartelera] = await Promise.all([
      this.repo.negocio(),
      this.repo.cartelera(),
    ]);
    const perfil = normalizarPerfiles(cartelera.perfiles, cartelera).find(
      (p) => p.id === id,
    )!;
    if (!cartelera.tvActiva)
      return { activa: false, nombreNegocio: negocio.nombreNegocio, perfil };

    const [secciones, tasa, vivos] = await Promise.all([
      this.repo.seccionesConPlatos(),
      perfil.mostrarPrecios ? this.repo.tasaVigente() : Promise.resolve(null),
      perfil.incluirPedidosListos
        ? this.repo.pedidosVivos()
        : Promise.resolve(null),
    ]);
    return {
      activa: true,
      nombreNegocio: negocio.nombreNegocio,
      perfil,
      plantilla: perfil.plantilla,
      titulo: perfil.titulo,
      mostrarPrecios: perfil.mostrarPrecios,
      segundosPorPantalla: perfil.segundosPorPantalla,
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
