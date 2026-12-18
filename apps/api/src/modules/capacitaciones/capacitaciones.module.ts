import { Module } from '@nestjs/common';

import { CapacitacionesController, RolesCapacitacionGuard } from './capacitaciones.controller.js';
import { CapacitacionesService } from './capacitaciones.service.js';

@Module({
  providers: [CapacitacionesService, RolesCapacitacionGuard],
  controllers: [CapacitacionesController],
})
export class CapacitacionesModule {}
