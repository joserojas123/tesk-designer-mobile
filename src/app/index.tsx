import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  FlatList,
  LayoutAnimation,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewInstance,
} from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { SafeAreaView } from "react-native-safe-area-context";
import { ConfirmModal, ConnectionBanner, COLORS, NameModal, ui } from "../components/ui";
import {
  dragEndFeedback,
  dragStartFeedback,
  dragStepFeedback,
  renameFeedback,
} from "../haptics";
import {
  getDescendants,
  STATUS_META,
  type Task,
  type TaskStatus,
} from "../model";
import { useTaskStore } from "../task-context";

type QuickStatus = "pendiente" | "en_progreso" | "completada";
/** Margen para que un segundo toque cuente como doble toque. */
const DOUBLE_PRESS_WINDOW_MS = 400;
/** Ancho de las dos acciones que aparecen al deslizar la tarea a la izquierda. */
const ACTION_WIDTH = 58;
const ACTIONS_WIDTH = ACTION_WIDTH * 2;
/** Desplazamiento horizontal mínimo para que el gesto cuente como deslizar. */
const SWIPE_ACTIVATION = 12;
/** Duración de la animación al reordenar, desplegar u ocultar tareas. */
const LIST_ANIMATION_MS = 170;
/** Franja en los bordes de la lista que dispara el desplazamiento automático. */
const AUTO_SCROLL_EDGE = 72;
/** Píxeles por tick que se desplaza la lista al arrastrar contra un borde. */
const AUTO_SCROLL_MAX_STEP = 14;
const AUTO_SCROLL_TICK_MS = 16;
type TreeRow = {
  task: Task;
  depth: number;
  siblingIndex: number;
  hasChildren: boolean;
};
/**
 * Ranura ocupada por una tarea hermana visible en el momento de empezar el
 * arrastre. Se congela al iniciar para que la posición del dedo se traduzca
 * siempre contra la misma referencia: si se recalculara en cada movimiento,
 * cada reordenamiento movería las ranuras y la tarea oscilaría. Va en
 * coordenadas de contenido (pantalla + desplazamiento) para seguir siendo
 * válida mientras la lista se desplaza sola.
 */
type DragSlot = { siblingIndex: number; top: number; bottom: number };

/**
 * Anima los cambios de la lista, como desplegar u ocultar las tareas hijas.
 * En la Nueva Arquitectura, que es la única que soporta Expo desde el SDK 55,
 * LayoutAnimation se habilita sola y no hace falta
 * setLayoutAnimationEnabledExperimental.
 */
function animateTaskList() {
  LayoutAnimation.configureNext({
    duration: LIST_ANIMATION_MS,
    update: { type: LayoutAnimation.Types.easeInEaseOut },
  });
}

const QUICK_STATUSES: { id: QuickStatus; label: string }[] = [
  { id: "pendiente", label: "To do" },
  { id: "en_progreso", label: "Doing" },
  { id: "completada", label: "Done" },
];

const STATUS_NEXT: Record<QuickStatus, QuickStatus> = {
  pendiente: "en_progreso",
  en_progreso: "completada",
  completada: "pendiente",
};

function normalizeStatus(status: TaskStatus): QuickStatus {
  return status === "bloqueada" ? "pendiente" : status;
}

