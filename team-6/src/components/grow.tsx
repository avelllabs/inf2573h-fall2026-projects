'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  BookmarkPlus,
  BookmarkCheck,
  ChevronDown,
  ExternalLink,
  Mic,
  Target,
  Check,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useWorkspace } from './workspace';
import { YourProgress } from './your-progress';
import { Button } from './ui/button';
import { SectionHead, Tabs, useToast, Icon, IconTile } from './ui/kit';
import { SkillLevels } from './skills-card';
import { SkillOverview } from './skill-radar';
import { AskGridMark } from './ask-grid';
import { RehearsalRoom, SessionReview, useScenario } from './practice';
import { intentionKey, intentions } from '@/lib/recommend';
import { LearnHome } from './learn-home';
import { Progress } from './progress';
import {
  learningProgress,
  opportunitiesFor,
  recommendSkills,
  scenariosForSkill,
  type Recommendation,
} from '@/lib/learning';
import { practisedSkills, SCENARIOS } from '@/lib/practice';
import { cn, EASE_OUT } from '@/lib/utils';
import type { PracticeSession } from '@/lib/types';

/** The landing page, or one of two secondary views reached from its history section. */
/** 'progress' was 'skills' (Skills points); old ?tab=skills and #skills links still land on it. */
type LearnTab = 'progress' | 'practice' | 'growth';

/**
 * Grow: Ask Grid first, then what to learn, where to practise, where to go, and how it is going.
 * Progress here is about practice and reflection, not streaks or contact counts.
 */
