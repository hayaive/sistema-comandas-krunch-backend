import { Module } from '@nestjs/common';
import { JornadasRepository } from './application/jornadas.repository';
import { JornadasService } from './application/jornadas.service';
import { JornadasController } from './infrastructure/jornadas.controller';
import { TypeormJornadasRepository } from './infrastructure/typeorm-jornadas.repository';

@Module({
  controllers: [JornadasController],
  providers: [
    JornadasService,
    { provide: JornadasRepository, useClass: TypeormJornadasRepository },
  ],
})
export class JornadasModule {}
