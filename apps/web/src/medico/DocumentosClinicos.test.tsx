import type { AtencionDetalle } from '@smo/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Certificado } from './DocumentosClinicos';

const detalle: AtencionDetalle = {
  id: 1,
  codigo: 'ATE-2026-0001',
  fecha: '2026-11-26T15:00:00.000Z',
  tipoAtencion: 'primera',
  tipoEvento: 'enfermedad_comun',
  ocurrioEnTrabajo: null,
  observaciones: null,
  proximaCita: null,
  diagnostico: { codigo: 'J02.9', descripcion: 'Faringitis aguda, no especificada' },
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
    correo: null,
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
    motivo: 'Dolor de garganta',
    enfermedadActual: 'Dos días',
    presionSistolica: null,
    presionDiastolica: null,
    frecuenciaCardiaca: null,
    frecuenciaRespiratoria: null,
    saturacionO2: null,
    temperatura: null,
    examenFisico: null,
    tratamiento: null,
  },
  receta: null,
  certificado: {
    codigo: 'CER-2026-0001',
    dias: 2,
    fechaInicio: '2026-11-26',
    fechaFin: '2026-11-27',
    observacion: null,
  },
  recetaEnviada: null,
  certificadoEnviado: null,
};

describe('Certificado', () => {
  it('escribe los días y las fechas también en letras', () => {
    render(<Certificado detalle={detalle} />);
    const certificado = screen.getByRole('article', { name: 'Certificado médico' });

    expect(certificado).toHaveTextContent(
      'el día 26/11/2026 (veintiséis de noviembre de dos mil veintiséis)',
    );
    expect(certificado).toHaveTextContent(
      'REPOSO MÉDICO de 2 (dos) días, desde el 26/11/2026 (veintiséis de noviembre de dos mil veintiséis) hasta el 27/11/2026 (veintisiete de noviembre de dos mil veintiséis), inclusive.',
    );
  });

  it('lleva el sello del médico y deja vacío el espacio de la firma (se firma a mano)', () => {
    const { rerender } = render(<Certificado detalle={detalle} />);
    expect(screen.queryByAltText('Sello del médico')).not.toBeInTheDocument();
    const medico = {
      ...detalle.medico,
      firma: 'data:image/png;base64,AA==',
      sello: 'data:image/png;base64,BB==',
    };
    rerender(<Certificado detalle={{ ...detalle, medico }} />);
    expect(screen.getByAltText('Sello del médico')).toHaveAttribute('src', medico.sello);
    expect(screen.queryByAltText('Firma y sello del médico')).not.toBeInTheDocument();
  });

  it('un día de reposo se escribe "1 (un) día"', () => {
    render(
      <Certificado
        detalle={{
          ...detalle,
          certificado: { ...detalle.certificado!, dias: 1, fechaFin: '2026-11-26' },
        }}
      />,
    );
    expect(screen.getByRole('article')).toHaveTextContent('REPOSO MÉDICO de 1 (un) día');
  });
});
