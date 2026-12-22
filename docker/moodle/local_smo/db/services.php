<?php
defined('MOODLE_INTERNAL') || die();

$functions = [
    'local_smo_guardar_observaciones' => [
        'classname' => 'local_smo\external\guardar_observaciones',
        'description' => 'Guarda las observaciones de la asistencia de una sesión',
        'type' => 'write',
        'capabilities' => 'mod/attendance:takeattendances',
    ],
];
