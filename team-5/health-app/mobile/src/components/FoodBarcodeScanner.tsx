import React,{useCallback,useEffect,useRef,useState} from 'react';
import {AppState,Linking,Text,View} from 'react-native';
import {CameraView,useCameraPermissions} from 'expo-camera';
import {useFocusEffect} from 'expo-router';
import {useI18n} from '../lib/i18n';
import {useAppTheme} from '../theme';
import {Button,Message} from './ui';
export function FoodBarcodeScanner({onScan,onClose}:{onScan:(barcode:string)=>void;onClose:()=>void}){
 const {t}=useI18n();const {styles,colors}=useAppTheme();const [permission,requestPermission]=useCameraPermissions();const [active,setActive]=useState(AppState.currentState==='active');const [error,setError]=useState('');const accepted=useRef(false);const [focused,setFocused]=useState(false);
 useFocusEffect(useCallback(()=>{setFocused(true);return()=>setFocused(false);},[]));
 useEffect(()=>{const subscription=AppState.addEventListener('change',state=>setActive(state==='active'));return()=>subscription.remove();},[]);
 return <View style={{gap:12}}><Text style={styles.title}>{t('Scan a food barcode','扫描食品条码')}</Text><Text style={styles.footnote}>{t('Align the retail barcode. Only the barcode number is used for lookup; camera frames are not uploaded or saved.','对准商品条码。查询只使用条码数字，相机画面不会上传或保存。')}</Text>
 {!permission?.granted?<><Text style={styles.body}>{t('Allow the camera to scan, or close this panel and type the number.','允许相机权限以扫码，也可以关闭后手动输入条码。')}</Text><Button title={permission?.canAskAgain===false?t('Open settings','打开设置'):t('Allow camera','允许相机')} onPress={()=>{if(permission?.canAskAgain===false)void Linking.openSettings();else void requestPermission().catch(()=>setError(t('Camera access is unavailable. Enter the barcode instead.','相机暂不可用，请手动输入条码。')));}}/></>:focused&&active?<CameraView style={{height:270,borderRadius:20,overflow:'hidden',backgroundColor:colors.ink}} facing="back" barcodeScannerSettings={{barcodeTypes:['ean13','ean8','upc_a','itf14']}} onBarcodeScanned={({data})=>{if(accepted.current)return;if(!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(data)){setError(t('Use a food retail barcode, not a QR code.','请扫描食品商品条码。'));return;}accepted.current=true;onScan(data);}} onMountError={()=>setError(t('The camera could not start here. Enter the barcode, or use the installed mobile app.','此处无法启动相机。可输入条码，或在已安装的手机 App 中扫描。'))}/>:null}
 <Message text={error} error/><Button title={t('Close scanner','关闭扫码')} secondary onPress={onClose}/></View>;
}
