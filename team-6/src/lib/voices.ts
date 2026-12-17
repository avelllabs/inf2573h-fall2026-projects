/*
 * The practice partner's voice. Two choices, a woman's or a man's voice, kept on this device.
 * With an ElevenLabs key on the server, lines are spoken by ElevenLabs' conversational voices;
 * without one, Grid falls back to the best matching voice the browser has.
 */
export type VoiceChoice = 'woman' | 'man';
export const VOICE_KEY = 'grid:voice';

/** ElevenLabs premade voices chosen for a relaxed, conversational read (not narration). */
export const ELEVEN_VOICES: Record<VoiceChoice, { id: string; name: string }> = {
  // Built-in ElevenLabs voices: these work on every plan, including free.
  woman: { id: 'cgSgspJ2msm6clMCkdW9', name: 'Jessica' },
  man: { id: 'iP95p4xoKVk53GoZ742B', name: 'Chris' },
};

/*
 * The voice follows who you're practising with. Each partner's voice is remembered by name, so
 * switching it once for Jordan keeps it for Jordan. With nothing saved, a list of common first
 * names (including every sample person and built-in partner) gives a first guess; anything else
 * uses the voice last picked in Settings. The switch in practice always corrects it.
 */
const WOMEN =
  /^(sam|maya|grace|nina|priya|hana|dana|rae|mira|ines|sarah|emily|emma|olivia|ava|sophia|mia|isabella|chloe|lily|hannah|jessica|jennifer|amanda|ashley|laura|anna|julia|rachel|rebecca|nicole|stephanie|megan|natalie|victoria|zoe|aisha|fatima|mei|yuki|ana|maria|sofia|elena|leila|amara|chen|lucy|claire|kate|katie|ellen|helen|amy|jane|linda|karen|susan|lisa|michelle|kim|tara|nora|eva|ivy|ruby|alice|alexandra|jasmine|layla|naomi|sara|riya|ananya|kavya|ngozi|chloé|léa)$/i;
const MEN =
  /^(jordan|omar|leo|daniel|theo|james|john|michael|david|chris|christopher|matthew|andrew|ryan|kevin|brian|jason|eric|mark|paul|steven|tom|thomas|ben|benjamin|jack|noah|liam|ethan|lucas|mason|logan|adam|aaron|alex|nathan|sean|tyler|josh|joshua|will|william|henry|oliver|samuel|ali|ahmed|mohammed|raj|arjun|rahul|wei|kenji|hiroshi|carlos|diego|luis|juan|marco|ivan|felix|oscar|max|hugo|kwame|tunde|emeka|peter|george|frank|patrick|simon|victor|isaac|caleb|owen|ian|kyle|derek|greg)$/i;

let partner: string | null = null;
/** Practice calls this with the partner's name; null when the session ends. */
export function setVoicePartner(name: string | null) {
  partner = name ? name.trim().split(/\s+/)[0].toLowerCase() : null;
}
function guess(first: string): VoiceChoice | null {
  return WOMEN.test(first) ? 'woman' : MEN.test(first) ? 'man' : null;
}

export function voiceChoice(): VoiceChoice {
  try {
    if (partner) {
      const saved = localStorage.getItem(`${VOICE_KEY}:${partner}`);
      if (saved === 'man' || saved === 'woman') return saved;
      const g = guess(partner);
      if (g) return g;
    }
    return localStorage.getItem(VOICE_KEY) === 'man' ? 'man' : 'woman';
  } catch {
    return 'woman';
  }
}
export function setVoiceChoice(v: VoiceChoice) {
  try {
    localStorage.setItem(partner ? `${VOICE_KEY}:${partner}` : VOICE_KEY, v);
  } catch {
    /* Falls back to the default voice. */
  }
}

/** Browser voices whose names usually mean a woman's or a man's voice, best-sounding first. */
const NAMES: Record<VoiceChoice, RegExp> = {
  woman:
    /samantha|ava|allison|susan|karen|moira|tessa|victoria|serena|zoe|jenny|aria|sonia|libby|michelle|emma|female|zira|google us english/i,
  man: /daniel|alex|aaron|tom|fred|oliver|arthur|evan|nathan|guy|ryan|davis|christopher|eric|male|david|mark|google uk english male/i,
};
export function pickBrowserVoice(all: SpeechSynthesisVoice[], choice: VoiceChoice) {
  const en = all.filter((v) => /^en[-_]/i.test(v.lang));
  const good = (v: SpeechSynthesisVoice) => /natural|premium|enhanced|neural/i.test(v.name);
  const fits = en.filter(
    (v) => NAMES[choice].test(v.name) && !(choice === 'woman' && /\bmale\b/i.test(v.name)),
  );
  return fits.find(good) || fits[0] || en.find(good) || en[0] || null;
}
