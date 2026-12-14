import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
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
  cambioContrasenaSchema,
  type ConsultaUsuarios,
  consultaUsuariosSchema,
  type EstadoUsuario,
  estadoUsuarioSchema,
  listaUsuariosSchema,
  opcionesUsuariosSchema,
  type PermisosExtra,
  permisosExtraSchema,
  type PersonalEdicion,
  personalEdicionSchema,
  type UsuarioEdicion,
  usuarioEdicionSchema,
  type UsuarioNuevo,
  usuarioNuevoSchema,
  usuarioRespuestaSchema,
} from '@smo/shared';

import { idPipe } from '../../common/fechas.js';
import { esquemaOpenApi } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { type UsuarioPeticion } from '../auth/auth.types.js';
import { RequierePermiso } from '../auth/decoradores/requiere-permiso.decorator.js';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator.js';
import { UsuariosService } from './usuarios.service.js';

@ApiTags('Usuarios')
@ApiBearerAuth()
@RequierePermiso('usuarios')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Get('opciones')
  @ApiOperation({ summary: 'Obtener opciones para los formularios de usuarios' })
  @ApiOkResponse({ schema: esquemaOpenApi(opcionesUsuariosSchema) })
  opciones() {
    return this.usuariosService.opciones();
  }

  @Get()
  @ApiOperation({ summary: 'Listar usuarios del sistema y personal de forma paginada' })
  @ApiOkResponse({ schema: esquemaOpenApi(listaUsuariosSchema) })
  listar(@Query(new ZodValidationPipe(consultaUsuariosSchema)) consulta: ConsultaUsuarios) {
    return this.usuariosService.listar(consulta);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener el detalle de un usuario' })
  @ApiOkResponse({ schema: esquemaOpenApi(usuarioRespuestaSchema) })
  detalle(@Param('id', idPipe) id: number) {
    return this.usuariosService.detalle(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Crear un nuevo usuario' })
  @ApiBody({ schema: esquemaOpenApi(usuarioNuevoSchema, 'input') })
  @ApiCreatedResponse({ schema: esquemaOpenApi(usuarioRespuestaSchema) })
  crear(@Body(new ZodValidationPipe(usuarioNuevoSchema)) datos: UsuarioNuevo) {
    return this.usuariosService.crear(datos);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Editar los datos de un usuario' })
  @ApiBody({ schema: esquemaOpenApi(usuarioEdicionSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(usuarioRespuestaSchema) })
  actualizar(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(usuarioEdicionSchema)) datos: UsuarioEdicion,
    @UsuarioActual() usuario: UsuarioPeticion,
  ) {
    return this.usuariosService.actualizar(id, datos, usuario);
  }

  @Patch(':id/personal')
  @ApiOperation({ summary: 'Editar los datos de alguien del personal (sin acceso al sistema)' })
  @ApiBody({ schema: esquemaOpenApi(personalEdicionSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(usuarioRespuestaSchema) })
  actualizarPersonal(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(personalEdicionSchema)) datos: PersonalEdicion,
  ) {
    return this.usuariosService.actualizarPersonal(id, datos);
  }

  @Patch(':id/estado')
  @ApiOperation({ summary: 'Cambiar el estado (activar/desactivar) de un usuario' })
  @ApiBody({ schema: esquemaOpenApi(estadoUsuarioSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(usuarioRespuestaSchema) })
  cambiarEstado(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(estadoUsuarioSchema)) { estado }: { estado: EstadoUsuario },
    @UsuarioActual() usuario: UsuarioPeticion,
  ) {
    return this.usuariosService.cambiarEstado(id, estado, usuario);
  }

  @Post(':id/contrasena')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Restablecer la contraseña de un usuario' })
  @ApiBody({ schema: esquemaOpenApi(cambioContrasenaSchema, 'input') })
  @ApiNoContentResponse({ description: 'Contraseña restablecida correctamente' })
  restablecerContrasena(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(cambioContrasenaSchema)) { contrasena }: { contrasena: string },
    @UsuarioActual() usuario: UsuarioPeticion,
  ) {
    return this.usuariosService.restablecerContrasena(id, contrasena, usuario);
  }

  @Put(':id/permisos')
  @ApiOperation({ summary: 'Reemplazar los permisos extra de un usuario' })
  @ApiBody({ schema: esquemaOpenApi(permisosExtraSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(usuarioRespuestaSchema) })
  guardarPermisos(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(permisosExtraSchema)) { permisos }: PermisosExtra,
    @UsuarioActual() usuario: UsuarioPeticion,
  ) {
    return this.usuariosService.guardarPermisos(id, permisos, usuario);
  }
}
