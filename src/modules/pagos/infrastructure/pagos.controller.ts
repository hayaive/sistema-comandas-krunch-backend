import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNumber,
  IsISO8601,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { PageQueryDto } from '../../../shared/infrastructure/http/page-query.dto';
import {
  CurrentUser,
  RequirePermissions,
  type SesionActual,
} from '../../auth/infrastructure/decorators';
import { PagosService } from '../application/pagos.service';

export class ParteCobroDto {
  @IsUUID()
  metodoId: string;

  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0.01)
  @Max(99_999_999.99)
  montoUsd: number;
}

export class CobrarDto {
  /** Cobro simple: un método por el total. */
  @IsOptional()
  @IsUUID()
  metodoId?: string;

  /** Pago mixto: partes por método que suman el total exacto. */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => ParteCobroDto)
  pagos?: ParteCobroDto[];
}

export class HistorialVentasDto {
  @IsISO8601()
  desde: string;

  @IsISO8601()
  hasta: string;
}

export class ListarPagosDto extends PageQueryDto {
  /** Por defecto, la jornada actual. */
  @IsOptional()
  @IsUUID()
  jornadaId?: string;
}

@ApiTags('pagos')
@Controller()
export class PagosController {
  constructor(private readonly pagos: PagosService) {}

  @RequirePermissions('cobrar')
  @Post('pedidos/:id/cobro')
  cobrar(
    @Param('id', ParseUUIDPipe) pedidoId: string,
    @Body() dto: CobrarDto,
    @CurrentUser() sesion: SesionActual,
  ) {
    return this.pagos.cobrar(
      pedidoId,
      dto.pagos ?? (dto.metodoId ? [{ metodoId: dto.metodoId }] : []),
      sesion.usuarioId,
    );
  }

  /** Cobros de la jornada (pedidos «pagado»). */
  @RequirePermissions('cobrar', 'cierre', 'cifras')
  @Get('pagos')
  listar(@Query() query: ListarPagosDto) {
    return this.pagos.listarPorJornada(query, query.jornadaId);
  }

  /** Histórico de ventas por fechas: pedidos completos con su detalle. */
  @RequirePermissions('cifras')
  @Get('ventas/historial')
  historial(@Query() query: HistorialVentasDto) {
    return this.pagos.historialVentas(query.desde, query.hasta);
  }
}
