import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Tappable } from '@/components/Tappable';
import { PixelButton, ScreenHeader, SectionLabel, Toggle } from '@/components/ui';
import { storeSearchMessage, useStoreSearch } from '@/hooks/useStoreSearch';
import { formatDistance, MAX_STORES, toggleStore, type GroceryStore, type NearbyStore } from '@/lib/groceryStores';
import { shoppingModeOn } from '@/lib/shoppingMode';
import { getStorePermission, openLocationSettings, requestAlwaysLocation, type StorePermission } from '@/lib/storeGeofence';
import { useSettingsStore } from '@/store/settingsStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles, useTheme } from '@/theme/theme';

// Settings > Grocery stores. The stores picked in onboarding, the switch that turns shopping mode on when
// you arrive at one, and the manual shopping mode switch.
export default function StoresScreen() {
  useTheme();
  const stores = useSettingsStore((s) => s.groceryStores);
  const setStores = useSettingsStore((s) => s.setGroceryStores);
  const autoOn = useSettingsStore((s) => s.storeAutoOn);
  const setAutoOn = useSettingsStore((s) => s.setStoreAutoOn);
  const shopping = useSettingsStore((s) => s.shoppingMode);
  const setShoppingMode = useSettingsStore((s) => s.setShoppingMode);
  const permission = useStorePermission();
  const search = useStoreSearch();
  const [place, setPlace] = useState('');
  const [full, setFull] = useState(false);

  const on = shoppingModeOn(shopping);
  const atStore = on && shopping.source === 'location' ? stores.find((s) => s.id === shopping.storeId)?.name : undefined;
  const picked = new Set(stores.map((s) => s.id));
  const message = storeSearchMessage(search.status);

  async function allowAlways() {
    // iOS only shows its prompt once; after that the choice lives in the Settings app.
    const before = permission.value;
    if (before === 'always') return;
    const next = await requestAlwaysLocation();
    permission.set(next);
    // Nothing changed, so iOS didn't show a prompt: the Settings app is the only way.
    if (next !== 'always' && next === before) openLocationSettings();
  }

  async function pick(store: GroceryStore) {
    const next = toggleStore(stores, store);
    setFull(next === null);
    if (!next) return;
    setStores(next);
    // The first store added here is the moment to ask for "Always".
    if (stores.length === 0 && next.length > 0 && permission.value !== 'always') await allowAlways();
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <ScreenHeader back eyebrow="Settings" title="Grocery stores" />

        <View style={styles.group}>
          <Toggle
            value={on}
            onValueChange={setShoppingMode}
            label="Shopping mode"
            sub={atStore ? `On at ${atStore}. Turns off when you leave.` : on ? 'On. Turns off by itself after 3 hours.' : 'Turn it on by hand any time you’re at the store.'}
          />
          {Platform.OS === 'web' ? null : <>
          <View style={styles.divider} />
          <Toggle
            value={autoOn}
            onValueChange={setAutoOn}
            label="Turn on at my stores"
            sub="Shopping mode turns on when you arrive at a store below and off when you leave."
          />
          </>}
        </View>

        {Platform.OS !== 'web' && autoOn && stores.length > 0 && permission.value !== null && permission.value !== 'always' ? (
          <View style={styles.warning} accessibilityRole="alert">
            <Text style={styles.notice}>
              {permission.value === 'whileUsing'
                ? 'Location is set to “While Using”, so shopping mode can’t turn on while FridgePal is closed. Change it to “Always”.'
                : 'Location is off for FridgePal, so shopping mode can’t turn on at your stores.'}
            </Text>
            <PixelButton label={permission.value === 'undetermined' ? 'Allow location' : 'Open Settings'} tone="plain" small onPress={() => void allowAlways()} />
          </View>
        ) : null}

        {Platform.OS === 'web' ? <Text style={styles.notice}>Turning on by itself at your stores needs the FridgePal iPhone app.</Text> : <>
        <SectionLabel>Your stores</SectionLabel>
        {stores.length === 0 ? (
          <Text style={styles.notice}>No stores yet. Add the ones you shop at below.</Text>
        ) : (
          <View style={styles.group}>
            {stores.map((s, i) => (
              <React.Fragment key={s.id}>
                {i > 0 ? <View style={styles.divider} /> : null}
                <View style={styles.storeRow}>
                  <View style={styles.flex}>
                    <Text style={styles.storeName}>{s.name}</Text>
                    {s.address ? <Text style={styles.storeSub}>{s.address}</Text> : null}
                  </View>
                  <Tappable onPress={() => setStores(stores.filter((x) => x.id !== s.id))} accessibilityRole="button" accessibilityLabel={`Remove ${s.name}`} style={styles.remove}>
                    <Text style={styles.removeText}>Remove</Text>
                  </Tappable>
                </View>
              </React.Fragment>
            ))}
          </View>
        )}

        <SectionLabel>Add stores</SectionLabel>
        <PixelButton label={search.near === 'you' ? 'Search near me again' : 'Find stores near me'} tone="plain" small loading={search.status === 'searching'} onPress={() => void search.searchNearMe()} />
        <View style={styles.placeRow}>
          <TextInput
            value={place}
            onChangeText={setPlace}
            placeholder="Or an address or postal code"
            placeholderTextColor={colors.inkMuted}
            style={styles.placeInput}
            returnKeyType="search"
            autoCorrect={false}
            onSubmitEditing={() => void search.searchNear(place)}
            accessibilityLabel="Search for stores near an address or postal code"
          />
          <Tappable onPress={() => void search.searchNear(place)} disabled={!place.trim()} accessibilityRole="button" style={styles.placeGo}>
            <Text style={styles.storeName}>Search</Text>
          </Tappable>
        </View>
        {search.status === 'searching' ? <ActivityIndicator color={colors.ink} /> : null}
        {message ? <Text style={styles.notice}>{message}</Text> : null}
        {search.status === 'ready' && search.results.length === 0 ? <Text style={styles.notice}>No grocery stores found within 5 km.</Text> : null}
        {search.results.length > 0 ? (
          <View style={styles.group}>
            {search.results.map((s: NearbyStore, i) => {
              const added = picked.has(s.id);
              return (
                <React.Fragment key={s.id}>
                  {i > 0 ? <View style={styles.divider} /> : null}
                  <Tappable onPress={() => void pick(s)} accessibilityRole="checkbox" accessibilityState={{ checked: added }} style={styles.storeRow} scaleTo={0.99}>
                    <View style={styles.flex}>
                      <Text style={styles.storeName}>{s.name}</Text>
                      <Text style={styles.storeSub}>{[s.address, formatDistance(s.distance)].filter(Boolean).join(' · ')}</Text>
                    </View>
                    <Text style={[styles.addText, added && styles.added]}>{added ? '✓ Added' : '+ Add'}</Text>
                  </Tappable>
                </React.Fragment>
              );
            })}
          </View>
        ) : null}
        {full ? <Text style={styles.notice}>You can keep up to {MAX_STORES} stores. Remove one to add another.</Text> : null}
        <Text style={styles.small}>Store search uses {Platform.OS === 'ios' ? 'Apple Maps' : 'OpenStreetMap'}. Your stores and location stay on this phone.</Text>
        </>}
      </ScrollView>
    </SafeAreaView>
  );
}

