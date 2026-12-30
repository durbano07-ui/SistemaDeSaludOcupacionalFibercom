<?php
// Entrada desde el Sistema de Medicina Ocupacional con el enlace de un solo uso que da
// local_smo_enlace_acceso: inicia la sesión de esa persona y la lleva al curso o a la página principal.
require(__DIR__ . '/../../config.php');

use local_smo\external\enlace_acceso;

$clave = required_param('clave', PARAM_ALPHANUM);
$curso = optional_param('curso', 0, PARAM_INT);

$PAGE->set_context(context_system::instance());
$PAGE->set_url(new moodle_url('/local/smo/entrar.php'));

$volver = fn() => redirect(
    get_login_url(),
    get_string('enlaceinvalido', 'local_smo'),
    null,
    \core\output\notification::NOTIFY_ERROR
);

try {
    $registro = validate_user_key($clave, 'local_smo', null);
} catch (moodle_exception $e) {
    $volver();
}
// Un solo uso: se borra antes de iniciar la sesión
delete_user_key('local_smo', $registro->userid);

$usuario = get_complete_user_data('id', $registro->userid);
if (!enlace_acceso::permitida($usuario)) {
    $volver();
}

if (!isloggedin() || isguestuser() || $USER->id != $usuario->id) {
    if (isloggedin() && !isguestuser()) {
        require_logout();
    }
    // El sistema ya comprobó quién es: no se le pide cambiar la contraseña que Moodle le envió
    unset_user_preference('auth_forcepasswordchange', $usuario);
    complete_user_login($usuario);
}

$destino = $curso > 0 && $curso != SITEID && $DB->record_exists('course', ['id' => $curso])
    ? new moodle_url('/course/view.php', ['id' => $curso])
    : new moodle_url('/');
redirect($destino);
