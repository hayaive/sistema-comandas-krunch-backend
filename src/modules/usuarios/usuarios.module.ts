import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { UsuariosRepository } from './application/usuarios.repository';
import { UsuariosService } from './application/usuarios.service';
import { TypeormUsuariosRepository } from './infrastructure/typeorm-usuarios.repository';
import { UsuarioEntity } from './infrastructure/usuario.entity';
import { UsuariosController } from './infrastructure/usuarios.controller';

@Module({
  imports: [TypeOrmModule.forFeature([UsuarioEntity]), AuthModule],
  controllers: [UsuariosController],
  providers: [
    UsuariosService,
    { provide: UsuariosRepository, useClass: TypeormUsuariosRepository },
  ],
})
export class UsuariosModule {}
