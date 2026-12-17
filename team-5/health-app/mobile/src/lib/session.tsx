import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, watchAppState, isAccountSessionRetired, subscribeAccountSessionRetirement, subscribeSupabaseClient } from './supabase';
import { errorText } from '../components/ui';

const SessionContext = createContext<{session: Session | null; ready: boolean; error: string}>({session:null,ready:false,error:''});
export const useSession = () => useContext(SessionContext);
export function SessionProvider({children}: {children: React.ReactNode}) {
 const [session,setSession]=useState<Session|null>(null);
 const [ready,setReady]=useState(!supabase);
 const [error,setError]=useState('');
 useEffect(()=>{
  if(!supabase)return;
  let active=true;
  const stopRetirement=subscribeAccountSessionRetirement(owner=>{
   if(active)setSession(current=>current?.user.id===owner?null:current);
  });
  let disconnect=()=>{};
  function connect(){
   disconnect();
   const client=supabase;if(!client)return;
   let current=true,authChanged=false;
   const {data:{subscription}}=client.auth.onAuthStateChange((event,value)=>{
   if(!active||!current||client!==supabase||(event==='INITIAL_SESSION'&&authChanged))return;
   // An old account's late event must neither revive it nor clear a new account.
   if(value&&isAccountSessionRetired(value.user.id))return;
   if(event!=='INITIAL_SESSION')authChanged=true;
   setSession(value);setReady(true);setError('');
   });
  // Initial storage reads must not undo a later sign-in, sign-out, or token refresh.
  // Keep initial errors visible until a live auth event supersedes that lookup.
   client.auth.getSession().then(({data,error:sessionError})=>{if(active&&current&&client===supabase&&!authChanged){setSession(data.session&&isAccountSessionRetired(data.session.user.id)?null:data.session);setError(sessionError?.message??'');setReady(true);}}).catch(reason=>{if(active&&current&&client===supabase&&!authChanged){setError(errorText(reason));setReady(true);}});
   const stop=watchAppState();
   disconnect=()=>{current=false;subscription.unsubscribe();stop();};
  }
  const stopClient=subscribeSupabaseClient(connect);connect();
  // Load after SessionProvider has initialized: cleanup retires stores whose hooks use this context.
  void import('./deleted-account-cleanup').then(module=>module.resumeDeletedAccountCleanup()).catch(()=>{if(active)setError('Some device data could not be checked for cleanup. Reopen Forme to retry.');});
  return()=>{active=false;stopClient();disconnect();stopRetirement();};
 },[]);
 return <SessionContext.Provider value={{session,ready,error}}>{children}</SessionContext.Provider>;
}
