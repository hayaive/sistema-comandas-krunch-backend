import { ConflictError } from '../../../shared/domain/errors';
import { PERMISOS_REQUERIDOS } from '../../auth/infrastructure/decorators';
import { MetodosPagoController } from '../infrastructure/metodos-pago.controller';
import { MetodosPagoService } from './metodos-pago.service';
import type { MetodosPagoRepository } from './metodos-pago.repository';

describe('MetodosPago · permisos y renombre', () => {
  it('crear/eliminar/actualizar exigen solo «usuarios»', () => {
    for (const metodo of ['crear', 'eliminar', 'actualizar'] as const) {
      expect(
        Reflect.getMetadata(
          PERMISOS_REQUERIDOS,
          MetodosPagoController.prototype[metodo],
        ),
      ).toEqual(['usuarios']);
    }
  });

  it('renombrar con cobros históricos → 409; sin cobros sí', async () => {
    const repo = {
      obtener: jest.fn().mockResolvedValue({ id: 'm1', nombre: 'Pago móvil' }),
      contarPagos: jest.fn().mockResolvedValue(3),
      actualizar: jest.fn((id: string, c: object) =>
        Promise.resolve({ id, ...c }),
      ),
    };
    const service = new MetodosPagoService(
      repo as unknown as MetodosPagoRepository,
    );
    await expect(
      service.actualizar('m1', { nombre: 'Transferencia' }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(repo.actualizar).not.toHaveBeenCalled();

    repo.contarPagos.mockResolvedValue(0);
    await expect(
      service.actualizar('m1', { nombre: 'Transferencia' }),
    ).resolves.toMatchObject({ nombre: 'Transferencia' });
  });
});
