import { Module } from '@nestjs/common';
import { TasaRepository } from './application/tasa.repository';
import { TasaService } from './application/tasa.service';
import { TasaController } from './infrastructure/tasa.controller';
import { TypeormTasaRepository } from './infrastructure/typeorm-tasa.repository';

@Module({
  controllers: [TasaController],
  providers: [
    TasaService,
    { provide: TasaRepository, useClass: TypeormTasaRepository },
  ],
})
export class TasaModule {}
