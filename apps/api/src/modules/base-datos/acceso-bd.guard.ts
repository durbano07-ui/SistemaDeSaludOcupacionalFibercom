import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CABECERA_ACCESO_BD, CODIGO_ACCESO_BD_REQUERIDO } from '@smo/shared';

import type { PeticionAutenticada } from '../auth/decoradores/usuario-actual.decorator.js';

/** Audiencia del token de acceso a BD: lo distingue del access token (que no lleva `aud`). */
export const AUDIENCIA_ACCESO_BD = 'base_datos';

export interface PayloadAccesoBd {
  idUsuario: number;
  /** BIGINT como texto. */
  idSesion: string;
}

/**
 * Exige la cabecera `X-Acceso-BD` con el token que entrega POST /base-datos/verificar, emitido
 * para el mismo usuario y la misma sesión de la petición. Va después de JwtAuthGuard (global).
 */
@Injectable()
export class AccesoBdGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const peticion = contexto.switchToHttp().getRequest<PeticionAutenticada>();
    const token = peticion.header(CABECERA_ACCESO_BD);
    const usuario = peticion.usuario;
    if (!token || !usuario) {
      throw requerido('Verifica tu identidad con el código enviado a tu correo.');
    }

    let payload: PayloadAccesoBd;
    try {
      payload = await this.jwt.verifyAsync<PayloadAccesoBd>(token, {
        audience: AUDIENCIA_ACCESO_BD,
      });
    } catch {
      throw requerido('La verificación venció o no es válida. Solicita un código nuevo.');
    }
    if (
      payload.idUsuario !== usuario.idUsuario ||
      payload.idSesion !== usuario.idSesion.toString()
    ) {
      throw requerido('La verificación no corresponde a esta sesión. Solicita un código nuevo.');
    }
    return true;
  }
}

function requerido(mensaje: string): ForbiddenException {
  return new ForbiddenException({ message: mensaje, codigo: CODIGO_ACCESO_BD_REQUERIDO });
}