export function Grow() {
  const { state, command } = useWorkspace();
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const reduce = useReducedMotion();
  const practiceId = params.get('practice');
  const chatParam = params.get('chat');
  const sessionId = params.get('session');
  const skillParam = params.get('skill');
  const scenario = useScenario(practiceId, chatParam);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [openSkill, setOpenSkill] = useState<string | null>(skillParam);
  // Learn opens on practice: the step that feeds the next conversation. The score comes last.
  const [hashTab, setHashTab] = useState<LearnTab>('practice');
  useEffect(() => {
    // Read once on mount; the hash is not part of Next's search params.
    const h = window.location.hash.slice(1);
    const next: LearnTab | null =
      h === 'skills' || h === 'your-progress'
        ? 'progress'
        : h === 'progress' || h === 'opportunities'
          ? 'growth'
          : null;
    if (next) queueMicrotask(() => setHashTab(next));
  }, []);
  // URL-driven state is derived, so a shared link opens the right session or skill without extra renders.
  const review = useMemo(
    () => (state.practice_sessions || []).find((x) => x.id === (reviewId || sessionId)) || null,
    [state.practice_sessions, reviewId, sessionId],
  );
  const setReview = (s: PracticeSession | null) => setReviewId(s?.id || null);
  const recs = useMemo(() => recommendSkills(state.profile, 4), [state.profile]);
  const opps = useMemo(() => opportunitiesFor(state.profile, 5), [state.profile]);
  const progress = useMemo(() => learningProgress(state), [state]);
  const practised = useMemo(
    () => new Map(practisedSkills(state).map((x) => [x.skill, x.n])),
    [state],
  );
  const learning = state.profile.learning || { goals: [], saved: [] };
  // The tab lives in the URL so links to a skill, a scenario or a session land on the right one.
  // Old #hash links (from Home, Settings and chat pages) map onto the tabs too.
  const tab: LearnTab = (() => {
    const t = params.get('tab');
    if (t === 'progress' || t === 'skills') return 'progress';
    if (t === 'practice' || t === 'growth') return t;
    if (practiceId || sessionId) return 'practice';
    if (skillParam) return 'progress';
    return hashTab;
  })();
  const setTab = (next: LearnTab) => {
    const sp = new URLSearchParams(params.toString());
    sp.set('tab', next);
    sp.delete('practice');
    sp.delete('session');
    sp.delete('skill');
    sp.delete('chat');
    router.replace(`/app/learn?${sp}`, { scroll: false });
  };
  useEffect(() => {
    if (skillParam)
      document
        .getElementById(`skill-${skillParam}`)
        ?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  }, [skillParam, reduce]);
  const close = () =>
    router.replace(tab === 'practice' ? '/app/learn' : `/app/learn?tab=${tab}`, { scroll: false });
  async function toggleGoal(id: string) {
    const goals = learning.goals.includes(id)
      ? learning.goals.filter((x) => x !== id)
      : [...learning.goals, id];
    await command({
      action: 'learning',
      payload: { goals, saved: learning.saved.filter((x) => !goals.includes(x)) },
    });
    toast({
      text: goals.includes(id) ? 'Added to your learning goals.' : 'Removed from your goals.',
    });
  }
  return (
    <>
      {/* One header for Learn, then the three views: Skills, Practice, Growth (as in V1). */}
      <LearnHome
        onReview={setReview}
        only={tab === 'practice' ? undefined : 'header'}
        tabs={
          <Tabs
            label="Learn"
            value={tab}
            onChange={(id) => setTab(id as LearnTab)}
            tabs={[
              {
                id: 'practice',
                label: 'Practice',
                icon: Mic,
                count: progress.sessions.length || undefined,
              },
              { id: 'progress', label: 'Skills', icon: Sparkles },
              { id: 'growth', label: 'Growth', icon: TrendingUp },
            ]}
          />
        }
      />
      <section>
        {tab === 'progress' && (
          <div className="flex flex-col gap-12 pb-8">
            <SkillOverview top={<SkillLevels />} />
            <div id="recommended" aria-labelledby="rec-title">
              <SectionHead
                id="rec-title"
                title="Recommended for you"
                aside={
                  state.profile.prefs?.interests.length ? (
                    `For ${state.profile.prefs.interests.slice(0, 2).join(' and ')}`
                  ) : (
                    <Link href="/app/settings" className="text-accent">
                      Add interests for better suggestions
                    </Link>
                  )
                }
              />
              <ul className="grid gap-4 md:grid-cols-2">
                {recs.map((r) => (
                  <SkillCard
                    key={r.skill.id}
                    r={r}
                    open={openSkill === r.skill.id}
                    onToggle={() => setOpenSkill(openSkill === r.skill.id ? null : r.skill.id)}
                    goal={learning.goals.includes(r.skill.id)}
                    onGoal={() => void toggleGoal(r.skill.id)}
                    onPractice={(id) =>
                      router.replace(`/app/learn?tab=practice&practice=${id}`, { scroll: false })
                    }
                  />
                ))}
              </ul>
            </div>
            <div id="your-progress" className="scroll-mt-24">
              <YourProgress />
            </div>
          </div>
        )}

        {tab === 'growth' && (
          <>
            <div id="progress" className="mb-10">
              <SectionHead title="Practice and reflection" aside="Counts, not scores" />
              <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Stat
                  label="Practice sessions"
                  value={progress.sessions.length}
                  hint={
                    progress.skills.length
                      ? `${progress.skills.length} ${progress.skills.length === 1 ? 'skill' : 'skills'} practised`
                      : 'Start with any scenario'
                  }
                />
                <Stat
                  label="Learning goals"
                  value={progress.goals.length}
                  hint={progress.goals[0]?.title || 'Save a skill to track it'}
                />
                <Stat
                  label="Chats with notes"
                  value={progress.debriefs}
                  hint="Written up after the chat"
                />
                <Stat
                  label="Reflections"
                  value={progress.reflections}
                  hint="How your conversations felt"
                />
              </div>
              {progress.goals.length > 0 && (
                <div>
                  <h3 className="mb-2 text-body">Skills you are working on</h3>
                  <ul className="flex flex-wrap gap-2">
                    {progress.goals.map((g) => (
                      <li key={g.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenSkill(g.id);
                            setTab('progress');
                          }}
                          className="chip-surface inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-ui font-medium hover:border-accent"
                        >
                          <Target size={13} className="text-accent" /> {g.title}
                          {practised.size > 0 &&
                            g.practice?.some((pid) =>
                              practised.has(SCENARIOS.find((s) => s.id === pid)?.skill || ''),
                            ) && <Check size={13} className="text-success" />}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="mb-10">
              <Progress embedded />
            </div>
            <div id="opportunities" className="mb-10">
              <SectionHead
                title="Places to keep learning"
                aside="Courses and communities, picked for your interests"
              />
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {opps.items.map((o, i) => (
                  <motion.li
                    key={o.url}
                    initial={reduce ? false : { opacity: 0, y: 10 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, margin: '-40px' }}
                    transition={{ duration: 0.4, delay: i * 0.05, ease: EASE_OUT }}
                  >
                    <a
                      href={o.url}
                      target="_blank"
                      rel="noreferrer"
                      className="card interactive group flex h-full items-center gap-3.5 p-4"
                    >
                      <OrgLogo url={o.url} name={o.org} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-semibold">{o.title}</span>
                        <span className="block text-small text-muted">
                          {o.org} · {o.type}
                        </span>
                      </span>
                      <ExternalLink
                        size={14}
                        className="shrink-0 text-faint transition-colors group-hover:text-accent"
                      />
                    </a>
                  </motion.li>
                ))}
              </ul>
            </div>
          </>
        )}
      </section>

      {scenario && (
        <RehearsalRoom
          key={`${scenario.id}:${chatParam || ''}`}
          scenario={scenario}
          chatId={chatParam}
          personId={scenario.id.startsWith('chat:') ? scenario.id.slice(5) : null}
          focus={
            intentions(state).find((i) => intentionKey(i.text) === params.get('focus'))?.text ??
            null
          }
          onClose={close}
        />
      )}
      <AnimatePresence>
        {review && (
          <SessionReview
            key={review.id}
            session={review}
            onClose={() => (sessionId ? close() : setReviewId(null))}
          />
        )}
      </AnimatePresence>
      <span className="sr-only">
        <Mic size={1} />
      </span>
    </>
  );
}

function Stat({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="card p-4">
      <p className="text-small font-medium text-muted">{label}</p>
      <p className="display-num mt-1 text-page leading-none">{value}</p>
      <p className="mt-1.5 truncate text-small text-muted">{hint}</p>
    </div>
  );
}

function SkillCard({
  r,
  open,
  onToggle,
  goal,
  onGoal,
  onPractice,
}: {
  r: Recommendation;
  open: boolean;
  onToggle: () => void;
  goal: boolean;
  onGoal: () => void;
  onPractice: (scenarioId: string) => void;
}) {
  const reduce = useReducedMotion();
  const scenarios = scenariosForSkill(r.skill.id);
  return (
    <li
      id={`skill-${r.skill.id}`}
      className={cn('card flex flex-col p-5 transition-colors', open && 'border-line-strong')}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <IconTile
            name={
              r.skill.id.includes('ai')
                ? 'Brain'
                : /research|discovery/.test(r.skill.id)
                  ? 'Microscope'
                  : r.skill.id.includes('story')
                    ? 'Megaphone'
                    : /design/.test(r.skill.id)
                      ? 'PenTool'
                      : /data|technical/.test(r.skill.id)
                        ? 'LineChart'
                        : /mentor|community/.test(r.skill.id)
                          ? 'Users'
                          : 'Lightbulb'
            }
            tint={r.skill.id.includes('ai') ? 'purple' : 'indigo'}
          />
          <h3 className="text-title">{r.skill.title}</h3>
        </div>
        <button
          type="button"
          onClick={onGoal}
          aria-pressed={goal}
          aria-label={
            goal ? `Remove ${r.skill.title} from goals` : `Save ${r.skill.title} to goals`
          }
          className={cn(
            'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors',
            goal
              ? 'border-accent bg-accent text-accent-fg'
              : 'chip-surface text-muted hover:border-accent hover:text-accent',
          )}
        >
          {goal ? <BookmarkCheck size={16} /> : <BookmarkPlus size={16} />}
        </button>
      </div>
      <p className="mt-3 flex items-start gap-1.5 text-small text-accent-strong dark:text-accent">
        <AskGridMark size={13} className="mt-0.5 shrink-0" /> {r.why}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={onToggle} aria-expanded={open}>
          Learn more{' '}
          <ChevronDown size={14} className={cn('transition-transform', open && 'rotate-180')} />
        </Button>
        {scenarios[0] && (
          <Button size="sm" variant="secondary" onClick={() => onPractice(scenarios[0].id)}>
            <Mic size={13} /> Practise
          </Button>
        )}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: EASE_OUT }}
            className="overflow-hidden"
          >
            <div className="mt-4 border-t border-line pt-4">
              <p className="mb-3 text-ui text-muted">{r.skill.blurb}</p>
              <p className="eyebrow mb-2">Resources</p>
              <ul className="flex flex-col gap-1.5">
                {r.skill.resources.map((x) => (
                  <li key={x.url}>
                    <a
                      href={x.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-ui font-medium transition-colors hover:text-accent"
                    >
                      <Icon
                        name={
                          x.kind === 'docs'
                            ? 'FileText'
                            : x.kind === 'course'
                              ? 'GraduationCap'
                              : x.kind === 'community'
                                ? 'Users'
                                : 'BookOpen'
                        }
                        size={14}
                        className="text-faint"
                      />
                      {x.title}{' '}
                      <span className="text-small font-normal text-muted">· {x.source}</span>
                      <ExternalLink size={12} className="text-faint" />
                    </a>
                  </li>
                ))}
              </ul>
              {scenarios.length > 1 && (
                <>
                  <p className="eyebrow mb-2 mt-4">Practise it</p>
                  <ul className="flex flex-wrap gap-1.5">
                    {scenarios.map((s) => (
                      <li key={s.id}>
                        <button
                          type="button"
                          onClick={() => onPractice(s.id)}
                          className="chip-surface rounded-full border px-3 py-1 text-small font-medium hover:border-accent"
                        >
                          {s.title}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

/** The organisation's favicon, with its initial as a fallback while it loads or if it is missing. */
function OrgLogo({ url, name }: { url: string; name: string }) {
  const [failed, setFailed] = useState(false);
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {}
  return (
    <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[12px] bg-surface-2 ring-1 ring-line">
      {!failed && host ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`https://www.google.com/s2/favicons?domain=${host}&sz=64`}
          alt=""
          width={22}
          height={22}
          onError={() => setFailed(true)}
          className="h-[22px] w-[22px]"
        />
      ) : (
        <span className="text-ui font-bold text-muted">{name[0]}</span>
      )}
    </span>
  );
}
