import { useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ConnectionBanner, COLORS, NameModal, ui } from "../../components/ui";
import { getChildren, STATUS_META, TASK_STATUSES } from "../../model";
import { useTaskStore } from "../../task-context";

export default function TaskScreen() {
  const { id: routeId } = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(routeId) ? routeId[0] : routeId;
  const {
    tasks,
    statuses,
    loading,
    connection,
    saveError,
    addTask,
    renameTask,
    toggleFavorite,
    updateStatus,
    removeTask,
  } = useTaskStore();
  const [nameDialogVisible, setNameDialogVisible] = useState(false);
  const [pendingParentId, setPendingParentId] = useState<string | null>(null);
  const task = tasks.find((item) => item.id === id);
  const children = useMemo(
    () => getChildren(tasks, id ?? null),
    [id, tasks],
  );

  if (loading) {
    return <SafeAreaView style={ui.safe}><View style={ui.loading}><ActivityIndicator color={COLORS.ink} /></View></SafeAreaView>;
  }
  if (!task || !id) {
    return (
      <SafeAreaView style={ui.safe}>
        <View style={ui.header}>
          <Pressable onPress={() => router.back()}><Text style={ui.back}>‹</Text></Pressable>
          <Text style={ui.title}>Tarea no encontrada</Text>
        </View>
      </SafeAreaView>
    );
  }

  const status = statuses.get(task.id) ?? task.status;

  const confirmDelete = () =>
    Alert.alert("Eliminar tarea", `Se eliminará «${task.name}» y todas sus subtareas.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Eliminar",
        style: "destructive",
        onPress: () => {
          removeTask(task.id);
          router.back();
        },
      },
    ]);

  return (
    <SafeAreaView style={ui.safe} edges={["top", "bottom"]}>
      <View style={ui.page}>
        <View style={ui.header}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={ui.back}>‹</Text>
          </Pressable>
          <View style={ui.titleWrap}>
            <Text style={ui.eyebrow}>TASK DESIGNER</Text>
            <Text numberOfLines={1} style={ui.title}>{task.name}</Text>
          </View>
          <Pressable onPress={() => setNameDialogVisible(true)} style={{ padding: 8 }}>
            <Text style={ui.actionText}>Editar</Text>
          </Pressable>
        </View>
        <ConnectionBanner connection={connection} saveError={saveError} />
        <ScrollView contentContainerStyle={styles.content}>
          <View style={[styles.hero, { backgroundColor: STATUS_META[status].tint }]}>
            <View style={styles.statusRow}>
              <View style={[ui.dot, { backgroundColor: STATUS_META[status].color }]} />
              <Text style={styles.statusLabel}>{STATUS_META[status].label}</Text>
              <Pressable onPress={() => toggleFavorite(task.id)} style={{ marginLeft: "auto" }}>
                <Text style={[ui.star, task.favorite && ui.starOn]}>{task.favorite ? "★" : "☆"}</Text>
              </Pressable>
            </View>
            <Text style={styles.taskName}>{task.name}</Text>
          </View>

          <Text style={[ui.section, styles.sectionTitle]}>Estado</Text>
          <View style={styles.statusOptions}>
            {TASK_STATUSES.filter((value) => value !== "bloqueada").map((value) => {
              const selected = status === value;
              return (
                <Pressable
                  key={value}
                  disabled={selected}
                  onPress={() => updateStatus(task.id, value)}
                  style={[
                    styles.statusOption,
                    selected && styles.statusOptionActive,
                  ]}
                >
                  <Text style={[styles.statusText, selected && styles.statusTextActive]}>
                    {value === "pendiente" ? "To do" : value === "en_progreso" ? "Doing" : "Done"}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.sectionHeading}>
            <Text style={ui.section}>Subtareas ({children.length})</Text>
            <Pressable onPress={() => {
              setPendingParentId(task.id);
              setNameDialogVisible(true);
            }}>
              <Text style={ui.inlineAction}>+ Añadir</Text>
            </Pressable>
          </View>
          {children.length ? (
            <View style={styles.listBox}>
              {children.map((child) => (
                <Pressable
                  key={child.id}
                  onPress={() => router.push(`/task/${encodeURIComponent(child.id)}`)}
                  style={ui.row}
                >
                  <View style={[ui.dot, { backgroundColor: STATUS_META[statuses.get(child.id) ?? child.status].color }]} />
                  <Text numberOfLines={2} style={ui.rowName}>{child.name}</Text>
                  <Text style={ui.chevron}>›</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={ui.helper}>Divide esta tarea en pasos más pequeños si lo necesitas.</Text>
          )}

          <Pressable onPress={confirmDelete} style={styles.deleteButton}>
            <Text style={styles.deleteText}>Eliminar tarea y subtareas</Text>
          </Pressable>
        </ScrollView>
      </View>
      <NameModal
        key={`${nameDialogVisible ? "open" : "closed"}-${pendingParentId ?? "edit"}`}
        visible={nameDialogVisible}
        title={pendingParentId ? "Nueva subtarea" : "Editar tarea"}
        initialValue={pendingParentId ? "" : task.name}
        submitLabel={pendingParentId ? "Crear" : "Guardar"}
        onCancel={() => {
          setNameDialogVisible(false);
          setPendingParentId(null);
        }}
        onSubmit={(value) => {
          const name = value.trim();
          if (!name) {
            Alert.alert("Escribe un nombre", "El nombre de la tarea no puede estar vacío.");
            return;
          }
          if (pendingParentId) {
            const childId = addTask(name, pendingParentId);
            router.push(`/task/${encodeURIComponent(childId)}`);
          } else {
            renameTask(task.id, name);
          }
          setNameDialogVisible(false);
          setPendingParentId(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 36 },
  hero: { padding: 17, borderRadius: 15 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  statusLabel: { color: "#5e5e59", fontSize: 12, fontWeight: "500" },
  taskName: { marginTop: 10, color: COLORS.ink, fontSize: 23, lineHeight: 30, fontWeight: "700" },
  sectionTitle: { marginTop: 22 },
  statusOptions: { marginTop: 10, flexDirection: "row", flexWrap: "wrap", gap: 7 },
  statusOption: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.white },
  statusOptionActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  statusText: { color: "#565650", fontSize: 11, fontWeight: "500" },
  statusTextActive: { color: COLORS.white },
  sectionHeading: { marginTop: 24, marginBottom: 9, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  listBox: { borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, backgroundColor: COLORS.white, overflow: "hidden" },
  deleteButton: { marginTop: 30, padding: 13, alignItems: "center", borderRadius: 10, borderWidth: 1, borderColor: "#f1d4d4" },
  deleteText: { color: "#a33b3b", fontSize: 13, fontWeight: "500" },
});
