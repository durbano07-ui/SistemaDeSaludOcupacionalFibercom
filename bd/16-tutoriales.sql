-- =====================================================================
--  ERP FIBERCOM — Sistema de Medicina Ocupacional
--  16 · Tutoriales: guías interactivas que llevan al usuario por la pantalla, paso a paso
--  Se ejecuta DESPUÉS de 15-capacitacion-plan-recordatorios.sql. No modifica datos existentes;
--  agrega los tutoriales iniciales (el administrador los puede editar o despublicar).
-- =====================================================================
SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- Un tutorial. «modulo» decide quién lo ve: general y capacitaciones, todos; atenciones, quien
-- tiene datos_clinicos; reportes, quien tiene reportes; administracion, solo el administrador.
CREATE TABLE tutorial (
  id_tutorial           INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  titulo                VARCHAR(150)      NOT NULL,
  modulo                VARCHAR(30)       NOT NULL,
  resumen               VARCHAR(500)      NULL,
  -- Posición dentro de su módulo (de menor a mayor)
  orden                 SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  -- 0: borrador, solo lo ve el administrador
  publicado             BOOLEAN           NOT NULL DEFAULT 1,
  actualizado_en        DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  id_usuario_actualiza  INT UNSIGNED      NULL,
  PRIMARY KEY (id_tutorial),
  KEY ix_tutorial_modulo (modulo, orden),
  CONSTRAINT ck_tutorial_modulo
    CHECK (modulo IN ('general', 'atenciones', 'reportes', 'capacitaciones', 'administracion')),
  CONSTRAINT fk_tutorial_usuario FOREIGN KEY (id_usuario_actualiza)
    REFERENCES usuario (id_usuario) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

-- Pasos de un tutorial, en orden. «ancla»: código del elemento de la pantalla que se resalta
-- (la lista está en el sistema, packages/shared/src/tutoriales/anclas.ts). NULL: el mensaje sale
-- en el centro de la pantalla, sin resaltar nada.
CREATE TABLE tutorial_paso (
  id_paso      INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  id_tutorial  INT UNSIGNED      NOT NULL,
  orden        SMALLINT UNSIGNED NOT NULL,
  texto        VARCHAR(1000)     NOT NULL,
  ancla        VARCHAR(60)       NULL,
  PRIMARY KEY (id_paso),
  UNIQUE KEY uk_paso_orden (id_tutorial, orden),
  CONSTRAINT fk_paso_tutorial FOREIGN KEY (id_tutorial)
    REFERENCES tutorial (id_tutorial) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

-- ---------------------------------------------------------------------
--  Tutoriales iniciales
-- ---------------------------------------------------------------------

-- General ------------------------------------------------------------
INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Moverse entre los módulos', 'general',
   'Cómo pasar de Atenciones a Capacitaciones y volver.', 1);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'general.otras-funciones', 'Este es el botón «Otras funciones». Púlsalo para ver los módulos del sistema.'),
  (@t, 2, NULL, 'El módulo en el que estás aparece marcado; pulsa otro para ir a él. Solo ves los módulos que tu cuenta tiene permitidos: si te falta alguno, pídelo al administrador. Los tutoriales se abren con el botón «?» que está al lado.');

INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Cambiar tu contraseña y cerrar sesión', 'general',
   'Dónde cambiar la contraseña y cómo salir de forma segura.', 2);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'general.perfil', 'Pulsa el botón «Perfil» para ver tus datos.'),
  (@t, 2, 'general.cambiar-contrasena', 'Pulsa «Cambiar contraseña». Escribe la contraseña actual, la nueva y repítela.'),
  (@t, 3, 'general.cerrar-sesion', 'Cuando termines, pulsa «Cerrar sesión». Hazlo siempre que uses una computadora compartida.');

-- Atenciones -----------------------------------------------------------
INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Buscar un paciente', 'atenciones',
   'Cómo encontrar a un trabajador y qué muestra su tarjeta.', 1);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'atenciones.pacientes', 'Pulsa «Pacientes» para buscar a un trabajador.'),
  (@t, 2, 'atenciones.buscar-paciente', 'Escribe al menos 2 caracteres de la cédula, los nombres o los apellidos y elige al paciente de la lista.'),
  (@t, 3, 'atenciones.tarjeta', 'Aquí ves sus alergias, sus condiciones prioritarias y si tiene un caso abierto. Revísala antes de atender.'),
  (@t, 4, 'atenciones.secciones', 'En estas pestañas están sus atenciones, su historia clínica, sus fichas y matrices y sus consultas anteriores.');

INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Registrar una atención', 'atenciones',
   'Las cinco etapas de una atención: consulta, examen físico, diagnóstico, receta y certificado.', 2);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'atenciones.pacientes', 'Primero elige al paciente: pulsa «Pacientes» y búscalo. Si ya está elegido, pulsa «Siguiente».'),
  (@t, 2, 'atenciones.nueva', 'Pulsa «Nueva atención». Si dejaste una sin terminar, el botón dice «Continuar atención».'),
  (@t, 3, 'atenciones.etapas', 'La atención tiene cinco etapas: Consulta, Examen físico, Diagnóstico, Receta y Certificado y cita. Pulsa cualquiera para ir a ella.'),
  (@t, 4, 'atenciones.formulario', 'Completa cada etapa. Consulta: tipo de atención, motivo y enfermedad actual. Examen físico: signos vitales (opcionales). Diagnóstico: el código CIE-10. Receta: «Agregar medicamento». Certificado y cita: reposo y próxima cita, si corresponden.'),
  (@t, 5, 'atenciones.siguiente', 'Pasa a la etapa siguiente con «Siguiente». Si un signo vital está fuera de lo normal o el paciente tiene alergias, el sistema te avisa.'),
  (@t, 6, 'atenciones.guardar', 'Al terminar, pulsa «Guardar atención» (o Ctrl + Enter). Si cierras antes, puedes elegir «Cerrar y continuar después» y retomarla luego.');

INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Imprimir o enviar la receta y el certificado', 'atenciones',
   'Cómo abrir, imprimir o enviar por correo los documentos de una atención.', 3);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'atenciones.lista', 'Estas son las atenciones del paciente en el mes (si no aparecen, elígelo primero con «Pacientes»). En las columnas Receta y Certificado, pulsa el documento que necesitas.'),
  (@t, 2, 'atenciones.imprimir', 'Pulsa «Imprimir / Guardar PDF» para imprimirlo o guardarlo en el equipo.'),
  (@t, 3, 'atenciones.enviar-correo', 'O pulsa «Enviar por correo» para mandárselo al paciente. Necesita un correo registrado: si no lo tiene, pide al administrador que lo agregue en Usuarios.');

INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Historia clínica', 'atenciones',
   'Cómo abrir, ver y completar la historia clínica de un paciente.', 4);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'atenciones.secciones', 'Con el paciente elegido, abre la pestaña «Historia clínica».'),
  (@t, 2, 'atenciones.historia', 'Si todavía no tiene historia, pulsa «Abrir historia clínica» y completa los antecedentes y los hábitos. Si ya la tiene, «Ver historia clínica» la muestra y «Editar» la actualiza.');

INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Atención virtual con Google Meet', 'atenciones',
   'Cómo atender a un paciente a distancia y registrar esa atención.', 5);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'atenciones.virtual', 'Con el paciente elegido, pulsa «Atención virtual». El sistema crea la reunión de Google Meet y envía el enlace al correo del paciente.'),
  (@t, 2, NULL, 'En la ventana, pulsa «Abrir Google Meet» para entrar a la reunión. Al terminar, pulsa «Registrar la atención»: se abre la nueva atención enlazada con la reunión.'),
  (@t, 3, NULL, 'Si el paciente no tiene correo registrado, no se le puede enviar el enlace: pide al administrador que lo agregue en Usuarios.');

-- Reportes -------------------------------------------------------------
INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Reportes de atenciones', 'reportes',
   'Los cinco reportes, sus filtros y cómo exportarlos.', 1);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'atenciones.reportes', 'Pulsa «Reportes».'),
  (@t, 2, 'reportes.pestanas', 'Elige el reporte: Registro mensual, Consolidado anual, Informe trimestral SST, Morbilidad CIE-10 o Estadísticas de gestión.'),
  (@t, 3, 'reportes.filtros', 'Ajusta el periodo y los filtros y pulsa «Aplicar».'),
  (@t, 4, 'reportes.exportar', 'Descarga el reporte con «Exportar Excel» o «Exportar PDF».');

-- Capacitaciones ---------------------------------------------------------
INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Registrar una capacitación', 'capacitaciones',
   'Datos, subtemas y matrícula del personal, en tres pasos.', 1);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'capacitaciones.nueva', 'Pulsa «Nueva capacitación».'),
  (@t, 2, 'capacitaciones.pasos', 'El registro tiene tres pasos: Datos, Subtemas y Matrícula.'),
  (@t, 3, 'capacitaciones.formulario', 'Datos: escribe el tema y elige la fecha, la hora de inicio y la duración. Solo se ofrecen horas que todavía no pasan. El detalle es opcional.'),
  (@t, 4, 'capacitaciones.siguiente', 'Pulsa «Siguiente» para pasar a los subtemas: agrega los que se tratarán (al menos uno). Vuelve a pulsar «Siguiente» para la matrícula.'),
  (@t, 5, 'capacitaciones.formulario', 'Matrícula: marca al personal que debe asistir. Puedes buscar por nombre o cédula, filtrar por cargo o base y usar «Marcar todo».'),
  (@t, 6, 'capacitaciones.registrar', 'Pulsa «Registrar capacitación». Si Moodle está configurado, se crea el curso y se matricula al personal. Quien no tiene correo registrado no recibe cuenta de Moodle.');

INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Tomar la asistencia', 'capacitaciones',
   'Cómo registrar quién asistió y quién faltó.', 2);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'capacitaciones.periodo', 'Elige el año y el mes de la capacitación.'),
  (@t, 2, 'capacitaciones.tabla', 'Desde el día de la capacitación, la columna Asistencia tiene un ícono. Púlsalo para tomar la asistencia.'),
  (@t, 3, 'capacitaciones.guardar-asistencia', 'Marca a quienes asistieron (o usa «Marcar todo») y escribe el motivo de quien faltó. Luego pulsa «Guardar asistencia». Puedes volver a abrirla para corregir.');

INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Trabajar con Moodle', 'capacitaciones',
   'Entrar a Moodle sin contraseña, abrir un curso y agregar material.', 3);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'capacitaciones.ir-moodle', 'Pulsa «Ir a Moodle» para entrar con tu misma cuenta, sin escribir otra contraseña. Moodle se abre en una pestaña nueva.'),
  (@t, 2, 'capacitaciones.tabla', 'En la columna Moodle, el ícono de cada capacitación abre su curso. Si dice «Pendiente: crear en Moodle», púlsalo para crearlo.'),
  (@t, 3, NULL, 'Dentro del curso puedes subir material y crear evaluaciones; las notas aparecen en Reportes, pestaña Calificaciones. El enlace de entrada dura un minuto: si Moodle te pide iniciar sesión, vuelve a pulsar «Ir a Moodle».');

INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Editar una capacitación y ver su informe', 'capacitaciones',
   'Cómo corregir datos, agregar las fotos y abrir el informe en PDF.', 4);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'capacitaciones.tabla', 'En cada capacitación, el lápiz edita los datos, los subtemas y el anexo fotográfico; el ojo abre el informe de capacitación en PDF.'),
  (@t, 2, NULL, 'Desde el día de la capacitación ya no se pueden cambiar la fecha ni la hora, ni eliminarla. Cada cambio queda registrado en el control de cambios del informe.');

INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Reportes y plan anual de capacitaciones', 'capacitaciones',
   'Los reportes del año y cómo llevar el plan anual.', 5);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'capacitaciones.reportes', 'Pulsa «Reportes».'),
  (@t, 2, NULL, 'Elige el año y la pestaña: Capacitaciones, Asistencia, Calificaciones (notas de Moodle) o Plan anual. Cada una se puede exportar.'),
  (@t, 3, NULL, 'En Plan anual, «Agregar al plan anual» planifica una capacitación por mes. Cuando se dicte, edita ese punto y elige la capacitación con que se cumple.');

-- Administración ---------------------------------------------------------
INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Crear un usuario', 'administracion',
   'Registrar a una persona, con su rol y su acceso.', 1);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'usuarios.buscar', 'Aquí buscas a una persona por su nombre o su cédula.'),
  (@t, 2, 'usuarios.nuevo', 'Para registrar a alguien, pulsa «Nuevo usuario».'),
  (@t, 3, NULL, 'Completa Datos personales y Trabajo (base y cargo). Registra el correo: sin él no se le pueden enviar documentos ni crear su cuenta de Moodle. En Acceso, elige el rol, el usuario y la contraseña. Al final, pulsa «Crear usuario».');

INSERT INTO tutorial (titulo, modulo, resumen, orden) VALUES
  ('Escribir un tutorial', 'administracion',
   'Cómo crear y probar estos tutoriales.', 2);
SET @t = LAST_INSERT_ID();
INSERT INTO tutorial_paso (id_tutorial, orden, ancla, texto) VALUES
  (@t, 1, 'tutoriales.nuevo', 'Pulsa «Nuevo tutorial».'),
  (@t, 2, NULL, 'Escribe el título, elige el módulo (decide quién lo ve) y agrega los pasos. En cada paso eliges qué elemento de la pantalla se resalta, o ninguno para mostrar el mensaje en el centro.'),
  (@t, 3, NULL, 'Desmarca «Publicado» para guardarlo como borrador, y pulsa «Iniciar» en la lista para probarlo. Los tutoriales de las pantallas del médico se prueban con una cuenta de médico.');
