'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion, useSpring, useTransform } from 'motion/react';
import {
  BookOpen,
  Boxes,
  Brain,
  Briefcase,
  Check,
  Clapperboard,
  Cloud,
  CloudRain,
  Code,
  Coffee,
  Compass,
  Feather,
  FileText,
  Footprints,
  Gamepad2,
  GraduationCap,
  Hammer,
  HandHeart,
  Hash,
  HeartHandshake,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  LayoutGrid,
  Leaf,
  Lightbulb,
  LineChart,
  Link as LinkIcon,
  Lock,
  Megaphone,
  MessageCircle,
  MessagesSquare,
  Mic,
  Microscope,
  Music,
  Orbit,
  PartyPopper,
  PenTool,
  RefreshCw,
  Rocket,
  Send,
  Shuffle,
  Sparkles,
  Sprout,
  Sun,
  Ticket,
  TrendingUp,
  UserPlus,
  Users,
  Video,
  X,
  type LucideIcon,
} from 'lucide-react';
import { cn, EASE_OUT, initials } from '@/lib/utils';
import { photoFor } from '@/lib/photos';
import { tintFor, iconFor, type Tint } from '@/lib/circle';
import { Button } from './button';

/* ---------- Icons (lucide, strokeWidth 2 everywhere) ---------- */
const ICONS: Record<string, LucideIcon> = {
  BookOpen,
  Boxes,
  Brain,
  Briefcase,
  Check,
  Clapperboard,
  Cloud,
  CloudRain,
  Code,
  Coffee,
  Compass,
  Feather,
  FileText,
  Footprints,
  Gamepad2,
  GraduationCap,
  Hammer,
  HandHeart,
  Hash,
  HeartHandshake,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  LayoutGrid,
  Leaf,
  Lightbulb,
  LineChart,
  Link: LinkIcon,
  Lock,
  Megaphone,
  MessageCircle,
  MessagesSquare,
  Mic,
  Microscope,
  Music,
  Orbit,
  PartyPopper,
  PenTool,
  RefreshCw,
  Rocket,
  Send,
  Shuffle,
  Sparkles,
  Sprout,
  Sun,
  Ticket,
  TrendingUp,
  UserPlus,
  Users,
  Video,
};
export function Icon({
  name,
  size = 16,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const C = ICONS[name] || Hash;
  return <C size={size} strokeWidth={2} aria-hidden="true" className={className} />;
}
export function IconTile({
  name,
  tint,
  size = 'md',
  className,
}: {
  name: string;
  tint: Tint;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const px = {
    sm: 'h-8 w-8 rounded-[10px]',
    md: 'h-10 w-10 rounded-[12px]',
    lg: 'h-12 w-12 rounded-[14px]',
  }[size];
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center',
        px,
        `tint-${tint}`,
        className,
      )}
      style={{ background: 'var(--tb)', color: 'var(--t)' }}
    >
      <Icon name={name} size={size === 'sm' ? 15 : size === 'lg' ? 22 : 18} />
    </span>
  );
}

/* ---------- Faces (initials) ---------- */
const FACE_TINTS: Tint[] = [
  'indigo',
  'pink',
  'green',
  'orange',
  'blue',
  'purple',
  'teal',
  'yellow',
];
/** Stable tint for a person without a photo. Shared by Face and the Circle graph so colours agree. */
export const faceTint = (name: string): Tint =>
  FACE_TINTS[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % FACE_TINTS.length];
export function Face({
  name,
  size = 40,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const t = faceTint(name);
  const photo = photoFor(name);
  if (photo)
    return (
      <span
        aria-hidden="true"
        className={cn(
          'inline-flex shrink-0 overflow-hidden rounded-full bg-surface-2 ring-2 ring-surface',
          className,
        )}
        style={{ width: size, height: size }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photo}
          alt=""
          width={size}
          height={size}
          className="h-full w-full object-cover"
          loading="lazy"
          decoding="async"
        />
      </span>
    );
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-sans font-bold ring-2 ring-surface',
        `tint-${t}`,
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.34),
        background: 'var(--tb)',
        color: 'var(--t)',
      }}
    >
      {initials(name)}
    </span>
  );
}
export function Faces({ names, size = 32 }: { names: string[]; size?: number }) {
  return (
    <span className="inline-flex [&>*+*]:-ml-2.5">
      {names.map((n) => (
        <Face key={n} name={n} size={size} />
      ))}
    </span>
  );
}

