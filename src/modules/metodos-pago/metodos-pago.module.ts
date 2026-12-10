import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MetodosPagoRepository } from './application/metodos-pago.repository';
import { MetodosPagoService } from './application/metodos-pago.service';
import { MetodoPagoEntity } from './infrastructure/metodo-pago.entity';
import { MetodosPagoController } from './infrastructure/metodos-pago.controller';
import { TypeormMetodosPagoRepository } from './infrastructure/typeorm-metodos-pago.repository';

@Module({
  imports: [TypeOrmModule.forFeature([MetodoPagoEntity])],
  controllers: [MetodosPagoController],
  providers: [
    MetodosPagoService,
    { provide: MetodosPagoRepository, useClass: TypeormMetodosPagoRepository },
  ],
})
export class MetodosPagoModule {}
