import React from 'react';
import {KeyboardAvoidingView,Platform} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import Onboarding from '../features/Onboarding';
import { useAppTheme } from '../theme';
export default function OnboardingRoute(){
 const { styles } = useAppTheme();
return <SafeAreaView style={styles.safe}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><Onboarding/></KeyboardAvoidingView></SafeAreaView>;}
