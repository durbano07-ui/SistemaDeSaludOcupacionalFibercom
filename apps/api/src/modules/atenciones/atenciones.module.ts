import { Module } from '@nestjs/common';

import { CorreoModule } from '../../common/correo/correo.module.js';
import { AtencionesController } from './atenciones.controller.js';
import { AtencionesService } from './atenciones.service.js';
import { ConsultasAtencionesService } from './consultas-atenciones.service.js';

@Module({
  imports: [CorreoModule],
  controllers: [AtencionesController],
  providers: [AtencionesService, ConsultasAtencionesService],
  exports: [ConsultasAtencionesService],
})
export class AtencionesModule {}
