import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  ActualizarPlatoDto,
  AjusteStockDto,
  CrearPlatoDto,
} from './catalogo.dto';

const base = {
  nombre: 'Pepito',
  categoriaId: '11111111-1111-4111-8111-111111111111',
  precioUsd: 5,
};

describe('DTO de platos · stockCantidad nullable', () => {
  it('crear sin stockCantidad = null (sin control) y válido', async () => {
    const dto = plainToInstance(CrearPlatoDto, { ...base });
    expect(dto.stockCantidad).toBeNull();
    await expect(validate(dto)).resolves.toEqual([]);
  });

  it('crear con stock 0 o positivo válido; negativo o decimal no', async () => {
    for (const stockCantidad of [0, 12, null]) {
      const dto = plainToInstance(CrearPlatoDto, { ...base, stockCantidad });
      await expect(validate(dto)).resolves.toEqual([]);
    }
    for (const stockCantidad of [-1, 1.5]) {
      const dto = plainToInstance(CrearPlatoDto, { ...base, stockCantidad });
      expect((await validate(dto)).length).toBeGreaterThan(0);
    }
  });

  it('editar: ausente = sin cambio, null = desactivar, entero = fijar', async () => {
    const ausente = plainToInstance(ActualizarPlatoDto, {});
    expect(ausente.stockCantidad).toBeUndefined();
    await expect(validate(ausente)).resolves.toEqual([]);

    const nulo = plainToInstance(ActualizarPlatoDto, { stockCantidad: null });
    expect(nulo.stockCantidad).toBeNull();
    await expect(validate(nulo)).resolves.toEqual([]);

    const negativo = plainToInstance(ActualizarPlatoDto, {
      stockCantidad: -3,
    });
    expect((await validate(negativo)).length).toBeGreaterThan(0);
  });

  it('ajuste de stock exige delta entero y motivo', async () => {
    const bueno = plainToInstance(AjusteStockDto, {
      delta: -2,
      motivo: 'merma',
    });
    await expect(validate(bueno)).resolves.toEqual([]);
    const malo = plainToInstance(AjusteStockDto, { delta: 1.5, motivo: '' });
    expect((await validate(malo)).length).toBeGreaterThan(0);
  });
});
