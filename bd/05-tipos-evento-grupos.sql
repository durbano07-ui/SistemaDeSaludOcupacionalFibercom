-- =====================================================================
--  ERP FIBERCOM — Sistema de Medicina Ocupacional
--  05 · Tipos de evento para grupos prioritarios y vulnerables (29 tablas)
--  Motor: MariaDB 11.4 · InnoDB · utf8mb4_uca1400_ai_ci
--
--  Se ejecuta DESPUÉS de 04-metas-sst.sql. No borra ni modifica datos:
--  solo agrega dos valores al final del ENUM atencion.tipo_evento, así que
--  las atenciones ya registradas conservan su tipo.
--
--  Agrega a atencion.tipo_evento:
--    grupo_prioritario ..... atención a una persona de un grupo prioritario
--    grupo_vulnerable ...... atención a una persona de un grupo vulnerable
--
--  Estas atenciones alimentan las matrices. En el certificado médico su
--  tipo de contingencia es ENFERMEDAD GENERAL.
-- =====================================================================

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

ALTER TABLE atencion
  MODIFY tipo_evento ENUM('enfermedad_comun','enfermedad_profesional',
                          'accidente_trabajo','incidente_trabajo',
                          'grupo_prioritario','grupo_vulnerable') NOT NULL;
