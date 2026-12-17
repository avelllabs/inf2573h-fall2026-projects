import {useI18n} from '../lib/i18n';
import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useAppTheme } from '../theme';
import { MotionPressable } from './MotionPressable';

export function Button({title,onPress,disabled=false,secondary=false}:{title:string;onPress:()=>void;disabled?:boolean;secondary?:boolean}) {
 const { colors, styles } = useAppTheme();

 return <MotionPressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} android_ripple={{color:colors.line}} style={[styles.button,secondary&&styles.secondary,disabled&&{backgroundColor:colors.soft,opacity:1}]}><Text style={[styles.buttonText,secondary&&{color:colors.ink},disabled&&{color:colors.muted}]}>{title}</Text></MotionPressable>;
}
export function Field({label,value,onChangeText,multiline=false,secret=false,numeric=false,disabled=false}:{label:string;value:string;onChangeText:(text:string)=>void;multiline?:boolean;secret?:boolean;numeric?:boolean;disabled?:boolean}) {
 const { colors, styles } = useAppTheme();
 const [focused, setFocused] = useState(false);

 return <View style={{gap:8}}><Text style={[styles.label,focused&&!disabled&&{color:colors.accent}]}>{label}</Text><TextInput accessibilityLabel={label} accessibilityState={{disabled}} value={value} onChangeText={onChangeText} editable={!disabled} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)} selectionColor={colors.accent} placeholderTextColor={colors.muted} multiline={multiline} maxLength={2000} secureTextEntry={secret} keyboardType={numeric?'decimal-pad':label==='Email'||label==='邮箱'?'email-address':'default'} autoCapitalize={secret||(label==='Email'||label==='邮箱')?'none':'sentences'} autoCorrect={!secret&&label!=='Email'&&label!=='邮箱'} style={[styles.input,focused&&!disabled&&{borderColor:colors.accent,backgroundColor:colors.card},disabled&&{color:colors.muted,backgroundColor:colors.soft},multiline&&{minHeight:140,textAlignVertical:'top'}]} /></View>;
}
export function Card({children}:{children:React.ReactNode}) {
 const { styles } = useAppTheme();
return <View style={styles.card}>{children}</View>;}
export function Message({text,error=false}:{text:string;error?:boolean}) {
 const { colors } = useAppTheme();

 const {language}=useI18n();let display=text;
 if(error&&language==='zh'&&!/[\u3400-\u9fff]/.test(text)){
  if(/password|credential/i.test(text))display='邮箱或密码不正确，请检查后重试。';
  else if(/confirm.*email|email.*confirm/i.test(text))display='请先通过邮件确认账户。';
  else if(/plan changed|plan.*changed|updated draft|conflict/i.test(text))display='计划已发生变化，请刷新或让教练重新准备草稿后再确认。';
  else if(/rate|limit|too many|quota/i.test(text))display='暂时达到使用限制，请稍后再试。';
  else if(/confirmation.*verified|cancellation.*verified|status|refresh.*draft/i.test(text))display='暂时无法确认保存或取消的结果，请刷新查看状态后再重试。';
  else if(/email.*valid|valid.*email/i.test(text))display='请输入有效的邮箱地址。';
  else if(/network|fetch|connection|response|received/i.test(text))display='连接暂时出现问题。请刷新确认最新状态，再重试同一条请求。';
  else display='暂时无法完成操作，请检查输入或刷新后重试。';
 }
 return text?<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{color:error?colors.error:colors.muted,fontSize:14,lineHeight:22}}>{display}</Text>:null;}
export const errorText=(error:unknown)=>error instanceof Error?error.message:'Something went wrong. Please try again.';


export function Page({children}: {children: React.ReactNode}) {
 const { styles } = useAppTheme();

 return <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>{children}</ScrollView>;
}
export function Brand() {
 const { styles } = useAppTheme();

 return <View style={styles.brand}><View style={{flexDirection:'row',alignItems:'center',gap:10}}><Text style={styles.wordmark}>Forme</Text></View></View>;
}
