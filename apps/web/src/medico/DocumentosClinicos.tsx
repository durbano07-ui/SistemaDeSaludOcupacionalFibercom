import { ErrorFilled } from '@carbon/icons-react';
import {
  type AtencionDetalle,
  edadDetallada,
  fechaEnLetras,
  fechaLocal,
  type HistoriaDetalle,
  NOMBRES_CONSUMO_ALCOHOL,
  NOMBRES_CONSUMO_TABACO,
  numeroEnLetras,
  type ResumenPaciente,
  type TipoEvento,
} from '@smo/shared';

import { Logo } from '../componentes/Logo';
import { EMPRESA } from '../lib/empresa';
import {
  dayjs,
  formatearDia,
  formatearFecha,
  formatearFechaHora,
  ZONA_HORARIA,
} from '../lib/fecha';

// Receta, certificado e historia clínica: formatos de Modelo_Documentos/ con la identidad de
// FIBERCOM.

/** Tipo de contingencia del certificado según el tipo de evento de la atención. */
const CONTINGENCIA: Record<TipoEvento, string> = {
  enfermedad_comun: 'ENFERMEDAD GENERAL',
  enfermedad_profesional: 'ENFERMEDAD PROFESIONAL',
  accidente_trabajo: 'ACCIDENTE DE TRABAJO',
  incidente_trabajo: 'INCIDENTE DE TRABAJO',
  // Los grupos cuentan para las matrices; como contingencia son enfermedad general.
  grupo_prioritario: 'ENFERMEDAD GENERAL',
  grupo_vulnerable: 'ENFERMEDAD GENERAL',
};

const diagnosticos = (d: AtencionDetalle) => [d.diagnostico, ...d.diagnosticosAdicionales];
const nombreMedico = (d: AtencionDetalle) => `${d.medico.nombres} ${d.medico.apellidos}`;
const ESPECIALIDAD = 'Medicina Ocupacional';