export default function HomeScreen() {
  const {
    tasks,
    statuses,
    loading,
    connection,
    saveError,
    addTask,
    renameTask,
    updateStatus,
    reorderTask,
    toggleCollapsed,
    removeTask,
  } = useTaskStore();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<QuickStatus | null>(null);
  const [statusFilterTaskIds, setStatusFilterTaskIds] = useState<Set<string> | null>(null);
  const [createParentId, setCreateParentId] = useState<string | null>(null);
  const [createVisible, setCreateVisible] = useState(false);
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null);
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  // Solo una fila muestra sus acciones a la vez.
  const [openActionsId, setOpenActionsId] = useState<string | null>(null);
  const [removeTargetId, setRemoveTargetId] = useState<string | null>(null);
  const reorderingIdRef = useRef<string | null>(null);
  const dragSlotsRef = useRef<DragSlot[] | null>(null);
  const appliedIndexRef = useRef<number | null>(null);
  const dragStartPageYRef = useRef<number | null>(null);
  const dragStartIndexRef = useRef<number | null>(null);
  // Diferencia entre el sistema de coordenadas de los toques (pageY, relativo
  // a la vista raíz) y el de measureInWindow (relativo a la ventana). En
  // Android suelen diferir en la altura de la barra de estado.
  const touchOffsetRef = useRef(0);
  const lastTouchYRef = useRef<number | null>(null);
  const listRef = useRef<FlatList<TreeRow> | null>(null);
  const listWrapRef = useRef<ViewInstance | null>(null);
  const listBoundsRef = useRef({ top: 0, bottom: 0, height: 0 });
  const scrollOffsetRef = useRef(0);
  const contentHeightRef = useRef(0);
  const autoScrollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoScrollDirectionRef = useRef(0);
  const autoScrollIntensityRef = useRef(0);
  const dragResponderActive = useRef(false);
  const suppressNextClick = useRef(false);
  const rowRefs = useRef(new Map<string, ViewInstance>());
  const rowLayouts = useRef(new Map<string, { top: number; height: number }>());
  const rows = useMemo(
    () => buildVisibleRows(tasks, statuses, search, statusFilter, statusFilterTaskIds),
    [search, statusFilter, statusFilterTaskIds, statuses, tasks],
  );
  /*
   * Al arrastrar una tarea padre se mueve con ella todo su subárbol, así que
   * sus hijas se resaltan también: deja claro qué bloque se está moviendo.
   * getDescendants incluye la propia tarea, que se distingue aparte.
   */
  const draggedSubtree = useMemo(
    () => (reorderingId ? getDescendants(tasks, reorderingId) : null),
    [reorderingId, tasks],
  );
  const counts = useMemo(() => {
    const result: Record<QuickStatus, number> = {
      pendiente: 0,
      en_progreso: 0,
      completada: 0,
    };
    for (const task of tasks) result[normalizeStatus(statuses.get(task.id) ?? task.status)] += 1;
    return result;
  }, [statuses, tasks]);

  const openCreate = (parentId: string | null) => {
    setCreateParentId(parentId);
    setCreateVisible(true);
  };

  const toggleStatusFilter = (filter: QuickStatus) => {
    if (statusFilter === filter) {
      setStatusFilter(null);
      setStatusFilterTaskIds(null);
      return;
    }
    setStatusFilter(filter);
    setStatusFilterTaskIds(
      new Set(
        tasks
          .filter(
            (task) =>
              normalizeStatus(statuses.get(task.id) ?? task.status) === filter,
          )
          .map((task) => task.id),
      ),
    );
  };

  const changeStatus = (task: Task) => {
    const currentStatus = normalizeStatus(statuses.get(task.id) ?? task.status);
    const nextStatus = STATUS_NEXT[currentStatus];
    updateStatus(task.id, nextStatus);
  };

  const saveNewTask = (value: string) => {
    const name = value.trim();
    if (!name) {
      Alert.alert("Escribe un nombre", "El nombre de la tarea no puede estar vacío.");
      return;
    }
    if (createParentId && tasks.find((task) => task.id === createParentId)?.collapsed) {
      toggleCollapsed(createParentId);
    }
    const newTaskId = addTask(name, createParentId);
    if (statusFilter === "pendiente") {
      setStatusFilterTaskIds((current) => new Set([...(current ?? []), newTaskId]));
    }
    setCreateVisible(false);
    setCreateParentId(null);
  };

  const removeTarget = removeTargetId
    ? (tasks.find((task) => task.id === removeTargetId) ?? null)
    : null;
  const removeDescendants = removeTarget
    ? getDescendants(tasks, removeTarget.id).size - 1
    : 0;

  const confirmRemoveTask = () => {
    if (!removeTarget) return;
    setRemoveTargetId(null);
    setOpenActionsId(null);
    animateTaskList();
    removeTask(removeTarget.id);
  };

  const renameTarget = renameTargetId
    ? (tasks.find((task) => task.id === renameTargetId) ?? null)
    : null;

  const saveRenamedTask = (value: string) => {
    const name = value.trim();
    if (!name) {
      Alert.alert("Escribe un nombre", "El nombre de la tarea no puede estar vacío.");
      return;
    }
    if (renameTargetId) renameTask(renameTargetId, name);
    setRenameTargetId(null);
  };

  const measureRow = useCallback((id: string) => {
    const row = rowRefs.current.get(id);
    if (!row) return;
    row.measureInWindow((_x, top, _width, height) => {
      // measureInWindow responde de forma asíncrona. Si entre la petición y
      // la respuesta FlatList desmontó la fila, guardar el resultado
      // resucitaría una medición obsoleta que luego falsearía las ranuras.
      if (rowRefs.current.get(id) !== row) return;
      rowLayouts.current.set(id, { top, height });
    });
  }, []);

  const registerRow = useCallback(
    (id: string, row: ViewInstance | null) => {
      if (!row) {
        // Sin borrar también la medición, las coordenadas viejas de una fila
        // que FlatList desmontó seguirían compitiendo al calcular ranuras.
        rowRefs.current.delete(id);
        rowLayouts.current.delete(id);
        return;
      }
      rowRefs.current.set(id, row);
      if (!rowLayouts.current.has(id)) rowLayouts.current.set(id, { top: 0, height: 0 });
      measureRow(id);
    },
    [measureRow],
  );

  /** Posición en pantalla de una fila; en web el DOM es la fuente fiable. */
  const getRowBounds = useCallback((taskId: string) => {
    if (Platform.OS === "web") {
      const element = document.querySelector(`[data-testid="task-row-${taskId}"]`);
      const bounds = element?.getBoundingClientRect();
      return bounds ? { top: bounds.top, height: bounds.height } : undefined;
    }
    return rowLayouts.current.get(taskId);
  }, []);

  const buildDragSlots = useCallback(
    (parentId: string | null): DragSlot[] => {
      const slots: DragSlot[] = [];
      const scroll = scrollOffsetRef.current;
      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index];
        if (row.task.parentId !== parentId) continue;
        const bounds = getRowBounds(row.task.id);
        if (!bounds || bounds.height <= 0) continue;
        // La ranura de una tarea padre abarca también a sus hijas visibles,
        // para que al arrastrarla el dedo recorra un espacio continuo y no
        // haya zonas muertas entre un padre y el siguiente.
        let bottom = bounds.top + bounds.height;
        for (
          let next = index + 1;
          next < rows.length && rows[next].depth > row.depth;
          next += 1
        ) {
          const childBounds = getRowBounds(rows[next].task.id);
          if (childBounds && childBounds.height > 0) {
            bottom = Math.max(bottom, childBounds.top + childBounds.height);
          }
        }
        slots.push({
          siblingIndex: row.siblingIndex,
          top: bounds.top + scroll,
          bottom: bottom + scroll,
        });
      }
      return slots.sort((a, b) => a.top - b.top);
    },
    [getRowBounds, rows],
  );

  const startDrag = useCallback(
    (id: string, pageY: number) => {
      const source = rows.find((row) => row.task.id === id);
      if (!source) return;
      setOpenActionsId(null);
      dragSlotsRef.current = null;
      appliedIndexRef.current = source.siblingIndex;
      dragStartIndexRef.current = source.siblingIndex;
      dragStartPageYRef.current = pageY;
      touchOffsetRef.current = 0;
      lastTouchYRef.current = null;
      dragResponderActive.current = false;
      reorderingIdRef.current = id;
      setReorderingId(id);
      rowRefs.current.forEach((_row, rowId) => measureRow(rowId));
      dragStartFeedback();
    },
    [measureRow, rows],
  );

  /**
   * Reordena en vivo: la tarea arrastrada nunca se traslada por encima de
   * otra, cambia de ranura real. Por eso al soltar ya está en su posición
   * final y no hace falta ninguna animación de aterrizaje —que fue justo lo
   * que antes dejaba tareas pegadas y superpuestas.
   */
  const applyDragTarget = useCallback(
    (id: string, touchY: number) => {
      const slots = dragSlotsRef.current;
      if (!slots) return;
      const contentY = touchY + scrollOffsetRef.current;
      const distanceTo = (slot: DragSlot) =>
        contentY < slot.top
          ? slot.top - contentY
          : contentY > slot.bottom
            ? contentY - slot.bottom
            : 0;
      const target = slots.reduce((nearest, slot) =>
        distanceTo(slot) < distanceTo(nearest) ? slot : nearest,
      );

      if (target.siblingIndex === appliedIndexRef.current) return;
      appliedIndexRef.current = target.siblingIndex;
      animateTaskList();
      reorderTask(id, target.siblingIndex);
      dragStepFeedback();
    },
    [reorderTask],
  );
  const applyDragTargetRef = useRef(applyDragTarget);
  useEffect(() => {
    applyDragTargetRef.current = applyDragTarget;
  }, [applyDragTarget]);

  const stopAutoScroll = useCallback(() => {
    if (autoScrollTimerRef.current) clearInterval(autoScrollTimerRef.current);
    autoScrollTimerRef.current = null;
    autoScrollDirectionRef.current = 0;
    autoScrollIntensityRef.current = 0;
  }, []);

  /**
   * Desplaza la lista cuando el dedo se acerca a un borde, para poder mover
   * una tarea más allá de lo que cabe en pantalla. El scroll táctil está
   * desactivado durante el arrastre, pero `scrollToOffset` sí funciona.
   *
   * La dirección y la intensidad viven en refs, no en el closure del
   * intervalo: si se capturaran al crearlo, pasar del borde inferior al
   * superior seguiría desplazando hacia el lado equivocado.
   */
  const updateAutoScroll = useCallback(
    (id: string, touchY: number) => {
      const { top, bottom, height } = listBoundsRef.current;
      if (height <= 0) return;

      if (touchY < top + AUTO_SCROLL_EDGE) {
        autoScrollDirectionRef.current = -1;
        autoScrollIntensityRef.current = Math.min(
          1,
          (top + AUTO_SCROLL_EDGE - touchY) / AUTO_SCROLL_EDGE,
        );
      } else if (touchY > bottom - AUTO_SCROLL_EDGE) {
        autoScrollDirectionRef.current = 1;
        autoScrollIntensityRef.current = Math.min(
          1,
          (touchY - (bottom - AUTO_SCROLL_EDGE)) / AUTO_SCROLL_EDGE,
        );
      } else {
        stopAutoScroll();
        return;
      }

      if (autoScrollTimerRef.current) return;
      autoScrollTimerRef.current = setInterval(() => {
        if (reorderingIdRef.current !== id || autoScrollDirectionRef.current === 0) {
          stopAutoScroll();
          return;
        }
        const maxOffset = Math.max(
          0,
          contentHeightRef.current - listBoundsRef.current.height,
        );
        const step =
          autoScrollDirectionRef.current *
          Math.max(2, AUTO_SCROLL_MAX_STEP * autoScrollIntensityRef.current);
        const next = Math.max(0, Math.min(maxOffset, scrollOffsetRef.current + step));
        if (next === scrollOffsetRef.current) return;
        scrollOffsetRef.current = next;
        listRef.current?.scrollToOffset({ offset: next, animated: false });
        // El contenido se movió bajo el dedo: hay que recalcular la posición
        // objetivo aunque el dedo siga quieto.
        const lastTouchY = lastTouchYRef.current;
        if (lastTouchY !== null) applyDragTargetRef.current(id, lastTouchY);
      }, AUTO_SCROLL_TICK_MS);
    },
    [stopAutoScroll],
  );

  const moveDrag = useCallback(
    (id: string, pageY: number) => {
      if (reorderingIdRef.current !== id) return;
      const sourceRow = rows.find((row) => row.task.id === id);
      if (!sourceRow) return;

      if (!dragSlotsRef.current) {
        const slots = buildDragSlots(sourceRow.task.parentId);
        // Con una sola hermana visible no hay nada que reordenar. No se fijan
        // las ranuras, para reintentarlo si las mediciones aún no llegaron.
        if (slots.length < 2) return;
        dragSlotsRef.current = slots;

        // Calibración: al iniciar el arrastre el dedo estaba, por definición,
        // sobre la tarea arrastrada. Si su coordenada cae fuera de la ranura
        // medida, los dos sistemas de coordenadas están desfasados (en
        // Android measureInWindow incluye la barra de estado y pageY no) y se
        // corrige la diferencia para el resto del arrastre.
        const startPageY = dragStartPageYRef.current;
        const own = slots.find(
          (slot) => slot.siblingIndex === dragStartIndexRef.current,
        );
        if (startPageY !== null && own) {
          const startContentY = startPageY + scrollOffsetRef.current;
          if (startContentY < own.top) touchOffsetRef.current = startContentY - own.top;
          else if (startContentY > own.bottom) {
            touchOffsetRef.current = startContentY - own.bottom;
          }
        }
      }

      const touchY = pageY - touchOffsetRef.current;
      lastTouchYRef.current = touchY;
      applyDragTarget(id, touchY);
      updateAutoScroll(id, touchY);
    },
    [applyDragTarget, buildDragSlots, rows, updateAutoScroll],
  );

  const handleRowLayout = useCallback((id: string) => measureRow(id), [measureRow]);

  /** Bordes de la lista en pantalla, para saber cuándo desplazarla sola. */
  const measureListBounds = useCallback(() => {
    listWrapRef.current?.measureInWindow((_x, top, _width, height) => {
      listBoundsRef.current = { top, bottom: top + height, height };
    });
  }, []);

  /** Soltar no mueve nada: la tarea ya está en su posición final. */
  const finishDrag = useCallback(
    (id: string) => {
      if (reorderingIdRef.current !== id) return;
      if (Platform.OS === "web") suppressNextClick.current = true;
      stopAutoScroll();
      reorderingIdRef.current = null;
      dragSlotsRef.current = null;
      appliedIndexRef.current = null;
      dragStartIndexRef.current = null;
      dragStartPageYRef.current = null;
      lastTouchYRef.current = null;
      touchOffsetRef.current = 0;
      dragResponderActive.current = false;
      setReorderingId(null);
      dragEndFeedback();
    },
    [stopAutoScroll],
  );

  // El intervalo del desplazamiento automático no debe sobrevivir a la pantalla.
  useEffect(() => stopAutoScroll, [stopAutoScroll]);

  const finishDragIfNotResponding = (id: string) => {
    setTimeout(() => {
      if (!dragResponderActive.current) finishDrag(id);
    }, 80);
  };

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const suppressClickAfterDrag = (event: MouseEvent) => {
      if (!suppressNextClick.current) return;
      suppressNextClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener("click", suppressClickAfterDrag, true);
    return () => document.removeEventListener("click", suppressClickAfterDrag, true);
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web" || !reorderingId) return;
    const handleMouseMove = (event: MouseEvent) => {
      const id = reorderingIdRef.current;
      if (id) moveDrag(id, event.clientY);
    };
    const handleMouseUp = () => {
      const id = reorderingIdRef.current;
      if (id) finishDrag(id);
      setTimeout(() => {
        suppressNextClick.current = false;
      }, 0);
    };
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [finishDrag, moveDrag, reorderingId]);

  return (
    <SafeAreaView style={ui.safe} edges={["top", "bottom"]}>
      <View
        style={ui.page}
        // Una vez enganchada la tarea, los movimientos del dedo se capturan
        // aquí arriba: así el gesto no depende de que el dedo siga encima de
        // la fila, que durante el arrastre va cambiando de sitio.
        onMoveShouldSetResponderCapture={() =>
          Platform.OS !== "web" && reorderingId !== null
        }
        onResponderGrant={() => {
          dragResponderActive.current = true;
        }}
        onResponderMove={(event) => {
          const id = reorderingIdRef.current;
          if (id) moveDrag(id, event.nativeEvent.pageY);
        }}
        onResponderRelease={() => {
          const id = reorderingIdRef.current;
          if (id) finishDrag(id);
        }}
        onResponderTerminate={() => {
          const id = reorderingIdRef.current;
          if (id) finishDrag(id);
        }}
        onResponderTerminationRequest={() => false}
      >
        <View style={styles.header}>
          <Text style={styles.brandText}>TASK DESIGNER</Text>
        </View>
        <ConnectionBanner connection={connection} saveError={saveError} />

        <View style={styles.searchWrap}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Buscar tareas"
            placeholderTextColor={COLORS.muted}
            returnKeyType="search"
            style={styles.search}
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch("")} hitSlop={10} style={styles.clearSearch}>
              <Text style={styles.clearSearchText}>×</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.quickFilters}>
          {QUICK_STATUSES.map(({ id, label }) => {
            const active = statusFilter === id;
            return (
              <Pressable
                key={id}
                onPress={() => toggleStatusFilter(id)}
                style={[styles.filterButton, active && styles.filterButtonActive]}
              >
                <View
                  style={[
                    styles.filterDot,
                    active && styles.filterDotActive,
                    { backgroundColor: STATUS_META[id].color },
                  ]}
                />
                <Text style={[styles.filterLabel, active && styles.filterLabelActive]}>
                  {label}
                </Text>
                <Text style={[styles.filterCount, active && styles.filterLabelActive]}>
                  {counts[id]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {loading ? (
          <View style={ui.loading}>
            <ActivityIndicator color={COLORS.ink} />
          </View>
        ) : rows.length ? (
          <View style={styles.listWrap} ref={listWrapRef} onLayout={measureListBounds}>
          <FlatList
            ref={listRef}
            data={rows}
            extraData={reorderingId ?? ""}
            keyExtractor={({ task }) => task.id}
            contentContainerStyle={styles.taskList}
            keyboardShouldPersistTaps="handled"
            scrollEnabled={!reorderingId}
            scrollEventThrottle={16}
            onScroll={(event) => {
              scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
            }}
            onContentSizeChange={(_width, height) => {
              contentHeightRef.current = height;
            }}
            renderItem={({ item }) => (
              <TaskRow
                task={item.task}
                depth={item.depth}
                hasChildren={item.hasChildren}
                status={normalizeStatus(statuses.get(item.task.id) ?? item.task.status)}
                dragging={reorderingId === item.task.id}
                inDraggedSubtree={
                  reorderingId !== item.task.id &&
                  draggedSubtree?.has(item.task.id) === true
                }
                actionsOpen={openActionsId === item.task.id}
                onActionsOpenChange={(open) =>
                  setOpenActionsId(open ? item.task.id : null)
                }
                onRemove={() => setRemoveTargetId(item.task.id)}
                registerRow={registerRow}
                onRowLayout={handleRowLayout}
                onDragStart={(pageY) => startDrag(item.task.id, pageY)}
                onDragPressOut={finishDragIfNotResponding}
                onRename={() => {
                  // La fila vuelve a su sitio: si no, al cerrar el diálogo
                  // seguiría deslizada mostrando las acciones.
                  setOpenActionsId(null);
                  setRenameTargetId(item.task.id);
                }}
                onSetStatus={() => changeStatus(item.task)}
                onAddChild={() => openCreate(item.task.id)}
                onToggleCollapse={() => {
                  animateTaskList();
                  toggleCollapsed(item.task.id);
                }}
              />
            )}
          />
          </View>
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>
              {tasks.length ? "No encontramos tareas" : "Aún no tienes tareas"}
            </Text>
            <Text style={styles.emptyBody}>
              {tasks.length
                ? "Prueba con otra búsqueda o filtro."
                : "Crea una tarea para empezar tu plan."}
            </Text>
            {!tasks.length && (
              <Pressable onPress={() => openCreate(null)} style={ui.primary}>
                <Text style={ui.primaryText}>Crear primera tarea</Text>
              </Pressable>
            )}
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Nueva tarea padre"
          onPress={() => openCreate(null)}
          style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
        >
          <Text style={styles.fabIcon}>+</Text>
        </Pressable>
      </View>

      <NameModal
        key={`${createVisible ? "open" : "closed"}-${createParentId ?? "root"}`}
        visible={createVisible}
        title={createParentId ? "Nueva tarea hija" : "Nueva tarea padre"}
        submitLabel="Crear"
        onCancel={() => {
          setCreateVisible(false);
          setCreateParentId(null);
        }}
        onSubmit={saveNewTask}
      />

      <NameModal
        key={`rename-${renameTarget?.id ?? "none"}`}
        visible={renameTarget !== null}
        title="Editar nombre"
        initialValue={renameTarget?.name ?? ""}
        submitLabel="Guardar"
        onCancel={() => setRenameTargetId(null)}
        onSubmit={saveRenamedTask}
      />

      <ConfirmModal
        visible={removeTarget !== null}
        title="Eliminar tarea"
        message={
          removeTarget
            ? removeDescendants > 0
              ? `Se eliminará «${removeTarget.name}» y sus ${removeDescendants} ${removeDescendants === 1 ? "tarea hija" : "tareas hijas"}. No se puede deshacer.`
              : `Se eliminará «${removeTarget.name}». No se puede deshacer.`
            : ""
        }
        confirmLabel="Eliminar"
        onCancel={() => setRemoveTargetId(null)}
        onConfirm={confirmRemoveTask}
      />
    </SafeAreaView>
  );
}

function buildVisibleRows(
  tasks: Task[],
  statuses: Map<string, TaskStatus>,
  search: string,
  statusFilter: QuickStatus | null,
  statusFilterTaskIds: ReadonlySet<string> | null,
): TreeRow[] {
  const query = search.trim().toLocaleLowerCase();
  const included = new Set<string>();
  const childrenByParent = new Map<string | null, Task[]>();
  for (const task of tasks) {
    const siblings = childrenByParent.get(task.parentId) ?? [];
    siblings.push(task);
    childrenByParent.set(task.parentId, siblings);
  }
  const childrenOf = (parentId: string | null) => childrenByParent.get(parentId) ?? [];

  const visit = (task: Task): boolean => {
    const children = childrenOf(task.id);
    let matchingChild = false;
    for (const child of children) matchingChild = visit(child) || matchingChild;
    const matchesSearch = !query || task.name.toLocaleLowerCase().includes(query);
    const matchesStatus =
      !statusFilter ||
      (statusFilterTaskIds
        ? statusFilterTaskIds.has(task.id)
        : normalizeStatus(statuses.get(task.id) ?? task.status) === statusFilter);
    const matches = (matchesSearch && matchesStatus) || matchingChild;
    if (matches) included.add(task.id);
    return matches;
  };

  const roots = childrenOf(null);
  roots.forEach(visit);

  const rows: TreeRow[] = [];
  const flatten = (siblings: Task[], depth: number) => {
    for (let siblingIndex = 0; siblingIndex < siblings.length; siblingIndex += 1) {
      const task = siblings[siblingIndex];
      if (!included.has(task.id)) continue;
      const children = childrenOf(task.id);
      rows.push({
        task,
        depth,
        siblingIndex,
        hasChildren: children.length > 0,
      });
      if (!task.collapsed || query || statusFilter) {
        flatten(children, depth + 1);
      }
    }
  };
  flatten(roots, 0);
  return rows;
}

function TaskRow({
  task,
  depth,
  hasChildren,
  status,
  dragging,
  inDraggedSubtree,
  actionsOpen,
  registerRow,
  onRowLayout,
  onDragStart,
  onDragPressOut,
  onActionsOpenChange,
  onRename,
  onRemove,
  onSetStatus,
  onAddChild,
  onToggleCollapse,
}: {
  task: Task;
  depth: number;
  hasChildren: boolean;
  status: QuickStatus;
  dragging: boolean;
  inDraggedSubtree: boolean;
  actionsOpen: boolean;
  registerRow: (id: string, row: ViewInstance | null) => void;
  onRowLayout: (id: string) => void;
  onDragStart: (pageY: number) => void;
  onDragPressOut: (id: string) => void;
  onActionsOpenChange: (open: boolean) => void;
  onRename: () => void;
  onRemove: () => void;
  onSetStatus: () => void;
  onAddChild: () => void;
  onToggleCollapse: () => void;
}) {
  const meta = STATUS_META[status];
  const lastPressAt = useRef(0);
  const longPressed = useRef(false);
  const setRowRef = useCallback(
    (row: ViewInstance | null) => registerRow(task.id, row),
    [registerRow, task.id],
  );

  const [translateX] = useState(() => new Animated.Value(0));
  /*
   * El PanResponder se crea una sola vez y durante el gesto necesita leer y
   * escribir si la fila está abierta, fuera del ciclo de render. Eso es
   * justo lo que los refs resuelven, pero react-hooks/refs no distingue este
   * uso de una lectura en render, así que se silencia en este bloque.
   */
  /* eslint-disable react-hooks/refs */
  const openRef = useRef(false);
  const notifyRef = useRef(onActionsOpenChange);
  useEffect(() => {
    notifyRef.current = onActionsOpenChange;
  }, [onActionsOpenChange]);

  const slideTo = useCallback(
    (open: boolean) => {
      openRef.current = open;
      Animated.spring(translateX, {
        toValue: open ? -ACTIONS_WIDTH : 0,
        speed: 20,
        bounciness: 4,
        useNativeDriver: Platform.OS !== "web",
      }).start();
    },
    [translateX],
  );

  // El padre manda: al abrir otra fila, esta se cierra sola.
  useEffect(() => {
    if (openRef.current !== actionsOpen) slideTo(actionsOpen);
  }, [actionsOpen, slideTo]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        // Solo reclama el gesto si el movimiento es claramente horizontal,
        // para no robarle el desplazamiento vertical a la lista.
        onMoveShouldSetPanResponder: (_event, gesture) =>
          Math.abs(gesture.dx) > SWIPE_ACTIVATION &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
        onPanResponderMove: (_event, gesture) => {
          const base = openRef.current ? -ACTIONS_WIDTH : 0;
          // No se puede deslizar más allá de las acciones ni hacia la derecha
          // cuando ya está cerrada.
          translateX.setValue(
            Math.min(0, Math.max(-ACTIONS_WIDTH, base + gesture.dx)),
          );
        },
        onPanResponderRelease: (_event, gesture) => {
          const base = openRef.current ? -ACTIONS_WIDTH : 0;
          const position = base + gesture.dx;
          const open = gesture.vx < -0.4
            ? true
            : gesture.vx > 0.4
              ? false
              : position < -ACTIONS_WIDTH / 2;
          slideTo(open);
          notifyRef.current(open);
        },
        onPanResponderTerminate: () => slideTo(openRef.current),
      }),
    [slideTo, translateX],
  );
  /* eslint-enable react-hooks/refs */

  /** Un doble toque despliega u oculta las tareas hijas. */
  const handlePress = () => {
    if (openRef.current) {
      slideTo(false);
      notifyRef.current(false);
      return;
    }
    const now = Date.now();
    if (now - lastPressAt.current <= DOUBLE_PRESS_WINDOW_MS) {
      lastPressAt.current = 0;
      if (hasChildren) onToggleCollapse();
      return;
    }
    lastPressAt.current = now;
  };

  return (
    <View
      testID={`task-row-${task.id}`}
      ref={setRowRef}
      onLayout={() => onRowLayout(task.id)}
      style={[
        styles.rowShadow,
        { marginLeft: Math.min(depth, 4) * 24 },
        dragging && styles.rowShadowLifted,
      ]}
    >
      <View style={styles.rowClip}>
      {/* Las acciones viven detrás de la fila y se descubren al deslizarla. */}
      <View style={styles.actionsLayer} pointerEvents={actionsOpen ? "auto" : "none"}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Editar el nombre de ${task.name}`}
          onPress={() => {
            renameFeedback();
            onRename();
          }}
          style={[styles.action, styles.actionEdit]}
        >
          <Feather name="edit-2" size={17} color={COLORS.ink} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Eliminar ${task.name}`}
          onPress={onRemove}
          style={[styles.action, styles.actionRemove]}
        >
          <Feather name="trash-2" size={17} color={COLORS.white} />
        </Pressable>
      </View>

      <Animated.View
        {...pan.panHandlers}
        style={[
          styles.rowIndent,
          inDraggedSubtree && styles.draggedSubtreeRow,
          dragging && styles.draggingRow,
          { transform: [{ translateX }] },
        ]}
      >
        <Pressable
          testID={`task-main-${task.id}`}
          onPressIn={() => {
            longPressed.current = false;
          }}
          onPress={handlePress}
          onLongPress={(event) => {
            longPressed.current = true;
            lastPressAt.current = 0;
            onDragStart(event.nativeEvent.pageY);
          }}
          onPressOut={() => {
            // Solo hay arrastre que cerrar si hubo pulsación larga.
            if (longPressed.current && Platform.OS !== "web") onDragPressOut(task.id);
          }}
          delayLongPress={360}
          accessibilityLabel={
            hasChildren
              ? `${task.name}. Tiene tareas hijas, ${task.collapsed ? "ocultas" : "desplegadas"}.`
              : task.name
          }
          accessibilityHint={
            hasChildren
              ? "Toca dos veces para desplegar u ocultar las tareas hijas. Desliza a la izquierda para editar o eliminar. Mantén presionada y arrastra para cambiarla de posición."
              : "Desliza a la izquierda para editar o eliminar. Mantén presionada y arrastra para cambiarla de posición."
          }
          style={styles.rowMain}
        >
          {/*
            Indicador de que la tarea tiene hijas, y de si están desplegadas.
            Las tareas sin hijas reservan el mismo ancho para que todos los
            nombres queden alineados.
          */}
          {hasChildren ? (
            <Text style={styles.childMarker}>{task.collapsed ? "\u25B8" : "\u25BE"}</Text>
          ) : (
            <View style={styles.childMarkerSpacer} />
          )}
          <Text numberOfLines={2} style={styles.taskName}>{task.name}</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Estado ${meta.label}. Toca para cambiar`}
          onPress={onSetStatus}
          style={styles.statusButton}
        >
          <View style={[styles.statusDot, { backgroundColor: meta.color }]} />
          <Text style={styles.statusText}>{meta.shortLabel}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Añadir subtarea a ${task.name}`}
          onPress={onAddChild}
          hitSlop={5}
          style={styles.addChildButton}
        >
          <Text style={styles.addChildGlyph}>+</Text>
        </Pressable>
      </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 46, alignItems: "center", justifyContent: "center" },
  brandText: { color: COLORS.muted, fontSize: 10, fontWeight: "500", letterSpacing: 2.2 },

  searchWrap: { position: "relative", marginHorizontal: 20, marginTop: 10 },
  // Campo relleno en vez de enmarcado: una forma menos en pantalla.
  search: {
    height: 40,
    paddingHorizontal: 13,
    paddingRight: 34,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    color: COLORS.ink,
    fontSize: 14,
  },
  clearSearch: { position: "absolute", right: 11, top: 9 },
  clearSearchText: { color: COLORS.faint, fontSize: 19, lineHeight: 22 },

  // Los filtros son texto, no botones: el estado activo se lee por el peso y
  // el color de la letra.
  // El relleno inferior sustituye al aire que daba la pista que iba debajo.
  quickFilters: {
    flexDirection: "row",
    gap: 20,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 4,
  },
  filterButton: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 3 },
  filterButtonActive: {},
  filterDot: { width: 6, height: 6, borderRadius: 3, opacity: 0.45 },
  filterDotActive: { opacity: 1 },
  filterLabel: { color: COLORS.muted, fontSize: 12 },
  filterCount: { color: COLORS.faint, fontSize: 11 },
  filterLabelActive: { color: COLORS.ink, fontWeight: "600" },

  listWrap: { flex: 1 },

  // El relleno inferior deja libre la zona del botón flotante.
  taskList: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 104 },
  /*
   * La sombra y el recorte van en capas separadas a propósito: en Android un
   * mismo View con `overflow: "hidden"` y `elevation` puede acabar sin
   * dibujar la sombra. Fuera queda la tarjeta que proyecta, y dentro la que
   * recorta las acciones deslizables.
   */
  rowShadow: {
    marginBottom: 9,
    // El recorte interior tiene que usar este mismo radio, o la sombra y el
    // contenido no coincidirían en las esquinas.
    borderRadius: 5,
    backgroundColor: COLORS.paper,
    shadowColor: "#2b2b31",
    shadowOpacity: 0.07,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  rowShadowLifted: {
    shadowOpacity: 0.13,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  rowClip: { borderRadius: 5, overflow: "hidden" },
  actionsLayer: { position: "absolute", top: 0, bottom: 0, right: 0, flexDirection: "row" },
  action: { width: ACTION_WIDTH, alignItems: "center", justifyContent: "center" },
  actionEdit: { backgroundColor: COLORS.surface },
  actionRemove: { backgroundColor: COLORS.danger },
  // El fondo es opaco para tapar las acciones que tienen detrás.
  rowIndent: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    // El relleno izquierdo y el vertical los pone rowMain, no esta fila: así
    // esos márgenes forman parte del área que responde al toque y la flecha,
    // que es pequeña, deja de fallar cuando el dedo cae un poco afuera.
    paddingRight: 10,
    backgroundColor: COLORS.paper,
  },
  draggingRow: { backgroundColor: COLORS.surface },
  // Las hijas acompañan a su padre con un tono más tenue, para que el bloque
  // se lea como una unidad sin competir con la tarea que se arrastra.
  draggedSubtreeRow: { backgroundColor: "#fafafb" },
  rowMain: {
    flex: 1,
    minWidth: 0,
    // Se estira a todo el alto de la tarjeta para que el toque funcione
    // también en las franjas de arriba y de abajo.
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 10,
    paddingVertical: 9,
  },
  childMarker: { width: 18, color: COLORS.muted, fontSize: 13, lineHeight: 19, textAlign: "center" },
  childMarkerSpacer: { width: 18 },
  taskName: { flex: 1, color: COLORS.ink, fontSize: 14, lineHeight: 19 },

  // El estado pierde su marco: queda el punto de color, que es la única nota
  // cromática de la pantalla, y una etiqueta discreta.
  statusButton: {
    minWidth: 56,
    paddingHorizontal: 4,
    paddingVertical: 7,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { color: COLORS.muted, fontSize: 11 },
  addChildButton: { width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  addChildGlyph: { color: COLORS.faint, fontSize: 20, lineHeight: 22 },

  empty: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 40, paddingBottom: 70 },
  emptyTitle: { color: COLORS.ink, fontSize: 16, fontWeight: "600", textAlign: "center" },
  emptyBody: { marginTop: 7, marginBottom: 20, color: COLORS.muted, fontSize: 13, lineHeight: 19, textAlign: "center" },

  // Botón flotante: el único elemento con relieve, para que se lea por encima
  // de la lista sin necesitar una barra inferior que ocupe sitio.
  fab: {
    position: "absolute",
    right: 20,
    bottom: 24,
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.ink,
    shadowColor: "#000000",
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  fabPressed: { opacity: 0.82 },
  fabIcon: { marginTop: -2, color: COLORS.white, fontSize: 28, lineHeight: 32, fontWeight: "300" },
});
