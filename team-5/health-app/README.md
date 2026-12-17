# Form application

The runnable app is [mobile](mobile/README.md): Expo / React Native / TypeScript for iOS, Android and a web development preview. [Backend](backend/README.md) contains Supabase migrations and the authenticated coach Edge Function; [shared](shared/coach.ts) contains the public conversation and plan contract.

The first AI slice supports signed-in conversation, reviewable workout/meal drafts and explicitly confirmed versioned changes. Existing manual plans, logs and rewards remain available. See the coach contract and remaining work; verified outcomes belong in ACTION_LOG.md.

The `frontend`, `ai-companion` and design folders retain earlier experiments and reference material. They are not the deployed application backend. Keep provider credentials and real health data out of Git.
