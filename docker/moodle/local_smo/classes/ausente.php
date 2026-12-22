<?php
namespace local_smo;

defined('MOODLE_INTERNAL') || die();

/**
 * El sistema llama «Ausente» a la falta sin justificar: Moodle usa el mismo nombre en el conjunto
 * de estados por defecto (el que copian las asistencias nuevas) y en las asistencias que ya existen.
 */
class ausente {
    /** Renombra «Falta injustificada» (FI) a «Ausente» (A). Se puede ejecutar varias veces. */
    public static function aplicar(): void {
        global $DB;
        $DB->execute(
            "UPDATE {attendance_statuses} SET acronym = 'A', description = 'Ausente'
              WHERE acronym = 'FI' AND description = 'Falta injustificada'"
        );
    }
}
