<?php
namespace local_smo;

defined('MOODLE_INTERNAL') || die();

/** La cuenta con que el sistema llama a Moodle (cli/configurar.php): su rol y su servicio web. */
class integracion {
    const ROL = 'smo_integracion';
    const SERVICIO = 'smo_capacitaciones';
    const PERMISO_ACCESO = 'local/smo:entrardesdesistema';
    const FUNCION_ACCESO = 'local_smo_enlace_acceso';

    /**
     * Permite a la integración pedir los enlaces para entrar desde el sistema. No hace nada si la
     * integración aún no está configurada: entonces lo hace cli/configurar.php.
     */
    public static function permitir_acceso(): void {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/webservice/lib.php');

        if (!get_capability_info(self::PERMISO_ACCESO)
                || !$DB->record_exists('external_functions', ['name' => self::FUNCION_ACCESO])) {
            return;
        }
        $idrol = $DB->get_field('role', 'id', ['shortname' => self::ROL]);
        if ($idrol) {
            assign_capability(self::PERMISO_ACCESO, CAP_ALLOW, $idrol, \context_system::instance()->id, true);
        }
        $servicio = $DB->get_record('external_services', ['shortname' => self::SERVICIO]);
        $ws = new \webservice();
        if ($servicio && !$ws->service_function_exists(self::FUNCION_ACCESO, $servicio->id)) {
            $ws->add_external_function_to_service(self::FUNCION_ACCESO, $servicio->id);
        }
    }

    /**
     * Lo deja para la próxima ejecución del cron: durante la actualización el permiso y la función
     * nuevos aún no están registrados.
     */
    public static function programar(): void {
        \core\task\manager::queue_adhoc_task(new task\permitir_acceso(), true);
    }
}
