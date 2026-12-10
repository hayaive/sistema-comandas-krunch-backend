import { IsString, Length } from 'class-validator';

export class LoginDto {
  @IsString()
  @Length(1, 64)
  username: string;

  @IsString()
  @Length(1, 128)
  password: string;
}

export class RefreshDto {
  /** `<sesion_id>.<secreto>` recibido en el login o en el último refresh. */
  @IsString()
  @Length(1, 200)
  refreshToken: string;
}
