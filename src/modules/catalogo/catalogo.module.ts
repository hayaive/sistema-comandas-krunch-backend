import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogoRepository } from './application/catalogo.repository';
import { CatalogoService } from './application/catalogo.service';
import {
  CategoriasController,
  PlatosController,
} from './infrastructure/catalogo.controller';
import {
  CategoriaEntity,
  PlatoEntity,
} from './infrastructure/catalogo.entities';
import { TypeormCatalogoRepository } from './infrastructure/typeorm-catalogo.repository';

@Module({
  imports: [TypeOrmModule.forFeature([CategoriaEntity, PlatoEntity])],
  controllers: [CategoriasController, PlatosController],
  providers: [
    CatalogoService,
    { provide: CatalogoRepository, useClass: TypeormCatalogoRepository },
  ],
})
export class CatalogoModule {}
