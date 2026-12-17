'use client';
import { useWorkspace } from './workspace';
import { EmptyState, PageHeader, SectionHead } from './ui/kit';
import { cn } from '@/lib/utils';
import type { Scores } from '@/lib/types';
const skills: { key: keyof Scores; label: string; description: string }[] = [
  {
    key: 'goal_clarity',
    label: 'Finding your focus',
    description: 'How clearly you name what you want to learn.',
  },
  {
    key: 'question_quality',
    label: 'Following your curiosity',
    description: 'Questions you actually asked, captured in your own notes.',
  },
  {
    key: 'follow_through',
    label: 'Closing the loop',
    description: 'Promises you kept before the next chat.',
  },
  {
    key: 'continuity',
    label: 'Keeping the thread',
    description: 'Moments where you brought earlier conversations back in.',
  },
];
export function Progress({ embedded = false }: { embedded?: boolean }) {
  const { state } = useWorkspace();
  const completed = state.chats.filter((c) => c.status === 'debriefed').length;
  const reflections = [...state.chat_scores].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const latest = reflections.at(-1);
  const supported = skills.filter(
    (s) => latest?.scores[s.key].score !== null && latest?.scores[s.key].score !== undefined,
  );
  const strength = [...supported].sort(
    (a, b) => (latest?.scores[b.key].score || 0) - (latest?.scores[a.key].score || 0),
  )[0];
  const focus = [...supported].sort(
    (a, b) => (latest?.scores[a.key].score || 0) - (latest?.scores[b.key].score || 0),
  )[0];
  return (
    <>
      {!embedded && (
        <PageHeader
          title="Conversation skills"
          description="How your conversation skills are developing, based on your own reflections."
        />
      )}
      <div className={embedded ? '' : 'mt-8'}>
        <SectionHead title="Skills, in your words" aside="Quoted from your notes, never a score" />
      </div>
      {completed < 3 ? (
        <div className="card p-6">
          <EmptyState
            icon="MessagesSquare"
            title="Complete 3 conversations to unlock skill insights"
            description={`Grid looks for patterns across your debriefs. You have completed ${completed} of 3.`}
            href="/app/chats/new"
            label="Start your next conversation"
          />
          <div
            className="mt-4 flex justify-center gap-2"
            aria-label={`${completed} of 3 conversations completed`}
          >
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={cn('h-1.5 w-11 rounded-full', i < completed ? 'bg-accent' : 'bg-line')}
              />
            ))}
          </div>
        </div>
      ) : (
        <>
          <>
            <>
              <section className="card mb-3 grid gap-5 p-4 md:grid-cols-2 md:p-5">
                <div>
                  <p className="text-small font-semibold text-muted">A strength to build on</p>
                  <h2 className="mt-1.5 text-title">
                    {strength ? strength.label : 'You are making room for practice.'}
                  </h2>
                  <p className="mt-1 text-ui text-muted">
                    {strength
                      ? latest!.scores[strength.key].rationale
                      : 'You have captured your conversations. More specifics will help us offer grounded reflections.'}
                  </p>
                </div>
                <div className="border-t border-line pt-4 md:border-l md:border-t-0 md:pl-5 md:pt-0">
                  <p className="text-small font-semibold text-muted">One thing for next time</p>
                  <h3 className="mt-1.5 text-title">
                    {focus ? focus.label : 'Catch one real question.'}
                  </h3>
                  <p className="mt-1 text-ui text-muted">
                    {focus
                      ? latest!.scores[focus.key].tip
                      : 'In your next notes, write down a question you actually asked and what you learned from the answer.'}
                  </p>
                </div>
              </section>
              <div className="grid gap-3 md:grid-cols-2">
                {skills.map((skill) => {
                  const points = reflections
                    .slice(-8)
                    .map((r) => ({ date: r.created_at, ...r.scores[skill.key] }));
                  const recent = [...points].reverse().find((p) => p.score !== null);
                  return (
                    <section className="card p-4 md:p-5" key={skill.key}>
                      <h2 className="font-sans text-body font-bold tracking-normal">
                        {skill.label}
                      </h2>
                      <p className="mt-0.5 text-small text-muted">{skill.description}</p>
                      <p className="mt-3 text-ui">
                        {recent?.rationale ||
                          'Not enough info. That’s a missing observation, not a low mark.'}
                      </p>
                      {recent?.evidence && (
                        <blockquote className="mt-2 border-l-2 border-accent pl-3 text-ui italic text-muted">
                          “{recent.evidence}”
                        </blockquote>
                      )}
                      <p className="mt-2 text-small text-muted">
                        Try this:{' '}
                        {recent?.tip ||
                          points.at(-1)?.tip ||
                          'Capture one specific example next time.'}
                      </p>
                    </section>
                  );
                })}
              </div>
              <p className="mt-4 text-small text-muted">
                Grid only notes what your own words show, and it may miss context. Nothing here is a
                score.
              </p>
            </>
          </>
        </>
      )}
    </>
  );
}
