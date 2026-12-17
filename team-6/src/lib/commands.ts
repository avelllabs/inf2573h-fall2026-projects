import { z } from 'zod';
import { REC_KINDS } from './rec-kinds';
import {
  professionalFields,
  professionalSources,
  introStatuses,
  momentKinds,
  practiceFeedbackSchema,
  practiceTurn,
  prefsSchema,
  reflectionInput,
  followUpSchema,
  prepSchema,
  prepOriginSchema,
  backgroundFactSchema,
  askSchema,
  roleChangeSchema,
} from './types';
const tag = z.string().trim().min(1).max(60);
export const personInput = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(120),
  role: z.string().max(200),
  company: z.string().max(200),
  met: z.string().max(500),
  notes: z.string().max(6000),
  interests: z.array(tag).max(12).optional(),
  looking_for: z.string().max(600).optional(),
  can_help_with: z.string().max(600).optional(),
  rhythm_days: z.number().int().min(7).max(365).nullable().optional(),
  background: z.array(backgroundFactSchema).max(30).optional(),
  ask: askSchema.nullable().optional(),
  role_change: roleChangeSchema.nullable().optional(),
  linkedin_url: z
    .union([
      z.literal(''),
      z
        .string()
        .max(300)
        .regex(
          /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[^/?#\s]+\/?$/i,
          'Use a linkedin.com/in/ address.',
        ),
    ])
    .optional(),
});
export const momentInput = z.object({
  id: z.uuid(),
  kind: z.enum(momentKinds),
  person_ids: z.array(z.uuid()).min(1).max(12),
  title: z.string().trim().min(1).max(200),
  note: z.string().max(4000),
  happened_at: z.iso.datetime(),
  intro_status: z.enum(introStatuses).nullable().optional(),
  reflection: reflectionInput.nullable().optional(),
});
export const practiceInput = z.object({
  id: z.uuid(),
  scenario_id: z.string().max(80),
  chat_id: z.uuid().nullable().optional(),
  person_id: z.uuid().nullable().optional(),
  turns: z.array(practiceTurn).max(60),
  feedback: practiceFeedbackSchema.nullable(),
  status: z.enum(['active', 'completed']),
  completed_at: z.iso.datetime().nullable(),
});
export const commandSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('person'), payload: personInput }),
  z.object({ action: z.literal('deletePerson'), payload: z.object({ id: z.uuid() }) }),
  z.object({
    action: z.literal('merge'),
    payload: z.object({ source: z.uuid(), target: z.uuid() }),
  }),
  z.object({
    action: z.literal('profile'),
    payload: z.object({
      name: z.string().max(120),
      background: z.string().max(1000),
      goal: z.string().max(1000),
      timezone: z.string().max(100),
      onboarded: z.boolean(),
      prefs: prefsSchema.nullable().optional(),
      plan: z
        .array(
          z.object({
            id: z.string().max(60),
            title: z.string().max(160),
            body: z.string().max(300),
            href: z.string().max(200),
            icon: z.string().max(40),
            tint: z.string().max(20),
            done: z.boolean().optional(),
          }),
        )
        .max(8)
        .nullable()
        .optional(),
      resume: z
        .object({
          headline: z.string().max(160),
          summary: z.string().max(600),
          skills: z.array(z.string().max(60)).max(12),
          orgs: z.array(z.string().max(120)).max(8),
        })
        .nullable()
        .optional(),
      professional: z
        .array(
          z.object({
            id: z.string().max(60),
            field: z.enum(professionalFields),
            value: z.string().trim().min(1).max(300),
            source: z.enum(professionalSources),
            sourceDetail: z.string().max(80),
            importedAt: z.iso.datetime(),
          }),
        )
        .max(120)
        .nullable()
        .optional(),
      engagement: z
        .object({
          notifications: z.enum(['off', 'urgent-only']),
          digest: z.enum(['off', 'weekly']),
          digestDay: z.number().int().min(0).max(6),
          quietHours: z.object({
            start: z.number().int().min(0).max(23),
            end: z.number().int().min(0).max(23),
          }),
          mutedKinds: z.array(z.enum(REC_KINDS)).max(10),
        })
        .partial()
        .nullable()
        .optional(),
    }),
  }),
  z.object({
    action: z.literal('memory'),
    payload: z.object({ person_id: z.uuid(), summary: z.string().max(2400) }),
  }),
  z.object({
    action: z.literal('action'),
    payload: z.object({
      id: z.uuid(),
      done: z.boolean(),
      due_at: z.iso.datetime().nullable().optional(),
    }),
  }),
  z.object({
    action: z.literal('chat'),
    payload: z.object({
      id: z.uuid(),
      checked_questions: z.array(z.string().max(1000)).max(8).optional(),
      follow_up_sent: z.boolean().optional(),
      follow_up_draft_edit: z.string().max(10000).optional(),
      board_stage: z.enum(['plan', 'ready', 'followup', 'closed']).nullable().optional(),
      follow_up: followUpSchema.nullable().optional(),
      prep_json: prepSchema.optional(),
      prep_origin: prepOriginSchema.nullable().optional(),
      reflection: reflectionInput.nullable().optional(),
    }),
  }),
  z.object({ action: z.literal('moment'), payload: momentInput }),
  z.object({ action: z.literal('deleteMoment'), payload: z.object({ id: z.uuid() }) }),
  z.object({ action: z.literal('practice'), payload: practiceInput }),
  z.object({ action: z.literal('deletePractice'), payload: z.object({ id: z.uuid() }) }),
  // Grid Insights: hide an insight until a date, or for good.
  z.object({
    action: z.literal('dismiss'),
    payload: z.object({
      id: z.string().max(120),
      until: z.union([z.iso.datetime(), z.literal('never')]).nullable(),
    }),
  }),
  z.object({
    action: z.literal('learning'),
    payload: z.object({
      goals: z.array(z.string().max(80)).max(20),
      saved: z.array(z.string().max(80)).max(40),
    }),
  }),
]);
export type Command = z.infer<typeof commandSchema>;
export type MomentInput = z.infer<typeof momentInput>;
