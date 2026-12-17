export type DeckGesture={dx:number;dy:number;vx:number;numberActiveTouches:number};
/** Direction-lock early; vertical scrolling and multi-touch never turn a card. */
export function shouldCaptureCardSwipe(gesture:DeckGesture):boolean {
  return gesture.numberActiveTouches===1&&Math.abs(gesture.dx)>14&&Math.abs(gesture.dx)>Math.abs(gesture.dy)*1.8;
}
/** A short incidental drag never advances, even with a noisy velocity sample. */
export function completedCardSwipe(gesture:DeckGesture,width:number):-1|0|1 {
  if(gesture.numberActiveTouches>1||Math.abs(gesture.dx)<Math.abs(gesture.dy)*1.8)return 0;
  const distance=Math.abs(gesture.dx),threshold=Math.min(100,Math.max(64,width*.2));
  if(distance<threshold&&!(distance>=36&&Math.abs(gesture.vx)>.65))return 0;
  return gesture.dx<0?1:-1;
}
