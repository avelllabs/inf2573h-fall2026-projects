# Testing log

## Midterm playtest findings ("seams")
- No in-game explanation of how to play at the start
- Personal questions only worked for close friends, harder for strangers
- Small groups decided too fast: notes exposed the murderer easily, but 1–2 kills won the game
- Gameplay felt uneven with an odd number of players
- Text on a laptop screen too small to read without a TV
- Only one story playable

**What we changed:** a skippable how-to-play intro and a practice round; pairs plus a trio (3 players = full co-op); "where to look" cues on TV and phone; a second story, Trapped Below.

## Late-November usability test (team notes)
**AI avatar generation**
- Seemed to default to male faces; all had facial hair and glasses, even when the player wrote "no glasses, no beard"
- Couldn't go back and edit the description; 12-character name limit
- P9: "tap to add" outline was confusing; suggested "here's what you will look like"
- P10: "draw me portrait" at the top looked like an attachment button

**General interface**
- Narrator volume couldn't be adjusted separately; changing volume restarted the narration
- Narrator kept talking when players skipped ahead

**Trapped Below**
- A 3-player game got stuck after everyone filed

**Marlowe Manor**
- Character select still appeared, which no longer made sense
- Caption highlighting out of sync with the narrator
- Not clear you had to think of new "two truths and a lie" each time; it repeated 3 times in a row
- Unclear who is telling and who is guessing; unclear that ghosts still take part
- P9: not clear answers should be kept secret at first

**What we changed after:** portrait prompt v3 (ruled-out features never reach the model, balanced presentation), editable descriptions with 4 sketches, a master volume and mute, captions timed to recorded narration, and clearer turn cues. Results of the portrait changes are in [`eval-results.md`](eval-results.md).

See also [`figjam/06-week5-design-spike-prep.md`](figjam/06-week5-design-spike-prep.md) and [`docs/Presentation Feedback.docx`](docs/).
