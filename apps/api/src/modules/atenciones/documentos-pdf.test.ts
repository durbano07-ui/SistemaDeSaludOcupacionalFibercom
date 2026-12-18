import type { AtencionDetalle } from '@smo/shared';
import { describe, expect, it } from 'vitest';

import { textoPlano } from '../../common/pdf/bloques.js';
import { PdfService } from '../../common/pdf/pdf.service.js';
import {
  nombreArchivoDocumento,
  pdfCertificado,
  pdfDocumento,
  pdfReceta,
} from './documentos-pdf.js';

const detalle: AtencionDetalle = {
  id: 1,
  codigo: 'ATE-2026-0001',
  fecha: '2026-11-26T15:00:00.000Z',
  tipoAtencion: 'primera',
  tipoEvento: 'accidente_trabajo',
  ocurrioEnTrabajo: true,
  observaciones: null,
  proximaCita: '2026-12-03',
  diagnostico: { codigo: 'S61.0', descripcion: 'Herida de dedo(s) de la mano' },
  diagnosticosAdicionales: [],
  paciente: {
    id: 5,
    apellidos: 'Chimbo Guamán',
    nombres: 'Luis Alberto',
    cedula: '0250010014',
    edad: 40,
    fechaNacimiento: '1986-04-19',
    sexo: 'hombre',
    cargo: 'Técnico instalador',
    departamento: 'Operaciones',
    base: 'Guaranda',
    alergias: null,
    numeroHistoria: 'HC-000005',
    correo: 'luis.chimbo@fibercom.ec',
  },
  medico: {
    nombres: 'Carlos',
    apellidos: 'Médico',
    cedula: '0200000016',
    codigoMedico: null,
    firma: null,
    sello: null,
  },
  evolucion: {
    codigo: 'EVO-1',
    motivo: 'Corte en la mano',
    enfermedadActual: 'Hoy',
    presionSistolica: null,
    presionDiastolica: null,
    frecuenciaCardiaca: null,
    frecuenciaRespiratoria: null,
    saturacionO2: null,
    temperatura: null,
    examenFisico: null,
    tratamiento: null,
  },
  receta: {
    advertencias: null,
    recomendaciones: null,
    signosAlarma: null,
    medicamentos: [
      {
        nombre: 'Paracetamol 500 mg',
        presentacion: null,
        concentracion: null,
        cantidad: 6,
        dosis: '1 tableta',
        frecuencia: 'cada 8 horas',
        duracion: '2 días',
        indicaciones: null,
      },
    ],
  },
  certificado: {
    codigo: 'CER-2026-0001',
    dias: 1,
    fechaInicio: '2026-11-26',
    fechaFin: '2026-11-26',
    observacion: null,
  },
  recetaEnviada: null,
  certificadoEnviado: null,
};

const ahora = new Date('2026-12-09T15:30:00Z');

/** Todo el texto del documento, en orden y sin espacios repetidos. */
const texto = (documento: { contenido: unknown }) => textoPlano(documento.contenido);

