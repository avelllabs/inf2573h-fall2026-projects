export type ThemePreference = 'time' | 'system' | 'light' | 'dark';
export function isThemePreference(value: unknown): value is ThemePreference { return value === 'time' || value === 'system' || value === 'light' || value === 'dark'; }
export function localMinutes(date = new Date()) { return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60; }
export function resolveTheme(preference: ThemePreference, system?: string | null, minutes = localMinutes()): 'light' | 'dark' {
 if (preference === 'time') return minutes < 6 * 60 || minutes >= 19 * 60 ? 'dark' : 'light';
 return preference === 'system' ? system === 'dark' ? 'dark' : 'light' : preference;
}

export type TimePalette = 'night' | 'morning' | 'midday' | 'dusk';
const timeStops: readonly [number, TimePalette][] = [[0,'night'],[300,'night'],[390,'morning'],[480,'morning'],[720,'midday'],[1020,'dusk'],[1200,'night'],[1440,'night']];
/** Local wall-clock interpolation wraps across midnight; no timezone or health data is stored. */
export function timeThemeFrame(minutes: number) {
 const time = ((Number.isFinite(minutes) ? minutes : 0) % 1440 + 1440) % 1440;
 const end = timeStops.findIndex(([minute]) => minute > time);
 const [startMinute, from] = timeStops[end - 1], [endMinute, to] = timeStops[end];
 return { from, to, progress: (time - startMinute) / (endMinute - startMinute) };
}
export function mixHex(from: string, to: string, progress: number) {
 const amount = Math.max(0, Math.min(1, progress));
 return '#' + [1,3,5].map(offset => Math.round(parseInt(from.slice(offset,offset+2),16) * (1-amount) + parseInt(to.slice(offset,offset+2),16) * amount).toString(16).padStart(2,'0')).join('');
}
export function contrastRatio(a: string, b: string) {
 const luminance = (hex: string) => {
  const values = [1,3,5].map(offset => parseInt(hex.slice(offset,offset+2),16)/255).map(value => value <= 0.04045 ? value/12.92 : ((value+0.055)/1.055)**2.4);
  return values[0]*0.2126+values[1]*0.7152+values[2]*0.0722;
 };
 const first=luminance(a), second=luminance(b);
 return (Math.max(first,second)+0.05)/(Math.min(first,second)+0.05);
}
export function readableColor(preferred: string, backgrounds: string[], minimum = 4.5) {
 const score=(color: string)=>Math.min(...backgrounds.map(background=>contrastRatio(color,background)));
 if(score(preferred)>=minimum)return preferred;
 return ['#081923','#fffaf2','#000000','#ffffff'].sort((a,b)=>score(b)-score(a))[0];
}
type Storage = { getItem:(key:string)=>Promise<string|null>; setItem:(key:string,value:string)=>Promise<void> };
const KEY='form.appearance.v1';

/** Provider-local preference store. Late hydration cannot overwrite a new choice;
 * queued writes preserve tap order, and a failed latest write restores saved state. */
export function createThemePreferenceStore(storage: Storage) {
 let value: ThemePreference='time', committed:ThemePreference='time', generation=0, savedGeneration=0, failedGeneration=-1;
 let writes=Promise.resolve();
 const listeners=new Set<()=>void>();
 const publish=(next:ThemePreference)=>{if(value!==next){value=next;listeners.forEach(listener=>listener());}};
 return {
  getSnapshot:()=>value,
  subscribe:(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};},
  load:async()=>{const token=generation, savedToken=savedGeneration;try{const stored=await storage.getItem(KEY);if(savedToken===savedGeneration&&isThemePreference(stored)){committed=stored;if(token===generation||failedGeneration===generation)publish(stored);}}catch{/* Unavailable storage leaves local-time appearance usable. */}},
  setPreference:async(next:ThemePreference)=>{
   if(!isThemePreference(next))throw new Error('Unsupported appearance');
   const token=++generation;publish(next);
   const save=writes.catch(()=>{}).then(()=>storage.setItem(KEY,next));writes=save;
   try{await save;committed=next;savedGeneration++;}catch(error){if(generation===token){failedGeneration=token;publish(committed);}throw error;}
  },
 };
}
