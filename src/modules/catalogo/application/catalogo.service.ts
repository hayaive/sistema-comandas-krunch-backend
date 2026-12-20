import { Injectable } from '@nestjs/common';
import {
  InvalidInputError,
  NotFoundError,
} from '../../../shared/domain/errors';
import { bsAUsd } from '../../../shared/domain/money';
import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import type {
  Categoria,
  FiltroPlatos,
  FotoPlato,
  NuevaCategoria,
  NuevoPlato,
  Plato,
} from '../domain/catalogo';
import { CatalogoRepository } from './catalogo.repository';

const encontrado = <T>(valor: T | null | false, mensaje: string): T => {
  if (!valor) throw new NotFoundError(mensaje);
  return valor;
};

@Injectable()
export class CatalogoService {
  constructor(private readonly repo: CatalogoRepository) {}

  listarCategorias(page: PageRequest): Promise<Paginated<Categoria>> {
    return this.repo.listarCategorias(page);
  }

  crearCategoria(datos: NuevaCategoria): Promise<Categoria> {
    return this.repo.crearCategoria(datos);
  }

  async actualizarCategoria(
    id: string,
    cambios: Partial<NuevaCategoria>,
  ): Promise<Categoria> {
    return encontrado(
      await this.repo.actualizarCategoria(id, cambios),
      'Categoría no encontrada',
    );
  }

  async borrarCategoria(id: string): Promise<void> {
    encontrado(await this.repo.borrarCategoria(id), 'Categoría no encontrada');
  }

  listarPlatos(
    page: PageRequest,
    filtro: FiltroPlatos,
  ): Promise<Paginated<Plato>> {
    return this.repo.listarPlatos(page, filtro);
  }

  async obtenerPlato(id: string): Promise<Plato> {
    return encontrado(await this.repo.obtenerPlato(id), 'Plato no encontrado');
  }

  async crearPlato(
    datos: NuevoPlato,
    permitirPrecioCero = false,
  ): Promise<Plato> {
    await this.exigirCategoria(datos.categoriaId);
    await this.validarPrecio(datos.precioUsd, datos.moneda, permitirPrecioCero);
    return this.repo.crearPlato(datos);
  }

  async actualizarPlato(
    id: string,
    cambios: Partial<NuevoPlato>,
    permitirPrecioCero = false,
  ): Promise<Plato> {
    if (cambios.categoriaId) await this.exigirCategoria(cambios.categoriaId);
    if (cambios.precioUsd !== undefined || cambios.moneda !== undefined) {
      const actual = encontrado(
        await this.repo.obtenerPlato(id),
        'Plato no encontrado',
      );
      await this.validarPrecio(
        cambios.precioUsd ?? actual.precioUsd,
        cambios.moneda ?? actual.moneda,
        permitirPrecioCero,
      );
    }
    return encontrado(
      await this.repo.actualizarPlato(id, cambios),
      'Plato no encontrado',
    );
  }

  /**
   * Precio $0 no se acepta por descuido: solo con permitirPrecioCero
   * explícito (plato de cortesía). Un precio en Bs tan pequeño que
   * redondea a $0.00 con la tasa vigente también se rechaza.
   */
  private async validarPrecio(
    precio: number,
    moneda: NuevoPlato['moneda'],
    permitirPrecioCero: boolean,
  ): Promise<void> {
    if (precio < 0)
      throw new InvalidInputError('El precio no puede ser negativo');
    if (precio === 0) {
      if (!permitirPrecioCero)
        throw new InvalidInputError(
          'El precio debe ser mayor que cero; para un plato de cortesía manda permitirPrecioCero: true',
        );
      return;
    }
    if (moneda === 'bs') {
      const tasa = await this.repo.tasaVigente();
      if (tasa !== null && tasa > 0 && bsAUsd(precio, tasa) <= 0)
        throw new InvalidInputError(
          `Bs ${precio} con la tasa ${tasa} redondea a $0.00: el mínimo para equivaler a $0.01 es Bs ${(Math.ceil(tasa * 0.005 * 100) / 100).toFixed(2)}`,
        );
    }
  }

  async borrarPlato(id: string): Promise<void> {
    encontrado(await this.repo.borrarPlato(id), 'Plato no encontrado');
  }

  private async exigirCategoria(id: string): Promise<void> {
    encontrado(await this.repo.existeCategoria(id), 'La categoría no existe');
  }
  async guardarFotoPlato(id: string, foto: FotoPlato): Promise<Plato> {
    return encontrado(
      await this.repo.guardarFotoPlato(id, foto),
      'Plato no encontrado',
    );
  }

  async borrarFotoPlato(id: string): Promise<Plato> {
    return encontrado(
      await this.repo.borrarFotoPlato(id),
      'Plato no encontrado',
    );
  }

  async fotoPlato(id: string): Promise<FotoPlato> {
    return encontrado(await this.repo.fotoPlato(id), 'Foto no encontrada');
  }
}
