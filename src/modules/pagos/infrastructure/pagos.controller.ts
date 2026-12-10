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
import { IsOptional, IsUUID } from 'class-validator';
import { PageQueryDto } from '../../../shared/infrastructure/http/page-query.dto';
import {
  CurrentUser,
  RequirePermissions,
  type SesionActual,
} from '../../auth/infrastructure/decorators';
import { PagosService } from '../application/pagos.service';

export class CobrarDto {
  @IsUUID()
  metodoId: string;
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
    return this.pagos.cobrar(pedidoId, dto.metodoId, sesion.usuarioId);
  }

  /** Cobros de la jornada (pedidos «pagado»). */
  @RequirePermissions('cobrar', 'cierre', 'cifras')
  @Get('pagos')
  listar(@Query() query: ListarPagosDto) {
    return this.pagos.listarPorJornada(query, query.jornadaId);
  }
}
