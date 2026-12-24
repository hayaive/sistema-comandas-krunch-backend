import {
  Body,
  Controller,
  Get,
  Headers,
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
import { InvalidInputError } from '../../../shared/domain/errors';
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
  crear(
    @Body() dto: CrearPedidoDto,
    @CurrentUser() sesion: SesionActual,
    @Headers('idempotency-key') claveHeader?: string,
  ) {
    /* Header presente = el cliente espera idempotencia: nunca se descarta
       en silencio (una clave corta se acepta; una larguísima es 400, no un
       duplicado). Sin header manda la clave del cuerpo (DTO: 8–128). */
    const header = claveHeader?.trim();
    if (header && header.length > 128)
      throw new InvalidInputError(
        'El header Idempotency-Key supera los 128 caracteres',
      );
    return this.pedidos.crear(
      dto.items,
      dto.referencia,
      dto.notaGeneral,
      sesion.usuarioId,
      header || dto.claveIdempotencia?.trim() || undefined,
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

  /* El servicio exige autor con «pedidos» o caja; cocina entra solo
     si además cumple eso (sin «pedidos» no edita). */
  @RequirePermissions('pedidos', 'cocina', 'cobrar', 'cierre', 'usuarios')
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

  /**
   * Anula el autor con «pedidos» o caja (cobrar/cierre/usuarios);
   * «cifras» no anula. Anular uno PAGADO exige «cierre» o «usuarios»
   * (lo verifica el servicio según el estado real del pedido).
   */
  @RequirePermissions('pedidos', 'cocina', 'cobrar', 'cierre', 'usuarios')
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
