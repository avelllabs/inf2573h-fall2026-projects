import * as Linking from 'expo-linking';
import { Redirect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Buddy } from '@/components/Buddy';
import { Tappable } from '@/components/Tappable';
import { supabase } from '@/lib/supabase';
import { emailLinkLeavesApp } from '@/lib/installApp';
import { startTestProfile } from '@/lib/testProfile';
import { useAuthStore } from '@/store/authStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { pixelOr, themedStyles, useTheme } from '@/theme/theme';

const redirectTo = Linking.createURL('auth-callback');

export default function SignInScreen() {
  useTheme();
  const session = useAuthStore((s) => s.session);
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState<'google' | 'email' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (session || !supabase) return <Redirect href="/" />;
  const client = supabase;

  async function continueWithGoogle() {
    setError(null);
    setBusy('google');
    if (Platform.OS === 'web') {
      // On the web the whole page goes to Google and comes back to /auth-callback, which finishes sign-in.
      const { error: webError } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, queryParams: { prompt: 'select_account' } },
      });
      if (webError) {
        setBusy(null);
        setError("Google sign-in isn't available right now. Try the email link.");
      }
      return;
    }
    const { data, error: oauthError } = await client.auth.signInWithOAuth({
      provider: 'google',
      // select_account makes Google show its account picker instead of silently reusing the browser's last account.
      options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    });
    if (oauthError || !data.url) {
      setBusy(null);
      setError("Google sign-in isn't available right now. Try the email link.");
      return;
    }
    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type === 'success') {
      const { queryParams } = Linking.parse(result.url);
      const code = typeof queryParams?.code === 'string' ? queryParams.code : null;
      if (code) {
        const { error: exchangeError } = await client.auth.exchangeCodeForSession(code);
        if (exchangeError) setError(exchangeError.message);
      } else {
        const description = queryParams?.error_description;
        setError(typeof description === 'string' ? description : 'Google sign-in didn’t finish. Try again, or use your email instead.');
      }
    }
    setBusy(null);
  }

  async function sendLink(address = email.trim()) {
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      setError('Add an email like you@email.com.');
      return;
    }
    setError(null);
    setBusy('email');
    const { error: otpError } = await client.auth.signInWithOtp({
      email: address,
      options: { emailRedirectTo: redirectTo },
    });
    setBusy(null);
    if (otpError) setError(otpError.message);
    else setSentTo(address);
  }

  function switchEmail() {
    setSentTo(null);
    setError(null);
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.buddy}>
            <Buddy scale={1.6} />
          </View>

          <View style={styles.heading}>
            <Text style={styles.title}>SIGN IN TO FRIDGEPAL</Text>
            <Text style={styles.body}>
              Sign in to save your fridge, XP and Sprout.
            </Text>
          </View>

          {sentTo ? (
            <View style={styles.sentCard}>
              <Text style={styles.sentTitle}>CHECK YOUR EMAIL</Text>
              <Text style={styles.sentBody}>We sent a sign-in link to {sentTo}. {Platform.OS === 'web' ? 'Open it in this browser.' : 'Open it on this phone.'}</Text>
              <View style={styles.sentActions}>
                <Tappable style={styles.textButton} onPress={() => sendLink(sentTo)} disabled={busy !== null}>
                  <Text style={styles.textButtonLabel}>Send a new link</Text>
                </Tappable>
                <Tappable style={styles.textButton} onPress={switchEmail}>
                  <Text style={styles.textButtonLabel}>Different email</Text>
                </Tappable>
              </View>
            </View>
          ) : (
            <View style={styles.form}>
              <Tappable
                style={styles.googleButton}
                onPress={continueWithGoogle}
                disabled={busy !== null}
                accessibilityRole="button"
                accessibilityLabel="Continue with Google"
              >
                {busy === 'google' ? (
                  <ActivityIndicator color={colors.ink} />
                ) : (
                  <>
                    <View style={styles.googleMark}>
                      <Text style={styles.googleMarkText}>G</Text>
                    </View>
                    <Text style={styles.buttonLabel}>CONTINUE WITH GOOGLE</Text>
                  </>
                )}
              </Tappable>

              <View style={styles.divider}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>OR</Text>
                <View style={styles.dividerLine} />
              </View>

              <Text style={styles.label} nativeID="emailLabel">
                EMAIL
              </Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="you@email.com"
                placeholderTextColor={colors.inkMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="send"
                onSubmitEditing={() => sendLink()}
                accessibilityLabelledBy="emailLabel"
              />
              <Tappable
                style={styles.primaryButton}
                onPress={() => sendLink()}
                disabled={busy !== null}
                accessibilityRole="button"
              >
                {busy === 'email' ? (
                  <ActivityIndicator color={colors.background} />
                ) : (
                  <Text style={[styles.buttonLabel, styles.primaryLabel]}>EMAIL ME A LINK</Text>
                )}
              </Tappable>
              <Text style={styles.note}>{emailLinkLeavesApp() ? 'Use Google here. An emailed link opens in Safari, so it can’t sign in this app.' : 'No password either way. We only use your email to sign you in.'}</Text>
            </View>
          )}

          {Platform.OS === 'web' ? (
            // Remote usability testers have no account, so the web version lets them start a throwaway one here.
            <View style={styles.testBox}>
              <Text style={styles.note}>Taking part in a usability test?</Text>
              <Tappable
                style={styles.testButton}
                onPress={async () => {
                  setError(null);
                  setBusy('google');
                  const result = await startTestProfile();
                  setBusy(null);
                  if (!result.ok) setError(result.message);
                }}
                accessibilityRole="button"
              >
                <Text style={styles.testButtonText}>START A TEST PROFILE</Text>
              </Tappable>
            </View>
          ) : null}

          {error ? (
            <View style={styles.errorBox} accessibilityLiveRegion="polite">
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 18,
  },
  buddy: {
    alignSelf: 'center',
    marginVertical: 18,
  },
  heading: {
    gap: 10,
    alignItems: 'center',
  },
  title: {
    fontFamily: fonts.pixel,
    fontSize: 17,
    lineHeight: 26,
    color: colors.ink,
    textAlign: 'center',
  },
  body: {
    fontFamily: fonts.hand,
    fontSize: 22,
    lineHeight: 22,
    color: colors.ink,
    textAlign: 'center',
  },
  form: {
    gap: 10,
  },
  googleButton: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderWidth: 3,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  googleMark: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleMarkText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
  },
  buttonLabel: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    color: colors.ink,
  },
  primaryLabel: {
    color: colors.background,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 6,
  },
  dividerLine: {
    flex: 1,
    height: 2,
    backgroundColor: pixelOr('#D9CDB8', colors.shelf),
  },
  dividerText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.inkMuted,
  },
  label: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  input: {
    minHeight: 52,
    paddingHorizontal: 12,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
    fontFamily: fonts.hand,
    fontSize: 22,
    color: colors.ink,
  },
  primaryButton: {
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    // Solid ink with light text: the theme's green is red in Paper, and dark text on it was hard to read.
    backgroundColor: colors.ink,
    borderWidth: 3,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  testBox: {
    gap: 8,
    marginTop: 8,
    alignItems: 'center',
  },
  testButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 2,
    borderColor: colors.ink,
    borderStyle: 'dashed',
    backgroundColor: colors.yellow,
  },
  testButtonText: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  note: {
    fontFamily: fonts.hand,
    fontSize: 18,
    color: colors.inkMuted,
    textAlign: 'center',
  },
  sentCard: {
    gap: 12,
    padding: 16,
    alignItems: 'center',
    backgroundColor: colors.white,
    borderWidth: 3,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 4, height: 5 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  sentTitle: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    color: colors.ink,
  },
  sentBody: {
    fontFamily: fonts.hand,
    fontSize: 21,
    lineHeight: 21,
    color: colors.ink,
    textAlign: 'center',
  },
  textButton: {
    minHeight: 44,
    justifyContent: 'center',
  },
  sentActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
  },
  textButtonLabel: {
    fontFamily: fonts.hand,
    fontSize: 19,
    color: colors.ink,
    textDecorationLine: 'underline',
  },
  errorBox: {
    padding: 12,
    backgroundColor: colors.expiredBg,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  errorText: {
    fontFamily: fonts.hand,
    fontSize: 19,
    color: colors.ink,
  },
}));
