import {
  type AtencionDetalle,
  CONTINGENCIA,
  datosConsultorio,
  edadDetallada,
  EMPRESA,
  ESPECIALIDAD,
  fechaEnLetras,
  fechaLocal,
  MESES_EN_LETRAS,
  NOMBRES_DOCUMENTO,
  numeroEnLetras,
  type TipoDocumento,
} from '@smo/shared';

import {
  bloqueRojo,
  cabecera as cabeceraDocumento,
  COLOR,
  conLineaSuperior,
  dato,
  firmasMedico,
  logo,
  recuadro,
  rejilla,
} from '../../common/pdf/bloques.js';
import { ANCHO_UTIL, type OpcionesPdf } from '../../common/pdf/pdf.service.js';
import type { Content, ContentText } from '../../common/pdf/tipos.js';
import { fechaCorta, fechaHora } from '../reportes/exportacion/comun.js';

// Receta y certificado en PDF (pdfmake) para enviarlos al paciente. Siguen el formato de
// apps/web/src/medico/DocumentosClinicos.tsx y los estilos de impresión de
// apps/web/src/estilos/_documentos.scss: si se cambia uno, hay que cambiar el otro.

const ANCHO = ANCHO_UTIL.vertical;
/** Tamaños en puntos (equivalentes a los rem de la web con letra base de 12 px). */
const T = { base: 9.5, pequeno: 9, mini: 8.25, medio: 9.75, grande: 10.5 };

/** Definición de un documento: contenido y opciones de página. */
export interface DocumentoPdf {
  contenido: Content;
  opciones: Omit<OpcionesPdf, 'pie'>;
}

const diagnosticos = (d: AtencionDetalle) => [d.diagnostico, ...d.diagnosticosAdicionales];
const nombreMedico = (d: AtencionDetalle) => `${d.medico.nombres} ${d.medico.apellidos}`;

/** 'YYYY-MM-DD' → 'dd/mm/aaaa' (fecha de calendario, sin conversión de zona). */
const dia = (fecha: string) => fecha.split('-').reverse().join('/');

/** "26/11/2026 (veintiséis de noviembre de dos mil veintiséis)" */
const fechaConLetras = (fecha: string): ContentText[] => [
  { text: dia(fecha), bold: true },
  { text: ` (${fechaEnLetras(fecha)})` },
];

// =================================================================== RECETA

/** Una fila "ETIQUETA  valor" del detalle del medicamento. */
const filaRp = (etiqueta: string, valor: Content): Content[] => [
  { text: etiqueta, bold: true, fontSize: T.mini, characterSpacing: 0.3 },
  { stack: [valor], fontSize: T.medio },
];

