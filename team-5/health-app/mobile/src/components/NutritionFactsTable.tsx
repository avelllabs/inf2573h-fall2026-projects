import React from 'react';
import {Linking,StyleSheet,Text,View} from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import {CANADIAN_DAILY_VALUES,CANADIAN_DV_SOURCE,scaleNutrients,type NutritionFacts,type NutrientKey} from '../../../shared/nutrition';
import {useI18n} from '../lib/i18n';
export function nutrientAmount(value:number|null){return value===null?'—':value>0&&value<0.01?'<0.01':String(Math.round(value*100)/100);}
export function NutritionFactsTable({facts,quantity=facts.serving.amount}:{facts:NutritionFacts;quantity?:number}){
 const {t}=useI18n();const n=quantity===facts.serving.amount?facts.nutrients:scaleNutrients(facts,quantity,facts.serving.unit);
 const row=(key:NutrientKey,en:string,zh:string,unit:string,dv?:number,indent=false)=> <View key={key} style={s.row}><Text style={[s.amount,indent&&s.indent]}>{t(en,zh)} <Text style={s.number}>{nutrientAmount(n[key])} {unit}</Text></Text>{dv!==undefined&&<Text style={s.dv}>{n[key]===null?'—':`${Math.round(n[key]!/dv*100)}%`}</Text>}</View>;
 const saturated=n.saturatedFatG===null||n.transFatG===null?null:n.saturatedFatG+n.transFatG;
 return <View style={s.table} accessibilityLabel={t('Canadian-format nutrition information','加拿大格式营养信息')}>
  <Text style={s.title}>Nutrition Facts</Text><Text style={s.subtitle}>Valeur nutritive</Text>
  <Text style={s.caption}>{t('Per','每')} {quantity} {facts.serving.unit==='serving'?t('label servings','标签份'):facts.serving.unit}{facts.serving.household?` · ${t('Reference serving','参考份量')}: ${facts.serving.household}`:''}</Text>
  <View style={s.thick}/><View style={s.row}><Text style={s.calories}>{t('Calories','热量')} {nutrientAmount(n.kcal)}</Text><Text style={s.caption}>kcal</Text></View>
  <Text style={s.percent}>{t('% Daily Value*','每日参考值百分比*')}</Text>
  {row('fatG','Fat','脂肪','g',CANADIAN_DAILY_VALUES.fatG)}
  <View style={s.row}><View style={{flex:1}}><Text style={[s.amount,s.indent]}>{t('Saturated','饱和脂肪')} {nutrientAmount(n.saturatedFatG)} g</Text><Text style={[s.amount,s.indent]}>+ {t('Trans','反式脂肪')} {nutrientAmount(n.transFatG)} g</Text></View><Text style={s.dv}>{saturated===null?'—':`${Math.round(saturated/CANADIAN_DAILY_VALUES.saturatedAndTransFatG*100)}%`}</Text></View>
  {row('carbsG','Carbohydrate','碳水化合物','g')}{row('fibreG','Fibre','膳食纤维','g',CANADIAN_DAILY_VALUES.fibreG,true)}{row('sugarsG','Sugars','糖','g',CANADIAN_DAILY_VALUES.sugarsG,true)}{row('proteinG','Protein','蛋白质','g')}{row('cholesterolMg','Cholesterol','胆固醇','mg')}{row('sodiumMg','Sodium','钠','mg',CANADIAN_DAILY_VALUES.sodiumMg)}
  <View style={s.thick}/>{row('potassiumMg','Potassium','钾','mg',CANADIAN_DAILY_VALUES.potassiumMg)}{row('calciumMg','Calcium','钙','mg',CANADIAN_DAILY_VALUES.calciumMg)}{row('ironMg','Iron','铁','mg',CANADIAN_DAILY_VALUES.ironMg)}
  <Text style={s.caption}>{t('* 5% or less is a little; 15% or more is a lot. Label reference for adults and children 4+. These are not your personal targets. — = unavailable.','* 5% 或以下为少，15% 或以上为多。采用成人及 4 岁以上儿童标签参考值，与个人目标不同。— 表示未提供。')}</Text>
  <Text style={s.caption}>{t('Amounts retain source precision; this is an information panel, not a certified retail label.','数值保留来源精度；此处是营养信息面板，不是经认证的商品标签。')}</Text>
  <Pressable accessibilityRole="link" onPress={()=>void Linking.openURL(CANADIAN_DV_SOURCE)} style={{minHeight:48,justifyContent:'center'}}><Text style={[s.caption,{textDecorationLine:'underline'}]}>{t('Health Canada · reference values','加拿大卫生部 · 参考值')}</Text></Pressable>
 </View>;
}
const s=StyleSheet.create({table:{backgroundColor:'#fff',borderColor:'#151515',borderWidth:1.5,padding:12,borderRadius:4,gap:3},title:{color:'#111',fontWeight:'900',fontSize:25},subtitle:{color:'#111',fontWeight:'700',fontSize:18},row:{flexDirection:'row',alignItems:'center',gap:8,borderBottomColor:'#333',borderBottomWidth:0.5,paddingVertical:4},amount:{color:'#111',fontSize:14,flex:1},number:{fontWeight:'600'},dv:{color:'#111',fontSize:14,fontWeight:'700',minWidth:42,textAlign:'right'},indent:{paddingLeft:12},thick:{height:5,backgroundColor:'#111',marginVertical:3},caption:{color:'#333',fontSize:12,lineHeight:18},calories:{color:'#111',fontSize:21,fontWeight:'800',flex:1},percent:{color:'#111',fontSize:12,fontWeight:'700',textAlign:'right'}});
