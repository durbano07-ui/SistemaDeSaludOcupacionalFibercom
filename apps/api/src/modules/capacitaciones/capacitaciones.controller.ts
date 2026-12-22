import {
  BadRequestException,
  Body,
  type CanActivate,
  Controller,
  Delete,
  type ExecutionContext,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type CapacitacionEdicion,
  capacitacionEdicionSchema,
  capacitacionRespuestaSchema,
  type CodigoRol,
  type FiltrosCapacitaciones,
  filtrosCapacitacionesSchema,
  LIMITES_CAPACITACION,
  listaAnexosCapacitacionSchema,
  listaCapacitacionesSchema,
  listaPersonalCapacitacionSchema,
  listaTemasGuardadosSchema,
  type NuevaCapacitacion,
  nuevaCapacitacionSchema,
} from '@smo/shared';

import { idPipe } from '../../common/fechas.js';
import { esquemaOpenApi } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { UsuarioPeticion } from '../auth/auth.types.js';
import {
  type PeticionAutenticada,
  UsuarioActual,
} from '../auth/decoradores/usuario-actual.decorator.js';
import { CapacitacionesService } from './capacitaciones.service.js';
import {
  type ArchivoSubido,
  MAXIMO_ARCHIVOS,
  MAXIMO_BYTES_ANEXO,
  MAXIMO_BYTES_ARCHIVO,
} from './material-capacitacion.js';

/** Quienes entran a /medico en la web. No hay un permiso propio (sería un cambio en la base). */
const ROLES: readonly CodigoRol[] = ['medico_ocupacional', 'apoyo'];

@Injectable()
export class RolesCapacitacionGuard implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    const usuario = contexto.switchToHttp().getRequest<PeticionAutenticada>().usuario;
    if (!usuario || !ROLES.includes(usuario.rol)) {
      throw new ForbiddenException('No tienes permiso para realizar esta acción.');
    }
    return true;
  }
}

/** Campo `datos` del multipart: JSON de NuevaCapacitacion. */
function leerJson(valor: unknown): unknown {
  if (typeof valor !== 'string') return valor;
  try {
    return JSON.parse(valor);
  } catch {
    throw new BadRequestException('El campo «datos» no es un JSON válido');
  }
}

@ApiTags('Capacitaciones')
@ApiBearerAuth()
@UseGuards(RolesCapacitacionGuard)
@Controller('capacitaciones')
export class CapacitacionesController {
  constructor(private readonly capacitaciones: CapacitacionesService) {}

  @Get()
  @ApiOperation({ summary: 'Listar las capacitaciones de un año o de un mes' })
  @ApiOkResponse({ schema: esquemaOpenApi(listaCapacitacionesSchema) })
  listar(
    @Query(new ZodValidationPipe(filtrosCapacitacionesSchema)) filtros: FiltrosCapacitaciones,
  ) {
    return this.capacitaciones.listar(filtros);
  }

  @Get('personal')
  @ApiOperation({ summary: 'Personal activo que se puede matricular' })
  @ApiOkResponse({ schema: esquemaOpenApi(listaPersonalCapacitacionSchema) })
  personal() {
    return this.capacitaciones.personal();
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FilesInterceptor('archivos', MAXIMO_ARCHIVOS, {
      // En memoria: se validan antes de escribir nada en disco.
      limits: { fileSize: MAXIMO_BYTES_ARCHIVO, files: MAXIMO_ARCHIVOS, fields: 1 },
    }),
  )
  @ApiOperation({ summary: 'Crear una capacitación con su material y su matrícula' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['datos'],
      properties: {
        datos: { type: 'string', description: 'JSON de NuevaCapacitacion' },
        archivos: { type: 'array', items: { type: 'string', format: 'binary' } },
      },
    },
  })
  @ApiCreatedResponse({ schema: esquemaOpenApi(capacitacionRespuestaSchema) })
  crear(
    @Body('datos', { transform: leerJson }, new ZodValidationPipe(nuevaCapacitacionSchema))
    datos: NuevaCapacitacion,
    @UploadedFiles() archivos: ArchivoSubido[] | undefined,
    @UsuarioActual() usuario: UsuarioPeticion,
  ) {
    return this.capacitaciones.crear(datos, archivos ?? [], usuario.idUsuario);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Editar los datos generales de una capacitación' })
  @ApiBody({ schema: esquemaOpenApi(capacitacionEdicionSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(capacitacionRespuestaSchema) })
  actualizar(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(capacitacionEdicionSchema)) datos: CapacitacionEdicion,
  ) {
    return this.capacitaciones.actualizar(id, datos);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar una capacitación y su material' })
  eliminar(@Param('id', idPipe) id: number) {
    return this.capacitaciones.eliminar(id);
  }

  @Get(':id/informe')
  @ApiOperation({ summary: 'Informe de capacitación en PDF (con el anexo fotográfico)' })
  async informe(@Param('id', idPipe) id: number, @UsuarioActual() usuario: UsuarioPeticion) {
    const pdf = await this.capacitaciones.informe(id, usuario.idUsuario);
    return new StreamableFile(pdf.contenido, {
      type: 'application/pdf',
      disposition: `attachment; filename="${pdf.nombre}"`,
      length: pdf.contenido.length,
    });
  }

  @Get(':id/temas')
  @ApiOperation({ summary: 'Subtemas de una capacitación, para editarlos' })
  @ApiOkResponse({ schema: esquemaOpenApi(listaTemasGuardadosSchema) })
  temas(@Param('id', idPipe) id: number) {
    return this.capacitaciones.temas(id);
  }

  @Get(':id/anexos')
  @ApiOperation({ summary: 'Anexos fotográficos de una capacitación' })
  @ApiOkResponse({ schema: esquemaOpenApi(listaAnexosCapacitacionSchema) })
  anexos(@Param('id', idPipe) id: number) {
    return this.capacitaciones.anexos(id);
  }

  @Get(':id/anexos/:idAnexo')
  @ApiOperation({ summary: 'La foto de un anexo (image/jpeg o image/png)' })
  async imagenAnexo(@Param('id', idPipe) id: number, @Param('idAnexo', idPipe) idAnexo: number) {
    const imagen = await this.capacitaciones.imagenAnexo(id, idAnexo);
    return new StreamableFile(imagen.contenido, {
      type: imagen.tipo,
      disposition: 'inline',
      length: imagen.contenido.length,
    });
  }

  @Post(':id/anexos')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FilesInterceptor('fotos', LIMITES_CAPACITACION.anexos, {
      limits: {
        fileSize: MAXIMO_BYTES_ANEXO,
        files: LIMITES_CAPACITACION.anexos,
        fields: 0,
      },
    }),
  )
  @ApiOperation({ summary: 'Subir anexos fotográficos (JPG o PNG)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['fotos'],
      properties: { fotos: { type: 'array', items: { type: 'string', format: 'binary' } } },
    },
  })
  @ApiCreatedResponse({ schema: esquemaOpenApi(listaAnexosCapacitacionSchema) })
  subirAnexos(
    @Param('id', idPipe) id: number,
    @UploadedFiles() fotos: ArchivoSubido[] | undefined,
    @UsuarioActual() usuario: UsuarioPeticion,
  ) {
    return this.capacitaciones.subirAnexos(id, fotos ?? [], usuario.idUsuario);
  }

  @Delete(':id/anexos/:idAnexo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar un anexo fotográfico' })
  eliminarAnexo(@Param('id', idPipe) id: number, @Param('idAnexo', idPipe) idAnexo: number) {
    return this.capacitaciones.eliminarAnexo(id, idAnexo);
  }
}
