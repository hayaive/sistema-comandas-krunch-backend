import { Module } from '@nestjs/common';
import { SesionesRepository } from './application/sesiones.repository';
import { SesionesService } from './application/sesiones.service';
import { SesionesController } from './infrastructure/sesiones.controller';
import { TypeormSesionesRepository } from './infrastructure/typeorm-sesiones.repository';

@Module({
  controllers: [SesionesController],
  providers: [
    SesionesService,
    { provide: SesionesRepository, useClass: TypeormSesionesRepository },
  ],
})
export class SesionesModule {}
