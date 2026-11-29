-- =====================================================================
--  ERP FIBERCOM — Sistema de Medicina Ocupacional
--  06 · Medicamento de la receta escrito libremente (29 tablas)
--  Motor: MariaDB 11.4 · InnoDB · utf8mb4_uca1400_ai_ci
--
--  Se ejecuta DESPUÉS de 05-tipos-evento-grupos.sql. No borra ni modifica
--  datos: las líneas de receta ya registradas conservan su id_medicamento.
--
--  Cambia en receta_detalle:
--    medicamento ........... NUEVA. Texto que escribe el médico
--                            (p. ej. "Ibuprofeno 400 mg tableta").
--    id_medicamento ........ pasa a NULL: las recetas nuevas no dependen
--                            del catálogo (las anteriores sí lo usan).
--
--  Cada línea tiene el texto o el catálogo. No se puede exigir con un CHECK
--  (MariaDB no lo admite sobre una llave foránea con ON UPDATE CASCADE): lo
--  garantiza la API, que exige el texto en toda receta nueva.
--  uk_receta_medicamento se mantiene: con id_medicamento NULL no choca.
-- =====================================================================

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

ALTER TABLE receta_detalle
  MODIFY id_medicamento INT UNSIGNED NULL DEFAULT NULL,
  ADD COLUMN medicamento VARCHAR(150) NULL DEFAULT NULL AFTER id_medicamento;
