import { Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '@/lib/theme';
import { useLibraryStore } from '@/lib/store';
import { fetchNotifications } from '@/lib/api/services';

export default function TabsLayout() {
  const favoritesCount = useLibraryStore((state) => state.favorites.length);
  const readNotificationIds = useLibraryStore((state) => state.readNotificationIds);
  const user = useLibraryStore((state) => state.user);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  useEffect(() => {
    if (!user) {
      setUnreadNotifications(0);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const notifications = await fetchNotifications();
        if (!cancelled) {
          const unread = notifications.filter((n) => !readNotificationIds.includes(n.id)).length;
          setUnreadNotifications(unread);
        }
      } catch {
        setUnreadNotifications(0);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, readNotificationIds]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Início',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'home' : 'home-outline'} color={focused ? colors.primary : colors.textMuted} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="ranking"
        options={{
          title: 'Ranking',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'trophy' : 'trophy-outline'} color={focused ? colors.primary : colors.textMuted} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: 'Buscar',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'search' : 'search-outline'} color={focused ? colors.primary : colors.textMuted} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: 'Biblioteca',
          tabBarBadge: unreadNotifications > 0 ? unreadNotifications : undefined,
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'bookmark' : 'bookmark-outline'} color={focused ? colors.primary : colors.textMuted} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Perfil',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'person' : 'person-outline'} color={focused ? colors.primary : colors.textMuted} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}
