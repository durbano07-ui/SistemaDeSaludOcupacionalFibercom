-- =====================================================================
--  ERP FIBERCOM — Sistema de Medicina Ocupacional
--  07 · Envío de la receta y el certificado al correo del paciente (29 → 30 tablas)
--  Motor: MariaDB 11.4 · InnoDB · utf8mb4_uca1400_ai_ci
--
--  Se ejecuta DESPUÉS de 06-medicamento-texto.sql. No borra ni modifica
--  datos existentes.
--
--  Agrega:
--    Atenciones ............ envio_documento (cada intento de enviar la
--                            receta o el certificado de una atención por
--                            correo, con su resultado)
--    Auditoría ............. acción 'enviar' en auditoria.accion
--
--  Es un historial: un reenvío o un intento fallido es otra fila. La
--  atención muestra "Receta enviada" / "Certificado enviado" si tiene al
--  menos un envío con estado 'enviado' de ese tipo.
-- =====================================================================

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

CREATE TABLE envio_documento (
  id_envio          INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  id_atencion       INT UNSIGNED  NOT NULL,
  tipo              ENUM('receta','certificado') NOT NULL,
  -- Correo al que se envió (puede no ser el registrado en el paciente)
  correo            VARCHAR(150)  NOT NULL,
  estado            ENUM('enviado','fallido') NOT NULL,
  -- Motivo del fallo que devolvió el servidor de correo
  error             VARCHAR(255)  NULL DEFAULT NULL,
  id_usuario_envia  INT UNSIGNED  NOT NULL,
  fecha             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_envio),
  KEY ix_envio_atencion (id_atencion, tipo, estado),
  KEY ix_envio_usuario (id_usuario_envia),
  KEY ix_envio_fecha (fecha),
  CONSTRAINT ck_envio_error CHECK (estado = 'fallido' OR error IS NULL),
  CONSTRAINT fk_envio_atencion FOREIGN KEY (id_atencion)
    REFERENCES atencion (id_atencion) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_envio_usuario FOREIGN KEY (id_usuario_envia)
    REFERENCES usuario (id_usuario) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Envíos de la receta o el certificado de una atención al correo del paciente';

-- Nueva acción al final del ENUM: los registros existentes no cambian
ALTER TABLE auditoria
  MODIFY accion ENUM('iniciar_sesion','cerrar_sesion','login_fallido','cuenta_bloqueada',
                     'leer','crear','actualizar','desactivar','activar',
                     'otorgar_permiso','quitar_permiso',
                     'imprimir','exportar','importar',
                     'acceso_bd','acceso_bd_fallido','enviar') NOT NULL;
