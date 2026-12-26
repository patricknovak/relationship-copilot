// The longer /questions lists, grouped by the conversation someone is about
// to have. Every question is copied word for word from the daily and
// first-question packs seeded for that kind of pair (supabase/migrations);
// questionPages.test.ts checks each one. Do not write new questions here.

export type QuestionGroup = {
  /** Omitted when the section's own heading is enough. */
  title?: string;
  questions: string[];
};

export type QuestionSection = {
  /** Anchor on the page. */
  id: string;
  title: string;
  /** Shorter label for the links at the top of the page. */
  navLabel?: string;
  intro?: string;
  groups: QuestionGroup[];
};

export const MENTOR_SECTIONS: QuestionSection[] = [
  {
    id: "ask-your-mentor",
    title: "Questions to ask your mentor",
    navLabel: "To ask your mentor",
    intro: "If you're the mentee. Ask for their stories, not only their advice.",
    groups: [
      {
        title: "In a first meeting",
        questions: [
          "What does a good mentoring conversation look like to you — questions, stories, problem-solving, accountability?",
          "What topics are off the table — or ones you'd want to explicitly keep on it?",
          "How will we know this relationship is working — and how should we say so if it isn't?",
        ],
      },
      {
        title: "About their path",
        questions: [
          "What's a story from your path that you think I'd learn from?",
          "What's a mistake you've learned the most from?",
          "What's a piece of advice you've received that genuinely changed how you work?",
          "Who has shaped how you think about your work, and what did they model?",
          "What's something you'd tell someone a year behind you?",
          "What's something you've been told that you don't believe?",
        ],
      },
      {
        title: "For an honest view of you",
        questions: [
          "What's something you've noticed about how I work that you'd want to ask about?",
          "What do you think I could learn from you?",
          "What's a thing you've changed your mind about since we started talking?",
        ],
      },
      {
        title: "To give something back",
        questions: [
          "What's a way I could be more useful to you?",
          "What's something you'd want to learn from me specifically?",
          "What's something you're working on outside of work that matters to you?",
          "What's a way you'd like our conversations to change?",
        ],
      },
    ],
  },
  {
    id: "ask-your-mentee",
    title: "Questions to ask your mentee",
    navLabel: "To ask your mentee",
    intro: "If you're the mentor. Ask before you advise.",
    groups: [
      {
        title: "In a first meeting",
        questions: [
          "What do you hope this mentoring relationship gives you over the next year?",
          "How do you like to receive feedback — direct and quick, or with context and time to reflect?",
          "What kind of support do you find unhelpful, even when it's well-meant?",
          "What's something you want me to understand about where you're coming from?",
        ],
      },
      {
        title: "About goals and direction",
        questions: [
          "What does success look like for you — in your own words, not your job title's?",
          "What's a skill or situation you'd most like to grow in right now?",
          "What's a skill you'd want to be known for in three years?",
          "What's a goal you set that you're not sure you still want?",
          "What's a risk worth taking in the next six months?",
        ],
      },
      {
        title: "When they're stuck",
        questions: [
          "What's a challenge you're facing where a different perspective would help?",
          "What's a decision you'd like to pressure-test?",
          "What's a question you'd ask if you knew it wasn't a dumb question?",
          "What's a conversation you need to have that you keep postponing?",
          "What's a way you tend to get in your own way?",
        ],
      },
      {
        title: "To see their strengths",
        questions: [
          "What's something you're doing well that nobody has pointed out?",
          "What's a strength you bring that others sometimes overlook?",
          "What's a strength you overuse?",
        ],
      },
      {
        title: "For a regular check-in",
        questions: [
          "What's a win or loss from this week you'd want to unpack?",
          "What's a thing you'd want me to push you on?",
          "What's one thing you'd like to have done by the next time we talk?",
        ],
      },
    ],
  },
];

