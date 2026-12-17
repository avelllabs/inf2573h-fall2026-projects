'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { Search } from 'lucide-react';
import { useWorkspace } from './workspace';
import { useAskGrid } from './ask-grid';
import { Face, Icon, Kbd } from './ui/kit';
import { cn } from '@/lib/utils';

type Item = {
  id: string;
  label: string;
  hint: string;
  icon?: string;
  person?: string;
  href: string;
  /** Free-text question for Ask Grid instead of a destination. */
  ask?: string;
};
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label="Search and jump"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="mx-auto mt-[12vh] w-[calc(100vw-24px)] max-w-xl overflow-hidden rounded-[16px] bg-transparent p-0 text-fg"
    >
      {open && <Body onClose={onClose} />}
    </dialog>
  );
}
function Body({ onClose }: { onClose: () => void }) {
  const { state } = useWorkspace();
  const { openPanel, ask } = useAskGrid();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const items = useMemo<Item[]>(() => {
    const base: Item[] = [
      {
        id: 'moment',
        label: 'Log a moment',
        hint: 'Win, intro, check-in…',
        icon: 'Sparkles',
        href: '/app?compose=1',
      },
      {
        id: 'chat',
        label: 'Plan a chat',
        hint: 'Prep in two minutes',
        icon: 'MessagesSquare',
        href: '/app/chats/new',
      },
      {
        id: 'add',
        label: 'Add a connection',
        hint: 'People',
        icon: 'UserPlus',
        href: '/app/connect?add=1',
      },
      {
        id: 'practice',
        label: 'Start a practice session',
        hint: 'Learn',
        icon: 'Mic',
        href: '/app/learn?practice=start-coffee-chat',
      },
      { id: 'home', label: 'Home', hint: 'Go to', icon: 'Home', href: '/app' },
      {
        id: 'engage',
        label: 'Conversations',
        hint: 'Conversations',
        icon: 'MessagesSquare',
        href: '/app/engage',
      },
      {
        id: 'connect',
        label: 'People',
        hint: 'My Connections, Network Map, Discover',
        icon: 'Users',
        href: '/app/connect',
      },
      {
        id: 'map',
        label: 'Network Map',
        hint: 'People',
        icon: 'Orbit',
        href: '/app/connect?view=map',
      },
      {
        id: 'drifting',
        label: 'Due for a check-in',
        hint: 'People',
        icon: 'RefreshCw',
        href: '/app/connect?view=list&sort=drifting',
      },
      {
        id: 'discover',
        label: 'Discover people',
        hint: 'People',
        icon: 'Compass',
        href: '/app/connect?tab=discover',
      },
      {
        id: 'grow',
        label: 'Learn',
        hint: 'Ask Grid, skills, practice, progress',
        icon: 'Sprout',
        href: '/app/learn',
      },
      { id: 'settings', label: 'Settings', hint: 'Go to', icon: 'Hash', href: '/app/settings' },
    ];
    const people: Item[] = state.people.map((p) => ({
      id: p.id,
      label: p.name,
      hint: [p.role, p.company].filter(Boolean).join(' · ') || 'Person',
      person: p.name,
      href: `/app/people/${p.id}`,
    }));
    const all = [...base, ...people];
    const t = q.trim().toLowerCase();
    if (!t) return all.slice(0, 12);
    const hits = all.filter((i) => `${i.label} ${i.hint}`.toLowerCase().includes(t));
    // Anything can be asked. Questions go first; otherwise Ask Grid is the fallback.
    const askItem: Item = {
      id: 'ask',
      label: `Ask Grid: “${q.trim()}”`,
      hint: 'Answers from your records',
      icon: 'Sparkles',
      href: '',
      ask: q.trim(),
    };
    return /\?$|^(who|what|how|when|which|should|help|find|summari)/i.test(q.trim())
      ? [askItem, ...hits]
      : [...hits, askItem];
  }, [q, state.people]);
  function go(i?: Item) {
    if (!i) return;
    onClose();
    if (i.ask) {
      openPanel();
      void ask(i.ask);
      return;
    }
    router.push(i.href);
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: -8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 500, damping: 36 }}
      className="rounded-[16px] border border-line bg-surface shadow-float"
    >
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <Search size={17} className="text-muted" aria-hidden="true" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={items[active] ? `pi-${items[active].id}` : undefined}
          aria-label="Search people and actions"
          placeholder="Search people, or jump to…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, items.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              go(items[active]);
            }
          }}
          className="flex-1 bg-transparent text-title outline-none placeholder:text-faint"
        />
        <Kbd>esc</Kbd>
      </div>
      <ul
        id="palette-list"
        role="listbox"
        aria-label="Results"
        className="max-h-[380px] overflow-y-auto p-2"
      >
        {items.map((i, n) => (
          <li
            key={i.id}
            id={`pi-${i.id}`}
            role="option"
            aria-selected={n === active}
            onMouseEnter={() => setActive(n)}
            onClick={() => go(i)}
            className={cn(
              'flex cursor-pointer items-center gap-3 rounded-[12px] px-3 py-2.5 text-ui font-semibold',
              n === active ? 'bg-accent-soft text-accent' : 'text-fg',
            )}
          >
            {i.person ? (
              <Face name={i.person} size={26} />
            ) : (
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-2 text-muted">
                <Icon name={i.icon || 'Hash'} />
              </span>
            )}
            <span>{i.label}</span>
            <small className="ml-auto font-medium text-muted">{i.hint}</small>
          </li>
        ))}
        {!items.length && <li className="px-3 py-3 text-ui text-muted">No matches for “{q}”.</li>}
      </ul>
    </motion.div>
  );
}
