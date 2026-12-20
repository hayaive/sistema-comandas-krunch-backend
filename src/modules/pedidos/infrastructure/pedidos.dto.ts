import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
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
import { PageQueryDto } from '../../../shared/infrastructure/http/page-query.dto';
import { Trim } from '../../../shared/infrastructure/http/transforms';
import { type EstadoPedido, ESTADOS_PEDIDO } from '../domain/pedido';

export class LineaPedidoDto {
  @IsUUID()
  platoId: string;

  @IsInt()
  @Min(1)
  @Max(99)
  cantidad: number;

  /** Nota por plato, p. ej. «sin cebolla». */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  nota: string = '';
}

export class CrearPedidoDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => LineaPedidoDto)
  items: LineaPedidoDto[];

  /** Nombre del cliente: OBLIGATORIO (Elis, 2026-12-12) para que las comandas no se confundan. */
  @Trim()
  @IsString()
  @IsNotEmpty({ message: 'El nombre del cliente es obligatorio' })
  @MaxLength(80)
  referencia: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notaGeneral: string = '';

  /**
   * Clave de idempotencia opcional del cliente (p. ej. un UUID por envío):
   * reintentar con la misma clave devuelve el pedido ya creado en vez de
   * duplicarlo. También se acepta el header Idempotency-Key.
   */
  @IsOptional()
  @IsString()
  @Length(8, 128)
  claveIdempotencia?: string;
}

export class LineaEdicionDto extends LineaPedidoDto {
  /** Item existente del pedido: conserva su nombre y precio. Sin itemId = línea nueva. */
  @IsOptional()
  @IsUUID()
  itemId?: string;
}

/** Mismo cuerpo que la creación; las líneas pueden traer itemId. */
export class EditarPedidoDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => LineaEdicionDto)
  items: LineaEdicionDto[];

  @Trim()
  @IsString()
  @IsNotEmpty({ message: 'El nombre del cliente es obligatorio' })
  @MaxLength(80)
  referencia: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notaGeneral: string = '';
}

export class AnularPedidoDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 300)
  motivo: string;
}

export class ListarPedidosDto extends PageQueryDto {
  /** Uno o varios: `?estado=cocina&estado=cobrar` o `?estado=cocina,cobrar`. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.split(',') : value,
  )
  @IsArray()
  @IsIn(ESTADOS_PEDIDO, { each: true })
  estado?: EstadoPedido[];

  /** Por defecto, la jornada actual. */
  @IsOptional()
  @IsUUID()
  jornadaId?: string;
}
