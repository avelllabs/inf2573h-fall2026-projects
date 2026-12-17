import {clearDraft} from './onboarding-draft';
import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {loadProfile,saveProfile,type WellnessProfile,type ProfileInput} from './wellness';
import {useSession} from './session';
type State={profile:WellnessProfile|null;ready:boolean;error:string;refresh:()=>Promise<void>;save:(patch:ProfileInput)=>Promise<void>};
const Context=createContext<State>({profile:null,ready:false,error:'',refresh:async()=>{},save:async()=>{}});
export const useProfile=()=>useContext(Context);
export function ProfileProvider({children}:{children:React.ReactNode}){const {session}=useSession();return <OwnedProfile key={session?.user.id??'guest'} uid={session?.user.id}>{children}</OwnedProfile>;}
function OwnedProfile({children,uid}:{children:React.ReactNode;uid?:string}){
 const [profile,setProfile]=useState<WellnessProfile|null>(null);const [ready,setReady]=useState(!uid);const [error,setError]=useState('');
 const active=useRef(true);const sequence=useRef(0);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 useEffect(()=>{if(!uid)return;let current=true;const token=++sequence.current;loadProfile().then(value=>{if(current&&token===sequence.current){setProfile(value);setReady(true);setError('');if(value?.onboarding_completed_at)void clearDraft().catch(()=>{});}}).catch(()=>{if(current&&token===sequence.current){setError('profile_load_failed');setReady(true);}});return()=>{current=false;};},[uid]);
 async function refresh(){if(!uid)return;const token=++sequence.current;try{const value=await loadProfile();if(active.current&&token===sequence.current){setProfile(value);setReady(true);setError('');}}catch{if(active.current&&token===sequence.current){setError('profile_load_failed');setReady(true);}}}
 async function save(patch:ProfileInput){if(!uid)throw new Error('Sign in to save your preferences.');const token=++sequence.current;const value=await saveProfile(patch);if(active.current&&token===sequence.current){setProfile(value);setReady(true);setError('');}}
 return <Context.Provider value={{profile,ready,error,refresh,save}}>{children}</Context.Provider>;
}
