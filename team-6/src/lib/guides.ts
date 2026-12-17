export type Guide = {
  slug: string;
  title: string;
  description: string;
  readTime: string;
  sections: { heading: string; paragraphs: string[] }[];
};
export const guides: Guide[] = [
  {
    slug: 'how-to-prepare-for-a-coffee-chat',
    title: 'How to prepare for a coffee chat',
    description:
      'A calm, practical approach to informational conversations: one intention, a few thoughtful questions, and a graceful close.',
    readTime: '5 minute read',
    sections: [
      {
        heading: 'Start with one thing you want to learn',
        paragraphs: [
          'A coffee chat is a short conversation with someone whose experience you are curious about. It is not an audition, and you do not need to arrive with a polished personal brand. A useful starting point is a question you genuinely want to answer. Perhaps you are deciding whether to move into a new field, comparing two roles, or wondering what a normal working week looks like.',
          'Before you open a list of possible questions, finish this sentence: “After this conversation, I want to understand…” Make it narrow enough to explore in the time you have. “Learn about design” is difficult to act on. “Understand what a junior designer should show in a first portfolio” gives both of you something concrete to work with.',
        ],
      },
      {
        heading: 'Use the context you already have',
        paragraphs: [
          'Write down their name, their role, how you met, and what made you want to talk. If you have exchanged messages, reread them. If you have spoken before, look at your last notes and any advice you agreed to try. You do not need to collect personal information or build a detailed dossier. The aim is to avoid making them repeat something they have already told you.',
          'Keep assumptions separate from facts. A job title may suggest a perspective, but it does not tell you what their day is like. Try “I would love to hear how your role works in practice” rather than “You must spend most of your time doing strategy.” Curiosity gives the other person room to describe their own experience.',
        ],
      },
      {
        heading: 'Choose three questions, then leave room',
        paragraphs: [
          'For a thirty-minute conversation, three well-chosen questions are usually enough to start. Choose one about their experience, one about a specific decision you are facing, and one about a practical next step. “How did you choose your first role?” invites a story. “What did that experience help you understand?” creates a natural follow-up.',
          'Keep the questions short and ask one at a time. Avoid an elaborate introduction that contains three different questions and your entire career history. When an answer is interesting, stay with it. You can ask “Could you give me an example?” or “What made that difficult?” You are having a conversation, so your prepared list is a guide rather than a checklist to finish.',
        ],
      },
      {
        heading: 'Prepare an opener and a comfortable ending',
        paragraphs: [
          'A simple opening might be: “Thanks for making time. I am exploring a move from marketing into product design, and I would love to understand what makes a strong first portfolio.” That gives them useful context without requiring a rehearsed pitch. If you are nervous, write that opening down. Having the first sentence ready can make the rest feel easier.',
          'Respect the time you agreed on. With a few minutes left, you can say: “I want to be mindful of your time. Before we wrap up, is there one thing you would suggest I try next?” If it feels appropriate, ask whether you may send a brief update after trying their advice. Avoid turning the closing into an unexpected request for a job, introduction, or referral.',
        ],
      },
      {
        heading: 'Make the next five minutes part of your plan',
        paragraphs: [
          'Leave a little time after the chat to capture what mattered. Record one useful idea, any explicit commitments, and a detail you may want to revisit. Separate what they actually said from your interpretation. If you promised to send a draft, note that promise clearly and give it a realistic date.',
          'You do not need to rate the conversation or decide whether you were impressive. Ask yourself what you learned and what you want to try next. Grid can turn your intention into a short prep brief, then help you organize your own notes afterward. The point of preparation is to make more room for the person in front of you.',
        ],
      },
    ],
  },
  {
    slug: 'coffee-chat-follow-up-email',
    title: 'How to write a coffee chat follow-up email',
    description:
      'Write a specific, low-pressure thank-you that keeps the thread of your conversation alive. Includes examples you can adapt.',
    readTime: '5 minute read',
    sections: [
      {
        heading: 'A useful follow-up is specific, not elaborate',
        paragraphs: [
          'A good coffee chat follow-up does three small things: it thanks the person for their time, names something you found useful, and closes any immediate loop you agreed on. It does not need to summarize the entire meeting or persuade them to keep helping you. A short message that sounds like you is easier to read and more natural to answer.',
          'Write while the conversation is reasonably fresh. There is no perfect deadline, and sending a thoughtful note a few days later is better than abandoning it because you missed an imagined window. Start from what actually happened. If you cannot remember a detail, do not invent one to make the message feel personal.',
        ],
      },
      {
        heading: 'Use a simple four-part structure',
        paragraphs: [
          'Begin with a straightforward thank-you. Next, mention one idea or example that stayed with you. If you promised something, state the next step without adding a new obligation. Then close warmly. A subject such as “Thank you for the conversation” is enough; a clever subject line is not a requirement.',
          'For example: “Hi Sam, thanks for taking the time to talk today. Your advice about showing the decisions behind a portfolio project helped me see what my case study is missing. I will send the draft next week, as we discussed. I appreciate your perspective. Best, Alex.” This works because it connects the note to a real topic and a real commitment. Only include that promise if you actually made it.',
        ],
      },
      {
        heading: 'Keep new requests small and optional',
        paragraphs: [
          'A thank-you can stand on its own. You do not have to ask for an introduction, feedback, or another meeting in every message. If the person offered to share a resource, it is fine to mention that offer gently. If they did not, consider whether your request belongs in a separate conversation after you have acted on their initial advice.',
          'If you do ask for something, give the person an easy way to decline. “If you have room to take a quick look, I would appreciate your thoughts on the introduction” is clearer than sending a long document with an open-ended request for feedback. Be specific about what would help, and avoid treating their earlier generosity as a standing commitment.',
        ],
      },
      {
        heading: 'Follow up on the advice, not just the meeting',
        paragraphs: [
          'A later update can be a meaningful way to stay connected. Wait until you have something real to share: a revised project, a decision you made, or a resource you found relevant. “I tried your suggestion and learned…” gives the relationship a new thread. It also lets the person see how their time helped, without asking them to do more work.',
          'For example: “Hi Maya, a small update after our chat: I rewrote my case study around the problem and the trade-offs, as you suggested. It helped me spot a gap in my research. Thanks again for pointing me in that direction.” You do not need to attach a result or claim a major success. An honest, modest update is enough.',
        ],
      },
      {
        heading: 'If there is no reply, leave room',
        paragraphs: [
          'People have different workloads and communication habits. Silence does not tell you what they thought of you or the conversation. If you are waiting on a practical detail, one short follow-up can clarify the request. If your message was simply a thank-you, it may already have done its job without a reply.',
          'Before sending any AI-assisted draft, check names, commitments, dates, and tone. Remove details you would not normally include and avoid highly sensitive information about other people. Grid creates copy-only drafts from your notes and never sends them for you. Read the message once as the recipient might: can they understand the point without needing to reconstruct the entire conversation? If yes, it is probably ready for your final edit.',
        ],
      },
    ],
  },
  {
    slug: 'questions-to-ask-in-an-informational-interview',
    title: 'Questions to ask in an informational interview',
    description:
      'Thoughtful questions about real work, career changes, and practical next steps, with guidance on choosing the right few.',
    readTime: '5 minute read',
    sections: [
      {
        heading: 'Choose questions for your decision',
        paragraphs: [
          'The best informational interview questions help you understand something you cannot learn from a job title alone. Start with the decision in front of you. Are you comparing roles, planning a career change, or deciding what to practice next? A useful question creates space for the other person to describe their experience while giving you information you can actually use.',
          'You do not need to ask every question in a list. Pick two or three that fit your goal and the person you are meeting. Ask one at a time, listen to the answer, and follow the interesting details. If an answer takes you somewhere unexpected but relevant, you can let the prepared list wait.',
        ],
      },
      {
        heading: 'Understand the work behind the title',
        paragraphs: [
          'Try “What took up most of your attention this week?” or “Could you walk me through a recent project and your part in it?” These questions are more concrete than asking whether someone likes their job. They can reveal how the work is organized, who makes decisions, and what kinds of problems appear often.',
          'You might follow with “Which part of that work is hardest to see from the outside?” or “What does a good outcome look like for your team?” Avoid assuming that one person represents every company or version of a role. Treat the answer as a useful perspective, then compare it with what you hear in other conversations.',
        ],
      },
      {
        heading: 'Explore how people find their way',
        paragraphs: [
          'Career stories are often less tidy than they look on a profile. “What helped you decide to make your first move into this field?” invites a story without demanding a perfect blueprint. “What turned out to matter less than you expected?” can help you question assumptions you have been carrying about qualifications, projects, or timing.',
          'For a career switch, make the question specific to your starting point: “Coming from customer support, which experiences would you suggest I make visible when exploring product roles?” Give just enough background for the person to respond. You can ask about transferable skills without asking them to assess your entire career or predict your chances of being hired.',
        ],
      },
      {
        heading: 'Ask about learning and trade-offs',
        paragraphs: [
          'Questions about examples usually lead to more useful answers than broad requests for advice. Try “What is a skill you use more often than you expected?” followed by “How did you get better at it?” Or ask “When you review a beginner’s work, what helps you understand their thinking?” These can point toward a practical exercise rather than an expensive or overly ambitious plan.',
          'It is also reasonable to ask about trade-offs: “What do people tend to misunderstand about working in this area?” or “What kind of working style seems to fit this team?” Let the person set boundaries. Avoid pressing for confidential projects, private details about colleagues, or information they cannot comfortably share.',
        ],
      },
      {
        heading: 'Close with a next step you can own',
        paragraphs: [
          'Near the end, ask “Based on what we discussed, what is one small thing you would suggest I try?” or “What would be a useful question for me to explore next?” These leave you with a direction you can act on yourself. They do not require the other person to become a mentor or find you an opportunity.',
          'Afterward, record the questions you actually asked, the answers that mattered, and any commitments you made. Notice which follow-ups opened the conversation and which felt too broad. That evidence is more helpful for practice than comparing yourself with an ideal interviewer. Grid can help you prepare a short question list and preserve the useful details afterward, while keeping you in charge of what you ask and what you do next.',
        ],
      },
    ],
  },
];
