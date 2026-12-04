import { Module } from '@nestjs/common';

import { HistoriaClinicaController } from './historia-clinica.controller.js';
import { HistoriaClinicaService } from './historia-clinica.service.js';

@Module({
  controllers: [HistoriaClinicaController],
  providers: [HistoriaClinicaService],
})
export class HistoriaClinicaModule {}
