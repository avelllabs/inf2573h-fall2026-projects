import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy | Bloom",
  description: "How Bloom collects, uses, stores and protects information during the usability study.",
};

export default function PrivacyPage() {
  return (
    <main className="privacy-page page narrow">
      <Link href="/" className="back">← Back to Bloom</Link>
      <header className="page-head">
        <p className="eyebrow">Bloom · INF2573 Group Two</p>
        <h1 className="display">Privacy Policy</h1>
        <p className="sub">Last updated: November 25, 2026</p>
      </header>

      <p>Bloom is a student project that helps you develop ideas through small steps. This policy explains how the Bloom study team collects and uses information when you use the app or participate in our usability study. By signing in, you agree to the collection and use described here. You can read this policy without creating an account.</p>

      <section aria-labelledby="privacy-collect">
        <h2 id="privacy-collect" className="h2">1. Information we collect</h2>
        <ul>
          <li><strong>Account details.</strong> Google sign-in provides your name, email address, basic profile information and an account identifier through Supabase Authentication. We do not receive your Google password.</li>
          <li><strong>Your garden.</strong> We store the ideas, steps, reminders, completion notes, profile information and settings you save, together with related timestamps and identifiers.</li>
          <li><strong>Attachments.</strong> Photos, PDFs, audio, video, written notes and voice-memo transcriptions you choose to save are stored as part of your garden. The Bloom iPhone app removes location data from photos before upload. Photos uploaded from a web browser are stored as you upload them, so any location data saved in the photo file stays with it.</li>
          <li><strong>Usage information.</strong> PostHog receives page visits, app actions, task completion events, basic browser/device information and your study-participant answer. Signed-in activity is linked to your account identifier, name and email.</li>
          <li><strong>AI feature records.</strong> When Bloom suggests a step or breaks an idea into steps, PostHog receives a record of which feature ran, the prompt version, the AI model, how long it took, whether Gemini or Bloom&apos;s built-in suggestions answered and whether the answer had the expected format. These records do not include your ideas, steps or the AI&apos;s replies, and they use a random identifier that is not linked to your account. When an AI assistant you connected uses Bloom, PostHog receives which action it used, whether it worked and how long it took. These records are linked to your account identifier but never include what the assistant read or sent.</li>
          <li><strong>Study feedback.</strong> Participants complete a final three-question rating survey. These responses are linked to their account in PostHog.</li>
        </ul>
      </section>

      <section aria-labelledby="privacy-replay">
        <h2 id="privacy-replay" className="h2">2. Session replay during the study</h2>
        <p>If you answer Yes to being a study participant on this browser, PostHog records your interactions within Bloom while you are signed in and analytics is allowed. The Bloom study team can review clicks, scrolling, navigation and changes to the page.</p>
        <p><strong>Replays can show your displayed account details, idea and step text, notes, transcriptions and ordinary form inputs.</strong> They are linked to your account. Please avoid entering information you do not want the study team to review.</p>
        <p>Passwords and login credentials are excluded. Photos, audio, video files and embedded documents are blocked in replay. We do not capture network request/response bodies, request headers or console logs through replay. Replay does not record other websites, other apps, your device screen outside Bloom or microphone audio.</p>
        <p>Signed-out visitors and demo visitors are not replayed. A stored study-participant answer applies to that browser; it is separate from the final survey response.</p>
      </section>

      <section aria-labelledby="privacy-use">
        <h2 id="privacy-use" className="h2">3. How we use information</h2>
        <p>We use information to authenticate you, save and synchronize your garden, provide the features you request, understand usability problems and improve Bloom. The study team reviews activity, replays and ratings to assess the testing tasks. We do not sell your personal information or use it for targeted advertising.</p>
      </section>

      <section aria-labelledby="privacy-voice-ai">
        <h2 id="privacy-voice-ai" className="h2">4. Voice and AI features</h2>
        <p>Voice typing uses your browser&apos;s speech-recognition service. Depending on the browser, audio may be sent to its speech provider, such as Google, for transcription. Microphone access requires browser permission. Voice memos you choose to save are stored in your garden; their visible transcriptions may appear in study replays.</p>
        <p>When AI suggestions are enabled, Bloom may send idea text and existing step text to <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noopener noreferrer">Google Gemini</a> to generate suggested steps or plans. Google processes this text under the Gemini API terms that apply to Bloom&apos;s account, which may allow Google to use it to improve its services. Please avoid writing information you would not want shared with Google in ideas or steps you use with AI. If AI is not configured or a request fails, Bloom uses built-in suggestions. These features can also be used in demo mode, so using the demo does not prevent processing by a speech or AI provider.</p>
        <p>If you connect Bloom to an AI assistant you use, such as Claude or ChatGPT (Settings → Use Bloom from your AI), that assistant can read your ideas, steps, reminders and the text of your notes and voice-memo transcriptions, and can plant ideas, add and change steps and mark them done. It gets this access only after you allow it on Bloom&apos;s permission page, it can&apos;t open your photos or files or delete anything, and you can disconnect it in Settings at any time. What the assistant receives is handled under its provider&apos;s own terms and privacy policy.</p>
        <p>If you choose Add to calendar, the step&apos;s text and time go to the calendar you pick: Google Calendar opens with them filled in, and Apple Calendar uses a file saved to your device. Bloom doesn&apos;t read your calendar.</p>
        <p>If you share a garden picture, Bloom draws it on your device and it goes only where you send it. It shows the garden&apos;s name, the names of the people in it and the flowers, but not your project titles.</p>
      </section>

      <section aria-labelledby="privacy-providers">
        <h2 id="privacy-providers" className="h2">5. Service providers and access</h2>
        <p>We use the following providers to run Bloom. They process information under their own applicable terms and privacy policies, and may receive technical request data such as IP addresses and timestamps to deliver and secure their services:</p>
        <ul>
          <li><a href="https://supabase.com/privacy" target="_blank" rel="noopener noreferrer">Supabase</a> for authentication, garden data and private file storage.</li>
          <li><a href="https://vercel.com/legal/privacy-policy" target="_blank" rel="noopener noreferrer">Vercel</a> for hosting and application requests.</li>
          <li><a href="https://posthog.com/privacy" target="_blank" rel="noopener noreferrer">PostHog</a> for usage analytics, participant replays and survey responses. Bloom uses PostHog&apos;s US region.</li>
          <li><a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google</a> for Google sign-in, and where enabled or supported, Gemini and browser speech recognition.</li>
        </ul>
        <p>The Bloom study team can access study information and administer account data for the purposes described above. Providers may process information outside your country, including in the United States.</p>
      </section>

      <section aria-labelledby="privacy-storage">
        <h2 id="privacy-storage" className="h2">6. Browser storage and demo mode</h2>
        <p>Bloom uses browser storage to maintain your sign-in session and remember preferences, tutorial completion, your study-participant answer and whether you submitted the final survey. Clearing this storage may sign you out or cause the tutorial and survey to appear again. PostHog uses memory-only analytics state in this app; existing SDK analytics opt-out choices are respected.</p>
        <p>Demo garden changes and attachments stay in page memory and start fresh on each entry or refresh. Demo pageviews and app actions may still be collected anonymously. Demo activity is not associated with a Google account and is not replayed.</p>
      </section>

      <section aria-labelledby="privacy-retention">
        <h2 id="privacy-retention" className="h2">7. Retention and security</h2>
        <p>Garden data and attachments remain in the configured cloud storage until removed by you or the study team. Session replay is configured for 30-day retention. Other analytics and survey records remain until deleted by the study team or according to the provider&apos;s retention settings.</p>
        <p>We use HTTPS, account-based access controls and private attachment storage to help protect information. No online service can guarantee absolute security.</p>
      </section>

      <section aria-labelledby="privacy-choices">
        <h2 id="privacy-choices" className="h2">8. Your choices and deletion requests</h2>
        <p>You can edit or delete content through Bloom, decline study participation in the first-use tutorial, decline microphone permission, use the demo without a Google account or stop using the app. For access, correction, account deletion or removal of study records, contact the Bloom study facilitator who invited you to testing.</p>
        <p>Signing out does not delete saved information. Deleting garden content or a Bloom account does not automatically remove previously collected PostHog activity, survey responses or replays; ask the study team to handle those records separately. Clearing browser storage also does not delete your cloud garden.</p>
        <p>On iPhone, Bloom reminders show the idea&apos;s title and the step text, which can appear on your lock screen. To hide them, go to iPhone Settings, then Notifications, then Bloom, and set Show Previews to When Unlocked or Never.</p>
      </section>

      <section aria-labelledby="privacy-changes">
        <h2 id="privacy-changes" className="h2">9. Updates to this policy</h2>
        <p>We may update this policy as Bloom or the study changes. The date at the top identifies the current version. Material changes to study data collection will be communicated to participants.</p>
      </section>

      <section aria-labelledby="privacy-contact">
        <h2 id="privacy-contact" className="h2">10. Contact us</h2>
        <p>For questions about this policy or your information, contact your Bloom study facilitator or an INF2573 Group Two team member through the channel used to arrange your test. Please do not post personal information or account credentials in public GitHub issues.</p>
      </section>
      <Link href="/" className="back">← Back to Bloom</Link>
    </main>
  );
}
