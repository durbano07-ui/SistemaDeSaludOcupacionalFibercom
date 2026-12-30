<?php
defined('MOODLE_INTERNAL') || die();

/** Al instalar el complemento. */
function xmldb_local_smo_install() {
    \local_smo\ausente::aplicar();
    \local_smo\asistencia_sin_nota::programar();
    \local_smo\integracion::programar();
    return true;
}