/* ---------- Chip (badge or toggle) ---------- */
export function Chip({
  label,
  icon,
  tint,
  pressed,
  onToggle,
  size = 'md',
  className,
}: {
  label: string;
  /** Icon name; pass null for a text-only chip. */
  icon?: string | null;
  tint?: Tint;
  pressed?: boolean;
  onToggle?: () => void;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const t = tint || tintFor(label);
  const base = cn(
    'inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap leading-none',
    size === 'sm' ? 'h-7 px-3 text-ui' : 'h-8 px-3.5 text-body',
    `tint-${t}`,
    className,
  );
  const inner = (
    <>
      {icon !== null && (
        <Icon name={icon || iconFor(label)} size={size === 'sm' ? 14 : 15} className="shrink-0" />
      )}
      <span>{label}</span>
    </>
  );
  if (!onToggle)
    return (
      <span className={cn(base, 'border-transparent bg-[var(--tb)] text-[color:var(--t)]')}>
        {inner}
      </span>
    );
  return (
    <motion.button
      type="button"
      aria-pressed={!!pressed}
      onClick={onToggle}
      whileTap={{ scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      className={cn(
        base,
        'cursor-pointer transition-colors duration-150',
        // Selected is a tint with a check, not solid blue: a page of filters shouldn't out-shout
        // the one primary action.
        pressed
          ? 'border-accent/45 bg-accent-soft text-accent-strong dark:text-accent [&_svg]:text-current'
          : 'chip-surface text-fg hover:border-[color:var(--t)]! hover:bg-[var(--tb)]! [&_svg]:text-[color:var(--t)]',
      )}
    >
      {inner}
      {pressed && <Check size={13} strokeWidth={2.5} aria-hidden="true" />}
    </motion.button>
  );
}

/* ---------- Status pill ---------- */
export function Status({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'good' | 'warn' | 'accent';
}) {
  const cls = {
    neutral: 'bg-surface-2 text-muted',
    good: 'tint-green bg-[var(--tb)] text-[color:var(--t)]',
    warn: 'tint-yellow bg-[var(--tb)] text-[color:var(--t)]',
    accent: 'bg-accent-soft text-accent-strong dark:text-accent',
  }[tone];
  return (
    <span
      className={cn(
        'inline-block h-6 max-w-full truncate rounded-full px-3 text-small font-semibold leading-6',
        cls,
      )}
    >
      {children}
    </span>
  );
}

/* ---------- Layout bits ---------- */
export function PageHeader({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      {/* Title and its one-line purpose stay together; actions follow, beside on wide screens and
          underneath on phones, so the order always reads: where am I, what is it for, what can I do. */}
      <div className="min-w-0">
        {eyebrow && <p className="rise mb-2 text-small text-muted">{eyebrow}</p>}
        <AnimatedTitle text={title} className="text-page md:text-page-lg" />
        {description && (
          <p className="rise mt-1.5 max-w-2xl text-body text-muted [animation-delay:60ms]">
            {description}
          </p>
        )}
      </div>
      {children && (
        <div className="rise flex flex-wrap items-center gap-2 [animation-delay:100ms]">
          {children}
        </div>
      )}
    </header>
  );
}
/** Heading that rises in word by word. Screen readers get the plain text once. */
export function AnimatedTitle({
  text,
  className,
  as = 'h1',
  id,
}: {
  text: string;
  className?: string;
  as?: 'h1' | 'h2';
  id?: string;
}) {
  const reduce = useReducedMotion();
  const Tag = as;
  const words = text.split(' ');
  return (
    <Tag id={id} className={className} aria-label={text}>
      {words.map((w, i) => (
        <motion.span
          key={`${w}-${i}`}
          aria-hidden="true"
          className="inline-block whitespace-pre"
          initial={reduce ? false : { opacity: 0, y: '0.15em' }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: i * 0.02, ease: EASE_OUT }}
        >
          {w}
          {i < words.length - 1 ? ' ' : ''}
        </motion.span>
      ))}
    </Tag>
  );
}
export function SectionHead({
  title,
  aside,
  id,
}: {
  title: string;
  aside?: ReactNode;
  id?: string;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
      <h2 id={id} className="text-section">
        {title}
      </h2>
      {aside && <div className="text-ui text-muted">{aside}</div>}
    </div>
  );
}
export function EmptyState({
  icon = 'Sparkles',
  tint = 'indigo',
  title,
  description,
  href,
  label,
  onAction,
  visual,
}: {
  icon?: string;
  tint?: Tint;
  title: string;
  description: string;
  href?: string;
  label?: string;
  onAction?: () => void;
  /** A small illustration shown in place of the icon tile. */
  visual?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-card bg-surface-2/60 px-6 py-10">
      {visual ?? <IconTile name={icon} tint={tint} size="lg" />}
      <h3 className="text-title">{title}</h3>
      <p className="max-w-sm text-ui text-muted">{description}</p>
      {href && label && (
        <Button asChild className="mt-2">
          <Link href={href}>{label}</Link>
        </Button>
      )}
      {onAction && label && (
        <Button className="mt-2" onClick={onAction}>
          {label}
        </Button>
      )}
    </div>
  );
}
export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cn('animate-pulse rounded-card bg-surface-2', className)} aria-hidden="true" />
  );
}
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'rounded-[5px] border border-line bg-surface px-1.5 py-0.5 font-sans text-caption text-muted',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

