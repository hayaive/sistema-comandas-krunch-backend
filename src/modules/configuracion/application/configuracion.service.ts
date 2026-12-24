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
   * Guarda dura (auditoría 2026-12-24): deshabilitado por defecto en todo
   * entorno; solo ALLOW_DATA_RESET=true exacto lo habilita. Siguen
   * exigidos permiso `usuarios`, confirmación escrita y auditoría en log.
   */
  async reiniciarDatosPrueba(usuarioId: string): Promise<ResultadoReinicio> {
    const habilitado =
      this.config?.get('ALLOW_DATA_RESET', { infer: true }) === 'true';
    if (!habilitado) {
      this.logger.warn(
        `Reinicio de datos RECHAZADO (ALLOW_DATA_RESET no es true); usuario=${usuarioId}`,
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
      this.config?.get('ALLOW_DATA_RESET', { infer: true }) === 'true';
    if (!habilitado) {
      this.logger.warn(
        `Limpieza de pruebas RECHAZADA (ALLOW_DATA_RESET no es true); usuario=${usuarioId}`,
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
      actual.perfiles,
      entrada.perfiles,
      definidos({
        plantilla: entrada.plantilla,
        titulo: entrada.titulo,
        mostrarPrecios: entrada.mostrarPrecios,
        incluirPedidosListos: entrada.incluirPedidosListos,
        segundosPorPantalla: entrada.segundosPorPantalla,
      }),
    );
    /* Ids estables aunque el cliente no los mande: una sección sin id
       hereda el de la actual con el mismo título (o, si renombró, el de
       su misma posición), para que la selección por perfil no se pierda
       en silencio al guardar. Ids explícitos repetidos se rechazan. */
    const secciones = resolverIdsSecciones(actual.secciones, entrada.secciones);
    entrada = { ...entrada, secciones };
    /* Poda de secciones borradas: la selección queda en [] (ninguna),
       nunca se invierte a «todas». null (todas) no se toca. */
    const idsEntrada = new Set(secciones.map((sec) => sec.id));
    for (const p of perfiles)
      if (p.seccionIds !== null)
        p.seccionIds = p.seccionIds.filter((id) => idsEntrada.has(id));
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
   * pantalla (tv1|tv2); sin parámetro, tv1. Plantilla/título/precios/
   * pedidos/rotación y las secciones mostradas salen del perfil elegido
   * (seccionIds null = todas; [] = ninguna).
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
    const perfil = cartelera.perfiles.find((p) => p.id === id)!;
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
      secciones: filtrarSecciones(secciones, perfil.seccionIds),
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

/**
 * Secciones de un perfil: null = todas (sin selección), [] = ninguna
 * (explícito) y [ids] = solo esas que existan. Sin fallback a «todas»:
 * una selección huérfana muestra ninguna, no invierte la pantalla.
 */
function filtrarSecciones<T extends { id: string }>(
  secciones: T[],
  seccionIds: string[] | null,
): T[] {
  if (seccionIds === null) return secciones;
  return secciones.filter((sec) => seccionIds.includes(sec.id));
}

/** Asigna ids estables a las secciones entrantes que no traen id. */
function resolverIdsSecciones(
  actuales: { id?: string; titulo: string }[],
  entrantes: { id?: string; titulo: string; platoIds: string[] }[],
): { id?: string; titulo: string; platoIds: string[] }[] {
  const usados = new Set<string>();
  for (const s of entrantes) {
    if (!s.id) continue;
    if (usados.has(s.id))
      throw new InvalidInputError(`La sección ${s.id} viene repetida`, {
        seccionId: s.id,
      });
    usados.add(s.id);
  }
  const libres = new Map(
    actuales
      .filter(
        (s): s is { id: string; titulo: string } => !!s.id && !usados.has(s.id),
      )
      .map((s) => [s.id, s]),
  );
  return entrantes.map((s, i) => {
    if (s.id) return s;
    const porTitulo = [...libres.values()].find(
      (a) => a.titulo.trim().toLowerCase() === s.titulo.trim().toLowerCase(),
    );
    const idPosicional = actuales[i]?.id;
    const posicional = idPosicional ? libres.get(idPosicional) : undefined;
    const heredada = porTitulo ?? posicional;
    if (!heredada) return s;
    libres.delete(heredada.id);
    return { ...s, id: heredada.id };
  });
}
