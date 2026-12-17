# Bloom app

The Bloom web app, built for desktop first, and it also works on a phone screen. **Continue with Google** opens a private cloud garden that syncs across devices. **Try the demo garden** works without an account and starts fresh on every entry or refresh. Name-based login is no longer available. Supabase configuration is required for Google sign-in. See [deployment instructions](../docs/deployment.md) for the migration, Vercel settings, authentication redirects, and validation steps.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
cd app
npm install
npm run dev
```

Then open http://localhost:3000.

## What to try

1. **Sign in**: use **Continue with Google** for your account, or **Try the demo garden** to explore without signing in.
2. **Tutorial**: the first time a name signs in, a short carousel follows one idea from seed to bloom. For a Google account it can't be skipped, and it ends by asking whether the person is taking part in the usability test. Replay it from Settings.
3. **Plant an idea**: type an idea, or click the mic and say it (Chrome, Edge or Safari). Pause for a second and a grey suggestion appears. Press **Tab** to accept it, or ignore it.
4. **Smallest next step**: accept Bloom's grey step with **Tab**, or write your own. Or choose **Break it into small steps**: Bloom proposes 3–5 small steps in order, none ticked; you tick the ones you want (or choose **None of these**), the first one you tick becomes your next step and the rest wait in the project.
5. **Reminder**: tonight, tomorrow, this weekend, or pick a day. Bloom suggests one and you choose.
6. **Home**: your garden (named after you, like "Sylvia's garden") of growing ideas in watercolour, plus widgets for the calendar, coming up, resting ideas and the morning note. Arrange them in **Settings → Home page**, which shows a small copy of your home page. Editing works like phone widgets: choose **Edit** and the widgets jiggle, drag them to move them, press the red − to take one off, and add hidden ones with the green +. With a keyboard, focus a widget and use the arrow keys to move it and Delete to remove it.
7. **Growing**: every step in one place: today's, coming up, whenever you're ready, and done. Tick one to water its plant. Sort by **My order** (drag the dotted grip), **Date** (earliest reminder first) or **Urgency** (ideas that have gone longest without water first, with how long it's been). Reminder times sit at the right of each step. A small flower marks steps that Bloom suggested and you accepted.
8. **Materials**: drag in photos, videos, PDFs or audio, record a voice memo, or write a note. File them under an idea, or keep them loose. Browse them like a photo library: **All · Photos · Videos · Text · Audio** (Text is notes and PDFs), each with a count, and narrow to one idea or a tag. Photos, PDFs and audio up to 25 MB; videos up to 50 MB (the most Supabase's Free plan stores in one file).
9. **Garden**: one flower per idea, growing and bloomed, in the order you planted them. Click a flower and a small card opens beside it with its stage, the steps it took and a link to the idea (close it with ✕, Esc, or a click anywhere else). Switch between **Watercolour** and **Ink** line drawings.
   Plants grow from seed → first bud → growing → in bloom. Ideas untouched for 7 days rest (they droop, with no guilt messages).
10. **Your avatar** (bottom left, or top right on a phone) opens **Profile** (upload a photo and crop it into the round avatar, name, email, garden stats), **Settings** (home page widgets, four colour themes (Riso, Sage, Clay, Plum) that share one style, Light / Dark / Match system, notifications, the morning time, the demo garden and the tutorial) and **Sign out**.

Idea names are up to 50 characters. A longer first line becomes the name, cut at a word, and the full text stays as the idea's note.

No ideas yet? Click **Load the demo garden** on the Home page.

## How the AI works here

| Without a key (default) | With a Gemini key |
|---|---|
| Built-in rules pick a step by keyword (zine, knit, website, learn…), and a breakdown starts with that step followed by general moves. Works offline. | Gemini writes the step, the reminder suggestion and the breakdown. |

To use Gemini, create a file called `.env.local` in this folder (copy `.env.example`) and add the key from Google Cloud. Never commit this file. If Gemini fails, Bloom falls back to the rules.

Everything the AI suggests carries the same violet **✦ AI** badge (teal in the Plum theme), so it's never mixed up with what the person wrote: the suggestion while planting, the breakdown, the suggested reminder time (**✦ AI pick**) and every step that came from a suggestion. When the built-in rules stand in, the badge reads **✦ Rules** instead.

The AI only **suggests**. Nothing is saved until the person presses Tab, Save or Add step, and a breakdown only keeps the steps they tick. When the rules stand in for the AI, the breakdown says so.

## Storage

| Feature | Demo garden | Google account |
|---|---|---|
| Access | Try the demo garden, no account needed | Google sign-in through Supabase |
| Ideas, steps, account and settings | Temporary page memory | Private Supabase garden document |
| Materials | Temporary page memory | Private Supabase Storage |
| Reminders and morning note | Shown while Bloom is open in a tab | Shown while Bloom is open in a tab |

Wait for a successful save before opening cloud changes on another device. Demo changes and uploads are never persisted; reopening or refreshing starts with the initial sample garden. Theme and other view preferences remain local to each browser. Legacy name-based sessions no longer grant access; existing local garden data is preserved but is not automatically imported.

## Analytics

The optional [PostHog connection](../docs/analytics.md) records pageviews and identifies signed-in users with their Supabase Auth UUID, email, and Google display name. Signed-out and demo visitors remain anonymous. Participants self-identify through the first-run tutorial question (`study_participant`). Approved usability task events record successful saves, voice outcomes, and idea/garden visits without participant content. An optional three-question end-of-study API survey opens after eligible participants find their finished flower. Session replay remains disabled.
