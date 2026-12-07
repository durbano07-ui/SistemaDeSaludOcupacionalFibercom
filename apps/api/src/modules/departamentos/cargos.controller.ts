import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type CargoDatos,
  cargoRespuestaSchema,
  cargoSchema,
  type EstadoOrganizacion,
  estadoOrganizacionSchema,
} from '@smo/shared';

import { idPipe } from '../../common/fechas.js';
import { esquemaOpenApi } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { RequierePermiso } from '../auth/decoradores/requiere-permiso.decorator.js';
import { DepartamentosService } from './departamentos.service.js';

@ApiTags('Departamentos y cargos')
@ApiBearerAuth()
@RequierePermiso('usuarios')
@Controller('cargos')
export class CargosController {
  constructor(private readonly servicio: DepartamentosService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Crear un cargo' })
  @ApiBody({ schema: esquemaOpenApi(cargoSchema, 'input') })
  @ApiCreatedResponse({ schema: esquemaOpenApi(cargoRespuestaSchema) })
  crear(@Body(new ZodValidationPipe(cargoSchema)) datos: CargoDatos) {
    return this.servicio.crearCargo(datos);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Editar un cargo' })
  @ApiBody({ schema: esquemaOpenApi(cargoSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(cargoRespuestaSchema) })
  editar(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(cargoSchema)) datos: CargoDatos,
  ) {
    return this.servicio.editarCargo(id, datos);
  }

  @Patch(':id/estado')
  @ApiOperation({ summary: 'Activar o desactivar un cargo' })
  @ApiBody({ schema: esquemaOpenApi(estadoOrganizacionSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(cargoRespuestaSchema) })
  cambiarEstado(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(estadoOrganizacionSchema))
    { estado }: { estado: EstadoOrganizacion },
  ) {
    return this.servicio.cambiarEstadoCargo(id, estado);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar un cargo' })
  @ApiNoContentResponse({ description: 'Cargo eliminado' })
  eliminar(@Param('id', idPipe) id: number) {
    return this.servicio.eliminarCargo(id);
  }
}
