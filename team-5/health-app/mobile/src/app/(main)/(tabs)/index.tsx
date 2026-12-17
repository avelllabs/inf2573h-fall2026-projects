import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import CoachScreen from '../../../features/coach/CoachScreen';
import { TabScreenFrame } from '../../../components/navigation/TabScreenFrame';
import { useI18n } from '../../../lib/i18n';

export default function ChatRoute() {
  const { t } = useI18n();
  const { focus_plan_id, draft, intent, launch } = useLocalSearchParams<{ focus_plan_id?: string; draft?: string; intent?: string; launch?: string }>();
  const initialDraft = intent === 'lighter_today'
    ? t('Today needs a smaller step. Help me adapt today’s plan to the time and energy I have. Ask what you need, then give me one small action to review.', '今天想做小一点的一步。请先了解我今天的时间和状态，再帮我调整今天的计划，给我一个可以确认的小行动。')
    : intent === 'plan_today'
      ? t('Help me choose one achievable action for today using my saved goal and preferences. Ask about any missing details before drafting my plan.', '请根据我的目标和偏好，帮我选一个今天做得到的行动。缺少的信息先问我，再起草计划。')
      : draft;
  return <TabScreenFrame><CoachScreen key={JSON.stringify([launch, focus_plan_id, intent, draft])} initialFocusPlanId={focus_plan_id} initialDraft={initialDraft} /></TabScreenFrame>;
}
