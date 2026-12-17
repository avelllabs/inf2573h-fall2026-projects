import React from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { useI18n } from '../../lib/i18n';
import { useAppTheme } from '../../theme';

/** UIKit selects the current system material, symbols, accessibility and scroll-edge treatment.
 * Order matches every platform: Today · Meals · ForMe · Train · Me. */
export default function TabLayout() {
 const { colors } = useAppTheme();

  const { t } = useI18n();
  return <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.paper }}>

    <View style={{ flex: 1 }}>
      <NativeTabs minimizeBehavior="never" backBehavior="history">
        <NativeTabs.Trigger name="today" disablePopToTop disableScrollToTop testID="native-tab-today">
          <NativeTabs.Trigger.Icon sf="calendar" /><NativeTabs.Trigger.Label>{t('Today', '今天')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="meals" disablePopToTop disableScrollToTop testID="native-tab-meals">
          <NativeTabs.Trigger.Icon sf="fork.knife" /><NativeTabs.Trigger.Label>{t('Meals', '饮食')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="index" disablePopToTop disableScrollToTop disableAutomaticContentInsets testID="native-tab-coach">
          <NativeTabs.Trigger.Icon src={require('../../../assets/forme/form-mark.png')} renderingMode="template" /><NativeTabs.Trigger.Label>ForMe</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="train" disablePopToTop disableScrollToTop testID="native-tab-train">
          <NativeTabs.Trigger.Icon sf="dumbbell" /><NativeTabs.Trigger.Label>{t('Train', '训练')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="me" disablePopToTop disableScrollToTop testID="native-tab-me">
          <NativeTabs.Trigger.Icon sf={{ default: 'person', selected: 'person.fill' }} /><NativeTabs.Trigger.Label>{t('Me', '我')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    </View>
  </SafeAreaView>;
}
