import { randomUUID } from 'node:crypto';

import {
  BadGatewayException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';

import { ENTORNO, type Entorno } from '../../config/entorno.js';

const EVENTOS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
/** Permiso que se pide a la cuenta del consultorio: solo crear y ver sus eventos. */
export const ALCANCE_CALENDARIO = 'https://www.googleapis.com/auth/calendar.events';

export const MENSAJE_SIN_CONFIGURAR =
  'La atención virtual no está configurada (falta autorizar la cuenta de Google del consultorio).';
export const MENSAJE_SIN_PERMISO =
  'La cuenta de Google del consultorio ya no tiene permiso para crear reuniones. Hay que volver a autorizarla.';

interface EventoCalendario {
  id: string;
  hangoutLink?: string;
  conferenceData?: {
    createRequest?: { status?: { statusCode?: string } };
    entryPoints?: { entryPointType?: string; uri?: string }[];
  };
}

export interface NuevaReunion {
  titulo: string;
  descripcion: string;
  inicio: Date;
  minutos: number;
  /** Correos que entran sin "pedir unirse" (el paciente y el médico). */
  invitados: string[];
}

const enlaceDe = (evento: EventoCalendario) =>
  evento.hangoutLink ??
  evento.conferenceData?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri;

const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

/**
 * Crea reuniones de Google Meet como eventos del calendario de la cuenta de Google del
 * consultorio (Calendar API con `conferenceData`). La cuenta da permiso una sola vez y su
 * refresh token vive en GOOGLE_MEET_REFRESH_TOKEN.
 */
@Injectable()
export class GoogleMeetService {
  private readonly logger = new Logger(GoogleMeetService.name);
  private readonly cliente: OAuth2Client | null;

  constructor(@Inject(ENTORNO) entorno: Entorno) {
    const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_MEET_REFRESH_TOKEN } = entorno;
    if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && GOOGLE_MEET_REFRESH_TOKEN) {
      this.cliente = new OAuth2Client({
        clientId: GOOGLE_CLIENT_ID,
        clientSecret: GOOGLE_CLIENT_SECRET,
      });
      this.cliente.setCredentials({ refresh_token: GOOGLE_MEET_REFRESH_TOKEN });
    } else {
      this.cliente = null;
    }
  }

  configurado(): boolean {
    return this.cliente !== null;
  }

  async crearReunion(reunion: NuevaReunion): Promise<{ enlace: string; idEvento: string }> {
    const cliente = this.cliente;
    if (!cliente) throw new ServiceUnavailableException(MENSAJE_SIN_CONFIGURAR);

    const fin = new Date(reunion.inicio.getTime() + reunion.minutos * 60_000);
    try {
      let { data: evento } = await cliente.request<EventoCalendario>({
        url: EVENTOS,
        method: 'POST',
        // sendUpdates=none: el enlace lo envía el sistema por su SMTP, no Google
        params: { conferenceDataVersion: 1, sendUpdates: 'none' },
        data: {
          summary: reunion.titulo,
          description: reunion.descripcion,
          start: { dateTime: reunion.inicio.toISOString() },
          end: { dateTime: fin.toISOString() },
          attendees: reunion.invitados.map((email) => ({ email })),
          guestsCanInviteOthers: false,
          guestsCanSeeOtherGuests: false,
          visibility: 'private',
          reminders: { useDefault: false },
          conferenceData: {
            createRequest: {
              requestId: randomUUID(),
              conferenceSolutionKey: { type: 'hangoutsMeet' },
            },
          },
        },
      });

      // La sala de Meet puede quedar "pending" unos instantes después de crear el evento
      for (
        let intento = 0;
        intento < 3 &&
        !enlaceDe(evento) &&
        evento.conferenceData?.createRequest?.status?.statusCode === 'pending';
        intento++
      ) {
        await esperar(700);
        ({ data: evento } = await cliente.request<EventoCalendario>({
          url: `${EVENTOS}/${encodeURIComponent(evento.id)}`,
        }));
      }

      const enlace = enlaceDe(evento);
      if (!enlace) {
        throw new BadGatewayException('Google no devolvió el enlace de Meet. Inténtalo de nuevo.');
      }
      return { enlace, idEvento: evento.id };
    } catch (error) {
      throw this.traducir(error);
    }
  }

  /** Errores de Google → respuestas claras (el detalle técnico va al log). */
  private traducir(error: unknown): HttpException {
    if (error instanceof HttpException) return error;
    const respuesta = (error as { response?: { status?: number; data?: unknown } }).response;
    const datos = JSON.stringify(respuesta?.data ?? '');
    this.logger.error(
      `Google Calendar respondió ${respuesta?.status ?? 'sin respuesta'}: ${datos.slice(0, 500)}`,
    );
    // El refresh token se revocó o venció (o se cambió la contraseña de la cuenta)
    if (datos.includes('invalid_grant') || respuesta?.status === 401) {
      return new ServiceUnavailableException(MENSAJE_SIN_PERMISO);
    }
    if (datos.includes('accessNotConfigured') || datos.includes('SERVICE_DISABLED')) {
      return new ServiceUnavailableException(
        'La API de Google Calendar no está habilitada en el proyecto de Google Cloud.',
      );
    }
    return new BadGatewayException('No se pudo crear la reunión en Google. Inténtalo de nuevo.');
  }
}