// Location access, re-read whenever the app comes back from the Settings app.
function useStorePermission() {
  const [value, setValue] = useState<StorePermission | null>(null);
  const refresh = useCallback(() => void getStorePermission().then(setValue), []);
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => sub.remove();
  }, [refresh]);
  return { value, set: setValue };
}

const styles = themedStyles(() => ({
  container: { flex: 1, backgroundColor: 'transparent' },
  scroll: { padding: 17, gap: 12, paddingBottom: 40 },
  flex: { flex: 1 },
  group: { backgroundColor: colors.white, borderWidth: 2, borderColor: colors.ink },
  divider: { height: 2, backgroundColor: colors.shelf },
  notice: { fontFamily: fonts.hand, fontSize: 18, color: colors.ink },
  small: { fontFamily: fonts.hand, fontSize: 16, color: colors.inkMuted },
  warning: { gap: 8, padding: 12, backgroundColor: colors.expiredBg, borderWidth: 2, borderColor: colors.ink },
  storeRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  storeName: { fontFamily: fonts.hand, fontSize: 20, color: colors.ink },
  storeSub: { fontFamily: fonts.hand, fontSize: 16, color: colors.inkMuted },
  remove: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 8 },
  removeText: { fontFamily: fonts.hand, fontSize: 17, color: colors.inkMuted, textDecorationLine: 'underline' },
  addText: { fontFamily: fonts.hand, fontSize: 18, color: colors.ink },
  added: { color: colors.inkMuted },
  placeRow: { flexDirection: 'row', backgroundColor: colors.white, borderWidth: 2, borderColor: colors.ink },
  placeInput: { flex: 1, minHeight: 46, paddingHorizontal: 12, fontFamily: fonts.hand, fontSize: 19, color: colors.ink },
  placeGo: { justifyContent: 'center', paddingHorizontal: 14, borderLeftWidth: 2, borderLeftColor: colors.ink },
}));
