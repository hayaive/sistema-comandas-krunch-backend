import { Module } from '@nestjs/common';
import { PedidosRepository } from './application/pedidos.repository';
import { PedidosService } from './application/pedidos.service';
import {
  CocinaController,
  PedidosController,
} from './infrastructure/pedidos.controller';
import { TypeormPedidosRepository } from './infrastructure/typeorm-pedidos.repository';

@Module({
  controllers: [PedidosController, CocinaController],
  providers: [
    PedidosService,
    { provide: PedidosRepository, useClass: TypeormPedidosRepository },
  ],
})
export class PedidosModule {}
