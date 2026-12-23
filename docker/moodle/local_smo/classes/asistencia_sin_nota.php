<?php
namespace local_smo;

defined('MOODLE_INTERNAL') || die();

/**
 * La actividad Asistencia que crea el sistema no se califica: mod_attendance la crea con nota sobre
 * 100 (su servicio web no permite otra) y esa nota contaría en el total del curso, que el sistema
 * usa como promedio de las evaluaciones y tareas. La asistencia se reporta aparte.
 */
class asistencia_sin_nota {
    /** Cuenta con que el sistema llama a Moodle (docker/moodle/configurar.php). */
    const CUENTA = 'smo_integracion';
    /** Número de identificación de los cursos del sistema. */
    const PREFIJO_CURSO = 'smo-cap-';

    /** Al crear una actividad: si es la Asistencia que crea el sistema, se queda sin nota. */
    public static function al_crear_actividad(\core\event\course_module_created $evento): void {
        global $DB;
        if ($evento->other['modulename'] !== 'attendance') {
            return;
        }
        $cuenta = $DB->get_field('user', 'username', ['id' => $evento->userid]);
        $curso = $DB->get_field('course', 'idnumber', ['id' => $evento->courseid]);
        if ($cuenta === self::CUENTA && str_starts_with((string) $curso, self::PREFIJO_CURSO)) {
            self::quitar((int) $evento->other['instanceid']);
        }
    }

    /**
     * Quita la nota a la Asistencia de todos los cursos del sistema (las que ya existían). Toma también
     * las que tienen la actividad sin nota pero la columna del libro de calificaciones todavía con ella.
     */
    public static function quitar_en_cursos_del_sistema(): void {
        global $CFG, $DB;
        require_once($CFG->libdir . '/gradelib.php');
        $ids = $DB->get_fieldset_sql(
            "SELECT DISTINCT a.id
               FROM {attendance} a
               JOIN {course} c ON c.id = a.course
          LEFT JOIN {grade_items} gi ON gi.itemtype = 'mod' AND gi.itemmodule = 'attendance'
                                    AND gi.iteminstance = a.id
              WHERE (a.grade <> 0 OR gi.gradetype <> :ninguna) AND " . $DB->sql_like('c.idnumber', ':prefijo'),
            ['ninguna' => GRADE_TYPE_NONE, 'prefijo' => self::PREFIJO_CURSO . '%']
        );
        foreach ($ids as $id) {
            self::quitar((int) $id);
        }
    }

    /** Las calificaciones no se pueden tocar durante una actualización de Moodle: se deja en cola. */
    public static function programar(): void {
        \core\task\manager::queue_adhoc_task(new task\quitar_notas_asistencia(), true);
    }

    /** Como elegir «Tipo de calificación: Ninguna» en la actividad: deja de contar en el total. */
    public static function quitar(int $id): void {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/mod/attendance/lib.php');
        $asistencia = $DB->get_record('attendance', ['id' => $id], '*', MUST_EXIST);
        $DB->set_field('attendance', 'grade', 0, ['id' => $id]);
        $asistencia->grade = 0;
        $cm = get_coursemodule_from_instance('attendance', $id, $asistencia->course, false, MUST_EXIST);
        $asistencia->cmidnumber = $cm->idnumber;
        attendance_grade_item_update($asistencia);
    }
}
