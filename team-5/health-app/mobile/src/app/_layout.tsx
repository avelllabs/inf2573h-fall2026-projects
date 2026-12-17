import React, {useEffect,useState} from 'react';
import {ActivityIndicator,Platform,Text} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {Stack,useSegments} from 'expo-router';
import {StatusBar} from 'expo-status-bar';
import {NavigationBar} from 'expo-navigation-bar';
import {SessionProvider,useSession} from '../lib/session';
import {I18nProvider,useI18n} from '../lib/i18n';
import {ProfileProvider,useProfile} from '../lib/profile';
import {configured} from '../lib/supabase';
import {Brand,Button,Card,Page,Message,errorText} from '../components/ui';
import { ThemeProvider, useAppTheme } from '../theme';
import {AppleDesignProvider} from '../lib/apple-design';
import {signOutAndClearReminders} from '../lib/notifications';
import {watchWebAuthReturns} from '../lib/auth-links';
import {DeleteAccount} from '../components/DeleteAccount';
import {ExerciseFavoritesProvider} from '../lib/exercise-favorites-context';
import {ProductActivity} from '../components/ProductActivity';
import {WatchAccountSync} from '../components/WatchAccountSync';
function AccountFavorites({children}:{children:React.ReactNode}){const {session}=useSession();return <ExerciseFavoritesProvider account={session?.user.id}>{children}</ExerciseFavoritesProvider>;}
function Routes(){
 const { colors, styles } = useAppTheme();
 const [signOutError,setSignOutError]=useState('');
const {session,ready}=useSession();const {profile,ready:profileReady,error,refresh}=useProfile();const {t}=useI18n();
 if(!ready||!configured||(session&&!profileReady)||error)return <SafeAreaView style={styles.safe}><Page><Brand/>{!ready||(session&&!profileReady)?<ActivityIndicator accessibilityLabel={t('Loading your space','正在加载')} color={colors.accent}/>:<Card><Text style={styles.title}>{t('Your space is getting ready.','正在准备你的空间。')}</Text><Text style={styles.body}>{error?t('Your preferences could not load. Try again to continue safely.','个人偏好加载失败，请重试。'):t('The service connection is not configured yet.','服务连接尚未配置。')}</Text>{error&&<><Button title={t('Try again','重试')} onPress={()=>void refresh()}/><Button title={t('Sign out','退出登录')} secondary onPress={()=>void signOutAndClearReminders(session?.user.id).then(result=>{if(result?.error)setSignOutError(errorText(result.error));})}/><Message text={signOutError} error/>{session&&<DeleteAccount/>}</>}</Card>}</Page></SafeAreaView>;
 const complete=Boolean(profile?.onboarding_completed_at);
 return <Stack screenOptions={{title:'Forme',headerShown:false,contentStyle:{backgroundColor:colors.paper}}}>
 <Stack.Protected guard={Boolean(session)&&complete}><Stack.Screen name="(main)"/></Stack.Protected>
 <Stack.Protected guard={!session||!complete}><Stack.Screen name="onboarding"/></Stack.Protected>
 <Stack.Protected guard={!session}><Stack.Screen name="sign-in"/></Stack.Protected>
 <Stack.Screen name="preview"/>
 </Stack>;
}
function SystemBars(){const {scheme}=useAppTheme();return <><StatusBar style={scheme==='dark'?'light':'dark'}/>{Platform.OS==='android'&&<NavigationBar style={scheme==='dark'?'light':'dark'}/>}</>;}
function AccountBoundary(){
 const segments=useSegments();
 const {colors}=useAppTheme();
 // The sample must not mount account profile loading or guest-draft cleanup.
 // Protected routes are excluded even while the isolated preview stack is active.
 if(segments[0]==='preview')return <Stack screenOptions={{headerShown:false,contentStyle:{backgroundColor:colors.paper}}}>
  <Stack.Screen name="preview"/>
  <Stack.Protected guard={false}><Stack.Screen name="(main)"/><Stack.Screen name="onboarding"/><Stack.Screen name="sign-in"/></Stack.Protected>
 </Stack>;
 return <SessionProvider><WatchAccountSync/><ProfileProvider><AccountFavorites><ProductActivity/><Routes/></AccountFavorites></ProfileProvider></SessionProvider>;
}
export default function RootLayout(){
 useEffect(watchWebAuthReturns,[]);
 // Recover only our own explicit-export cache after an interrupted share. A
 // device I/O failure is retried and surfaced before the next export begins.
 useEffect(()=>{if(Platform.OS!=='web')void import('../lib/account-export-file').then(module=>module.clearTemporaryAccountExports()).catch(()=>undefined);},[]);
 return <SafeAreaProvider><AppleDesignProvider><ThemeProvider><I18nProvider><SystemBars/><AccountBoundary/></I18nProvider></ThemeProvider></AppleDesignProvider></SafeAreaProvider>;
}
