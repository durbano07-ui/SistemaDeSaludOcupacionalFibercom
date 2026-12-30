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
  ParseEnumPipe,
  Patch,
  Post,
  Put,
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
  type AccesoMoodle,
  accesoMoodleSchema,
  calificacionesCapacitacionesSchema,
  type CapacitacionEdicion,
  capacitacionEdicionSchema,
  capacitacionRespuestaSchema,
  type CodigoRol,
  enlaceMoodleSchema,
  type FiltrosCapacitaciones,
  filtrosCapacitacionesSchema,
  filtrosPlanSchema,
  filtrosReporteCapacitacionesSchema,
  itemPlanSchema,
  LIMITES_CAPACITACION,
  listaAnexosCapacitacionSchema,
  listaAsistentesSchema,
  listaCapacitacionesSchema,
  listaPersonalCapacitacionSchema,
  listaTemasGuardadosSchema,
  type NuevaCapacitacion,
  nuevaCapacitacionSchema,
  type NuevoItemPlan,
  nuevoItemPlanSchema,
  planAnualSchema,
  reporteCapacitacionesSchema,
  type TomaAsistencia,
  tomaAsistenciaSchema,
} from '@smo/shared';

import { idPipe } from '../../common/fechas.js';
import { esquemaOpenApi } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { UsuarioPeticion } from '../auth/auth.types.js';
import {
  type PeticionAutenticada,
  UsuarioActual,
} from '../auth/decoradores/usuario-actual.decorator.js';
import type { ArchivoExportado, Formato } from '../reportes/exportacion/exportaciones.service.js';
import { CapacitacionesService } from './capacitaciones.service.js';
import {
  type ArchivoSubido,
  MAXIMO_ARCHIVOS,
  MAXIMO_BYTES_ANEXO,
  MAXIMO_BYTES_ARCHIVO,
} from './material-capacitacion.js';
import { PlanCapacitacionesService } from './plan-capacitaciones.service.js';
import { ReporteCapacitacionesService } from './reporte-capacitaciones.service.js';

