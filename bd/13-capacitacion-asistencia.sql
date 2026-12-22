-- =====================================================================
--  ERP FIBERCOM — Sistema de Medicina Ocupacional
--  13 · Asistencia a las capacitaciones
--  Se ejecuta DESPUÉS de 12-capacitacion-anexos.sql. No modifica datos.
-- =====================================================================
SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

ALTER TABLE capacitacion_matricula
  -- NULL: todavía no se toma la asistencia
  ADD COLUMN asistencia ENUM('presente','retraso','falta_justificada','falta_injustificada') NULL
    AFTER id_usuario,
  ADD COLUMN asistencia_observacion VARCHAR(255) NULL
    AFTER asistencia;
