import type { Task, TaskStatus } from "./model";

type SampleTask = {
  id: string;
  name: string;
  status: TaskStatus;
  parentId: string | null;
};

/**
 * Tareas de ejemplo que se cargan la primera vez que se abre la app en un
 * dispositivo o navegador sin datos guardados. Incluyen dos tareas padre con
 * varias hijas para poder probar el reordenamiento por pulsación larga: los
 * padres se mueven entre padres y las hijas solo dentro de su propio padre.
 *
 * En cuanto el usuario cambia algo, se guarda su propia lista y estos ejemplos
 * dejan de aplicarse.
 */
const SAMPLE_TASKS: SampleTask[] = [
  { id: "sample-plan-movil", name: "Plan móvil", status: "en_progreso", parentId: null },
  { id: "sample-primer-paso", name: "Primer paso", status: "completada", parentId: "sample-plan-movil" },
  { id: "sample-segundo-paso", name: "Segundo paso", status: "pendiente", parentId: "sample-plan-movil" },
  { id: "sample-tercer-paso", name: "Tercer paso", status: "pendiente", parentId: "sample-plan-movil" },
  { id: "sample-diseno", name: "Diseño de la interfaz", status: "pendiente", parentId: null },
  { id: "sample-bocetos", name: "Bocetos de pantallas", status: "completada", parentId: "sample-diseno" },
  { id: "sample-revision", name: "Revisión con el equipo", status: "pendiente", parentId: "sample-diseno" },
  { id: "sample-entrega", name: "Entrega a producción", status: "pendiente", parentId: null },
];

export function buildSampleTasks(now: number = Date.now()): Task[] {
  return SAMPLE_TASKS.map((sample, index) => ({
    id: sample.id,
    name: sample.name,
    status: sample.status,
    favorite: false,
    modifiedAt: now - (SAMPLE_TASKS.length - index) * 1000,
    parentId: sample.parentId,
    seqNext: [],
    x: 60,
    y: 60 + index * 80,
    collapsed: false,
  }));
}
