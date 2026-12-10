import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  consultaReunionPendienteSchema,
  type IniciarAtencionVirtual,
  iniciarAtencionVirtualSchema,
  reunionPendienteSchema,
  reunionVirtualSchema,
} from '@smo/shared';

import { idPipe } from '../../common/fechas.js';
import { esquemaOpenApi } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { UsuarioPeticion } from '../auth/auth.types.js';
import { RequierePermiso } from '../auth/decoradores/requiere-permiso.decorator.js';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator.js';
import { AtencionVirtualService } from './atencion-virtual.service.js';

@ApiTags('Atención virtual')
@ApiBearerAuth()
@RequierePermiso('atenciones')
@Controller('atenciones-virtuales')
export class AtencionVirtualController {
  constructor(private readonly atencionVirtual: AtencionVirtualService) {}

  @Post()
  @ApiOperation({
    summary: 'Inicia una atención virtual con Google Meet',
    description:
      'Crea la reunión en el calendario de la cuenta de Google del consultorio (el paciente y el ' +
      'médico como invitados) y envía el enlace al correo registrado del paciente. Si el correo ' +
      'falla la reunión igual se crea (`estadoEnvio: fallido`). 404 si el paciente no existe; ' +
      '409 si está inactivo o no tiene correo; 503 sin Google o sin SMTP; 502 si Google falla.',
  })
  @ApiBody({ schema: esquemaOpenApi(iniciarAtencionVirtualSchema, 'input') })
  @ApiCreatedResponse({ schema: esquemaOpenApi(reunionVirtualSchema) })
  iniciar(
    @UsuarioActual() usuario: UsuarioPeticion,
    @Body(new ZodValidationPipe(iniciarAtencionVirtualSchema))
    { idPaciente }: IniciarAtencionVirtual,
  ) {
    return this.atencionVirtual.iniciar(idPaciente, usuario.idUsuario);
  }

  @Get('pendiente')
  @ApiOperation({
    summary: 'Reunión del médico con el paciente que todavía no tiene atención registrada',
    description: 'La más reciente de las últimas horas, o `{ reunion: null }`.',
  })
  @ApiOkResponse({ schema: esquemaOpenApi(reunionPendienteSchema) })
  pendiente(
    @UsuarioActual() usuario: UsuarioPeticion,
    @Query(new ZodValidationPipe(consultaReunionPendienteSchema))
    { idPaciente }: { idPaciente: number },
  ) {
    return this.atencionVirtual.pendiente(idPaciente, usuario.idUsuario);
  }

  @Post(':id/reenviar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reenvía el enlace al correo registrado del paciente',
    description: '409 sin correo; 503 sin SMTP; 502 si el servidor de correo lo rechaza.',
  })
  @ApiOkResponse({ schema: esquemaOpenApi(reunionVirtualSchema) })
  reenviar(@UsuarioActual() usuario: UsuarioPeticion, @Param('id', idPipe) id: number) {
    return this.atencionVirtual.reenviar(id, usuario.idUsuario);
  }
}