/** Datos de la empresa para el pie: solo los que estén registrados (RUC, dirección, teléfono). */
function datosEmpresa(base: string): string {
  return [
    `${EMPRESA.nombre}, ${EMPRESA.area}, base ${base}`,
    EMPRESA.ruc && `RUC: ${EMPRESA.ruc}`,
    EMPRESA.direccion,
    EMPRESA.telefono && `Teléfono: ${EMPRESA.telefono}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Fecha 'YYYY-MM-DD' en números y en letras: "26/11/2026 (veintiséis de noviembre de …)". */
function FechaConLetras({ fecha }: { fecha: string }) {
  return (
    <>
      <strong>{formatearDia(fecha)}</strong> ({fechaEnLetras(fecha)})
    </>
  );
}

function FirmaNoDigital() {
  return <div className="smo-doc-firma__digital">Documento no firmado digitalmente</div>;
}

// =================================================================== RECETA

export function Receta({ detalle }: { detalle: AtencionDetalle }) {
  const receta = detalle.receta!;
  const p = detalle.paciente;
  const edad = edadDetallada(p.fechaNacimiento, fechaLocal(detalle.fecha)).texto;

  return (
    <article className="smo-receta" aria-label="Receta médica">
      <header className="smo-receta__cabecera">
        <Logo tamano="documento" />
        <span className="smo-receta__fecha">{formatearFecha(detalle.fecha)}</span>
        <h2 className="smo-receta__titulo">RECETA MÉDICA</h2>
        <p className="smo-receta__subtitulo">Prescripción médica · {detalle.codigo}</p>
      </header>

      <section className="smo-receta__paciente" aria-label="Datos del paciente">
        <h3>DATOS DEL PACIENTE</h3>
        <dl>
          <div className="smo-receta__dato smo-receta__dato--ancho">
            <dt>Nombre:</dt>
            <dd>
              {p.apellidos} {p.nombres}
            </dd>
          </div>
          <div className="smo-receta__dato">
            <dt>Cédula:</dt>
            <dd>{p.cedula}</dd>
          </div>
          <div className="smo-receta__dato">
            <dt>Edad:</dt>
            <dd>{edad}</dd>
          </div>
          <div className="smo-receta__dato">
            <dt>Sexo:</dt>
            <dd>{p.sexo === 'mujer' ? 'Femenino' : 'Masculino'}</dd>
          </div>
          <div className="smo-receta__dato smo-receta__dato--ancho">
            <dt>Diagnóstico:</dt>
            <dd>
              {diagnosticos(detalle).map((d) => (
                <span key={d.codigo} className="smo-receta__diagnostico">
                  <span className="smo-receta__codigo">{d.codigo}</span> {d.descripcion}
                </span>
              ))}
            </dd>
          </div>
          <div className="smo-receta__dato">
            <dt>Alergias:</dt>
            <dd>{p.alergias ?? 'Ninguna registrada'}</dd>
          </div>
          <div className="smo-receta__dato smo-receta__dato--ancho">
            <dt>Médico:</dt>
            <dd>{nombreMedico(detalle)}</dd>
          </div>
        </dl>
      </section>

      {receta.medicamentos.map((m, i) => (
        <section
          key={`${m.nombre}-${i}`}
          className="smo-receta__rp"
          aria-label={`Medicamento ${i + 1}`}
        >
          <div className="smo-receta__rp-marca">
            <strong>Rp.</strong>
            <span>receta</span>
          </div>
          <dl className="smo-receta__rp-detalle">
            <div>
              <dt>MEDICAMENTO</dt>
              <dd>
                <span className="smo-receta__numero">#{i + 1}</span>{' '}
                <strong className="smo-receta__medicamento">{m.nombre.toUpperCase()}</strong>
              </dd>
            </div>
            {/* Solo las recetas anteriores (catálogo) las tienen por separado */}
            {m.presentacion && (
              <div>
                <dt>PRESENTACIÓN</dt>
                <dd>{m.presentacion.toUpperCase()}</dd>
              </div>
            )}
            {m.concentracion && (
              <div>
                <dt>CONCENTRACIÓN</dt>
                <dd>{m.concentracion.toUpperCase()}</dd>
              </div>
            )}
            <div>
              <dt>CANTIDAD</dt>
              <dd>{m.cantidad}</dd>
            </div>
            <div>
              <dt>DOSIS</dt>
              <dd>{m.dosis.toUpperCase()}</dd>
            </div>
            <div>
              <dt>FRECUENCIA</dt>
              <dd>{m.frecuencia.toUpperCase()}</dd>
            </div>
            <div>
              <dt>DURACIÓN</dt>
              <dd>{m.duracion.toUpperCase()}</dd>
            </div>
          </dl>
          <div className="smo-receta__rp-indicaciones">
            <h4>INDICACIONES</h4>
            <strong>{m.nombre.toUpperCase()}:</strong>
            <p>
              {(
                m.indicaciones ?? `Tomar ${m.dosis} ${m.frecuencia} durante ${m.duracion}`
              ).toUpperCase()}
            </p>
          </div>
        </section>
      ))}

      {receta.advertencias && (
        <section className="smo-receta__advertencias" aria-label="Advertencias">
          <h3>
            <ErrorFilled size={16} aria-hidden="true" /> Advertencias
          </h3>
          <p>{receta.advertencias}</p>
        </section>
      )}

      <div className="smo-receta__notas">
        <section className="smo-receta__alarma">
          <h3>SIGNOS DE ALARMA</h3>
          <p>{receta.signosAlarma ?? '—'}</p>
        </section>
        <section className="smo-receta__recomendaciones">
          <h3>RECOMENDACIONES NO FARMACOLÓGICAS</h3>
          <p>{receta.recomendaciones ?? '—'}</p>
        </section>
      </div>

      {detalle.proximaCita && (
        <p className="smo-receta__cita">
          <strong>Próxima cita:</strong> {formatearDia(detalle.proximaCita)}
        </p>
      )}

      <div className="smo-doc-firma">
        <div className="smo-doc-firma__persona">
          <div className="smo-doc-firma__linea" />
          <span>Dr(a). {nombreMedico(detalle)}</span>
          <span>
            {ESPECIALIDAD}
            {detalle.medico.codigoMedico ? ` · Cód. ${detalle.medico.codigoMedico}` : ''}
          </span>
        </div>
        <FirmaNoDigital />
      </div>

      <footer className="smo-receta__pie">
        <p>
          <strong className="smo-receta__articulo">ART.19.-</strong> La vigencia máxima de las
          recetas médicas que contengan medicamentos antimicrobianos es de tres (03) días contados
          desde su prescripción.
        </p>
        <p>
          <strong>{datosEmpresa(p.base)}</strong> | Documento generado electrónicamente - Válido
          como prescripción médica
        </p>
        <p className="smo-receta__conserve">
          Conserve esta receta para futuras consultas |{' '}
          {formatearFechaHora(new Date()).slice(0, 16)}
        </p>
      </footer>
    </article>
  );
}

// ============================================================== CERTIFICADO

export function Certificado({ detalle }: { detalle: AtencionDetalle }) {
  const c = detalle.certificado!;
  const p = detalle.paciente;
  const fechaLarga = dayjs(detalle.fecha).tz(ZONA_HORARIA).format('D [de] MMMM [del] YYYY');
  const dias = c.dias === 1 ? '1 (un) día' : `${c.dias} (${numeroEnLetras(c.dias)}) días`;

  return (
    <article className="smo-certificado" aria-label="Certificado médico">
      <span className="smo-certificado__marca" aria-hidden="true">
        CERTIFICADO
      </span>
      <header className="smo-certificado__cabecera">
        <Logo tamano="documento" />
        <span className="smo-certificado__lugar">
          {p.base}, {fechaLarga}
        </span>
      </header>
      <h2 className="smo-certificado__titulo">CERTIFICADO MÉDICO</h2>

      <p>
        <strong>Certifica que el paciente:</strong>
      </p>
      <ul className="smo-certificado__datos">
        <li>
          <strong>Apellidos y nombres completos del afiliado/paciente:</strong> {p.apellidos}{' '}
          {p.nombres}
        </li>
        <li>
          <strong>Dirección domiciliaria:</strong> No registrada
        </li>
        <li>
          <strong>Número telefónico de contacto:</strong> No registrado
        </li>
        <li>
          <strong>Institución/empresa donde trabaja:</strong> {EMPRESA.nombre} (base {p.base})
        </li>
        <li>
          <strong>Puesto de trabajo del paciente:</strong> {p.cargo}
        </li>
        <li>
          <strong>Número de cédula de identidad del paciente:</strong> {p.cedula}
        </li>
        <li>
          <strong>Número de historia clínica del paciente:</strong>{' '}
          {p.numeroHistoria ? `#${p.numeroHistoria}` : 'Sin historia clínica'}
        </li>
      </ul>

      <p>
        Ha sido atendido en el consultorio médico <strong>{EMPRESA.area.toUpperCase()}</strong> de{' '}
        {EMPRESA.nombre} el día <FechaConLetras fecha={fechaLocal(detalle.fecha)} />, por{' '}
        {diagnosticos(detalle).length > 1
          ? 'los siguientes diagnósticos'
          : 'el siguiente diagnóstico'}
        :
      </p>
      <ul className="smo-certificado__diagnosticos">
        {diagnosticos(detalle).map((d) => (
          <li key={d.codigo}>
            - {d.descripcion.toUpperCase()} {d.codigo}
          </li>
        ))}
      </ul>

      <p>
        Por lo que requiere <strong>REPOSO MÉDICO de {dias}</strong>, desde el{' '}
        <FechaConLetras fecha={c.fechaInicio} /> hasta el <FechaConLetras fecha={c.fechaFin} />,
        inclusive.
      </p>
      {c.observacion && <p>{c.observacion}</p>}

      <p className="smo-certificado__contingencia">
        TIPO DE CONTINGENCIA: {CONTINGENCIA[detalle.tipoEvento]}
      </p>

      <p>Es todo en cuanto puedo decir en honor a la verdad.</p>
      <p>
        La persona interesada puede hacer uso de la presente certificación en lo que bien le
        convenga, bajo su responsabilidad.
      </p>

      <div className="smo-doc-firma smo-certificado__firma">
        <div className="smo-doc-firma__persona">
          <div className="smo-doc-firma__linea" />
          <span>Dr(a). {nombreMedico(detalle)}</span>
          <span>{ESPECIALIDAD}</span>
        </div>
        <FirmaNoDigital />
      </div>

      <div className="smo-certificado__medico">
        <div className="smo-doc-firma__linea smo-doc-firma__linea--larga" />
        <strong>{nombreMedico(detalle).toUpperCase()}</strong>
        <span>{ESPECIALIDAD}</span>
        <span>CI: {detalle.medico.cedula}</span>
        {detalle.medico.codigoMedico && <span>Código: {detalle.medico.codigoMedico}</span>}
      </div>

      <footer className="smo-certificado__pie">
        <p>
          {datosEmpresa(p.base)} | <strong>Documento generado electrónicamente</strong>
        </p>
        <p>
          Certificado N°: {c.codigo} | {formatearFechaHora(new Date()).slice(0, 16)}
        </p>
      </footer>
    </article>
  );
}

