/**
 * SURVEY QUESTIONS — 15 sarcastic texts (English, supplied by the researchers on 2026-12-21).
 * The texts are copied verbatim; only the original emojis were cut out and replaced by slots.
 *
 * How a question is written:
 *  - `segments` are the pieces of text AROUND the emoji slots.
 *  - One slot is rendered between each pair of neighbouring segments, so
 *    segments.length must equal slotCount + 1.
 *  - Use "" for an empty segment (for example when the slot is at the very end,
 *    or between two slots that stand directly next to each other).
 *  - Spaces are kept exactly as written. "\n" is a line break.
 *  - `id` must be unique and stable (it is the key used in the database and exports).
 *
 * After changing this file, re-run `npm run gen:sql` and execute the generated SQL
 * in Supabase (see README → "Replacing questions and emojis").
 */
export interface Question {
  id: string;
  segments: string[];
  slotCount: 1 | 2;
}

export const QUESTIONS: Question[] = [
  {
    // original: 😂
    id: 'Q01',
    segments: ['It’s so easy to find a job in CS nowadays ', ' #Unemployment #McDonaldsWorker #JobMarketCooked'],
    slotCount: 1,
  },
  {
    // original: 😭
    id: 'Q02',
    segments: ["I'm so happy that my last exam is on December 30th ", ' #FinalsWeek #CollegeLife #NewYearAtUni'],
    slotCount: 1,
  },
  {
    // original: 😭🎓 (two emojis side by side -> two adjacent slots)
    id: 'Q03',
    segments: [
      '"Look at the wonderful education system we have: generating AI answers to AI-generated questions just to get graded by AI ',
      '',
      ' #EdTech',
    ],
    slotCount: 2,
  },
  {
    // original: 💀
    id: 'Q04',
    segments: ["What's a holiday? I pray to God and sleep next to the server", ''],
    slotCount: 1,
  },
  {
    // original: 🤓
    id: 'Q05',
    segments: ["I didn't see anyone who use AI in the university for the whole year ", '#UniLife #StudyHard '],
    slotCount: 1,
  },
  {
    // original: 😎
    id: 'Q06',
    segments: ['Born to study, forced to chill ', ''],
    slotCount: 1,
  },
  {
    // original: 😂
    id: 'Q07',
    segments: ['I have NEVER used @ClaudeAI. Not once. Not a single time. ', ' #TotallyReal #NoCap #BelieveMe'],
    slotCount: 1,
  },
  {
    // original: 😏
    id: 'Q08',
    segments: [
      "@shl hey don't attack me like that, @ClaudeAI is literally my entire dev team ",
      ' #SoloDeveloper #MeAndMyAIEmployees #TeamOfOne',
    ],
    slotCount: 1,
  },
  {
    // original: 😭
    id: 'Q09',
    segments: [
      'a few days ago: GitHub and Google Pay DOWN.\ntoday: WhatsApp and Instagram DOWN.\nmeanwhile my college fee payment portal: 100% uptime, zero incidents, built by NASA apparently. ',
      ' #NeverMissAPayment #99PointNeverDown #Priorities',
    ],
    slotCount: 1,
  },
  {
    // original: 💀
    id: 'Q10',
    segments: [
      '@VaibhavLab @AnthropicAI really said "go explore your options" and honestly they\'re making a VERY convincing argument lately ',
      ' #CustomerRetentionWho #ThanksForTheSuggestion #OpenToWork',
    ],
    slotCount: 1,
  },
  {
    // original: 😂😂 (the same emoji twice -> one slot, since an emoji cannot be used twice in a question)
    id: 'Q11',
    segments: [
      '#LMAO I just hid a post on @LinkedIn and it asked me if it was #AI #Slop. THE IRONY. @LinkedIn and @Microsoft asking about slop is CRAZY ',
      ' #Microslop #SelfAwarenessWho #TBH',
    ],
    slotCount: 1,
  },
  {
    // original: 🥴
    id: 'Q12',
    segments: [
      "@MTSmkts can't WAIT for 2031 when I wake up, eat my slop, collect my salary in @OpenAI tokens, and pay a subscription to @Microsoft just to open Excel. @Adobe will probably charge me extra to move a rectangle. ",
      ' #FutureIsNow #AIRevolution #SubscriptionHell #Microslop',
    ],
    slotCount: 1,
  },
  {
    // original: 👍
    id: 'Q13',
    segments: [
      "@6th3lement you think @Microsoft is bad NOW? Just wait until you have to maintain the AI-generated spaghetti code everyone's shipping to production. Good luck debugging that masterpiece ",
      ' #AISlop #Microslop #TechDebtSpeedrun #WhatCouldGoWrong',
    ],
    slotCount: 1,
  },
  {
    // original: 💀 ... ☠️
    id: 'Q14',
    segments: [
      'Jensen Huang really said "you wanna build AI? that\'s cute. here\'s your GPU invoice." ',
      "\nEveryone's chasing the #AI gold rush while @nvidia is selling the shovels, the picks, AND charging rent on the mine.\nBro isn't playing the game. Bro OWNS the game. ",
      ' #NVIDIA #GPURich #CapitalismSpeedrun #JensenHuang',
    ],
    slotCount: 2,
  },
  {
    // original: 🤣 ... 🤣
    id: 'Q15',
    segments: [
      "I'm officially using one AI to remember what I told another AI. ",
      "\nForgot whether I discussed my YouTube strategy with @OpenAI or @ClaudeAI, so I asked GPT to investigate.\nIt opened my browser, went into Claude, and FOUND THE CONVERSATION.\nAt this point I'm just the unpaid intern in my own AI workflow. ",
      ' #AICeption #HumanInTheLoop #SkillIssue #DigitalAmnesia',
    ],
    slotCount: 2,
  },

  // 16th text, NOT included (the survey has 15 questions). Its emojis ❌ and ✅ work as list markers.
  // To use it, swap it in for one of the questions above (keep 15 in total):
  // {
  //   id: 'Q16',
  //   segments: [
  //     'What you can apparently do with @ClaudeAI under the new rules:\nTrain an open-source model ',
  //     '\nFix a typo in README ',
  //     '\n#ClaudeAI #Anthropic #AIRestrictions #READMEEngineer #OpenSourceWho',
  //   ],
  //   slotCount: 2,
  // },
];
