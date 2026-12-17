import { getExerciseMotion } from './motion-data.js';
import { ExerciseMotionFigure } from './motion-figure.js';
import { svgMarkup, setFigureTheme } from './motion-svg.js';

export function createMovementDemo({escapeHtml:esc,icon,openModal,closeModal,isReduced,isDark}) {
  let id=null,frame=0,position=0,previous=null,lastPaint=0,observer=null,visible=true,speed=1;
  const media=matchMedia('(prefers-reduced-motion: reduce)');
  const reduce=()=>media.matches||isReduced();
  function paint(){
    const stage=document.querySelector('#movement-demo-stage'),definition=getExerciseMotion(id);
    if(!stage||!definition)return;
    setFigureTheme(isDark());
    stage.innerHTML=svgMarkup(ExerciseMotionFigure({exerciseId:id,progress:position,height:230}));
    const label=document.querySelector('#movement-demo-phase');
    if(label)label.textContent=definition.phaseLabelsEn[position<.25||position>=.75?0:1];
  }
  function tick(now){
    frame=0;
    if(!id||!document.querySelector('#movement-demo-stage'))return;
    if(document.hidden||!visible||reduce()){previous=null;return;}
    const def=getExerciseMotion(id);
    if(previous!==null)position=(position+Math.min(now-previous,100)*speed/def.durationMs)%1;
    previous=now;
    if(now-lastPaint>=1000/30){paint();lastPaint=now;}
    frame=requestAnimationFrame(tick);
  }
  function sync(){
    cancelAnimationFrame(frame);frame=0;previous=null;
    const controls=document.querySelector('#movement-demo-stills');
    if(controls)controls.hidden=!reduce();
    const speedButton=document.querySelector('[data-action="demo-speed"]');
    if(speedButton)speedButton.hidden=reduce();
    const status=document.querySelector('#movement-demo-status');
    if(status)status.textContent=reduce()?'Reduced motion · choose a position':'Simplified movement guide';
    if(id&&visible&&!document.hidden&&!reduce())frame=requestAnimationFrame(tick);
    if(id)paint();
  }
  function mount(){if(!id)return;const stage=document.querySelector('#movement-demo-stage');if(!stage)return;observer?.disconnect();visible=true;observer=new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting??false;sync();},{threshold:.1});observer.observe(stage);sync();}
  function stop(){cancelAnimationFrame(frame);frame=0;observer?.disconnect();observer=null;id=null;previous=null;}
  function open(movement){
    stop();position=0;speed=1;
    const def=getExerciseMotion(movement.id);
    if(!def){openModal(movement.name,`<p class="muted">An animation is not available for this movement.</p><ul class="demo-cues">${movement.cues.map(c=>`<li>${esc(c)}</li>`).join('')}</ul>`);return;}
    openModal(movement.name,`<div class="movement-demo"><div id="movement-demo-stage" aria-hidden="true"></div><div class="demo-caption"><p id="movement-demo-phase">${esc(def.phaseLabelsEn[0])}</p><button class="demo-speed" data-action="demo-speed" aria-label="Demo speed 1 times">1×</button></div><p class="demo-status" id="movement-demo-status">Simplified movement guide</p><div id="movement-demo-stills" class="demo-stills" hidden>${def.phaseLabelsEn.map((label,i)=>`<button data-action="demo-still" data-position="${i*.5}">${esc(label)}</button>`).join('')}</div></div><h3 class="demo-heading">Keep in mind</h3><ul class="demo-cues">${movement.cues.map(c=>`<li>${esc(c)}</li>`).join('')}</ul>`,`<button class="button" data-action="demo-close">Back to session ${icon('arrow',18)}</button>`);
    id=movement.id;visible=true;paint();
    mount();
  }
  function handle(action,el){
    if(action==='demo-close'){stop();closeModal();return true;}
    if(action==='demo-speed'){speed=speed===1?.5:1;el.textContent=speed+'×';el.setAttribute('aria-label','Demo speed '+speed+' times');return true;}
    if(action==='demo-still'){position=Number(el.dataset.position);paint();return true;}
    return false;
  }
  document.addEventListener('visibilitychange',sync);
  media.addEventListener('change',sync);
  return {open,stop,handle,sync,mount};
}
