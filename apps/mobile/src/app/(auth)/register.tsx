import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibraryStore } from '@/lib/store';
import { setToken } from '@/lib/auth';
import { useApiMode } from '@/lib/useApiMode';
import { mobileRegister } from '@/lib/api/services';
import { colors, radius, spacing } from '@/lib/theme';

function LabeledInput({
  label,
  error,
  style,
  ...props
}: TextInputProps & { label: string; error?: string }) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...props}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, error ? styles.inputError : null, style]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

export default function RegisterScreen() {
  const insets = useSafeAreaInsets();
  const login = useLibraryStore((state) => state.login);
  const apiMode = useApiMode();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<{
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function validate(): boolean {
    const next: { email?: string; password?: string; confirmPassword?: string } = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      next.email = 'Informe um e-mail válido.';
    }
    if (password.length < 12) {
      next.password = 'A senha precisa de no mínimo 12 caracteres.';
    }
    if (confirmPassword !== password) {
      next.confirmPassword = 'As senhas não conferem.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit() {
    if (!validate()) {
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    setFormError(null);
    if (apiMode) {
      setSubmitting(true);
      try {
        const res = await mobileRegister(cleanEmail, password);
        login(res.email ?? cleanEmail);
      } catch {
        setFormError('Não foi possível criar a conta. O e-mail pode já estar cadastrado.');
        setSubmitting(false);
        return;
      }
      setSubmitting(false);
    } else {
      login(cleanEmail);
      void setToken('mock-token');
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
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
        <Text style={styles.topTitle}>Criar conta</Text>
      </View>

      <Text style={styles.heading}>Crie sua conta</Text>
      <Text style={styles.subheading}>
        Sua conta fica apenas na sua instância. Use um e-mail e uma senha de no mínimo 12
        caracteres.
      </Text>

      <LabeledInput
        label="E-mail"
        value={email}
        onChangeText={setEmail}
        placeholder="voce@exemplo.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        error={errors.email}
        accessibilityLabel="E-mail"
      />
      <LabeledInput
        label="Senha"
        value={password}
        onChangeText={setPassword}
        placeholder="Mínimo de 12 caracteres"
        secureTextEntry
        error={errors.password}
        accessibilityLabel="Senha"
      />
      <LabeledInput
        label="Confirmar senha"
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        placeholder="Repita a senha"
        secureTextEntry
        error={errors.confirmPassword}
        accessibilityLabel="Confirmar senha"
      />

      {formError ? <Text style={styles.formError}>{formError}</Text> : null}

      <Pressable
        style={[styles.primaryButton, submitting ? styles.primaryButtonDisabled : null]}
        onPress={() => void handleSubmit()}
        disabled={submitting}
        accessibilityRole="button"
      >
        <Text style={styles.primaryButtonText}>{submitting ? 'Criando…' : 'Criar conta'}</Text>
      </Pressable>

      <View style={styles.linkRow}>
        <Text style={styles.linkTextMuted}>Já tem conta?</Text>
        <Pressable onPress={() => router.back()} accessibilityRole="button">
          <Text style={styles.linkText}>Entrar</Text>
        </Pressable>
      </View>

      {!apiMode ? (
        <Text style={styles.footnote}>
          Modo demonstração: build sem instância definida (a URL da API é definida no build).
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
  fieldWrap: {
    marginBottom: spacing.md,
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
  primaryButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  primaryButtonDisabled: {
    opacity: 0.6,
  },
  formError: {
    color: colors.danger,
    fontSize: 13,
    marginBottom: spacing.md,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  linkRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.lg,
  },
  linkText: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: '700',
  },
  linkTextMuted: {
    color: colors.textMuted,
    fontSize: 14,
  },
  footnote: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: spacing.xl,
  },
});
