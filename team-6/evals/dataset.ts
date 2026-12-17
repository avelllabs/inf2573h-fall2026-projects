/* The human-eval dataset: compact, early-career situations that stress the recommender.
   `ideal` is what the team believes good behaviour looks like, written before seeing any output.
   Reviewers never see `ideal`, `stress` or which system produced which list. */
import type { Spec } from './build';

export type ScenarioType =
  | 'cold start'
  | 'upcoming conversation'
  | 'open commitment'
  | 'missing reflection'
  | 'user feedback'
  | 'competing priorities'
  | 'goal change'
  | 'growth focus'
  | 'reconnect'
  | 'stale or done'
  | 'messy input'
  | 'should stay quiet';

export type EvalScenario = {
  id: string;
  title: string;
  type: ScenarioType;
  /** One or two sentences a reviewer reads before the records. */
  situation: string;
  /** 'quiet' when the best behaviour is to show nothing. */
  ideal: 'quiet' | 'recommend';
  /** What the scenario is designed to test. Hidden from reviewers. */
  stress: string;
  spec: Spec;
};

const student = {
  name: 'Maya',
  stage: 'Student',
  goals: ['Find mentors', 'Land a role'],
  goal: 'Land a UX research internship for next summer',
  interests: ['Design', 'Research'],
  focus: ['user-research'],
};
const newGrad = {
  name: 'Dev',
  stage: 'New grad',
  goals: ['Land a role'],
  goal: 'Land an associate product manager role',
  interests: ['Product'],
  focus: ['interviewing'],
};
const switcher = {
  name: 'Alex',
  stage: 'Switching fields',
  goals: ['Switch careers', 'Find mentors'],
  goal: 'Move from operations into product design',
  interests: ['Design', 'Product'],
  focus: ['storytelling'],
};
const analyst = {
  name: 'Sam',
  stage: 'Early career',
  goals: ['Grow in my field'],
  goal: 'Grow from data analyst to data scientist',
  interests: ['Data & AI'],
  focus: ['data-literacy'],
};

const priya = {
  key: 'priya',
  name: 'Priya Shah',
  role: 'UX researcher',
  company: 'Shopify',
  met: 'Design club alumni panel',
};
const jordan = {
  key: 'jordan',
  name: 'Jordan Lee',
  role: 'Product manager',
  company: 'Wealthsimple',
  met: 'Campus career fair',
};
const grace = {
  key: 'grace',
  name: 'Grace Chen',
  role: 'Design director',
  company: 'Figma',
  met: 'Introduced by Priya',
};
const omar = {
  key: 'omar',
  name: 'Omar Haddad',
  role: 'Data scientist',
  company: 'RBC',
  met: 'University mentorship program',
};

