<?php
defined('MOODLE_INTERNAL') || die();

$observers = [
    [
        'eventname' => '\core\event\course_module_created',
        'callback' => '\local_smo\asistencia_sin_nota::al_crear_actividad',
    ],
];
