import {
  type AtencionDetalle,
  CONTINGENCIA,
  datosEmpresa,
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

import { h } from '../../common/pdf/html.js';
import { PdfService } from '../../common/pdf/pdf.service.js';
import { fechaCorta, fechaHora } from '../reportes/exportacion/comun.js';

// Receta y certificado en HTML para el PDF que se envía al paciente. Copian el formato de
// apps/web/src/medico/DocumentosClinicos.tsx (mismas clases) y los estilos de impresión de
// apps/web/src/estilos/_documentos.scss: si se cambia uno, hay que cambiar el otro.

const NEGRO = '#1d1d1b';
const ROJO = '#c14130';
const ERROR = '#da1e28';
const BORDE = '#e0e0e0';
const GRIS = '#525252';

const ESTILOS = `
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: ${NEGRO};
         -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  h2, h3, h4, p, ul, dl, dd { margin: 0; padding: 0; font-size: inherit; line-height: inherit; }
  ul { list-style: none; }
  strong { font-weight: 700; }
  .logo { display: block; height: 2.75rem; }

  .documento { position: relative; display: flex; flex-direction: column; gap: 0.5rem;
               overflow: hidden; font-size: 9.5pt; line-height: 1.45; }

  /* ------------------------------------------------------------ receta */
  .smo-receta__cabecera { position: relative; display: flex; flex-direction: column;
                          align-items: center; padding-bottom: 1rem;
                          border-bottom: 2px solid ${NEGRO}; }
  .smo-receta__cabecera .logo { align-self: flex-start; }
  .smo-receta__fecha { position: absolute; top: 0.25rem; right: 0; padding: 0.25rem 0.75rem;
                       background: #f4f4f4; border-radius: 1rem; color: ${GRIS};
                       font-size: 0.75rem; }
  .smo-receta__titulo { margin-top: 0.5rem; font-size: 18pt; font-weight: 700;
                        letter-spacing: 0.2em; }
  .smo-receta__subtitulo { padding-bottom: 0.375rem; border-bottom: 3px solid ${ROJO};
                           color: ${GRIS}; font-size: 0.8125rem; letter-spacing: 0.08em; }
  .smo-receta__paciente { padding: 0.375rem 1rem; border-left: 4px solid ${ROJO}; }
  .smo-receta__paciente h3 { margin-bottom: 0.75rem; font-size: 0.8125rem; font-weight: 700;
                             letter-spacing: 0.06em; }
  .smo-receta__paciente dl { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
                             gap: 0.5rem 1rem; }
  .smo-receta__dato { display: flex; flex-direction: column; }
  .smo-receta__dato dt { font-size: 0.75rem; font-weight: 700; }
  .smo-receta__dato--ancho { grid-column: span 2; }
  .smo-receta__diagnostico { display: inline-block; margin-right: 0.375rem; }
  .smo-receta__codigo { display: inline-block; padding: 0 0.375rem; background: ${NEGRO};
                        border-radius: 0.5rem; color: #fff; font-size: 0.75rem;
                        font-weight: 700; }

  .smo-receta__rp { display: grid; grid-template-columns: 5rem minmax(0, 1fr) 12rem;
                    border: 1px solid ${BORDE}; break-inside: avoid; }
  .smo-receta__rp-marca { display: flex; flex-direction: column; align-items: center;
                          padding-top: 1rem; background: #f4f4f4; }
  .smo-receta__rp-marca strong { font-size: 1.375rem; }
  .smo-receta__rp-marca span { color: ${GRIS}; font-size: 0.6875rem; }
  .smo-receta__rp-detalle { padding: 0.375rem 1rem; }
  .smo-receta__rp-detalle > div { display: grid; grid-template-columns: 7.5rem 1fr;
                                  padding: 0.125rem 0; border-bottom: 1px dashed ${BORDE}; }
  .smo-receta__rp-detalle dt { font-size: 0.6875rem; font-weight: 700; letter-spacing: 0.04em; }
  .smo-receta__rp-detalle dd { font-size: 0.8125rem; }
  .smo-receta__numero { color: ${GRIS}; font-size: 0.75rem; }
  .smo-receta__medicamento { font-size: 0.9375rem; }
  .smo-receta__rp-indicaciones { padding: 0.375rem 1rem; border-left: 1px solid ${BORDE};
                                 font-size: 0.8125rem; }
  .smo-receta__rp-indicaciones h4 { margin-bottom: 0.375rem; font-size: 0.6875rem;
                                    font-weight: 700; letter-spacing: 0.04em; }

  .smo-receta__advertencias { padding: 0.375rem 1rem; background: #fff1f1;
                              border: 1px solid #f4b8b8; break-inside: avoid; }
  .smo-receta__advertencias h3 { display: flex; align-items: center; gap: 0.375rem;
                                 margin-bottom: 0.25rem; color: ${ERROR}; font-size: 0.875rem;
                                 font-weight: 700; }
  .smo-receta__advertencias svg { fill: ${ERROR}; }
  .smo-receta__notas { display: grid; grid-template-columns: 1fr 1fr;
                       border: 1px solid ${BORDE}; break-inside: avoid; }
  .smo-receta__notas section { padding: 0.375rem 1rem; }
  .smo-receta__notas h3 { margin-bottom: 0.375rem; font-size: 0.75rem; font-weight: 700;
                          letter-spacing: 0.04em; }
  .smo-receta__alarma { background: #fff8e6; }
  .smo-receta__recomendaciones { background: #f4f4f4; border-left: 1px solid ${BORDE}; }
  .smo-receta__pie { padding-top: 0.75rem; border-top: 1px solid ${BORDE}; color: ${GRIS};
                     font-size: 0.6875rem; break-inside: avoid; }
  .smo-receta__articulo { color: ${ROJO}; }
  .smo-receta__conserve { color: #8d8d8d; }

  /* ------------------------------------------------------- firma (ambos) */
  .smo-doc-firma { display: grid; grid-template-columns: 1fr 1fr; align-items: end; gap: 2rem;
                   margin-top: 1.25rem; break-inside: avoid; }
  .smo-doc-firma__persona { display: flex; flex-direction: column; align-items: center;
                            font-size: 0.75rem; }
  .smo-doc-firma__linea { width: 80%; margin-bottom: 0.375rem; border-top: 1px solid ${NEGRO}; }
  .smo-doc-firma__linea--larga { width: 18rem; max-width: 100%; }
  .smo-doc-firma__digital { padding: 1rem; border: 1px dashed #a8a8a8; color: #8d8d8d;
                            font-size: 0.6875rem; text-align: center; }

  /* ------------------------------------------------------- certificado */
  .smo-certificado > p, .smo-certificado > ul { position: relative; }
  .smo-certificado__marca { position: absolute; top: 45%; left: 50%;
                            color: rgb(29 29 27 / 4%); font-size: 5.5rem; font-weight: 700;
                            letter-spacing: 0.1em; transform: translate(-50%, -50%) rotate(-45deg);
                            white-space: nowrap; }
  .smo-certificado__cabecera { display: flex; align-items: flex-start;
                               justify-content: space-between; gap: 1rem; }
  .smo-certificado__lugar { font-weight: 700; }
  .smo-certificado__titulo { margin: 0.5rem 0; font-size: 15pt; font-weight: 700;
                             letter-spacing: 0.08em; text-align: center; }
  .smo-certificado__datos { display: flex; flex-direction: column; gap: 0.375rem;
                            padding-left: 2rem; list-style: disc; }
  .smo-certificado__diagnosticos { padding-left: 1.5rem; font-weight: 700; }
  .smo-certificado__contingencia { font-weight: 700; }
  .smo-certificado__firma { padding-top: 1rem; border-top: 1px solid ${BORDE}; }
  .smo-certificado__medico { display: flex; flex-direction: column; align-items: center;
                             gap: 0.125rem; margin-top: 0.75rem; break-inside: avoid; }
  .smo-certificado__medico strong { font-size: 1rem; }
  .smo-certificado__medico span { color: ${GRIS}; }
  .smo-certificado__pie { padding-top: 0.75rem; border-top: 1px solid ${BORDE}; color: ${GRIS};
                          font-size: 0.6875rem; text-align: center; break-inside: avoid; }
`;

/** Ícono ErrorFilled de Carbon (16 px), como en la web. */
const ICONO_ADVERTENCIA =
  '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8,1C4.1,1,1,4.1,1,8s3.1,7,7,7s7-3.1,7-7S11.9,1,8,1z M10.7,11.5L4.5,5.3l0.8-0.8l6.2,6.2L10.7,11.5z"/></svg>';

const LOGO = `<img class="logo" src="${PdfService.logo}" alt="FIBERCOM">`;

const diagnosticos = (d: AtencionDetalle) => [d.diagnostico, ...d.diagnosticosAdicionales];
const nombreMedico = (d: AtencionDetalle) => `${d.medico.nombres} ${d.medico.apellidos}`;

/** 'YYYY-MM-DD' → 'dd/mm/aaaa' (fecha de calendario, sin conversión de zona). */
const dia = (fecha: string) => fecha.split('-').reverse().join('/');

/** "26/11/2026 (veintiséis de noviembre de dos mil veintiséis)" */
const fechaConLetras = (fecha: string) =>
  `<strong>${dia(fecha)}</strong> (${h(fechaEnLetras(fecha))})`;

const firmaNoDigital =
  '<div class="smo-doc-firma__digital">Documento no firmado digitalmente</div>';

function pagina(titulo: string, cuerpo: string): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${h(titulo)}</title>
<style>${ESTILOS}</style></head><body>${cuerpo}</body></html>`;
}

// =================================================================== RECETA

/** Receta de la atención en HTML; la atención debe tener receta. */
export function htmlReceta(detalle: AtencionDetalle, ahora = new Date()): string {
  const receta = detalle.receta!;
  const p = detalle.paciente;
  const edad = edadDetallada(p.fechaNacimiento, fechaLocal(detalle.fecha)).texto;
  const dato = (etiqueta: string, valor: string, ancho = false) =>
    `<div class="smo-receta__dato${ancho ? ' smo-receta__dato--ancho' : ''}"><dt>${etiqueta}:</dt><dd>${valor}</dd></div>`;
  const filaRp = (etiqueta: string, valor: string) =>
    `<div><dt>${etiqueta}</dt><dd>${valor}</dd></div>`;

  const medicamentos = receta.medicamentos
    .map((m, i) => {
      const nombre = h(m.nombre.toUpperCase());
      const indicaciones =
        m.indicaciones ?? `Tomar ${m.dosis} ${m.frecuencia} durante ${m.duracion}`;
      return `<section class="smo-receta__rp">
  <div class="smo-receta__rp-marca"><strong>Rp.</strong><span>receta</span></div>
  <dl class="smo-receta__rp-detalle">
    ${filaRp('MEDICAMENTO', `<span class="smo-receta__numero">#${i + 1}</span> <strong class="smo-receta__medicamento">${nombre}</strong>`)}
    ${m.presentacion ? filaRp('PRESENTACIÓN', h(m.presentacion.toUpperCase())) : ''}
    ${m.concentracion ? filaRp('CONCENTRACIÓN', h(m.concentracion.toUpperCase())) : ''}
    ${filaRp('CANTIDAD', h(m.cantidad))}
    ${filaRp('DOSIS', h(m.dosis.toUpperCase()))}
    ${filaRp('FRECUENCIA', h(m.frecuencia.toUpperCase()))}
    ${filaRp('DURACIÓN', h(m.duracion.toUpperCase()))}
  </dl>
  <div class="smo-receta__rp-indicaciones"><h4>INDICACIONES</h4><strong>${nombre}:</strong>
    <p>${h(indicaciones.toUpperCase())}</p></div>
</section>`;
    })
    .join('\n');

  const cuerpo = `<article class="documento smo-receta">
<header class="smo-receta__cabecera">${LOGO}
  <span class="smo-receta__fecha">${fechaCorta(detalle.fecha)}</span>
  <h2 class="smo-receta__titulo">RECETA MÉDICA</h2>
  <p class="smo-receta__subtitulo">Prescripción médica · ${h(detalle.codigo)}</p>
</header>
<section class="smo-receta__paciente"><h3>DATOS DEL PACIENTE</h3><dl>
  ${dato('Nombre', h(`${p.apellidos} ${p.nombres}`), true)}
  ${dato('Cédula', h(p.cedula))}
  ${dato('Edad', h(edad))}
  ${dato('Sexo', p.sexo === 'mujer' ? 'Femenino' : 'Masculino')}
  ${dato(
    'Diagnóstico',
    diagnosticos(detalle)
      .map(
        (d) =>
          `<span class="smo-receta__diagnostico"><span class="smo-receta__codigo">${h(d.codigo)}</span></span>`,
      )
      .join(''),
    true,
  )}
  ${dato('Alergias', h(p.alergias ?? 'Ninguna registrada'))}
  ${dato('Médico', h(nombreMedico(detalle)), true)}
</dl></section>
${medicamentos}
${
  receta.advertencias
    ? `<section class="smo-receta__advertencias"><h3>${ICONO_ADVERTENCIA} Advertencias</h3><p>${h(receta.advertencias)}</p></section>`
    : ''
}
<div class="smo-receta__notas">
  <section class="smo-receta__alarma"><h3>SIGNOS DE ALARMA</h3><p>${h(receta.signosAlarma ?? '—')}</p></section>
  <section class="smo-receta__recomendaciones"><h3>RECOMENDACIONES NO FARMACOLÓGICAS</h3><p>${h(receta.recomendaciones ?? '—')}</p></section>
</div>
${
  detalle.proximaCita
    ? `<p class="smo-receta__cita"><strong>Próxima cita:</strong> ${dia(detalle.proximaCita)}</p>`
    : ''
}
<div class="smo-doc-firma"><div class="smo-doc-firma__persona"><div class="smo-doc-firma__linea"></div>
  <span>Dr(a). ${h(nombreMedico(detalle))}</span>
  <span>${ESPECIALIDAD}${detalle.medico.codigoMedico ? ` · Cód. ${h(detalle.medico.codigoMedico)}` : ''}</span>
</div>${firmaNoDigital}</div>
<footer class="smo-receta__pie">
  <p><strong class="smo-receta__articulo">ART.19.-</strong> La vigencia máxima de las recetas
    médicas que contengan medicamentos antimicrobianos es de tres (03) días contados desde su
    prescripción.</p>
  <p><strong>${h(datosEmpresa(p.base))}</strong> | Documento generado electrónicamente - Válido
    como prescripción médica</p>
  <p class="smo-receta__conserve">Conserve esta receta para futuras consultas | ${fechaHora(ahora)}</p>
</footer>
</article>`;
  return pagina(`${NOMBRES_DOCUMENTO.receta} ${detalle.codigo}`, cuerpo);
}

// ============================================================== CERTIFICADO

/** Certificado de reposo de la atención en HTML; la atención debe tener certificado. */
export function htmlCertificado(detalle: AtencionDetalle, ahora = new Date()): string {
  const c = detalle.certificado!;
  const p = detalle.paciente;
  const [anio, mes, numero] = fechaLocal(detalle.fecha).split('-').map(Number);
  const fechaLarga = `${numero} de ${MESES_EN_LETRAS[mes! - 1]} del ${anio}`;
  const dias = c.dias === 1 ? '1 (un) día' : `${c.dias} (${numeroEnLetras(c.dias)}) días`;
  const lista = diagnosticos(detalle);
  const item = (etiqueta: string, valor: string) =>
    `<li><strong>${etiqueta}:</strong> ${valor}</li>`;

  const cuerpo = `<article class="documento smo-certificado">
<span class="smo-certificado__marca" aria-hidden="true">CERTIFICADO</span>
<header class="smo-certificado__cabecera">${LOGO}
  <span class="smo-certificado__lugar">${h(p.base)}, ${fechaLarga}</span></header>
<h2 class="smo-certificado__titulo">CERTIFICADO MÉDICO</h2>
<p><strong>Certifica que el paciente:</strong></p>
<ul class="smo-certificado__datos">
  ${item('Apellidos y nombres completos del afiliado/paciente', h(`${p.apellidos} ${p.nombres}`))}
  ${item('Dirección domiciliaria', 'No registrada')}
  ${item('Número telefónico de contacto', 'No registrado')}
  ${item('Institución/empresa donde trabaja', `${EMPRESA.nombre} (base ${h(p.base)})`)}
  ${item('Puesto de trabajo del paciente', h(p.cargo))}
  ${item('Número de cédula de identidad del paciente', h(p.cedula))}
  ${item(
    'Número de historia clínica del paciente',
    p.numeroHistoria ? `#${h(p.numeroHistoria)}` : 'Sin historia clínica',
  )}
</ul>
<p>Ha sido atendido en el consultorio médico <strong>${EMPRESA.area.toUpperCase()}</strong> de
  ${EMPRESA.nombre} el día ${fechaConLetras(fechaLocal(detalle.fecha))}, por
  ${lista.length > 1 ? 'los siguientes diagnósticos' : 'el siguiente diagnóstico'}:</p>
<ul class="smo-certificado__diagnosticos">
  ${lista.map((d) => `<li>- ${h(d.descripcion.toUpperCase())} ${h(d.codigo)}</li>`).join('')}
</ul>
<p>Por lo que requiere <strong>REPOSO MÉDICO de ${dias}</strong>, desde el
  ${fechaConLetras(c.fechaInicio)} hasta el ${fechaConLetras(c.fechaFin)}, inclusive.</p>
${c.observacion ? `<p>${h(c.observacion)}</p>` : ''}
<p class="smo-certificado__contingencia">TIPO DE CONTINGENCIA: ${CONTINGENCIA[detalle.tipoEvento]}</p>
<p>Es todo en cuanto puedo decir en honor a la verdad.</p>
<p>La persona interesada puede hacer uso de la presente certificación en lo que bien le convenga,
  bajo su responsabilidad.</p>
<div class="smo-doc-firma smo-certificado__firma"><div class="smo-doc-firma__persona">
  <div class="smo-doc-firma__linea"></div>
  <span>Dr(a). ${h(nombreMedico(detalle))}</span><span>${ESPECIALIDAD}</span>
</div>${firmaNoDigital}</div>
<div class="smo-certificado__medico">
  <div class="smo-doc-firma__linea smo-doc-firma__linea--larga"></div>
  <strong>${h(nombreMedico(detalle).toUpperCase())}</strong>
  <span>${ESPECIALIDAD}</span>
  <span>CI: ${h(detalle.medico.cedula)}</span>
  ${detalle.medico.codigoMedico ? `<span>Código: ${h(detalle.medico.codigoMedico)}</span>` : ''}
</div>
<footer class="smo-certificado__pie">
  <p>${h(datosEmpresa(p.base))} | <strong>Documento generado electrónicamente</strong></p>
  <p>Certificado N°: ${h(c.codigo)} | ${fechaHora(ahora)}</p>
</footer>
</article>`;
  return pagina(`${NOMBRES_DOCUMENTO.certificado} ${c.codigo}`, cuerpo);
}

// ================================================================= común

/** Código del documento: el de la atención para la receta, el propio para el certificado. */
export function codigoDocumento(detalle: AtencionDetalle, tipo: TipoDocumento): string {
  return tipo === 'receta' ? detalle.codigo : detalle.certificado!.codigo;
}

/** HTML del documento pedido. */
export function htmlDocumento(
  detalle: AtencionDetalle,
  tipo: TipoDocumento,
  ahora = new Date(),
): string {
  return tipo === 'receta' ? htmlReceta(detalle, ahora) : htmlCertificado(detalle, ahora);
}

/** Nombre del PDF adjunto: "receta-ATE-2026-0001.pdf", "certificado-CER-2026-0001.pdf". */
export function nombreArchivoDocumento(detalle: AtencionDetalle, tipo: TipoDocumento): string {
  return `${tipo}-${codigoDocumento(detalle, tipo)}.pdf`;
}
