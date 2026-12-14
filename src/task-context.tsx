import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
import {
  getChildren,
  getDescendants,
  type Task,
  type TaskStatus,
} from "./model";
import { loadTasks, saveTasks } from "./storage";

type Connection = "loading" | "local" | "online" | "offline";

type TaskContextValue = {
  tasks: Task[];
  statuses: Map<string, TaskStatus>;
  loading: boolean;
  connection: Connection;
  saveError: boolean;
  addTask: (name: string, parentId: string | null) => string;
  renameTask: (id: string, name: string) => void;
  toggleFavorite: (id: string) => void;
  updateStatus: (id: string, status: TaskStatus) => void;
  reorderTask: (id: string, index: number) => void;
  toggleCollapsed: (id: string) => void;
  removeTask: (id: string) => void;
};

const TaskContext = createContext<TaskContextValue | null>(null);

export function TaskProvider({ children }: { children: React.ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [connection, setConnection] = useState<Connection>("loading");
  const [saveError, setSaveError] = useState(false);
  const [ready, setReady] = useState(false);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const statuses = useMemo(() => {
    const result = new Map<string, TaskStatus>();
    for (const task of tasks) result.set(task.id, task.status);
    return result;
  }, [tasks]);

  useEffect(() => {
    let active = true;
    loadTasks()
      .then((result) => {
        if (!active) return;
        setTasks(result.tasks);
        setConnection(result.connection);
      })
      .catch(() => {
        if (!active) return;
        setConnection("offline");
        Alert.alert(
          "No se pudieron cargar las tareas",
          "Revisa el almacenamiento del dispositivo.",
        );
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setReady(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const snapshot = tasks;
    const timer = setTimeout(() => {
      saveQueue.current = saveQueue.current
        .then(async () => {
          setConnection(await saveTasks(snapshot));
          setSaveError(false);
        })
        .catch(() => setSaveError(true));
    }, 350);
    return () => clearTimeout(timer);
  }, [tasks, ready]);

  const addTask = (name: string, parentId: string | null) => {
    const id = `mobile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const task: Task = {
      id,
      name,
      status: "pendiente",
      favorite: false,
      modifiedAt: Date.now(),
      parentId,
      seqNext: [],
      x: 60,
      y: 60,
      collapsed: false,
    };
    setTasks((current) => [...current, task]);
    return id;
  };

  const renameTask = (id: string, name: string) =>
    setTasks((current) =>
      current.map((task) =>
        task.id === id ? { ...task, name, modifiedAt: Date.now() } : task,
      ),
    );

  const toggleFavorite = (id: string) =>
    setTasks((current) =>
      current.map((task) =>
        task.id === id
          ? { ...task, favorite: !task.favorite, modifiedAt: Date.now() }
          : task,
      ),
    );

  const updateStatus = (id: string, status: TaskStatus) =>
    setTasks((current) =>
      current.map((item) =>
        item.id === id ? { ...item, status, modifiedAt: Date.now() } : item,
      ),
    );

  // Se calcula dentro del actualizador para trabajar siempre sobre el estado
  // más reciente: durante un arrastre esta función se llama varias veces
  // seguidas y leer `tasks` del render anterior reordenaría sobre datos viejos.
  const reorderTask = (id: string, targetIndex: number) =>
    setTasks((current) => {
      const task = current.find((item) => item.id === id);
      if (!task) return current;
      const siblings = getChildren(current, task.parentId);
      const index = siblings.findIndex((item) => item.id === id);
      if (
        index < 0 ||
        targetIndex < 0 ||
        targetIndex >= siblings.length ||
        index === targetIndex
      ) {
        return current;
      }
      const [moved] = siblings.splice(index, 1);
      siblings.splice(targetIndex, 0, { ...moved, modifiedAt: Date.now() });
      const reorderedIds = new Set(siblings.map((item) => item.id));
      let siblingIndex = 0;
      return current.map((item) =>
        reorderedIds.has(item.id) ? siblings[siblingIndex++] : item,
      );
    });

  const toggleCollapsed = (id: string) =>
    setTasks((current) =>
      current.map((task) =>
        task.id === id ? { ...task, collapsed: !task.collapsed } : task,
      ),
    );

  const removeTask = (id: string) =>
    setTasks((current) => {
      const removed = getDescendants(current, id);
      return current
        .filter((task) => !removed.has(task.id))
        .map((task) => ({
          ...task,
          seqNext: task.seqNext.filter((nextId) => !removed.has(nextId)),
        }));
    });

  const value: TaskContextValue = {
    tasks,
    statuses,
    loading,
    connection,
    saveError,
    addTask,
    renameTask,
    toggleFavorite,
    updateStatus,
    reorderTask,
    toggleCollapsed,
    removeTask,
  };

  return <TaskContext.Provider value={value}>{children}</TaskContext.Provider>;
}

export function useTaskStore(): TaskContextValue {
  const context = useContext(TaskContext);
  if (!context) throw new Error("useTaskStore debe usarse dentro de TaskProvider");
  return context;
}
