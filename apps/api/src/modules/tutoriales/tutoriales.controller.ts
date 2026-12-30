import {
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
  Post,
  Put,
  UseGuards,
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
  listaTutorialesSchema,
  tutorialDatosSchema,
  tutorialSchema,
  type TutorialValidado,
} from '@smo/shared';

import { idPipe } from '../../common/fechas.js';
import { esquemaOpenApi } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { UsuarioPeticion } from '../auth/auth.types.js';
import {
  type PeticionAutenticada,
  UsuarioActual,
} from '../auth/decoradores/usuario-actual.decorator.js';
import { ROL_EDITOR, TutorialesService } from './tutoriales.service.js';

/** Solo el administrador escribe los tutoriales. */
@Injectable()
export class EditorTutorialesGuard implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    const usuario = contexto.switchToHttp().getRequest<PeticionAutenticada>().usuario;
    if (usuario?.rol !== ROL_EDITOR) {
      throw new ForbiddenException('No tienes permiso para realizar esta acción.');
    }
    return true;
  }
}

@ApiTags('Tutoriales')
@ApiBearerAuth()
@Controller('tutoriales')
export class TutorialesController {
  constructor(private readonly tutoriales: TutorialesService) {}

  @Get()
  @ApiOperation({
    summary: 'Tutoriales que el usuario puede usar (el administrador, también borradores)',
  })
  @ApiOkResponse({ schema: esquemaOpenApi(listaTutorialesSchema) })
  listar(@UsuarioActual() usuario: UsuarioPeticion) {
    return this.tutoriales.listar(usuario);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(EditorTutorialesGuard)
  @ApiOperation({ summary: 'Crear un tutorial (solo administrador)' })
  @ApiBody({ schema: esquemaOpenApi(tutorialDatosSchema, 'input') })
  @ApiCreatedResponse({ schema: esquemaOpenApi(tutorialSchema) })
  crear(
    @Body(new ZodValidationPipe(tutorialDatosSchema)) datos: TutorialValidado,
    @UsuarioActual() usuario: UsuarioPeticion,
  ) {
    return this.tutoriales.crear(datos, usuario.idUsuario);
  }

  @Put(':id')
  @UseGuards(EditorTutorialesGuard)
  @ApiOperation({ summary: 'Editar un tutorial (solo administrador)' })
  @ApiBody({ schema: esquemaOpenApi(tutorialDatosSchema, 'input') })
  @ApiOkResponse({ schema: esquemaOpenApi(tutorialSchema) })
  actualizar(
    @Param('id', idPipe) id: number,
    @Body(new ZodValidationPipe(tutorialDatosSchema)) datos: TutorialValidado,
    @UsuarioActual() usuario: UsuarioPeticion,
  ) {
    return this.tutoriales.actualizar(id, datos, usuario.idUsuario);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(EditorTutorialesGuard)
  @ApiOperation({ summary: 'Eliminar un tutorial (solo administrador)' })
  @ApiNoContentResponse()
  eliminar(@Param('id', idPipe) id: number) {
    return this.tutoriales.eliminar(id);
  }
}
