import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Tappable } from '@/components/Tappable';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles, useTheme } from '@/theme/theme';

// The email sign-in link opens <scheme>://auth-callback (fridgepal:// in this build)?code=… which lands here.
export default function AuthCallbackScreen() {
  useTheme();
  const router = useRouter();
  const { code, error_description: linkError } = useLocalSearchParams<{ code?: string; error_description?: string }>();
  const [exchangeError, setExchangeError] = useState<string | null>(null);

  useEffect(() => {
    if (linkError) return;
    if (!supabase || !code || useAuthStore.getState().session) {
      router.replace('/');
      return;
    }
    supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
      if (error) setExchangeError(error.message);
      else router.replace('/');
    });
  }, [code, linkError, router]);

  const message = linkError ?? exchangeError;

  return (
    <SafeAreaView style={styles.container}>
      {message ? (
        <View style={styles.card}>
          <Text style={styles.title}>{"THAT LINK DIDN'T WORK"}</Text>
          <Text style={styles.body}>{message}</Text>
          <Tappable style={styles.button} onPress={() => router.replace('/sign-in')} accessibilityRole="button">
            <Text style={styles.buttonLabel}>TRY AGAIN</Text>
          </Tappable>
        </View>
      ) : (
        <View style={styles.card}>
          <ActivityIndicator color={colors.ink} />
          <Text style={styles.body}>Signing you in…</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: colors.background,
  },
  card: {
    gap: 14,
    alignItems: 'center',
  },
  title: {
    fontFamily: fonts.pixel,
    fontSize: 11,
    color: colors.ink,
    textAlign: 'center',
  },
  body: {
    fontFamily: fonts.hand,
    fontSize: 21,
    color: colors.ink,
    textAlign: 'center',
  },
  button: {
    minHeight: 54,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.green,
    borderWidth: 3,
    borderColor: colors.ink,
  },
  buttonLabel: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    color: colors.ink,
  },
}));
