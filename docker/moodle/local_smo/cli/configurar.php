<?php
// Prepara un Moodle para la integración: servicios web (REST), un rol y una cuenta con los permisos
// justos, el servicio con las funciones que usa la API y su token. Se puede ejecutar varias veces.
// Escribe SOLO el token en la salida estándar; lo demás va a la de errores.
// Uso, desde la carpeta de Moodle: php local/smo/cli/configurar.php > token.txt
define('CLI_SCRIPT', true);
// En hostings donde el php de las tareas de cron es el de la web (CGI), STDERR no existe
defined('STDERR') || define('STDERR', fopen('php://stderr', 'w'));
require(__DIR__ . '/../../../config.php');
require_once($CFG->libdir . '/adminlib.php');
require_once($CFG->dirroot . '/user/lib.php');
require_once($CFG->dirroot . '/webservice/lib.php');

const CUENTA = 'smo_integracion';
const ROL = 'smo_integracion';
const SERVICIO = 'smo_capacitaciones';

const PERMISOS = [
    'webservice/rest:use',
    'moodle/category:viewhiddencategories',
    'moodle/course:create',
    'moodle/course:view',
    'moodle/course:viewhiddencourses',
    'moodle/course:update',
    'moodle/course:changefullname',
    'moodle/course:changeshortname',
    'moodle/course:changeidnumber',
    'moodle/course:changesummary',
    'moodle/course:changecategory',
    'moodle/course:visibility',
    'moodle/course:delete',
    'moodle/course:manageactivities',
    'moodle/course:sectionvisibility',
    'moodle/course:viewhiddensections',
    'moodle/course:movesections',
    'moodle/course:viewparticipants',
    'moodle/user:create',
    'moodle/user:viewdetails',
    'moodle/user:viewhiddendetails',
    'moodle/user:viewalldetails',
    'moodle/course:useremail',
    'moodle/site:viewuseridentity',
    'moodle/role:assign',
    'enrol/manual:enrol',
    'enrol/manual:unenrol',
    // Notas de las evaluaciones y tareas, para el reporte de calificaciones
    'moodle/grade:viewall',
    'moodle/grade:viewhidden',
    'gradereport/user:view',
];

const FUNCIONES = [
    'core_webservice_get_site_info',
    'core_course_create_courses',
    'core_course_update_courses',
    'core_course_delete_courses',
    'core_course_get_courses_by_field',
    'core_course_get_contents',
    'core_courseformat_update_course',
    'core_update_inplace_editable',
    'core_user_get_users_by_field',
    'core_user_create_users',
    'core_enrol_get_enrolled_users',
    'enrol_manual_enrol_users',
    'gradereport_user_get_grade_items',
];

// Con el complemento Asistencia (mod_attendance), para recibir la asistencia que toma el sistema
const PERMISOS_ASISTENCIA = [
    'mod/attendance:view',
    'mod/attendance:addinstance',
    'mod/attendance:manageattendances',
    'mod/attendance:takeattendances',
    'mod/attendance:changeattendances',
];
const FUNCIONES_ASISTENCIA = [
    'mod_attendance_add_attendance',
    'mod_attendance_add_session',
    'mod_attendance_get_sessions',
    'mod_attendance_update_user_status',
];
// Complemento propio (local_smo, en local/smo): el motivo de las ausencias
const FUNCIONES_SMO = ['local_smo_guardar_observaciones'];
$asistencia = core_component::get_component_directory('mod_attendance') !== null;
if (!$asistencia) {
    fwrite(STDERR, "Aviso: falta el complemento mod_attendance; la asistencia no pasará a Moodle\n");
}

$smo = core_component::get_component_directory('local_smo') !== null;
if (!$smo) {
    fwrite(STDERR, "Aviso: falta el complemento local_smo; el motivo de las ausencias no pasará a Moodle\n");
}

\core\session\manager::set_user(get_admin());
$sistema = context_system::instance();

set_config('enablewebservices', 1);
set_config('webserviceprotocols', 'rest');
set_config('timezone', 'America/Guayaquil');
set_config('country', 'EC');
// Botón para ver la contraseña al entrar, en cualquier pantalla (por defecto, solo en celulares)
set_config('loginpasswordtoggle', TOGGLE_SENSITIVE_ENABLED);

// Los cursos se crean en la categoría por defecto: que no se muestre como «Category 1»
$categoria = core_course_category::get_default();
if ($categoria->name === 'Category 1') {
    $categoria->update(['name' => 'Capacitaciones', 'description' => 'Capacitaciones de FIBERCOM']);
}