describe('pdfReceta', () => {
  it('lleva los datos del paciente, el medicamento y las indicaciones calculadas', () => {
    const t = texto(pdfReceta(detalle, ahora));
    expect(t).toContain('RECETA MÉDICA');
    expect(t).toContain('Prescripción médica · ATE-2026-0001');
    expect(t).toContain('Chimbo Guamán Luis Alberto');
    expect(t).toContain('40 años, 7 meses y 7 días');
    expect(t).toContain('PARACETAMOL 500 MG');
    expect(t).toContain('TOMAR 1 TABLETA CADA 8 HORAS DURANTE 2 DÍAS');
    expect(t).toContain('Ninguna registrada');
    // Diagnóstico: solo el código, sin la descripción
    expect(t).toContain('Diagnóstico: S61.0');
    expect(t).not.toContain('Herida de dedo');
    expect(t).toContain('Próxima cita: 03/12/2026');
    expect(t).toContain('Conserve esta receta para futuras consultas | 09/12/2026 10:30');
  });

  it('muestra las advertencias tal como las escribió el médico', () => {
    const t = texto(
      pdfReceta(
        { ...detalle, receta: { ...detalle.receta!, advertencias: 'No conducir <24 h>' } },
        ahora,
      ),
    );
    expect(t).toContain('Advertencias No conducir <24 h>');
  });

  it('genera un PDF válido', async () => {
    const documento = pdfReceta(detalle, ahora);
    const pdf = await new PdfService().generar(documento.contenido, {
      ...documento.opciones,
      pie: 'Receta ATE-2026-0001',
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});

describe('pdfCertificado', () => {
  it('escribe el reposo, las fechas en letras y la contingencia', () => {
    const t = texto(pdfCertificado(detalle, ahora));
    expect(t).toContain('Guaranda, 26 de noviembre del 2026');
    expect(t).toContain('REPOSO MÉDICO de 1 (un) día');
    expect(t).toContain('26/11/2026 (veintiséis de noviembre de dos mil veintiséis)');
    expect(t).toContain('el siguiente diagnóstico');
    expect(t).toContain('TIPO DE CONTINGENCIA: ACCIDENTE DE TRABAJO');
    expect(t).toContain('Certificado N°: CER-2026-0001 | 09/12/2026 10:30');
  });

  it('varios días y varios diagnósticos', () => {
    const t = texto(
      pdfCertificado(
        {
          ...detalle,
          diagnosticosAdicionales: [{ codigo: 'R50.9', descripcion: 'Fiebre, no especificada' }],
          certificado: { ...detalle.certificado!, dias: 3, fechaFin: '2026-11-28' },
        },
        ahora,
      ),
    );
    expect(t).toContain('REPOSO MÉDICO de 3 (tres) días');
    expect(t).toContain('los siguientes diagnósticos');
    expect(t).toContain('- FIEBRE, NO ESPECIFICADA R50.9');
  });
});

describe('firma y sello del médico', () => {
  const PNG = 'data:image/png;base64,FIRMA';
  const SELLO = 'data:image/png;base64,SELLO';
  const firmado = { ...detalle, medico: { ...detalle.medico, firma: PNG, sello: SELLO } };
  const json = (d: { contenido: unknown }) => JSON.stringify(d.contenido);

  it('la receta lleva la firma; el certificado, solo el sello (se firma a mano)', () => {
    expect(json(pdfReceta(firmado, ahora))).toContain(PNG);
    expect(json(pdfCertificado(firmado, ahora))).not.toContain(PNG);
    expect(json(pdfCertificado(firmado, ahora))).toContain(SELLO);
    expect(json(pdfReceta(detalle, ahora))).not.toContain(PNG);
  });

  it('el pie no lleva la empresa, "base" ni el recuadro de firma digital', () => {
    for (const documento of [pdfReceta(firmado, ahora), pdfCertificado(firmado, ahora)]) {
      const t = texto(documento);
      expect(t).toContain('Consultorio de Medicina Ocupacional, Guaranda | Documento generado');
      expect(t).not.toContain('FIBERCOM ECUADOR, Consultorio');
      expect(t).not.toContain('no firmado digitalmente');
    }
    expect(texto(pdfReceta(firmado, ahora))).toContain('ART.19.-');
  });
});

describe('pdfDocumento y nombreArchivoDocumento', () => {
  it('elige la plantilla y el nombre del PDF según el tipo', () => {
    expect(texto(pdfDocumento(detalle, 'receta', ahora))).toContain('RECETA MÉDICA');
    expect(texto(pdfDocumento(detalle, 'certificado', ahora))).toContain('CERTIFICADO MÉDICO');
    expect(nombreArchivoDocumento(detalle, 'receta')).toBe('receta-ATE-2026-0001.pdf');
    expect(nombreArchivoDocumento(detalle, 'certificado')).toBe('certificado-CER-2026-0001.pdf');
  });
});