/** Descarga de un reporte exportado. */
const archivo = (a: ArchivoExportado) =>
  new StreamableFile(a.contenido, {
    type: a.tipoContenido,
    disposition: `attachment; filename="${a.nombre}"`,
    length: a.contenido.length,
  });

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
  constructor(
    private readonly capacitaciones: CapacitacionesService,
    private readonly reportes: ReporteCapacitacionesService,
    private readonly planes: PlanCapacitacionesService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Listar las capacitaciones de un año o de un mes' })
  @ApiOkResponse({ schema: esquemaOpenApi(listaCapacitacionesSchema) })
  listar(
    @Query(new ZodValidationPipe(filtrosCapacitacionesSchema)) filtros: FiltrosCapacitaciones,
  ) {
    return this.capacitaciones.listar(filtros);
  }

  @Get('reporte')
  @ApiOperation({ summary: 'Reporte del año: capacitaciones y asistencia' })
  @ApiOkResponse({ schema: esquemaOpenApi(reporteCapacitacionesSchema) })
  reporte(
    @Query(new ZodValidationPipe(filtrosReporteCapacitacionesSchema)) { anio }: { anio: number },
  ) {
    return this.reportes.reporte(anio);
  }

  @Get('reporte/:formato')
  @ApiOperation({ summary: 'Exporta el reporte del año a Excel o PDF' })
  async exportarReporte(
    @Param('formato', new ParseEnumPipe(['excel', 'pdf'])) formato: Formato,
    @Query(new ZodValidationPipe(filtrosReporteCapacitacionesSchema)) { anio }: { anio: number },
    @UsuarioActual() usuario: UsuarioPeticion,
  ) {
    return archivo(await this.reportes.exportar(anio, formato, usuario.idUsuario));
  }

  @Get('calificaciones')
  @ApiOperation({ summary: 'Notas del año (sobre 10) de los cursos de Moodle' })
  @ApiOkResponse({ schema: esquemaOpenApi(calificacionesCapacitacionesSchema) })
  calificaciones(
    @Query(new ZodValidationPipe(filtrosReporteCapacitacionesSchema)) { anio }: { anio: number },
  ) {
    return this.reportes.calificaciones(anio);
  }

  @Get('calificaciones/excel')
  @ApiOperation({ summary: 'Exporta las notas del año a Excel' })
  async exportarCalificaciones(
    @Query(new ZodValidationPipe(filtrosReporteCapacitacionesSchema)) { anio }: { anio: number },
    @UsuarioActual() usuario: UsuarioPeticion,
  ) {
    return archivo(await this.reportes.exportarCalificaciones(anio, usuario.idUsuario));
  }

  @Get('plan')
  @ApiOperation({ summary: 'Plan anual: lo planificado por mes y su cumplimiento' })
  @ApiOkResponse({ schema: esquemaOpenApi(planAnualSchema) })
  plan(@Query(new ZodValidationPipe(filtrosPlanSchema)) { anio }: { anio: number }) {
    return this.planes.plan(anio);
  }

  @Get('plan/:formato')
  @ApiOperation({ summary: 'Exporta el plan anual a Excel o PDF' })
  async exportarPlan(
    @Param('formato', new ParseEnumPipe(['excel', 'pdf'])) formato: Formato,
    @Query(new ZodValidationPipe(filtrosPlanSchema)) { anio }: { anio: number },
    @UsuarioActual() usuario: UsuarioPeticion,
  ) {
    return archivo(await this.planes.exportar(anio, formato, usuario.idUsuario));
  }

  @Post('plan')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Agregar una capacitación al plan anual' })
  @ApiOkResponse({ schema: esquemaOpenApi(itemPlanSchema) })
  crearPlan(@Body(new ZodValidationPipe(nuevoItemPlanSchema)) datos: NuevoItemPlan) {
    return this.planes.crear(datos);
  }

  @Patch('plan/:id')
  @ApiOperation({ summary: 'Editar una capacitación planificada o enlazarla con la ejecutada' })
  @ApiOkResponse({ schema: esquemaOpenApi(itemPlanSchema) })
  actualizarPlan(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(nuevoItemPlanSchema)) datos: NuevoItemPlan,
  ) {
    return this.planes.actualizar(id, datos);
  }

  @Delete('plan/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Quitar una capacitación del plan anual' })
  eliminarPlan(@Param('id', idPipe) id: number) {
    return this.planes.eliminar(id);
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

  @Post('moodle/acceso')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Enlace de un solo uso (1 minuto) para entrar a Moodle con la cuenta propia',
  })
  @ApiBody({ schema: esquemaOpenApi(accesoMoodleSchema) })
  @ApiOkResponse({ schema: esquemaOpenApi(enlaceMoodleSchema) })
  accesoMoodle(
    @UsuarioActual() usuario: UsuarioPeticion,
    @Body(new ZodValidationPipe(accesoMoodleSchema)) datos: AccesoMoodle,
  ) {
    return this.capacitaciones.accesoMoodle(usuario.idUsuario, datos);
  }

  @Post(':id/moodle')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Crear o completar el curso de Moodle de una capacitación' })
  @ApiOkResponse({ schema: esquemaOpenApi(capacitacionRespuestaSchema) })
  sincronizar(@Param('id', idPipe) id: number) {
    return this.capacitaciones.sincronizar(id);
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

  @Get(':id/asistencia')
  @ApiOperation({ summary: 'Personal matriculado, con su asistencia' })
  @ApiOkResponse({ schema: esquemaOpenApi(listaAsistentesSchema) })
  asistencia(@Param('id', idPipe) id: number) {
    return this.capacitaciones.asistencia(id);
  }

  @Put(':id/asistencia')
  @ApiOperation({ summary: 'Tomar o corregir la asistencia (desde el día de inicio)' })
  @ApiBody({ schema: esquemaOpenApi(tomaAsistenciaSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(capacitacionRespuestaSchema) })
  tomarAsistencia(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(tomaAsistenciaSchema)) datos: TomaAsistencia,
    @UsuarioActual() usuario: UsuarioPeticion,
  ) {
    return this.capacitaciones.tomarAsistencia(id, datos, usuario.idUsuario);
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