// ========================================================= HISTORIA CLÍNICA

interface HistoriaClinicaProps {
  historia: HistoriaDetalle;
  paciente: ResumenPaciente;
  /** Quien genera el documento (firma). */
  responsable: string;
}

/** Historia clínica: datos del paciente, antecedentes y hábitos. Cabecera como la de la receta. */
export function HistoriaClinica({ historia: h, paciente: p, responsable }: HistoriaClinicaProps) {
  const texto = (valor: string | null) => valor ?? 'No refiere';
  const antecedentes: [string, string | null][] = [
    ['Antecedentes personales', h.antecedentesPersonales],
    ['Antecedentes quirúrgicos', h.antecedentesQuirurgicos],
    ['Antecedentes familiares', h.antecedentesFamiliares],
    ['Medicación habitual', h.medicacionHabitual],
  ];
  const habitos: [string, string | null][] = [
    ['Tabaco', h.consumoTabaco && NOMBRES_CONSUMO_TABACO[h.consumoTabaco]],
    ['Alcohol', h.consumoAlcohol && NOMBRES_CONSUMO_ALCOHOL[h.consumoAlcohol]],
    ['Otras sustancias', h.otrasSustancias],
    ['Actividad física', h.actividadFisica],
  ];

  return (
    <article className="smo-receta smo-historia-doc" aria-label="Historia clínica">
      <header className="smo-receta__cabecera">
        <Logo tamano="documento" />
        <span className="smo-receta__fecha">Apertura: {formatearDia(h.fechaApertura)}</span>
        <h2 className="smo-receta__titulo">HISTORIA CLÍNICA</h2>
        <p className="smo-receta__subtitulo">
          {EMPRESA.area} · N° {h.numeroHistoria}
        </p>
      </header>

      <section className="smo-receta__paciente" aria-label="Datos del paciente">
        <h3>DATOS DEL PACIENTE</h3>
        <dl>
          <div className="smo-receta__dato smo-receta__dato--ancho">
            <dt>Apellidos y nombres:</dt>
            <dd>
              {p.apellidos} {p.nombres}
            </dd>
          </div>
          <div className="smo-receta__dato">
            <dt>Cédula:</dt>
            <dd>{p.cedula}</dd>
          </div>
          <div className="smo-receta__dato">
            <dt>Edad:</dt>
            <dd>{p.edad} años</dd>
          </div>
          <div className="smo-receta__dato">
            <dt>Sexo:</dt>
            <dd>{p.sexo === 'mujer' ? 'Femenino' : 'Masculino'}</dd>
          </div>
          <div className="smo-receta__dato">
            <dt>Cargo:</dt>
            <dd>{p.cargo}</dd>
          </div>
          <div className="smo-receta__dato">
            <dt>Departamento:</dt>
            <dd>{p.departamento}</dd>
          </div>
          <div className="smo-receta__dato">
            <dt>Base:</dt>
            <dd>{p.base}</dd>
          </div>
        </dl>
      </section>

      <section className="smo-receta__advertencias" aria-label="Alergias">
        <h3>
          <ErrorFilled size={16} aria-hidden="true" /> ALERGIAS
        </h3>
        <p>{h.alergias ?? 'No refiere alergias'}</p>
      </section>

      <section className="smo-historia-doc__seccion" aria-label="Antecedentes">
        <h3>ANTECEDENTES</h3>
        <dl>
          {antecedentes.map(([etiqueta, valor]) => (
            <div key={etiqueta}>
              <dt>{etiqueta}</dt>
              <dd>{texto(valor)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="smo-historia-doc__seccion" aria-label="Hábitos">
        <h3>HÁBITOS</h3>
        <dl className="smo-historia-doc__habitos">
          {habitos.map(([etiqueta, valor]) => (
            <div key={etiqueta}>
              <dt>{etiqueta}</dt>
              <dd>{texto(valor)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="smo-doc-firma">
        <div className="smo-doc-firma__persona">
          <div className="smo-doc-firma__linea" />
          <span>{responsable}</span>
          <span>{ESPECIALIDAD}</span>
        </div>
        <FirmaNoDigital />
      </div>

      <footer className="smo-receta__pie">
        <p>
          <strong>{datosEmpresa(p.base)}</strong> | Documento generado electrónicamente ·
          Información confidencial del paciente
        </p>
        <p className="smo-receta__conserve">
          Historia N° {h.numeroHistoria} · Última actualización:{' '}
          {formatearFechaHora(h.actualizadoEn).slice(0, 16)} · Generado:{' '}
          {formatearFechaHora(new Date()).slice(0, 16)}
        </p>
      </footer>
    </article>
  );
}
