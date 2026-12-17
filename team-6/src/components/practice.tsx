'use client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  Keyboard,
  Lightbulb,
  MicOff,
  Mic,
  Pause,
  Play,
  RotateCcw,
  ArrowRight,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useWorkspace, jsonRequest } from './workspace';
import { Button } from './ui/button';
import { Face, useToast } from './ui/kit';
import { PartnerPortrait } from './partner-portrait';
import { hintFor } from '@/lib/practice-help';
import { addStep, hasStep } from '@/lib/next-steps';
import { pauseFor, type HearingChange } from '@/lib/hearing-fix';
import { formatDate } from './app-parts';
import { canHear, canSpeak, useHearing, useSpeaking } from './use-voice';
import { setVoiceChoice, setVoicePartner, voiceChoice, type VoiceChoice } from '@/lib/voices';
import {
  completedSessions,
  holdFor,
  replyPhase,
  REPLY_TIMEOUT_MS,
  SPOKEN_WORDS_PER_SEC,
  thinkingFloor,
  TYPE_MS_PER_WORD,
  scenarioById,
  scenarioForChat,
  SCENARIOS,
  STAGE_LABEL,
  type Scenario,
} from '@/lib/practice';
import { intentionKey, intentions } from '@/lib/recommend';
import { isDismissed } from '@/lib/insights';
import { cn } from '@/lib/utils';
import type { PracticeFeedback, PracticeSession, PracticeTurn } from '@/lib/types';

/** Picks the right scenario for an id, including on-the-fly rehearsals for a specific chat. */
export function useScenario(id: string | null, chatId?: string | null): Scenario | null {
  const { state } = useWorkspace();
  if (!id) return null;
  const s = scenarioById(id);
  if (s) return s;
  if (id.startsWith('chat:')) {
    const person = state.people.find((p) => p.id === id.slice(5));
    const chat =
      state.chats.find((c) => c.id === chatId) ||
      state.chats.find((c) => c.person_id === id.slice(5) && c.status === 'prepped');
    if (person) return scenarioForChat(person, chat?.goal || 'Get to know each other');
  }
  return null;
}

/* ===================================================================================== *
 * Library: what to practise. Upcoming conversations first (grounded in what the user
 * planned), then moments grouped by where they happen. Rows, not illustrated cards.
 * ===================================================================================== */
