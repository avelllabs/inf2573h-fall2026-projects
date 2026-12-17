import React from 'react';
import { Text, View } from 'react-native';
import type { StructuredPlan } from '../../../shared/coach';
import { useI18n } from '../lib/i18n';
import { prescriptionSummary } from '../lib/workout-editor';
import { PlanExerciseDetails } from './PlanExerciseDetails';
import { useAppTheme } from '../theme';
export function StructuredPlanDetails({plan}:{plan:StructuredPlan}) {
 const { styles } = useAppTheme();

 const {t,language}=useI18n();
 return <View style={{gap:12}}>
  <Text style={styles.label}>{t('Plan period','计划周期')}</Text><Text style={styles.body}>{plan.period}</Text>
  <Text style={styles.label}>{t('Time commitment','时间投入')}</Text><Text style={styles.body}>{plan.time_commitment}</Text>
  <Text style={styles.label}>{t('What to expect','合理预期')}</Text><Text style={styles.body}>{plan.expectations}</Text>
  {plan.items.map((item,index)=><View key={index} style={styles.history}><Text style={styles.label}>{item.day}{item.minutes!==null?' · '+item.minutes+' '+t('min','分钟'):''}</Text><Text style={styles.title}>{item.label}</Text>{prescriptionSummary(item,language)?<Text style={styles.label}>{prescriptionSummary(item,language)}</Text>:null}<Text style={styles.body}>{item.details}</Text><PlanExerciseDetails item={item}/></View>)}
 </View>;
}
