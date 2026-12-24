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

  /** Lo recibido en $ en esta parte. Sin él, se deduce de montoBs. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0.01)
  @Max(99_999_999.99)
  montoUsd?: number;

  /**
   * Lo recibido en Bs REAL en esta parte (solo métodos en Bs): se guarda
   * tal cual, sin reconstruirlo desde el $ redondeado.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0.01)
  @Max(99_999_999_999.99)
  montoBs?: number;
}

export class CobrarDto {
  /** Cobro simple: un método (con montoUsd = lo recibido; sin él, el total). */
  @IsOptional()
  @IsUUID()
  metodoId?: string;

  /** Lo recibido en el cobro simple; si supera el total, el excedente es vuelto. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0.01)
  @Max(99_999_999.99)
  montoUsd?: number;

  /** Lo recibido en Bs REAL en el cobro simple (solo métodos en Bs). */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0.01)
  @Max(99_999_999_999.99)
  montoBs?: number;

  /**
   * Partes por método (mixto, o una sola con lo recibido). La suma debe
   * alcanzar el total; el excedente es vuelto y se asigna desde la última
   * parte hacia atrás sin superar lo recibido en ninguna parte.
   */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => ParteCobroDto)
  pagos?: ParteCobroDto[];
}

export class HistorialVentasDto {
  /** YYYY-MM-DD (día en America/Caracas) o fecha-hora ISO; sin zona = Caracas. */
  @IsISO8601()
  desde: string;

  /** Con fecha sola, el día va incluido completo. */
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
      dto.pagos ??
        (dto.metodoId
          ? [
              {
                metodoId: dto.metodoId,
                montoUsd: dto.montoUsd,
                montoBs: dto.montoBs,
              },
            ]
          : []),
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
