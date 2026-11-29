// sign in or create an account (email + password). creating one needs the privacy consent ticked.
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Mochi } from '@/components/Mochi';
import { PillButton } from '@/components/PillButton';
import { Screen } from '@/components/Screen';
import { Squishable } from '@/components/Squishable';
import { CONSENT_LABEL, PRIVACY_POINTS } from '@/lib/consent';
import { useAuth } from '@/state/AuthState';
import { color, radius, shadow, type } from '@/theme';

type Mode = 'in' | 'up';
const MIN_PASSWORD = 8;
const MAX_NAME = 14;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Auth() {
  const auth = useAuth();
  const [mode, setMode] = useState<Mode>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const up = mode === 'up';
  const problem = !EMAIL.test(email.trim())
    ? 'enter a valid email'
    : password.length < MIN_PASSWORD
      ? `password needs at least ${MIN_PASSWORD} characters`
      : up && !name.trim()
        ? 'tell us what to call you'
        : up && !agreed
          ? 'please tick the privacy box to create an account'
          : null;

  const submit = async () => {
    if (busy) return;
    setNotice(null);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      if (up) {
        const res = await auth.signUp(email, password, name);
        if (res.error) setError(res.error);
        else if (res.needsEmailConfirm) {
          setNotice(`we sent a link to ${email.trim()}. open it to confirm, then sign in ♡`);
          setMode('in');
        }
        // otherwise they're signed in already and the app moves on by itself
      } else {
        const err = await auth.signIn(email, password);
        if (err) setError(err);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.flex}>
      <Screen narrow top={0} bottom={0}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.head}>
            <Mochi size={96} mood="wink" bob />
            <Text style={[type.title, styles.plum, styles.center]} accessibilityRole="header">
              {up ? 'make your account ♡' : 'welcome back ♡'}
            </Text>
            <Text style={[type.body, styles.sub, styles.center]}>
              {up ? 'your photos get their own private home' : 'sign in to see your photos'}
            </Text>
          </View>

          <View style={styles.tabs} accessibilityRole="tablist">
            {(['in', 'up'] as const).map((m) => (
              <Squishable
                key={m}
                onPress={() => {
                  setMode(m);
                  setError(null);
                  setNotice(null);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === m }}
                accessibilityLabel={m === 'in' ? 'sign in' : 'create account'}
                style={[styles.tab, mode === m && styles.tabOn]}
              >
                <Text style={[styles.tabText, mode === m && styles.tabTextOn]}>{m === 'in' ? 'sign in' : 'create account'}</Text>
              </Squishable>
            ))}
          </View>

          <View style={styles.form}>
            {up && (
              <TextInput
                value={name}
                onChangeText={(v) => setName(v.slice(0, MAX_NAME))}
                placeholder="what should we call you?"
                placeholderTextColor="#C9B2BE"
                selectionColor={color.pinkDeep}
                cursorColor={color.pinkDeep}
                autoCapitalize="none"
                autoComplete="given-name"
                accessibilityLabel="your name"
                style={styles.input}
              />
            )}
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="email"
              placeholderTextColor="#C9B2BE"
              selectionColor={color.pinkDeep}
              cursorColor={color.pinkDeep}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="email"
              accessibilityLabel="email"
              style={styles.input}
            />
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder={up ? `password (at least ${MIN_PASSWORD} characters)` : 'password'}
              placeholderTextColor="#C9B2BE"
              selectionColor={color.pinkDeep}
              cursorColor={color.pinkDeep}
              secureTextEntry
              autoCapitalize="none"
              autoComplete={up ? 'new-password' : 'current-password'}
              onSubmitEditing={submit}
              accessibilityLabel="password"
              style={styles.input}
            />
          </View>

          {up && (
            <View style={styles.consent}>
              <Squishable
                onPress={() => setAgreed(!agreed)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: agreed }}
                accessibilityLabel="i agree to the privacy terms"
                aria-checked={agreed}
                style={styles.consentRow}
              >
                <View style={[styles.box, agreed && styles.boxOn]}>
                  {agreed && <Icon name="check" size={16} strokeWidth={3.2} color={color.white} />}
                </View>
                <Text style={[type.caption, styles.plum, styles.consentText]}>{CONSENT_LABEL}</Text>
              </Squishable>
              <View style={styles.points}>
                {PRIVACY_POINTS.map((p) => (
                  <Text key={p} style={[type.micro, styles.sub]}>
                    ♡ {p}
                  </Text>
                ))}
              </View>
            </View>
          )}

          {error && (
            <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[type.caption, styles.error]}>
              {error}
            </Text>
          )}
          {notice && (
            <Text accessibilityLiveRegion="polite" style={[type.caption, styles.notice]}>
              {notice}
            </Text>
          )}

          <PillButton
            label={busy ? 'one sec…' : up ? 'create account ♡' : 'sign in ♡'}
            disabled={busy}
            onPress={submit}
          />
        </ScrollView>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: color.cream },
  content: { flexGrow: 1, gap: 14, paddingTop: 24, paddingBottom: 24 },
  head: { alignItems: 'center', gap: 4, paddingTop: 8 },
  plum: { color: color.plum },
  sub: { color: color.plumSoft },
  center: { textAlign: 'center' },
  tabs: { flexDirection: 'row', gap: 6, padding: 5, borderRadius: radius.pill, backgroundColor: color.pinkSoft },
  tab: { flex: 1, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: color.white, boxShadow: shadow.soft },
  tabText: { ...type.heading, fontSize: 16, lineHeight: 20, color: color.plumSoft, includeFontPadding: false },
  tabTextOn: { color: color.plum },
  form: { gap: 10 },
  input: {
    height: 54,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: color.line,
    backgroundColor: color.white,
    paddingHorizontal: 20,
    ...type.body,
    lineHeight: undefined,
    color: color.plum,
  },
  consent: { gap: 8, padding: 14, borderRadius: radius.md, backgroundColor: color.white, boxShadow: shadow.soft },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  consentText: { flex: 1 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: color.pinkDeep,
    backgroundColor: color.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: color.pinkDeep },
  points: { gap: 3, paddingLeft: 36 },
  error: { color: '#D6406F', textAlign: 'center' },
  notice: { color: color.plum, textAlign: 'center', backgroundColor: color.mint, padding: 10, borderRadius: radius.md },
});
