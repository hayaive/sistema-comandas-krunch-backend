import {
  ArrayUnique,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
} from 'class-validator';
import { type Permiso, PERMISOS } from '../../../shared/domain/permiso';
import { Trim } from '../../../shared/infrastructure/http/transforms';

export class CrearRolDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 40)
  nombre: string;

  @IsArray()
  @ArrayUnique()
  @IsIn(PERMISOS, { each: true })
  permisos: Permiso[];
}

export class ActualizarRolDto {
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(1, 40)
  nombre?: string;

  /** Reemplaza la lista completa de permisos del rol. */
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(PERMISOS, { each: true })
  permisos?: Permiso[];
}