export function PracticeLibrary({ onStart }: { onStart: (id: string, chatId?: string) => void }) {
  const { state } = useWorkspace();
  const [now] = useState(() => Date.now());
  const upcoming = state.chats
    .filter(
      (c) =>
        c.status === 'prepped' &&
        c.scheduled_at &&
        new Date(c.scheduled_at).getTime() > now &&
        new Date(c.scheduled_at).getTime() - now < 14 * 86400000,
    )
    .sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!));
  const count = (id: string) => completedSessions(state).filter((s) => s.scenario_id === id).length;
  const stages: Scenario['stage'][] = ['before', 'opening', 'during', 'after'];
  return (
    <div className="flex flex-col gap-10">
      {upcoming.length > 0 && (
        <section aria-labelledby="rehearse-title">
          <h2 id="rehearse-title" className="text-section">
            Rehearse a conversation you have coming up
          </h2>
          <ul className="card mt-3 divide-y divide-line">
            {upcoming.map((c) => {
              const p = state.people.find((x) => x.id === c.person_id);
              if (!p) return null;
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
                  <Face name={p.name} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="text-body font-semibold">
                      {p.name}
                      <span className="font-normal text-muted">
                        {' '}
                        · {formatDate(c.scheduled_at!, state.profile.timezone)}
                      </span>
                    </p>
                    <p className="truncate text-ui text-muted">{c.goal}</p>
                  </div>
                  <Button size="sm" onClick={() => onStart(`chat:${p.id}`, c.id)}>
                    <Mic size={14} aria-hidden="true" /> Rehearse
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section aria-labelledby="moments-title">
        <h2 id="moments-title" className="text-section">
          Practise a moment
        </h2>
        <p className="mt-1 text-ui text-muted">
          A few minutes each, by voice: say it out loud and hear the reply. Typing is always there.
        </p>
        <div className="card mt-3 divide-y divide-line">
          {stages.map((st) => (
            <section key={st} aria-labelledby={`stage-${st}`} className="px-5 py-4">
              <h3 id={`stage-${st}`} className="mb-1 text-small font-semibold text-muted">
                {STAGE_LABEL[st]}
              </h3>
              <ul className="flex flex-col">
                {SCENARIOS.filter((s) => s.stage === st).map((s) => (
                  <li
                    key={s.id}
                    className="-mx-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-field px-2 py-2.5 hover:bg-surface-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-body font-semibold">{s.title}</p>
                      <p className="text-ui text-muted">{s.description}</p>
                    </div>
                    <span className="text-small text-muted">
                      {s.mode === 'written' ? 'Written' : 'Spoken'}
                      {count(s.id) ? ` · done ${count(s.id)}×` : ''}
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onStart(s.id)}
                      aria-label={`Start: ${s.title}`}
                    >
                      Start
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ===================================================================================== *
 * The rehearsal room. A full-screen space with three phases:
 *   brief    → who you are talking to, an optional focus, speak or type
 *   talk     → the conversation; the interface gets quieter as it gets more active
 *   debrief  → your own view first, then what can be observed in your words
 * ===================================================================================== */
type Phase = 'brief' | 'talk' | 'debrief';
type Input = 'speak' | 'type';

export function PracticeRoom(props: {
  scenario: Scenario;
  chatId?: string | null;
  personId?: string | null;
  onClose: () => void;
}) {
  return <RehearsalRoom {...props} />;
}

export function RehearsalRoom({
  scenario,
  chatId,
  personId,
  focus: initialFocus = null,
  onClose,
}: {
  scenario: Scenario;
  chatId?: string | null;
  personId?: string | null;
  /** A note the learner chose to practise from Learn; preselected in the brief, still changeable. */
  focus?: string | null;
  onClose: () => void;
}) {
  const { state, command, demo } = useWorkspace();
  const toast = useToast();
  const [resume] = useState(() =>
    (state.practice_sessions || []).find(
      (s) =>
        s.status === 'active' &&
        s.scenario_id === scenario.id &&
        (chatId ? s.chat_id === chatId : !s.chat_id),
    ),
  );
  const [id, setId] = useState(() => resume?.id || crypto.randomUUID());
  const opener = (): PracticeTurn[] => [
    { role: 'coach', text: scenario.opener, at: new Date().toISOString() },
  ];
  const [turns, setTurns] = useState<PracticeTurn[]>(() => resume?.turns || opener());
  const [phase, setPhase] = useState<Phase>(resume ? 'talk' : 'brief');
  const [input, setInput] = useState<Input>(
    // Speech first, for every scenario (written ones are said aloud and become the message).
    canHear() ? 'speak' : 'type',
  );
  const [audio, setAudio] = useState(canSpeak());
  // A smart default: your most recent open note is pre-selected (and labelled as such in the brief),
  // so the usual case is one click, while choosing something else stays easy.
  const [latestNote] = useState(
    () =>
      intentions(state)
        .filter((i) => !i.done && !isDismissed(state, intentionKey(i.text)))
        .sort((a, b) => b.date.localeCompare(a.date))[0]?.text ?? null,
  );
  const [focus, setFocus] = useState<string | null>(
    resume?.feedback?.focus ?? initialFocus ?? latestNote,
  );
  const [saved, setSaved] = useState(!!resume);
  // Which attempt at this practice this is: earlier completed ones plus this.
  const attempt =
    completedSessions(state).filter(
      (s) => s.scenario_id === scenario.id && (chatId ? s.chat_id === chatId : true) && s.id !== id,
    ).length + 1;
  const root = useRef<HTMLDivElement>(null);

  // A room, not a page: lock the page behind it and send focus inside.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    root.current?.focus();
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const persist = (
    next: PracticeTurn[],
    fb: PracticeFeedback | null,
    status: 'active' | 'completed',
  ) =>
    command({
      action: 'practice',
      payload: {
        id,
        scenario_id: scenario.id,
        chat_id: chatId || null,
        person_id: personId || null,
        turns: next,
        feedback: fb,
        status,
        completed_at: status === 'completed' ? new Date().toISOString() : null,
      },
    }).then(() => setSaved(true));
  const discard = async () => {
    if (saved) await command({ action: 'deletePractice', payload: { id } }).catch(() => {});
    onClose();
  };

  return (
    <div
      ref={root}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Practice: ${scenario.title}`}
      className="fixed inset-0 z-[95] flex flex-col bg-bg outline-none"
    >
      {phase === 'brief' && (
        <Brief
          scenario={scenario}
          chatId={chatId}
          input={input}
          setInput={setInput}
          focus={focus}
          setFocus={setFocus}
          suggested={latestNote}
          onBack={onClose}
          onStart={() => setPhase('talk')}
        />
      )}
      {phase === 'talk' && (
        <Talk
          scenario={scenario}
          chatId={chatId}
          turns={turns}
          setTurns={setTurns}
          input={input}
          setInput={setInput}
          audio={audio}
          setAudio={setAudio}
          focus={focus}
          resumed={resume || null}
          persist={(next) => persist(next, { ...emptyFeedback, focus }, 'active')}
          demoState={demo ? state : undefined}
          onRestart={() => {
            setTurns(opener());
            setId(crypto.randomUUID());
            setSaved(false);
          }}
          onLeave={() => {
            toast({
              text: `Saved. ${scenario.partner} will be right where you left off, at the top of Learn.`,
            });
            onClose();
          }}
          onDiscard={() => void discard()}
          onFinish={() => setPhase('debrief')}
        />
      )}
      {phase === 'debrief' && (
        <Debrief
          scenario={scenario}
          chatId={chatId}
          turns={turns}
          focus={focus}
          attempt={attempt}
          demoState={demo ? state : undefined}
          onKeep={async (fb, again) => {
            await persist(turns, fb, 'completed');
            if (!again) {
              toast({ text: 'Kept. You’ll find it in Learn.' });
              onClose();
              return;
            }
            // A new attempt starts from preparation, with what you just kept as the intention.
            toast({ text: 'Kept. Starting a new attempt.' });
            setFocus(fb.self?.keep[0] ?? focus);
            setTurns(opener());
            setId(crypto.randomUUID());
            setSaved(false);
            setPhase('brief');
          }}
          onDiscard={discard}
        />
      )}
    </div>
  );
}
const emptyFeedback: PracticeFeedback = { summary: '', strengths: [], improve: [], next: [] };

/* ---------- Top bar: where you are and how to leave. Nothing else. ---------- */
function Bar({ left, title, right }: { left: ReactNode; title: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex min-h-14 items-center gap-2 border-b border-line px-3 sm:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-1">{left}</div>
      <p className="hidden min-w-0 truncate text-center text-ui text-muted sm:block">{title}</p>
      <div className="flex flex-1 items-center justify-end gap-1">{right}</div>
    </header>
  );
}
const barButton =
  'inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-ui font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg';

/* ---------- Brief: preparation, not configuration ---------- *
 * One decision matters: what you want to try in this attempt. It is asked first, it stays with you
 * during the conversation, and the look-back starts from it. Your own notes come first; GRID's ideas
 * are offered as experiments. Starting without one is allowed, but it is a choice, not the default.
 */
function Brief({
  scenario,
  chatId,
  input,
  setInput,
  focus,
  setFocus,
  suggested,
  onBack,
  onStart,
}: {
  scenario: Scenario;
  chatId?: string | null;
  input: Input;
  setInput: (i: Input) => void;
  focus: string | null;
  setFocus: (f: string | null) => void;
  /** The note pre-selected for you, if any: labelled so it reads as a suggestion, not a rule. */
  suggested?: string | null;
  onBack: () => void;
  onStart: () => void;
}) {
  const { state } = useWorkspace();
  const chat = chatId ? state.chats.find((c) => c.id === chatId) : null;
  const own = intentions(state).filter((i) => !i.done && !isDismissed(state, intentionKey(i.text)));
  const mine = [...own]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((i) => i.text)
    .slice(0, 3);
  const from = (t: string) => {
    const i = own.find((x) => x.text === t);
    return i?.sourceKind === 'practice'
      ? `You kept this after practising · ${formatDate(i.date, state.profile.timezone)}`
      : `From a reflection · ${formatDate(i?.date || null, state.profile.timezone)}`;
  };
  const allIdeas = scenario.tries.filter((r) => !mine.includes(r));
  // Fewer visible choices: two ideas, the rest one tap away (or shown if one of them is chosen).
  const [moreIdeas, setMoreIdeas] = useState(false);
  const ideas =
    moreIdeas || (focus && allIdeas.indexOf(focus) >= 2)
      ? allIdeas.slice(0, 4)
      : allIdeas.slice(0, 2);
  const [custom, setCustom] = useState(
    focus && !mine.includes(focus) && !ideas.includes(focus) ? focus : '',
  );
  const customOn = !!focus && focus === custom.trim() && !!custom.trim();
  // Earlier attempts at this same practice, newest first.
  const past = completedSessions(state).filter(
    (s) => s.scenario_id === scenario.id && (chatId ? s.chat_id === chatId : true),
  );
  const last = past[0];
  const lastKept = last?.feedback?.self?.keep || [];
  const hear = canHear();
  const [howVoice, setHowVoice] = useState(false);
  const written = scenario.mode === 'written';

  // A render function, not a component: a nested component would remount and drop keyboard focus.
  const option = (text: string, note?: string) => (
    <label
      key={text}
      className={cn(
        'flex min-h-12 cursor-pointer items-start gap-3 rounded-field border px-3.5 py-3 text-body transition-colors',
        focus === text
          ? 'border-accent bg-accent-soft'
          : 'border-line bg-surface hover:border-line-strong',
      )}
    >
      <input
        type="radio"
        name="focus"
        className="mt-1 accent-accent"
        checked={focus === text}
        onChange={() => setFocus(text)}
      />
      <span className="min-w-0 flex-1">
        <span className="block leading-snug">{text}</span>
        {note && <span className="mt-0.5 block text-small text-muted">{note}</span>}
      </span>
    </label>
  );

  return (
    <>
      <Bar
        left={
          <button type="button" onClick={onBack} className={barButton}>
            <ArrowLeft size={16} aria-hidden="true" /> Learn
          </button>
        }
        title={STAGE_LABEL[scenario.stage]}
      />
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[600px] flex-col gap-8 px-5 py-8 sm:py-10">
          <header>
            <p className="text-small font-semibold text-muted">
              {written ? 'A message to write' : 'A conversation to rehearse'}
              {past.length > 0 && ` · attempt ${past.length + 1}`}
            </p>
            <h1 className="mt-1.5 text-balance font-display text-page leading-tight sm:text-page">
              {scenario.title}
            </h1>
            <p className="mt-2.5 text-body leading-relaxed">
              {written ? 'For ' : 'With '}
              <strong className="font-semibold">{who(scenario)}</strong>.{' '}
              <span className="text-muted">
                {chat ? `You want to ${lowerFirst(chat.goal)}` : scenario.description}
              </span>
            </p>
            {chat?.scheduled_at && (
              <p className="mt-2 text-ui text-muted">
                The real conversation is on {formatDate(chat.scheduled_at, state.profile.timezone)}.
              </p>
            )}
            {last && (
              <p className="mt-3 border-l-2 border-line pl-3 text-ui text-muted">
                Last time,{' '}
                {formatDate(last.completed_at || last.created_at, state.profile.timezone)}
                {last.feedback?.self?.feeling ? `, it felt ${last.feedback.self.feeling}` : ''}.
                {lastKept.length > 0 && (
                  <>
                    {' '}
                    You kept: <span className="text-fg">{lastKept.join(' · ')}</span>
                  </>
                )}
              </p>
            )}
          </header>

          <fieldset>
            <legend className="text-title font-semibold">
              {past.length ? 'What do you want to try this time?' : 'What do you want to try?'}
            </legend>
            <p className="mt-1 text-ui text-muted">
              Pick one thing. It stays with you while you talk, and the look-back starts from it.
            </p>
            {mine.length > 0 && (
              <div className="mt-4">
                <p className="mb-1.5 text-small font-semibold text-muted">Your notes</p>
                <div className="flex flex-col gap-1.5">
                  {mine.map((o) =>
                    option(o, o === suggested ? 'Picked for you · your latest note' : from(o)),
                  )}
                </div>
              </div>
            )}
            <div className="mt-4">
              <p className="mb-1.5 text-small font-semibold text-muted">
                Ideas to experiment with
                <span className="font-normal"> · one way among many, not a rule</span>
              </p>
              <div className="flex flex-col gap-1.5">
                {ideas.map((o) => option(o))}
                {!moreIdeas && allIdeas.length > ideas.length && (
                  <button
                    type="button"
                    className="self-start px-1 py-1 text-ui font-semibold text-muted hover:text-fg"
                    onClick={() => setMoreIdeas(true)}
                  >
                    More ideas
                  </button>
                )}
                <label
                  className={cn(
                    'flex min-h-12 items-center gap-3 rounded-field border px-3.5 py-2 transition-colors',
                    customOn ? 'border-accent bg-accent-soft' : 'border-line bg-surface',
                  )}
                >
                  <input
                    type="radio"
                    name="focus"
                    className="accent-accent"
                    checked={customOn}
                    disabled={!custom.trim()}
                    onChange={() => setFocus(custom.trim())}
                    aria-label="Use my own"
                  />
                  <input
                    className="min-w-0 flex-1 bg-transparent py-1.5 text-body outline-none placeholder:text-muted"
                    placeholder="Or in your own words…"
                    value={custom}
                    maxLength={120}
                    onChange={(e) => {
                      setCustom(e.target.value);
                      setFocus(e.target.value.trim() || null);
                    }}
                  />
                </label>
              </div>
            </div>
          </fieldset>

          {
            <div>
              <p className="text-body font-semibold">How you’ll answer</p>
              <div
                className="mt-2 inline-flex rounded-full border border-line p-1"
                role="radiogroup"
                aria-label="How you’ll answer"
              >
                {(
                  [
                    ['speak', written ? 'Say it, we type it' : 'Out loud', Mic, !hear],
                    ['type', 'Typing', Keyboard, false],
                  ] as const
                ).map(([value, label, Icon, off]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={input === value}
                    disabled={off}
                    onClick={() => setInput(value)}
                    className={cn(
                      'inline-flex h-10 items-center gap-2 rounded-full px-4 text-body font-semibold transition-colors disabled:opacity-40',
                      input === value ? 'bg-fg text-bg' : 'text-muted hover:text-fg',
                    )}
                  >
                    <Icon size={15} aria-hidden="true" /> {label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-ui text-muted">
                {!hear
                  ? 'Speaking isn’t available in this browser, so you’ll type.'
                  : input === 'speak'
                    ? 'You’ll see what was heard before it’s sent. No audio is saved. '
                    : 'You can switch to speaking at any point. '}
                {hear && input === 'speak' && (
                  <button
                    type="button"
                    className="font-semibold text-accent"
                    aria-expanded={howVoice}
                    onClick={() => setHowVoice(!howVoice)}
                  >
                    How voice works
                  </button>
                )}
              </p>
              {howVoice && input === 'speak' && (
                <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-ui text-muted">
                  <li>
                    Your browser turns speech into text. In Chrome that goes through Google’s speech
                    service; Safari uses Apple’s.
                  </li>
                  <li>GRID only gets the words, never the audio.</li>
                  <li>
                    The words are held while you practise so you can step away and come back. When
                    you finish, you decide whether to keep them.
                  </li>
                </ul>
              )}
            </div>
          }

          <div className="flex flex-col items-center gap-2 text-center">
            <Button size="lg" className="min-w-[300px] px-10" onClick={onStart} disabled={!focus}>
              {written ? 'Start writing' : 'Start the conversation'}
            </Button>
            {!focus && <p className="text-small text-muted">Pick one thing to try above, or:</p>}
            {!focus && (
              <button
                type="button"
                onClick={onStart}
                className="text-ui font-semibold text-muted underline-offset-4 hover:text-fg hover:underline"
              >
                Start without a focus
              </button>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
/** "Sam, a product manager…", or "Grace Chen, Design director…" when the persona already names them. */
const who = (sc: Scenario) =>
  sc.persona.toLowerCase().startsWith(sc.partner.toLowerCase())
    ? sc.persona
    : `${sc.partner}, ${sc.persona}`;
const lowerFirst = (t: string) => {
  const s = t.trim().replace(/\.$/, '');
  return `${s.charAt(0).toLowerCase()}${s.slice(1)}.`;
};

/* ---------- Talk ---------- *
 * Two zones. The rail says who you are talking to, what you are trying, and what has been said so
 * far. The main column is the moment: what state the conversation is in, their line, and your answer
 * in a defined surface right under it, with help built in. In speaking mode GRID listens when it is
 * your turn, so the microphone is not something you operate; you only say when you are done.
 * Lifecycle stays explicit: Pause, Leave (resume later), Finish (look back now).
 */
type Wait = null | 'thinking' | 'failed';
function Talk({
  scenario,
  chatId,
  turns,
  setTurns,
  input,
  setInput,
  audio,
  setAudio,
  focus,
  resumed,
  persist,
  demoState,
  onRestart,
  onLeave,
  onDiscard,
  onFinish,
}: {
  scenario: Scenario;
  chatId?: string | null;
  turns: PracticeTurn[];
  setTurns: (t: PracticeTurn[]) => void;
  input: Input;
  setInput: (i: Input) => void;
  audio: boolean;
  setAudio: (a: boolean) => void;
  focus: string | null;
  resumed: PracticeSession | null;
  persist: (t: PracticeTurn[]) => Promise<unknown>;
  demoState?: unknown;
  onRestart: () => void;
  onLeave: () => void;
  onDiscard: () => void;
  onFinish: () => void;
}) {
  const reduce = useReducedMotion();
  const { state } = useWorkspace();
  const hearing = useHearing();
  const speech = useSpeaking();
  const toast = useToast();
  // Picking a session back up is said once, as a passing note, not a line that stays on screen.
  useEffect(() => {
    if (resumed)
      toast({
        text: `Picked up where you left off, ${formatDate(resumed.created_at, state.profile.timezone)}.`,
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [draft, setDraft] = useState('');
  const [wait, setWait] = useState<Wait>(null);
  const [overlay, setOverlay] = useState<null | 'paused' | 'leave'>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // The reply rhythm: when you sent, how (spoken or typed), and a clock that only runs while waiting.
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [sentVia, setSentVia] = useState<'voice' | 'text'>('text');
  const [clock, setClock] = useState(0);
  const request = useRef(0);
  const [showEarlier, setShowEarlier] = useState(false);
  const [helpStep, setHelpStep] = useState(0);
  const [idleSince, setIdleSince] = useState(() => Date.now());
  const [idle, setIdle] = useState(false);
  const [announce, setAnnounce] = useState('');
  const written = scenario.mode === 'written';
  const partner = scenario.partner;
  // The partner's voice matches who they are: set before anything below reads the voice.
  setVoicePartner(partner);
  useEffect(() => () => setVoicePartner(null), []);
  const real = scenario.id.startsWith('chat:');
  const mine = turns.filter((t) => t.role === 'you').length;
  const lastCoach = turns.map((t) => t.role).lastIndexOf('coach');
  const current = turns[lastCoach];
  const earlier = turns.slice(0, lastCoach);
  const pending = turns.slice(lastCoach + 1);
  const firstMessage = written && mine === 0;
  const voice = input === 'speak';
  const said = useRef(new Set<string>());
  const listenedFor = useRef<string | null>(null);
  const paused = overlay !== null;
  const listening = hearing.state === 'listening' || hearing.state === 'starting';
  const clean = (t: string) => t.replace(/\s*\[[^\]]*\]/g, '');
  const hint = useMemo(
    () => hintFor(state, scenario, turns, focus, chatId),
    [state, scenario, turns, focus, chatId],
  );
  // The offer of a hint appears only when it looks needed: a quiet spell on your turn, or nothing heard.
  const needHelp = idle || (listening && hearing.quiet) || hearing.problem === 'nothing';

  // Their line arrives the way a person's would: spoken (words appear as they are said) or typed
  // (words appear at a readable pace). Unrevealed words keep their space so nothing jumps.
  const tokens = useMemo(() => (current ? clean(current.text).split(' ') : []), [current]);
  const [reveal, setReveal] = useState<{ at: string; n: number } | null>(null);
  // A new line starts hidden on its very first render (React's "adjust state on change" pattern), so
  // the full text never flashes before the reveal begins.
  const [seenLine, setSeenLine] = useState<string | null>(null);
  if (current && current.at !== seenLine) {
    setSeenLine(current.at);
    if (!firstMessage && !reduce) setReveal({ at: current.at, n: 0 });
  }
  const shownWords = reveal && current && reveal.at === current.at ? reveal.n : tokens.length;
  const revealing = shownWords < tokens.length;
  const voiceLine = audio && canSpeak() && !firstMessage;
  const voiceNow = useRef<{ speaking: boolean; progress: number | null }>({
    speaking: false,
    progress: null,
  });
  useEffect(() => {
    voiceNow.current = { speaking: speech.speaking, progress: speech.progress };
  }, [speech.speaking, speech.progress]);

  // Read aloud once when it arrives (if voice is on), and start revealing it.
  useEffect(() => {
    if (!current || paused || said.current.has(current.at + current.text)) return;
    said.current.add(current.at + current.text);
    setAnnounce(`${partner}: ${clean(current.text)}`);
    setHelpStep(0);
    if (voiceLine) speech.say(current.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.at, paused]);

  // Advance the reveal: follow the voice when it is speaking, otherwise type.
  useEffect(() => {
    if (!revealing || !current) return;
    const at = current.at;
    const text = clean(current.text);
    const starts = tokens.map((_, i) => tokens.slice(0, i).join(' ').length + (i ? 1 : 0));
    const began = Date.now();
    let spokeAt: number | null = null;
    const t = window.setInterval(
      () =>
        setReveal((r) => {
          if (!r || r.at !== at) return r;
          const v = voiceNow.current;
          if (voiceLine) {
            if (v.speaking) {
              spokeAt ??= Date.now();
              const n =
                v.progress !== null
                  ? starts.filter((c) => c <= v.progress! * text.length).length
                  : Math.floor(((Date.now() - spokeAt) / 1000) * SPOKEN_WORDS_PER_SEC) + 1;
              // While speaking, the last word waits for the voice to finish.
              return { at, n: Math.max(r.n, Math.min(tokens.length - 1, n)) };
            }
            // Finished, skipped or interrupted: show it all. If the voice never started, type it.
            if (spokeAt !== null) return { at, n: tokens.length };
            if (Date.now() - began < 1200) return r;
          }
          return { at, n: Math.min(tokens.length, r.n + 1) };
        }),
      voiceLine ? 100 : TYPE_MS_PER_WORD,
    );
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.at, revealing, voiceLine]);

  // Speaking mode: when it's your turn, GRID starts listening. Once per line, never while you are
  // reading help, never after you said "not yet" or after a microphone problem.
  useEffect(() => {
    if (!voice || !current || firstMessage) return;
    if (
      wait ||
      paused ||
      speech.speaking ||
      revealing ||
      hearing.state !== 'idle' ||
      hearing.problem
    )
      return;
    if (helpStep > 0 || listenedFor.current === current.at) return;
    const t = window.setTimeout(() => {
      listenedFor.current = current.at;
      hearing.start();
    }, 500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    voice,
    current?.at,
    wait,
    paused,
    speech.speaking,
    revealing,
    hearing.state,
    hearing.problem,
    helpStep,
  ]);

  // A long pause is fine. After a while the starting-point help becomes more visible, nothing more.
  useEffect(() => {
    if (wait || paused || listening || speech.speaking) return;
    const t = window.setTimeout(() => setIdle(true), 10000);
    return () => window.clearTimeout(t);
  }, [idleSince, wait, paused, listening, speech.speaking]);

  const send = async (text: string, via: 'voice' | 'text') => {
    const t = text.trim();
    if (!t || wait === 'thinking') return;
    setSentVia(via);
    speech.stop();
    const next: PracticeTurn[] = [...turns, { role: 'you', text: t, at: new Date().toISOString() }];
    setTurns(next);
    setDraft('');
    hearing.cancel();
    hearing.setProblem(null);
    setHelpStep(0);
    setIdle(false);
    void persist(next).catch(() => {});
    await reply(next);
  };
  const reply = async (next: PracticeTurn[]) => {
    // Each attempt has an id, so a late answer to an earlier attempt can't land after a retry.
    const id = ++request.current;
    const started = Date.now();
    setSentAt(started);
    setClock(started);
    setWait('thinking');
    try {
      const r = await Promise.race([
        jsonRequest('/api/ai/practice', {
          scenario_id: scenario.id,
          chat_id: chatId || null,
          turns: next,
          ...(demoState ? { demoState } : {}),
        }),
        new Promise<never>((_, fail) =>
          window.setTimeout(() => fail(new Error('timeout')), REPLY_TIMEOUT_MS),
        ),
      ]);
      // If the reply beat the receipt, hold it only until "Got it" has been seen. Never longer.
      const yours = [...next].reverse().find((x) => x.role === 'you')?.text || '';
      const hold = holdFor(Date.now() - started, thinkingFloor(yours));
      if (hold) await new Promise((done) => window.setTimeout(done, hold));
      if (id !== request.current) return;
      const withReply: PracticeTurn[] = [
        ...next,
        { role: 'coach', text: r.reply, at: new Date().toISOString() },
      ];
      setTurns(withReply);
      void persist(withReply).catch(() => {});
      setWait(null);
      setIdleSince(Date.now());
      setIdle(false);
    } catch {
      if (id !== request.current) return;
      setAnnounce('');
      setWait('failed');
    }
  };
  // The clock only runs while a reply is on its way.
  useEffect(() => {
    if (wait !== 'thinking') return;
    const t = window.setInterval(() => setClock(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [wait]);
  const phase = replyPhase(sentAt ? Math.max(0, clock - sentAt) : 0);
  const pause = () => {
    speech.stop();
    hearing.cancel();
    setOverlay('paused');
  };
  const leave = () => {
    speech.stop();
    hearing.cancel();
    if (mine === 0) onDiscard();
    else setOverlay('leave');
  };
  // Like a real conversation: when you stop talking, your turn ends. But people pause mid-thought,
  // so the wait is generous (about three seconds), and longer still when the last word leaves the
  // sentence open ("and", "so", "the", "um").
  useEffect(() => {
    if (!voice || hearing.state !== 'listening' || !hearing.interim.trim()) return;
    const t = window.setTimeout(() => hearing.finish(), pauseFor(hearing.interim));
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice, hearing.state, hearing.interim]);
  const autoSent = useRef<string | null>(null);
  // Before your words go, Grid checks them for likely mishearings ("park designer" for "product
  // designer") against what it knows about you. A suggestion is only ever offered: you accept it,
  // keep what you said, or say it again. Nothing is changed without you.
  const [fix, setFix] = useState<{ heard: string; text: string; changes: HearingChange[] } | null>(
    null,
  );
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    if (!voice || hearing.state !== 'heard' || wait) return;
    const t = hearing.text.trim();
    const key = `${current?.at}:${t}`;
    if (!t || autoSent.current === key) return;
    autoSent.current = key;
    void (async () => {
      setChecking(true);
      let found: { text: string; changes: HearingChange[] } | null = null;
      try {
        const r = await Promise.race([
          jsonRequest('/api/ai/practice', {
            scenario_id: scenario.id,
            chat_id: chatId || null,
            turns,
            check: t,
            ...(demoState ? { demoState } : {}),
          }),
          new Promise<never>((_, fail) =>
            window.setTimeout(() => fail(new Error('timeout')), 3500),
          ),
        ]);
        found = r.fix ?? null;
      } catch {
        // A slow or failed check never holds up the conversation: send what was heard.
      }
      setChecking(false);
      if (autoSent.current !== key) return;
      if (found?.changes?.length) setFix({ heard: t, ...found });
      else void send(t, 'voice');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice, hearing.state, hearing.text, wait]);
  const resolveFix = (use: 'fix' | 'mine' | 'again') => {
    const f = fix;
    setFix(null);
    if (!f) return;
    if (use === 'again') {
      autoSent.current = null;
      hearing.start();
    } else void send(use === 'fix' ? f.text : f.heard, 'voice');
  };

  const notYet = () => {
    hearing.cancel();
    setIdleSince(Date.now());
  };

  // Escape pauses; it never closes the room.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (overlay === 'leave') {
        e.preventDefault();
        setOverlay(null);
        setConfirmDelete(false);
      } else if (!overlay) {
        e.preventDefault();
        speech.stop();
        hearing.cancel();
        setOverlay('paused');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [speech, hearing, overlay]);

  // The conversation's state, in words, with one colour each.
  const st: { label: string; tone: 'them' | 'you' | 'listen' | 'check' | 'wait' | 'error' } =
    wait === 'thinking'
      ? {
          label:
            phase === 'received'
              ? sentVia === 'voice'
                ? 'Got it'
                : 'Sent'
              : phase === 'reading'
                ? written
                  ? `${partner} is reading your message`
                  : `${partner} is taking in what you said`
                : phase === 'thinking'
                  ? `${partner} is thinking`
                  : phase === 'slow'
                    ? `${partner} is still thinking`
                    : 'Taking longer than usual',
          tone: phase === 'received' ? 'you' : 'wait',
        }
      : wait === 'failed'
        ? { label: `Couldn’t reach ${partner}`, tone: 'error' }
        : speech.speaking
          ? { label: `${partner} is speaking`, tone: 'them' }
          : revealing
            ? { label: `${partner} is replying`, tone: 'them' }
            : listening
              ? { label: 'Listening', tone: 'listen' }
              : hearing.state === 'heard'
                ? { label: 'Check what I heard', tone: 'check' }
                : { label: firstMessage ? 'Your message' : 'Your turn', tone: 'you' };

  // Microphone problems, in plain words, with what you can do about each.
  const problem: { title: string; body: string; retry: boolean } | null =
    hearing.problem === 'blocked'
      ? {
          title: 'The microphone is blocked',
          body: 'Your browser isn’t letting GRID hear you. You can allow it in the site settings, or carry on by typing.',
          retry: false,
        }
      : hearing.problem === 'no-mic'
        ? {
            title: 'No microphone found',
            body: 'Plug one in and try again, or carry on by typing.',
            retry: true,
          }
        : hearing.problem === 'offline'
          ? {
              title: 'Speech needs a connection',
              body: 'It looks like you’re offline. Typing works without one.',
              retry: true,
            }
          : hearing.problem === 'nothing'
            ? {
                title: 'I didn’t hear anything that time',
                body: 'No problem. Try again when you’re ready.',
                retry: true,
              }
            : hearing.problem === 'other'
              ? {
                  title: 'Speech didn’t start',
                  body: 'Something went wrong on the browser’s side. Try again, or type.',
                  retry: true,
                }
              : null;

  const fade = reduce
    ? {}
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.28, ease: [0.16, 1, 0.3, 1] as const },
      };
  const role = real ? `practice version of ${partner}` : 'practice partner';
  // State belongs to whoever it describes: Sam's next to Sam, yours next to your reply.
  const theirState: { text: string; tone: 'them' | 'wait' } | null = speech.speaking
    ? { text: 'Speaking', tone: 'them' }
    : revealing
      ? { text: 'Typing', tone: 'them' }
      : wait === 'thinking' && phase !== 'received'
        ? {
            text:
              phase === 'reading'
                ? written
                  ? 'Reading your message'
                  : 'Taking in what you said'
                : phase === 'thinking'
                  ? 'Thinking'
                  : phase === 'slow'
                    ? 'Still thinking'
                    : 'Taking longer than usual',
            tone: 'wait',
          }
        : null;
  // While Sam is taking their turn, Sam's previous line steps back.
  const theirTurn = wait === 'thinking' && phase !== 'received';
  const yourState: { text: string; dot: string; pulse?: boolean } | null =
    wait === 'thinking'
      ? { text: sentVia === 'voice' ? 'Got it' : 'Sent', dot: 'bg-[#1f8a5b]' }
      : wait === 'failed'
        ? { text: `Didn’t reach ${partner}`, dot: 'bg-danger' }
        : listening
          ? { text: 'Listening', dot: 'bg-[#d14b4b]', pulse: true }
          : hearing.state === 'heard'
            ? { text: 'Check what I heard', dot: 'bg-warn-mark' }
            : speech.speaking || revealing
              ? null
              : { text: firstMessage ? 'Your message' : 'Your turn', dot: 'bg-[#1f8a5b]' };
  // Hints, one step at a time. Step 2 is skipped when there is nothing grounded to offer.
  const nextStep = helpStep === 1 && !hint.prompt ? 3 : helpStep + 1;
  const nextLabel =
    nextStep === 2
      ? 'Something of yours to draw on'
      : nextStep === 3
        ? 'A simple structure'
        : 'An outline to fill in';
  const portrait = (size: number) =>
    real ? <Face name={partner} size={size} /> : <PartnerPortrait name={partner} size={size} />;

  return (
    <>
      {/* Zone 1: session context. Where you are, what you're trying, and how to stop. */}
      <Bar
        left={
          <button type="button" className={barButton} onClick={leave}>
            <ArrowLeft size={16} aria-hidden="true" /> Leave
          </button>
        }
        title={
          focus ? (
            <span title={focus}>
              <span className="text-muted">Trying: </span>
              <span className="text-fg">{focus}</span>
            </span>
          ) : (
            scenario.title
          )
        }
        right={
          <>
            {canSpeak() && (
              <button
                type="button"
                className={barButton}
                aria-pressed={audio}
                onClick={() => {
                  if (audio) speech.stop();
                  setAudio(!audio);
                }}
                title={
                  audio ? `Stop reading ${partner}’s lines aloud` : `Read ${partner}’s lines aloud`
                }
              >
                {audio ? (
                  <Volume2 size={16} aria-hidden="true" />
                ) : (
                  <VolumeX size={16} aria-hidden="true" />
                )}
                <span className="sr-only">
                  {audio ? `${partner}’s voice on` : `${partner}’s voice off`}
                </span>
              </button>
            )}
            {audio && <VoiceSwitch className={barButton} onChange={() => speech.stop()} />}
            <button type="button" className={barButton} onClick={pause}>
              <Pause size={16} aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Pause</span>
            </button>
            <Button
              size="sm"
              variant="secondary"
              disabled={mine === 0 || wait === 'thinking'}
              title={mine === 0 ? 'Say something first' : undefined}
              onClick={() => {
                speech.stop();
                hearing.cancel();
                onFinish();
              }}
            >
              Finish
            </Button>
          </>
        }
      />
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      <p className="sr-only" aria-live="polite">
        {st.label}
      </p>

      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-center px-5 py-8 sm:px-8 sm:py-12">
          {focus && (
            // On phones the bar has no room for the intention, so it sits here, quietly.
            <p className="mb-6 truncate text-small text-muted sm:hidden">
              Trying: <span className="text-fg">{focus}</span>
            </p>
          )}
          {/* Zone 2: the conversation. Sam, Sam's state, and what Sam said. */}
          <section
            aria-label={`${partner} said`}
            className="grid grid-cols-[48px_minmax(0,1fr)] gap-x-4 sm:grid-cols-[64px_minmax(0,1fr)] sm:gap-x-5"
          >
            <div className="pt-1">
              <span className="sm:hidden">{portrait(48)}</span>
              <span className="hidden sm:block">{portrait(64)}</span>
            </div>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-x-2 text-ui">
                <span className="font-semibold">{partner}</span>
                <span className="text-muted">{role}</span>
                {theirState && (
                  <span className="flex items-center gap-1.5 text-muted">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        theirState.tone === 'them' ? 'bg-accent' : 'bg-muted',
                      )}
                    />
                    {theirState.text}
                    {speech.speaking && (
                      <button
                        type="button"
                        onClick={speech.stop}
                        className="ml-1 font-semibold text-accent"
                        aria-label="Skip the audio"
                      >
                        Skip
                      </button>
                    )}
                  </span>
                )}
                {phase === 'stalled' && wait === 'thinking' && (
                  <button
                    type="button"
                    className="font-semibold text-accent"
                    onClick={() => void reply(turns)}
                  >
                    Send again
                  </button>
                )}
              </p>
              {/* Sam's previous line steps back while Sam takes their turn. A wrapper carries the dim,
                  because the line's own entrance animation sets its opacity inline. */}
              <div className={cn('transition-opacity duration-300', theirTurn && 'opacity-35')}>
                {current && (
                  <motion.blockquote
                    key={current.at}
                    {...fade}
                    onClick={() => revealing && setReveal({ at: current.at, n: tokens.length })}
                    className={cn(
                      'mt-2 max-w-[30ch] text-balance font-display tracking-[-0.01em]',
                      // Size and line height together: a separate leading-* is dropped by cn's merge.
                      firstMessage
                        ? 'text-section/[1.3] sm:text-page/[1.28]'
                        : 'text-page/[1.22] sm:text-page/[1.18]',
                    )}
                  >
                    {tokens.map((w, i) => (
                      <span
                        key={i}
                        className={cn(
                          'transition-opacity duration-200',
                          i < shownWords ? 'opacity-100' : 'opacity-0',
                        )}
                      >
                        {w}
                        {i < tokens.length - 1 ? ' ' : ''}
                      </span>
                    ))}
                    {/\[silence\]/.test(current.text) && (
                      <span className="mt-2 block font-sans text-ui tracking-normal text-muted">
                        (They go quiet.)
                      </span>
                    )}
                  </motion.blockquote>
                )}
              </div>
              {theirTurn && <TypingIndicator still={!!reduce} />}
              {speech.speaking && speech.progress !== null && (
                <span
                  className="mt-3 block h-[2px] w-24 overflow-hidden rounded-full bg-line"
                  aria-hidden="true"
                >
                  <span
                    className="block h-full rounded-full bg-accent transition-[width] duration-200 ease-out"
                    style={{ width: `${Math.round(speech.progress * 100)}%` }}
                  />
                </span>
              )}
            </div>
          </section>

          {/* Zone 3: your response. Aligned with Sam's words, a light line rather than another card. */}
          <section aria-label="Your response" className="mt-9 sm:ml-[84px]">
            {yourState && (
              <p className="mb-2 flex items-center gap-1.5 text-small font-semibold text-muted">
                <span
                  aria-hidden="true"
                  className={cn('h-1.5 w-1.5 rounded-full', yourState.dot)}
                />
                {yourState.text}
              </p>
            )}
            <div
              className={cn(
                'border-l-2 pl-4 transition-colors',
                listening
                  ? 'border-[#d14b4b]'
                  : hearing.state === 'heard'
                    ? 'border-warn-mark'
                    : 'border-line',
              )}
            >
              {pending.map((t, i) => (
                <motion.p
                  key={t.at + i}
                  {...fade}
                  className="whitespace-pre-line text-title leading-relaxed"
                >
                  {t.text}
                </motion.p>
              ))}
              {wait === 'failed' && (
                <div
                  role="alert"
                  className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-ui"
                >
                  <span className="text-muted">What you said is safe.</span>
                  <Button size="sm" variant="secondary" onClick={() => void reply(turns)}>
                    Send again
                  </Button>
                </div>
              )}

              {!wait &&
                (voice && problem ? (
                  <div role="status">
                    <p className="flex items-center gap-2 text-title font-semibold">
                      <MicOff size={16} aria-hidden="true" className="text-muted" /> {problem.title}
                    </p>
                    <p className="mt-1 text-ui text-muted">{problem.body}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {problem.retry && (
                        <Button
                          size="sm"
                          onClick={() => {
                            hearing.setProblem(null);
                            hearing.start();
                          }}
                        >
                          <Mic size={14} aria-hidden="true" /> Try again
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant={problem.retry ? 'ghost' : 'primary'}
                        onClick={() => {
                          hearing.setProblem(null);
                          setInput('type');
                        }}
                      >
                        <Keyboard size={14} aria-hidden="true" /> Type instead
                      </Button>
                    </div>
                  </div>
                ) : voice ? (
                  fix ? (
                    <FixSuggestion fix={fix} onResolve={resolveFix} />
                  ) : hearing.state === 'heard' ? (
                    <div>
                      <p className="min-h-[2.6em] text-section leading-relaxed text-muted">
                        {hearing.text}
                      </p>
                      {checking && (
                        <p className="mt-1 text-small text-muted">Checking what I heard…</p>
                      )}
                    </div>
                  ) : listening ? (
                    <div>
                      <p className="min-h-[2.6em] text-section leading-relaxed" aria-live="off">
                        {hearing.interim || <span className="text-muted">Go ahead…</span>}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                        <p className="text-small text-muted">
                          Take your time. {partner} answers after a short pause.
                        </p>
                        <Button variant="ghost" onClick={notYet}>
                          Not yet
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => {
                          speech.stop();
                          setHelpStep(0);
                          setIdle(false);
                          hearing.start();
                        }}
                        aria-label={
                          speech.speaking ? `Interrupt ${partner} and answer` : `Answer ${partner}`
                        }
                        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand text-brand-fg transition-colors hover:bg-accent-strong focus-visible:ring-4 focus-visible:ring-accent/30"
                      >
                        <Mic size={22} aria-hidden="true" />
                      </button>
                      <span className="text-title font-semibold">
                        {speech.speaking ? 'Jump in any time' : 'Tap to answer'}
                      </span>
                    </div>
                  )
                ) : (
                  <form
                    className="flex items-end gap-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void send(draft, 'text');
                    }}
                  >
                    <label htmlFor="practice-input" className="sr-only">
                      {firstMessage ? `Your message to ${partner}` : `Your reply to ${partner}`}
                    </label>
                    <textarea
                      id="practice-input"
                      // Mounts when you choose to type, so focus lands where you're about to write.
                      autoFocus
                      className="min-w-0 flex-1 resize-none bg-transparent text-title leading-relaxed outline-none placeholder:text-muted"
                      rows={
                        firstMessage ? 7 : Math.min(6, Math.max(1, Math.ceil(draft.length / 54)))
                      }
                      value={draft}
                      onChange={(e) => {
                        setDraft(e.target.value);
                        setIdleSince(Date.now());
                        setIdle(false);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey && !firstMessage) {
                          e.preventDefault();
                          void send(draft, 'text');
                        }
                      }}
                      placeholder={
                        firstMessage ? 'Write it the way you’d send it…' : `Reply to ${partner}…`
                      }
                      maxLength={2000}
                    />
                    <Button
                      type="submit"
                      size="icon"
                      aria-label={`Send to ${partner}`}
                      disabled={!draft.trim()}
                    >
                      <ArrowUp size={16} aria-hidden="true" />
                    </Button>
                  </form>
                ))}
            </div>

            {/* A hint, only when asked for: GRID's voice, set apart from yours by a rule, not a card. */}
            {!wait && helpStep > 0 && (
              <motion.div
                {...fade}
                key={helpStep}
                className="mt-5 border-l-2 border-accent pl-4"
                aria-live="polite"
              >
                <p className="flex items-center gap-1.5 text-caption font-semibold text-accent-strong dark:text-accent">
                  <Lightbulb size={13} aria-hidden="true" /> Hint from GRID
                </p>
                {helpStep === 1 && <p className="mt-1 text-body leading-relaxed">{hint.cue}</p>}
                {helpStep === 2 && hint.prompt && (
                  <>
                    <p className="mt-1 text-body leading-relaxed">{hint.prompt.text}</p>
                    <p className="mt-0.5 text-caption text-muted">{hint.prompt.basis}</p>
                  </>
                )}
                {helpStep === 3 && <p className="mt-1 text-body leading-relaxed">{hint.shape}</p>}
                {helpStep === 4 && (
                  <>
                    <p className="mt-1 text-body italic leading-relaxed">{hint.frame}</p>
                    <p className="mt-0.5 text-caption text-muted">
                      Fill the gaps with your own words.
                    </p>
                  </>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-small font-semibold">
                  {helpStep < 4 && (
                    <button
                      type="button"
                      className="text-accent-strong dark:text-accent"
                      onClick={() => setHelpStep(nextStep)}
                    >
                      {nextLabel}
                    </button>
                  )}
                  <button
                    type="button"
                    className="text-muted hover:text-fg"
                    onClick={() => setHelpStep(0)}
                  >
                    Got it
                  </button>
                </div>
              </motion.div>
            )}

            {showEarlier && earlier.length > 0 && (
              <ol
                className="mt-6 flex flex-col gap-3 border-t border-line pt-5"
                aria-label="The conversation so far"
              >
                {earlier.map((t, i) => (
                  <li key={i} className="text-body leading-relaxed">
                    <span className="font-semibold">{t.role === 'you' ? 'You' : partner}: </span>
                    <span
                      className={cn(
                        'whitespace-pre-line',
                        t.role === 'you' ? 'text-fg' : 'text-muted',
                      )}
                    >
                      {clean(t.text)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* Zone 4: optional support, in one quiet row along the bottom. */}
        <div className="sticky bottom-0 border-t border-line bg-bg/95 backdrop-blur-sm">
          <div className="mx-auto flex min-h-12 w-full max-w-[720px] items-center gap-x-5 whitespace-nowrap px-5 text-small font-semibold sm:px-8">
            {earlier.length > 0 && !firstMessage && (
              <button
                type="button"
                className="text-muted hover:text-fg"
                aria-expanded={showEarlier}
                onClick={() => setShowEarlier(!showEarlier)}
              >
                {showEarlier ? (
                  'Hide'
                ) : (
                  <>
                    <span className="sm:hidden">History</span>
                    <span className="hidden sm:inline">Conversation so far</span>
                  </>
                )}
              </button>
            )}
            {!wait && (voice ? !listening && hearing.state !== 'heard' : true) && (
              <button
                type="button"
                className="text-muted hover:text-fg"
                onClick={() => {
                  hearing.cancel();
                  setInput(voice ? 'type' : 'speak');
                }}
                disabled={!voice && !canHear()}
              >
                {voice ? 'Type' : 'Speak'}
                <span className="hidden sm:inline"> instead</span>
              </button>
            )}
            <span className="ml-auto" />
            {!wait && helpStep === 0 && needHelp && (
              <motion.button
                {...fade}
                type="button"
                onClick={() => {
                  if (listening) hearing.cancel();
                  setHelpStep(1);
                }}
                className="inline-flex items-center gap-1.5 text-accent"
              >
                <Lightbulb size={14} aria-hidden="true" /> <span className="sm:hidden">Hint</span>
                <span className="hidden sm:inline">Want a hint?</span>
              </motion.button>
            )}
          </div>
        </div>
      </main>

      {overlay === 'paused' && (
        // Paused hides the conversation on purpose: a real break, not a modal over the moment.
        <div
          className="absolute inset-0 z-20 flex items-center justify-center bg-bg px-5"
          role="alertdialog"
          aria-labelledby="overlay-title"
          aria-describedby="overlay-desc"
        >
          <div className="flex w-full max-w-[380px] flex-col gap-2">
            <p id="overlay-title" className="font-display text-page">
              Taking a breather
            </p>
            <p id="overlay-desc" className="mb-3 text-body leading-relaxed text-muted">
              {partner} will wait, and nothing you’ve said is lost. Come back when you’re ready.
            </p>
            <Button
              autoFocus
              onClick={() => {
                setOverlay(null);
                setIdleSince(Date.now());
                setIdle(false);
              }}
            >
              <Play size={15} aria-hidden="true" /> Back to the conversation
            </Button>
            {mine > 0 && (
              <Button variant="secondary" onClick={onFinish}>
                Finish and see what stood out
              </Button>
            )}
            {mine > 0 && (
              <Button variant="ghost" onClick={onLeave}>
                Save and step away
              </Button>
            )}
            <button
              type="button"
              className="mt-1 self-center text-ui font-semibold text-muted hover:text-fg"
              onClick={() => {
                setOverlay(null);
                onRestart();
              }}
            >
              <RotateCcw size={13} aria-hidden="true" className="mr-1 inline" />
              Start this attempt fresh
            </button>
          </div>
        </div>
      )}

      {overlay === 'leave' && (
        // Leaving is a decision about this moment, so it's a dialog over the conversation, not a page.
        <div className="absolute inset-0 z-20 flex items-end justify-center px-4 pb-4 sm:items-center sm:pb-0">
          <motion.div
            className="absolute inset-0 bg-[rgba(16,20,32,0.42)]"
            aria-hidden="true"
            onClick={() => {
              setOverlay(null);
              setConfirmDelete(false);
            }}
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.18 }}
          />
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="leave-title"
            aria-describedby="leave-desc"
            className="relative w-full max-w-[440px] rounded-card bg-surface p-6 shadow-float"
            initial={reduce ? false : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <h2 id="leave-title" className="text-center font-display text-section leading-tight">
              Step away for now?
            </h2>
            <p id="leave-desc" className="mt-1.5 text-center text-body leading-relaxed text-muted">
              That’s fine. Real conversations don’t always happen in one go.
            </p>
            {/* What happens, stated as results rather than system behaviour. */}
            <ul className="mx-auto mt-4 flex w-fit flex-col gap-2.5 text-body leading-snug">
              <li className="flex gap-2.5">
                <Check size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-[#1f8a5b]" />
                <span>
                  Your {mine} {mine === 1 ? 'turn' : 'turns'} with {partner}{' '}
                  {mine === 1 ? 'is' : 'are'} saved, right where you stopped.
                </span>
              </li>
              <li className="flex gap-2.5">
                <Check size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-[#1f8a5b]" />
                <span>It waits at the top of Learn. Pick it up whenever you like.</span>
              </li>
              <li className="flex gap-2.5">
                <Check size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-[#1f8a5b]" />
                <span className="text-muted">
                  Nothing goes into your practice history until you finish and decide to keep it.
                </span>
              </li>
            </ul>
            {/* Stacked and centred: the main choice on top, full width. */}
            <div className="mt-6 flex flex-col items-stretch gap-2">
              <Button autoFocus onClick={onLeave}>
                Save and step away
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setOverlay(null);
                  setConfirmDelete(false);
                }}
              >
                Keep talking
              </Button>
            </div>
            <div className="mt-4 border-t border-line pt-3 text-center text-ui">
              {!confirmDelete ? (
                <button
                  type="button"
                  className="font-semibold text-muted hover:text-danger"
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete this attempt instead
                </button>
              ) : (
                <div
                  className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2"
                  role="group"
                  aria-label="Confirm delete"
                >
                  <span>
                    This deletes your {mine} {mine === 1 ? 'turn' : 'turns'} for good.
                  </span>
                  <button type="button" className="font-semibold text-danger" onClick={onDiscard}>
                    Delete
                  </button>
                  <button
                    type="button"
                    className="font-semibold text-muted hover:text-fg"
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </>
  );
}

/** Three soft dots, the familiar sign that the other person is composing a reply. */
function TypingIndicator({ still }: { still: boolean }) {
  return (
    <span
      className="mt-4 inline-flex items-center gap-1 rounded-full bg-surface-2 px-3 py-2.5"
      aria-hidden="true"
    >
      {[0, 1, 2].map((i) =>
        still ? (
          <span key={i} className="h-1.5 w-1.5 rounded-full bg-muted" />
        ) : (
          <motion.span
            key={i}
            className="h-1.5 w-1.5 rounded-full bg-muted"
            animate={{ opacity: [0.25, 1, 0.25] }}
            transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.18, ease: 'easeInOut' }}
          />
        ),
      )}
    </span>
  );
}

/* ---------- Debrief: intention → what you said → what GRID noticed → what you keep ---------- *
 * Four kinds of statement, kept visibly apart: your own view, your words, GRID's observations, and
 * GRID's suggestions. Only what you choose is kept, and observations you reject are saved as
 * rejected rather than silently becoming part of your history.
 */
const FEELINGS = [
  ['rough', 'Rough'],
  ['okay', 'Okay'],
  ['good', 'Good'],
] as const;
const TRIED = [
  ['yes', 'Yes'],
  ['partly', 'Partly'],
  ['not-yet', 'Not this time'],
] as const;
/** Does an observation speak to what the learner set out to try? Words only, as in observe(). */
function relates(focus: string | null, m: { note: string; kind: string }) {
  if (!focus) return false;
  const f = focus.toLowerCase();
  if (/story|second|short|brief|concise|long|sentence|ramble/.test(f))
    return m.kind === 'harder' || /words/.test(m.note);
  if (/question|\bask\b|curious/.test(f)) return /handed the conversation|question/.test(m.note);
  if (/thank|why|purpose|apolog|open/.test(f)) return /opened|starts|how you/.test(m.note);
  if (/pick|listen|follow|build on|said/.test(f)) return /picked up|took up/.test(m.note);
  return false;
}
function Debrief({
  scenario,
  chatId,
  turns,
  focus,
  attempt,
  demoState,
  onKeep,
  onDiscard,
}: {
  scenario: Scenario;
  chatId?: string | null;
  turns: PracticeTurn[];
  focus: string | null;
  attempt: number;
  demoState?: unknown;
  onKeep: (fb: PracticeFeedback, again: boolean) => Promise<void>;
  onDiscard: () => void;
}) {
  const [fb, setFb] = useState<PracticeFeedback | null>(null);
  const [failed, setFailed] = useState(false);
  const [feeling, setFeeling] = useState<'rough' | 'okay' | 'good' | null>(null);
  const [tried, setTried] = useState<'yes' | 'partly' | 'not-yet' | null>(null);
  const [keep, setKeep] = useState<string[]>([]);
  const [own, setOwn] = useState('');
  const [disputed, setDisputed] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // Two screens: your reflection first, then the results (score and next steps), always shown
  // before you leave. Nothing is saved until you leave the results screen.
  const [stage, setStage] = useState<'reflect' | 'results'>('reflect');
  const mine = turns.filter((t) => t.role === 'you').length;
  const written = scenario.mode === 'written';
  const load = async () => {
    setFailed(false);
    try {
      const r = await jsonRequest('/api/ai/practice', {
        scenario_id: scenario.id,
        chat_id: chatId || null,
        turns,
        finish: true,
        focus,
        ...(demoState ? { demoState } : {}),
      });
      setFb(r.feedback);
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => {
    queueMicrotask(() => void load());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Observations about what you set out to try come first.
  const moments = (fb?.moments || [])
    .map((m, i) => ({ ...m, i, rel: relates(focus, m) }))
    .sort((a, b) => Number(b.rel) - Number(a.rel));
  const ideas = useMemo(() => (fb?.next || []).filter((x) => x !== focus), [fb, focus]);
  const save = async (again: boolean) => {
    setBusy(true);
    const ownNote = own.trim();
    await onKeep(
      {
        ...(fb || emptyFeedback),
        focus,
        disputed,
        self: {
          feeling,
          tried: focus ? tried : null,
          keep: [...keep, ...(ownNote ? [ownNote] : [])].slice(0, 4),
          note: '',
        },
      },
      again,
    );
    setBusy(false);
  };
  const toggleKeep = (k: string) =>
    setKeep((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));
  const pill = (key: string, on: boolean, onClick: () => void, children: ReactNode) => (
    <button
      key={key}
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        'h-10 rounded-full border px-4 text-body font-semibold transition-colors',
        on ? 'border-fg bg-fg text-bg' : 'border-line hover:border-line-strong',
      )}
    >
      {children}
    </button>
  );

  return (
    <>
      <Bar
        left={
          <span className="px-3 text-ui font-semibold">
            {stage === 'results' ? 'Your results' : 'Looking back'}
          </span>
        }
        title={scenario.title}
      />
      {stage === 'results' ? (
        <main id="debrief-main" className="flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-[640px] flex-col gap-8 px-5 py-8 sm:py-10">
            <header>
              <p className="text-small font-semibold text-muted">
                {mine} {mine === 1 ? 'turn' : 'turns'} with {scenario.partner}
              </p>
              <h1 className="mt-1 font-display text-page leading-tight">Your results</h1>
              <p className="mt-1 text-ui text-muted">
                How this practice went, and what to do next. Add the steps you’ll take to your
                actions on Home.
              </p>
            </header>
            {!fb && !failed && <p className="text-ui text-muted">Scoring your answers…</p>}
            {fb && !fb.score && (
              <p className="text-ui text-muted">
                There wasn’t enough said to score this one. Next time, answer at least one question
                in a full sentence or two.
              </p>
            )}
            {fb?.score && <ScoreCard score={fb.score} partner={scenario.partner} />}

            {(() => {
              const steps = [...(fb?.prep?.steps || []), ...(fb?.score?.steps || [])].filter(
                (x, i, a) => a.indexOf(x) === i,
              );
              if (!steps.length) return null;
              return (
                <section aria-labelledby="prep-title">
                  <h2 id="prep-title" className="text-section">
                    Next steps{fb?.prep ? ` for ${fb.prep.for}` : ''}
                  </h2>
                  <p className="mt-1 text-ui text-muted">
                    From what you talked through with {scenario.partner}
                    {fb?.score ? ' and where your score was lowest' : ''}. Add the ones you’ll do to
                    your actions; they show up on Home.
                  </p>
                  <ol className="mt-3 flex flex-col gap-1.5">
                    {steps.map((k) => (
                      <li key={k}>
                        <StepRow text={k} from={`From practice with ${scenario.partner}`} />
                      </li>
                    ))}
                  </ol>
                </section>
              );
            })()}

            <div className="flex flex-col gap-2 border-t border-line pt-5 sm:flex-row-reverse sm:justify-start">
              <Button onClick={() => void save(false)} disabled={busy}>
                Done
              </Button>
              <Button variant="secondary" onClick={() => void save(true)} disabled={busy}>
                <RotateCcw size={14} aria-hidden="true" /> Practise again
              </Button>
              <Button variant="ghost" onClick={() => setStage('reflect')} disabled={busy}>
                Back to your reflection
              </Button>
            </div>
          </div>
        </main>
      ) : (
        <main id="debrief-main" className="flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-[640px] flex-col gap-10 px-5 py-8 sm:py-10">
            <header>
              <p className="text-small font-semibold text-muted">
                {mine}{' '}
                {written ? (mine === 1 ? 'message' : 'messages') : mine === 1 ? 'turn' : 'turns'}{' '}
                with {scenario.partner}
                {attempt > 1 ? ` · attempt ${attempt}` : ''}
              </p>
              <h1 className="mt-1 font-display text-page leading-tight">Your view first</h1>
            </header>

            <section aria-labelledby="self-title" className="-mt-4 flex flex-col gap-5">
              <h2 id="self-title" className="sr-only">
                Your view
              </h2>
              {focus && (
                <div>
                  <p className="text-ui text-muted">You set out to try</p>
                  <p className="mt-0.5 text-title font-semibold leading-snug">{focus}</p>
                  <p className="mt-3 text-body">Did you get to try it?</p>
                  <div
                    className="mt-2 flex flex-wrap gap-2"
                    role="radiogroup"
                    aria-label="Did you get to try it?"
                  >
                    {TRIED.map(([v, label]) =>
                      pill(v, tried === v, () => setTried(tried === v ? null : v), label),
                    )}
                  </div>
                </div>
              )}
              <div>
                <p className="text-body">How did it feel?</p>
                <div
                  className="mt-2 flex flex-wrap gap-2"
                  role="radiogroup"
                  aria-label="How it felt"
                >
                  {FEELINGS.map(([v, label]) =>
                    pill(v, feeling === v, () => setFeeling(feeling === v ? null : v), label),
                  )}
                </div>
              </div>
            </section>

            <section aria-labelledby="noticed-title">
              <h2 id="noticed-title" className="text-section">
                What GRID noticed in your words
              </h2>
              <p className="mt-1 text-ui text-muted">
                GRID only sees the words: questions, length, what you picked up from{' '}
                {scenario.partner}. Not tone, warmth or how it landed. Mark anything that doesn’t
                fit.
              </p>
              {!fb && !failed && (
                <p className="mt-3 text-ui text-muted">Reading back through it…</p>
              )}
              {failed && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-ui">
                  <p className="flex-1 text-muted">
                    Couldn’t put the observations together. Your conversation is still here.
                  </p>
                  <Button size="sm" variant="secondary" onClick={() => void load()}>
                    Try again
                  </Button>
                </div>
              )}
              {fb && moments.length === 0 && (
                <p className="mt-3 text-ui text-muted">
                  Nothing specific to point to in a conversation this short.
                </p>
              )}
              {moments.length > 0 && (
                <ul className="mt-4 flex flex-col gap-3">
                  {moments.map((m) => {
                    const off = disputed.includes(m.i);
                    return (
                      <li
                        key={m.i}
                        className={cn(
                          'rounded-field border border-line px-4 py-3.5 transition-opacity',
                          off && 'opacity-55',
                        )}
                      >
                        {(m.rel || m.kind === 'harder') && (
                          <p className="mb-2 text-caption font-semibold text-muted">
                            {m.rel ? 'About what you tried' : 'Where it got harder'}
                          </p>
                        )}
                        <p className="text-caption font-semibold text-muted">You said</p>
                        <p className="mt-0.5 text-body leading-relaxed">“{m.quote}”</p>
                        <p className="mt-2.5 text-caption font-semibold text-muted">GRID noticed</p>
                        <p className="mt-0.5 text-body text-muted">
                          {m.note}
                          {off && ' (You said this doesn’t fit, so it won’t be treated as true.)'}
                        </p>
                        <button
                          type="button"
                          aria-pressed={off}
                          onClick={() =>
                            setDisputed((d) =>
                              d.includes(m.i) ? d.filter((x) => x !== m.i) : [...d, m.i],
                            )
                          }
                          className="-ml-2 mt-1.5 h-9 rounded-full px-2 text-small font-semibold text-muted hover:text-fg"
                        >
                          {off ? 'Undo' : 'Doesn’t fit'}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-labelledby="keep-title">
              <h2 id="keep-title" className="text-section">
                Anything to keep for next time?
              </h2>
              <p className="mt-1 text-ui text-muted">
                Kept notes come back when you next practise, and before real conversations they fit.
                Keep none if none are useful.
              </p>
              <div className="mt-3 flex flex-col gap-1.5">
                {focus && (
                  <KeepRow
                    text={focus}
                    note="What you tried this time"
                    on={keep.includes(focus)}
                    toggle={() => toggleKeep(focus)}
                  />
                )}
                {ideas.map((k) => (
                  <KeepRow
                    key={k}
                    text={k}
                    note="GRID’s suggestion"
                    on={keep.includes(k)}
                    toggle={() => toggleKeep(k)}
                  />
                ))}
                <label htmlFor="own-note" className="mt-2 text-ui font-semibold">
                  In your own words
                </label>
                <input
                  id="own-note"
                  className="field h-11 px-3.5 py-2 text-body"
                  value={own}
                  maxLength={200}
                  onChange={(e) => setOwn(e.target.value)}
                  placeholder="e.g. Pause before answering the hard question"
                />
              </div>
            </section>

            <section>
              <button
                type="button"
                aria-expanded={showAll}
                onClick={() => setShowAll(!showAll)}
                className="inline-flex h-10 items-center gap-1 text-ui font-semibold text-accent"
              >
                The whole conversation
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className={cn('transition-transform', showAll && 'rotate-180')}
                />
              </button>
              {showAll && <Transcript turns={turns} partner={scenario.partner} />}
            </section>

            <div className="flex flex-col gap-3 border-t border-line pt-5">
              <div className="flex flex-wrap justify-end items-center gap-2">
                <Button
                  onClick={() => {
                    setStage('results');
                    document.getElementById('debrief-main')?.scrollTo({ top: 0 });
                  }}
                  disabled={busy}
                >
                  Keep and see your results <ArrowRight size={14} aria-hidden="true" />
                </Button>
                {!confirmDiscard ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(true)}
                    className="ml-auto h-10 rounded-full px-3 text-ui font-semibold text-muted hover:text-danger"
                  >
                    Don’t keep
                  </button>
                ) : (
                  <span className="ml-auto flex items-center gap-2 text-ui">
                    Delete this attempt?
                    <button type="button" className="font-semibold text-danger" onClick={onDiscard}>
                      Delete
                    </button>
                    <button
                      type="button"
                      className="font-semibold text-muted"
                      onClick={() => setConfirmDiscard(false)}
                    >
                      Cancel
                    </button>
                  </span>
                )}
              </div>
              <p className="text-small text-muted">
                Next you’ll see your score and next steps. Keeping saves the conversation text, your
                answers above, and GRID’s observations, with the ones you marked as not fitting
                labelled that way. Audio was never saved. You can delete it later from Learn.
              </p>
            </div>
          </div>
        </main>
      )}
    </>
  );
}
/** The rules-based practice score: overall, then each criterion with the words that show it. */
function ScoreCard({
  score,
  partner,
}: {
  score: NonNullable<PracticeFeedback['score']>;
  partner: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section aria-labelledby="score-title" className="card p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="score-title" className="text-section">
            Your score
          </h2>
          <p className="mt-1 max-w-[52ch] text-ui text-muted">
            Scored by rules on your own words with {partner}: the same answers always get the same
            score. It measures this practice, not you.
          </p>
          {score.note && (
            <p className="mt-2 max-w-[52ch] rounded-field bg-warn-soft px-3 py-2 text-small">
              {score.note}
            </p>
          )}
        </div>
        <p className="text-right">
          <span className="text-display font-semibold leading-none tracking-tight">
            {score.overall}
          </span>
          <span className="text-title text-muted">/100</span>
          <span className="block text-ui font-semibold text-accent">{score.band}</span>
        </p>
      </div>
      <ul className="mt-4 flex flex-col gap-2">
        {score.criteria.map((c) => (
          <li key={c.id} className="rounded-field border border-line px-4 py-3">
            <button
              type="button"
              aria-expanded={open === c.id}
              onClick={() => setOpen(open === c.id ? null : c.id)}
              className="flex w-full items-center gap-3 text-left"
            >
              <span className="min-w-0 flex-1 text-body font-semibold">{c.label}</span>
              <span className="flex gap-1" aria-label={`${c.score} out of 5`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <span
                    key={n}
                    className={cn(
                      'h-2 w-5 rounded-full',
                      n <= c.score ? 'bg-accent' : 'bg-surface-2',
                    )}
                  />
                ))}
              </span>
              <ChevronDown
                size={14}
                aria-hidden="true"
                className={cn('text-muted transition-transform', open === c.id && 'rotate-180')}
              />
            </button>
            {open === c.id && (
              <div className="mt-2 text-ui text-muted">
                <p>{c.why}</p>
                {c.quote && <p className="mt-1.5 text-body text-fg">“{c.quote}”</p>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One next step with "Add to my actions": saved to your plan, shown on Home. */
function StepRow({ text, from }: { text: string; from: string }) {
  const { state, command } = useWorkspace();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const added = hasStep(state.profile.plan, text);
  const add = async () => {
    const p = state.profile;
    const plan = addStep(p.plan, text, from);
    if (!plan) {
      toast({ text: 'Your actions are full. Tick one off on Home first.' });
      return;
    }
    setBusy(true);
    try {
      await command({
        action: 'profile',
        payload: {
          name: p.name,
          background: p.background,
          goal: p.goal,
          timezone: p.timezone,
          onboarded: p.onboarded,
          plan,
        },
      });
      toast({ text: 'Added to your actions on Home.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className={cn(
        'flex min-h-12 items-start gap-3 rounded-field border px-3.5 py-2.5 text-body',
        added ? 'border-accent bg-accent-soft' : 'border-line bg-surface',
      )}
    >
      <span className="min-w-0 flex-1 leading-snug">{text}</span>
      <Button
        size="sm"
        variant="secondary"
        disabled={added || busy}
        onClick={() => void add()}
        // White with a light grey outline: one quiet button per row, not a column of blue.
        className="shrink-0 border-line bg-surface hover:border-line-strong"
      >
        {added ? 'Added' : busy ? 'Adding…' : 'Add to my actions'}
      </Button>
    </div>
  );
}

function KeepRow({
  text,
  note,
  on,
  toggle,
}: {
  text: string;
  note: string;
  on: boolean;
  toggle: () => void;
}) {
  return (
    <label
      className={cn(
        'flex min-h-12 cursor-pointer items-start gap-3 rounded-field border px-3.5 py-2.5 text-body transition-colors',
        on ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-line-strong',
      )}
    >
      <input
        type="checkbox"
        className="mt-1 h-4.5 w-4.5 accent-accent"
        checked={on}
        onChange={toggle}
      />
      <span>
        <span className="block leading-snug">{text}</span>
        <span className="block text-small text-muted">{note}</span>
      </span>
    </label>
  );
}

function Transcript({ turns, partner }: { turns: PracticeTurn[]; partner: string }) {
  return (
    <ol className="mt-2 flex flex-col gap-2.5 text-body leading-relaxed">
      {turns.map((t, i) => (
        <li key={i}>
          <span className="font-semibold">{t.role === 'you' ? 'You' : partner}:</span>{' '}
          <span className={t.role === 'you' ? '' : 'text-muted'}>
            {t.text.replace(/\s*\[[^\]]*\]/g, '')}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Older sessions stored strengths/improve lists; newer ones store moments. Show whichever exists. */
export function FeedbackView({ feedback }: { feedback: PracticeFeedback; mode?: string }) {
  const moments = feedback.moments || [];
  const kept = feedback.self?.keep || [];
  return (
    <div className="flex flex-col gap-4">
      {feedback.self?.feeling && (
        <p className="text-ui">
          <span className="font-semibold">How it felt:</span>{' '}
          {FEELINGS.find(([v]) => v === feedback.self?.feeling)?.[1]}
        </p>
      )}
      {moments.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {moments.map((m, i) => (
            <li key={i} className={cn((feedback.disputed || []).includes(i) && 'opacity-50')}>
              <p className="text-body">“{m.quote}”</p>
              <p className="text-ui text-muted">
                {m.note}
                {(feedback.disputed || []).includes(i) ? ' (You said this didn’t fit.)' : ''}
              </p>
            </li>
          ))}
        </ul>
      )}
      {!moments.length && (feedback.strengths.length > 0 || feedback.improve.length > 0) && (
        <div className="flex flex-col gap-1.5">
          {/* Older sessions keep the review they were given, but it is marked as such: that version
              graded turns and could contradict the transcript below. */}
          <p className="text-small text-muted">
            Written by an earlier version of practice review. It could misread what you said, so
            check it against the conversation.
          </p>
          <ul className="flex flex-col gap-1.5 text-ui">
            {[...feedback.strengths, ...feedback.improve].map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </div>
      )}
      {kept.length > 0 && (
        <p className="text-ui">
          <span className="font-semibold">You kept:</span> {kept.join(' · ')}
        </p>
      )}
    </div>
  );
}

/** Kept sessions, newest first. */
export function PracticeHistory({
  limit,
  onOpen,
}: {
  limit?: number;
  onOpen: (s: PracticeSession) => void;
}) {
  const { state } = useWorkspace();
  const sessions = completedSessions(state);
  const list = limit ? sessions.slice(0, limit) : sessions;
  if (!list.length) return <p className="text-ui text-muted">Sessions you keep show up here.</p>;
  return (
    <ul className="card divide-y divide-line">
      {list.map((s) => {
        const sc = scenarioById(s.scenario_id);
        const person = s.person_id ? state.people.find((p) => p.id === s.person_id) : null;
        const kept = s.feedback?.self?.keep || [];
        return (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onOpen(s)}
              className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-surface-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-body font-semibold">
                  {sc?.title ||
                    (person
                      ? `Rehearsal for your chat with ${person.name.split(' ')[0]}`
                      : 'Rehearsal')}
                </p>
                <p className="truncate text-small text-muted">
                  {formatDate(s.completed_at || s.created_at, state.profile.timezone)} ·{' '}
                  {(() => {
                    const n = s.turns.filter((t) => t.role === 'you').length;
                    return `${n} ${n === 1 ? 'turn' : 'turns'}`;
                  })()}
                  {kept.length
                    ? ` · kept: ${kept[0]}${kept.length > 1 ? ` +${kept.length - 1} more` : ''}`
                    : ''}
                </p>
              </div>
              <ChevronDown size={14} aria-hidden="true" className="-rotate-90 text-muted" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** A kept session, read back: what was said, what was noticed, what you kept. */
export function SessionReview({
  session,
  onClose,
}: {
  session: PracticeSession;
  onClose: () => void;
}) {
  const { state, command } = useWorkspace();
  const scenario = useScenario(session.scenario_id, session.chat_id);
  const partner = scenario?.partner || 'Them';
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={scenario?.title || 'Practice session'}
      className="fixed inset-0 z-[95] flex flex-col bg-bg"
    >
      <Bar
        left={
          <button type="button" className={barButton} onClick={onClose}>
            <ArrowLeft size={16} aria-hidden="true" /> Back
          </button>
        }
        title={formatDate(session.completed_at || session.created_at, state.profile.timezone)}
      />
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[640px] flex-col gap-8 px-5 py-8">
          <h1 className="font-display text-page leading-tight">
            {scenario?.title || 'Practice session'}
          </h1>
          {session.feedback && <FeedbackView feedback={session.feedback} />}
          <section>
            <h2 className="text-title">The conversation</h2>
            <Transcript turns={session.turns} partner={partner} />
          </section>
          <div className="flex flex-wrap gap-2 border-t border-line pt-5">
            <Button asChild variant="secondary">
              <Link
                href={`/app/learn?tab=practice&practice=${session.scenario_id}${session.chat_id ? `&chat=${session.chat_id}` : ''}`}
              >
                <RotateCcw size={14} aria-hidden="true" /> Try it again
              </Link>
            </Button>
            <button
              type="button"
              className="ml-auto h-10 rounded-full px-3 text-ui font-semibold text-danger hover:bg-danger-soft"
              onClick={() => {
                // Kept sessions are learning history, and their notes feed "try next time".
                if (
                  !confirm(
                    'Delete this session? Anything you kept from it will stop showing before your conversations. This can’t be undone.',
                  )
                )
                  return;
                void command({ action: 'deletePractice', payload: { id: session.id } });
                onClose();
              }}
            >
              Delete
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
export { SCENARIOS };

/** Switches the partner between a woman's and a man's voice. Takes effect from the next line. */
function VoiceSwitch({ className, onChange }: { className: string; onChange: () => void }) {
  const [v, setV] = useState<VoiceChoice>(() => voiceChoice());
  const next: VoiceChoice = v === 'woman' ? 'man' : 'woman';
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        setVoiceChoice(next);
        setV(next);
        window.dispatchEvent(new Event('grid:voice'));
        onChange();
      }}
      title={`Switch to a ${next === 'man' ? 'man' : 'woman'}’s voice`}
    >
      <span className="text-ui font-medium">{v === 'woman' ? 'Woman' : 'Man'}</span>
      <span className="sr-only">’s voice. Switch to a {next}’s voice.</span>
    </button>
  );
}

/** "Did you mean…?" for words the recogniser probably got wrong. The learner always decides. */
function FixSuggestion({
  fix,
  onResolve,
}: {
  fix: { heard: string; text: string; changes: HearingChange[] };
  onResolve: (use: 'fix' | 'mine' | 'again') => void;
}) {
  const mark = (text: string, parts: string[], tone: 'from' | 'to') => {
    const out: React.ReactNode[] = [];
    let rest = text;
    let key = 0;
    for (const p of parts) {
      const at = rest.toLowerCase().indexOf(p.toLowerCase());
      if (at < 0) continue;
      out.push(rest.slice(0, at));
      out.push(
        <mark
          key={key++}
          className={cn(
            'rounded px-0.5',
            tone === 'from'
              ? 'bg-warn-soft text-fg line-through decoration-warn-mark/70'
              : 'bg-ai-mark font-semibold text-fg',
          )}
        >
          {rest.slice(at, at + p.length)}
        </mark>,
      );
      rest = rest.slice(at + p.length);
    }
    out.push(rest);
    return out;
  };
  const first = fix.changes[0];
  return (
    <div role="group" aria-label="Check what I heard">
      <p className="text-small font-semibold text-muted">I heard</p>
      <p className="mt-1 text-body leading-relaxed">
        {mark(
          fix.heard,
          fix.changes.map((c) => c.from),
          'from',
        )}
      </p>
      <p className="mt-3 text-small font-semibold text-muted">
        Did you mean “{first.to}”{fix.changes.length > 1 ? ' and the rest below' : ''}?
      </p>
      <p className="mt-1 text-body leading-relaxed">
        {mark(
          fix.text,
          fix.changes.map((c) => c.to),
          'to',
        )}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => onResolve('fix')} autoFocus>
          Yes, send the corrected version
        </Button>
        <Button size="sm" variant="secondary" onClick={() => onResolve('mine')}>
          No, send what I said
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onResolve('again')}>
          <Mic size={14} aria-hidden="true" /> Say it again
        </Button>
      </div>
    </div>
  );
}