/* ---------- Form ---------- */
export function Field({
  label,
  hint,
  error,
  children,
  id,
  optional,
  className,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (id: string) => ReactNode;
  id?: string;
  optional?: boolean;
  className?: string;
}) {
  const auto = useId();
  const fid = id || auto;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={fid} className="text-ui font-medium text-fg">
        {label} {optional && <span className="font-normal text-muted">· Optional</span>}
      </label>
      {children(fid)}
      {hint && !error && (
        <p id={`${fid}-hint`} className="text-small text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${fid}-error`} className="text-small font-medium text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
export function Segmented<T extends string | number | boolean>({
  value,
  onChange,
  options,
  label,
}: {
  value: T | null;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex flex-wrap gap-0.5 rounded-[var(--radius-control)] border border-line bg-surface-2 p-0.5"
    >
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={cn(
              'pressable relative h-8 rounded-[8px] px-3.5 text-ui font-semibold',
              on ? 'text-fg' : 'text-muted hover:text-fg',
            )}
          >
            {on && (
              <motion.span
                layoutId={`seg-${label}`}
                className="absolute inset-0 rounded-[8px] border border-line-strong bg-surface"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
export function Switch({
  checked,
  onChange,
  label,
  hint,
  plain = false,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  hint?: string;
  /** A settings row on a shared surface instead of its own bordered box. */
  plain?: boolean;
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-3',
        plain
          ? 'py-1'
          : 'rounded-[14px] border border-line bg-surface p-3.5 hover:border-line-strong',
      )}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onChange}
        className={cn(
          'relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors',
          checked ? 'bg-accent' : 'bg-line-strong',
        )}
      >
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 600, damping: 32 }}
          className={cn(
            'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow',
            checked ? 'left-[18px]' : 'left-0.5',
          )}
        />
        <span className="sr-only">{label}</span>
      </button>
      <span>
        <span className="block text-ui font-medium">{label}</span>
        {hint && <span className="block text-small text-muted">{hint}</span>}
      </span>
    </label>
  );
}

/* ---------- Tabs ---------- */
/** Underline tabs. The rule runs the full width of the content column; an optional aside sits on the right of the bar. */
export function Tabs({
  tabs,
  value,
  onChange,
  label,
  aside,
  className,
  size = 'md',
}: {
  tabs: { id: string; label: string; done?: boolean; icon?: LucideIcon; count?: number }[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  aside?: ReactNode;
  className?: string;
  /** `md` is the page-level bar whose rule runs edge to edge; `sm` stays inside its container. */
  size?: 'md' | 'sm';
}) {
  const sm = size === 'sm';
  return (
    <div
      className={cn(
        'relative flex flex-wrap items-end justify-between gap-x-6 gap-y-3',
        sm ? 'mb-4' : 'mb-7',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute bottom-0 h-px bg-line-strong/45',
          sm ? 'inset-x-0' : 'left-1/2 w-[100vw] -translate-x-1/2 lg:w-[calc(100vw-248px)]',
        )}
      />
      <div
        role="tablist"
        aria-label={label}
        className="no-scrollbar relative flex max-w-full gap-5 overflow-x-auto md:gap-7"
      >
        {tabs.map((t) => {
          const on = value === t.id;
          const I = t.icon;
          return (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              role="tab"
              aria-selected={on}
              aria-controls={`panel-${t.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(t.id)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                e.preventDefault();
                const i = tabs.findIndex((x) => x.id === t.id);
                const next =
                  tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length].id;
                onChange(next);
                document.getElementById(`tab-${next}`)?.focus();
              }}
              className={cn(
                'relative flex items-center gap-2 whitespace-nowrap transition-colors duration-150',
                sm ? 'h-10 text-ui' : 'h-12 text-body',
                on ? 'font-semibold text-fg' : 'font-medium text-muted hover:text-fg',
              )}
            >
              {I && <I size={16} strokeWidth={2} aria-hidden="true" className="hidden sm:block" />}
              {t.label}
              {t.count !== undefined && (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-small font-semibold tabular-nums',
                    on ? 'bg-fg text-bg' : 'bg-well text-muted',
                  )}
                >
                  {t.count}
                </span>
              )}
              {t.done && (
                <Check size={14} strokeWidth={2.5} className="text-success" aria-label="done" />
              )}
              {on && (
                <motion.span
                  layoutId={`tab-ind-${label}`}
                  className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-fg"
                  transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                />
              )}
            </button>
          );
        })}
      </div>
      {aside && <div className="relative mb-2.5 w-full md:w-auto">{aside}</div>}
    </div>
  );
}

/* ---------- Animated number ---------- */
export function Num({ value, suffix = '' }: { value: number; suffix?: string }) {
  const reduce = useReducedMotion();
  const spring = useSpring(reduce ? value : 0, { stiffness: 80, damping: 20 });
  const text = useTransform(spring, (v) => `${Math.round(v)}${suffix}`);
  useEffect(() => {
    spring.set(value);
  }, [value, spring]);
  return <motion.span>{text}</motion.span>;
}

/* ---------- Toasts ---------- */
type Toast = {
  id: number;
  text: string;
  undo?: () => void | Promise<void>;
  tone?: 'win';
  /** A link to where the result lives, e.g. the progress page after a reflection proves a goal. */
  action?: { label: string; href: string };
};
const ToastCtx = createContext<(t: Omit<Toast, 'id'>) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s.slice(-2), { ...t, id }]);
    setTimeout(
      () => setItems((s) => s.filter((x) => x.id !== id)),
      t.undo || t.action ? 6000 : 3200,
    );
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-5 z-[90] flex flex-col items-center gap-2 px-4"
        role="status"
        aria-live="polite"
      >
        <AnimatePresence>
          {items.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              className={cn(
                'pointer-events-auto flex items-center gap-3 rounded-full py-2.5 pl-4 pr-2.5 text-ui font-medium shadow-float',
                t.tone === 'win' ? 'bg-accent text-accent-fg' : 'bg-fg text-bg',
              )}
            >
              {t.tone === 'win' && <PartyPopper size={16} aria-hidden="true" />}
              <span>{t.text}</span>
              {t.action && (
                <Link
                  href={t.action.href}
                  className="rounded-full bg-white/15 px-3 py-1 text-small font-semibold hover:bg-white/25 dark:bg-black/15 dark:hover:bg-black/25"
                  onClick={() => setItems((s) => s.filter((x) => x.id !== t.id))}
                >
                  {t.action.label}
                </Link>
              )}
              {t.undo && (
                <button
                  className="rounded-full bg-white/15 px-3 py-1 text-small font-semibold hover:bg-white/25 dark:bg-black/15 dark:hover:bg-black/25"
                  onClick={() => {
                    void t.undo?.();
                    setItems((s) => s.filter((x) => x.id !== t.id));
                  }}
                >
                  Undo
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Sheet (native dialog + spring) ---------- */
export function Sheet({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cn(
        'm-auto max-h-[calc(100dvh-32px)] w-[calc(100vw-24px)] overflow-hidden rounded-[16px] bg-transparent p-0 text-fg backdrop:bg-black/50',
        wide ? 'max-w-4xl' : 'max-w-xl',
      )}
    >
      {open && (
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 14, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          className="max-h-[calc(100dvh-32px)] overflow-y-auto rounded-[16px] bg-surface shadow-float"
        >
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface/90 px-6 py-4 backdrop-blur">
            <h2 className="text-title">{title}</h2>
            <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
              <X size={18} />
            </Button>
          </div>
          <div className="p-6">{children}</div>
        </motion.div>
      )}
    </dialog>
  );
}

/* ---------- Reveal (scroll stagger) ---------- */
export function Reveal({
  children,
  delay = 0,
  className,
  as = 'div',
  ...rest
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  as?: 'div' | 'section' | 'li';
} & Record<`aria-${string}`, string | undefined>) {
  const reduce = useReducedMotion();
  const Tag = motion[as];
  return (
    <Tag
      initial={reduce ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: delay / 2, ease: EASE_OUT }}
      className={className}
      {...rest}
    >
      {children}
    </Tag>
  );
}
