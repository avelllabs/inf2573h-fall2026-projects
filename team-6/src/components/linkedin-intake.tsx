'use client';
/*
 * One way in for LinkedIn context, used everywhere it appears (Add a person, someone's background,
 * Ask for a chat): paste their profile text, or upload the PDF LinkedIn makes of a profile
 * (More → Save to PDF). The link inside either is kept so follow-ups can open their profile.
 * Reading happens in the browser, line by line, and nothing is looked up.
 */
import { useRef, useState } from 'react';
import { FileUp, Linkedin } from 'lucide-react';
import { Button } from './ui/button';
import { readProfile, type Read } from '@/lib/linkedin';
import { cn } from '@/lib/utils';

/** PDF text with its line breaks kept, which the reader needs to tell a title from a company. */
async function pdfText(file: File) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const out: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 6); i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let line = '';
    let y: number | null = null;
    for (const it of content.items) {
      if (!('str' in it)) continue;
      const ty = it.transform[5];
      if (y !== null && Math.abs(ty - y) > 2) {
        out.push(line.trim());
        line = '';
      }
      line += it.str;
      y = ty;
      if (it.hasEOL) {
        out.push(line.trim());
        line = '';
        y = null;
      }
    }
    if (line.trim()) out.push(line.trim());
  }
  return out.join('\n');
}

export function LinkedInIntake({
  first,
  onRead,
  onCancel,
  className,
}: {
  /** Their first name, when known, for the instructions. */
  first?: string;
  onRead: (r: Read) => void;
  onCancel?: () => void;
  className?: string;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const who = first ? `${first}’s` : 'their';

  function read(t: string) {
    const r = readProfile(t);
    if (!r.facts.length && !r.name && !r.url) {
      setError(
        'Grid couldn’t find profile details. Copy from their name down to Education, dates included, or upload the PDF.',
      );
      return;
    }
    setError('');
    onRead(r);
  }
  async function upload(f?: File) {
    if (!f) return;
    setBusy(true);
    setError('');
    try {
      read(
        /\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? await pdfText(f) : await f.text(),
      );
    } catch {
      setError('Grid couldn’t read that file. Try the PDF from LinkedIn, or paste the text.');
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  }

  return (
    <div className={cn('flex flex-col gap-2.5', className)}>
      <p className="text-small leading-relaxed text-muted">
        Open {who} LinkedIn profile and copy what you see, from their name down to Education. Or on
        the profile choose More, then Save to PDF, and upload it. Grid reads only this, and you
        choose what to keep.
      </p>
      <label htmlFor="li-intake" className="sr-only">
        Text from {who} LinkedIn profile
      </label>
      <textarea
        id="li-intake"
        className="field min-h-[104px] bg-surface text-ui"
        value={text}
        maxLength={20000}
        onChange={(e) => setText(e.target.value)}
        placeholder={
          'Sam Kim\nSenior Product Designer at Fable Studio\nExperience\nSenior Product Designer\nFable Studio · Full-time\nMar 2022 - Present…'
        }
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => file.current?.click()}
        >
          <FileUp size={14} aria-hidden="true" /> {busy ? 'Reading PDF…' : 'Upload profile PDF'}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={text.trim().length < 10 || busy}
          onClick={() => read(text)}
        >
          <Linkedin size={14} aria-hidden="true" /> Read profile
        </Button>
        <input
          ref={file}
          type="file"
          accept=".pdf,application/pdf,.txt,text/plain"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => void upload(e.target.files?.[0])}
        />
        {onCancel && (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      {error && (
        <p className="text-small text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** The provenance mark for anything that came from LinkedIn: neutral, never violet (violet is Grid). */
export function FromLinkedIn({ children = 'From LinkedIn' }: { children?: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 text-caption font-semibold text-[#0a66c2] dark:text-[#70b5f9]">
      <Linkedin size={11} aria-hidden="true" /> {children}
    </span>
  );
}
