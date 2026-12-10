import {
  BadRequestException,
  Controller,
  Get,
  Param,
  type PipeTransform,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  accesosFallidosSchema,
  consultaAccesosFallidosSchema,
  consultaAuditoriaSchema,
  consultaSesionesSchema,
  detalleAuditoriaSchema,
  filtrosAuditoriaSchema,
  listaAuditoriaSchema,
  listaSesionesSchema,
  opcionesLogsSchema,
} from '@smo/shared';
import type { Response } from 'express';
import type { z } from 'zod';

import { esquemaOpenApi } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { UsuarioPeticion } from '../auth/auth.types.js';
import { RequierePermiso } from '../auth/decoradores/requiere-permiso.decorator.js';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator.js';
import { LogsService } from './logs.service.js';

/** Id de la auditoría (BIGINT UNSIGNED) como bigint; 400 si no es un número. */
class IdAuditoriaPipe implements PipeTransform<string, bigint> {
  transform(valor: string): bigint {
    if (!/^\d{1,19}$/.test(valor) || BigInt(valor) === 0n) {
      throw new BadRequestException('El id del registro no es válido');
    }
    return BigInt(valor);
  }
}

@ApiTags('Logs del administrador')
@ApiBearerAuth()
@RequierePermiso('supervision')
@Controller('logs')
export class LogsController {
  constructor(private readonly logs: LogsService) {}

  @Get('opciones')
  @ApiOperation({ summary: 'Usuarios y módulos para los filtros' })
  @ApiOkResponse({ schema: esquemaOpenApi(opcionesLogsSchema) })
  opciones() {
    return this.logs.opciones();
  }

  @Get('auditoria')
  @ApiOperation({ summary: 'Registro de auditoría, filtrado y paginado (más reciente primero)' })
  @ApiOkResponse({ schema: esquemaOpenApi(listaAuditoriaSchema) })
  auditoria(
    @Query(new ZodValidationPipe(consultaAuditoriaSchema))
    consulta: z.output<typeof consultaAuditoriaSchema>,
  ) {
    return this.logs.auditoriaLista(consulta);
  }

  @Get('auditoria/excel')
  @ApiOperation({
    summary: 'Exporta la auditoría filtrada a Excel',
    description: 'Hasta 10 000 registros, los más recientes. La exportación queda auditada.',
  })
  async exportar(
    @Query(new ZodValidationPipe(filtrosAuditoriaSchema))
    filtros: z.output<typeof filtrosAuditoriaSchema>,
    @UsuarioActual() usuario: UsuarioPeticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<StreamableFile> {
    const archivo = await this.logs.exportar(filtros, usuario.idUsuario);
    respuesta.setHeader('Cache-Control', 'no-store');
    return new StreamableFile(archivo.contenido, {
      type: archivo.tipoContenido,
      disposition: `attachment; filename="${archivo.nombre}"`,
      length: archivo.contenido.length,
    });
  }

  @Get('auditoria/:id')
  @ApiOperation({ summary: 'Un registro de auditoría con el valor anterior y el nuevo' })
  @ApiOkResponse({ schema: esquemaOpenApi(detalleAuditoriaSchema) })
  detalle(@Param('id', new IdAuditoriaPipe()) id: bigint) {
    return this.logs.auditoriaDetalle(id);
  }

  @Get('sesiones')
  @ApiOperation({ summary: 'Sesiones de los usuarios, de la más reciente a la más antigua' })
  @ApiOkResponse({ schema: esquemaOpenApi(listaSesionesSchema) })
  sesiones(
    @Query(new ZodValidationPipe(consultaSesionesSchema))
    consulta: z.output<typeof consultaSesionesSchema>,
  ) {
    return this.logs.sesiones(consulta);
  }

  @Get('accesos-fallidos')
  @ApiOperation({ summary: 'Resumen de inicios de sesión fallidos y cuentas bloqueadas' })
  @ApiOkResponse({ schema: esquemaOpenApi(accesosFallidosSchema) })
  accesosFallidos(
    @Query(new ZodValidationPipe(consultaAccesosFallidosSchema))
    consulta: z.output<typeof consultaAccesosFallidosSchema>,
  ) {
    return this.logs.accesosFallidos(consulta);
  }
}
