<?php
// Configuración del Moodle de prueba (docker-compose.moodle.yml). Solo desarrollo.
unset($CFG);
global $CFG;
$CFG = new stdClass();

$CFG->dbtype = 'mariadb';
$CFG->dblibrary = 'native';
$CFG->dbhost = 'bd';
$CFG->dbname = 'moodle';
$CFG->dbuser = 'moodle';
$CFG->dbpass = 'moodle_local';
$CFG->prefix = 'mdl_';
$CFG->dboptions = ['dbcollation' => 'utf8mb4_unicode_ci'];

$CFG->wwwroot = 'http://localhost:8088';
$CFG->dataroot = '/var/www/moodledata';
$CFG->admin = 'admin';
$CFG->directorypermissions = 02777;

// Todos los correos van a Mailpit (http://localhost:8025): fijo aquí para que no se cambie en la web
$CFG->smtphosts = 'host.docker.internal:1025';
$CFG->smtpsecure = '';
$CFG->noreplyaddress = 'moodle@fibercom.ec';

require_once(__DIR__ . '/lib/setup.php');
