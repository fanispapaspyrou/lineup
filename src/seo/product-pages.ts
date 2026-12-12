import type { SeoPageContent } from "./content.ts";

export const PRODUCT_SEO_PAGES: readonly SeoPageContent[] = [
  {
    path: "/how-scoring-works",
    title: "How Lineup scoring works — the 0 to 10 method | Lineup",
    description:
      "How Lineup scores tech opportunities: topic fit, payoff, hands-on depth and getting there, plus eligibility gates, caps and evidence rules.",
    heading: "How Lineup scores every opportunity from 0 to 10",
    intro:
      "Lineup scores each tech opportunity from 0 to 10 for one person at a time. The score combines topic fit, payoff, hands-on depth and getting there, while hard eligibility constraints can rule an opportunity out. The goal is not to predict prestige; it is to decide whether the opportunity is worth your limited time.",
    sections: [
      {
        heading: "The four parts of the score",
        paragraphs: [
          "Topic fit asks whether the opportunity matches your interests and goals. Payoff asks what you can realistically gain, such as prizes, funding, learning, career access or credibility. Hands-on depth asks whether you build, compete or practice rather than only listen. Getting there asks whether location, cost, travel support, format and timing make participation realistic.",
          "For example, a robotics challenge might earn 3 for fit, 2 for payoff, 2 for building a prototype and 2 for a nearby venue. That adds up to 9 before eligibility checks and caps.",
        ],
        bullets: [
          "Topic fit (0–3 points) measures how closely the themes and community match your interests and goals.",
          "Payoff (0–3 points) estimates what the opportunity can realistically return for your effort.",
          "Hands-on depth (0–2 points) reflects whether you build, compete, practice or only attend.",
          "Getting there (0–2 points) covers format, distance, cost, travel support, timing and practical access.",
        ],
      },
      {
        heading: "Eligibility comes before the number",
        paragraphs: [
          "Some constraints are gates rather than preferences. If the official page states that an opportunity is limited by student status, age, education stage, invitation or another hard rule that excludes you, Lineup can mark it ineligible rather than giving it a misleadingly useful score.",
          "When the page does not state the rule clearly, Lineup does not guess. The relevant field remains unverified and the uncertainty is visible, so you know to check the official page before applying.",
        ],
      },
      {
        heading: "Why some opportunities are capped",
        paragraphs: [
          "A high-performing opportunity in one dimension should not automatically win. Weak topic fit, low-payoff online events and unrealistic unfunded travel can cap the final score. These caps keep the ranking aligned with practical value rather than hype.",
          "For example, convenience helps online events on logistics, but it cannot compensate for low payoff. A loosely relevant remote hackathon should not outrank a strong local or funded opportunity merely because it is easy to join.",
        ],
      },
      {
        heading: "Evidence before extraction",
        paragraphs: [
          "Lineup extracts facts from the official event or programme page and keeps evidence for what it reads. Dates, deadlines, cost, prizes, access type, location, eligibility and participation details are only useful when the source supports them.",
          "This evidence-first rule is deliberately conservative. It is better to show that a detail is missing than to invent a clean-looking fact that sends you toward the wrong application, trip or deadline.",
        ],
      },
      {
        heading: "Why the same event scores differently for different people",
        paragraphs: [
          "The event facts are extracted once, but the score is personal. Your city, formats, interests, goals, education stage, age and willingness to travel change the answer. That is why Lineup is not a shared leaderboard: a 9 for a robotics-focused student in Athens may be a weak match for a design-focused founder elsewhere.",
        ],
      },
    ],
    faqs: [
      {
        question: "Is a 10 a perfect opportunity?",
        answer:
          "A 10 means the evidence supports an exceptionally strong fit for your profile across the four parts. It is still a decision aid, not a guarantee of admission, winning or outcomes.",
      },
      {
        question: "Does Lineup penalize selective opportunities?",
        answer:
          "No. Selectivity is not punished by itself. Lineup focuses on whether the opportunity is eligible, realistic and valuable for you.",
      },
      {
        question: "Can the score be wrong?",
        answer:
          "Yes. Event pages change, facts can be missing and your goals may be more nuanced than a short profile. Treat the score as a ranking aid and confirm important details on the official page.",
      },
      {
        question: "Why does Lineup explain the score?",
        answer:
          "A bare number does not help you decide. The short reason tells you which combination of fit, payoff, depth and logistics drove the result, so you can override it when your own judgment differs.",
      },
    ],
    related: [
      {
        href: "/hackathons",
        label: "Hackathons, scored for you",
        description: "See the method applied to hackathon discovery.",
      },
      {
        href: "/guides/how-to-choose-a-hackathon",
        label: "Choose a hackathon",
        description: "Use the same framework manually before you apply.",
      },
      {
        href: "/tech-opportunities-for-students",
        label: "Student opportunities",
        description: "How eligibility, cost and stage change what is worth pursuing.",
      },
    ],
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "How scoring works" }],
  },
  {
    path: "/hackathon-deadline-tracker",
    title: "Hackathon deadline tracker — Lineup",
    description:
      "Track hackathon application deadlines checked on the event page, see closing-soon flags, export deadlines to your calendar and get digest reminders.",
    heading: "A hackathon deadline tracker built around application windows",
    intro:
      "Lineup tracks hackathon application deadlines as first-class facts, not as text buried in an event description. Deadlines are extracted from the official page, shown on the card, exportable to your calendar and resurfaced in digest reminders when saved opportunities are close to closing.",
    sections: [
      {
        heading: "The deadline is part of the opportunity",
        paragraphs: [
          "A strong hackathon with a missed application deadline is not an opportunity anymore. Lineup treats application timing as a constraint that affects whether an event deserves your attention now.",
        ],
      },
      {
        heading: "Checked on the page, not copied from a listing",
        paragraphs: [
          "Deadline facts are extracted from the official event page with evidence. If the page does not support a date, Lineup leaves it unverified rather than inventing one. That conservative behavior matters because deadline mistakes are costly.",
        ],
      },
      {
        heading: "Closing soon, calendar export and reminders",
        paragraphs: [
          "When a deadline is close, the card makes it visible. You can export the event or application deadline to your calendar, and saved opportunities with deadlines approaching can resurface in digest emails instead of disappearing inside a saved list.",
        ],
      },
      {
        heading: "Works across more than hackathons",
        paragraphs: [
          "The same system applies to [fellowships](/fellowships), internships, competitions, summer schools, scholarships and Erasmus+ deadlines. One calendar problem, one tracking system.",
        ],
      },
    ],
    faqs: [
      {
        question: "Does Lineup track event dates or application deadlines?",
        answer:
          "Both when the page states them. Event dates tell you when it happens; application deadlines tell you when you must act. They are separate facts.",
      },
      {
        question: "Can I export a deadline to my calendar?",
        answer:
          "Yes. Lineup provides calendar export for the event and deadline flow so you do not need to copy dates manually.",
      },
      {
        question: "What if the event page has no deadline?",
        answer:
          "Lineup leaves the deadline unverified rather than guessing. You should check the official page or organizer before relying on the opportunity.",
      },
      {
        question: "Will Lineup remind me before a saved deadline closes?",
        answer:
          "If digests are enabled, a saved deadline within seven days can appear in the digest. Set your own calendar alert for a time-critical application.",
      },
    ],
    related: [
      {
        href: "/hackathons-for-students",
        label: "Hackathons for students",
        description: "Eligibility, cost and student constraints beside deadlines.",
      },
      {
        href: "/fellowships",
        label: "Fellowships",
        description: "Longer application windows and strict programme deadlines.",
      },
      {
        href: "/how-scoring-works",
        label: "How scoring works",
        description: "Why timing and logistics affect the final score.",
      },
    ],
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Hackathon deadline tracker" }],
  },
  {
    path: "/internships-for-students",
    title: "Tech internships for students — Lineup",
    description:
      "Find tech internships and working-student opportunities with stage, location, timing, cost and eligibility constraints checked before you apply.",
    heading: "Tech internships for students, filtered by whether you can actually take them",
    intro:
      "Lineup helps students track tech internships and working-student opportunities beside hackathons, fellowships and competitions. It checks the official page for stage requirements, deadlines, location and practical constraints, then scores each opportunity for your profile instead of treating every internship title as relevant.",
    sections: [
      {
        heading: "Internships are constraint-heavy opportunities",
        paragraphs: [
          "An internship can be a strong career move or completely impossible depending on stage, location, work authorization, schedule and timing. Lineup focuses on those constraints first, because a prestigious internship you cannot take is not useful in your feed.",
        ],
      },
      {
        heading: "What gets checked",
        paragraphs: [
          "Lineup reads application deadlines, dates, location or remote format, access type, eligibility, cost or compensation signals when stated, and whether the opportunity is full-time, part-time or structured for students. Unsupported details remain unverified.",
        ],
      },
      {
        heading: "Abroad is not automatically better",
        paragraphs: [
          "International internships can be valuable, but relocation, cost and part-time constraints matter. Lineup's logistics scoring is designed to prevent prestige alone from outranking realistic local, remote or funded opportunities.",
        ],
      },
      {
        heading: "Part of a wider student lineup",
        paragraphs: [
          "Internships sit beside [hackathons for students](/hackathons-for-students), fellowships, summer schools and competitions. Sometimes the best move is an internship; sometimes a competition or fellowship builds the profile that earns one.",
        ],
      },
    ],
    faqs: [
      {
        question: "Does Lineup only list internships in Greece?",
        answer:
          "No. It can surface local, online, same-country and selected international internships depending on your home city and format choices.",
      },
      {
        question: "Can Lineup tell whether an internship accepts students?",
        answer:
          "When the official page states stage or audience requirements, Lineup uses them in eligibility checks. Unclear requirements remain unverified.",
      },
      {
        question: "Does Lineup verify salary or compensation?",
        answer:
          "Lineup extracts facts supported by the page. If compensation is missing or unclear, it is not guessed.",
      },
      {
        question: "Why show internships beside events?",
        answer:
          "Students make trade-offs across all opportunities. A single scored lineup helps compare what is worth your limited application time.",
      },
    ],
    related: [
      {
        href: "/tech-opportunities-for-students",
        label: "Student tech opportunities",
        description: "The broader guide to student opportunity constraints.",
      },
      {
        href: "/fellowships",
        label: "Fellowships and programmes",
        description: "Funded programmes and summer schools with strict deadlines.",
      },
      {
        href: "/erasmus-and-exchanges",
        label: "Erasmus+ and exchanges",
        description: "Exchange and mobility opportunities for students.",
      },
    ],
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Internships for students" }],
  },
  {
    path: "/erasmus-and-exchanges",
    title: "Erasmus+ and exchange programmes for tech students | Lineup",
    description:
      "Track Erasmus+, exchange and mobility opportunities beside hackathons and fellowships, with deadlines, eligibility and travel constraints checked.",
    heading: "Erasmus+ and exchange opportunities without the deadline sprawl",
    intro:
      "Lineup tracks Erasmus+, exchange and mobility opportunities alongside hackathons, fellowships and internships. It reads the official page for deadlines, eligibility, funding or travel support, then scores each opportunity for your stage, goals and willingness to travel.",
    sections: [
      {
        heading: "Mobility opportunities are easy to miss",
        paragraphs: [
          "Erasmus+ and exchange opportunities are spread across programme pages, university offices, youth portals and PDFs. Deadlines often matter long before travel. Lineup brings matching public opportunities into the same daily scouting system as the rest of your tech lineup.",
        ],
      },
      {
        heading: "Eligibility and funding come first",
        paragraphs: [
          "Age, student status, nationality or residence rules, programme stage, funding, travel support and application timing decide whether a mobility opportunity is realistic. Lineup extracts what the page states and leaves unclear details unverified.",
        ],
      },
      {
        heading: "Travel is scored honestly",
        paragraphs: [
          "Travel can be valuable, but it is not automatically worth it. Lineup weighs payoff against cost, travel support and your stated willingness to travel so a prestigious abroad programme does not outrank a realistic local or online opportunity without reason.",
        ],
      },
      {
        heading: "One system for every application window",
        paragraphs: [
          "Exchange opportunities share the same deadline problem as [fellowships](/fellowships) and internships. Save them, export key dates and use digest reminders so application windows do not disappear inside browser bookmarks.",
        ],
      },
    ],
    faqs: [
      {
        question: "Does Lineup cover every Erasmus+ programme?",
        answer:
          "No. Lineup surfaces matching public opportunities from curated and watched sources rather than mirroring every programme. You can watch specific public pages or paste links for missing opportunities.",
      },
      {
        question: "Can Lineup tell if I am eligible for an exchange?",
        answer:
          "When the page states age, student status, stage or residence requirements, Lineup uses them in eligibility checks. Confirm final rules with the official programme or university office.",
      },
      {
        question: "Does Lineup track funding and travel support?",
        answer:
          "Yes, when the official page states them. Unsupported funding details are left unverified.",
      },
      {
        question: "Is this only for university students?",
        answer:
          "No. Some mobility and youth programmes have different audiences, but student status and age constraints are central to whether each one fits you.",
      },
    ],
    related: [
      {
        href: "/fellowships",
        label: "Fellowships and programmes",
        description: "Funded tech programmes with strict stage and deadline rules.",
      },
      {
        href: "/internships-for-students",
        label: "Internships for students",
        description: "Career opportunities filtered by practical constraints.",
      },
      {
        href: "/hackathon-deadline-tracker",
        label: "Deadline tracker",
        description: "How Lineup keeps application windows visible.",
      },
    ],
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Erasmus+ and exchanges" }],
  },
];
