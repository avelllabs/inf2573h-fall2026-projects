'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Compass,
  Plus,
  Orbit,
  RefreshCw,
  Users,
  Clock,
  SlidersHorizontal,
  ArrowUpRight,
  Waypoints,
  List,
} from 'lucide-react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { Face, PageHeader, Segmented, Tabs, EmptyState, useToast } from './ui/kit';
import { PeopleList } from './people';
import { NetworkMap } from './network-map';
import { Discover } from './discover';
import { PRODUCT } from '@/lib/product';
import { MomentComposer } from './moments';
import { lastTogether, reconnects, since } from '@/lib/circle';
import { isDismissed } from '@/lib/insights';
import { DAY, firstName } from '@/lib/utils';
import type { MomentKind } from '@/lib/types';

type Tab = 'mine' | 'discover';
type View = 'map' | 'list';

/**
 * Connect: discover, organise and maintain relationships. One section, two tabs (My Connections,
 * Discover), and two views of your connections (Map by default, List). People due for a check-in
 * surface on Home and in the command palette rather than as a tab here.
 */
export function Connect() {
  const params = useSearchParams();
  const router = useRouter();
  const { state } = useWorkspace();
  const tab: Tab = PRODUCT.discover && params.get('tab') === 'discover' ? 'discover' : 'mine';
  // Adding a person happens in the list, so ?add=1 opens that view regardless of the default.
  // List leads: People is mostly "who needs me, and how do I find someone". The map is a second view.
  const view: View = params.get('view') === 'map' && params.get('add') !== '1' ? 'map' : 'list';
  const set = (next: Partial<{ tab: Tab; view: View }>) => {
    const sp = new URLSearchParams(params.toString());
    const t = next.tab ?? tab;
    const v = next.view ?? view;
    sp.delete('add');
    if (t === 'discover') sp.set('tab', 'discover');
    else sp.delete('tab');
    if (v !== 'list' && t === 'mine') sp.set('view', v);
    else sp.delete('view');
    router.replace(`/app/connect${sp.toString() ? `?${sp}` : ''}`, { scroll: false });
  };
  return (
    <>
      <PageHeader
        title="People"
        description="Who needs you, and what’s next with everyone you talk to about work."
      >
        <Button asChild>
          <Link href="/app/connect?add=1" scroll={false}>
            <Plus size={15} aria-hidden="true" /> Add a person
          </Link>
        </Button>
      </PageHeader>
      {PRODUCT.discover ? (
        <>
          <Tabs
            label="People sections"
            value={tab}
            onChange={(id) => set({ tab: id as Tab })}
            tabs={[
              { id: 'mine', label: 'My people', icon: Users, count: state.people.length },
              { id: 'discover', label: 'Discover', icon: Compass },
            ]}
            aside={
              tab === 'mine' ? (
                <Segmented
                  label="View"
                  value={view}
                  onChange={(v) => set({ view: v })}
                  options={[
                    { value: 'map', label: 'Map' },
                    { value: 'list', label: 'List' },
                  ]}
                />
              ) : undefined
            }
          />
          <section role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            {tab === 'discover' ? (
              <Discover embedded />
            ) : view === 'list' ? (
              <PeopleList embedded hideAdd />
            ) : (
              <NetworkMap />
            )}
          </section>
        </>
      ) : (
        <>
          {/* The same tab row as Conversations: two views of everyone, as tabs. */}
          <Tabs
            label="People views"
            value={view}
            onChange={(id) => set({ view: id as View })}
            tabs={[
              { id: 'list', label: 'List', icon: List, count: state.people.length },
              { id: 'map', label: 'Map', icon: Waypoints },
            ]}
          />
          <section role="tabpanel" id={`panel-${view}`} aria-labelledby={`tab-${view}`}>
            {view === 'list' ? <PeopleList embedded hideAdd /> : <NetworkMap />}
          </section>
        </>
      )}
    </>
  );
}

/**
 * Due for a check-in: people past the check-in rhythm you set, based only on recorded interactions.
 * Snooze for a month, dismiss, or adjust the rhythm. No scores, no guilt.
 */
