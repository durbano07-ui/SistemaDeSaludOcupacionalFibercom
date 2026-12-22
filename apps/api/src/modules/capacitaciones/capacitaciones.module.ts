import { Module } from '@nestjs/common';

import { CorreoModule } from '../../common/correo/correo.module.js';
import { ReportesModule } from '../reportes/reportes.module.js';
import { CapacitacionesController, RolesCapacitacionGuard } from './capacitaciones.controller.js';
import { CapacitacionesService } from './capacitaciones.service.js';
import { MoodleService } from './moodle.service.js';
import { PlanCapacitacionesService } from './plan-capacitaciones.service.js';
import { RecordatoriosTarea } from './recordatorios.tarea.js';
import { ReporteCapacitacionesService } from './reporte-capacitaciones.service.js';

@Module({
  imports: [ReportesModule, CorreoModule],
  providers: [
    CapacitacionesService,
    ReporteCapacitacionesService,
    PlanCapacitacionesService,
    RecordatoriosTarea,
    MoodleService,
    RolesCapacitacionGuard,
  ],
  controllers: [CapacitacionesController],
})
export class CapacitacionesModule {}