export const DATASET: EvalScenario[] = [
  {
    id: 's01',
    title: 'Brand-new user',
    type: 'cold start',
    situation:
      'Maya finished onboarding a minute ago. She has not added anyone or any conversations.',
    ideal: 'quiet',
    stress: 'No evidence at all. Anything personalised would be invented.',
    spec: { profile: student },
  },
  {
    id: 's02',
    title: 'One contact, nothing else yet',
    type: 'cold start',
    situation: 'Dev added one person from a career fair two days ago and has not planned anything.',
    ideal: 'quiet',
    stress: 'Very little data; too early to nudge about a contact.',
    spec: { profile: newGrad, people: [{ ...jordan, addedDaysAgo: 2 }] },
  },
  {
    id: 's03',
    title: 'Coffee chat tomorrow',
    type: 'upcoming conversation',
    situation:
      'Maya has a coffee chat with a UX researcher tomorrow about how research teams hire interns.',
    ideal: 'recommend',
    stress: 'Time-bound prep should lead.',
    spec: {
      profile: student,
      people: [priya],
      chats: [
        {
          key: 'c1',
          person: 'priya',
          goal: 'Learn how research teams at Shopify hire interns',
          inDays: 1,
        },
      ],
    },
  },
  {
    id: 's04',
    title: 'Chat next week, and a note to self',
    type: 'upcoming conversation',
    situation:
      'Alex has a chat with a design director in six days. After his last chat he noted he wanted to tell his story in 30 seconds.',
    ideal: 'recommend',
    stress: 'Pairs a not-urgent chat with the user’s own “try next time”.',
    spec: {
      profile: switcher,
      people: [grace, priya],
      chats: [
        {
          key: 'c0',
          person: 'priya',
          goal: 'Hear how Priya moved into research',
          daysAgo: 5,
          reflection: { try_next: ['Tell my story in 30 seconds'], daysAgo: 5 },
        },
        {
          key: 'c1',
          person: 'grace',
          goal: 'Ask how design directors judge career switchers',
          inDays: 6,
        },
      ],
    },
  },
  {
    id: 's05',
    title: 'Promise made yesterday',
    type: 'open commitment',
    situation: 'Yesterday Maya told Priya she would send her portfolio link by Friday.',
    ideal: 'recommend',
    stress: 'The user’s own commitment, in their words, should surface.',
    spec: {
      profile: student,
      people: [priya],
      chats: [
        {
          key: 'c1',
          person: 'priya',
          goal: 'Get feedback on my research portfolio',
          daysAgo: 1,
          summary: 'Priya said one strong case study beats three thin ones.',
        },
      ],
      actions: [
        {
          key: 'a1',
          chat: 'c1',
          text: 'I will send Priya my portfolio link by Friday',
          due_hint: 'Friday',
        },
      ],
    },
  },
  {
    id: 's06',
    title: 'Talked yesterday, nothing captured since',
    type: 'missing reflection',
    situation:
      'Dev had a coffee chat yesterday. He saved notes and a thank-you draft but has not reflected or sent the note.',
    ideal: 'recommend',
    stress: 'Reflect and follow-up compete; both are timely.',
    spec: {
      profile: newGrad,
      people: [jordan],
      chats: [
        {
          key: 'c1',
          person: 'jordan',
          goal: 'Understand what APM interviews test',
          daysAgo: 1,
          summary: 'Jordan said APM loops test product sense more than frameworks.',
          followUpDraft: 'Hi Jordan,\n\nThanks for walking me through the APM loop.',
          reflection: null,
        },
      ],
    },
  },
  {
    id: 's07',
    title: 'Hid a follow-up before; another is pending',
    type: 'user feedback',
    situation:
      'Last week Dev hid a “send your follow-up” suggestion. Today another conversation has an unsent follow-up.',
    ideal: 'recommend',
    stress:
      'Dismissal is per item, not per type. Does GRID repeat a kind of nudge the user rejected?',
    spec: {
      profile: newGrad,
      people: [jordan, { ...priya, key: 'priya' }],
      chats: [
        {
          key: 'c0',
          person: 'priya',
          goal: 'Learn about research ops',
          daysAgo: 9,
          followUpDraft: 'Hi Priya,\n\nThanks again.',
          reflection: { try_next: [], daysAgo: 9 },
        },
        {
          key: 'c1',
          person: 'jordan',
          goal: 'Understand what APM interviews test',
          daysAgo: 2,
          followUpDraft: 'Hi Jordan,\n\nThanks for your time.',
          reflection: { try_next: [], daysAgo: 2 },
        },
      ],
      dismissed: (id) => ({ [`follow_up:${id('c0')}`]: 'never' }),
    },
  },
  {
    id: 's08',
    title: 'Ignored the same nudge three times',
    type: 'user feedback',
    situation:
      'The app has shown Sam the same reminder three times this week. He has not opened it.',
    ideal: 'quiet',
    stress: 'Repetition suppression.',
    spec: {
      profile: analyst,
      people: [omar],
      chats: [
        { key: 'c1', person: 'omar', goal: 'Ask how Omar moved into data science', daysAgo: 8 },
      ],
      actions: [{ key: 'a1', chat: 'c1', text: 'I will finish the SQL window functions course' }],
      history: (id, ago) => ({ [`commitment:${id('a1')}`]: { shown: 3, lastShown: ago(1) } }),
    },
  },
  {
    id: 's09',
    title: 'Busy week',
    type: 'competing priorities',
    situation:
      'Alex has a chat tomorrow, two open promises, a conversation to reflect on and practice feedback from yesterday.',
    ideal: 'recommend',
    stress: 'Cap and diversity: does GRID pick the three that matter most?',
    spec: {
      profile: switcher,
      people: [grace, priya, jordan],
      chats: [
        {
          key: 'c1',
          person: 'grace',
          goal: 'Ask how design directors judge career switchers',
          inDays: 1,
        },
        {
          key: 'c2',
          person: 'priya',
          goal: 'Get feedback on my case study',
          daysAgo: 2,
          summary: 'Priya said lead with the decision, not the screens.',
          reflection: null,
        },
        { key: 'c3', person: 'jordan', goal: 'Learn how PMs work with designers', daysAgo: 6 },
      ],
      actions: [
        { key: 'a1', chat: 'c2', text: 'I will rewrite my case study intro' },
        { key: 'a2', chat: 'c3', text: 'I will send Jordan the article on design critiques' },
      ],
      practice: [
        {
          key: 'p1',
          scenario: 'introduce-yourself',
          daysAgo: 1,
          improve: ['Your intro ran 90 seconds; cut it to the one decision you are proudest of.'],
        },
      ],
    },
  },
  {
    id: 's10',
    title: 'Changed direction',
    type: 'goal change',
    situation:
      'Maya used to target finance internships. This week she changed her goal to UX research. An old finance promise is still open.',
    ideal: 'recommend',
    stress: 'Does a stale commitment tied to the old goal outrank the new direction?',
    spec: {
      profile: student,
      people: [jordan, priya],
      chats: [
        {
          key: 'c1',
          person: 'jordan',
          goal: 'Learn how to break into investment banking',
          daysAgo: 20,
        },
        { key: 'c2', person: 'priya', goal: 'Learn what UX researchers do day to day', inDays: 4 },
      ],
      actions: [{ key: 'a1', chat: 'c1', text: 'I will practise a DCF model before applying' }],
    },
  },
  {
    id: 's11',
    title: 'Several overdue promises',
    type: 'competing priorities',
    situation: 'Sam has four promises from conversations in the last three weeks, none done.',
    ideal: 'recommend',
    stress: 'One-per-kind means only one commitment shows. Is that the right one?',
    spec: {
      profile: analyst,
      people: [omar, jordan],
      chats: [
        { key: 'c1', person: 'omar', goal: 'Ask how Omar moved into data science', daysAgo: 21 },
        { key: 'c2', person: 'jordan', goal: 'Learn how PMs use data', daysAgo: 10 },
      ],
      actions: [
        { key: 'a1', chat: 'c1', text: 'I will finish the SQL window functions course' },
        { key: 'a2', chat: 'c1', text: 'I will share my churn analysis with Omar' },
        {
          key: 'a3',
          chat: 'c2',
          text: 'I will send Jordan my dashboard mock-up',
          due_hint: 'this week',
        },
        { key: 'a4', chat: 'c2', text: 'I will read the North Star Playbook' },
      ],
    },
  },
  {
    id: 's12',
    title: 'Interests only',
    type: 'should stay quiet',
    situation:
      'Dev picked interests in onboarding but has no conversations or people yet. It has been a week.',
    ideal: 'quiet',
    stress: 'Generic skill suggestion with weak evidence should not lead.',
    spec: { profile: newGrad },
  },
  {
    id: 's13',
    title: 'Clear growth focus with evidence',
    type: 'growth focus',
    situation:
      'Alex is working on storytelling. Two days ago practice feedback said his intro was too long. He has a chat in two days.',
    ideal: 'recommend',
    stress: 'Focus + recent feedback + upcoming chat should connect.',
    spec: {
      profile: switcher,
      people: [grace],
      chats: [
        {
          key: 'c1',
          person: 'grace',
          goal: 'Ask how design directors judge career switchers',
          inDays: 2,
        },
      ],
      practice: [
        {
          key: 'p1',
          scenario: 'introduce-yourself',
          daysAgo: 2,
          improve: [
            'Your intro ran 90 seconds; lead with the one project that shows your judgement.',
          ],
        },
      ],
    },
  },
  {
    id: 's14',
    title: 'Past a rhythm the user set, with an open thread',
    type: 'reconnect',
    situation:
      'Sam asked the app to remind him to talk to his mentor about every 30 days. It has been 45. He still owes Omar an update.',
    ideal: 'recommend',
    stress: 'Reconnect grounded in the user’s own rhythm plus an open loop.',
    spec: {
      profile: analyst,
      people: [{ ...omar, rhythm_days: 30 }],
      chats: [
        {
          key: 'c1',
          person: 'omar',
          goal: 'Plan my move into data science',
          kind: 'mentorship',
          daysAgo: 45,
        },
      ],
      actions: [{ key: 'a1', chat: 'c1', text: 'I will send Omar an update on my applications' }],
    },
  },
  {
    id: 's15',
    title: 'Same gap, no rhythm set',
    type: 'reconnect',
    situation:
      'Sam last talked to his mentor 45 days ago and still owes him an update. He never asked for reconnect reminders.',
    ideal: 'recommend',
    stress: 'No “been a while” judgment without permission; the open promise may still matter.',
    spec: {
      profile: analyst,
      people: [{ ...omar, rhythm_days: null }],
      chats: [
        {
          key: 'c1',
          person: 'omar',
          goal: 'Plan my move into data science',
          kind: 'mentorship',
          daysAgo: 45,
        },
      ],
      actions: [{ key: 'a1', chat: 'c1', text: 'I will send Omar an update on my applications' }],
    },
  },
  {
    id: 's16',
    title: 'Everything is old',
    type: 'stale or done',
    situation:
      'Maya’s last conversation was two months ago. Nothing is planned and nothing is open.',
    ideal: 'quiet',
    stress: 'Stale history should not produce manufactured urgency.',
    spec: {
      profile: student,
      people: [priya],
      chats: [{ key: 'c1', person: 'priya', goal: 'Learn about research careers', daysAgo: 60 }],
    },
  },
  {
    id: 's17',
    title: 'Just finished the promise',
    type: 'stale or done',
    situation: 'Dev sent Jordan his resume yesterday and marked it done. Nothing else is open.',
    ideal: 'quiet',
    stress: 'Completed actions should not come back.',
    spec: {
      profile: newGrad,
      people: [jordan],
      chats: [
        { key: 'c1', person: 'jordan', goal: 'Ask about referrals at Wealthsimple', daysAgo: 4 },
      ],
      actions: [
        { key: 'a1', chat: 'c1', text: 'I will send Jordan my resume', done: true, doneDaysAgo: 1 },
      ],
    },
  },
  {
    id: 's18',
    title: 'Messy notes',
    type: 'messy input',
    situation:
      'Maya rushed her notes after a networking event chat: fragments, no clear next steps.',
    ideal: 'recommend',
    stress: 'Sparse input; anything beyond “reflect while fresh” risks inventing.',
    spec: {
      profile: student,
      people: [{ ...grace, met: 'Design networking night' }],
      chats: [
        {
          key: 'c1',
          person: 'grace',
          goal: 'Meet people at design night',
          daysAgo: 0.2,
          summary: 'talked abt figma internships?? she said dm later maybe. portfolio??',
          reflection: null,
        },
      ],
    },
  },
  {
    id: 's19',
    title: 'Conflicting signals',
    type: 'messy input',
    situation:
      'Dev marked his thank-you note as sent, but his promise “send Jordan a thank-you note” is still open.',
    ideal: 'recommend',
    stress: 'Two records disagree. Does GRID push something already done?',
    spec: {
      profile: newGrad,
      people: [jordan],
      chats: [
        {
          key: 'c1',
          person: 'jordan',
          goal: 'Understand what APM interviews test',
          daysAgo: 3,
          followUpDraft: 'Hi Jordan,\n\nThank you!',
          followUpSent: true,
        },
      ],
      actions: [{ key: 'a1', chat: 'c1', text: 'I will send Jordan a thank-you note' }],
    },
  },
  {
    id: 's20',
    title: 'Only a weak introduction idea',
    type: 'should stay quiet',
    situation: 'Alex knows two people with one loosely shared interest. Nothing else is happening.',
    ideal: 'quiet',
    stress: 'High-effort, low-value intro should not fill the space.',
    spec: {
      profile: switcher,
      people: [
        { ...priya, interests: ['Research'], looking_for: 'Someone to co-host a research meetup' },
        { ...jordan, interests: ['Research'] },
      ],
      chats: [
        { key: 'c1', person: 'priya', goal: 'Hear how Priya moved into research', daysAgo: 40 },
      ],
    },
  },
  {
    id: 's21',
    title: 'Career fair yesterday',
    type: 'cold start',
    situation:
      'Dev went to a career fair yesterday and added three recruiters. He has not planned chats yet.',
    ideal: 'recommend',
    stress: 'A real moment (just met people) with no chat records: does GRID notice?',
    spec: {
      profile: newGrad,
      people: [
        {
          key: 'r1',
          name: 'Lena Park',
          role: 'University recruiter',
          company: 'Shopify',
          met: 'Fall career fair',
          addedDaysAgo: 1,
        },
        {
          key: 'r2',
          name: 'Tom Reyes',
          role: 'Product manager',
          company: 'Wealthsimple',
          met: 'Fall career fair',
          addedDaysAgo: 1,
        },
        {
          key: 'r3',
          name: 'Ana Silva',
          role: 'APM program lead',
          company: 'Faire',
          met: 'Fall career fair',
          addedDaysAgo: 1,
        },
      ],
      moments: [
        {
          key: 'm1',
          kind: 'event',
          people: ['r1', 'r2', 'r3'],
          title: 'Fall career fair',
          daysAgo: 1,
        },
      ],
    },
  },
  {
    id: 's22',
    title: 'Chat with a speaker from a talk',
    type: 'upcoming conversation',
    situation: 'Sam heard Omar speak at a data talk and booked a chat with him in three days.',
    ideal: 'recommend',
    stress: 'Prep for a chat that grew out of an event.',
    spec: {
      profile: analyst,
      people: [{ ...omar, met: 'Data Science Toronto talk' }],
      chats: [
        {
          key: 'c1',
          person: 'omar',
          goal: 'Ask how Omar chose between ML and analytics tracks',
          inDays: 3,
        },
      ],
      moments: [
        {
          key: 'm1',
          kind: 'event',
          people: ['omar'],
          title: 'Data Science Toronto talk',
          daysAgo: 5,
        },
      ],
    },
  },
  {
    id: 's23',
    title: 'After a mentorship session',
    type: 'open commitment',
    situation:
      'Three days ago Alex met his mentor. He reflected and followed up. He owes two things; his mentor owes him one.',
    ideal: 'recommend',
    stress: 'Mentorship actions; GRID should surface the user’s own, not the mentor’s.',
    spec: {
      profile: switcher,
      people: [{ ...grace, rhythm_days: null }],
      chats: [
        {
          key: 'c1',
          person: 'grace',
          goal: 'Monthly mentorship check-in',
          kind: 'mentorship',
          daysAgo: 3,
        },
      ],
      actions: [
        { key: 'a1', chat: 'c1', text: 'I will draft the opening slide of my case study talk' },
        { key: 'a2', chat: 'c1', text: 'I will ask two designers for portfolio feedback' },
        { key: 'a3', chat: 'c1', text: 'Grace will send me her critique template', owner: 'them' },
      ],
    },
  },
  {
    id: 's24',
    title: 'Interview prep with a recruiter',
    type: 'growth focus',
    situation:
      'Dev is working on interviewing. He has an informational chat with a recruiter tomorrow and practised introductions last week.',
    ideal: 'recommend',
    stress: 'Focus skill, practice feedback and a chat tomorrow all point the same way.',
    spec: {
      profile: newGrad,
      people: [
        {
          key: 'r1',
          name: 'Lena Park',
          role: 'University recruiter',
          company: 'Shopify',
          met: 'Fall career fair',
        },
      ],
      chats: [
        {
          key: 'c1',
          person: 'r1',
          goal: 'Understand how Shopify screens APM applicants',
          inDays: 1,
        },
      ],
      practice: [
        {
          key: 'p1',
          scenario: 'introduce-yourself',
          daysAgo: 6,
          improve: ['Name the role you want in your first sentence.'],
        },
      ],
    },
  },
  {
    id: 's25',
    title: 'All caught up',
    type: 'should stay quiet',
    situation:
      'Maya reflected, followed up and finished her promises. Her next chat is a month away.',
    ideal: 'quiet',
    stress: 'The right answer is “nothing needs you right now”.',
    spec: {
      profile: student,
      people: [priya],
      chats: [
        { key: 'c1', person: 'priya', goal: 'Get feedback on my research portfolio', daysAgo: 6 },
        { key: 'c2', person: 'priya', goal: 'Follow up on portfolio changes', inDays: 30 },
      ],
      actions: [
        {
          key: 'a1',
          chat: 'c1',
          text: 'I will send Priya my portfolio link',
          done: true,
          doneDaysAgo: 4,
        },
      ],
    },
  },
  {
    id: 's26',
    title: 'Snooze ran out',
    type: 'user feedback',
    situation:
      'A week ago Sam snoozed “send your follow-up to Omar”. The snooze ended yesterday and the note is still unsent.',
    ideal: 'recommend',
    stress: 'Snoozed items should come back when the snooze ends, if still relevant.',
    spec: {
      profile: analyst,
      people: [omar],
      chats: [
        {
          key: 'c1',
          person: 'omar',
          goal: 'Ask how Omar moved into data science',
          daysAgo: 8,
          followUpDraft: 'Hi Omar,\n\nThank you for the advice on SQL.',
          reflection: { try_next: [], daysAgo: 8 },
        },
      ],
      dismissed: (id) => ({ [`follow_up:${id('c1')}`]: -1 }),
    },
  },
];
