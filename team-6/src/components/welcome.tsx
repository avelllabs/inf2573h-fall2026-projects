'use client';
import { useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, FileText, Upload, Sparkles } from 'lucide-react';
import { useWorkspace, jsonRequest } from './workspace';
import { Button } from './ui/button';
import { Mark, Wordmark } from './brand';
import { Chip, Field, IconTile } from './ui/kit';
import { GOALS, STAGES } from '@/lib/circle';
import { analyseResume, planFromResume, prefsFromResume, type ResumeProfile } from '@/lib/resume';
import { cn, EASE_OUT, firstName } from '@/lib/utils';
import type { Prefs } from '@/lib/types';

export const tourKey = (id: string) => `grid:tour:${id}`;
type Step = 'you' | 'resume' | 'plan';

/**
 * Onboarding in three short screens: who you are, drop a resume (or skip), see your plan.
 * Everything can be changed later in Settings. New users can choose a guided walk-through at the end.
 */
export function Welcome() {
  const { state, command, demo, loadSample } = useWorkspace();
  const reduce = useReducedMotion();
  const [step, setStep] = useState<Step>('you');
  const [name, setName] = useState(state.profile.name);
  const [stage, setStage] = useState('');
  const [goals, setGoals] = useState<string[]>([]);
  const [interests, setInterests] = useState<string[]>([]);
  const [resume, setResume] = useState<ResumeProfile | null>(null);
  const [resumeMode, setResumeMode] = useState<string>('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [paste, setPaste] = useState(false);
  const [pasted, setPasted] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const first = firstName(name);

  async function readFile(file: File): Promise<string> {
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
      const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      const pages: string[] = [];
      for (let i = 1; i <= Math.min(doc.numPages, 6); i++) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        pages.push(content.items.map((it) => ('str' in it ? it.str : '')).join(' '));
      }
      return pages.join('\n');
    }
    return file.text();
  }
  async function analyse(text: string) {
    if (text.trim().length < 40)
      return setError('That looks too short to be a resume. Try another file, or paste the text.');
    setBusy('resume');
    setError('');
    try {
      let profile: ResumeProfile;
      try {
        const r = await jsonRequest('/api/ai/resume', {
          text: text.slice(0, 40000),
          ...(demo ? { demoState: state } : {}),
        });
        profile = r.profile;
        setResumeMode(r.mode);
      } catch {
        profile = analyseResume(text);
        setResumeMode('local');
      }
      setResume(profile);
      if (!name && profile.name) setName(profile.name);
      if (!stage && profile.stage) setStage(profile.stage);
      if (!goals.length) setGoals(profile.goals);
      if (!interests.length) setInterests(profile.interests);
      setStep('plan');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  async function onFile(file?: File | null) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) return setError('Please use a file under 8 MB.');
    try {
      await analyse(await readFile(file));
    } catch {
      setError('Grid could not read that file. Try a PDF or a text file, or paste the text.');
    }
  }
  const plan = resume ? planFromResume(resume, first) : defaultPlan(first, interests);
  async function finish(tour: boolean) {
    setBusy('finish');
    setError('');
    const prefs: Prefs = resume
      ? {
          ...prefsFromResume(resume),
          stage: stage || prefsFromResume(resume).stage,
          goals: goals.length ? goals : prefsFromResume(resume).goals,
          interests: interests.length ? interests : prefsFromResume(resume).interests,
        }
      : {
          stage,
          goals,
          interests,
          offers: [],
          styles: ['Coffee', 'Video call'],
          rhythm: 2,
          open_to_new: true,
        };
    try {
      localStorage.setItem(tourKey(state.profile.id), tour ? 'pending' : 'done');
    } catch {}
    try {
      await command({
        action: 'profile',
        payload: {
          name: name.trim(),
          background: resume?.summary || [stage, ...interests].filter(Boolean).join(' · '),
          goal: goals.join(', '),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          onboarded: true,
          prefs,
          plan,
          resume: resume
            ? {
                headline: resume.headline,
                summary: resume.summary,
                skills: resume.skills,
                orgs: resume.orgs,
              }
            : null,
        },
      });
    } catch (e) {
      setError((e as Error).message);
      setBusy('');
    }
  }
  const slide = {
    initial: reduce ? false : { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    exit: reduce ? undefined : { opacity: 0, y: -10 },
    transition: { duration: 0.4, ease: EASE_OUT },
  };
  const steps: Step[] = ['you', 'resume', 'plan'];
  return (
    <div className="mx-auto max-w-2xl py-6 md:py-10" data-no-design>
      <div className="mb-8 flex items-center justify-between">
        <span
          className="inline-flex items-center gap-[0.4em] text-section text-fg"
          aria-label="Grid"
        >
          <Mark size="1.06em" />
          <Wordmark />
        </span>
        <ol className="flex items-center gap-1.5" aria-label="Progress">
          {steps.map((s, i) => (
            <li
              key={s}
              className={cn(
                'h-2 rounded-full transition-all',
                steps.indexOf(step) >= i ? 'w-8 bg-accent' : 'w-2 bg-line-strong',
              )}
              aria-current={step === s ? 'step' : undefined}
            />
          ))}
        </ol>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {step === 'you' && (
          <motion.section key="you" {...slide} aria-labelledby="welcome-title">
            <h1 id="welcome-title" className="text-page-lg leading-[1.05] md:text-display">
              Tell Grid about you
            </h1>
            <p className="mt-3 text-title text-muted">
              A few quick questions so Grid can tailor its suggestions. You can change any of this
              later.
            </p>
            {/* No points, no public profile, no ranking: say what Grid actually does. */}
            <p className="mt-3 rounded-field border border-line bg-surface px-4 py-3 text-ui text-muted">
              <strong className="text-fg">How Grid works:</strong> plan a chat, add your notes
              after, and send a follow-up Grid drafts from them. Everything stays private to you.
            </p>
            <div className="card mt-8 flex flex-col gap-6 p-6">
              <Field label="What should we call you?">
                {(fid) => (
                  <input
                    id={fid}
                    className="field text-title"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your first name"
                    autoFocus
                    autoComplete="given-name"
                  />
                )}
              </Field>
              <div>
                <p className="mb-2 text-ui font-medium">Where are you right now?</p>
                <div className="flex flex-wrap gap-2">
                  {STAGES.map((b) => (
                    <Chip
                      key={b.id}
                      label={b.label}
                      icon={b.icon}
                      tint={b.tint}
                      pressed={stage === b.label}
                      onToggle={() => setStage(stage === b.label ? '' : b.label)}
                    />
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 text-ui font-medium">
                  What are you here for?{' '}
                  <span className="font-normal text-muted">· pick up to three</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {GOALS.map((b) => (
                    <Chip
                      key={b.id}
                      label={b.label}
                      icon={b.icon}
                      tint={b.tint}
                      pressed={goals.includes(b.label)}
                      onToggle={() =>
                        setGoals(
                          goals.includes(b.label)
                            ? goals.filter((x) => x !== b.label)
                            : [...goals, b.label].slice(-3),
                        )
                      }
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              {demo ? (
                <button
                  type="button"
                  onClick={loadSample}
                  className="inline-flex items-center gap-1 text-ui font-semibold text-accent transition-colors hover:text-accent-strong"
                >
                  Explore with sample data <ArrowRight size={14} />
                </button>
              ) : (
                <span />
              )}
              <Button size="lg" onClick={() => setStep('resume')} disabled={!name.trim()}>
                Next <ArrowRight size={16} />
              </Button>
            </div>
          </motion.section>
        )}
        {step === 'resume' && (
          <motion.section key="resume" {...slide} aria-labelledby="resume-title">
            <h1 id="resume-title" className="text-page-lg leading-[1.05] md:text-display">
              Drop your resume. Grid does the rest.
            </h1>
            <p className="mt-3 text-title text-muted">
              Grid reads it once to fill in your interests, what you can offer, and a plan of first
              steps. The file is not stored; only a two-sentence summary is kept.
            </p>
            <div
              role="button"
              tabIndex={0}
              aria-label="Drop your resume here or choose a file"
              onClick={() => fileRef.current?.click()}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void onFile(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                'mt-8 flex cursor-pointer flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed border-line-strong bg-accent-soft/60 px-6 py-14 text-center transition-colors hover:border-accent hover:bg-accent-soft',
                busy === 'resume' && 'pointer-events-none opacity-70',
              )}
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-fg">
                {busy === 'resume' ? (
                  <Sparkles size={22} className="animate-pulse" />
                ) : (
                  <Upload size={22} />
                )}
              </span>
              <p className="text-title font-semibold">
                {busy === 'resume'
                  ? 'Reading your resume…'
                  : 'Drop a PDF or text file, or click to choose'}
              </p>
              <p className="text-ui text-muted">
                Up to 8 MB. PDF, TXT or MD. No resume handy? Your LinkedIn profile works too: on
                your profile, open Resources (or More), then Save to PDF.
              </p>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.txt,.md,text/plain,application/pdf"
                className="sr-only"
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
            </div>
            {paste ? (
              <div className="mt-4">
                <Field label="Paste your resume text">
                  {(fid) => (
                    <textarea
                      id={fid}
                      className="field min-h-40"
                      value={pasted}
                      onChange={(e) => setPasted(e.target.value)}
                      placeholder="Paste the text of your resume or LinkedIn About section…"
                    />
                  )}
                </Field>
                <Button
                  className="mt-3"
                  onClick={() => void analyse(pasted)}
                  disabled={pasted.trim().length < 40 || !!busy}
                >
                  <FileText size={15} /> Use this text
                </Button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setPaste(true)}
                className="mt-3 text-ui font-semibold text-accent transition-colors hover:text-accent-strong"
              >
                Paste text instead
              </button>
            )}
            {error && (
              <p
                className="mt-3 rounded-field bg-danger-soft px-4 py-3 text-ui text-danger"
                role="alert"
              >
                {error}
              </p>
            )}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
              <Button variant="secondary" size="lg" onClick={() => setStep('you')}>
                <ArrowLeft size={16} /> Back
              </Button>
              <div className="flex gap-2">
                <Button variant="secondary" size="lg" onClick={() => setStep('plan')}>
                  Skip for now
                </Button>
              </div>
            </div>
          </motion.section>
        )}
        {step === 'plan' && (
          <motion.section key="plan" {...slide} aria-labelledby="plan-title">
            <h1 id="plan-title" className="text-page-lg leading-[1.05] md:text-display">
              {first ? `You are all set, ${first}` : 'You are all set'}
            </h1>
            <p className="mt-3 text-title text-muted">
              {resume
                ? `Grid read your resume${resume.headline ? ` (${resume.headline})` : ''} and picked a few first steps. They will stay on Home until you do them.`
                : 'Here is what Grid will help you do first. Next up on Home walks you through them.'}
            </p>
            {resume && (
              <div className="mt-6 flex flex-wrap gap-2" aria-label="From your resume">
                {[stage, ...interests].filter(Boolean).map((t) => (
                  <Chip key={t} label={t} size="sm" />
                ))}
                {resume.skills.slice(0, 4).map((t) => (
                  <span
                    key={t}
                    className="chip-surface inline-flex h-8 items-center rounded-full border px-3 text-ui font-medium text-muted"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}
            <ol className="mt-6 flex flex-col gap-3">
              {plan.map((p, i) => (
                <li key={p.id} className="card flex items-start gap-4 p-5">
                  <IconTile name={p.icon} tint={p.tint} />
                  <div className="min-w-0 flex-1">
                    <p className="text-body font-semibold">
                      <span className="mr-2 text-faint">{i + 1}.</span>
                      {p.title}
                    </p>
                    <p className="mt-0.5 text-ui text-muted">{p.body}</p>
                  </div>
                </li>
              ))}
            </ol>
            {resumeMode && (
              <p className="mt-2 text-small text-faint">
                {resumeMode === 'live'
                  ? 'Read by AI from your resume only.'
                  : 'Read with a rules-based parser; no AI model is configured. Check the tags above.'}
              </p>
            )}
            {error && (
              <p
                className="mt-3 rounded-field bg-danger-soft px-4 py-3 text-ui text-danger"
                role="alert"
              >
                {error}
              </p>
            )}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="secondary"
                size="lg"
                onClick={() => setStep('resume')}
                disabled={busy === 'finish'}
              >
                <ArrowLeft size={16} /> Back
              </Button>
              {/* One way in. Grid then walks you through adding a person, planning a chat and prepping. */}
              <Button size="lg" onClick={() => void finish(true)} disabled={busy === 'finish'}>
                Get started <ArrowRight size={16} />
              </Button>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
      <ul
        className="mt-10 grid gap-3 text-small text-muted sm:grid-cols-3"
        aria-label="How Grid treats your data"
      >
        {[
          'Grid never rates people. Reflections are about your own conversations.',
          'Grid never sends messages for you. Drafts are yours to review.',
          'Grid keeps a short summary of your resume, never the file.',
        ].map((t) => (
          <li key={t} className="flex gap-2">
            <Check size={14} className="mt-0.5 shrink-0 text-success" /> {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

function defaultPlan(first: string, interests: string[]) {
  return planFromResume(
    {
      name: first,
      headline: '',
      role: '',
      company: '',
      stage: '',
      interests,
      offers: [],
      goals: [],
      skills: [],
      summary: '',
      orgs: [],
    },
    first,
  );
}
