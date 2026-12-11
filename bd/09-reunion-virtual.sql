-- =====================================================================
--  ERP FIBERCOM — Sistema de Medicina Ocupacional
--  09 · Atención virtual con Google Meet
--  Motor: MariaDB 11.4 · InnoDB · utf8mb4_uca1400_ai_ci
--
--  Se ejecuta DESPUÉS de 08-login-google.sql. No borra ni modifica
--  datos existentes.
--
--  Agrega:
--    reunion_virtual ....... cada reunión de Google Meet que un médico
--                            inicia con un paciente: enlace, evento del
--                            calendario de la cuenta del consultorio, envío
--                            del enlace al correo del paciente y, cuando se
--                            registra, la atención que salió de ella.
-- =====================================================================

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

CREATE TABLE reunion_virtual (
  id_reunion        INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  -- Paciente
  id_usuario        INT UNSIGNED  NOT NULL,
  -- Médico que inició la reunión
  id_usuario_medico INT UNSIGNED  NOT NULL,
  -- Atención registrada a partir de la reunión (una por reunión)
  id_atencion       INT UNSIGNED  NULL DEFAULT NULL,
  -- Enlace de Google Meet (https://meet.google.com/...)
  enlace            VARCHAR(255)  NOT NULL,
  -- Id del evento en el calendario de la cuenta de Google del consultorio
  id_evento_google  VARCHAR(255)  NOT NULL,
  -- Correo al que se envió el enlace
  correo            VARCHAR(150)  NOT NULL,
  estado_envio      ENUM('enviado','fallido') NOT NULL,
  -- Motivo del fallo que devolvió el servidor de correo
  error_envio       VARCHAR(255)  NULL DEFAULT NULL,
  inicio            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_reunion),
  UNIQUE KEY uk_reunion_atencion (id_atencion),
  KEY ix_reunion_paciente (id_usuario, inicio),
  KEY ix_reunion_medico (id_usuario_medico, inicio),
  CONSTRAINT ck_reunion_error CHECK (estado_envio = 'fallido' OR error_envio IS NULL),
  CONSTRAINT fk_reunion_paciente FOREIGN KEY (id_usuario)
    REFERENCES usuario (id_usuario) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_reunion_medico FOREIGN KEY (id_usuario_medico)
    REFERENCES usuario (id_usuario) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_reunion_atencion FOREIGN KEY (id_atencion)
    REFERENCES atencion (id_atencion) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Reuniones de Google Meet de la atención virtual';
