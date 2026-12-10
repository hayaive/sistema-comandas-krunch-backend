import { Module } from '@nestjs/common';
import { FuenteTasa, TasaRepository } from './application/tasa.repository';
import { TasaService } from './application/tasa.service';
import { FuenteTasaBcv } from './infrastructure/fuente-tasa-bcv';
import { TasaBcvScheduler } from './infrastructure/tasa-bcv.scheduler';
import { TasaController } from './infrastructure/tasa.controller';
import { TypeormTasaRepository } from './infrastructure/typeorm-tasa.repository';

@Module({
  controllers: [TasaController],
  providers: [
    TasaService,
    TasaBcvScheduler,
    { provide: TasaRepository, useClass: TypeormTasaRepository },
    { provide: FuenteTasa, useClass: FuenteTasaBcv },
  ],
})
export class TasaModule {}