export const SIBLING_SECTIONS: QuestionSection[] = [
  {
    id: "growing-up",
    title: "About growing up together",
    navLabel: "Growing up",
    groups: [
      {
        questions: [
          "What's your favorite memory of us as kids?",
          "What's the funniest thing you remember about us?",
          "What's a childhood thing we did that you'd do again tomorrow?",
          "What's a family story we tell differently?",
          "What's a time you felt like we were on the same team?",
          "What's a thing from our childhood home you'd keep?",
          "What's a place from our childhood you'd like to visit together?",
        ],
      },
    ],
  },
  {
    id: "who-you-are-now",
    title: "About who you are now",
    navLabel: "Who you are now",
    groups: [
      {
        questions: [
          "What's something about your life now that I probably don't know much about?",
          "What's going on in your life right now that you'd want me to ask about?",
          "What's something you admire about who I've become?",
          "What's a way we're alike that surprises you?",
          "What's something you're proud of that our family doesn't talk about enough?",
          "What's something only a sibling would understand about you?",
        ],
      },
    ],
  },
  {
    id: "family-roles",
    title: "About the parts you played",
    navLabel: "Family roles",
    groups: [
      {
        questions: [
          "What role did you feel you played in our family growing up?",
          "What's a label you got in our family that you've outgrown?",
          "What do you think I got from our parents that you didn't — or the other way round?",
          "What's a way our family talked (or didn't talk) about feelings that still shapes you?",
          "What do you want me to understand about you that I might still see through a childhood lens?",
        ],
      },
    ],
  },
  {
    id: "parents-and-family",
    title: "About your parents and the family now",
    navLabel: "Parents and family",
    groups: [
      {
        questions: [
          "What's a thing about our parents' aging you've been thinking about?",
          "What's a way we could share the load with family stuff?",
          "What's a way we could make holidays easier on both of us?",
          "What's a tradition — old or new — you'd like us to keep as adults?",
        ],
      },
    ],
  },
  {
    id: "staying-close",
    title: "To stay close, or get closer",
    navLabel: "Staying close",
    groups: [
      {
        questions: [
          "What's a way we could talk more without it feeling forced?",
          "When you're going through something hard, do you want me to check in, give space, or just show up?",
          "What's something you'd want my support with in the next year?",
          "What's one thing you'd like us to do together that we've never done?",
          "What's a show, game, or thing you'd want to do with me over a call?",
        ],
      },
    ],
  },
  {
    id: "clearing-the-air",
    title: "To clear the air",
    navLabel: "Clearing the air",
    intro: "Keep these for a calm moment, one at a time. “Not today” is a fine answer.",
    groups: [
      {
        questions: [
          "What's an old sibling habit between us you'd be glad to retire?",
          "How do you prefer we handle it when one of us is annoyed with the other?",
          "Is there something from our childhood you wish we'd talked about?",
          "What's a grudge, small or big, that you'd be willing to drop?",
          "What's a way I hurt you that I may not know about?",
        ],
      },
    ],
  },
];

export const FRIEND_SECTIONS: QuestionSection[] = [
  {
    id: "easy",
    title: "Easy questions to start with",
    navLabel: "Easy",
    groups: [
      {
        questions: [
          "What's something good that happened to you recently?",
          "Who or what made you laugh this week?",
          "What's a small thing that always makes your day better?",
          "What's a show, game, or hobby you'd want to drag me into?",
          "What's an opinion of yours you think I'd disagree with?",
          "If we were in a band, what would we be called?",
        ],
      },
    ],
  },
  {
    id: "catching-up",
    title: "Questions for catching up properly",
    navLabel: "Catching up",
    groups: [
      {
        questions: [
          "How are you doing, really — not the version you give at work?",
          "What's been taking up the most space in your head lately?",
          "What's a small win you haven't told anyone about yet?",
          "What's a goal you're chasing this year?",
          "What's something you've changed your mind about recently?",
          "What's something you're going through right now that you'd want a friend to ask about?",
        ],
      },
    ],
  },
  {
    id: "deep",
    title: "Deep questions for a close friend",
    navLabel: "Deep",
    groups: [
      {
        questions: [
          "When have you felt most like yourself?",
          "What do you wish more people understood about you?",
          "Who has shaped who you are most?",
          "What's the best advice you've ever gotten?",
          "What's a risk you're glad you took?",
          "What's a dream you've shelved that you'd like to dust off?",
          "What's a part of your life you don't talk about much?",
          "What's a fear you'd only admit to a close friend?",
        ],
      },
    ],
  },
  {
    id: "your-friendship",
    title: "Questions about your friendship",
    navLabel: "Your friendship",
    groups: [
      {
        questions: [
          "What's a moment our friendship really clicked for you?",
          "What's a memory of us that always makes you laugh?",
          "What do you value most in a friend?",
          "What's a thing I said once that you still think about?",
          "What's something you'd like to ask me but haven't?",
          "What's a way I could be a better friend to you?",
        ],
      },
    ],
  },
  {
    id: "hard-times",
    title: "What to ask when things are hard",
    navLabel: "When things are hard",
    groups: [
      {
        questions: [
          "When you're stressed, do you prefer space, distraction, or someone to listen?",
          "How do you like to be supported when things go wrong?",
          "What's something you'd want me to notice if you were struggling?",
          "What would make you feel more comfortable asking me for help?",
        ],
      },
    ],
  },
  {
    id: "staying-in-touch",
    title: "To make plans and stay in touch",
    navLabel: "Staying in touch",
    groups: [
      {
        questions: [
          "How often would you ideally want to catch up?",
          "What's something you'd love a friend to do with you?",
          "What's a way we could stay close even when life gets busy?",
          "What's a place we should go together before we're too old to enjoy it?",
        ],
      },
    ],
  },
];

/** All the questions in a grouped list, in page order. */
export function sectionQuestions(sections: QuestionSection[]): string[] {
  return sections.flatMap((s) => s.groups.flatMap((g) => g.questions));
}
