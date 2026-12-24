import { InvalidInputError } from '../../../shared/domain/errors';
import type { PedidosService } from '../application/pedidos.service';
import { PedidosController } from './pedidos.controller';
import type { CrearPedidoDto } from './pedidos.dto';

describe('PedidosController · Idempotency-Key', () => {
  const dto = {
    items: [{ platoId: 'a', cantidad: 1, nota: '' }],
    referencia: 'Ana',
    notaGeneral: '',
  } as unknown as CrearPedidoDto;
  const sesion = { usuarioId: 'u1' } as never;

  function setup() {
    const crear = jest.fn().mockResolvedValue({ id: 'p1' });
    const controller = new PedidosController({
      crear,
    } as unknown as PedidosService);
    return { crear, controller };
  }

  it('una clave corta en el header se acepta (no se descarta en silencio)', async () => {
    const { crear, controller } = setup();
    await controller.crear(dto, sesion, 'abc');
    expect(crear).toHaveBeenCalledWith(dto.items, 'Ana', '', 'u1', 'abc');
  });

  it('una clave de más de 128 caracteres es 400, no un duplicado', () => {
    const { crear, controller } = setup();
    expect(() => controller.crear(dto, sesion, 'x'.repeat(129))).toThrow(
      InvalidInputError,
    );
    expect(crear).not.toHaveBeenCalled();
  });

  it('sin header manda la clave del cuerpo', async () => {
    const { crear, controller } = setup();
    await controller.crear(
      { ...dto, claveIdempotencia: 'clave-12345678' },
      sesion,
      undefined,
    );
    expect(crear).toHaveBeenCalledWith(
      dto.items,
      'Ana',
      '',
      'u1',
      'clave-12345678',
    );
  });
});
