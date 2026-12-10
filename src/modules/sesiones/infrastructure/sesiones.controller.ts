import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsISO8601, IsOptional, Length } from 'class-validator';
import { RequirePermissions } from '../../auth/infrastructure/decorators';
import { SesionesService } from '../application/sesiones.service';

export class RangoFechasDto {
  /** YYYY-MM-DD (hora local del negocio). Por defecto, hasta − 29 días. */
  @IsOptional()
  @IsISO8601({ strict: true })
  @Length(10, 10)
  desde?: string;

  /** YYYY-MM-DD (hora local del negocio). Por defecto, hoy. */
  @IsOptional()
  @IsISO8601({ strict: true })
  @Length(10, 10)
  hasta?: string;
}

@ApiTags('sesiones')
@RequirePermissions('usuarios')
@Controller('usuarios/:id/sesiones')
export class SesionesController {
  constructor(private readonly sesiones: SesionesService) {}

  /** Último login del usuario (null si nunca entró). */
  @Get('ultima')
  ultima(@Param('id', ParseUUIDPipe) id: string) {
    return this.sesiones.ultima(id);
  }

  /** Logins por día en un rango (máx. 366 días). */
  @Get('por-dia')
  porDia(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() rango: RangoFechasDto,
  ) {
    return this.sesiones.porDia(id, rango.desde, rango.hasta);
  }
}
