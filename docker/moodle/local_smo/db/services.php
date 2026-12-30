<?php
defined('MOODLE_INTERNAL') || die();

$functions = [
    'local_smo_guardar_observaciones' => [
        'classname' => 'local_smo\external\guardar_observaciones',
        'description' => 'Guarda las observaciones de la asistencia de una sesión',
        'type' => 'write',
        'capabilities' => 'mod/attendance:takeattendances',
    ],
    'local_smo_enlace_acceso' => [
        'classname' => 'local_smo\external\enlace_acceso',
        'description' => 'Enlace de un solo uso para entrar a Moodle desde el sistema',
        'type' => 'write',
        'capabilities' => 'local/smo:entrardesdesistema',
    ],
];
