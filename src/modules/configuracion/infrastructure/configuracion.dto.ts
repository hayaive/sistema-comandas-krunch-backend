import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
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
  type PerfilTvId,
  PERFILES_TV,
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
  /** Id estable de la sección (lo conserva entre guardados). */
  @IsOptional()
  @IsUUID('all')
  id?: string;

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

/** Ajustes de una pantalla TV (tv1 o tv2). */
export class PerfilTvDto {
  @IsIn(PERFILES_TV)
  id: PerfilTvId;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 60)
  nombre: string;

  @IsIn(PLANTILLAS)
  plantilla: Plantilla;

  @IsString()
  @MaxLength(80)
  titulo: string;

  @IsBoolean()
  mostrarPrecios: boolean;

  @IsBoolean()
  incluirPedidosListos: boolean;

  /** Mínimo 3 s por pantalla; menos se rechaza. */
  @IsInt()
  @Min(3)
  @Max(120)
  segundosPorPantalla: number;

  /**
   * Secciones que muestra esta pantalla: ausente = conserva la selección,
   * null = todas (sin selección), [] = ninguna (explícito), [ids] = esas.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  seccionIds?: string[] | null;
}

/**
 * Reemplaza la cartelera (secciones en el orden recibido). Los campos raíz
 * son el espejo de compatibilidad de tv1 y `perfiles` trae tv1/tv2: se
 * puede mandar solo la raíz (cliente viejo), solo perfiles o ambos; lo que
 * no viene conserva su valor actual.
 */
export class GuardarCarteleraDto {
  @IsBoolean()
  tvActiva: boolean;

  @IsOptional()
  @IsIn(PLANTILLAS)
  plantilla?: Plantilla;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  titulo?: string;

  @IsOptional()
  @IsBoolean()
  mostrarPrecios?: boolean;

  @IsOptional()
  @IsBoolean()
  incluirPedidosListos?: boolean;

  @IsOptional()
  @IsInt()
  @Min(3)
  @Max(120)
  segundosPorPantalla?: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ValidateNested({ each: true })
  @Type(() => PerfilTvDto)
  perfiles?: PerfilTvDto[];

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

export class LimpiarDto {
  @IsIn(['LIMPIAR'])
  confirmar: string;
}
