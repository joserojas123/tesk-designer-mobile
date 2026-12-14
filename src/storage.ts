import AsyncStorage from "@react-native-async-storage/async-storage";
import { TASK_STATUSES, type Task } from "./model";
import { buildSampleTasks } from "./sample-tasks";

const STORAGE_KEY = "task-designer:tasks:v1";
const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "");

export type LoadResult = {
  tasks: Task[];
  connection: "local" | "online" | "offline";
};

function isTaskArray(value: unknown): value is Task[] {
  return Array.isArray(value) && value.every(isTask);
}

function isTask(value: unknown): value is Task {
  if (!value || typeof value !== "object") return false;
  const task = value as Record<string, unknown>;
  const validOptionalNumber = (field: unknown) =>
    field === undefined || field === null || typeof field === "number";
  return (
    typeof task.id === "string" &&
    task.id.length > 0 &&
    typeof task.name === "string" &&
    TASK_STATUSES.some((status) => status === task.status) &&
    typeof task.favorite === "boolean" &&
    typeof task.modifiedAt === "number" &&
    Number.isFinite(task.modifiedAt) &&
    (typeof task.parentId === "string" || task.parentId === null) &&
    Array.isArray(task.seqNext) &&
    task.seqNext.every((id) => typeof id === "string") &&
    typeof task.x === "number" &&
    Number.isFinite(task.x) &&
    typeof task.y === "number" &&
    Number.isFinite(task.y) &&
    typeof task.collapsed === "boolean" &&
    validOptionalNumber(task.minW) &&
    validOptionalNumber(task.minH) &&
    (task.nameHtml === undefined ||
      task.nameHtml === null ||
      typeof task.nameHtml === "string")
  );
}

export async function loadTasks(): Promise<LoadResult> {
  const cachedValue = await AsyncStorage.getItem(STORAGE_KEY);
  let cached: Task[] = [];
  if (cachedValue) {
    const parsed: unknown = JSON.parse(cachedValue);
    if (isTaskArray(parsed)) cached = parsed;
  } else if (!API_URL) {
    // Primera apertura en este dispositivo: sembramos las tareas de ejemplo.
    // Si el usuario borra todas sus tareas, cachedValue es "[]" y no volvemos
    // a sembrar nada.
    //
    // Solo se siembra cuando no hay API configurada. Con backend, estas
    // tareas de demostración acabarían subiendo al servidor en el primer
    // guardado y contaminando los datos reales.
    cached = buildSampleTasks();
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(cached));
  }

  if (!API_URL) return { tasks: cached, connection: "local" };

  try {
    const response = await fetch(`${API_URL}/tasks`);
    if (!response.ok) throw new Error(`API respondió ${response.status}`);
    const value: unknown = await response.json();
    if (!isTaskArray(value)) throw new Error("La API devolvió tareas con formato inválido");
    const tasks = value.length ? preserveLocalSiblingOrder(value, cached) : cached;
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    return { tasks, connection: "online" };
  } catch {
    return { tasks: cached, connection: "offline" };
  }
}

function preserveLocalSiblingOrder(remote: Task[], cached: Task[]): Task[] {
  const localIndex = new Map(cached.map((task, index) => [task.id, index]));
  const groups = new Map<string | null, Task[]>();
  for (const task of remote) {
    const siblings = groups.get(task.parentId) ?? [];
    siblings.push(task);
    groups.set(task.parentId, siblings);
  }
  return [...groups.values()].flatMap((siblings) =>
    siblings.sort((a, b) => {
      const aIndex = localIndex.get(a.id);
      const bIndex = localIndex.get(b.id);
      if (aIndex !== undefined && bIndex !== undefined) return aIndex - bIndex;
      if (aIndex !== undefined) return -1;
      if (bIndex !== undefined) return 1;
      return b.modifiedAt - a.modifiedAt;
    }),
  );
}

export async function saveTasks(tasks: Task[]): Promise<"local" | "online" | "offline"> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  if (!API_URL) return "local";

  try {
    const response = await fetch(`${API_URL}/tasks`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tasks }),
    });
    if (!response.ok) throw new Error(`API respondió ${response.status}`);
    return "online";
  } catch {
    return "offline";
  }
}
