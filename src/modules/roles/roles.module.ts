import { Module } from '@nestjs/common';
import { RolesRepository } from './application/roles.repository';
import { RolesService } from './application/roles.service';
import { RolesController } from './infrastructure/roles.controller';
import { TypeormRolesRepository } from './infrastructure/typeorm-roles.repository';

@Module({
  controllers: [RolesController],
  providers: [
    RolesService,
    { provide: RolesRepository, useClass: TypeormRolesRepository },
  ],
})
export class RolesModule {}
