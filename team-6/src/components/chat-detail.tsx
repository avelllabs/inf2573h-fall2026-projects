'use client';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  ClipboardList,
  Mic,
  Send,
  Smile,
  TrendingUp,
  Sparkles,
} from 'lucide-react';
import { PracticeRoom, PracticeHistory, SessionReview } from './practice';
import { FollowUp } from './follow-up';
import { CaptureFlow, CaptureRecord, CaptureSteps } from './capture';
import { PrepPlan } from './prep-plan';
import { scenarioForChat } from '@/lib/practice';
import type { PracticeSession } from '@/lib/types';
import { useWorkspace } from './workspace';
import { wouldProve } from '@/lib/habits';
import { Button } from './ui/button';
import { formatDate } from './app-parts';
import { AnimatedTitle, EmptyState, Face, Tabs, useToast } from './ui/kit';
import { ReflectionEditor, emptyReflection } from './moments';
import type { Prep, Reflection } from '@/lib/types';

/** One workflow per conversation. None of the steps is required. */
const TABS = [
  { id: 'prep', label: 'Plan', icon: ClipboardList },
  { id: 'practice', label: 'Rehearse', icon: Mic },
  { id: 'reflect', label: 'Notes', icon: Smile },
  { id: 'follow-up', label: 'Follow up', icon: Send },
];
const normaliseTab = (t: string | null) =>
  t === 'debrief' ? 'reflect' : t && TABS.some((x) => x.id === t) ? t : null;