function bloqueMedicamento(
  m: NonNullable<AtencionDetalle['receta']>['medicamentos'][number],
  numero: number,
): Content {
  const nombre = m.nombre.toUpperCase();
  const indicaciones = m.indicaciones ?? `Tomar ${m.dosis} ${m.frecuencia} durante ${m.duracion}`;
  const filas: Content[][] = [
    filaRp('MEDICAMENTO', {
      text: [
        { text: `#${numero} `, color: COLOR.gris, fontSize: T.pequeno },
        { text: nombre, bold: true, fontSize: 11.25 },
      ],
    }),
    ...(m.presentacion ? [filaRp('PRESENTACIÓN', m.presentacion.toUpperCase())] : []),
    ...(m.concentracion ? [filaRp('CONCENTRACIÓN', m.concentracion.toUpperCase())] : []),
    filaRp('CANTIDAD', String(m.cantidad)),
    filaRp('DOSIS', m.dosis.toUpperCase()),
    filaRp('FRECUENCIA', m.frecuencia.toUpperCase()),
    filaRp('DURACIÓN', m.duracion.toUpperCase()),
  ];
  return {
    table: {
      widths: [60, '*', 144],
      body: [
        [
          {
            stack: [
              { text: 'Rp.', bold: true, fontSize: 16.5 },
              { text: 'receta', color: COLOR.gris, fontSize: T.mini },
            ],
            alignment: 'center',
            fillColor: COLOR.fondo,
            margin: [0, 8, 0, 0],
          },
          {
            table: { widths: [90, '*'], body: filas },
            layout: {
              hLineWidth: (i, nodo) => (i > 0 && i < nodo.table.body.length ? 0.75 : 0),
              vLineWidth: () => 0,
              hLineColor: () => COLOR.borde,
              hLineStyle: () => ({ dash: { length: 2, space: 2 } }),
              paddingLeft: () => 0,
              paddingTop: () => 1.5,
              paddingBottom: () => 1.5,
            },
            margin: [6, 2, 6, 2],
          },
          {
            stack: [
              {
                text: 'INDICACIONES',
                bold: true,
                fontSize: T.mini,
                characterSpacing: 0.3,
                margin: [0, 0, 0, 4],
              },
              { text: `${nombre}:`, bold: true, fontSize: T.medio },
              { text: indicaciones.toUpperCase(), fontSize: T.medio },
            ],
            margin: [6, 4, 6, 4],
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => 0.75,
      vLineWidth: () => 0.75,
      hLineColor: () => COLOR.borde,
      vLineColor: () => COLOR.borde,
      paddingLeft: () => 0,
      paddingRight: () => 0,
      paddingTop: () => 0,
      paddingBottom: () => 0,
    },
    unbreakable: true,
    margin: [0, 0, 0, 6],
  };
}

/** Receta de la atención; la atención debe tener receta. */
export function pdfReceta(detalle: AtencionDetalle, ahora = new Date()): DocumentoPdf {
  const receta = detalle.receta!;
  const p = detalle.paciente;
  const edad = edadDetallada(p.fechaNacimiento, fechaLocal(detalle.fecha)).texto;
  const codigos: Content = {
    text: diagnosticos(detalle).flatMap((d) => [
      { text: ` ${d.codigo} `, background: COLOR.negro, color: '#fff', bold: true },
      { text: '  ' },
    ]),
    fontSize: T.pequeno,
  };

  const nota = (titulo: string, texto: string | null, fondo: string): Content => ({
    stack: [
      {
        text: titulo,
        bold: true,
        fontSize: T.pequeno,
        characterSpacing: 0.3,
        margin: [0, 0, 0, 4],
      },
      { text: texto ?? '—' },
    ],
    fillColor: fondo,
    margin: [10, 5, 10, 5],
  });

  const contenido: Content[] = [
    cabeceraDocumento({
      ancho: ANCHO,
      altoLogo: 33,
      fecha: fechaCorta(detalle.fecha),
      titulo: 'RECETA MÉDICA',
      tamanoTitulo: 18,
      subtitulo: `Prescripción médica · ${detalle.codigo}`,
      tamanoSubtitulo: T.medio,
    }),
    bloqueRojo(
      'DATOS DEL PACIENTE',
      rejilla([
        { contenido: dato('Nombre', `${p.apellidos} ${p.nombres}`, T.pequeno), ancho: true },
        { contenido: dato('Cédula', p.cedula, T.pequeno) },
        { contenido: dato('Edad', edad, T.pequeno) },
        { contenido: dato('Sexo', p.sexo === 'mujer' ? 'Femenino' : 'Masculino', T.pequeno) },
        { contenido: dato('Diagnóstico', codigos, T.pequeno), ancho: true },
        { contenido: dato('Alergias', p.alergias ?? 'Ninguna registrada', T.pequeno) },
        { contenido: dato('Médico', nombreMedico(detalle), T.pequeno), ancho: true },
      ]),
      T.medio,
    ),
    ...receta.medicamentos.map((m, i) => bloqueMedicamento(m, i + 1)),
    ...(receta.advertencias
      ? [
          {
            ...recuadro(
              {
                stack: [
                  {
                    text: 'Advertencias',
                    bold: true,
                    color: COLOR.error,
                    fontSize: T.grande,
                    margin: [0, 0, 0, 3],
                  },
                  { text: receta.advertencias },
                ],
              },
              { fondo: '#fff1f1', borde: '#f4b8b8' },
            ),
            unbreakable: true,
            margin: [0, 0, 0, 6],
          } satisfies Content,
        ]
      : []),
    {
      table: {
        widths: ['*', '*'],
        body: [
          [
            nota('SIGNOS DE ALARMA', receta.signosAlarma, '#fff8e6'),
            nota('RECOMENDACIONES NO FARMACOLÓGICAS', receta.recomendaciones, COLOR.fondo),
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.75,
        vLineWidth: () => 0.75,
        hLineColor: () => COLOR.borde,
        vLineColor: () => COLOR.borde,
        paddingLeft: () => 0,
        paddingRight: () => 0,
        paddingTop: () => 0,
        paddingBottom: () => 0,
      },
      unbreakable: true,
      margin: [0, 0, 0, 6],
    },
    ...(detalle.proximaCita
      ? [{ text: [{ text: 'Próxima cita:', bold: true }, ` ${dia(detalle.proximaCita)}`] }]
      : []),
    firmasMedico(
      [
        {
          imagen: detalle.medico.firma,
          lineas: [
            `Dr(a). ${nombreMedico(detalle)}`,
            `${ESPECIALIDAD}${detalle.medico.codigoMedico ? ` · Cód. ${detalle.medico.codigoMedico}` : ''}`,
          ],
        },
      ],
      T.pequeno,
    ),
    conLineaSuperior(ANCHO, {
      stack: [
        {
          text: [
            { text: 'ART.19.-', bold: true, color: COLOR.rojo },
            ' La vigencia máxima de las recetas médicas que contengan medicamentos ' +
              'antimicrobianos es de tres (03) días contados desde su prescripción.',
          ],
        },
        {
          text: [
            { text: datosConsultorio(p.base), bold: true },
            ' | Documento generado electrónicamente - Válido como prescripción médica',
          ],
        },
        {
          text: `Conserve esta receta para futuras consultas | ${fechaHora(ahora)}`,
          color: COLOR.grisClaro,
        },
      ],
      fontSize: T.mini,
      color: COLOR.gris,
    }),
  ];

  return {
    contenido,
    opciones: { titulo: `${NOMBRES_DOCUMENTO.receta} ${detalle.codigo}`, tamano: T.base },
  };
}

// ============================================================== CERTIFICADO

/** Certificado de reposo de la atención; la atención debe tener certificado. */
export function pdfCertificado(detalle: AtencionDetalle, ahora = new Date()): DocumentoPdf {
  const c = detalle.certificado!;
  const p = detalle.paciente;
  const [anio, mes, numero] = fechaLocal(detalle.fecha).split('-').map(Number);
  const fechaLarga = `${numero} de ${MESES_EN_LETRAS[mes! - 1]} del ${anio}`;
  const dias = c.dias === 1 ? '1 (un) día' : `${c.dias} (${numeroEnLetras(c.dias)}) días`;
  const lista = diagnosticos(detalle);
  const item = (etiqueta: string, valor: string): Content => ({
    text: [{ text: `${etiqueta}:`, bold: true }, ` ${valor}`],
    margin: [0, 0, 0, 4],
  });
  const parrafo = (texto: Content): Content => ({ stack: [texto], margin: [0, 0, 0, 6] });

  const contenido: Content[] = [
    {
      columns: [
        logo(33),
        { width: '*', text: '' },
        { width: 'auto', text: `${p.base}, ${fechaLarga}`, bold: true },
      ],
    },
    {
      text: 'CERTIFICADO MÉDICO',
      alignment: 'center',
      bold: true,
      fontSize: 15,
      characterSpacing: 1.2,
      margin: [0, 8, 0, 8],
    },
    parrafo({ text: 'Certifica que el paciente:', bold: true }),
    {
      ul: [
        item('Apellidos y nombres completos del afiliado/paciente', `${p.apellidos} ${p.nombres}`),
        item('Dirección domiciliaria', 'No registrada'),
        item('Número telefónico de contacto', 'No registrado'),
        item('Institución/empresa donde trabaja', `${EMPRESA.nombre} (base ${p.base})`),
        item('Puesto de trabajo del paciente', p.cargo),
        item('Número de cédula de identidad del paciente', p.cedula),
        item(
          'Número de historia clínica del paciente',
          p.numeroHistoria ? `#${p.numeroHistoria}` : 'Sin historia clínica',
        ),
      ],
      margin: [18, 0, 0, 6],
    },
    parrafo({
      text: [
        'Ha sido atendido en el consultorio médico ',
        { text: EMPRESA.area.toUpperCase(), bold: true },
        ` de ${EMPRESA.nombre} el día `,
        ...fechaConLetras(fechaLocal(detalle.fecha)),
        `, por ${lista.length > 1 ? 'los siguientes diagnósticos' : 'el siguiente diagnóstico'}:`,
      ],
    }),
    {
      stack: lista.map((d) => ({ text: `- ${d.descripcion.toUpperCase()} ${d.codigo}` })),
      bold: true,
      margin: [18, 0, 0, 6],
    },
    parrafo({
      text: [
        'Por lo que requiere ',
        { text: `REPOSO MÉDICO de ${dias}`, bold: true },
        ', desde el ',
        ...fechaConLetras(c.fechaInicio),
        ' hasta el ',
        ...fechaConLetras(c.fechaFin),
        ', inclusive.',
      ],
    }),
    ...(c.observacion ? [parrafo(c.observacion)] : []),
    parrafo({ text: `TIPO DE CONTINGENCIA: ${CONTINGENCIA[detalle.tipoEvento]}`, bold: true }),
    parrafo('Es todo en cuanto puedo decir en honor a la verdad.'),
    parrafo(
      'La persona interesada puede hacer uso de la presente certificación en lo que bien le ' +
        'convenga, bajo su responsabilidad.',
    ),
    conLineaSuperior(
      ANCHO,
      // El certificado se firma a mano: espacio a la izquierda y sello a la derecha, alineados
      firmasMedico(
        [
          {
            imagen: null,
            lineas: [`Dr(a). ${nombreMedico(detalle)}`, ESPECIALIDAD],
          },
          {
            imagen: detalle.medico.sello,
            lineas: [
              { text: nombreMedico(detalle).toUpperCase(), bold: true },
              ESPECIALIDAD,
              `CI: ${detalle.medico.cedula}`,
              ...(detalle.medico.codigoMedico ? [`Código: ${detalle.medico.codigoMedico}`] : []),
            ],
          },
        ],
        T.pequeno,
      ),
      15,
    ),
    conLineaSuperior(ANCHO, {
      stack: [
        {
          text: [
            `${datosConsultorio(p.base)} | `,
            { text: 'Documento generado electrónicamente', bold: true },
          ],
        },
        { text: `Certificado N°: ${c.codigo} | ${fechaHora(ahora)}` },
      ],
      alignment: 'center',
      fontSize: T.mini,
      color: COLOR.gris,
    }),
  ];

  return {
    contenido,
    opciones: {
      titulo: `${NOMBRES_DOCUMENTO.certificado} ${c.codigo}`,
      tamano: T.base,
      marcaAgua: 'CERTIFICADO',
    },
  };
}

// ================================================================= común

/** Código del documento: el de la atención para la receta, el propio para el certificado. */
export function codigoDocumento(detalle: AtencionDetalle, tipo: TipoDocumento): string {
  return tipo === 'receta' ? detalle.codigo : detalle.certificado!.codigo;
}

/** Definición del documento pedido. */
export function pdfDocumento(
  detalle: AtencionDetalle,
  tipo: TipoDocumento,
  ahora = new Date(),
): DocumentoPdf {
  return tipo === 'receta' ? pdfReceta(detalle, ahora) : pdfCertificado(detalle, ahora);
}

/** Nombre del PDF adjunto: "receta-ATE-2026-0001.pdf", "certificado-CER-2026-0001.pdf". */
export function nombreArchivoDocumento(detalle: AtencionDetalle, tipo: TipoDocumento): string {
  return `${tipo}-${codigoDocumento(detalle, tipo)}.pdf`;
}
