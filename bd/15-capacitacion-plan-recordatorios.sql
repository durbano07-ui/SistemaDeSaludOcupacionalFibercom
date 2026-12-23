-- =====================================================================
--  ERP FIBERCOM — Sistema de Medicina Ocupacional
--  15 · Plan anual de capacitaciones y recordatorios por correo
--  Se ejecuta DESPUÉS de 14-capacitacion-hora-seccion.sql. No modifica datos.
-- =====================================================================
SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- Capacitaciones planificadas por mes. Al ejecutarse se enlazan con la capacitación real,
-- así el reporte compara lo planificado con lo ejecutado.
CREATE TABLE capacitacion_plan (
  id_plan             INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  anio                SMALLINT UNSIGNED NOT NULL,
  mes                 TINYINT UNSIGNED  NOT NULL,
  tema                VARCHAR(200)      NOT NULL,
  -- Texto libre: cargos, bases o grupos a los que va dirigida
  dirigido_a          VARCHAR(200)      NULL,
  horas_planificadas  DECIMAL(5,1)      NOT NULL,
  responsable         VARCHAR(150)      NULL,
  -- La capacitación con que se cumplió. NULL: todavía no se ejecuta
  id_capacitacion     INT UNSIGNED      NULL,
  PRIMARY KEY (id_plan),
  KEY ix_plan_anio_mes (anio, mes),
  UNIQUE KEY uk_plan_capacitacion (id_capacitacion),
  CONSTRAINT ck_plan_mes CHECK (mes BETWEEN 1 AND 12),
  CONSTRAINT fk_plan_capacitacion FOREIGN KEY (id_capacitacion)
    REFERENCES capacitacion (id_capacitacion) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

ALTER TABLE capacitacion
  -- Cuándo se envió a los matriculados el recordatorio del día anterior y el del mismo día
  ADD COLUMN recordatorio_dia_enviado_en  DATETIME NULL AFTER id_curso_moodle,
  ADD COLUMN recordatorio_hora_enviado_en DATETIME NULL AFTER recordatorio_dia_enviado_en;
