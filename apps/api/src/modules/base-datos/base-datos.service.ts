import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { SolicitarCodigoRespuesta, VerificarCodigoRespuesta } from '@smo/shared';

import { CorreoService } from '../../common/correo/correo.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditoriaService } from '../auditoria/auditoria.service.js';
import { AUDIENCIA_ACCESO_BD, type PayloadAccesoBd } from './acceso-bd.guard.js';

const MODULO = 'base_datos';
export const VIGENCIA_CODIGO_MS = 2 * 60_000;
export const ESPERA_REENVIO_MS = 30_000;
export const MAX_INTENTOS = 5;
const VENTANA_CODIGOS_MS = 15 * 60_000;
const MAX_CODIGOS_VENTANA = 5;
const VIGENCIA_TOKEN_MS = 15 * 60_000;

/** Estado en memoria por sesión. Solo se guarda el hash del código. */
interface EstadoSesion {
  /** null cuando el código ya se usó o se anuló. */
  hash: string | null;
  expira: Date;
  intentos: number;
  ultimaPeticion: Date;
  inicioVentana: Date;
  peticionesVentana: number;
}

export function enmascararCorreo(correo: string): string {
  const [nombre, dominio] = correo.split('@');
  if (!nombre || !dominio) return correo;
  return `${nombre[0]}${'*'.repeat(Math.max(1, Math.min(nombre.length - 1, 4)))}@${dominio}`;
}

function hashear(codigo: string): Buffer {
  return createHash('sha256').update(codigo).digest();
}

/**
 * Verificación por correo para entrar a la pestaña Base de datos. Los códigos (6 dígitos, 2 min,
 * 5 intentos) viven en memoria: si la API se reinicia basta con pedir otro.
 */
@Injectable()
export class BaseDatosService {
  private readonly estados = new Map<string, EstadoSesion>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly correo: CorreoService,
    private readonly auditoria: AuditoriaService,
    private readonly jwt: JwtService,
  ) {}

  async solicitarCodigo(idUsuario: number, idSesion: string): Promise<SolicitarCodigoRespuesta> {
    if (!this.correo.configurado()) {
      throw new ServiceUnavailableException('El envío de correos no está configurado');
    }
    const usuario = await this.prisma.usuario.findUnique({
      where: { idUsuario },
      select: { correo: true },
    });
    if (!usuario?.correo) {
      throw new ConflictException(
        'No tienes un correo registrado. Pide al administrador que lo agregue.',
      );
    }

    const ahora = new Date();
    this.purgar(ahora);
    const anterior = this.estados.get(idSesion);
    if (anterior && ahora.getTime() - anterior.ultimaPeticion.getTime() < ESPERA_REENVIO_MS) {
      throw new HttpException(
        'Espera 30 segundos antes de pedir otro código.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const enVentana =
      anterior && ahora.getTime() - anterior.inicioVentana.getTime() < VENTANA_CODIGOS_MS;
    if (enVentana && anterior.peticionesVentana >= MAX_CODIGOS_VENTANA) {
      throw new HttpException(
        'Pediste demasiados códigos. Espera 15 minutos.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const codigo = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const expira = new Date(ahora.getTime() + VIGENCIA_CODIGO_MS);
    // El código nuevo reemplaza al anterior.
    this.estados.set(idSesion, {
      hash: hashear(codigo).toString('hex'),
      expira,
      intentos: 0,
      ultimaPeticion: ahora,
      inicioVentana: enVentana ? anterior.inicioVentana : ahora,
      peticionesVentana: enVentana ? anterior.peticionesVentana + 1 : 1,
    });

    const aviso = 'Vale 2 minutos. Si no fuiste tú, ignora este mensaje y avisa al administrador.';
    await this.correo.enviar({
      para: usuario.correo,
      asunto: 'Código de acceso a la base de datos — Sistema de Medicina Ocupacional',
      texto: `Tu código de acceso a la base de datos es ${codigo}.\n\n${aviso}`,
      html:
        `<p>Tu código de acceso a la base de datos es:</p>` +
        `<p style="font-size:24px;letter-spacing:4px"><strong>${codigo}</strong></p>` +
        `<p>${aviso}</p>`,
    });

    return { correoEnmascarado: enmascararCorreo(usuario.correo), expira: expira.toISOString() };
  }

  async verificarCodigo(
    idUsuario: number,
    idSesion: string,
    codigo: string,
  ): Promise<VerificarCodigoRespuesta> {
    const estado = this.estados.get(idSesion);
    const fallo = async (descripcion: string, mensaje: string): Promise<never> => {
      await this.auditoria.registrar({
        accion: 'acceso_bd_fallido',
        modulo: MODULO,
        idUsuario,
        descripcion,
      });
      // 400 y no 401: la web trata el 401 como sesión vencida y cerraría la sesión
      throw new BadRequestException(mensaje);
    };

    if (!estado?.hash) {
      return fallo(
        'Verificación sin código pendiente',
        'No hay un código pendiente. Pide uno nuevo.',
      );
    }
    if (new Date() >= estado.expira) {
      estado.hash = null;
      return fallo('Código vencido', 'El código venció. Pide uno nuevo.');
    }

    const correcto = timingSafeEqual(Buffer.from(estado.hash, 'hex'), hashear(codigo));
    if (!correcto) {
      estado.intentos += 1;
      const restantes = MAX_INTENTOS - estado.intentos;
      if (restantes <= 0) {
        estado.hash = null;
        return fallo(
          `Código incorrecto (intento ${estado.intentos} de ${MAX_INTENTOS}); código anulado`,
          'Superaste los intentos permitidos. Pide un código nuevo.',
        );
      }
      return fallo(
        `Código incorrecto (intento ${estado.intentos} de ${MAX_INTENTOS})`,
        `El código es incorrecto. Te quedan ${restantes} intentos.`,
      );
    }

    // Un solo uso. Se conserva el estado para seguir aplicando los límites de reenvío.
    estado.hash = null;
    await this.auditoria.registrar({
      accion: 'acceso_bd',
      modulo: MODULO,
      idUsuario,
      descripcion: 'Acceso a la base de datos verificado por correo',
    });

    const payload: PayloadAccesoBd = { idUsuario, idSesion };
    const token = await this.jwt.signAsync(payload, {
      audience: AUDIENCIA_ACCESO_BD,
      expiresIn: VIGENCIA_TOKEN_MS / 1000,
    });
    return { token, expira: new Date(Date.now() + VIGENCIA_TOKEN_MS).toISOString() };
  }

  /** Quita los estados que ya no limitan nada (ventana de 15 min cumplida y código vencido). */
  private purgar(ahora: Date): void {
    for (const [idSesion, estado] of this.estados) {
      if (
        ahora.getTime() - estado.inicioVentana.getTime() >= VENTANA_CODIGOS_MS &&
        ahora >= estado.expira
      ) {
        this.estados.delete(idSesion);
      }
    }
  }
}
