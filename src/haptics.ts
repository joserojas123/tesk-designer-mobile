import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

/**
 * Respuesta háptica de la interfaz.
 *
 * En Android se usa `performAndroidHapticsAsync`, que es lo que recomienda la
 * documentación de expo-haptics: `impactAsync` ahí se simula con el
 * `Vibrator`, que da un golpe más tosco y exige el permiso VIBRATE.
 *
 * Nunca se propagan errores: la vibración es un adorno y no debe tumbar una
 * interacción si el dispositivo no la soporta o el usuario la tiene
 * desactivada. En Expo Go el módulo nativo no está incluido, así que
 * `requireOptionalNativeModule` devuelve null y estas llamadas se descartan.
 */
function run(action: () => Promise<void>) {
  try {
    void action().catch(() => {});
  } catch {
    // El módulo nativo puede no estar disponible; se ignora.
  }
}

/** Al enganchar una tarea, cuando la pulsación larga se convierte en arrastre. */
export function dragStartFeedback() {
  run(() =>
    Platform.OS === "android"
      ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Drag_Start)
      : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  );
}

/** Cada vez que la tarea cambia de posición durante el arrastre. */
export function dragStepFeedback() {
  run(() =>
    Platform.OS === "android"
      ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Tick)
      : Haptics.selectionAsync(),
  );
}

/** Al soltar la tarea en su posición final. */
export function dragEndFeedback() {
  run(() =>
    Platform.OS === "android"
      ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Gesture_End)
      : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  );
}

/** Al abrir la edición del nombre con un doble toque. */
export function renameFeedback() {
  run(() =>
    Platform.OS === "android"
      ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm)
      : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  );
}
