import React, { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useI18n } from '../lib/i18n';
import { useProfile } from '../lib/profile';
import { Button, Card, Field, Message, Page } from './ui';
import { useAppTheme } from '../theme';
import { profileTextPatch, profileTextValue } from '../lib/onboarding-profile';

export type PersonalDetail = 'assistant_name' | 'goal' | 'allergies' | 'considerations' | 'diet_preferences' | 'equipment' | 'plan_period';
export const personalDetailLabels: Record<PersonalDetail, [string, string]> = {
  assistant_name: ['Coach name', '助理名字'],
  goal: ['My goal', '我的目标'],
  allergies: ['Food allergies', '食物过敏'],
  considerations: ['Things to take care with', '需要注意的情况'],
  diet_preferences: ['Food preferences', '饮食偏好'],
  equipment: ['Equipment & space', '器械和场地'],
  plan_period: ['Preferred plan period', '偏好的计划周期'],
};
/** A separate, optional settings editor. Onboarding never requires typed answers. */
export function PersonalDetailEditor({ field, onCancel, onSaved }: { field: PersonalDetail; onCancel: () => void; onSaved: () => void }) {
 const { styles } = useAppTheme();

  const { t } = useI18n();
  const { profile, save } = useProfile();
  const [initial] = useState(() => profileTextValue(profile,field));
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const limit = field === 'assistant_name' ? 80 : 2000;
  const label = t(...personalDetailLabels[field]);
  const changed = value.trim() !== initial.trim();
  async function submit() {
    if (saving.current || !changed || value.length > limit) return;
    saving.current = true; setBusy(true); setError('');
    try {
      // Only this field changes. The provider keeps the confirmed server receipt.
      await save(profileTextPatch(profile,field,value));
      onSaved();
    } catch (error) {
      setError(error instanceof RangeError ? error.message : t('Your change could not be saved. Your text is kept here; please try again.', '修改未能保存，已保留当前文字，请重试。'));
    } finally { saving.current = false; setBusy(false); }
  }
  return <Page>
    <Text style={styles.eyebrow}>{t('OPTIONAL PERSONAL DETAILS', '可选的个性化设置')}</Text>
    <Text style={styles.heroTitle}>{label}</Text>
    <Card>
      <Text style={styles.body}>{field === 'assistant_name' ? t('Choose a name that feels right for your coach. You can change it whenever you like.', '为助理取一个你喜欢的名字，之后也可以随时修改。') : t('Add a detail that the choices did not cover. Share only what you are comfortable including; relevant details help your coach prepare suggestions.', '补充选项中没有覆盖的情况。只分享你愿意提供的信息，教练会参考相关内容准备建议。')}</Text>
      <Field label={label} value={value} onChangeText={text => { setValue(text.slice(0, limit)); setError(''); }} multiline={field !== 'assistant_name'} disabled={busy} />
      <View style={styles.row}><Text style={styles.footnote}>{t('Leave blank to remove this preference.', '留空可清除此项偏好。')}</Text><Text style={styles.footnote}>{value.length} / {limit}</Text></View>
      <Text style={styles.footnote}>{field === 'assistant_name' ? t('With no custom name, Forme uses “Your coach”.', '未设置名字时，Forme 使用“你的教练”。') : t('Saving updates this preference only. Existing plans and records are kept.', '保存仅更新这一项偏好，已有计划和记录会保留。')}</Text>
      <Message text={error} error />
      <Button title={busy ? t('Saving…', '保存中…') : t('Save change', '保存修改')} disabled={busy || !changed || value.length > limit} onPress={() => void submit()} />
      <Button title={t('Cancel', '取消')} secondary disabled={busy} onPress={onCancel} />
    </Card>
  </Page>;
}
