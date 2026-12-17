# Bloom user-testing deployment

## Architecture

The existing garden pages and data model are retained. Google is the only account sign-in method; name-based login has been removed. The anonymous demo remains available and stores participant changes and attachments only in page memory. Every entry or refresh starts with the initial sample garden. Sample data can also be added after authentication. The Google button uses Supabase Auth with PKCE. Google-authenticated gardens use `public.bloom_gardens`, keyed by the authenticated user id, and the private `bloom-materials` Storage bucket. The garden document contains ideas, steps, material metadata, settings, and profile details. Theme, drawing style, tutorial completion, and list sorting remain browser preferences.

The document model keeps each garden update atomic and avoids changing the existing product model for user testing. It is limited to 5 MB of JSON per user; attachment bytes are stored separately. Saves use a monotonically increasing revision. Concurrent tabs/devices cannot silently overwrite newer data. They must reload after resolving a conflict. This is not live collaborative editing.

## 1. Apply the database migration

Target project: `yvznqujfxhaxdgpyuowz`.

1. Open the project's Supabase SQL Editor.
2. Create a new query named `Enable Bloom cloud gardens`.
3. Paste and run `supabase/migrations/202610150001_bloom_cloud.sql` once.
4. Confirm that `public.bloom_gardens`, the `save_bloom_garden` function, and the private `bloom-materials` bucket exist.

The migration is transactional and creates new objects. It does not modify existing application tables or Google provider settings. If one of these objects already exists, inspect its definition before proceeding; do not drop user data or repeatedly rerun a failed migration blindly.

Do not run `supabase/tests/local-fixture.sql` or `supabase/tests/isolation.sql` in the hosted project. Those files are exclusively for a disposable local PostgreSQL instance.

Review Storage's project-wide file-size limit as well as the bucket limit. The project is on Supabase's Free plan, which stores files up to 50 MB each, so Bloom's UI allows 25 MB images/PDFs/audio and 50 MB videos (the bucket's own 200 MB limit doesn't apply). The phone app shrinks videos to fit. On a paid plan, raise the global limit before raising the app's limits. The application reports upload failures instead of recording a successful upload.

## 2. Configure the existing Vercel project

- Team/scope: `inf2573-group-two`
- Project: `inf2573-group-two`
- Repository: `kehansun/inf2573-group-two`
- Production branch: `main`
- Root Directory: `app`
- Framework Preset: `Next.js`
- Node.js: `24.x`
- Build command: the package default, `npm run build`
- Output Directory: the framework default

Add these variables to Production and the Preview environment used for testing:

```text
NEXT_PUBLIC_SUPABASE_URL=https://yvznqujfxhaxdgpyuowz.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<the project's browser-safe publishable key>
```

The variable values are included in the browser build, so use only the publishable key. Never use a secret or `service_role` key here. A key value is not committed to the repository. The optional server-only `GEMINI_API_KEY` is unnecessary for the default rule-based suggestion workflow.

Deploy the implementation branch for preview validation, then merge through a reviewed PR into `main` for production. Redeploy after changing `NEXT_PUBLIC_` variables: already built assets do not acquire new values automatically.

The previously observed Vercel production deployment was an older commit and displayed a 404. Check the root directory and the deployed source commit; a Vercel `Ready` status alone does not verify Bloom's behavior. If Vercel blocks a deployment based on the commit author, an authorized project owner must resolve that access requirement.

## 3. Configure authentication redirects

In Supabase Authentication URL Configuration:

```text
Site URL: https://inf2573-group-two.vercel.app
Redirect URL: https://inf2573-group-two.vercel.app/
```

Add the exact Preview URL used for testing and, when needed, the local development origin. The app redirects back to its own origin `/`, and the Supabase browser client exchanges the PKCE code there. It does not require a separate Next.js callback route.

Google's authorized callback remains the Supabase endpoint:

```text
https://yvznqujfxhaxdgpyuowz.supabase.co/auth/v1/callback
```

Google is already enabled in this project's public Auth settings. Verify Google consent-screen test-user restrictions with the project owner before inviting participants. Do not share Google client secrets in chat or source control.

## 4. Validate before user testing

From `app/`:

```bash
npm ci --cache /workspace/.npm-cache
npm test
npm run lint
npx --no-install tsc --noEmit
npm run build
npm run test:browser
```

`test:browser` starts a dedicated development server on port 3100 with an isolated fake Supabase endpoint and intercepts its requests. Stop another development server for this checkout first. It uses `/usr/bin/chromium` if available, or `CHROMIUM_PATH`; otherwise install Playwright Chromium with `npx playwright install chromium`. These tests verify browser integration and failure handling, not the hosted Google login or hosted database.

For database isolation tests, use a disposable PostgreSQL instance: apply `supabase/tests/local-fixture.sql`, then the migration, then `supabase/tests/isolation.sql`, with `psql -v ON_ERROR_STOP=1`. The fixture substitutes only the managed auth/storage schema pieces needed to test the SQL policies. It does not test Supabase's actual Storage HTTP service.

On the deployed site, use two different Google accounts:

1. Sign in, create an idea and a step, complete the step, and wait for `Garden saved`.
2. Refresh and sign in from another browser/device; verify the same garden appears.
3. Upload a small image, open it after a fresh login, and remove it.
4. Verify the second account sees its own garden and cannot access the first account's rows or Storage objects.
5. Edit the same garden in two tabs. Confirm a stale save reports a conflict instead of overwriting data.
6. Sign out and verify protected garden pages return to the login page.
7. Verify signed-out visitors, including browsers with old name-based sessions, return to the login page with Google and demo entry points. Confirm the demo works without Google, resets on re-entry and refresh without persisting participant data, and the suggestion API works without Gemini.

## Recovery and limitations

- Failed saves remain pending while the page is open. `Retry save` resubmits without bypassing the revision check. Sign-out waits for pending saves; closing the page while saving triggers a browser warning when supported.
- A recovery snapshot is retained under `bloom:v1:cloud-recovery:<user-id>` in that browser's local storage. It is not automatically imported or merged after reload. Before reloading following a conflict, preserve the unsaved copy if needed. The testing team can export that key using browser developer tools; do not paste participant content into analytics or public issues.
- Legacy local sessions no longer grant access. Existing local garden data is retained but is not automatically migrated into Google accounts, preventing shared-laptop data from being assigned to the wrong person.
- Cloud file deletion follows a successful metadata save. A storage deletion failure produces a notice and requires the testing team to remove the leftover private object. An interrupted upload or browser shutdown can also leave unreferenced private files; review orphaned uploads after testing.
- Browser reminders still require an open tab. Deployment does not add a background push scheduler.
- PostHog's connection and usability events is documented in [analytics.md](analytics.md). It requires its own public project configuration; task events use the same configuration, while session replay remains disabled.
