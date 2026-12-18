-- =====================================================================
--  ERP FIBERCOM — Sistema de Medicina Ocupacional
--  12 · Anexos fotográficos de las capacitaciones
--  Se ejecuta DESPUÉS de 11-capacitaciones.sql. No modifica datos.
-- =====================================================================
SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

CREATE TABLE capacitacion_anexo (
  id_anexo          INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  id_capacitacion   INT UNSIGNED      NOT NULL,
  -- Foto guardada en la carpeta privada (nombre generado) y su nombre original
  archivo           VARCHAR(100)      NOT NULL,
  nombre_original   VARCHAR(255)      NOT NULL,
  id_usuario_subida INT UNSIGNED      NOT NULL,
  subido_en         DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_anexo),
  KEY ix_anexo_capacitacion (id_capacitacion),
  KEY ix_anexo_usuario (id_usuario_subida),
  CONSTRAINT fk_anexo_capacitacion FOREIGN KEY (id_capacitacion)
    REFERENCES capacitacion (id_capacitacion) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_anexo_usuario FOREIGN KEY (id_usuario_subida)
    REFERENCES usuario (id_usuario) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Anexos fotográficos (evidencia) de cada capacitación';
