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
import { RolesService } from '../application/roles.service';
import { ActualizarRolDto, CrearRolDto } from './roles.dto';

@ApiTags('roles')
@RequirePermissions('usuarios')
@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  listar(@Query() page: PageQueryDto) {
    return this.roles.listar(page);
  }

  /** Catálogo fijo de permisos (llega por migración; la UI solo lo lee). */
  @Get('permisos')
  permisos() {
    return this.roles.catalogoPermisos();
  }

  @Get(':id')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.roles.obtener(id);
  }

  @Post()
  crear(@Body() dto: CrearRolDto) {
    return this.roles.crear(dto.nombre, dto.permisos);
  }

  @Patch(':id')
  actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarRolDto,
  ) {
    return this.roles.actualizar(id, dto);
  }

  @Delete(':id')
  async borrar(@Param('id', ParseUUIDPipe) id: string) {
    await this.roles.borrar(id);
    return null;
  }
}
