import {
  Controller,
  Get,
  HttpCode,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { Public } from '../../../modules/auth/infrastructure/decorators';

/**
 * Salud del servicio para monitoreo/despliegue: público y sin datos
 * sensibles. Verifica también la base (SELECT 1); si no responde, 503.
 */
@ApiTags('sistema')
@Controller('health')
export class HealthController {
  constructor(private readonly db: DataSource) {}

  @Public()
  @Get()
  @HttpCode(200)
  async health(): Promise<{
    estado: 'ok';
    baseDeDatos: 'ok';
    uptimeSegundos: number;
  }> {
    try {
      await this.db.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException('La base de datos no responde');
    }
    return {
      estado: 'ok',
      baseDeDatos: 'ok',
      uptimeSegundos: Math.floor(process.uptime()),
    };
  }
}
