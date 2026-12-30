<?php
// Imagen de FIBERCOM en Moodle: nombre, logos, colores (los de apps/web/src/estilos/_tema.scss),
// idioma español y página de inicio. Se puede ejecutar varias veces.
// Uso, desde la carpeta de Moodle: php local/smo/cli/marca.php
define('CLI_SCRIPT', true);
// En hostings donde el php de las tareas de cron es el de la web (CGI), STDERR no existe
defined('STDERR') || define('STDERR', fopen('php://stderr', 'w'));
require(__DIR__ . '/../../../config.php');
require_once($CFG->libdir . '/adminlib.php');
require_once($CFG->dirroot . '/course/lib.php');

const ROJO = '#c14130';
// Los pone en el complemento docker/moodle/empaquetar.sh (o instalar.sh, en el Moodle de prueba)
const LOGO = __DIR__ . '/../marca/logo.png';
const ICONO = __DIR__ . '/../marca/icono.png';

\core\session\manager::set_user(get_admin());

// Idioma. El paquete se descarga de download.moodle.org
if (!get_string_manager()->translation_exists('es', false)) {
    (new \tool_langimport\controller())->install_languagepacks(['es']);
    get_string_manager()->reset_caches();
}
if (get_string_manager()->translation_exists('es', false)) {
    set_config('lang', 'es');
    $DB->set_field('user', 'lang', 'es', ['lang' => 'en']);
} else {
    fwrite(STDERR, "Aviso: no se pudo descargar el idioma español\n");
}

$DB->update_record('course', (object) [
    'id' => SITEID,
    'fullname' => 'Capacitaciones FIBERCOM',
    'shortname' => 'FIBERCOM',
    'summary' => '<p>Capacitaciones de seguridad y salud ocupacional del personal de FIBERCOM ECUADOR.</p>',
    'summaryformat' => FORMAT_HTML,
]);

// Logos: como si se subieran en Administración → Apariencia → Logos
$archivos = get_file_storage();
foreach (['logo' => LOGO, 'logocompact' => LOGO, 'favicon' => ICONO] as $area => $origen) {
    $contexto = context_system::instance()->id;
    $nombre = basename($origen);
    $archivos->delete_area_files($contexto, 'core_admin', $area);
    $archivos->create_file_from_pathname([
        'contextid' => $contexto,
        'component' => 'core_admin',
        'filearea' => $area,
        'itemid' => 0,
        'filepath' => '/',
        'filename' => $nombre,
    ], $origen);
    set_config($area, "/$nombre", 'core_admin');
}

set_config('brandcolor', ROJO, 'theme_boost');
set_config('scss', <<<'SCSS'
.navbar.fixed-top { border-bottom: 3px solid #f3a600; }
.navbar .navbar-brand .logo { max-height: 2.4rem; }
/* Página de acceso con el diseño del Sistema de Medicina Ocupacional (Carbon) */
#page-login-index, #page-login-index #page-wrapper, #page-login-index #page { background: #f4f4f4 !important; }
#page-login-index .login-wrapper { align-items: center; }
.login-container {
  max-width: 26rem; padding: 2rem 2rem 1.5rem; text-align: left;
  box-shadow: 0 2px 6px rgba(0, 0, 0, .2);
}
.login-container .login-logo { display: block; margin-bottom: 1.5rem; }
.login-container .login-logo img { max-height: 3.25rem; margin: 0; }
.login-container .login-logo .login-heading.sr-only {
  position: static; width: auto; height: auto; clip: auto; overflow: visible; white-space: normal;
  margin: 1.75rem 0 0; font-size: 1.75rem; font-weight: 400; line-height: 1.25; color: #161616;
}
.login-container .login-logo .login-heading::after {
  content: 'Capacitaciones FIBERCOM'; display: block; margin-top: .25rem;
  font-size: .875rem; color: #393939;
}
.login-form label.sr-only {
  position: static; width: auto; height: auto; clip: auto; overflow: visible; white-space: normal;
  margin-bottom: .5rem; font-size: .75rem; color: #525252;
}
.login-form .form-control {
  height: 2.5rem; padding: 0 1rem; font-size: .875rem;
  background: #f4f4f4; border: 0; border-bottom: 1px solid #8d8d8d;
}
.login-form .form-control::placeholder { color: transparent; }
.login-form .form-control:focus { outline: 2px solid #c14130; outline-offset: -2px; box-shadow: none; }
.login-form .login-form-username, .login-form .login-form-password { margin-bottom: 1.5rem !important; }
.login-form #loginbtn {
  width: 100%; height: 3rem; padding: 0 1rem; text-align: left; font-size: .875rem;
}
.login-form .login-form-forgotpassword { font-size: .75rem; }
.login-container .login-divider { margin: 1rem 0; }
.login-instructions p { font-size: .75rem; color: #393939; }
.login-container .d-flex { font-size: .75rem; }
.login-container .d-flex .btn { font-size: .75rem; padding: .375rem .75rem; }
.login-form-password .btn {
  background: #f4f4f4; border: 0; border-bottom: 1px solid #8d8d8d; color: #161616;
}
/* Moodle titula las instrucciones «Registrarse como usuario», y aquí nadie se registra solo */
.login-instructions .login-heading { display: none; }
.btn, .card, .form-control, .login-container { border-radius: 0 !important; }
SCSS, 'theme_boost');
// Portadas de los cursos sin imagen, en los colores de la marca
$tonos = ['#c14130', '#f3a600', '#a3361f', '#1d1d1b', '#862c19'];
for ($i = 0; $i < 10; $i++) {
    set_config('coursecolor' . ($i + 1), $tonos[$i % 5], 'core_admin');
}

// Hay que iniciar sesión, y se entra a la lista de todos los cursos: el tablero de Moodle solo muestra
// aquellos en los que uno está matriculado, y el administrador no lo está en ninguno
set_config('forcelogin', 1);
set_config('guestloginbutton', 0);
set_config('defaulthomepage', HOMEPAGE_SITE);
set_config('frontpageloggedin', FRONTPAGEALLCOURSELIST);
set_config('auth_instructions', '<p>Tu usuario es tu número de cédula. La contraseña te llegó por correo.</p>');

// Textos de la página de acceso como en el sistema, en el paquete de idioma local (es_local), que
// es como los guarda Administración → Idioma → Personalización del idioma
$carpeta = "$CFG->dataroot/lang/es_local";
check_dir_exists($carpeta);
// Moodle lee este archivo agregando a su lista de textos: cada texto va por separado
$string = [];
if (file_exists("$carpeta/moodle.php")) {
    include("$carpeta/moodle.php");
}
$string = array_merge($string, ['loginto' => 'Iniciar sesión', 'login' => 'Iniciar sesión', 'username' => 'Usuario']);
$lineas = array_map(fn($k, $v) => '$string[' . var_export($k, true) . '] = ' . var_export($v, true) . ';',
    array_keys($string), $string);
file_put_contents("$carpeta/moodle.php", "<?php\n" . implode("\n", $lineas) . "\n");
get_string_manager()->reset_caches();

theme_reset_all_caches();
purge_all_caches();
fwrite(STDERR, "Imagen de FIBERCOM aplicada\n");
