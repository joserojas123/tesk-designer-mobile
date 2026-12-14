import { useEffect, useRef, useState } from "react";
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from "react-native";

/**
 * Paleta mínima: un solo gris de texto, dos grises de apoyo, una línea y el
 * blanco de fondo. El único color del producto es el punto de estado de cada
 * tarea, que así resalta sin competir con nada.
 */
export const COLORS = {
  ink: "#18181b",
  muted: "#8e8e95",
  faint: "#bdbdc4",
  line: "#eeeeef",
  surface: "#f5f5f6",
  paper: "#ffffff",
  white: "#ffffff",
  danger: "#d93838",
};

export const ui = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.paper },
  page: { flex: 1, backgroundColor: COLORS.paper },
  header: {
    minHeight: 58,
    paddingHorizontal: 20,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: COLORS.paper,
  },
  back: { color: COLORS.ink, fontSize: 26, lineHeight: 32, paddingHorizontal: 3 },
  titleWrap: { flex: 1, minWidth: 0 },
  eyebrow: { color: COLORS.faint, fontSize: 9, fontWeight: "500", letterSpacing: 1.6 },
  title: { marginTop: 3, color: COLORS.ink, fontSize: 16, fontWeight: "600" },
  actionText: { color: COLORS.muted, fontSize: 13 },
  addButton: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: COLORS.ink },
  addButtonText: { color: COLORS.white, fontSize: 13, fontWeight: "500" },
  connection: { paddingHorizontal: 20, paddingTop: 2, flexDirection: "row", alignItems: "center", gap: 7 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  connectionLabel: { color: COLORS.muted, fontSize: 11 },
  loading: { flex: 1, justifyContent: "center", alignItems: "center" },
  section: { color: COLORS.ink, fontSize: 13, fontWeight: "600" },
  helper: { color: COLORS.muted, fontSize: 12, lineHeight: 18 },
  inlineAction: { color: COLORS.muted, fontSize: 12 },
  star: { color: COLORS.faint, fontSize: 20, lineHeight: 24 },
  starOn: { color: COLORS.ink },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  modalOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(20,20,22,0.32)",
    zIndex: 20,
    elevation: 24,
  },
  modalCenter: { flex: 1, padding: 20, justifyContent: "center" },
  modalCard: { padding: 20, borderRadius: 14, backgroundColor: COLORS.white },
  modalTitle: { color: COLORS.ink, fontSize: 16, fontWeight: "600" },
  modalInput: {
    height: 44,
    marginTop: 16,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    color: COLORS.ink,
    fontSize: 15,
  },
  modalMessage: { marginTop: 9, color: COLORS.muted, fontSize: 13, lineHeight: 19 },
  danger: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 10, backgroundColor: COLORS.danger },
  dangerText: { color: COLORS.white, fontSize: 13, fontWeight: "500" },
  modalActions: { marginTop: 16, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 },
  cancel: { padding: 11, color: COLORS.muted, fontSize: 13 },
  primary: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 10, backgroundColor: COLORS.ink },
  primaryText: { color: COLORS.white, fontSize: 13, fontWeight: "500" },
  row: {
    minHeight: 50,
    paddingHorizontal: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.line,
  },
  rowName: { flex: 1, color: COLORS.ink, fontSize: 14, lineHeight: 19 },
  chevron: { color: COLORS.faint, fontSize: 20 },
});

export function ConnectionBanner({
  connection,
  saveError,
}: {
  connection: "loading" | "local" | "online" | "offline";
  saveError: boolean;
}) {
  const color = saveError
    ? "#ef4444"
    : connection === "online"
      ? "#22c55e"
      : connection === "offline"
        ? "#f59e0b"
        : "#a1a19b";
  const message = saveError
    ? "No se pudo guardar en el dispositivo"
    : connection === "loading"
      ? "Cargando tareas..."
      : connection === "online"
        ? "Sincronizado con el servidor"
        : connection === "offline"
          ? "Sin conexión: cambios guardados localmente"
          : null;
  // "Guardado en este dispositivo" es el estado normal y permanente: no
  // aporta nada y ocupa una línea en cada pantalla, así que se omite.
  if (!message) return null;
  return (
    <View style={ui.connection}>
      <View style={[ui.dot, { backgroundColor: color }]} />
      <Text style={ui.connectionLabel}>{message}</Text>
    </View>
  );
}

export function NameModal({
  visible,
  title,
  initialValue = "",
  submitLabel,
  onCancel,
  onSubmit,
}: {
  visible: boolean;
  title: string;
  initialValue?: string;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (value: string) => void;
}) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<TextInputInstance>(null);
  // Las callbacks llegan como funciones nuevas en cada render del padre. Si
  // entraran en las dependencias del efecto, este se reiniciaría a cada
  // render y el temporizador del foco no llegaría nunca a cumplirse.
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  });

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 50);
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      onCancelRef.current();
      return true;
    });
    return () => {
      clearTimeout(timer);
      back.remove();
    };
  }, [visible]);

  if (!visible) return null;

  /*
   * Es una capa dentro del propio árbol de vistas, no un `Modal`.
   *
   * En Android el `Modal` de React Native se dibuja en una ventana aparte, y
   * el teclado no sube de forma fiable al enfocar un campo dentro de ella:
   * ni `autoFocus` ni pedir el foco en `onShow` funcionaron. Al quedarse en
   * la misma ventana, el foco se comporta como en cualquier otro campo.
   */
  return (
    <View style={ui.modalOverlay}>
      <Pressable
        accessibilityLabel="Cerrar"
        onPress={onCancel}
        style={StyleSheet.absoluteFill}
      />
      <KeyboardAvoidingView
        style={ui.modalCenter}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        pointerEvents="box-none"
      >
        <View style={ui.modalCard}>
          <Text style={ui.modalTitle}>{title}</Text>
          <TextInput
            ref={inputRef}
            autoFocus
            selectTextOnFocus
            value={value}
            onChangeText={setValue}
            onSubmitEditing={() => onSubmit(value)}
            placeholder="Nombre de la tarea"
            placeholderTextColor={COLORS.muted}
            returnKeyType="done"
            maxLength={180}
            style={ui.modalInput}
          />
          <View style={ui.modalActions}>
            <Pressable onPress={onCancel}><Text style={ui.cancel}>Cancelar</Text></Pressable>
            <Pressable onPress={() => onSubmit(value)} style={ui.primary}>
              <Text style={ui.primaryText}>{submitLabel}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

/**
 * Confirmación de una acción destructiva.
 *
 * No usa `Alert.alert` porque ese diálogo lo dibuja el sistema y no admite
 * estilos: rompería la línea visual del resto de la app. Comparte la misma
 * capa y la misma tarjeta que `NameModal`.
 */
export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  });

  useEffect(() => {
    if (!visible) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      onCancelRef.current();
      return true;
    });
    return () => back.remove();
  }, [visible]);

  if (!visible) return null;

  return (
    <View style={ui.modalOverlay}>
      <Pressable
        accessibilityLabel="Cancelar"
        onPress={onCancel}
        style={StyleSheet.absoluteFill}
      />
      <View style={ui.modalCenter} pointerEvents="box-none">
        <View style={ui.modalCard}>
          <Text style={ui.modalTitle}>{title}</Text>
          <Text style={ui.modalMessage}>{message}</Text>
          <View style={ui.modalActions}>
            <Pressable onPress={onCancel}><Text style={ui.cancel}>Cancelar</Text></Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onConfirm}
              style={ui.danger}
            >
              <Text style={ui.dangerText}>{confirmLabel}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}
