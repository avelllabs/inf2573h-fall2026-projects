import React, { useRef, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useI18n } from '../lib/i18n';
import { useProfile } from '../lib/profile';
import { useCoachAppearance } from '../lib/use-coach-appearance';
import { companionPalettes, companionShapes, type CompanionAppearance } from '../lib/coach-appearance';
import { useAppTheme, useThemeStyles } from '../theme';
import { Button, Card, Message } from './ui';
import { CoachAvatar } from './CoachAvatar';

export function CoachPersonalization() {
  const local = useCoachAppearance();
  return <PersonalizationEditor key={local.account ?? 'guest'} local={local}/>;
}
function PersonalizationEditor({ local }: { local: ReturnType<typeof useCoachAppearance> }) {
  const { t } = useI18n(); const { colors, styles } = useAppTheme(); const { profile, ready, error: profileError, save } = useProfile();
  const [nameDraft, setNameDraft] = useState<string | null>(null); const [draft, setDraft] = useState<CompanionAppearance | null>(null);
  const [busy, setBusy] = useState<'name' | 'appearance' | null>(null); const lock = useRef(false); const [notice, setNotice] = useState(''); const [failed, setFailed] = useState(false);
  const name = nameDraft ?? profile?.assistant_name ?? ''; const appearance = draft ?? local.appearance;
  const ui = useThemeStyles(c => ({
    preview: { alignItems: 'center', gap: 6, paddingVertical: 6 }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    choice: { flexGrow: 1, flexBasis: 70, minHeight: 74, paddingHorizontal: 9, paddingVertical: 10, alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 1, borderColor: c.line, borderRadius: 18, backgroundColor: c.surfaceContainer },
    chosen: { borderColor: c.accent, backgroundColor: c.accentContainer }, label: { color: c.ink, fontSize: 12, fontWeight: '500', textAlign: 'center' },
  } as const));
  const shapes = { pebble: t('Pebble', '小石'), sprout: t('Sprout', '新芽'), spark: t('Spark', '星芒') };
  const palettes = { mist: t('Mist', '雾蓝'), sage: t('Sage', '鼠尾草'), apricot: t('Apricot', '杏色'), lilac: t('Lilac', '丁香') };
  const appearanceChanged = appearance.shape !== local.appearance.shape || appearance.palette !== local.appearance.palette;
  async function saveName() {
    if (lock.current || !ready || profileError || !local.account) return;
    lock.current = true; setBusy('name'); setNotice(''); setFailed(false);
    try { await save({ assistant_name: name.trim() || null }); setNameDraft(null); setNotice(t('Coach name saved.', '教练名字已保存。')); }
    catch { setNotice(t('The name could not be saved. Your edit is still here.', '名字暂时无法保存，已保留你的修改。')); setFailed(true); }
    finally { lock.current = false; setBusy(null); }
  }
  async function saveAppearance() {
    if (lock.current || !local.ready || !local.account) return;
    lock.current = true; setBusy('appearance'); setNotice(''); setFailed(false);
    try { await local.save(appearance); setDraft(null); setNotice(t('Appearance saved on this device.', '外观已保存在此设备。')); }
    catch { setNotice(t('Appearance could not be saved. Your selection is kept; try again.', '外观暂时无法保存，已保留你的选择，请重试。')); setFailed(true); }
    finally { lock.current = false; setBusy(null); }
  }
  return <Card>
    <Text style={styles.title}>{t('Make your coach yours', '你的专属教练')}</Text>
    <View style={ui.preview}><CoachAvatar size={94} appearance={appearance}/><Text style={styles.title}>{name.trim() || t('Your coach', '你的教练')}</Text></View>
    <Text style={styles.label}>{t('Coach name', '教练名字')}</Text>
    <TextInput accessibilityLabel={t('Coach name', '教练名字')} placeholder={t('Your coach', '你的教练')} placeholderTextColor={colors.muted} maxLength={80} value={name} editable={ready && !profileError && !busy && Boolean(local.account)} onChangeText={setNameDraft} style={styles.input}/>
    <Button title={busy === 'name' ? t('Saving…', '保存中…') : t('Save name', '保存名字')} secondary disabled={Boolean(busy) || !ready || Boolean(profileError) || !local.account || name.trim() === (profile?.assistant_name ?? '').trim()} onPress={() => void saveName()}/>
    <Text style={styles.label}>{t('Companion shape', '伙伴形象')}</Text>
    <View style={ui.choices}>{companionShapes.map(shape => <Pressable key={shape} accessibilityRole="button" accessibilityLabel={shapes[shape]} accessibilityState={{ selected: appearance.shape === shape, disabled: Boolean(busy) || !local.ready }} {...(Platform.OS === 'web' ? { 'aria-pressed': appearance.shape === shape } : {})} aria-disabled={Boolean(busy) || !local.ready} disabled={Boolean(busy) || !local.ready} onPress={() => setDraft({ ...appearance, shape })} style={[ui.choice, appearance.shape === shape && ui.chosen]}><CoachAvatar size={46} appearance={{ ...appearance, shape }}/><Text style={ui.label}>{appearance.shape === shape ? '✓ ' : ''}{shapes[shape]}</Text></Pressable>)}</View>
    <Text style={styles.label}>{t('Palette', '配色')}</Text>
    <View style={ui.choices}>{companionPalettes.map(palette => <Pressable key={palette} accessibilityRole="button" accessibilityLabel={palettes[palette]} accessibilityState={{ selected: appearance.palette === palette, disabled: Boolean(busy) || !local.ready }} {...(Platform.OS === 'web' ? { 'aria-pressed': appearance.palette === palette } : {})} aria-disabled={Boolean(busy) || !local.ready} disabled={Boolean(busy) || !local.ready} onPress={() => setDraft({ ...appearance, palette })} style={[ui.choice, appearance.palette === palette && ui.chosen]}><CoachAvatar size={32} appearance={{ ...appearance, palette }}/><Text style={ui.label}>{appearance.palette === palette ? '✓ ' : ''}{palettes[palette]}</Text></Pressable>)}</View>
    <Text style={styles.footnote}>{t('Your name follows your account. Appearance stays on this device for this account.', '名字随账号保存，外观仅保存在此设备的当前账号中。')}</Text>
    {local.error === 'load' && <Message error text={t('Saved appearance could not load. Choose and save an appearance to try again.', '已保存的外观暂时无法加载，可以重新选择并保存。')}/>}
    <Button title={busy === 'appearance' ? t('Saving…', '保存中…') : t('Save appearance', '保存外观')} secondary disabled={Boolean(busy) || !local.ready || !local.account || (!appearanceChanged && !local.error)} onPress={() => void saveAppearance()}/>
    <Message text={notice} error={failed}/>
  </Card>;
}
