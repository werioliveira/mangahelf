import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '@/lib/theme';
import { onUnauthorized } from '@/lib/api/client';
import { useLibraryStore } from '@/lib/store';

export default function RootLayout() {
  useEffect(() => {
    onUnauthorized(() => {
      useLibraryStore.getState().logout();
    });
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerTitleStyle: { fontWeight: '600' },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="series/[slug]" options={{ title: 'Série' }} />
        <Stack.Screen name="read/[slug]/[number]" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)/server" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)/login" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)/register" options={{ headerShown: false }} />
        <Stack.Screen name="notifications" options={{ title: 'Notificações' }} />
        <Stack.Screen name="history" options={{ title: 'Histórico' }} />
        <Stack.Screen name="downloads/[slug]" options={{ title: 'Capítulos baixados' }} />
      </Stack>
    </SafeAreaProvider>
  );
}
