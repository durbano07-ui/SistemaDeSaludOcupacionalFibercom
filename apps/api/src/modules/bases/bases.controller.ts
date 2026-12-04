import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type BaseDatos, baseRespuestaSchema, baseSchema, listaBasesSchema } from '@smo/shared';

import { idPipe } from '../../common/fechas.js';
import { esquemaOpenApi } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { UsuarioPeticion } from '../auth/auth.types.js';
import { RequierePermiso } from '../auth/decoradores/requiere-permiso.decorator.js';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator.js';
import { BasesService } from './bases.service.js';

@ApiTags('Bases')
@ApiBearerAuth()
@RequierePermiso('usuarios')
@Controller('bases')
export class BasesController {
  constructor(private readonly basesService: BasesService) {}

  @Get()
  @ApiOperation({ summary: 'Listar bases' })
  @ApiOkResponse({ schema: esquemaOpenApi(listaBasesSchema) })
  listar() {
    return this.basesService.listar();
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Crear una base' })
  @ApiBody({ schema: esquemaOpenApi(baseSchema, 'input') })
  @ApiCreatedResponse({ schema: esquemaOpenApi(baseRespuestaSchema) })
  crear(
    @Body(new ZodValidationPipe(baseSchema)) datos: BaseDatos,
    @UsuarioActual() usuario: UsuarioPeticion,
  ) {
    return this.basesService.crear(datos, usuario.idUsuario);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar una base' })
  @ApiBody({ schema: esquemaOpenApi(baseSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(baseRespuestaSchema) })
  actualizar(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(baseSchema)) datos: BaseDatos,
  ) {
    return this.basesService.actualizar(id, datos);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar una base' })
  eliminar(@Param('id', idPipe) id: number) {
    return this.basesService.eliminar(id);
  }
}
