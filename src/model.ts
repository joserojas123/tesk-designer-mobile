export const TASK_STATUSES = [
  "pendiente",
  "en_progreso",
  "bloqueada",
  "completada",
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export type Task = {
  id: string;
  name: string;
  status: TaskStatus;
  favorite: boolean;
  modifiedAt: number;
  parentId: string | null;
  seqNext: string[];
  x: number;
  y: number;
  collapsed: boolean;
  minW?: number | null;
  minH?: number | null;
  nameHtml?: string | null;
};

export const STATUS_META: Record<
  TaskStatus,
  { label: string; shortLabel: string; color: string; tint: string }
> = {
  pendiente: { label: "To do", shortLabel: "To do", color: "#9ca3af", tint: "#f1f1ee" },
  en_progreso: { label: "Doing", shortLabel: "Doing", color: "#3b82f6", tint: "#edf3ff" },
  bloqueada: { label: "To do", shortLabel: "To do", color: "#9ca3af", tint: "#f1f1ee" },
  completada: { label: "Done", shortLabel: "Done", color: "#22c55e", tint: "#edf7ed" },
};

export function getChildren(tasks: Task[], parentId: string | null): Task[] {
  return tasks.filter((task) => task.parentId === parentId);
}

export function getDescendants(tasks: Task[], taskId: string): Set<string> {
  const descendants = new Set<string>([taskId]);
  const pending = [taskId];
  while (pending.length) {
    const parentId = pending.pop()!;
    for (const child of getChildren(tasks, parentId)) {
      if (!descendants.has(child.id)) {
        descendants.add(child.id);
        pending.push(child.id);
      }
    }
  }
  return descendants;
}

