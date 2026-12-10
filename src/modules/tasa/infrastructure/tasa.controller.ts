import { Body, Controller, Get, Post, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsNumber, Max, Min } from 'class-validator';
import type { Response } from 'express';
import { PageQueryDto } from '../../../shared/infrastructure/http/page-query.dto';
import {
  CurrentUser,
  RequirePermissions,
  type SesionActual,
} from '../../auth/infrastructure/decorators';
import { TasaService } from '../application/tasa.service';

export class CambiarTasaDto {
  /** Bs por USD, hasta 4 decimales. */
  @IsNumber({ maxDecimalPlaces: 4, allowNaN: false, allowInfinity: false })
  @Min(0.0001)
  @Max(9_999_999_999)
  tasa: number;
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
    const r = await this.tasa.cambiar(dto.tasa, sesion.usuarioId);
    res.status(r.cambiada ? 201 : 200);
    return r;
  }
}
