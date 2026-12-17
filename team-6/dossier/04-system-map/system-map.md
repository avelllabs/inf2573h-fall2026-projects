# Sociotechnical system map — coffee chat app (MVP, Phases 1 and 2)

```mermaid
flowchart LR
  USER([User]) -->|sets goal, writes questions| APP[App]
  USER -->|pastes notes after chat| APP
  APP -->|proposes questions, insights, action items, draft| USER
  USER -->|edits, accepts| APP
  USER -->|sends manually| EMAIL[(Email)]
  CAL[(Calendar)] -->|reads upcoming chats| APP
  APP -->|stores contact notes| DB[(Contact memory)]
  CONTACT([Contact]) -. not present, did not consent .-> DB
  APP -. NOT in MVP .-> LI[LinkedIn / auto-send]
```

## Connectors and blast radius

| Connector | Access | Blast radius | Decision |
|---|---|---|---|
| Calendar | read-only | small | include |
| Contact memory | writes user-typed notes about a third party | medium | include, visible and deletable |
| Email draft | writes a draft in the user's name | medium | drafts only |
| Email send | sends as the user | large | not in MVP |
| LinkedIn | adds / messages people | large | not in MVP |

## Control boundaries
- The user owns every decision. The AI proposes.
- Capture happens before and after the chat, never visibly during it (Interview 1).
- The AI does not research the contact (Interview 2, privacy).
- Open question: the contact is part of the system but never in the room. Who protects them?
