// Tiny DOM-independent JSX serializer for the existing SVG figure only. No React/app runtime.
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let dark=false;
export const setFigureTheme=value=>{dark=value;};
export const useId=()=>'forme-demo-';
export const useExercisePresenter=()=>'woman';
export const useAppTheme=()=>({scheme:dark?'dark':'light',colors:{ink:dark?'#F5F0E8':'#172C39',line:dark?'#3C515E':'#CBD5D9',accent:dark?'#EDD4AF':'#285263'}});
export const Svg='svg',Circle='circle',Defs='defs',Ellipse='ellipse',G='g',Line='line',LinearGradient='linearGradient',Path='path',Rect='rect',Stop='stop';
const React={createElement:(tag,props,...children)=>typeof tag==='function'?tag({...props,children}):({tag,props:props||{},children})};
export default React;
export function svgMarkup(node){
  if(node==null||node===false||node===true)return '';
  if(Array.isArray(node))return node.map(svgMarkup).join('');
  if(typeof node!=='object')return escape(node);
  const attrs=Object.entries(node.props).filter(([key,value])=>key!=='key'&&value!=null).map(([key,value])=>`${['viewBox','gradientUnits'].includes(key)?key:key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())}="${escape(value)}"`).join(' ');
  return `<${node.tag} ${attrs}>${node.children.map(svgMarkup).join('')}</${node.tag}>`;
}
