<?php
// Complemento del Sistema de Medicina Ocupacional: completa lo que los servicios web de
// mod_attendance no permiten (guardar las observaciones de la asistencia) y
// llama «Ausente» a la falta sin justificar, como el sistema; la Asistencia que crea el sistema
// no se califica. Desde el sistema se entra a Moodle sin escribir la contraseña (entrar.php).
defined('MOODLE_INTERNAL') || die();

$plugin->component = 'local_smo';
$plugin->version = 2026122300;
$plugin->requires = 2024100700; // Moodle 4.5
$plugin->maturity = MATURITY_STABLE;
$plugin->release = '1.3';
$plugin->dependencies = ['mod_attendance' => 2024082400];
