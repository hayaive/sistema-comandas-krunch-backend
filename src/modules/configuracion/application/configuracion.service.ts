import { Injectable } from '@nestjs/common';
import {
  type Cartelera,
  type ConfigNegocio,
  type ResultadoReinicio,
  validarSecciones,
  type VistaTv,
} from '../domain/configuracion';
import { ConfiguracionRepository } from './configuracion.repository';

@Injectable()
export class ConfiguracionService {
  constructor(private readonly repo: ConfiguracionRepository) {}

  /** Borra platos, ventas y cierres de prueba; deja categorías y el resto. */
  reiniciarDatosPrueba(): Promise<ResultadoReinicio> {
    return this.repo.reiniciarDatosPrueba();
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
