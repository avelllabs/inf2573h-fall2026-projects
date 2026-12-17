import React from 'react';
import { Text, View } from 'react-native';

import { EstimateText } from '@/components/nudge/EstimateText';
import { IngredientStrip, NudgeArtView } from '@/components/nudge/NudgeArt';
import { Tag } from '@/components/nudge/Tag';
import { Tappable } from '@/components/Tappable';
import { PixelButton } from '@/components/ui';
import { KIND_LABEL, type NudgeActionId, type NudgeContext, type NudgeSpec } from '@/lib/nudgeCopy';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { pixelOr, themedConst, themedStyles } from '@/theme/theme';

const CONTEXT: Record<NudgeContext, { label: string; tone: string }> = themedConst(() => ({
  home: { label: 'HOME', tone: colors.mint },
  store: { label: 'STORE', tone: colors.sky },
  recipe: { label: 'RECIPE', tone: colors.accentPink },
}));

interface Props {
  spec: NudgeSpec;
  onAction?: (id: NudgeActionId) => void;
  onPress?: () => void;
  when?: string; // "now" by default
}

// The in-app version of a nudge: the same wording and buttons as the phone notification, drawn in
// the app's own style. Tap the card to open the app at the right place; buttons do one thing each.
export function NudgeBanner({ spec, onAction, onPress, when = 'now' }: Props) {
  const ctx = CONTEXT[spec.context];
  return (
    <View style={styles.card}>
      <Tappable onPress={onPress} disabled={!onPress} scaleTo={0.99} accessibilityRole="button" accessibilityLabel={`${spec.title}. ${spec.body}`}>
        <View style={styles.top}>
          <Tag label={ctx.label} tone={ctx.tone} />
          <Text style={styles.label} numberOfLines={1}>{KIND_LABEL[spec.kind]}</Text>
          <Text style={styles.when}>{when}</Text>
        </View>
        <View style={styles.main}>
          <NudgeArtView art={spec.art} />
          <View style={styles.text}>
            <Text style={styles.title}>{spec.title}</Text>
            <EstimateText text={spec.body} style={styles.body} />
          </View>
        </View>
        {spec.strip ? <IngredientStrip ingredients={spec.strip.ingredients} dish={spec.strip.dish} /> : null}
        {spec.meter ? <Meter quarters={spec.meter} /> : null}
      </Tappable>
      {spec.actions.length ? (
        <View style={styles.actions}>
          {spec.actions.map((a) => (
            <PixelButton
              key={a.id}
              label={a.label.toUpperCase()}
              small
              tone={a.tone === 'go' ? 'go' : 'plain'}
              style={a.tone === 'store' ? { backgroundColor: colors.sky } : undefined}
              onPress={() => onAction?.(a.id)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Meter({ quarters }: { quarters: number }) {
  return (
    <View style={styles.meter} accessibilityLabel={`${quarters} of 4 left`}>
      {[0, 1, 2, 3].map((i) => <View key={i} style={[styles.seg, i < quarters && { backgroundColor: colors.ink }]} />)}
    </View>
  );
}

const styles = themedStyles(() => ({
  card: { backgroundColor: colors.paper, borderWidth: 2.5, borderColor: colors.ink, borderRadius: 14, padding: 12, gap: 10 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  label: { flex: 1, fontFamily: fonts.hand, fontSize: 18, color: colors.inkMuted },
  when: { fontFamily: fonts.hand, fontSize: 17, color: colors.inkMuted },
  main: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  text: { flex: 1, gap: 6, paddingTop: 2 },
  title: { fontFamily: fonts.pixel, fontSize: 9, lineHeight: 14, color: colors.ink },
  body: { fontFamily: fonts.hand, fontSize: 20, lineHeight: 21, color: pixelOr('#4A4A58', colors.inkMuted) },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  meter: { flexDirection: 'row', gap: 3, marginTop: 4 },
  seg: { width: 16, height: 7, borderWidth: 2, borderColor: colors.ink },
}));