export function DriftingOffGrid({ limit, compact = false }: { limit?: number; compact?: boolean }) {
  const { state, command } = useWorkspace();
  const toast = useToast();
  const [now] = useState(() => Date.now());
  const [composer, setComposer] = useState<{ kind: MomentKind; person_ids: string[] } | null>(null);
  const all = useMemo(
    () =>
      reconnects(state, 100, now).filter((r) => !isDismissed(state, `drift:${r.person.id}`, now)),
    [state, now],
  );
  const list = limit ? all.slice(0, limit) : all;
  const quiet = useMemo(
    () =>
      state.people.filter(
        (p) =>
          !lastTogether(p.id, state, now) && (now - new Date(p.created_at).getTime()) / DAY > 14,
      ),
    [state, now],
  );
  const lastChat = (id: string) =>
    state.chats
      .filter((c) => c.person_id === id && c.status === 'debriefed')
      .sort((a, b) => (b.debriefed_at || '').localeCompare(a.debriefed_at || ''))[0];
  async function snooze(id: string, days: number | null) {
    await command({
      action: 'dismiss',
      payload: {
        id: `drift:${id}`,
        until: days === null ? 'never' : new Date(now + days * DAY).toISOString(),
      },
    });
    toast({
      text: days === null ? 'Hidden from check-ins.' : `Snoozed for ${days} days.`,
      undo: () => command({ action: 'dismiss', payload: { id: `drift:${id}`, until: null } }),
    });
  }
  if (!list.length && !quiet.length)
    return (
      <EmptyState
        icon="RefreshCw"
        tint="teal"
        title="Nobody is due for a check-in"
        description="Everyone is within the check-in rhythm you set. Grid only looks at recorded conversations, so if you spoke to someone and didn’t note it, log a moment."
        href="/app?compose=1"
        label="Log a moment"
      />
    );
  return (
    <div className="flex flex-col gap-6">
      {!compact && (
        <p className="text-body text-muted">
          These people are past the check-in rhythm you set for them. This is based on what you
          recorded in Grid, not on how the relationship actually is. Adjust a person’s rhythm from
          their profile.
        </p>
      )}
      {list.length > 0 && (
        <ul className="card divide-y divide-line px-5">
          {list.map(({ person: p, last, overdue }) => {
            const c = lastChat(p.id);
            const topic = c?.debrief_json?.summary?.split(/(?<=[.!?])\s/)[0];
            const loop = state.action_items.find((a) => a.person_id === p.id && !a.done);
            return (
              <li key={p.id} className="flex flex-wrap items-start gap-4 py-4">
                <Face name={p.name} size={44} />
                <div className="min-w-0 flex-1 basis-[260px]">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <Link
                      href={`/app/people/${p.id}`}
                      className="text-title font-bold transition-colors hover:text-accent"
                    >
                      {p.name}
                    </Link>
                    <span
                      className="orbit-drifting inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-small font-bold"
                      style={{ background: 'var(--ob)', color: 'var(--o)' }}
                    >
                      <RefreshCw size={11} /> Due for a check-in
                    </span>
                  </div>
                  <p className="mt-0.5 text-ui text-muted">
                    {[p.role, p.company].filter(Boolean).join(' · ')}
                    {p.role || p.company ? ' · ' : ''}Last recorded interaction{' '}
                    {since(last, now).toLowerCase()} · {overdue} {overdue === 1 ? 'day' : 'days'}{' '}
                    past your {p.rhythm_days ?? 45}-day rhythm
                  </p>
                  {!compact && (
                    <dl className="mt-2.5 grid gap-1 text-ui sm:grid-cols-[auto_1fr] sm:gap-x-4">
                      {topic && (
                        <>
                          <dt className="text-muted">Last conversation</dt>
                          <dd>{topic}</dd>
                        </>
                      )}
                      <dt className="text-muted">Suggested next step</dt>
                      <dd>
                        {loop
                          ? `Follow up on: ${loop.text}`
                          : topic
                            ? `Ask how ${topic.toLowerCase().includes('transition') ? 'the transition' : 'that'} is going.`
                            : `Send a short hello and share something relevant to ${firstName(p.name)}.`}
                      </dd>
                    </dl>
                  )}
                </div>
                <div className="flex flex-wrap justify-end items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void snooze(p.id, 30)}
                    aria-label={`Snooze ${p.name} for 30 days`}
                  >
                    <Clock size={14} /> Snooze
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => setComposer({ kind: 'check_in', person_ids: [p.id] })}
                  >
                    Draft a check-in
                  </Button>
                  {!compact && (
                    <Button
                      size="sm"
                      variant="ghost"
                      asChild
                      aria-label={`Adjust rhythm for ${p.name}`}
                    >
                      <Link href={`/app/people/${p.id}?edit=1`}>
                        <SlidersHorizontal size={14} /> Rhythm
                      </Link>
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void snooze(p.id, null)}
                    aria-label={`Stop showing ${p.name} here`}
                  >
                    Dismiss
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!compact && quiet.length > 0 && (
        <section>
          <h3 className="mb-2 text-body">Not yet in touch</h3>
          <p className="mb-3 text-ui text-muted">
            Added more than two weeks ago with no recorded conversation.
          </p>
          <ul className="card divide-y divide-line px-5">
            {quiet.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-3">
                <Face name={p.name} size={34} />
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/app/people/${p.id}`}
                    className="text-body font-semibold transition-colors hover:text-accent"
                  >
                    {p.name}
                  </Link>
                  <p className="truncate text-small text-muted">
                    {p.met || [p.role, p.company].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <Button size="sm" variant="secondary" asChild>
                  <Link href={`/app/chats/new?person=${p.id}`}>
                    Plan a chat <ArrowUpRight size={13} />
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {compact && all.length > (limit || 0) && (
        <Link
          href="/app/connect?view=list&sort=drifting"
          className="inline-flex items-center gap-1 text-ui font-semibold text-accent"
        >
          See all {all.length} <ArrowUpRight size={14} />
        </Link>
      )}
      <MomentComposer
        open={!!composer}
        onClose={() => setComposer(null)}
        initial={composer || undefined}
      />
    </div>
  );
}
export { Orbit as NetworkMapIcon };
