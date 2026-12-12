import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibraryStore } from '@/lib/store';
import { setApiServerUrl } from '@/lib/api/client';
import { checkServer } from '@/lib/api/services';
import { useApiMode } from '@/lib/useApiMode';
import { colors, radius, spacing } from '@/lib/theme';

export default function ServerScreen() {
  const insets = useSafeAreaInsets();
  const savedUrl = useLibraryStore((state) => state.serverUrl);
  const setServerUrl = useLibraryStore((state) => state.setServerUrl);
  const apiMode = useApiMode();

  const [url, setUrl] = useState(savedUrl ?? '');
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  const normalized = url.trim().replace(/\/+$/, '');
  const isHttp = normalized.toLowerCase().startsWith('http://');

  function validate(): boolean {
    if (!normalized) {
      setError('Informe o endereço da sua instância.');
      return false;
    }
    try {
      const parsed = new URL(normalized);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('protocol');
      }
    } catch {
      setError('Endereço inválido. Use algo como https://minha-instancia.com');
      return false;
    }
    setError(null);
    return true;
  }

  async function handleContinue() {
    if (!validate()) {
      return;
    }
    setServerUrl(normalized);
    await setApiServerUrl(normalized);
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }

  async function handleTest() {
    if (!validate()) {
      return;
    }
    setTesting(true);
    setTestResult(null);
    let ok = false;
    try {
      ok = await checkServer(normalized);
    } catch {
      ok = false;
    }
    setTesting(false);
    setTestResult(
      ok
        ? 'Servidor respondeu em /public/settings.'
        : 'Servidor não respondeu em /public/settings. Confira o endereço e a rede.',
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.lg }]}
    >
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
          hitSlop={8}
        >
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={styles.topTitle}>Servidor</Text>
      </View>

      <Text style={styles.heading}>Endereço do servidor</Text>
      <Text style={styles.subheading}>
        O MangaShelf é self-hosted: cada instalação tem seu próprio endereço. Informe o da
        sua instância para conectar o app.
      </Text>

      <Text style={styles.label}>URL da instância</Text>
      <TextInput
        value={url}
        onChangeText={(value) => {
          setUrl(value);
          setTestResult(null);
        }}
        placeholder="https://leitor.exemplo.com"
        placeholderTextColor={colors.textMuted}
        style={[styles.input, error ? styles.inputError : null]}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        accessibilityLabel="URL da instância"
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {isHttp ? (
        <Text style={styles.hint}>
          Endereço http é aceito apenas em rede local/desenvolvimento. Em produção, use https.
        </Text>
      ) : null}
      {testResult ? <Text style={styles.hint}>{testResult}</Text> : null}

      <Pressable
        style={styles.primaryButton}
        onPress={() => void handleContinue()}
        accessibilityRole="button"
      >
        <Text style={styles.primaryButtonText}>Continuar</Text>
      </Pressable>
      <Pressable
        style={styles.secondaryButton}
        onPress={() => void handleTest()}
        disabled={testing}
        accessibilityRole="button"
      >
        <Text style={styles.secondaryButtonText}>
          {testing ? 'Testando…' : 'Testar conexão'}
        </Text>
      </Pressable>

      {!apiMode ? (
        <Text style={styles.footnote}>
          Sem servidor configurado o app roda em modo demonstração (mock).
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.xl,
  },
  topTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
  },
  heading: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '700',
  },
  subheading: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
  },
  label: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: 15,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  inputError: {
    borderColor: colors.danger,
  },
  error: {
    color: colors.danger,
    fontSize: 12,
    marginTop: spacing.xs,
  },
  hint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: spacing.sm,
  },
  primaryButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.xl,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  secondaryButtonText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  footnote: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: spacing.xl,
  },
});
