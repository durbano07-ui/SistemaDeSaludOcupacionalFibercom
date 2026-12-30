import { type DynamicModule, Global, Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { LoggerModule } from 'nestjs-pino';

import { PdfModule } from './common/pdf/pdf.module.js';
import { ENTORNO, type Entorno } from './config/entorno.js';
import { AtencionVirtualModule } from './modules/atencion-virtual/atencion-virtual.module.js';
import { AtencionesModule } from './modules/atenciones/atenciones.module.js';
import { AuditoriaModule } from './modules/auditoria/auditoria.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { BaseDatosModule } from './modules/base-datos/base-datos.module.js';
import { BasesModule } from './modules/bases/bases.module.js';
import { CapacitacionesModule } from './modules/capacitaciones/capacitaciones.module.js';
import { CatalogosModule } from './modules/catalogos/catalogos.module.js';
import { DepartamentosModule } from './modules/departamentos/departamentos.module.js';
import { EstadisticasModule } from './modules/estadisticas/estadisticas.module.js';
import { HistoriaClinicaModule } from './modules/historia-clinica/historia-clinica.module.js';
import { LogsModule } from './modules/logs/logs.module.js';
import { PacientesModule } from './modules/pacientes/pacientes.module.js';
import { ReportesModule } from './modules/reportes/reportes.module.js';
import { SaludModule } from './modules/salud/salud.module.js';
import { TutorialesModule } from './modules/tutoriales/tutoriales.module.js';
import { UsuariosModule } from './modules/usuarios/usuarios.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Global()
@Module({})
export class AppModule {
  /** Registra la aplicación con el entorno ya validado. */
  static registrar(entorno: Entorno): DynamicModule {
    return {
      module: AppModule,
      imports: [
        LoggerModule.forRoot({
          pinoHttp: {
            level: entorno.LOG_LEVEL,
            // Solo lo necesario: sin cabeceras (evita registrar tokens o cookies).
            serializers: {
              req: (req: { id: unknown; method: string; url: string }) => ({
                id: req.id,
                method: req.method,
                url: req.url,
              }),
              res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
            },
            transport:
              entorno.NODE_ENV === 'development'
                ? {
                    target: 'pino-pretty',
                    options: { singleLine: true, translateTime: 'SYS:HH:MM:ss' },
                  }
                : undefined,
          },
        }),
        ScheduleModule.forRoot(),
        PrismaModule,
        AuditoriaModule,
        AuthModule,
        HistoriaClinicaModule,
        SaludModule,
        UsuariosModule,
        CatalogosModule,
        PacientesModule,
        AtencionesModule,
        AtencionVirtualModule,
        PdfModule,
        ReportesModule,
        EstadisticasModule,
        BasesModule,
        DepartamentosModule,
        LogsModule,
        BaseDatosModule,
        CapacitacionesModule,
        TutorialesModule,
      ],
      providers: [{ provide: ENTORNO, useValue: entorno }],
      exports: [ENTORNO],
    };
  }
}
