import {
  BadGatewayException,
  Body,
  Controller,
  Get,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsNumber, IsOptional, Max, Min } from 'class-validator';
import type { Response } from 'express';
import { PageQueryDto } from '../../../shared/infrastructure/http/page-query.dto';
import {
  CurrentUser,
  RequirePermissions,
  type SesionActual,
} from '../../auth/infrastructure/decorators';
import { FuenteTasaError } from '../application/tasa.repository';
import { TasaService } from '../application/tasa.service';

export class CambiarTasaDto {
  /** Bs por USD, hasta 4 decimales. */
  @IsNumber({ maxDecimalPlaces: 4, allowNaN: false, allowInfinity: false })
  @Min(0.0001)
  @Max(9_999_999_999)
  tasa: number;

  /** Confirmación explícita de un salto mayor de ±50 % vs la vigente. */
  @IsOptional()
  @IsBoolean()
  confirmarSalto?: boolean;
}

@ApiTags('tasa BCV')
@Controller('tasa')
export class TasaController {
  constructor(private readonly tasa: TasaService) {}

  /** Tasa vigente: la ve cualquier usuario autenticado (cabecera de la app). */
  @Get()
  vigente() {
    return this.tasa.vigente();
  }

  @RequirePermissions('tasa')
  @Get('historial')
  historial(@Query() page: PageQueryDto) {
    return this.tasa.historial(page);
  }

  /** 201 si se registró una tasa nueva; 200 si era igual a la vigente. */
  @RequirePermissions('tasa')
  @Post()
  async cambiar(
    @Body() dto: CambiarTasaDto,
    @CurrentUser() sesion: SesionActual,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.tasa.cambiar(
      dto.tasa,
      sesion.usuarioId,
      dto.confirmarSalto,
    );
    res.status(r.cambiada ? 201 : 200);
    return r;
  }

  /**
   * Fuerza la sincronización con el BCV (botón «Actualizar desde BCV»).
   * 201 si registró una tasa nueva; 200 si no cambió; 409 si el valor no pasa
   * la sanidad; 502 si no respondió ni el BCV ni el respaldo.
   */
  @RequirePermissions('tasa')
  @Post('sincronizar')
  async sincronizar(@Res({ passthrough: true }) res: Response) {
    try {
      const r = await this.tasa.sincronizarBcv();
      res.status(r.cambiada ? 201 : 200);
      return r;
    } catch (e) {
      if (e instanceof FuenteTasaError)
        throw new BadGatewayException(e.message);
      throw e;
    }
  }
}
