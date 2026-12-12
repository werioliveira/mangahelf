import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useLibraryStore } from '@/lib/store';
import { clearToken } from '@/lib/auth';
import { useApiMode } from '@/lib/useApiMode';
import { logout as apiLogout } from '@/lib/api/services';
import { colors, radius, spacing } from '@/lib/theme';

export default function ProfileScreen() {
  const user = useLibraryStore((state) => state.user);
  const logout = useLibraryStore((state) => state.logout);
  const serverUrl = useLibraryStore((state) => state.serverUrl);
  const apiMode = useApiMode();

  const initials = user ? user.email.slice(0, 2).toUpperCase() : '?';

  function handleLogout() {
    if (apiMode) {
      void apiLogout().catch(() => {});
    }
    logout();
    void clearToken();
  }

  const rows: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    hint: string;
    onPress: () => void;
  }[] = [
    {
      icon: 'person-outline',
      label: 'Minha conta',
      hint: user ? user.email : 'Entrar',
      onPress: () => {
        if (!user) {
          router.push('/(auth)/login');
        }
      },
    },
    {
      icon: 'time-outline',
      label: 'Histórico de leitura',
      hint: '',
      onPress: () => router.push('/history'),
    },
    {
      icon: 'download-outline',
      label: 'Capítulos baixados',
      hint: '',
      onPress: () => router.push('/library'),
    },
    { icon: 'options-outline', label: 'Preferências de leitura', hint: '', onPress: () => {} },
    {
      icon: 'globe-outline',
      label: 'Endereço do servidor',
      hint: serverUrl ?? 'Não definido',
      onPress: () => router.push('/(auth)/server'),
    },
    { icon: 'phone-portrait-outline', label: 'Dispositivos conectados', hint: '', onPress: () => {} },
  ];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.headerCard}>
        <View style={styles.avatar}>
          {user ? (
            <Text style={styles.avatarText}>{initials}</Text>
          ) : (
            <Ionicons name="person" size={26} color="#ffffff" />
          )}
        </View>
        <View style={styles.headerInfo}>
          <Text style={styles.userName} numberOfLines={1}>
            {user ? user.email : 'Visitante'}
          </Text>
          <Text style={styles.userMeta}>
            {user ? (apiMode ? 'Conectado à sua instância' : 'Sessão mock ativa') : 'Entre para continuar'}
          </Text>
        </View>
        {user ? (
          <Pressable
            style={styles.logoutButton}
            onPress={handleLogout}
            accessibilityRole="button"
            accessibilityLabel="Sair da conta"
          >
            <Ionicons name="log-out-outline" size={18} color={colors.text} />
            <Text style={styles.logoutText}>Sair</Text>
          </Pressable>
        ) : (
          <Pressable
            style={styles.loginButton}
            onPress={() => router.push('/(auth)/login')}
            accessibilityRole="button"
            accessibilityLabel="Entrar"
          >
            <Text style={styles.loginButtonText}>Entrar</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.rowStatic}>
          <Ionicons name="sparkles-outline" size={18} color={colors.vip} />
          <Text style={styles.rowLabel}>Status VIP</Text>
          <Text style={styles.rowHint}>Gerenciado pelo site</Text>
        </View>
        <Text style={styles.cardNote}>
          Assinaturas são gerenciadas somente no site da sua instância. O app não vende planos.
        </Text>
      </View>

      <View style={styles.card}>
        {rows.map((row, index) => (
          <Pressable
            key={row.label}
            style={[styles.row, index > 0 ? styles.rowBorder : null]}
            onPress={row.onPress}
            accessibilityRole="button"
            accessibilityLabel={row.label}
          >
            <Ionicons name={row.icon} size={20} color={colors.textMuted} />
            <Text style={styles.rowLabel}>{row.label}</Text>
            {row.hint ? (
              <Text style={styles.rowHint} numberOfLines={1}>
                {row.hint}
              </Text>
            ) : null}
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        ))}
      </View>

      {!apiMode ? (
        <Text style={styles.footerNote}>
          Modo mock: configure o endereço do servidor para usar a API real da sua instância.
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
  },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '700',
  },
  headerInfo: {
    flex: 1,
  },
  userName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  userMeta: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: 2,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  logoutText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  loginButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  loginButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    marginTop: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  rowStatic: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  rowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  rowLabel: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  rowHint: {
    color: colors.textMuted,
    fontSize: 12,
    maxWidth: 150,
  },
  cardNote: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    paddingBottom: spacing.md,
    paddingTop: spacing.xs,
  },
  footerNote: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: spacing.lg,
    textAlign: 'center',
  },
});
