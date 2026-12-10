import { Module } from '@nestjs/common';

import { CorreoModule } from '../../common/correo/correo.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AccesoBdGuard } from './acceso-bd.guard.js';
import { BaseDatosController } from './base-datos.controller.js';
import { BaseDatosService } from './base-datos.service.js';
import { TablasService } from './tablas.service.js';

@Module({
  imports: [CorreoModule, AuthModule],
  providers: [BaseDatosService, TablasService, AccesoBdGuard],
  controllers: [BaseDatosController],
})
export class BaseDatosModule {}
