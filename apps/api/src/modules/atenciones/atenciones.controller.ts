import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AtencionDetalle,
  atencionDetalleSchema,
  type AtencionRegistrada,
  atencionRegistradaSchema,
  type Certificado,
  certificadoSchema,
  type EnvioDocumento,
  envioDocumentoSchema,
  type EnvioRespuesta,
  envioRespuestaSchema,
  type NuevaAtencion,
  nuevaAtencionSchema,
} from '@smo/shared';

import { idPipe } from '../../common/fechas.js';
import { esquemaOpenApi } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { UsuarioPeticion } from '../auth/auth.types.js';
import { RequierePermiso } from '../auth/decoradores/requiere-permiso.decorator.js';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator.js';
import { AtencionesService } from './atenciones.service.js';

@ApiTags('Atenciones')
@ApiBearerAuth()
@Controller('atenciones')
export class AtencionesController {
  constructor(private readonly atenciones: AtencionesService) {}

  @Post()
  @RequierePermiso('atenciones')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Registra una atención completa (caso, evolución, receta, certificado)',
    description:
      'Todo en una transacción. 409 si la subsecuente no tiene caso abierto; 422 si hay alerta ' +
      'de alergia sin "recetarDeTodosModos".',
  })
  @ApiBody({ schema: esquemaOpenApi(nuevaAtencionSchema, 'input') })
  @ApiCreatedResponse({ schema: esquemaOpenApi(atencionRegistradaSchema) })
  registrar(
    @Body(new ZodValidationPipe(nuevaAtencionSchema)) datos: NuevaAtencion,
    @UsuarioActual() usuario: UsuarioPeticion,
  ): Promise<AtencionRegistrada> {
    return this.atenciones.registrar(datos, usuario.idUsuario);
  }

  @Get(':id')
  @RequierePermiso('datos_clinicos')
  @ApiOperation({ summary: 'Detalle de una atención (para ver la receta o el certificado)' })
  @ApiOkResponse({ schema: esquemaOpenApi(atencionDetalleSchema) })
  detalle(@Param('id', idPipe) id: number): Promise<AtencionDetalle> {
    return this.atenciones.detalle(id);
  }

  @Post(':id/certificado')
  @RequierePermiso('atenciones')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Emite el certificado de reposo de una atención que no lo tiene',
    description:
      'Uno por atención: 409 si ya lo tiene. La fecha de fin la calcula la API (RN-08); el ' +
      'reposo no puede empezar antes del día de la atención (400). Devuelve el detalle.',
  })
  @ApiBody({ schema: esquemaOpenApi(certificadoSchema, 'input') })
  @ApiCreatedResponse({ schema: esquemaOpenApi(atencionDetalleSchema) })
  emitirCertificado(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(certificadoSchema)) datos: Certificado,
  ): Promise<AtencionDetalle> {
    return this.atenciones.emitirCertificado(id, datos);
  }

  @Post(':id/enviar')
  @RequierePermiso('atenciones')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Envía la receta o el certificado de la atención al correo del paciente',
    description:
      'Genera el PDF y lo envía al correo registrado del paciente. 404 si la atención no existe; ' +
      '409 si no tiene ese documento o el paciente no tiene correo; 503 si el correo no está ' +
      'configurado; 502 si el servidor de correo lo rechaza (el intento queda como fallido).',
  })
  @ApiBody({ schema: esquemaOpenApi(envioDocumentoSchema, 'input') })
  @ApiCreatedResponse({ schema: esquemaOpenApi(envioRespuestaSchema) })
  enviar(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(envioDocumentoSchema)) datos: EnvioDocumento,
    @UsuarioActual() usuario: UsuarioPeticion,
  ): Promise<EnvioRespuesta> {
    return this.atenciones.enviarDocumento(id, datos, usuario.idUsuario);
  }
}
