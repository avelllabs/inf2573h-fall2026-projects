import React,{useRef,useState} from 'react';
import {Linking,Text,View} from 'react-native';
import {MotionPressable as Pressable} from './MotionPressable';
import * as Crypto from 'expo-crypto';
import {router} from 'expo-router';
import {scaleNutrients,validLocalDate,type MealSlot} from '../../../shared/nutrition';
import {recipeStateLabel} from '../../../shared/recipes';
import type {FoodDetail} from '../lib/food-search';
import {logFoodEntry} from '../lib/nutrition-api';
import {savePlan} from '../lib/api';
import {createFoodSubmission,type FoodSubmission} from '../lib/food-submission';
import {useI18n} from '../lib/i18n';
import {useAppTheme} from '../theme';
import {Button,Card,Field,Message,errorText} from './ui';
import {NutritionFactsTable} from './NutritionFactsTable';
export const mealSlots:MealSlot[]=['breakfast','lunch','dinner','snack'];
export function FoodPortionEditor({detail,date:initialDate,slot:initialSlot,initialMode='entry',onSaved,onClose,onCopy}:{detail:FoodDetail;date:string;slot:MealSlot;initialMode?:'entry'|'plan';onSaved:()=>void;onClose:()=>void;onCopy:()=>void}){
 const {t,language}=useI18n(),{styles,colors}=useAppTheme();const facts=detail.food!,licenseUrl=detail.provenance?.licenseUrl;
 const [quantity,setQuantity]=useState(String(facts.serving.amount)),[date,setDate]=useState(initialDate),[slot,setSlot]=useState(initialSlot),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[planMode,setPlanMode]=useState(initialMode==='plan');
 const request=useRef({entry:Crypto.randomUUID(),plan:Crypto.randomUUID()});
 const intent=useRef<FoodSubmission|null>(null),saving=useRef(false);
 const [attempted,setAttempted]=useState(false),[receipt,setReceipt]=useState<{mode:'plan'|'entry';id:string}|null>(null);
 const locked=busy||attempted;
 const label=(v:MealSlot)=>t(['Breakfast','Lunch','Dinner','Snack'][mealSlots.indexOf(v)],['早餐','午餐','晚餐','加餐'][mealSlots.indexOf(v)]);
 let valid=false;try{scaleNutrients(facts,Number(quantity),facts.serving.unit);valid=/^\d+(?:\.\d{1,2})?$/.test(quantity)&&validLocalDate(date);}catch{}
 const change=(fn:(v:string)=>void)=>(v:string)=>{if(!locked)fn(v);};
 async function save(){
  if(saving.current||receipt||(!intent.current&&!valid))return;
  try{if(!intent.current)intent.current=createFoodSubmission({mode:planMode?'plan':'entry',id:planMode?request.current.plan:request.current.entry,date,slot,slotLabel:label(slot),quantity:Number(quantity),facts,note});}
  catch(e){setError(errorText(e));return;}
  const submission=intent.current;saving.current=true;setAttempted(true);setBusy(true);setError('');
  try{
   if(submission.mode==='plan')await savePlan(submission.plan);else await logFoodEntry(submission.entry);
   // Keep the confirmed result even if refreshing or navigating next fails.
   const result={mode:submission.mode,id:submission.mode==='plan'?submission.plan.id:submission.entry.id};setReceipt(result);
  }catch(e){setError(errorText(e));}finally{saving.current=false;setBusy(false);}
 }
 function viewRecord(){if((receipt?.mode??intent.current?.mode)==='plan'){const id=receipt?.id??(intent.current?.mode==='plan'?intent.current.plan.id:undefined);router.replace({pathname:'/plans',params:id?{plan_id:id}:{}});}else onSaved();}
 return <View style={{gap:14}}><Text style={styles.title}>{facts.name}</Text>{facts.brand&&<Text style={styles.body}>{facts.brand}</Text>}<Text style={styles.footnote}>{facts.state==='unspecified'?t('Preparation state was not supplied by the source.','来源未说明生熟状态。'):recipeStateLabel(facts.state,language)} · {facts.source.kind}</Text>
 {detail.warnings.map((w,i)=><Text key={i} style={styles.footnote}>{w}</Text>)}<Text selectable style={styles.footnote}>{facts.notes}</Text>
 <Card><Text style={styles.label}>{t('Your portion','你的份量')}</Text><Field label={t(`Amount · ${facts.serving.unit}`,`数量 · ${facts.serving.unit}`)} value={quantity} onChangeText={change(setQuantity)} numeric disabled={locked}/><Text style={styles.footnote}>{t(`Source basis: ${facts.serving.amount} ${facts.serving.unit}`,`来源基准：${facts.serving.amount} ${facts.serving.unit}`)}{facts.serving.household?` · ${facts.serving.household}`:''}</Text>
 {facts.serving.unit==='g'&&detail.servings.length>0&&<View style={{gap:6}}><Text style={styles.footnote}>{t('Verified portion weights','有来源的份量重量')}</Text>{detail.servings.slice(0,8).map(s=><Button key={s.id} title={`${s.label} · ${s.grams} g`} secondary disabled={locked} onPress={()=>change(setQuantity)(String(Math.round(s.grams*100)/100))}/>)}</View>}
 <Text style={styles.footnote}>{t('Use the same raw/cooked state as the source. Volume and weight are not interchangeable.','请按来源相同的生熟状态记录。体积和重量不能直接互换。')}</Text></Card>
 <NutritionFactsTable facts={facts} quantity={valid?Number(quantity):facts.serving.amount}/>
 <Text selectable style={styles.footnote}>{facts.source.reference}{facts.source.retrievedAt?` · ${facts.source.retrievedAt}`:''}</Text>{detail.provenance&&<><Text style={styles.footnote}>{detail.provenance.attribution}</Text>{typeof licenseUrl==='string'&&/^https:\/\//.test(licenseUrl)&&<Pressable accessibilityRole="link" onPress={()=>void Linking.openURL(licenseUrl)} style={{minHeight:styles.button.minHeight,justifyContent:'center'}}><Text style={{color:colors.accent}}>{t('Data source & licence','数据来源与许可')}</Text></Pressable>}</>}
 <View style={[styles.row,{flexWrap:'wrap'}]}><Button title={t('Record eaten food','记录实际摄入')} secondary={planMode} disabled={locked} onPress={()=>{if(!locked)setPlanMode(false);}}/><Button title={t('Add to meal plan','加入饮食计划')} secondary={!planMode} disabled={locked} onPress={()=>{if(!locked)setPlanMode(true);}}/></View>
 <Field label={t('Date · YYYY-MM-DD','日期 · YYYY-MM-DD')} value={date} onChangeText={change(setDate)} disabled={locked}/><View style={[styles.row,{flexWrap:'wrap'}]}>{mealSlots.map(v=><Button key={v} title={label(v)} secondary={slot!==v} disabled={locked} onPress={()=>{if(!locked)setSlot(v);}}/>)}</View>
 {!planMode&&<Field label={t('Portion note · optional','份量备注 · 可选')} value={note} onChangeText={change(setNote)} disabled={locked}/>}<Text style={styles.footnote}>{planMode?t('Creates one dated meal with this label snapshot. It does not add to today’s intake. You can edit the plan or ask your coach to adjust it.','创建一项有日期的餐食，保留这张标签，不会计入实际摄入。之后可手动编辑或请教练调整。'):t('Confirm the product, portion and nutrients before recording. Missing nutrients remain unknown.','请核对食品、份量与营养数据再记录。缺失的营养值会保持未知。')}</Text>
 <Message text={error} error/>
 {receipt?<><Text style={styles.label}>{receipt.mode==='plan'?t('Meal plan saved.','饮食计划已保存。'):t('Food recorded.','饮食已记录。')}</Text><Button title={receipt.mode==='plan'?t('View saved meal plan','查看已保存计划'):t('View food diary','查看饮食日记')} onPress={viewRecord}/></>:<>
  {attempted&&!busy&&<Text style={styles.footnote}>{t('The save could not be confirmed. This portion is locked so Retry sends the same record without creating a duplicate. Check your diary or Plans before starting another entry.','尚未确认保存结果。当前份量已锁定，重试将提交同一记录，避免重复。重新添加前请先查看饮食日记或计划。')}</Text>}
  <Button title={busy?t('Saving…','保存中…'):attempted?t('Retry same submission','重试同一提交'):planMode?t('Confirm & add meal plan','确认加入饮食计划'):t('Confirm & log food','确认记录饮食')} disabled={busy||(!attempted&&!valid)} onPress={()=>void save()}/>
  {attempted&&!busy&&<Button title={planMode?t('Check Plans','查看计划'):t('Check food diary','查看饮食日记')} secondary onPress={viewRecord}/>}</>}
 {!attempted&&<Button title={t('Create my own label from this','以此创建自己的标签')} secondary disabled={busy} onPress={onCopy}/>}<Button title={attempted?t('Back to foods · check saved records first','返回食物列表 · 请先核对已保存记录'):t('Back to foods','返回食物列表')} secondary disabled={busy} onPress={onClose}/></View>;
}
