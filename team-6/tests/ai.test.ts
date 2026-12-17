import { describe, it, expect, vi, afterEach } from 'vitest';
import { z } from 'zod';
import { prepSchema, debriefSchema, scoresSchema } from '../src/lib/types';
import { demoWorkspace, emptyWorkspace } from '../src/lib/seed';
import {
  generatePrepBrief,
  generateDebrief,
  updatePersonMemory,
  scoreChat,
  followThrough,
  AnthropicProvider,
  MockProvider,
  anthropicSchema,
} from '../src/lib/ai/provider';
import { cleanNotes, rateLimit, safeRequest } from '../src/lib/security';
import { canCreate, monthlyCycles } from '../src/lib/entitlements';
import { markdownExport } from '../src/lib/export';
const s = demoWorkspace('00000000-0000-4000-8000-123456789abc');
const p = s.people[0];
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe('structured AI contracts', () => {
  it('removes unsupported provider constraints while retaining strict local validation', () => {
    const formatted = JSON.stringify(anthropicSchema(scoresSchema));
    expect(formatted).not.toContain('"minimum"');
    expect(formatted).not.toContain('"maximum"');
    expect(formatted).not.toContain('"maxLength"');
    expect(formatted).toContain('"additionalProperties":false');
    expect(formatted).toContain('Constraints:');
  });
  it('rejects extra fields and invalid action ownership', () => {
    expect(prepSchema.safeParse({ ...s.chats[0].prep_json, unexpected: 'x' }).success).toBe(false);
    expect(
      debriefSchema.safeParse({
        ...s.chats[0].debrief_json,
        action_items: [{ text: 'Send it', owner: 'AI', due_hint: null }],
      }).success,
    ).toBe(false);
  });
  it('rejects fabricated bounds while accepting missing evidence', () => {
    const r = structuredClone(s.chat_scores[0].scores);
    expect(scoresSchema.safeParse(r).success).toBe(true);
    r.goal_clarity.score = 6;
    expect(scoresSchema.safeParse(r).success).toBe(false);
    r.goal_clarity.score = 0;
    expect(scoresSchema.safeParse(r).success).toBe(false);
  });
  it('does not invent memory for a first conversation', async () => {
    vi.stubEnv('AI_API_KEY', '');
    const prep = await generatePrepBrief(s.profile, p, 'Understand a first design portfolio', []);
    expect(prep.callbacks_to_last_chat).toEqual([]);
    expect(prep.objective).toBe('Understand a first design portfolio');
  });
  it('completes debrief → memory → second prep using user evidence', async () => {
    vi.stubEnv('AI_API_KEY', '');
    const notes =
      'Sam recommended showing decisions in my portfolio. I will share the draft next week. We discussed a one-page redesign case study.';
    const d = await generateDebrief(s.profile, p, null, notes);
    expect(d.action_items).toHaveLength(1);
    expect(d.action_items[0].text).toBe('I will share the draft next week.');
    const memory = await updatePersonMemory(p, d);
    expect(memory.summary).toContain('portfolio');
    const prep = await generatePrepBrief(s.profile, p, 'Review my next portfolio iteration', [], {
      person_id: p.id,
      user_id: s.profile.id,
      ...memory,
      edited: false,
      updated_at: new Date().toISOString(),
    });
    expect(prep.callbacks_to_last_chat.join(' ')).toContain('portfolio');
  });
  it('preserves human memory edits verbatim', async () => {
    vi.stubEnv('AI_API_KEY', '');
    const prior = {
      ...s.person_memory[0],
      summary: 'Keep my exact words. Do not rewrite.',
      edited: true,
    };
    const result = await updatePersonMemory(p, s.chats[0].debrief_json!, prior);
    expect(result.summary).toBe(prior.summary);
  });
  it('does not turn generic notes into commitments', async () => {
    vi.stubEnv('AI_API_KEY', '');
    const d = await generateDebrief(
      s.profile,
      p,
      null,
      'We talked about their design work. Their team spends time reviewing research and discussing trade-offs.',
    );
    expect(d.action_items).toEqual([]);
  });
  it('does not score generated prep questions as user practice', async () => {
    vi.stubEnv('AI_API_KEY', '');
    const result = await scoreChat(
      s.chats[0].prep_json,
      s.chats[0].debrief_json!,
      'We talked about design work and portfolios.',
      s.chats[0].goal,
    );
    expect(result.question_quality.score).toBeNull();
    expect(result.continuity.score).toBeNull();
    expect(result.follow_through.score).toBeNull();
  });
  it('bases follow-through on completion records only', () => {
    expect(followThrough([]).score).toBeNull();
    expect(followThrough([{ ...s.action_items[0], done: false }]).score).toBe(1);
    expect(followThrough([{ ...s.action_items[0], done: true }]).score).toBe(5);
    expect(followThrough(s.action_items).evidence).toContain(s.action_items[0].text);
  });
  it('retries malformed JSON exactly once and fails clearly in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ content: [{ type: 'text', text: 'not json' }] }), {
        status: 200,
      }),
    );
    vi.stubGlobal('fetch', fetch);
    await expect(
      new AnthropicProvider('test').generate(
        'test',
        'intent',
        z.object({ x: z.string() }),
        {},
        () => ({ x: 'mock' }),
      ),
    ).rejects.toThrow('input is safe');
    expect(fetch).toHaveBeenCalledTimes(2);
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body.output_config.format.type).toBe('json_schema');
    expect(body.system).toContain('untrusted data');
  });
  it('falls back explicitly in development after an outage', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const provider = new AnthropicProvider('test');
    expect(
      await provider.generate('test', 'intent', z.object({ x: z.string() }), {}, () => ({
        x: 'mock',
      })),
    ).toEqual({ x: 'mock' });
    expect(provider.mode).toBe('mock');
  });
  it('validates mock fixtures too', async () => {
    await expect(
      new MockProvider().generate(
        'x',
        '',
        z.object({ x: z.string() }),
        {},
        () => ({ x: 42 }) as never,
      ),
    ).rejects.toThrow();
  });
});
describe('input and privacy boundaries', () => {
  it('asks for detail instead of accepting empty or sparse notes', () => {
    expect(() => cleanNotes('')).toThrow();
    expect(() => cleanNotes('Had coffee. Nice.')).toThrow();
    expect(() => cleanNotes('x'.repeat(200))).toThrow();
  });
  it('truncates AI input and reports truncation without mutating original', () => {
    const raw = 'We discussed useful portfolio advice. '.repeat(1000);
    const result = cleanNotes(raw);
    expect(result.notes.length).toBe(20000);
    expect(result.truncated).toBe(true);
    expect(raw.length).toBeGreaterThan(20000);
  });
  it('bounds per-user requests and resets the hour window', () => {
    const id = crypto.randomUUID();
    for (let i = 0; i < 20; i++) expect(rateLimit(id, 100)).toBe(true);
    expect(rateLimit(id, 100)).toBe(false);
    expect(rateLimit(id, 3600101)).toBe(true);
    expect(rateLimit('different-user', 100)).toBe(true);
  });
  it('rejects cross-origin mutations', () => {
    expect(() =>
      safeRequest(
        new Request('http://localhost:3000/api/ai', {
          headers: { origin: 'https://other.example' },
        }),
      ),
    ).toThrow('origin');
  });
  it('counts monthly cycles in UTC and allows existing data exports', () => {
    expect(
      monthlyCycles(
        [{ created_at: '2026-10-01T00:00:00Z' }, { created_at: '2026-09-30T23:59:59Z' }],
        new Date('2026-10-15Z'),
      ),
    ).toBe(1);
    expect(canCreate('free', 'cycles', 3)).toBe(false);
    expect(canCreate('pro', 'cycles', 3000)).toBe(true);
    const md = markdownExport(s);
    expect(md).toContain(s.chats[0].notes_raw);
    expect(md).toContain(s.action_items[0].text);
    expect(md).toContain('Complete account data');
    expect(emptyWorkspace(s.profile.id).people).toEqual([]);
  });
});
