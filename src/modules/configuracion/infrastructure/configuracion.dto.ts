import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Trim } from '../../../shared/infrastructure/http/transforms';
import {
  type AnchoTicket,
  ANCHOS_TICKET,
  type Plantilla,
  PLANTILLAS,
} from '../domain/configuracion';

export class ActualizarNegocioDto {
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 80)
  nombreNegocio?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  datosTicket?: string;

  /** Ancho de la tickera: 58 u 80 mm. */
  @IsOptional()
  @IsIn(ANCHOS_TICKET)
  ticketAnchoMm?: AnchoTicket;
}

export class SeccionCarteleraDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 60)
  titulo: string;

  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  platoIds: string[];
}

/** Reemplaza la cartelera completa (secciones en el orden recibido). */
export class GuardarCarteleraDto {
  @IsBoolean()
  tvActiva: boolean;

  @IsIn(PLANTILLAS)
  plantilla: Plantilla;

  @IsString()
  @MaxLength(80)
  titulo: string;

  @IsBoolean()
  mostrarPrecios: boolean;

  @IsBoolean()
  incluirPedidosListos: boolean;

  @IsInt()
  @Min(3)
  @Max(120)
  segundosPorPantalla: number;

  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => SeccionCarteleraDto)
  secciones: SeccionCarteleraDto[];
}

/** Confirmación escrita del reinicio de datos de prueba. */
export class ReiniciarDto {
  @IsIn(['REINICIAR'])
  confirmar: string;
}

/** Confirmación escrita de la limpieza conservando platos/categorías/admin. */
export class LimpiarDto {
  @IsIn(['LIMPIAR'])
  confirmar: string;
}
