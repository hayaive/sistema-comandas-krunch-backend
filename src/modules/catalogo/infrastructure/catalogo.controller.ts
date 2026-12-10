import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PageQueryDto } from '../../../shared/infrastructure/http/page-query.dto';
import { RequirePermissions } from '../../auth/infrastructure/decorators';
import { CatalogoService } from '../application/catalogo.service';
import {
  ActualizarCategoriaDto,
  ActualizarPlatoDto,
  CrearCategoriaDto,
  CrearPlatoDto,
  ListarPlatosDto,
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
  crear(@Body() dto: CrearPlatoDto) {
    return this.catalogo.crearPlato(dto);
  }

  @RequirePermissions('platos')
  @Patch(':id')
  actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarPlatoDto,
  ) {
    return this.catalogo.actualizarPlato(id, dto);
  }

  @RequirePermissions('platos')
  @Delete(':id')
  async borrar(@Param('id', ParseUUIDPipe) id: string) {
    await this.catalogo.borrarPlato(id);
    return null;
  }
}
