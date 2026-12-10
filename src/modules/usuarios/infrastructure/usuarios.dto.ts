import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';
import { Trim } from '../../../shared/infrastructure/http/transforms';

export class CrearUsuarioDto {
  /** 3–32 caracteres a-z, 0-9, `.`, `_`, `-` (se guarda en minúsculas). */
  @IsString()
  @Length(3, 64)
  username: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 80)
  nombre: string;

  @IsString()
  @Length(8, 128)
  password: string;

  @IsUUID()
  rolId: string;
}

export class ActualizarUsuarioDto {
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 80)
  nombre?: string;

  @IsOptional()
  @IsUUID()
  rolId?: string;

  /** false = desactivar (cierra sus sesiones). Los usuarios no se borran. */
  @IsOptional()
  @IsBoolean()
  activo?: boolean;

  @IsOptional()
  @IsString()
  @Length(8, 128)
  password?: string;
}
