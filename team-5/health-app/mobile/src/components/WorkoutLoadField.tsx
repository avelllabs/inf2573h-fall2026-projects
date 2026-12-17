import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { displayLoad, storedLoad, type LoadUnit } from '../lib/workout-defaults';
import { useAppTheme } from '../theme';

/** The unit is display-only. Toggling it never rewrites or rounds the stored kilograms. */
export function WorkoutLoadField({ value, unit, onChange, disabled, label }: {
  value: string; unit: LoadUnit; onChange: (kg: string) => void; disabled: boolean; label: string;
}) {
  const { styles, colors } = useAppTheme();
  const [buffer, setBuffer] = useState<{ source: string; unit: LoadUnit; text: string } | null>(null);
  const numeric = value.trim() && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : null;
  const shown = buffer?.source === value && buffer.unit === unit ? buffer.text : value && numeric === null ? value : String(displayLoad(numeric, unit) ?? '');
  return <View style={{ gap: 6, flex: 1, minWidth: 70 }}><Text style={styles.label}>{label}</Text>
    <TextInput accessibilityLabel={label} editable={!disabled} keyboardType="decimal-pad" selectTextOnFocus value={shown} maxLength={9}
      placeholder="Not set" placeholderTextColor={colors.muted} style={styles.input} onChangeText={text => {
        const normalized = text.replace(',', '.');
        const valid = /^\d*(?:\.\d{0,2})?$/.test(normalized);
        const kg = !normalized ? '' : valid && normalized !== '.' ? String(storedLoad(Number(normalized), unit)) : 'Invalid load';
        setBuffer({ source: kg, unit, text }); onChange(kg);
      }} />
  </View>;
}
