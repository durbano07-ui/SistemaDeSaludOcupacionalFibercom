<?php
defined('MOODLE_INTERNAL') || die();

/** Al actualizar el complemento desde una versión anterior. */
function xmldb_local_smo_upgrade($oldversion) {
    if ($oldversion < 2026122200) {
        \local_smo\ausente::aplicar();
        upgrade_plugin_savepoint(true, 2026122200, 'local', 'smo');
    }
    if ($oldversion < 2026122202) {
        \local_smo\asistencia_sin_nota::programar();
        upgrade_plugin_savepoint(true, 2026122202, 'local', 'smo');
    }
    if ($oldversion < 2026122300) {
        \local_smo\integracion::programar();
        upgrade_plugin_savepoint(true, 2026122300, 'local', 'smo');
    }
    return true;
}
