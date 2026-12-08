import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { ReportesModule } from '../reportes/reportes.module.js';
import { EstadisticasController } from './estadisticas.controller.js';
import { EstadisticasService } from './estadisticas.service.js';
import { MedidorRendimiento } from './medidor-rendimiento.middleware.js';
import { MonitorRecursos } from './monitor-recursos.js';
import { RegistroRendimiento } from './registro-rendimiento.js';

@Module({
  imports: [AuthModule, ReportesModule],
  controllers: [EstadisticasController],
  providers: [RegistroRendimiento, MonitorRecursos, EstadisticasService],
})
export class EstadisticasModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Todas las peticiones, también las de rutas que no existen
    consumer.apply(MedidorRendimiento).forRoutes('*ruta');
  }
}
