import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { TaskProvider } from "../task-context";
import { COLORS } from "../components/ui";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <TaskProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: COLORS.paper },
            animation: "slide_from_right",
          }}
        />
      </TaskProvider>
    </SafeAreaProvider>
  );
}
