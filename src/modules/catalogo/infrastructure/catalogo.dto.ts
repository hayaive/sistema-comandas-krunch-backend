import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { PageQueryDto } from '../../../shared/infrastructure/http/page-query.dto';
import {
  ToBoolean,
  Trim,
} from '../../../shared/infrastructure/http/transforms';

const PRECIO = { maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false };
/* Clave de la librería de iconos 3D del frontend; null = sin icono. */
const ICONO = /^[a-z0-9-]{1,40}$/;
const PRECIO_MAX = 99_999_999.99; // numeric(10,2)

export class CrearCategoriaDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 60)
  nombre: string;

  @IsOptional()
  @IsInt()
  orden: number = 0;

  @IsOptional()
  @IsString()
  @Matches(ICONO)
  icono: string | null = null;
}

export class ActualizarCategoriaDto {
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 60)
  nombre?: string;

  @IsOptional()
  @IsInt()
  orden?: number;

  @IsOptional()
  @IsString()
  @Matches(ICONO)
  icono?: string | null;
}

export class CrearPlatoDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 80)
  nombre: string;

  @IsUUID()
  categoriaId: string;

  @IsNumber(PRECIO)
  @Min(0)
  @Max(PRECIO_MAX)
  precioUsd: number;

  /** Moneda del precio: 'usd' (anclado a $) o 'bs' (anclado a bolívares). */
  @IsOptional()
  @IsIn(['usd', 'bs'])
  moneda: 'usd' | 'bs' = 'usd';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  fotoUrl: string = '';

  @IsOptional()
  @IsBoolean()
  disponible: boolean = true;

  @IsOptional()
  @IsBoolean()
  enTv: boolean = true;

  @IsOptional()
  @IsInt()
  orden: number = 0;

  /**
   * Stock opcional: sin enviar o null = sin control; un entero >= 0 lo
   * activa con esa cantidad inicial (0 = nace agotado).
   */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stockCantidad: number | null = null;

  /** Solo con true explícito se acepta precio 0 (plato de cortesía). */
  @IsOptional()
  @IsBoolean()
  permitirPrecioCero: boolean = false;
}

export class ActualizarPlatoDto {
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 80)
  nombre?: string;

  @IsOptional()
  @IsUUID()
  categoriaId?: string;

  @IsOptional()
  @IsNumber(PRECIO)
  @Min(0)
  @Max(PRECIO_MAX)
  precioUsd?: number;

  @IsOptional()
  @IsIn(['usd', 'bs'])
  moneda?: 'usd' | 'bs';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  fotoUrl?: string;

  @IsOptional()
  @IsBoolean()
  disponible?: boolean;

  @IsOptional()
  @IsBoolean()
  enTv?: boolean;

  @IsOptional()
  @IsInt()
  orden?: number;

  /**
   * Stock: en PATCH NO se aplica salvo `actualizarStock: true` explícito
   * (la ficha lo manda siempre y un valor viejo revertía ventas/ajustes
   * concurrentes). Con el flag: null desactiva el control y un entero
   * fija la cantidad dejando movimiento «ajuste». Para el día a día está
   * POST /platos/:id/stock/ajuste (delta con motivo).
   */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stockCantidad?: number | null;

  @IsOptional()
  @IsBoolean()
  actualizarStock?: boolean;

  /** Solo con true explícito se acepta precio 0 (plato de cortesía). */
  @IsOptional()
  @IsBoolean()
  permitirPrecioCero?: boolean;
}

/** Ajuste manual de stock: delta con signo y motivo obligatorio. */
export class AjusteStockDto {
  @IsInt()
  @Min(-1_000_000)
  @Max(1_000_000)
  delta: number;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 300)
  motivo: string;
}

export class ListarPlatosDto extends PageQueryDto {
  @IsOptional()
  @IsUUID()
  categoriaId?: string;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  disponible?: boolean;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  enTv?: boolean;
}

/** Foto subida desde el equipo: el frontend la reduce a máx. 900 px y la
    manda en base64 (sin el prefijo data:). Tope ~525 KB de imagen. */
export class SubirFotoPlatoDto {
  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  tipo: 'image/jpeg' | 'image/png' | 'image/webp';

  @IsString()
  @IsNotEmpty()
  @MaxLength(700_000)
  @Matches(/^[A-Za-z0-9+/=]+$/)
  datos: string;
}
