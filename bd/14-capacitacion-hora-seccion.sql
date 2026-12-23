-- =====================================================================
--  ERP FIBERCOM — Sistema de Medicina Ocupacional
--  14 · Hora de las capacitaciones y sección de Moodle de cada subtema
--  Se ejecuta DESPUÉS de 13-capacitacion-asistencia.sql. No modifica datos: las
--  capacitaciones que ya existen quedan a las 08:00, la hora que se usaba en Moodle.
-- =====================================================================
SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

ALTER TABLE capacitacion
  ADD COLUMN hora TIME NOT NULL DEFAULT '08:00:00'
    AFTER fecha;

ALTER TABLE capacitacion_tema
  -- Id de la sección del curso en Moodle: la reconoce aunque se renombre allá. NULL: sin crear
  ADD COLUMN id_seccion_moodle INT UNSIGNED NULL
    AFTER descripcion;
