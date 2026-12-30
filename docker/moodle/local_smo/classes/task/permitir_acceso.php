<?php
namespace local_smo\task;

defined('MOODLE_INTERNAL') || die();

/** Permite a la integración dar los enlaces para entrar desde el sistema. Lo deja en cola la actualización. */
class permitir_acceso extends \core\task\adhoc_task {
    public function execute() {
        \local_smo\integracion::permitir_acceso();
    }
}
