<?php
namespace local_smo\task;

defined('MOODLE_INTERNAL') || die();

/** Quita la nota a la Asistencia de los cursos del sistema. Lo deja en cola la actualización del complemento. */
class quitar_notas_asistencia extends \core\task\adhoc_task {
    public function execute() {
        \local_smo\asistencia_sin_nota::quitar_en_cursos_del_sistema();
    }
}
