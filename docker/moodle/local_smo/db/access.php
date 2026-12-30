<?php
defined('MOODLE_INTERNAL') || die();

$capabilities = [
    // Pedir el enlace con que alguien entra a Moodle desde el sistema sin escribir su contraseña.
    // Solo la cuenta de la integración (cli/configurar.php): ningún rol de Moodle lo trae.
    'local/smo:entrardesdesistema' => [
        'riskbitmask' => RISK_CONFIG | RISK_PERSONAL,
        'captype' => 'write',
        'contextlevel' => CONTEXT_SYSTEM,
        'archetypes' => [],
    ],
];
