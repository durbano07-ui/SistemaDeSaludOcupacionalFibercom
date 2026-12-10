import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CABECERA_ACCESO_BD,
  type ConsultaRegistros,
  consultaRegistrosSchema,
  datosRegistroSchema,
  listaTablasSchema,
  paginaRegistrosSchema,
  registroSchema,
  solicitarCodigoRespuestaSchema,
  tablaEstructuraSchema,
  type VerificarCodigoDatos,
  verificarCodigoRespuestaSchema,
  verificarCodigoSchema,
} from '@smo/shared';

import { esquemaOpenApi } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { UsuarioPeticion } from '../auth/auth.types.js';
import { RequierePermiso } from '../auth/decoradores/requiere-permiso.decorator.js';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator.js';
import { AccesoBdGuard } from './acceso-bd.guard.js';
import { BaseDatosService } from './base-datos.service.js';
import { TablasService } from './tablas.service.js';

@ApiTags('Base de datos')
@ApiBearerAuth()
@RequierePermiso('base_datos')
@Controller('base-datos')
export class BaseDatosController {
  constructor(
    private readonly baseDatos: BaseDatosService,
    private readonly tablas: TablasService,
  ) {}

  @Post('codigo')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Envía un código de verificación al correo del usuario',
    description:
      'Código de 6 dígitos, válido 2 minutos; reemplaza al anterior. 429 si se pide antes de ' +
      '30 s o más de 5 veces en 15 min; 409 sin correo registrado; 503 sin SMTP.',
  })
  @ApiOkResponse({ schema: esquemaOpenApi(solicitarCodigoRespuestaSchema) })
  solicitarCodigo(@UsuarioActual() usuario: UsuarioPeticion) {
    return this.baseDatos.solicitarCodigo(usuario.idUsuario, usuario.idSesion.toString());
  }

  @Post('verificar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Verifica el código y entrega el token de acceso a la base de datos',
    description:
      'El token (15 min, atado a la sesión) va en la cabecera `X-Acceso-BD` de las demás rutas. ' +
      '400 si el código es incorrecto o venció (no 401: la sesión sigue válida); tras 5 intentos ' +
      'fallidos el código se anula.',
  })
  @ApiBody({ schema: esquemaOpenApi(verificarCodigoSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(verificarCodigoRespuestaSchema) })
  verificar(
    @UsuarioActual() usuario: UsuarioPeticion,
    @Body(new ZodValidationPipe(verificarCodigoSchema)) { codigo }: VerificarCodigoDatos,
  ) {
    return this.baseDatos.verificarCodigo(usuario.idUsuario, usuario.idSesion.toString(), codigo);
  }

  // ------------------------------------------- CRUD (con el token de acceso)

  @Get('tablas')
  @UseGuards(AccesoBdGuard)
  @ApiHeader({ name: CABECERA_ACCESO_BD, required: true })
  @ApiOperation({ summary: 'Tablas disponibles, con su modo (edición o lectura) y filas' })
  @ApiOkResponse({ schema: esquemaOpenApi(listaTablasSchema) })
  listar() {
    return this.tablas.listar();
  }

  @Get('tablas/:tabla')
  @UseGuards(AccesoBdGuard)
  @ApiHeader({ name: CABECERA_ACCESO_BD, required: true })
  @ApiOperation({
    summary: 'Estructura de la tabla (columnas, tipos, claves y referencias)',
    description: 'Se audita como "abrir la tabla". 404 si la tabla no está en la lista.',
  })
  @ApiOkResponse({ schema: esquemaOpenApi(tablaEstructuraSchema) })
  estructura(@Param('tabla') tabla: string) {
    return this.tablas.estructura(tabla);
  }

  @Get('tablas/:tabla/registros')
  @UseGuards(AccesoBdGuard)
  @ApiHeader({ name: CABECERA_ACCESO_BD, required: true })
  @ApiOperation({
    summary: 'Registros de la tabla, paginados (máximo 100 por página)',
    description: '`buscar` busca en las columnas de texto; `orden=columna` o `orden=-columna`.',
  })
  @ApiOkResponse({ schema: esquemaOpenApi(paginaRegistrosSchema) })
  registros(
    @Param('tabla') tabla: string,
    @Query(new ZodValidationPipe(consultaRegistrosSchema)) consulta: ConsultaRegistros,
  ) {
    return this.tablas.registros(tabla, consulta);
  }

  @Post('tablas/:tabla/registros')
  @UseGuards(AccesoBdGuard)
  @ApiHeader({ name: CABECERA_ACCESO_BD, required: true })
  @ApiOperation({
    summary: 'Crea un registro (solo tablas editables)',
    description: '403 en tablas de solo lectura; 409 si repite un valor único.',
  })
  @ApiBody({ schema: esquemaOpenApi(datosRegistroSchema, 'input') })
  @ApiCreatedResponse({ schema: esquemaOpenApi(registroSchema) })
  crear(@Param('tabla') tabla: string, @Body() cuerpo: unknown) {
    return this.tablas.crear(tabla, cuerpo);
  }

  @Patch('tablas/:tabla/registros/:id')
  @UseGuards(AccesoBdGuard)
  @ApiHeader({ name: CABECERA_ACCESO_BD, required: true })
  @ApiOperation({
    summary: 'Edita un registro por su clave primaria (solo tablas editables)',
    description: 'La clave primaria no se puede cambiar. 404 si no existe.',
  })
  @ApiBody({ schema: esquemaOpenApi(datosRegistroSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(registroSchema) })
  actualizar(@Param('tabla') tabla: string, @Param('id') id: string, @Body() cuerpo: unknown) {
    return this.tablas.actualizar(tabla, id, cuerpo);
  }
}
