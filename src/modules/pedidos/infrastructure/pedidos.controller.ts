import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PageQueryDto } from '../../../shared/infrastructure/http/page-query.dto';
import {
  CurrentUser,
  RequirePermissions,
  type SesionActual,
} from '../../auth/infrastructure/decorators';
import { PedidosService } from '../application/pedidos.service';
import {
  AnularPedidoDto,
  CrearPedidoDto,
  EditarPedidoDto,
  ListarPedidosDto,
} from './pedidos.dto';

@ApiTags('pedidos')
@Controller('pedidos')
export class PedidosController {
  constructor(private readonly pedidos: PedidosService) {}

  @RequirePermissions('pedidos')
  @Post()
  crear(@Body() dto: CrearPedidoDto, @CurrentUser() sesion: SesionActual) {
    return this.pedidos.crear(
      dto.items,
      dto.referencia,
      dto.notaGeneral,
      sesion.usuarioId,
    );
  }

  @RequirePermissions('cocina', 'cobrar', 'cifras')
  @Get()
  listar(@Query() query: ListarPedidosDto) {
    return this.pedidos.listar(query, {
      estados: query.estado,
      jornadaId: query.jornadaId,
    });
  }

  @RequirePermissions('pedidos', 'cocina', 'cobrar', 'cifras')
  @Get(':id')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.pedidos.obtener(id);
  }

  @RequirePermissions('pedidos', 'cocina', 'cobrar')
  @Patch(':id')
  editar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditarPedidoDto,
    @CurrentUser() sesion: SesionActual,
  ) {
    return this.pedidos.editar(
      id,
      dto.items,
      dto.referencia,
      dto.notaGeneral,
      sesion.usuarioId,
    );
  }

  /** Caja (cocina/cobrar) anula; cifras también, por compatibilidad. */
  @RequirePermissions('cifras', 'cocina', 'cobrar')
  @HttpCode(200)
  @Post(':id/anular')
  anular(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnularPedidoDto,
    @CurrentUser() sesion: SesionActual,
  ) {
    return this.pedidos.anular(id, dto.motivo, sesion.usuarioId);
  }
}

@ApiTags('cocina')
@Controller('cocina/pedidos')
export class CocinaController {
  constructor(private readonly pedidos: PedidosService) {}

  /** Tablero: pedidos en «cocina» y «cobrar», en orden de llegada. */
  @RequirePermissions('cocina', 'cobrar')
  @Get()
  activos(@Query() page: PageQueryDto) {
    return this.pedidos.activos(page);
  }

  @RequirePermissions('cocina')
  @HttpCode(200)
  @Post(':id/listo')
  listo(@Param('id', ParseUUIDPipe) id: string) {
    return this.pedidos.marcarListo(id);
  }
}
