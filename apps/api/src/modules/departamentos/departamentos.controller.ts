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
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type DepartamentoDatos,
  departamentoRespuestaSchema,
  departamentoSchema,
  type EstadoOrganizacion,
  estadoOrganizacionSchema,
  listaDepartamentosSchema,
} from '@smo/shared';

import { idPipe } from '../../common/fechas.js';
import { esquemaOpenApi } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { RequierePermiso } from '../auth/decoradores/requiere-permiso.decorator.js';
import { DepartamentosService } from './departamentos.service.js';

@ApiTags('Departamentos y cargos')
@ApiBearerAuth()
@RequierePermiso('usuarios')
@Controller('departamentos')
export class DepartamentosController {
  constructor(private readonly servicio: DepartamentosService) {}

  @Get()
  @ApiOperation({ summary: 'Listar departamentos y sus cargos' })
  @ApiOkResponse({ schema: esquemaOpenApi(listaDepartamentosSchema) })
  listar() {
    return this.servicio.listar();
  }
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Crear un departamento' })
  @ApiBody({ schema: esquemaOpenApi(departamentoSchema, 'input') })
  @ApiCreatedResponse({ schema: esquemaOpenApi(departamentoRespuestaSchema) })
  crear(@Body(new ZodValidationPipe(departamentoSchema)) datos: DepartamentoDatos) {
    return this.servicio.crearDepartamento(datos);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Renombrar un departamento' })
  @ApiBody({ schema: esquemaOpenApi(departamentoSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(departamentoRespuestaSchema) })
  renombrar(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(departamentoSchema)) datos: DepartamentoDatos,
  ) {
    return this.servicio.renombrarDepartamento(id, datos);
  }

  @Patch(':id/estado')
  @ApiOperation({ summary: 'Activar o desactivar un departamento' })
  @ApiBody({ schema: esquemaOpenApi(estadoOrganizacionSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(departamentoRespuestaSchema) })
  cambiarEstado(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(estadoOrganizacionSchema))
    { estado }: { estado: EstadoOrganizacion },
  ) {
    return this.servicio.cambiarEstadoDepartamento(id, estado);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar un departamento' })
  @ApiNoContentResponse({ description: 'Departamento eliminado' })
  eliminar(@Param('id', idPipe) id: number) {
    return this.servicio.eliminarDepartamento(id);
  }
}
