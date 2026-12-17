import React, { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Switch, Text, View } from 'react-native';
import { useSession } from '../lib/session';
import { getReminderStatus, loadReminderSettings, onReminderStatus, registerPushDevice, remindersSupported, requestReminderPermission, resumeReminderWork, saveReminderSettings, sendReminderTest, syncLocalReminders } from '../lib/notifications';
import { formatReminderTime, REMINDER_TIMES, type ReminderSettings } from '../lib/reminder-schedule';
import { useAppTheme } from '../theme';
import { MotionPressable } from './MotionPressable';
import { Button, Message, errorText } from './ui';
import { WheelPicker } from './WheelPicker';

type Slot = 'checkIn'|'workout';
/** Settings show confirmed choices after a failure, with explicit retry and delivery status. */
export function ReminderPreferences(){
  const {session}=useSession(),account=session?.user.id??'';
  return <AccountReminderPreferences key={account} account={account}/>;
}
function AccountReminderPreferences({account}:{account:string}){
  const {colors,styles}=useAppTheme();
  const [settings,setSettings]=useState<ReminderSettings|null>(null),[open,setOpen]=useState<Slot|null>(null);
  const [error,setError]=useState(''),[blocked,setBlocked]=useState(false),[busy,setBusy]=useState(false);
  const [delivery,setDelivery]=useState(()=>getReminderStatus(account));
  const [retry,setRetry]=useState<ReminderSettings|null>(null);
  const operation=useRef(false),mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    let active=true;
    const update=()=>{if(active)setDelivery(getReminderStatus(account));};
    const off=onReminderStatus(update);
    // A sync may finish between render and effect subscription. Read again once
    // subscribed; unchanged snapshots preserve React's state bailout.
    update();
    if(account)void loadReminderSettings(account).then(value=>{if(active)setSettings(value);}).catch(()=>{if(active)setError('Reminder settings could not load. Retry before changing them.');});
    return()=>{active=false;off();};
  },[account]);
  const current=()=>mounted.current;
  async function persist(next:ReminderSettings){
    const previous=settings;setSettings(next);setRetry(null);setError('');
    try{await saveReminderSettings(account,next);}
    catch(failure){if(current()){setSettings(previous);setRetry(next);setError(errorText(failure));}}
  }
  async function apply(next:ReminderSettings){
    if(operation.current)return;operation.current=true;setBusy(true);
    try{await persist(next);}finally{operation.current=false;if(current())setBusy(false);}
  }
  async function turnOn(){
    if(operation.current||!settings)return;operation.current=true;setBusy(true);setBlocked(false);setError('');
    try{
      const result=await requestReminderPermission();if(!current())return;
      if(result==='granted')await persist({...settings,enabled:true});
      else if(result==='blocked')setBlocked(true);
      else setError('Notifications were not allowed. You can turn them on any time.');
    }catch(failure){if(current())setError(errorText(failure));}
    finally{operation.current=false;if(current())setBusy(false);}
  }
  async function refresh(){
    if(operation.current)return;operation.current=true;setBusy(true);setError('');
    try{const saved=await loadReminderSettings(account);if(!current())return;setSettings(saved);resumeReminderWork(account);const results=await Promise.allSettled([syncLocalReminders(account),registerPushDevice(account)]);const failure=results.find(result=>result.status==='rejected');if(failure?.status==='rejected')throw failure.reason;}
    catch(failure){if(current())setError(errorText(failure));}
    finally{operation.current=false;if(current())setBusy(false);}
  }
  async function testThisPhone(){
    if(operation.current)return;operation.current=true;setBusy(true);setError('');
    try{await sendReminderTest(account);}catch(failure){if(current())setError(errorText(failure));}
    finally{operation.current=false;if(current())setBusy(false);}
  }
  if(!remindersSupported)return <Text style={styles.footnote}>Reminders are available in the iPhone and Android apps.</Text>;
  if(!settings||!account)return <View style={{gap:8}}><Text style={styles.footnote}>{error||'Loading reminder preferences…'}</Text>{error&&<Button title="Retry loading reminders" secondary disabled={busy} onPress={()=>void refresh()}/>}</View>;
  const feedback=<><Message text={error} error/>{retry&&<Button title="Retry change" secondary disabled={busy} onPress={()=>void apply(retry)}/>}</>;
  if(!settings.enabled)return <View style={{gap:12}}>
    <Text style={styles.footnote}>Choose gentle check-ins and training reminders. Notifications keep health details off your lock screen. Weekly recaps also need a confirmed push connection.</Text>
    <Button title={busy?'Setting up…':'Turn on reminders'} disabled={busy} onPress={()=>void turnOn()}/>
    {blocked&&<><Message text="Notifications are turned off for Forme in system settings." error/><Button title="Open settings" secondary disabled={busy} onPress={()=>void Linking.openSettings()}/></>}
    {feedback}
  </View>;
  return <View style={{gap:4}}>
    <View style={{gap:6,paddingBottom:12}}>
      <Text style={styles.label}>{delivery.local==='checking'?'Checking this phone…':delivery.local==='ready'?'On this device · Scheduled':delivery.local==='permission'?'On this device · Permission needed':'On this device · Not confirmed'}</Text>
      {delivery.local==='ready'&&typeof delivery.scheduledCount==='number'&&<Text style={styles.footnote}>{delivery.scheduledCount} upcoming reminders{delivery.nextReminderAt?` · Next ${new Date(delivery.nextReminderAt).toLocaleString('en-CA',{weekday:'short',hour:'numeric',minute:'2-digit'})}`:''}</Text>}
      <Text style={styles.footnote}>{delivery.push==='checking'?'Verifying server connection…':delivery.push==='ready'?'Server reminders · Device verified':delivery.push==='off'?'Server reminders · Off':'Server reminders · Not connected'}</Text>
      {delivery.push==='ready'&&delivery.confirmedAt&&<Text style={styles.footnote}>Verified {new Date(delivery.confirmedAt).toLocaleTimeString('en-CA',{hour:'numeric',minute:'2-digit'})}. Send a test to check arrival on this phone.</Text>}
      {!!delivery.message&&<Message text={delivery.message} error={delivery.local==='error'||delivery.push==='error'}/>}
      <Button title="Refresh reminder status" secondary disabled={busy} onPress={()=>void refresh()}/>
      {delivery.push==='ready'&&<Button title={delivery.test==='sending'?'Sending test…':'Send test notification'} secondary disabled={busy||delivery.test==='sending'} onPress={()=>void testThisPhone()}/>}
      {!!delivery.testMessage&&<View accessibilityLiveRegion="polite"><Message text={delivery.testMessage} error={delivery.test==='failed'||delivery.test==='unknown'}/></View>}
      {delivery.local==='permission'&&<Button title="Open settings" secondary onPress={()=>void Linking.openSettings()}/>}
    </View>
    <ReminderRow label="Daily check-in" value={settings.checkIn.on} busy={busy} onChange={on=>void apply({...settings,checkIn:{...settings.checkIn,on}})} hint="Skipped when you have checked in for that UTC reward day."/>
    {settings.checkIn.on&&<ReminderTime slot="checkIn" minutes={settings.checkIn.minutes} open={open==='checkIn'} busy={busy} onToggle={()=>setOpen(open==='checkIn'?null:'checkIn')} onChange={minutes=>void apply({...settings,checkIn:{...settings.checkIn,minutes}})}/>}
    <ReminderRow label="Training days" value={settings.workout.on} busy={busy} onChange={on=>void apply({...settings,workout:{...settings.workout,on}})} hint="Only for planned sessions still to do; done and skipped sessions stay quiet."/>
    {settings.workout.on&&<ReminderTime slot="workout" minutes={settings.workout.minutes} open={open==='workout'} busy={busy} onToggle={()=>setOpen(open==='workout'?null:'workout')} onChange={minutes=>void apply({...settings,workout:{...settings.workout,minutes}})}/>}
    <ReminderRow label="Come-back nudge" value={settings.comeback} busy={busy} onChange={comeback=>void apply({...settings,comeback})} hint="On this device after two quiet days; a later nudge needs a push connection."/>
    <ReminderRow label="Weekly recap" value={settings.weeklyRecap} busy={busy} onChange={weeklyRecap=>void apply({...settings,weeklyRecap})} hint="Sunday evening when push is connected."/>
    <MotionPressable accessibilityRole="button" disabled={busy} accessibilityState={{disabled:busy}} onPress={()=>void apply({...settings,enabled:false})} style={local.off}><Text style={[styles.label,{color:colors.muted}]}>Turn off all reminders</Text></MotionPressable>
    {feedback}
  </View>;
}
function ReminderRow({label,value,busy,onChange,hint}:{label:string;value:boolean;busy:boolean;onChange:(on:boolean)=>void;hint:string}){
  const {colors,styles}=useAppTheme();
  return <View style={local.row}><View style={{flex:1,minWidth:0,gap:2}}><Text style={styles.label}>{label}</Text><Text style={styles.footnote}>{hint}</Text></View><Switch accessibilityLabel={label} disabled={busy} value={value} onValueChange={onChange} trackColor={{true:colors.accent,false:colors.line}}/></View>;
}
function ReminderTime({slot,minutes,open,busy,onToggle,onChange}:{slot:Slot;minutes:number;open:boolean;busy:boolean;onToggle:()=>void;onChange:(minutes:number)=>void}){
  const {colors,styles}=useAppTheme();
  return <><MotionPressable accessibilityRole="button" accessibilityLabel={`Change ${slot==='checkIn'?'check-in':'training day'} reminder time`} accessibilityState={{expanded:open,disabled:busy}} disabled={busy} onPress={onToggle} style={local.time}><Text style={[styles.label,{color:colors.muted}]}>Time</Text><Text style={[styles.label,{color:colors.accent}]}>{formatReminderTime(minutes)}</Text></MotionPressable>{open&&<View style={{alignItems:'center'}}><WheelPicker label="Reminder time" disabled={busy} values={REMINDER_TIMES} value={minutes} format={formatReminderTime} width={160} onChange={onChange}/></View>}</>;
}
const local=StyleSheet.create({row:{minHeight:56,flexDirection:'row',alignItems:'center',gap:16},time:{minHeight:48,flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingLeft:12},off:{minHeight:48,justifyContent:'center'}});
