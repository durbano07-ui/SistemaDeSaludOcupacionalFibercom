import {
  BadGatewayException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  type AtencionDetalle,
  type AtencionRegistrada,
  type Certificado,
  EMPRESA,
  type EnvioDocumento,
  type EnvioRespuesta,
  NOMBRES_DOCUMENTO,
  type NuevaAtencion,
} from '@smo/shared';

import { CorreoService } from '../../common/correo/correo.service.js';
import { h } from '../../common/pdf/html.js';
import { PdfService } from '../../common/pdf/pdf.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditoriaService } from '../auditoria/auditoria.service.js';
import { fechaCorta } from '../reportes/exportacion/comun.js';
import { ConsultasAtencionesService } from './consultas-atenciones.service.js';
import { codigoDocumento, nombreArchivoDocumento, pdfDocumento } from './documentos-pdf.js';
import { emitirCertificado, registrarAtencion } from './registro-atencion.js';

const MODULO = 'atenciones';

@Injectable()
export class AtencionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly consultas: ConsultasAtencionesService,
    private readonly auditoria: AuditoriaService,
    private readonly pdf: PdfService,
    private readonly correo: CorreoService,
  ) {}

  async registrar(datos: NuevaAtencion, idMedico: number): Promise<AtencionRegistrada> {
    const { idCasoCerrado, ...guardada } = await registrarAtencion(this.prisma, datos, idMedico);

    await this.auditoria.registrar({
      accion: 'crear',
      modulo: MODULO,
      entidad: 'atencion',
      idEntidad: guardada.id,
      idPaciente: datos.idPaciente,
      descripcion: `Atención ${guardada.tipoAtencion} ${guardada.codigo} (${datos.idCie10})`,
      valorNuevo: {
        codigo: guardada.codigo,
        codigoEvolucion: guardada.codigoEvolucion,
        codigoCertificado: guardada.codigoCertificado,
        tipoAtencion: guardada.tipoAtencion,
        tipoEvento: datos.tipoEvento,
        idCie10: datos.idCie10,
        diagnosticosAdicionales: datos.diagnosticosAdicionales,
        fecha: datos.fecha,
        idCaso: guardada.idCaso,
        idCasoCerrado,
        medicamentos: datos.receta?.medicamentos.map((m) => m.medicamento) ?? [],
        certificado: datos.certificado ?? null,
        advertencias: guardada.advertencias,
      },
    });
    return guardada;
  }

  async detalle(idAtencion: number): Promise<AtencionDetalle> {
    const detalle = await this.consultas.detalle(idAtencion);
    await this.auditoria.registrar({
      accion: 'leer',
      modulo: MODULO,
      entidad: 'atencion',
      idEntidad: idAtencion,
      idPaciente: detalle.paciente.id,
      descripcion: `Ver atención ${detalle.codigo}`,
    });
    return detalle;
  }

  /** Emite el certificado de una atención que no lo tiene y devuelve el detalle actualizado. */
  async emitirCertificado(idAtencion: number, datos: Certificado): Promise<AtencionDetalle> {
    const emitido = await emitirCertificado(this.prisma, idAtencion, datos);
    await this.auditoria.registrar({
      accion: 'crear',
      modulo: MODULO,
      entidad: 'certificado_reposo',
      idEntidad: emitido.idCertificado,
      idPaciente: emitido.idPaciente,
      descripcion: `Emitir certificado ${emitido.codigo} de la atención ${emitido.codigoAtencion}`,
      valorNuevo: {
        codigo: emitido.codigo,
        idAtencion,
        dias: datos.dias,
        fechaInicio: datos.fechaInicio,
        fechaFin: emitido.fechaFin,
      },
    });
    return this.consultas.detalle(idAtencion);
  }

  /**
   * Genera el PDF de la receta o del certificado y lo envía al correo registrado del paciente.
   * Cada intento queda en envio_documento (enviado o fallido) y en la auditoría.
   */
  async enviarDocumento(
    idAtencion: number,
    { tipo }: EnvioDocumento,
    idUsuario: number,
  ): Promise<EnvioRespuesta> {
    const detalle = await this.consultas.detalle(idAtencion); // 404 si no existe
    if (tipo === 'receta' ? !detalle.receta : !detalle.certificado) {
      throw new ConflictException(`La atención no tiene ${tipo}`);
    }
    const correo = detalle.paciente.correo;
    if (!correo) {
      throw new ConflictException('El paciente no tiene correo registrado');
    }
    // Antes de generar el PDF: sin servidor de correo no hay nada que intentar
    if (!this.correo.configurado()) {
      throw new ServiceUnavailableException('El envío de correos no está configurado');
    }

    const nombre = NOMBRES_DOCUMENTO[tipo];
    const codigo = codigoDocumento(detalle, tipo);
    const paciente = `${detalle.paciente.nombres} ${detalle.paciente.apellidos}`;
    const fecha = fechaCorta(detalle.fecha);
    const documento = pdfDocumento(detalle, tipo);
    const pdf = await this.pdf.generar(documento.contenido, {
      ...documento.opciones,
      pie: `${nombre} ${codigo}`,
    });

    let error: string | null = null;
    try {
      await this.correo.enviar({
        para: correo,
        asunto: `${nombre} ${codigo} – ${EMPRESA.nombre}`,
        texto:
          `Estimado(a) ${paciente}:\n\n` +
          `Adjuntamos su ${nombre.toLowerCase()} ${codigo} de la atención del ${fecha}.\n\n` +
          `${EMPRESA.nombre} – ${EMPRESA.area}`,
        html:
          `<p>Estimado(a) ${h(paciente)}:</p>` +
          `<p>Adjuntamos su <strong>${h(nombre.toLowerCase())} ${h(codigo)}</strong> de la ` +
          `atención del ${fecha}.</p><p>${EMPRESA.nombre} – ${EMPRESA.area}</p>`,
        adjuntos: [
          {
            nombre: nombreArchivoDocumento(detalle, tipo),
            contenido: pdf,
            tipo: 'application/pdf',
          },
        ],
      });
    } catch (e) {
      error = (e instanceof Error ? e.message : String(e)).slice(0, 255);
    }

    const envio = await this.prisma.envioDocumento.create({
      data: {
        idAtencion,
        tipo,
        correo,
        estado: error ? 'fallido' : 'enviado',
        error,
        idUsuarioEnvia: idUsuario,
      },
    });
    await this.auditoria.registrar({
      accion: 'enviar',
      modulo: MODULO,
      entidad: 'envio_documento',
      idEntidad: envio.idEnvio,
      idPaciente: detalle.paciente.id,
      descripcion: `${error ? 'Falló el envío de' : 'Envió'} ${nombre.toLowerCase()} ${codigo} a ${correo}`,
    });

    if (error) throw new BadGatewayException('No se pudo enviar el correo. Inténtalo de nuevo.');
    return { tipo, correo, fecha: envio.fecha.toISOString() };
  }
}
