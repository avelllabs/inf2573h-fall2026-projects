import type { StructuredPlan } from '../../../shared/coach';
import { parseLocalDate, localDate } from './journal-data';
import { isRestDayItem } from './workout-day-state';

/** Only gaps inside a bounded, explicitly dated workout plan become rest days. */
export function overviewDays(structure: StructuredPlan, kind?: 'workout' | 'meal') {
 const groups = new Map<string, { item: StructuredPlan['items'][number]; index: number }[]>();
 const restNotes = new Map<string, string[]>();
 structure.items.forEach((item,index) => { const day=item.day.trim(); if(kind==='workout'&&isRestDayItem(item)){groups.set(day,groups.get(day)??[]);restNotes.set(day,[...(restNotes.get(day)??[]),item.details]);}else groups.set(day,[...(groups.get(day)??[]),{item,index}]); });
 const groupForDay = (day: string) => ({ day, rows: groups.get(day)!, restNotes: restNotes.get(day) ?? [] });
 const keys=[...groups.keys()];
 const dated=keys.length>0&&keys.every(key=>Boolean(parseLocalDate(key)));
 if(dated) keys.sort();
 if(dated&&kind==='workout') {
  const first=parseLocalDate(keys[0])!,last=parseLocalDate(keys[keys.length-1])!;
  const span=Math.round((Date.UTC(last.getFullYear(),last.getMonth(),last.getDate())-Date.UTC(first.getFullYear(),first.getMonth(),first.getDate()))/86400000);
  if(span<=30) for(let offset=1;offset<span;offset++){const day=new Date(first);day.setDate(day.getDate()+offset);const key=localDate(day);if(!groups.has(key))groups.set(key,[]);}
  return [...groups.keys()].sort().map(groupForDay);
 }
 return keys.map(groupForDay);
}
