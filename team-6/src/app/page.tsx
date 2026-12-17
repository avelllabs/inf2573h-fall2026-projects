import type { Metadata } from 'next';
import {
  SiteHeader,
  SiteHero,
  SitePain,
  SitePaths,
  SiteWorksWith,
  SiteWhy,
  SiteLoop,
  SitePeople,
  SiteAI,
  SiteFAQ,
  SiteCTA,
  SiteFooter,
} from '@/components/site';
import { AIInMotion } from '@/components/landing';
import { siteUrl } from '@/lib/env';
export const metadata: Metadata = {
  title: { absolute: 'Grid AI' },
  description:
    'Grid plans your coffee chats, turns scrappy notes into next steps, and drafts the thank-you they’ll actually remember. AI drafts. You decide. You hit send.',
  alternates: { canonical: '/' },
  openGraph: {
    title: 'Grid',
    description:
      'The connection is just the beginning. The coffee-chat companion for students and career-switchers.',
    url: siteUrl,
    type: 'website',
    images: ['/opengraph-image'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Grid',
    description:
      'The connection is just the beginning. The coffee-chat companion for students and career-switchers.',
    images: ['/opengraph-image'],
  },
};
const faqs = [
  [
    'Who is Grid for?',
    'Students, new grads and career-switchers. Anyone doing coffee chats, informational interviews or mentor 1:1s who wants each one to lead somewhere.',
  ],
  [
    'Does Grid record my calls or read my inbox?',
    'No. Nothing is recorded, scraped or synced. Grid only knows what you type or say into it.',
  ],
  [
    'Will Grid message people for me?',
    'Never. Follow-ups and intro notes are drafts you copy or open in your own email. You read them, tweak them and hit send.',
  ],
  [
    'How do I know the AI got it right?',
    'Every line Grid drafts points back to the sentence in your notes it came from. Anything it can’t trace is flagged, and nothing saves until you’ve checked it.',
  ],
  [
    'What happens to my notes?',
    'They’re private to your account. They go to our AI provider only to make the drafts you ask for, and are never used to train models. Keep sensitive details about other people out of them.',
  ],
  [
    'What does it cost?',
    'Starter is free: 5 people and 3 full chats a month, plan to follow-up. Pro is $9 a month for unlimited chats and people. Export everything, any time, on either plan.',
  ],
];
export default function Home() {
  return (
    // The landing page sits on white (the app keeps its soft grey); dark mode is unchanged.
    <div className="bg-white [--bg:#ffffff] dark:bg-[#0b1220] dark:[--bg:#0b1220]">
      <SiteHeader />
      <main id="main" className="overflow-x-clip">
        <SiteHero />
        <SitePain />
        <SitePaths />
        <SiteLoop />
        <SiteWhy />
        <SitePeople />
        <SiteAI />
        {/* V1's live chat: Grid answering from your notes, typed out in real time. */}
        <AIInMotion />
        <SiteWorksWith />
        <SiteFAQ items={faqs} />
        <SiteCTA />
      </main>
      <SiteFooter />
    </div>
  );
}