$idrol = $DB->get_field('role', 'id', ['shortname' => ROL])
    ?: create_role('Integración SMO', ROL, 'Cuenta del Sistema de Medicina Ocupacional');
set_role_contextlevels($idrol, [CONTEXT_SYSTEM]);
foreach (array_merge(PERMISOS, $asistencia ? PERMISOS_ASISTENCIA : []) as $permiso) {
    if (!get_capability_info($permiso)) {
        throw new moodle_exception("Permiso desconocido: $permiso");
    }
    assign_capability($permiso, CAP_ALLOW, $idrol, $sistema->id, true);
}
// Moodle omite la nota de una actividad si quien la consulta no puede verla (mod/quiz:view, …): se
// permite ver las de todos los tipos instalados que se califican
foreach (core_component::get_plugin_list('mod') as $tipo => $carpeta) {
    if (plugin_supports('mod', $tipo, FEATURE_GRADE_HAS_GRADE) && get_capability_info("mod/$tipo:view")) {
        assign_capability("mod/$tipo:view", CAP_ALLOW, $idrol, $sistema->id, true);
    }
}
// Solo puede matricular como estudiante (el personal) o profesor (quien registra la capacitación)
foreach (['student', 'editingteacher'] as $nombre) {
    $rol = $DB->get_field('role', 'id', ['shortname' => $nombre], MUST_EXIST);
    if (!$DB->record_exists('role_allow_assign', ['roleid' => $idrol, 'allowassign' => $rol])) {
        core_role_set_assign_allowed($idrol, $rol);
    }
}

$cuenta = $DB->get_record('user', ['username' => CUENTA, 'deleted' => 0]);
if (!$cuenta) {
    $id = user_create_user((object) [
        'username' => CUENTA,
        // La cuenta no inicia sesión en la web: solo se usa con el token
        'password' => 'Aa1-' . random_string(40),
        'firstname' => 'Integración',
        'lastname' => 'SMO',
        'email' => 'smo-integracion@example.com',
        'auth' => 'manual',
        'confirmed' => 1,
        'mnethostid' => $CFG->mnet_localhost_id,
        'emailstop' => 1,
    ]);
    $cuenta = $DB->get_record('user', ['id' => $id], '*', MUST_EXIST);
}
role_assign($idrol, $cuenta->id, $sistema->id);

$ws = new webservice();
$servicio = $DB->get_record('external_services', ['shortname' => SERVICIO]);
if (!$servicio) {
    $idservicio = $ws->add_external_service((object) [
        'name' => 'SMO Capacitaciones',
        'shortname' => SERVICIO,
        'enabled' => 1,
        'restrictedusers' => 1,
        'downloadfiles' => 0,
        'uploadfiles' => 0,
    ]);
    $servicio = $DB->get_record('external_services', ['id' => $idservicio], '*', MUST_EXIST);
}
$funciones = array_merge(FUNCIONES, $asistencia ? FUNCIONES_ASISTENCIA : [], $smo ? FUNCIONES_SMO : []);
foreach ($funciones as $funcion) {
    if (!$DB->record_exists('external_functions', ['name' => $funcion])) {
        throw new moodle_exception("Función desconocida: $funcion");
    }
    if (!$ws->service_function_exists($funcion, $servicio->id)) {
        $ws->add_external_function_to_service($funcion, $servicio->id);
    }
}
if (!$DB->record_exists('external_services_users', ['externalserviceid' => $servicio->id, 'userid' => $cuenta->id])) {
    $ws->add_ws_authorised_user((object) ['externalserviceid' => $servicio->id, 'userid' => $cuenta->id]);
}

$token = $DB->get_field('external_tokens', 'token', [
    'externalserviceid' => $servicio->id,
    'userid' => $cuenta->id,
    'tokentype' => EXTERNAL_TOKEN_PERMANENT,
], IGNORE_MULTIPLE) ?: \core_external\util::generate_token(EXTERNAL_TOKEN_PERMANENT, $servicio, $cuenta->id, $sistema);

// Entrar a Moodle desde el sistema sin contraseña (local_smo 1.3)
if ($smo && class_exists('\\local_smo\\integracion')) {
    \local_smo\integracion::permitir_acceso();
}

purge_all_caches();
fwrite(STDERR, "Moodle {$CFG->release} listo para la integración\n");
echo $token;
