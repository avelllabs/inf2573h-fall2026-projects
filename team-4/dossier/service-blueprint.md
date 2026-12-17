# Service blueprint: one game night

_Built from our final game flow (see the repo README) and the system architecture._

| Stage | Player actions | Frontstage: TV (shared screen) | Frontstage: phone | Backstage | Support systems |
|---|---|---|---|---|---|
| 1. Set up | Host opens the site on a laptop or TV | Title, QR code, room code | — | New room created | Vercel hosting, Supabase database |
| 2. Join | Scan QR, type a name, describe how you look, keep or redraw the portrait | Seats fill with names and portraits | Join form, portrait sketch, up to 4 redraws | Description checked by word filter on phone and server; portrait drawn | Cloudflare Workers AI (FLUX.1 schnell), 11 backup portraits, Supabase Storage, PostHog AI observability |
| 3. Pick a story | Swipe through stories, host enters one | Full-screen story browser follows swipes | Swipe controls | Room state synced to every screen | Supabase Realtime |
| 4. Onboarding | Sign the guest book, watch the intro, optional practice round | Guest book, narrated intro | "Eyes on the TV", practice round (can skip) | Skip votes counted | Recorded narration, sound effects |
| 5. Answer questions | Answer 3 personal questions privately (shuffle allowed) | Who's still answering | Private question cards | Answers stored; become clue notes | Shared question bank |
| 6. Secret roles | Open envelope, read role | "Check your phone" cue | Sealed envelope with role | One murderer assigned; roles hidden from all devices | Server-only tables, `get_view()` per device |
| 7. Rounds | Pair up, open a lock together, read half a torn note each | Floor plan, timers, where to look | Lock puzzle, your half of the note | Pairs rotated, locks checked, notes revealed | Database functions validate every action |
| 8. Meeting and vote | Discuss clues out loud, vote | Notes, vote count, verdict | Vote screen | Votes counted, ghosts can't vote | — |
| 9. Ending | See who was who, play again or pick another story | Reveal of every note's owner | Play again / choose story | New night with same group and answers | PostHog analytics (completion, drop-off, play again) |

## Line of interaction
Players only ever touch the TV and their phones. Everything else (roles, notes, votes) lives on the server, so no device can peek at secrets.

## Fail points and recovery
- **Portrait AI fails or is out of free quota:** closest pre-drawn portrait is used, the game continues.
- **Phone refreshes or locks:** it reloads its view from the server and rejoins.
- **Players confused about where to look:** TV tag and phone "Your move" / "Eyes on the TV" cues.
- **No TV:** any laptop works as the shared screen.
