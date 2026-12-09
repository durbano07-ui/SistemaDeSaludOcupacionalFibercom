import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';

import { ENTORNO, type Entorno } from '../../config/entorno.js';

export interface Adjunto {
  nombre: string;
  contenido: Buffer;
  tipo: string;
}

export interface Correo {
  para: string;
  asunto: string;
  /** Cuerpo en HTML y en texto plano (para clientes que no muestran HTML). */
  html: string;
  texto: string;
  adjuntos?: Adjunto[];
}

/** Envía correos por SMTP. Si no está configurado, responde 503 al intentar enviar. */
@Injectable()
export class CorreoService {
  private transporte?: Transporter;

  constructor(@Inject(ENTORNO) private readonly entorno: Entorno) {}

  /** true si hay servidor SMTP y remitente en el .env. */
  configurado(): boolean {
    return Boolean(this.entorno.SMTP_HOST && this.entorno.CORREO_REMITENTE);
  }

  /** Conexión SMTP: se crea en el primer envío y se reutiliza. */
  private obtenerTransporte(): Transporter {
    if (!this.configurado()) {
      throw new ServiceUnavailableException('El envío de correos no está configurado');
    }
    const { SMTP_HOST, SMTP_PORT, SMTP_SEGURO, SMTP_USUARIO, SMTP_CONTRASENA } = this.entorno;
    this.transporte ??= nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_SEGURO,
      auth: SMTP_USUARIO ? { user: SMTP_USUARIO, pass: SMTP_CONTRASENA } : undefined,
      // Que un servidor caído no deje al médico esperando
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    return this.transporte;
  }

  /** Envía el correo; si el servidor lo rechaza, lanza el error de nodemailer. */
  async enviar(correo: Correo): Promise<void> {
    await this.obtenerTransporte().sendMail({
      from: this.entorno.CORREO_REMITENTE,
      to: correo.para,
      subject: correo.asunto,
      html: correo.html,
      text: correo.texto,
      attachments: correo.adjuntos?.map((a) => ({
        filename: a.nombre,
        content: a.contenido,
        contentType: a.tipo,
      })),
    });
  }
}
