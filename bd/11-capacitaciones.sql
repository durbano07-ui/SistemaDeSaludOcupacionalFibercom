-- =====================================================================
--  ERP FIBERCOM — Sistema de Medicina Ocupacional
--  11 · Capacitaciones del personal
--  Se ejecuta DESPUÉS de 10-cie10-categorias.sql. No modifica datos.
-- =====================================================================
SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

CREATE TABLE capacitacion (
  id_capacitacion   INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  tema              VARCHAR(200)      NOT NULL,
  fecha             DATE              NOT NULL,
  duracion_minutos  SMALLINT UNSIGNED NOT NULL,
  detalle           VARCHAR(2000)     NULL DEFAULT NULL,
  -- Curso creado en Moodle (se llena cuando exista la integración)
  id_curso_moodle   INT UNSIGNED      NULL DEFAULT NULL,
  id_usuario_registro INT UNSIGNED    NOT NULL,
  registrado_en     DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_capacitacion),
  KEY ix_capacitacion_fecha (fecha),
  CONSTRAINT ck_capacitacion_duracion CHECK (duracion_minutos BETWEEN 15 AND 720),
  CONSTRAINT fk_capacitacion_registro FOREIGN KEY (id_usuario_registro)
    REFERENCES usuario (id_usuario) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Capacitaciones dictadas al personal';

CREATE TABLE capacitacion_tema (
  id_tema           INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  id_capacitacion   INT UNSIGNED      NOT NULL,
  orden             TINYINT UNSIGNED  NOT NULL,
  titulo            VARCHAR(150)      NOT NULL,
  descripcion       VARCHAR(500)      NULL DEFAULT NULL,
  PRIMARY KEY (id_tema),
  UNIQUE KEY uk_tema_orden (id_capacitacion, orden),
  CONSTRAINT fk_tema_capacitacion FOREIGN KEY (id_capacitacion)
    REFERENCES capacitacion (id_capacitacion) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Temas a tratar: una sección del curso en Moodle';

CREATE TABLE capacitacion_material (
  id_material       INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  id_tema           INT UNSIGNED      NOT NULL,
  orden             TINYINT UNSIGNED  NOT NULL,
  tipo              ENUM('enlace','archivo') NOT NULL,
  titulo            VARCHAR(150)      NOT NULL,
  url               VARCHAR(500)      NULL DEFAULT NULL,
  -- Archivo guardado en la carpeta privada (nombre generado) y su nombre original
  archivo           VARCHAR(100)      NULL DEFAULT NULL,
  nombre_original   VARCHAR(255)      NULL DEFAULT NULL,
  PRIMARY KEY (id_material),
  UNIQUE KEY uk_material_orden (id_tema, orden),
  CONSTRAINT ck_material_tipo CHECK (
    (tipo = 'enlace'  AND url IS NOT NULL AND archivo IS NULL) OR
    (tipo = 'archivo' AND archivo IS NOT NULL AND url IS NULL)),
  CONSTRAINT fk_material_tema FOREIGN KEY (id_tema)
    REFERENCES capacitacion_tema (id_tema) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Material de estudio de cada tema';

CREATE TABLE capacitacion_actividad (
  id_actividad      INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  id_tema           INT UNSIGNED      NOT NULL,
  orden             TINYINT UNSIGNED  NOT NULL,
  tipo              ENUM('cuestionario','tarea') NOT NULL,
  titulo            VARCHAR(150)      NOT NULL,
  instrucciones     VARCHAR(1000)     NULL DEFAULT NULL,
  PRIMARY KEY (id_actividad),
  UNIQUE KEY uk_actividad_orden (id_tema, orden),
  CONSTRAINT fk_actividad_tema FOREIGN KEY (id_tema)
    REFERENCES capacitacion_tema (id_tema) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Actividades de evaluación de cada tema';

CREATE TABLE capacitacion_matricula (
  id_capacitacion   INT UNSIGNED      NOT NULL,
  id_usuario        INT UNSIGNED      NOT NULL,
  PRIMARY KEY (id_capacitacion, id_usuario),
  KEY ix_matricula_usuario (id_usuario),
  CONSTRAINT fk_matricula_capacitacion FOREIGN KEY (id_capacitacion)
    REFERENCES capacitacion (id_capacitacion) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_matricula_usuario FOREIGN KEY (id_usuario)
    REFERENCES usuario (id_usuario) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Personal matriculado en cada capacitación';
