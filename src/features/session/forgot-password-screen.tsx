/**
 * Şifremi unuttum: e-postaya 6 haneli kod gönderilir, kod ve yeni şifre uygulamada girilir.
 * Bağlantı (deep link) gerekmez; telefonda ve web'de aynı şekilde çalışır.
 */

import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DentumiLogo } from '@/components/brand';
import { Button, Card, TextField } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';

import { useSession } from './session-context';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Sunucudaki kuralla aynı: en az 10 karakter, harf ve rakam */
function passwordProblem(pw: string): string | null {
  if (pw.length < 10) return 'Şifre en az 10 karakter olmalı.';
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(pw) || !/\d/.test(pw))
    return 'Şifrede en az bir harf ve bir rakam olmalı.';
  return null;
}

export function ForgotPasswordScreen({
  initialEmail,
  onDone,
}: {
  initialEmail: string;
  onDone: () => void;
}) {
  const { requestPasswordCode, resetPassword, cancelPasswordReset } = useSession();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sendCode = async () => {
    if (!EMAIL_RE.test(email.trim())) {
      setError('Geçerli bir e-posta adresi girin.');
      return;
    }
    setBusy(true);
    setError(null);
    setInfo(null);
    const err = await requestPasswordCode(email);
    setBusy(false);
    if (err) {
      setError(err);
      return;
    }
    setStep('code');
    setInfo(
      'Bu adres kayıtlıysa 6 haneli bir kod gönderildi. Gelen kutunuzu (ve istenmeyen klasörünü) kontrol edin.',
    );
  };

  const save = async () => {
    if (!/^\d{6}$/.test(code.trim())) {
      setError('E-postadaki 6 haneli kodu girin.');
      return;
    }
    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    if (password !== password2) {
      setError('Şifreler aynı değil.');
      return;
    }
    setBusy(true);
    setError(null);
    const err = await resetPassword(email, code, password);
    // Başarılıysa oturum açılır ve bu ekran kendiliğinden kapanır.
    if (err) {
      setError(err);
      setBusy(false);
    }
  };

  const cancel = async () => {
    await cancelPasswordReset();
    onDone();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.inner}>
            <View style={styles.brand}>
              <DentumiLogo width={200} />
              <Text style={styles.title}>Şifremi unuttum</Text>
              <Text style={styles.subtitle}>
                {step === 'email'
                  ? 'Hesabınızın e-posta adresini girin, size bir kod gönderelim.'
                  : 'E-postanıza gelen kodu ve yeni şifrenizi girin.'}
              </Text>
            </View>

            <Card>
              {step === 'email' ? (
                <>
                  <TextField
                    label="E-posta"
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoComplete="email"
                    textContentType="username"
                    placeholder="ornek@klinik.com"
                    onSubmitEditing={sendCode}
                    returnKeyType="send"
                  />
                  {error ? <Text style={styles.error}>{error}</Text> : null}
                  <Button
                    label={busy ? 'Gönderiliyor…' : 'Kod gönder'}
                    icon="mail-outline"
                    onPress={sendCode}
                    disabled={busy}
                  />
                  <Pressable
                    onPress={() => {
                      if (!EMAIL_RE.test(email.trim())) {
                        setError('Önce e-posta adresinizi yazın.');
                        return;
                      }
                      setError(null);
                      setInfo('E-postanıza gelen 6 haneli kodu girin ve şifrenizi belirleyin.');
                      setStep('code');
                    }}
                    disabled={busy}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}>
                    <Text style={styles.linkText}>Kodum var</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  {info ? <Text style={styles.info}>{info}</Text> : null}
                  <TextField
                    label="Kod"
                    value={code}
                    onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
                    keyboardType="number-pad"
                    autoComplete="one-time-code"
                    textContentType="oneTimeCode"
                    placeholder="6 haneli kod"
                    maxLength={6}
                  />
                  <TextField
                    label="Yeni şifre"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    autoComplete="new-password"
                    textContentType="newPassword"
                    hint="En az 10 karakter; harf ve rakam içermeli."
                  />
                  <TextField
                    label="Yeni şifre (tekrar)"
                    value={password2}
                    onChangeText={setPassword2}
                    secureTextEntry
                    autoComplete="new-password"
                    textContentType="newPassword"
                    onSubmitEditing={save}
                    returnKeyType="go"
                  />
                  {error ? <Text style={styles.error}>{error}</Text> : null}
                  <Button
                    label={busy ? 'Kaydediliyor…' : 'Şifreyi kaydet ve giriş yap'}
                    icon="key-outline"
                    onPress={save}
                    disabled={busy}
                  />
                  <Pressable
                    onPress={sendCode}
                    disabled={busy}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}>
                    <Text style={styles.linkText}>Kod gelmedi mi? Yeniden gönder</Text>
                  </Pressable>
                </>
              )}
            </Card>

            <Button
              label="Girişe dön"
              icon="arrow-back-outline"
              variant="secondary"
              disabled={busy}
              onPress={cancel}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: Spacing.lg },
  inner: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: Spacing.lg },
  brand: { alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.sm },
  title: { fontSize: 22, fontWeight: '700', color: Colors.text },
  subtitle: { fontSize: 15, color: Colors.textSecondary, textAlign: 'center' },
  error: { fontSize: 14, color: Colors.danger },
  info: {
    fontSize: 14,
    color: Colors.primary,
    backgroundColor: Colors.primarySoft,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  link: { alignSelf: 'center', paddingVertical: Spacing.xs },
  linkText: { fontSize: 14, fontWeight: '600', color: Colors.primary },
});
