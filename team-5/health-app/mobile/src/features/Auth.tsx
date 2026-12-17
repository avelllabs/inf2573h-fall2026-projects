import {useI18n} from '../lib/i18n';
import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { Button, Field, Message } from '../components/ui';
import { typography, useThemeStyles, type AppColors } from '../theme';
import { AUTH_EMAIL_REDIRECT, type AuthReturnNotice } from '../lib/auth-links';

const confirmationCopy = {
 returned: 'Email link opened. Sign in with your email and password to continue.',
 expired: 'This email link is invalid or has expired. If you already confirmed your email, sign in. Otherwise, request a new confirmation email below.',
 error: 'This email link could not be used. Try signing in if you already confirmed your email, or request a new confirmation email below.',
};
const emailWaitMs = 60_000;

export default function Auth({confirmation=null}:{confirmation?:AuthReturnNotice|null}) {
 const auth = useThemeStyles(createAuthStyles);

 const {t}=useI18n();
 const [email,setEmail]=useState('');const [password,setPassword]=useState('');
 const [busy,setBusy]=useState<'signin'|'signup'|'resend'|null>(null);const [message,setMessage]=useState('');const [failed,setFailed]=useState(false);
 const [needsConfirmation,setNeedsConfirmation]=useState(false);const [remaining,setRemaining]=useState(0);
 const requestLock=useRef(false), mounted=useRef(true), nextEmailAt=useRef(0);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
  if(!remaining)return;
  const timer=setInterval(()=>setRemaining(Math.max(0,Math.ceil((nextEmailAt.current-Date.now())/1000))),1000);
  return()=>clearInterval(timer);
 },[remaining]);
 function startEmailWait(){nextEmailAt.current=Date.now()+emailWaitMs;setRemaining(60);}
 function showError(error:unknown){
  const code=error&&typeof error==='object'&&'code' in error?error.code:null;
  setFailed(true);
  if(code==='email_not_confirmed'){
   setNeedsConfirmation(true);setMessage('Confirm your email before signing in. Open the latest confirmation email, or request a new one below.');
  }else if(code==='invalid_credentials')setMessage('The email or password is incorrect. Check both and try again.');
  else if(code==='over_email_send_rate_limit'||code==='over_request_rate_limit'){
   startEmailWait();setMessage('Please wait before trying again. Email requests may also be limited by the service.');
  }else if(code==='weak_password')setMessage('Choose a stronger password with at least 8 characters, then try again.');
  else if(code==='email_address_invalid')setMessage('Enter a valid email address and try again.');
  else setMessage('We could not complete this request. Check your connection and try again.');
 }
 async function submit(signUp:boolean){
  if(requestLock.current||!mounted.current||(signUp&&Date.now()<nextEmailAt.current))return;
  setMessage('');setFailed(false);
  if(!/^\S+@\S+\.\S+$/.test(email.trim())){setFailed(true);setMessage('Enter a valid email address.');return;}
  if(signUp?password.length<8:!password.length){setFailed(true);setMessage(signUp?'Choose a password with at least 8 characters.':'Enter your password to sign in.');return;}
  requestLock.current=true;setBusy(signUp?'signup':'signin');
  if(signUp)startEmailWait();
  try{
   const result=signUp?await supabase!.auth.signUp({email:email.trim(),password,options:{emailRedirectTo:AUTH_EMAIL_REDIRECT}}):await supabase!.auth.signInWithPassword({email:email.trim(),password});
   if(!mounted.current)return;
   if(result.error)throw result.error;
   if(signUp&&!result.data.session){setNeedsConfirmation(true);setMessage('Check your inbox and spam folder for the confirmation email. Open its link, then return to Forme and sign in.');}
  }catch(error){if(mounted.current)showError(error);}finally{requestLock.current=false;if(mounted.current)setBusy(null);}
 }
 async function resend(){
  if(requestLock.current||!mounted.current||Date.now()<nextEmailAt.current)return;
  setMessage('');setFailed(false);
  if(!/^\S+@\S+\.\S+$/.test(email.trim())){setFailed(true);setMessage('Enter your email above to request a new confirmation email.');return;}
  requestLock.current=true;setBusy('resend');startEmailWait();
  try{
   const {error}=await supabase!.auth.resend({type:'signup',email:email.trim(),options:{emailRedirectTo:AUTH_EMAIL_REDIRECT}});
   if(!mounted.current)return;
   if(error)throw error;
   setMessage('If this email has an account awaiting confirmation, a new email has been requested. Check your inbox and spam folder, and use the latest link.');
  }catch(error){if(mounted.current)showError(error);}finally{requestLock.current=false;if(mounted.current)setBusy(null);}
 }
 return <View style={auth.layout}>
  <View style={auth.form}>
   <View style={auth.formHeading}>
    <Text accessibilityRole="header" style={auth.title}>{t('A little more\nyou.','让日常，\n更适合你。')}</Text>
    <Text style={auth.description}>{t('Sign in to your Forme.','登录你的 Forme。')}</Text>
   </View>
   {confirmation&&<Message text={confirmationCopy[confirmation]} error={confirmation!=='returned'}/>}
   <Field label={t('Email','邮箱')} value={email} onChangeText={setEmail} disabled={Boolean(busy)}/>
   <Field label={t('Password','密码')} value={password} onChangeText={setPassword} secret disabled={Boolean(busy)}/>
   <Message text={message} error={failed}/>
   <View style={auth.actions}>
    <Button title={busy==='signin'?'Signing in…':t('Sign in','登录')} onPress={()=>void submit(false)} disabled={Boolean(busy)}/>
    <Button title={busy==='signup'?'Creating account…':t('Create account','创建账户')} onPress={()=>void submit(true)} secondary disabled={Boolean(busy)||remaining>0}/>
   </View>
   {(needsConfirmation||confirmation||remaining>0)&&<View style={auth.confirmation}>
    <Text style={auth.description}>Need a new confirmation email? Check the email address above first.</Text>
    <Button title={busy==='resend'?'Requesting email…':remaining>0?`Resend available in ${remaining}s`:'Resend confirmation email'} onPress={()=>void resend()} secondary disabled={Boolean(busy)||remaining>0}/>
   </View>}
  </View>
 </View>;
}

const createAuthStyles = (colors: AppColors) => ({
 layout: { width: '100%', maxWidth: 440, alignSelf: 'center' },
 description: { color: colors.muted, fontSize: 16, lineHeight: 24 },
 form: { minWidth: 0, paddingTop: 32, paddingBottom: 24, gap: 20 },
 formHeading: { gap: 16, marginBottom: 24 },
 title: { color: colors.ink, fontFamily: typography.display, fontSize: 36, lineHeight: 43, fontWeight: '400', letterSpacing: -0.6 },
 actions: { gap: 12, marginTop: 16 },
 confirmation: { gap: 12, marginTop: 4 },
} as const);

