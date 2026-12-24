import { Body, Controller, Get, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  Public,
  RequirePermissions,
  type SesionActual,
} from '../../auth/infrastructure/decorators';
import { ConfiguracionService } from '../application/configuracion.service';
import {
  ActualizarNegocioDto,
  GuardarCarteleraDto,
  LimpiarDto,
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
   * permiso «usuarios», la confirmación escrita REINICIAR y la guarda de
   * entorno ALLOW_DATA_RESET=true (deshabilitado por defecto, también en
   * producción). Queda auditado en el log con el usuario.
   */
  @RequirePermissions('usuarios')
  @Post('sistema/reiniciar')
  reiniciar(@Body() dto: ReiniciarDto, @CurrentUser() sesion: SesionActual) {
    void dto.confirmar; // la validación exige el literal REINICIAR
    return this.config.reiniciarDatosPrueba(sesion.usuarioId);
  }

  @RequirePermissions('usuarios')
  @Get('sistema/inventario')
  inventario() {
    return this.config.inventario();
  }

  @RequirePermissions('usuarios')
  @Get('sistema/respaldo')
  respaldo() {
    return this.config.respaldo();
  }

  /** Limpieza de pruebas: conserva platos, categorías y admin. */
  @RequirePermissions('usuarios')
  @Post('sistema/limpiar-pruebas')
  limpiar(@Body() dto: LimpiarDto, @CurrentUser() sesion: SesionActual) {
    void dto.confirmar;
    return this.config.limpiarPruebas(sesion.usuarioId);
  }

  /**
   * Pantalla TV del local: pública, sin login. `?perfil=tv1|tv2` elige la
   * pantalla; sin parámetro responde tv1 (compatibilidad).
   */
  @Public()
  @Get('tv')
  vistaTv(@Query('perfil') perfil?: string) {
    return this.config.vistaTv(perfil);
  }
}
