import { Body, Controller, Get, Patch, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  Public,
  RequirePermissions,
} from '../../auth/infrastructure/decorators';
import { ConfiguracionService } from '../application/configuracion.service';
import {
  ActualizarNegocioDto,
  GuardarCarteleraDto,
  ReiniciarDto,
} from './configuracion.dto';

@ApiTags('configuración')
@Controller()
export class ConfiguracionController {
  constructor(private readonly config: ConfiguracionService) {}

  /** Datos del negocio y del ticket: los usa cualquier usuario autenticado para imprimir. */
  @Get('configuracion')
  negocio() {
    return this.config.negocio();
  }

  /** En la UI se edita desde la pestaña «Tasa BCV». */
  @RequirePermissions('tasa')
  @Patch('configuracion')
  actualizarNegocio(@Body() dto: ActualizarNegocioDto) {
    return this.config.actualizarNegocio(dto);
  }

  @RequirePermissions('tv')
  @Get('cartelera')
  cartelera() {
    return this.config.cartelera();
  }

  @RequirePermissions('tv')
  @Put('cartelera')
  guardarCartelera(@Body() dto: GuardarCarteleraDto) {
    return this.config.guardarCartelera(dto);
  }

  /**
   * Reinicio de datos de prueba (pedido de Elis, 2026-12-10): borra platos,
   * ventas y cierres; deja categorías, usuarios y configuración. Exige el
   * permiso «usuarios» y la confirmación escrita REINICIAR.
   */
  @RequirePermissions('usuarios')
  @Post('sistema/reiniciar')
  reiniciar(@Body() _dto: ReiniciarDto) {
    return this.config.reiniciarDatosPrueba();
  }

  /** Pantalla TV del local: pública, sin login. */
  @Public()
  @Get('tv')
  vistaTv() {
    return this.config.vistaTv();
  }
}
