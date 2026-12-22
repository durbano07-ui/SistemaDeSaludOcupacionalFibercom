<?php
namespace local_smo\external;

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;

/**
 * Observaciones de la asistencia de una sesión de mod_attendance. Solo cambia las de quienes ya
 * tienen su asistencia tomada; vacía, la borra.
 */
class guardar_observaciones extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'sessionid' => new external_value(PARAM_INT, 'Id de la sesión'),
            'observaciones' => new external_multiple_structure(new external_single_structure([
                'studentid' => new external_value(PARAM_INT, 'Id del estudiante'),
                'remarks' => new external_value(PARAM_TEXT, 'Observación'),
            ])),
        ]);
    }

    public static function execute(int $sessionid, array $observaciones): int {
        global $DB;
        $datos = self::validate_parameters(
            self::execute_parameters(),
            ['sessionid' => $sessionid, 'observaciones' => $observaciones]
        );

        $sesion = $DB->get_record('attendance_sessions', ['id' => $datos['sessionid']], '*', MUST_EXIST);
        $cm = get_coursemodule_from_instance('attendance', $sesion->attendanceid, 0, false, MUST_EXIST);
        $contexto = \context_module::instance($cm->id);
        self::validate_context($contexto);
        require_capability('mod/attendance:takeattendances', $contexto);

        $guardadas = 0;
        foreach ($datos['observaciones'] as $o) {
            $registro = ['sessionid' => $sesion->id, 'studentid' => $o['studentid']];
            if ($DB->record_exists('attendance_log', $registro)) {
                $DB->set_field('attendance_log', 'remarks', \core_text::substr($o['remarks'], 0, 1333), $registro);
                $guardadas++;
            }
        }
        return $guardadas;
    }

    public static function execute_returns(): external_value {
        return new external_value(PARAM_INT, 'Observaciones guardadas');
    }
}