/** Without an explicit tab, open on the step the chat is at: prep before, capture after, then follow-up. */
const stepFor = (
  c: { scheduled_at: string | null; status: string; follow_up_sent: boolean } | undefined,
) => {
  if (!c) return 'prep';
  if (c.status === 'debriefed') return c.follow_up_sent ? 'reflect' : 'follow-up';
  if (c.scheduled_at && new Date(c.scheduled_at).getTime() < Date.now() - 2 * 3600000)
    return 'reflect';
  return 'prep';
};
export function FocusCard({ items }: { items: string[] }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="mb-5 flex items-start gap-3 rounded-card bg-accent-soft p-4 text-accent"
    >
      <TrendingUp size={18} className="mt-0.5 shrink-0" />
      <div>
        <p className="text-ui font-bold">You chose to try next time</p>
        <p className="text-ui">{items.join(' · ')}</p>
      </div>
    </motion.div>
  );
}
export function ChatDetail({ id }: { id: string }) {
  const { state } = useWorkspace();
  const params = useSearchParams();
  const [tab, setTab] = useState(
    () =>
      normaliseTab(params.get('tab')) ||
      stepFor(state.chats.find((c) => c.id === id) as Parameters<typeof stepFor>[0]),
  );
  const [rehearsing, setRehearsing] = useState(false);
  const [review, setReview] = useState<PracticeSession | null>(null);
  const chat = state.chats.find((c) => c.id === id);
  const person = state.people.find((p) => p.id === chat?.person_id);
  if (!chat || !person)
    return (
      <EmptyState
        title="This page has turned."
        description="This chat may have been removed. Your other conversations are in Conversations."
        href="/app"
        label="Back home"
      />
    );
  const prep = chat.prep_json;
  const debrief = chat.debrief_json;
  return (
    <>
      <Link
        href="/app/engage"
        className="mb-4 inline-flex h-9 items-center gap-1.5 text-small font-semibold text-muted hover:text-fg"
      >
        <ArrowLeft size={14} aria-hidden="true" /> Conversations
      </Link>
      <div className="mb-4 flex items-center gap-4">
        <Face name={person.name} size={48} />
        <div>
          <p className="text-small text-muted">
            {formatDate(chat.scheduled_at || chat.created_at, state.profile.timezone)} ·{' '}
            {chat.duration} min
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <AnimatedTitle
              text={`Chat with ${person.name.split(' ')[0]}`}
              className="text-page leading-tight md:text-page"
            />
            <Button variant="secondary" size="sm" asChild>
              <Link href={`/app/people/${person.id}`}>
                {person.name.split(' ')[0]}’s page <ArrowRight size={14} />
              </Link>
            </Button>
          </div>
          <p className="mt-1 text-ui text-muted">
            {person.role}
            {person.company ? ` · ${person.company}` : ''}
          </p>
        </div>
      </div>
      <Tabs
        label="Chat sections"
        value={tab}
        onChange={setTab}
        tabs={TABS.map((t) => ({
          ...t,
          done:
            (t.id === 'prep' && !!prep) ||
            (t.id === 'practice' &&
              (state.practice_sessions || []).some(
                (s) => s.chat_id === id && s.status === 'completed',
              )) ||
            (t.id === 'reflect' && !!chat.reflection) ||
            (t.id === 'follow-up' && chat.follow_up_sent),
        }))}
      />
      <AnimatePresence mode="wait" initial={false}>
        <motion.section
          key={tab}
          role="tabpanel"
          id={`panel-${tab}`}
          aria-labelledby={`tab-${tab}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.2 }}
        >
          {tab === 'prep' &&
            (prep ? (
              <PrepPlan chat={chat} person={person} onTab={setTab} />
            ) : (
              <EmptyState
                title="You started with the conversation."
                description="This chat has no plan. That’s okay. Your notes are what matter here."
              />
            ))}
          {tab === 'practice' && (
            <PracticeTab
              chatId={id}
              personId={person.id}
              personName={person.name}
              goal={chat.goal}
              debriefed={chat.status === 'debriefed'}
              rehearsing={rehearsing}
              onRehearse={() => setRehearsing(true)}
              onClose={() => setRehearsing(false)}
              onOpen={setReview}
            />
          )}
          {tab === 'reflect' &&
            (debrief ? (
              <>
                <CaptureSteps step={chat.reflection ? 4 : 3} />
                <CaptureRecord chat={chat} person={person} />
                <div className="mt-8 border-t border-line pt-8">
                  <ReflectTab
                    key={chat.reflection?.created_at || 'new'}
                    id={id}
                    initial={chat.reflection || emptyReflection()}
                    name={person.name.split(' ')[0]}
                    onDone={() => setTab('follow-up')}
                  />
                </div>
              </>
            ) : (
              <CaptureFlow chat={chat} person={person} />
            ))}
          {tab === 'follow-up' &&
            (debrief ? (
              <FollowUp chat={chat} person={person} />
            ) : (
              <EmptyState
                title="A thoughtful follow-up starts with your notes."
                description="Capture what you talked about first. Grid writes the follow-up from what they said and what you promised."
              />
            ))}
        </motion.section>
      </AnimatePresence>
      {review && <SessionReview key={review.id} session={review} onClose={() => setReview(null)} />}
    </>
  );
}
function ReflectTab({
  id,
  initial,
  name,
  onDone,
}: {
  id: string;
  initial: Reflection;
  name: string;
  onDone: () => void;
}) {
  const { state, command } = useWorkspace();
  const toast = useToast();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="card p-6">
      <h2 className="text-section">How it felt</h2>
      <p className="mb-6 mt-1 max-w-xl text-ui text-muted">
        Only you can answer this, so Grid doesn’t draft it. Your “try next time” comes back before
        your next chat with {name}.
      </p>
      <ReflectionEditor value={value} onChange={setValue} />
      {error && (
        <p className="mt-3 text-small text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <span className="text-small text-muted">Private to you.</span>
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              // Checked before saving, against your earlier notes only.
              const proved = wouldProve(state, value.went_well, id)[0];
              await command({
                action: 'chat',
                payload: { id, reflection: { ...value, created_at: new Date().toISOString() } },
              });
              toast(
                proved
                  ? {
                      text: `You did what you said you’d try: ${proved.toLowerCase()}.`,
                      tone: 'win',
                      action: { label: 'See progress', href: '/app/learn?tab=progress' },
                    }
                  : {
                      text: value.try_next.length
                        ? `Saved. We’ll remind you: ${value.try_next[0].toLowerCase()}.`
                        : 'Reflection saved.',
                    },
              );
              onDone();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Save reflection <ArrowRight size={15} />
        </Button>
      </div>
    </div>
  );
}
export function prepText(p: Prep) {
  return `${p.objective}\n\n${p.opener}\n\n${p.questions.map((q) => q.text).join('\n')}\n\n${p.close_with_ask}`;
}

/** Practice tab: rehearse this specific conversation with a coach playing the other person. */
function PracticeTab({
  chatId,
  personId,
  personName,
  goal,
  debriefed,
  rehearsing,
  onRehearse,
  onClose,
  onOpen,
}: {
  chatId: string;
  personId: string;
  personName: string;
  goal: string;
  debriefed: boolean;
  rehearsing: boolean;
  onRehearse: () => void;
  onClose: () => void;
  onOpen: (s: PracticeSession) => void;
}) {
  const { state } = useWorkspace();
  const person = state.people.find((p) => p.id === personId)!;
  const scenario = scenarioForChat(person, goal);
  const sessions = (state.practice_sessions || []).filter(
    (s) => s.chat_id === chatId && s.status === 'completed',
  );
  const active = (state.practice_sessions || []).find(
    (s) => s.chat_id === chatId && s.status === 'active',
  );
  const first = personName.split(' ')[0];
  const room = rehearsing ? (
    <PracticeRoom
      key={chatId}
      scenario={scenario}
      chatId={chatId}
      personId={personId}
      onClose={onClose}
    />
  ) : null;
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_320px]">
      {room}
      <div className="card p-6">
        <h2 className="text-section">Rehearse the first few minutes</h2>
        <p className="mt-1.5 max-w-xl text-body text-muted">
          A practice partner plays {first}
          {person.role ? `, ${person.role}` : ''}
          {person.company ? ` at ${person.company}` : ''}. Say it out loud or type it. Afterwards
          you look back at your own words and keep what’s useful. Nothing here is sent to {first}.
        </p>
        <ul className="mt-4 flex flex-col gap-1.5 text-ui">
          {scenario.rubric.map((r) => (
            <li key={r} className="flex gap-2">
              <Sparkles size={13} className="mt-1 shrink-0 text-accent" /> {r}
            </li>
          ))}
        </ul>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" asChild>
            <Link href="/app/learn?tab=practice">Other scenarios</Link>
          </Button>
          <Button onClick={onRehearse}>
            <Mic size={14} />{' '}
            {active ? 'Resume rehearsal' : debriefed ? 'Rehearse anyway' : 'Start rehearsal'}
          </Button>
        </div>
      </div>
      <div>
        <h3 className="mb-2 text-body">Your rehearsals for this chat</h3>
        {sessions.length ? (
          <PracticeHistory onOpen={onOpen} limit={5} />
        ) : (
          <p className="text-ui text-muted">None yet. A rehearsal takes about five minutes.</p>
        )}
      </div>
    </div>
  );
}
