import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfiguracionRepository } from './application/configuracion.repository';
import { ConfiguracionService } from './application/configuracion.service';
import { ConfiguracionController } from './infrastructure/configuracion.controller';
import { ConfiguracionEntity } from './infrastructure/configuracion.entity';
import { TypeormConfiguracionRepository } from './infrastructure/typeorm-configuracion.repository';

@Module({
  imports: [TypeOrmModule.forFeature([ConfiguracionEntity])],
  controllers: [ConfiguracionController],
  providers: [
    ConfiguracionService,
    {
      provide: ConfiguracionRepository,
      useClass: TypeormConfiguracionRepository,
    },
  ],
})
export class ConfiguracionModule {}
