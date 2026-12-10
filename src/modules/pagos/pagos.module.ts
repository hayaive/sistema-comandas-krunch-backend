import { Module } from '@nestjs/common';
import { PagosRepository } from './application/pagos.repository';
import { PagosService } from './application/pagos.service';
import { PagosController } from './infrastructure/pagos.controller';
import { TypeormPagosRepository } from './infrastructure/typeorm-pagos.repository';

@Module({
  controllers: [PagosController],
  providers: [
    PagosService,
    { provide: PagosRepository, useClass: TypeormPagosRepository },
  ],
})
export class PagosModule {}
