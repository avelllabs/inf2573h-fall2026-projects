import React, { useSyncExternalStore } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Auth from '../features/Auth';
import { Brand, Message, Page } from '../components/ui';
import { useSession } from '../lib/session';
import { useAppTheme } from '../theme';
import { useLocalSearchParams } from 'expo-router';
import { authReturnNotice, readWebAuthNotice, watchWebAuthReturns } from '../lib/auth-links';
export default function SignIn(){
 const { styles } = useAppTheme();

 const {error}=useSession();
 const {confirmation}=useLocalSearchParams<{confirmation?:string|string[]}>();
 const webNotice=useSyncExternalStore(watchWebAuthReturns,readWebAuthNotice,()=>null);
 return <SafeAreaView style={styles.safe}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><Page><Brand/><Auth confirmation={Platform.OS==='web'?webNotice:authReturnNotice(confirmation)}/><Message text={error} error/></Page></KeyboardAvoidingView></SafeAreaView>;
}
