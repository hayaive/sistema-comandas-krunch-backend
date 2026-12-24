import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { PageQueryDto } from '../../../shared/infrastructure/http/page-query.dto';
import {
  CurrentUser,
  Public,
  RequirePermissions,
  type SesionActual,
} from '../../auth/infrastructure/decorators';
import { CatalogoService } from '../application/catalogo.service';
import {
  ActualizarCategoriaDto,
  ActualizarPlatoDto,
  AjusteStockDto,
  CrearCategoriaDto,
  CrearPlatoDto,
  ListarPlatosDto,
  SubirFotoPlatoDto,
} from './catalogo.dto';

/* Lectura: cualquier usuario autenticado (Mesero arma pedidos con el menú).
   Escritura: permiso «platos». */

@ApiTags('catálogo')
@Controller('categorias')
export class CategoriasController {
  constructor(private readonly catalogo: CatalogoService) {}

  @Get()
  listar(@Query() page: PageQueryDto) {
    return this.catalogo.listarCategorias(page);
  }

  @RequirePermissions('platos')
  @Post()
  crear(@Body() dto: CrearCategoriaDto) {
    return this.catalogo.crearCategoria(dto);
  }

  @RequirePermissions('platos')
  @Patch(':id')
  actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarCategoriaDto,
  ) {
    return this.catalogo.actualizarCategoria(id, dto);
  }

  @RequirePermissions('platos')
  @Delete(':id')
  async borrar(@Param('id', ParseUUIDPipe) id: string) {
    await this.catalogo.borrarCategoria(id);
    return null;
  }
}

@ApiTags('catálogo')
@Controller('platos')
export class PlatosController {
  constructor(private readonly catalogo: CatalogoService) {}

  @Get()
  listar(@Query() query: ListarPlatosDto) {
    const { categoriaId, disponible, enTv } = query;
    return this.catalogo.listarPlatos(query, { categoriaId, disponible, enTv });
  }

  @Get(':id')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalogo.obtenerPlato(id);
  }

  @RequirePermissions('platos')
  @Post()
  crear(@Body() dto: CrearPlatoDto, @CurrentUser() sesion: SesionActual) {
    const { permitirPrecioCero, ...datos } = dto;
    return this.catalogo.crearPlato(
      datos,
      permitirPrecioCero,
      sesion.usuarioId,
    );
  }

  @RequirePermissions('platos')
  @Patch(':id')
  actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarPlatoDto,
    @CurrentUser() sesion: SesionActual,
  ) {
    const { permitirPrecioCero, actualizarStock, ...cambios } = dto;
    return this.catalogo.actualizarPlato(
      id,
      cambios,
      permitirPrecioCero,
      sesion.usuarioId,
      actualizarStock ?? false,
    );
  }

  /** Ajuste manual de stock con motivo; devuelve el plato y el movimiento. */
  @RequirePermissions('platos')
  @HttpCode(200)
  @Post(':id/stock/ajuste')
  ajustarStock(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AjusteStockDto,
    @CurrentUser() sesion: SesionActual,
  ) {
    return this.catalogo.ajustarStock(
      id,
      dto.delta,
      dto.motivo,
      sesion.usuarioId,
    );
  }

  /** Últimos 50 movimientos de stock del plato. */
  @RequirePermissions('platos')
  @Get(':id/stock/historial')
  historialStock(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalogo.historialStock(id);
  }

  @RequirePermissions('platos')
  @Delete(':id')
  async borrar(@Param('id', ParseUUIDPipe) id: string) {
    await this.catalogo.borrarPlato(id);
    return null;
  }

  /** Sube la foto real del plato (base64, ya reducida por el frontend). */
  @RequirePermissions('platos')
  @Put(':id/foto')
  subirFoto(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubirFotoPlatoDto,
  ) {
    return this.catalogo.guardarFotoPlato(id, {
      tipo: dto.tipo,
      datos: Buffer.from(dto.datos, 'base64'),
    });
  }

  @RequirePermissions('platos')
  @Delete(':id/foto')
  borrarFoto(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalogo.borrarFotoPlato(id);
  }

  /** La foto en sí: pública (la TV la muestra sin login) y cacheable;
      foto_url lleva ?v=… que cambia en cada subida. */
  @Public()
  @Get(':id/foto')
  async foto(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ): Promise<void> {
    const foto = await this.catalogo.fotoPlato(id);
    res
      .set({
        'Content-Type': foto.tipo,
        'Cache-Control': 'public, max-age=31536000, immutable',
      })
      .send(foto.datos);
  }
}
