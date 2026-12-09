-- =====================================================================
--  ERP FIBERCOM — Sistema de Medicina Ocupacional
--  08 · Inicio de sesión con Google
--  Motor: MariaDB 11.4 · InnoDB · utf8mb4_uca1400_ai_ci
--
--  Se ejecuta DESPUÉS de 07-envio-documentos.sql. No borra ni modifica
--  datos existentes.
--
--  Agrega:
--    Usuarios .............. usuario.google_id: identificador ("sub") de la
--                            cuenta de Google con la que el usuario inició
--                            sesión la primera vez. Desde entonces la
--                            cuenta queda atada a ese Google.
-- =====================================================================

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

ALTER TABLE usuario
  ADD COLUMN google_id VARCHAR(255) NULL DEFAULT NULL AFTER codigo_medico,
  ADD UNIQUE KEY uk_usuario_google_id (google_id);
