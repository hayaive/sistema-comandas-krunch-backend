import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
import { JornadasService } from '../application/jornadas.service';

@ApiTags('jornadas')
@Controller('jornadas')
export class JornadasController {
  constructor(private readonly jornadas: JornadasService) {}

  /** Jornada abierta con el resumen del día por estado. */
  @RequirePermissions('cierre', 'cifras', 'cobrar')
  @Get('actual')
  actual() {
    return this.jornadas.actual();
  }

  /** Cierra la jornada y abre la siguiente. 409 si hay pedidos en cocina o por cobrar. */
  @RequirePermissions('cierre')
  @Post('actual/cierre')
  cerrar(@CurrentUser() sesion: SesionActual) {
    return this.jornadas.cerrar(sesion.usuarioId);
  }

  @RequirePermissions('cierre', 'cifras')
  @Get('cierres')
  cierres(@Query() page: PageQueryDto) {
    return this.jornadas.cierres(page);
  }

  @RequirePermissions('cierre', 'cifras')
  @Get('cierres/:id')
  cierre(@Param('id', ParseUUIDPipe) id: string) {
    return this.jornadas.obtenerCierre(id);
  }
}
