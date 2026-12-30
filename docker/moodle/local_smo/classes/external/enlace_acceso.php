<?php
namespace local_smo\external;

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;

/**
 * Enlace de un solo uso, válido un minuto, con que una persona entra a Moodle desde el sistema sin
 * escribir su contraseña: el sistema ya comprobó quién es. Nunca para administradores del sitio ni
 * para cuentas que también pueden pedir enlaces.
 */
class enlace_acceso extends external_api {
    /** Segundos que vale el enlace. */
    const VIGENCIA = 60;

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'userid' => new external_value(PARAM_INT, 'Id de la cuenta que entra'),
            'courseid' => new external_value(PARAM_INT, 'Curso al que lleva (0: la página principal)', VALUE_DEFAULT, 0),
        ]);
    }

    public static function execute(int $userid, int $courseid = 0): array {
        global $USER;
        $datos = self::validate_parameters(
            self::execute_parameters(),
            ['userid' => $userid, 'courseid' => $courseid]
        );
        $sistema = \context_system::instance();
        self::validate_context($sistema);
        require_capability('local/smo:entrardesdesistema', $sistema);

        $usuario = \core_user::get_user($datos['userid']);
        if (!self::permitida($usuario) || $usuario->id == $USER->id) {
            throw new \moodle_exception('cuentanopermitida', 'local_smo');
        }

        $parametros = ['clave' => create_user_key('local_smo', $usuario->id, null, null, time() + self::VIGENCIA)];
        if ($datos['courseid'] > 0) {
            $parametros['curso'] = $datos['courseid'];
        }
        return ['url' => (new \moodle_url('/local/smo/entrar.php', $parametros))->out(false)];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'url' => new external_value(PARAM_URL, 'Enlace de un solo uso'),
        ]);
    }

    /** Si la cuenta puede entrar con un enlace. También se comprueba al usarlo (entrar.php). */
    public static function permitida($usuario): bool {
        return $usuario
            && !$usuario->deleted
            && !$usuario->suspended
            && $usuario->confirmed
            && $usuario->auth !== 'nologin'
            && is_enabled_auth($usuario->auth)
            && !isguestuser($usuario)
            && !is_siteadmin($usuario)
            && !has_capability('local/smo:entrardesdesistema', \context_system::instance(), $usuario);
    }
}
