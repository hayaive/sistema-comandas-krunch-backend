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
import {
  CurrentUser,
  RequirePermissions,
  type SesionActual,
} from '../../auth/infrastructure/decorators';
import { UsuariosService } from '../application/usuarios.service';
import { ActualizarUsuarioDto, CrearUsuarioDto } from './usuarios.dto';

@ApiTags('usuarios')
@RequirePermissions('usuarios')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  @Get()
  listar(@Query() page: PageQueryDto) {
    return this.usuarios.listar(page);
  }

  @Get(':id')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.usuarios.obtener(id);
  }

  @Post()
  crear(@Body() dto: CrearUsuarioDto) {
    return this.usuarios.crear(dto);
  }

  @Delete(':id')
  eliminar(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() sesion: SesionActual,
  ) {
    return this.usuarios.eliminar(id, sesion.usuarioId);
  }

  @Patch(':id')
  actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarUsuarioDto,
  ) {
    return this.usuarios.actualizar(id, dto);
  }
}
