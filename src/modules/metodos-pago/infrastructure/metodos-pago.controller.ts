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
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
} from 'class-validator';
import { PageQueryDto } from '../../../shared/infrastructure/http/page-query.dto';
import {
  ToBoolean,
  Trim,
} from '../../../shared/infrastructure/http/transforms';
import { RequirePermissions } from '../../auth/infrastructure/decorators';
import { MetodosPagoService } from '../application/metodos-pago.service';
import { MONEDAS, type Moneda } from '../domain/metodo-pago';

export class CrearMetodoPagoDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 40)
  nombre: string;

  @IsIn(MONEDAS)
  moneda: Moneda;

  /** Opcional: si no se envía, se deriva del nombre («Pago móvil» → «pago_movil»). */
  @IsOptional()
  @Matches(/^[a-z_]{1,40}$/)
  clave?: string;

  @IsOptional()
  @IsInt()
  orden: number = 0;
}

/** La moneda y la clave no cambian: los cobros históricos dependen de ellas. */
export class ActualizarMetodoPagoDto {
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 40)
  nombre?: string;

  /** Activo = se ofrece al cobrar. Los métodos se desactivan, no se borran. */
  @IsOptional()
  @IsBoolean()
  activo?: boolean;

  @IsOptional()
  @IsInt()
  orden?: number;
}

export class ListarMetodosPagoDto extends PageQueryDto {
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  activo?: boolean;
}

@ApiTags('métodos de pago')
@Controller('metodos-pago')
export class MetodosPagoController {
  constructor(private readonly metodos: MetodosPagoService) {}

  /** Cualquier usuario autenticado (Caja los necesita para cobrar). */
  @Get()
  listar(@Query() query: ListarMetodosPagoDto) {
    return this.metodos.listar(query, { activo: query.activo });
  }

  /* Configuración del negocio: solo «usuarios» (admin). «tasa»/«cifras»
     ya no crean, renombran ni eliminan métodos (auditoría 2026-12-24). */
  @RequirePermissions('usuarios')
  @Post()
  crear(@Body() dto: CrearMetodoPagoDto) {
    return this.metodos.crear(dto);
  }

  /** Solo sin cobros históricos; con cobros se desactiva (409 con el motivo). */
  @RequirePermissions('usuarios')
  @Delete(':id')
  @HttpCode(204)
  eliminar(@Param('id', ParseUUIDPipe) id: string) {
    return this.metodos.eliminar(id);
  }

  @RequirePermissions('usuarios')
  @Patch(':id')
  actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarMetodoPagoDto,
  ) {
    return this.metodos.actualizar(id, dto);
  }
}
