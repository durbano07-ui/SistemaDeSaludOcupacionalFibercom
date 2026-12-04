import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type HistoriaDatos,
  type HistoriaDetalle,
  historiaDetalleSchema,
  historiaEntradaSchema,
} from '@smo/shared';

import { idPipe } from '../../common/fechas.js';
import { esquemaOpenApi } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { RequierePermiso } from '../auth/decoradores/requiere-permiso.decorator.js';
import { HistoriaClinicaService } from './historia-clinica.service.js';

@ApiTags('Historia clínica')
@ApiBearerAuth()
@Controller('pacientes/:id/historia')
export class HistoriaClinicaController {
  constructor(private readonly historia: HistoriaClinicaService) {}

  @Get()
  @RequierePermiso('datos_clinicos')
  @ApiOperation({ summary: 'Historia clínica del paciente' })
  @ApiOkResponse({ schema: esquemaOpenApi(historiaDetalleSchema) })
  obtener(@Param('id', idPipe) idPaciente: number): Promise<HistoriaDetalle> {
    return this.historia.obtener(idPaciente);
  }

  @Post()
  @RequierePermiso('historia_clinica')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Abrir la historia clínica del paciente' })
  @ApiBody({ schema: esquemaOpenApi(historiaEntradaSchema, 'input') })
  @ApiCreatedResponse({ schema: esquemaOpenApi(historiaDetalleSchema) })
  abrir(
    @Param('id', idPipe) idPaciente: number,
    @Body(new ZodValidationPipe(historiaEntradaSchema)) datos: HistoriaDatos,
  ): Promise<HistoriaDetalle> {
    return this.historia.abrir(idPaciente, datos);
  }

  @Patch()
  @RequierePermiso('historia_clinica')
  @ApiOperation({ summary: 'Editar la historia clínica del paciente' })
  @ApiBody({ schema: esquemaOpenApi(historiaEntradaSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(historiaDetalleSchema) })
  actualizar(
    @Param('id', idPipe) idPaciente: number,
    @Body(new ZodValidationPipe(historiaEntradaSchema)) datos: HistoriaDatos,
  ): Promise<HistoriaDetalle> {
    return this.historia.actualizar(idPaciente, datos);
  }
}
