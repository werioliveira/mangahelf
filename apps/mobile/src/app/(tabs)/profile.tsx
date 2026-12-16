import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useLibraryStore, type ReaderMode, type ScaleType } from '@/lib/store';
import { clearToken } from '@/lib/auth';
import { logout as apiLogout } from '@/lib/api/services';
import { colors, radius, spacing } from '@/lib/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Mesmas opções do menu do leitor; gravar aqui define o padrão dos capítulos.
const READING_MODE_OPTIONS: { id: ReaderMode; label: string; shortLabel: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'webtoon', label: 'Webtoon (rolagem contínua)', shortLabel: 'Webtoon', icon: 'reorder-four-outline' },
  { id: 'ltr', label: 'Esquerda para direita', shortLabel: 'LTR', icon: 'chevron-forward-outline' },
  { id: 'rtl', label: 'Direita para esquerda', shortLabel: 'RTL', icon: 'chevron-back-outline' },
];

const IMAGE_SCALE_OPTIONS: { id: ScaleType; label: string }[] = [
  { id: 'fit', label: 'Ajustar à tela' },
  { id: 'stretch', label: 'Esticar' },
  { id: 'width', label: 'Ajustar à largura' },
  { id: 'height', label: 'Ajustar à altura' },
  { id: 'original', label: 'Tamanho original' },
  { id: 'smart', label: 'Ajuste inteligente' },
];

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const user = useLibraryStore((state) => state.user);
  const logout = useLibraryStore((state) => state.logout);
  const readerMode = useLibraryStore((state) => state.readerMode);
  const readerScale = useLibraryStore((state) => state.readerScale);
  const setReaderMode = useLibraryStore((state) => state.setReaderMode);
  const setReaderScale = useLibraryStore((state) => state.setReaderScale);
  const [readingPrefsOpen, setReadingPrefsOpen] = useState(false);
  const readerModeHint =
    READING_MODE_OPTIONS.find((option) => option.id === readerMode)?.shortLabel ?? 'Webtoon';

  const initials = user ? user.email.slice(0, 2).toUpperCase() : '?';

  function handleLogout() {
    void apiLogout().catch(() => {});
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
    { icon: 'phone-portrait-outline', label: 'Dispositivos conectados', hint: '', onPress: () => {} },
  ];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.lg }]}
    >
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
            {user ? 'Conectado à sua instância' : 'Entre para continuar'}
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
        <Pressable
          style={[styles.row, styles.rowBorder]}
          onPress={() => setReadingPrefsOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityLabel="Preferências de leitura"
          accessibilityState={{ expanded: readingPrefsOpen }}
        >
          <Ionicons name="options-outline" size={20} color={colors.textMuted} />
          <Text style={styles.rowLabel}>Preferências de leitura</Text>
          <Text style={styles.rowHint} numberOfLines={1}>
            {readerModeHint}
          </Text>
          <Ionicons
            name={readingPrefsOpen ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.textMuted}
          />
        </Pressable>
        {readingPrefsOpen ? (
          <View style={[styles.prefs, styles.rowBorder]}>
            <Text style={styles.prefsSection}>Modo de leitura padrão</Text>
            {READING_MODE_OPTIONS.map((option) => {
              const active = option.id === readerMode;
              return (
                <Pressable
                  key={option.id}
                  style={styles.optionRow}
                  onPress={() => setReaderMode(option.id)}
                  accessibilityRole="button"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected: active }}
                >
                  <Ionicons
                    name={option.icon}
                    size={18}
                    color={active ? colors.primary : colors.textMuted}
                  />
                  <Text style={[styles.optionLabel, active ? styles.optionLabelActive : null]}>
                    {option.label}
                  </Text>
                  {active ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
            {readerMode !== 'webtoon' ? (
              <>
                <Text style={styles.prefsSection}>Escala da imagem padrão</Text>
                {IMAGE_SCALE_OPTIONS.map((option) => {
                  const active = option.id === readerScale;
                  return (
                    <Pressable
                      key={option.id}
                      style={styles.optionRow}
                      onPress={() => setReaderScale(option.id)}
                      accessibilityRole="button"
                      accessibilityLabel={option.label}
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.optionLabel, active ? styles.optionLabelActive : null]}>
                        {option.label}
                      </Text>
                      {active ? (
                        <Ionicons name="checkmark" size={18} color={colors.primary} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </>
            ) : null}
            <Text style={styles.cardNote}>
              Vale como padrão ao abrir qualquer capítulo. A escala vale para os modos Esquerda
              para direita e Direita para esquerda.
            </Text>
          </View>
        ) : null}
      </View>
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
  prefs: {
    paddingVertical: spacing.sm,
  },
  prefsSection: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    paddingLeft: spacing.lg,
  },
  optionLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '500',
    flex: 1,
  },
  optionLabelActive: {
    color: colors.primary,
    fontWeight: '700',
  },
});
