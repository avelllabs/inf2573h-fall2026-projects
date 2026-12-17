import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CategoryPicker, CATEGORY_LABELS } from '@/components/CategoryPicker';
import { ExpiryField } from '@/components/ExpiryField';
import { PixelFoodArt } from '@/components/PixelFoodArt';
import { Tappable } from '@/components/Tappable';
import { Card, PixelButton, ScreenHeader, SectionLabel } from '@/components/ui';
import { dateAfterDays } from '@/lib/expiry';
import { QUICK_FOODS, suggestCategory } from '@/lib/foodCatalogue';
import { useFridgeStore } from '@/store/fridgeStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { FoodCategory } from '@/types/fridge';
import { themedStyles, useTheme } from '@/theme/theme';

export default function AddScreen() {
  useTheme();
  const router = useRouter();
  const addItems = useFridgeStore((s) => s.addItems);
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [category, setCategory] = useState<FoodCategory>('other');
  const [categoryPicked, setCategoryPicked] = useState(false);
  const [source, setSource] = useState<'manual' | 'quick'>('manual');
  const [expiry, setExpiry] = useState(() => dateAfterDays(5));
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<{
    name: string;
    category: FoodCategory;
  } | null>(null);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setError(null);
    try {
      const ok = await addItems([
        {
          name: trimmed,
          quantity: quantity.trim() || '1',
          category,
          expiryDate: expiry,
          source,
        },
      ]);
      if (ok) {
        setAdded({ name: trimmed, category });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else setError("Couldn't add this item. Try again.");
    } catch {
      setError("Couldn't add this item. Try again.");
    } finally {
      setSaving(false);
    }
  }

  if (added)
    return (
      <SafeAreaView
        style={[styles.container, styles.success]}
        edges={['top', 'bottom']}
      >
        <View style={styles.ring}>
          <PixelFoodArt category={added.category} name={added.name} size={70} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          ADDED!
        </Text>
        <Text style={styles.body}>{added.name}</Text>
        <PixelButton
          label="Back to my fridge"
          onPress={() => router.dismissTo('/')}
        />
        <PixelButton
          label="Add another"
          tone="plain"
          onPress={() => {
            setAdded(null);
            setSource('manual');
            setName('');
            setQuantity('1');
            setCategory('other');
            setCategoryPicked(false);
            setExpiry(dateAfterDays(5));
          }}
        />
      </SafeAreaView>
    );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <ScreenHeader back title="Add manually" />
          <View style={styles.field}>
            <SectionLabel>Food name</SectionLabel>
            <TextInput
              value={name}
              onChangeText={(value) => {
                setName(value);
                setSource('manual');
                if (!categoryPicked) setCategory(suggestCategory(value));
              }}
              style={styles.input}
              maxLength={80}
              accessibilityLabel="Food name"
              editable={!saving}
            />
          </View>
          <View style={styles.field}>
            <SectionLabel>Quantity</SectionLabel>
            <TextInput
              value={quantity}
              onChangeText={setQuantity}
              style={styles.input}
              accessibilityLabel="Quantity"
              maxLength={80}
              editable={!saving}
            />
          </View>
          <View style={styles.field}>
            <SectionLabel>Category</SectionLabel>
            <Tappable
              disabled={saving}
              style={styles.type}
              onPress={() => setPicking(true)}
              accessibilityRole="button"
              accessibilityLabel={`Category: ${CATEGORY_LABELS[category]}. Change category`}
            >
              <PixelFoodArt category={category} name={name} size={28} />
              <Text style={[styles.body, styles.flex]}>
                {CATEGORY_LABELS[category]}
              </Text>
              <Text style={styles.body}>▾</Text>
            </Tappable>
          </View>
          <Card tone={colors.sky} shadow="none">
            <ExpiryField
              value={expiry}
              onChange={setExpiry}
              disabled={saving}
            />
          </Card>
          {error ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          {name.trim() || saving ? (
            <PixelButton
              label="Add item"
              disabled={!name.trim() || saving}
              loading={saving}
              onPress={save}
            />
          ) : null}
          <SectionLabel>Quick picks</SectionLabel>
          <View style={styles.grid}>
            {QUICK_FOODS.map((food) => (
              <Tappable
                key={food.name}
                disabled={saving}
                onPress={() => {
                  setName(food.name);
                  setSource('quick');
                  setCategory(food.category);
                  setCategoryPicked(false);
                  Haptics.selectionAsync();
                }}
                style={styles.quick}
                accessibilityRole="button"
                accessibilityLabel={`Quick pick ${food.name}`}
              >
                <PixelFoodArt
                  category={food.category}
                  name={food.name}
                  size={30}
                />
                <Text style={styles.quickName}>{food.name}</Text>
              </Tappable>
            ))}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <CategoryPicker
        visible={picking}
        itemName={name}
        value={category}
        onPick={(value) => {
          setCategory(value);
          setCategoryPicked(true);
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  container: { flex: 1, backgroundColor: 'transparent' },
  scroll: { padding: 17, gap: 16, paddingBottom: 36 },
  field: { gap: 8 },
  flex: { flex: 1 },
  input: {
    minHeight: 50,
    paddingHorizontal: 12,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.white,
    fontFamily: fonts.hand,
    fontSize: 24,
    color: colors.ink,
  },
  type: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.white,
  },
  body: { fontFamily: fonts.hand, fontSize: 25, color: colors.ink },
  error: { fontFamily: fonts.hand, fontSize: 21, color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quick: {
    width: '23%',
    minHeight: 78,
    padding: 6,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  quickName: { fontFamily: fonts.hand, fontSize: 18, color: colors.ink },
  success: { justifyContent: 'center', padding: 28, gap: 22 },
  ring: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    width: 130,
    height: 130,
    borderRadius: 65,
    borderWidth: 3,
    borderColor: colors.ink,
    backgroundColor: colors.mint,
  },
  title: {
    fontFamily: fonts.pixel,
    fontSize: 20,
    textAlign: 'center',
    color: colors.ink,
  },
}));
