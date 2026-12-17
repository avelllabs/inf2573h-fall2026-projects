import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { mealCatalog, mealTemplateFacts, mealTemplateRecipe } from '../../../shared/meal-catalog';
import { MotionPressable } from './MotionPressable';
import { PlanFoodImage } from './PlanFoodImage';
import { MealRecipeDetails } from './MealRecipeDetails';
import { Button, Field } from './ui';
import { nutrientAmount } from './NutritionFactsTable';
import { typography, useAppTheme, useThemeStyles, type AppColors } from '../theme';

const filters = ['All', 'Breakfast', 'Lunch & dinner', 'Snacks'] as const;
type Filter = typeof filters[number];

/** Browsing is local. Choosing a recipe prepares an editable Coach request, never a plan or intake. */
export function MealLibrary({date, disabled = false, onAskCoach}: {date: string; disabled?: boolean; onAskCoach: (draft: string) => void}) {
  const {styles} = useAppTheme(); const ui = useThemeStyles(makeStyles);
  const [query,setQuery] = useState(''), [filter,setFilter] = useState<Filter>('All'), [visible,setVisible] = useState(12), [open,setOpen] = useState<string|null>(null);
  const search = query.trim().toLocaleLowerCase('en-CA');
  const matches = mealCatalog.filter(meal => (!search || `${meal.name} ${meal.ingredients.map(item=>item.name).join(' ')}`.toLocaleLowerCase('en-CA').includes(search)) &&
    (filter==='All' || filter==='Breakfast' && meal.category==='breakfast' || filter==='Snacks' && meal.category==='snack' || filter==='Lunch & dinner' && ['lunch','dinner'].includes(meal.category)));
  return <View style={ui.root}>
    <View style={ui.heading}><Text accessibilityRole="header" style={ui.title}>The recipe library</Text><Text style={styles.footnote}>{mealCatalog.length} recipes</Text></View>
    <Text style={styles.footnote}>Measured ingredients, clear steps and nutrition per serving.</Text>
    <Field label="Search meals or ingredients" value={query} onChangeText={value=>{setQuery(value);setVisible(12);}}/>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={ui.filters}><View accessibilityRole="tablist" style={ui.filters}>{filters.map(value=><MotionPressable key={value} accessibilityRole="tab" accessibilityState={{selected:filter===value}} onPress={()=>{setFilter(value);setVisible(12);}} style={[ui.filter,filter===value&&ui.filterOn]}><Text style={[ui.filterText,filter===value&&ui.filterTextOn]}>{value}</Text></MotionPressable>)}</View></ScrollView>
    <Text style={styles.footnote} accessibilityLiveRegion="polite">{matches.length} {matches.length===1?'recipe':'recipes'}{search?' found':''}</Text>
    {matches.slice(0,visible).map(meal=>{
      const recipe=mealTemplateRecipe(meal.id,meal.slots[0],1), facts=mealTemplateFacts(recipe), expanded=open===meal.id;
      const value=(key:'kcal'|'proteinG'|'carbsG'|'fatG')=>nutrientAmount(facts?.nutrients[key]??null);
      return <View key={meal.id} style={ui.recipe}>
        <MotionPressable accessibilityRole="button" accessibilityLabel={`${meal.name}. ${value('kcal')} kilocalories per serving. View recipe.`} accessibilityState={{expanded}} onPress={()=>setOpen(expanded?null:meal.id)} style={ui.recipeButton}>
          <PlanFoodImage name={meal.name} recipe={recipe} width={80} height={80}/>
          <View style={ui.copy}><Text style={ui.recipeTitle}>{meal.name}</Text><Text style={styles.footnote}>{meal.prepMinutes} min · 1 serving</Text><Text style={ui.macros}>{facts?.nutrients.kcal!=null?Math.round(facts.nutrients.kcal):'—'} kcal · P {facts?.nutrients.proteinG!=null?nutrientAmount(Math.round(facts.nutrients.proteinG*10)/10):'—'} g</Text></View>
          <Text style={ui.toggle}>{expanded?'−':'+'}</Text>
        </MotionPressable>
        {expanded&&<View style={ui.details}>
          <Text style={styles.footnote}>Per serving · {value('kcal')} kcal · Protein {value('proteinG')} g · Carbs {value('carbsG')} g · Fat {value('fatG')} g</Text>
          {meal.allergens.length>0&&<Text style={styles.footnote}>Includes {meal.allergens.join(', ')}. Check ingredient labels.</Text>}
          <Button title="Plan this with coach" disabled={disabled} onPress={()=>onAskCoach(`Please plan ${meal.name} for ${date} (${meal.category}). Use the Forme recipe library, check my saved dietary preferences and suggest a suitable portion. Show me the plan to review.`)}/>
          <MealRecipeDetails details="" mealName={meal.name} recipe={recipe}/>
        </View>}
      </View>;
    })}
    {!matches.length&&<Text style={styles.body}>No matching recipes. Try another ingredient or meal name.</Text>}
    {visible<matches.length&&<Button title={`Show more recipes (${matches.length-visible} remaining)`} secondary onPress={()=>setVisible(count=>count+12)}/>}
    <Text style={styles.footnote}>Illustrative images. Nutrition is estimated from the listed ingredients; portions and product labels can vary.</Text>
  </View>;
}
const makeStyles=(colors:AppColors,target:number)=>StyleSheet.create({
  root:{gap:14},heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},title:{fontFamily:typography.display,fontSize:25,lineHeight:31,color:colors.ink},
  filters:{flexDirection:'row',gap:8},filter:{minHeight:target,paddingHorizontal:14,justifyContent:'center',borderRadius:22,backgroundColor:colors.soft},filterOn:{backgroundColor:colors.accentContainer},filterText:{fontSize:13,fontWeight:'600',color:colors.ink},filterTextOn:{color:colors.onAccentContainer},
  recipe:{gap:12,paddingBottom:14,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:colors.line},recipeButton:{flexDirection:'row',alignItems:'center',gap:12,minHeight:88},copy:{flex:1,minWidth:0,gap:5},recipeTitle:{fontSize:16,lineHeight:22,fontWeight:'600',color:colors.ink},macros:{fontSize:12,lineHeight:17,color:colors.muted,fontVariant:['tabular-nums']},toggle:{fontSize:22,lineHeight:28,color:colors.accent,paddingHorizontal:5},details:{gap:16,paddingTop:4}
});
