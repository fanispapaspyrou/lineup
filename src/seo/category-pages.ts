import type { SeoPageContent } from "./content.ts";

export const CATEGORY_SEO_PAGES: readonly SeoPageContent[] = [
  {
    path: "/hackathons/greece",
    title: "Hackathons in Greece, scored for you — Lineup",
    description:
      "Find hackathons and tech competitions across Greece. Lineup checks the facts on each event page and scores every opportunity 0 to 10 for you.",
    heading: "Hackathons in Greece, without the scattered tabs",
    intro:
      "Lineup helps students and builders in Greece track hackathons and tech competitions in one place. It scouts hackathon platforms, local calendars and university pages every morning, checks the details on the official event page, and scores each opportunity 0 to 10 for your interests, goals and city.",
    sections: [
      {
        heading: "Hackathons across Greece, in one lineup",
        paragraphs: [
          "Greek hackathons surface on Devpost, MLH, Luma, university pages and community channels. Lineup pulls these into one feed instead of asking you to watch each platform. The aim is a few strong matches, not a mirror of every listing.",
          "The same scoring system used for [hackathons everywhere](/hackathons) applies here: topic fit, payoff, hands-on depth and logistics. A Greek event is not automatically a good use of your weekend simply because it is nearby.",
        ],
      },
      {
        heading: "Coverage today: Athens first, other cities beta",
        paragraphs: [
          "Athens has Lineup's fullest local coverage, including university pages, Meetup calendars and Luma communities. Thessaloniki, Patras, Heraklion, Ioannina, Larissa and Volos are selectable but still beta, so local results there are thinner for now.",
          "You can also pick Elsewhere in Greece as a country-level home. If your university or community publishes opportunities on a public page, you can watch up to three pages, RSS feeds or calendars and Lineup will check them during its daily run.",
        ],
      },
      {
        heading: "What gets checked before you see a hackathon",
        paragraphs: [
          "Lineup reads the official event page for dates, application deadlines, location or online format, access type, cost, eligibility, prizes and travel support. Facts need supporting evidence on the page. Unsupported details are marked unverified, not guessed.",
          "That matters in Greece because opportunities often appear first as short announcements or reposts with missing details. An unfunded trip, a passed deadline or an unclear eligibility rule is shown as a constraint rather than hidden behind a big title.",
        ],
      },
      {
        heading: "How a Greek hackathon gets its score",
        paragraphs: [
          "An [Athens hackathon](/hackathons/athens) can receive strong logistics marks for someone based in Athens. An event in another Greek city counts as same-country rather than local, while an unfunded trip abroad is capped so prestige alone does not outrank a realistic option.",
          "The result is a practical ranking for students and builders across Greece: strong local matches first, realistic online and same-country opportunities beside them, and travel options only when the payoff justifies the effort.",
        ],
      },
    ],
    faqs: [
      {
        question: "Does Lineup cover hackathons outside Athens?",
        answer:
          "Yes, but coverage outside Athens is younger. Other curated Greek cities and a country-level home are available in beta, and online opportunities appear when you select Online in your profile.",
      },
      {
        question: "Can Lineup watch my university's events page?",
        answer:
          "Yes. You can follow up to three public announcement pages, RSS feeds or calendars. Lineup checks them during its daily run and only surfaces matching events and opportunities.",
      },
      {
        question: "Does Lineup list every hackathon in Greece?",
        answer:
          "No. It prioritizes curated sources and tech-relevant events. You can paste a missing event link and Lineup will read and score it for you.",
      },
      {
        question: "Are online hackathons included?",
        answer:
          "Yes. Turn on the online format and remote events are scored alongside local ones against the same payoff and hands-on rubric.",
      },
    ],
    related: [
      {
        href: "/hackathons/athens",
        label: "Athens hackathons",
        description: "Lineup's fullest local hackathon and tech-event coverage.",
      },
      {
        href: "/tech-events/athens",
        label: "Athens tech events",
        description: "Meetups, conferences, workshops and competitions across Athens.",
      },
      {
        href: "/online-hackathons",
        label: "Online hackathons",
        description: "Remote opportunities scored with the same evidence and constraints.",
      },
    ],
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Hackathons", href: "/hackathons" },
      { label: "Greece" },
    ],
  },
  {
    path: "/tech-events/athens",
    title: "Tech events in Athens — meetups, conferences, hackathons | Lineup",
    description:
      "Track Athens tech events: meetups, conferences, hackathons, workshops and competitions. Each event is checked on its page and scored 0 to 10 for you.",
    heading: "Athens tech events, filtered down to the ones worth your evening",
    intro:
      "Lineup watches Athens tech calendars, Meetup groups, university pages and community feeds every morning, then scores each event 0 to 10 for your profile. Athens is Lineup's fullest local coverage area, so this is where the personal lineup works best.",
    sections: [
      {
        heading: "One feed for Athens tech",
        paragraphs: [
          "Athens events live across Luma, Meetup, university sites and organizer pages. Lineup reads those public sources directly so you stop keeping ten tabs open. Non-tech events are filtered out before they reach you.",
          "The [Athens tech scene guide](/guides/athens-tech-scene) explains where these events usually appear. Lineup turns that scattered landscape into one ranked feed.",
        ],
      },
      {
        heading: "What Athens coverage includes",
        paragraphs: [
          "Coverage includes developer and AI meetups, hackathons and competitions, conferences and workshops, startup and founder events, plus university seminars and career-office opportunities for students. Online and selected travel opportunities are added on top.",
          "Examples of source types include public Meetup calendars, Luma communities, AUEB, NTUA and University of Athens pages, and global hackathon or conference datasets. The point is breadth without making you monitor each source yourself.",
        ],
      },
      {
        heading: "Why a score beats a calendar",
        paragraphs: [
          "Date order tells you what is next, not what is worth it. Lineup scores topic fit, payoff, hands-on depth and logistics, then explains the number in one line. A generic networking night scores low unless it matches a concrete goal; a niche meetup matching your stack can outrank a big conference.",
          "You can read the full method in [how Lineup scoring works](/how-scoring-works).",
        ],
      },
      {
        heading: "Deadlines and next steps",
        paragraphs: [
          "Application deadlines and closing-soon flags sit on the card. Save an event, mark it as going, dismiss it, or push the event and its deadline to your calendar. If you opt in, Who's Going can show which other members plan to attend.",
        ],
      },
    ],
    faqs: [
      {
        question: "What kinds of Athens events appear?",
        answer:
          "Meetups, hackathons, competitions, conferences, workshops, startup events and university tech opportunities. Anything that is not a tech opportunity is filtered out.",
      },
      {
        question: "How often is the Athens feed updated?",
        answer:
          "The scout runs every morning. New events are extracted once, then scored for each user. The official page remains the final check before you commit.",
      },
      {
        question: "I'm not in Athens. Does this still help?",
        answer:
          "Other Greek cities are supported in beta, plus a country-level home and online formats. Local coverage outside Athens is thinner for now.",
      },
      {
        question: "An Athens event is missing. Can I add it?",
        answer:
          "Paste the event link and Lineup will fetch, read and score it. You can also watch up to three public calendars or announcement pages.",
      },
    ],
    related: [
      {
        href: "/hackathons/athens",
        label: "Athens hackathons",
        description: "Hackathons and competitions in Athens, scored for your goals.",
      },
      {
        href: "/hackathons/greece",
        label: "Hackathons in Greece",
        description: "Greece-wide hackathon coverage and realistic travel trade-offs.",
      },
      {
        href: "/guides/athens-tech-scene",
        label: "The Athens tech scene",
        description: "Where Athens tech events actually live and how to track them.",
      },
    ],
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Athens tech events" }],
  },
  {
    path: "/hackathons-for-students",
    title: "Hackathons for students — eligibility checked | Lineup",
    description:
      "Find student hackathons you are actually eligible for. Lineup checks student status, age limits, deadlines and cost on each page, then scores it 0 to 10 for you.",
    heading: "Hackathons for students, checked against real constraints",
    intro:
      "Lineup helps students find hackathons they can actually enter. It checks eligibility, deadlines, cost and format on the official event page, then scores each hackathon 0 to 10 for your stage, city and goals, so a closed or ineligible event never eats your application time.",
    sections: [
      {
        heading: "Eligibility before excitement",
        paragraphs: [
          "A hackathon that excludes your education stage, sits outside your age range or is invite-only is not an opportunity for you. Lineup reads stated eligibility, including student status, age, team rules and access type, and can rule an event out before you invest effort. Unclear constraints are flagged, not hidden.",
          "That is the difference between a student hackathon calendar and a student hackathon decision tool: the calendar shows what exists, while Lineup helps decide what is realistic for you.",
        ],
      },
      {
        heading: "Deadlines on the card, not in the fine print",
        paragraphs: [
          "Application deadlines and results dates are extracted from the page, and a closing flag appears when a deadline is near. Add the deadline to your calendar in one tap instead of copying it manually.",
          "The same system powers Lineup's [hackathon deadline tracker](/hackathon-deadline-tracker), so saved applications do not quietly expire.",
        ],
      },
      {
        heading: "Cost and travel, priced into the score",
        paragraphs: [
          "Participation cost, prizes and travel support affect the getting-there score. An expensive trip with no funding will not outrank a strong local or online hackathon merely because it sounds prestigious.",
        ],
      },
      {
        heading: "Beyond hackathons",
        paragraphs: [
          "Students can also track [fellowships](/fellowships), internships, summer schools, scholarships, competitions and Erasmus+ opportunities in the same lineup, scored with the same evidence-first approach.",
        ],
      },
    ],
    faqs: [
      {
        question: "How does Lineup know I'm a student?",
        answer:
          "You set your education stage and optional age in onboarding. When a page states a student or age requirement, Lineup applies it in eligibility checks.",
      },
      {
        question: "Does Lineup only show student hackathons?",
        answer:
          "No. It shows hackathons you are likely eligible for, including open events. Events whose stated rules exclude you are ruled out or flagged.",
      },
      {
        question: "What if a page doesn't state eligibility clearly?",
        answer:
          "The field is marked unverified rather than guessed. Confirm the rules on the official page before applying.",
      },
      {
        question: "Can I get notified about strong matches?",
        answer:
          "Yes. Email digests surface new opportunities scoring 8 or higher for you, plus saved items whose deadlines are closing soon.",
      },
    ],
    related: [
      {
        href: "/tech-opportunities-for-students",
        label: "Tech opportunities for students",
        description: "The broader student guide across every opportunity type.",
      },
      {
        href: "/guides/how-to-choose-a-hackathon",
        label: "Choose a hackathon",
        description: "A practical framework for deciding what is worth applying to.",
      },
      {
        href: "/hackathon-deadline-tracker",
        label: "Deadline tracker",
        description: "How Lineup keeps application windows visible.",
      },
    ],
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Hackathons for students" }],
  },
  {
    path: "/online-hackathons",
    title: "Online hackathons, scored for you — Lineup",
    description:
      "Track online hackathons you can join from anywhere. Lineup verifies deadlines, prizes and eligibility on each page, then scores each one 0 to 10 for you.",
    heading: "Online hackathons without the low-signal noise",
    intro:
      "Lineup tracks online hackathons from major platforms and curated sources, then scores each one 0 to 10 for your interests and goals. Remote access is not a free pass: an online event still has to clear payoff and hands-on depth to score well.",
    sections: [
      {
        heading: "Every remote hackathon judged, not just listed",
        paragraphs: [
          "Online listings are the noisiest category: hundreds of events, thin prizes and vague briefs. Lineup extracts prizes, access, deadlines, participation and skill level from the official page and scores what you can realistically gain.",
        ],
      },
      {
        heading: "Online events do not get a free pass",
        paragraphs: [
          "Logistics are easy online, so the score leans harder on topic fit, payoff and hands-on depth. A loosely relevant online hackathon with little to win is capped, so it never outranks a strong local or funded opportunity.",
          "This is one part of [Lineup's scoring method](/how-scoring-works): convenience matters, but it cannot compensate for a weak opportunity.",
        ],
      },
      {
        heading: "Mix online with local",
        paragraphs: [
          "Online is one of three format choices: in person nearby, online, and willing to travel. Online matches sit beside your local and same-country events in one ranked lineup, not in a separate silo.",
        ],
      },
      {
        heading: "Add the one Lineup missed",
        paragraphs: [
          "Paste any hackathon URL and Lineup reads and scores it for you privately. If the scout later picks up the same event, it becomes a shared listing.",
        ],
      },
    ],
    faqs: [
      {
        question: "Where do online hackathons come from?",
        answer:
          "Major hackathon platforms, curated lists and watched public sources, refreshed every morning.",
      },
      {
        question: "Are prizes verified?",
        answer:
          "Prize details need support on the official page. Unsupported amounts are dropped or flagged, never invented.",
      },
      {
        question: "Will online events flood my feed?",
        answer:
          "No. Weak online events are capped by their payoff, and the feed leads with stronger matches rather than every remote listing.",
      },
      {
        question: "Do I need a specific city for online events?",
        answer:
          "No. Choose Other or anywhere as your home and online opportunities still work normally.",
      },
    ],
    related: [
      {
        href: "/ai-hackathons",
        label: "AI hackathons",
        description: "AI and machine-learning events matched by topic fit.",
      },
      {
        href: "/hackathons-for-students",
        label: "Hackathons for students",
        description: "Eligibility, age and student constraints explained.",
      },
      {
        href: "/hackathons",
        label: "Hackathons, scored for you",
        description: "The complete guide to Lineup's hackathon tracking.",
      },
    ],
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Online hackathons" }],
  },
  {
    path: "/fellowships",
    title: "Tech fellowships and programmes — tracked and scored | Lineup",
    description:
      "Track fellowships, summer schools and startup programmes with deadlines and eligibility checked on the official page, scored 0 to 10 for your profile.",
    heading: "Fellowships and programmes, scored against your stage",
    intro:
      "Lineup tracks tech fellowships, summer schools, scholarships, grants and startup programmes alongside hackathons. Each is checked on its official page for eligibility, deadlines, funding and cost, then scored 0 to 10 for your stage, goals and constraints.",
    sections: [
      {
        heading: "Fellowships are a different problem",
        paragraphs: [
          "Applications take real effort, eligibility is strict and deadlines are absolute. Lineup surfaces stage requirements, application windows and results dates up front so you only write applications you can realistically use.",
        ],
      },
      {
        heading: "What gets extracted per programme",
        paragraphs: [
          "Lineup reads access type, application deadline, results date, eligibility, funding or stipends, cost and travel support. Facts without supporting evidence on the page are flagged unverified.",
          "This is especially important for programmes where the public announcement is short but the real rules sit in linked documents. Missing facts stay visibly uncertain instead of being filled in by guesswork.",
        ],
      },
      {
        heading: "Scored for fit, not prestige",
        paragraphs: [
          "The score uses topic fit, payoff, hands-on depth and logistics. A selective programme is not penalized for being selective; it is scored on whether it is a realistic, valuable use of your application time.",
        ],
      },
      {
        heading: "Closing-soon protection",
        paragraphs: [
          "Programmes with deadlines close to closing are flagged on the card, saved items with deadlines inside a week surface in your digest, and one tap puts the deadline in your calendar.",
        ],
      },
    ],
    faqs: [
      {
        question: "What programme types does Lineup cover?",
        answer:
          "Fellowships, summer schools, scholarships, grants, internships and Erasmus+ or exchange programmes, selected as opportunity types in onboarding.",
      },
      {
        question: "Can Lineup tell if I'm eligible for a fellowship?",
        answer:
          "When the page states stage, age or audience requirements, Lineup applies them. Ambiguous requirements are flagged for you to confirm.",
      },
      {
        question: "Does Lineup cover fellowships abroad?",
        answer:
          "Yes, if you enable travel. Unfunded low-payoff trips are score-capped; programmes with travel support or stipends can receive stronger logistics scores.",
      },
      {
        question: "How do I catch deadlines I might miss?",
        answer:
          "Use Closing soon in the feed, calendar deadline export, and digest emails that resurface saved items about to close.",
      },
    ],
    related: [
      {
        href: "/erasmus-and-exchanges",
        label: "Erasmus+ and exchanges",
        description: "Exchange and funded programme deadlines for tech students.",
      },
      {
        href: "/internships-for-students",
        label: "Internships for students",
        description: "Internship tracking with eligibility and stage constraints.",
      },
      {
        href: "/tech-opportunities-for-students",
        label: "Student tech opportunities",
        description: "The broader guide to student constraints and payoff.",
      },
    ],
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Fellowships" }],
  },
  {
    path: "/tech-competitions",
    title: "Tech competitions — hackathons, CTFs, robotics cups | Lineup",
    description:
      "Find tech competitions: CTFs, hackathons, robotics and data challenges. Eligibility and deadlines checked on each page, scored 0 to 10 for you.",
    heading: "Tech competitions worth entering, not just worth knowing about",
    intro:
      "Lineup tracks tech competitions, including hackathons, capture-the-flag events, robotics cups, data challenges and AI competitions, then scores each 0 to 10 for your skills and goals. Eligibility rules, deadlines, prizes and team requirements are checked on the official page before an event reaches your lineup.",
    sections: [
      {
        heading: "Competitions beyond hackathons",
        paragraphs: [
          "The tracker covers CTF security events, robotics and hardware contests, data challenges and judged build competitions, not only classic hackathons.",
        ],
      },
      {
        heading: "Checked facts per competition",
        paragraphs: [
          "Lineup reads dates, deadlines, format, skill level, access type, prizes, cost and eligibility. Prizes need support on the official page; a vague promise is not treated as confirmed cash.",
        ],
      },
      {
        heading: "A score tuned for competitors",
        paragraphs: [
          "Payoff and hands-on depth carry weight for people who want to compete. A competition with real prizes, career access or meaningful practice can outscore a famous name with nothing concrete behind it.",
        ],
      },
      {
        heading: "Work in your calendar",
        paragraphs: [
          "Save the competition, mark it as going, and export the event and its application deadline. Digest emails resurface saved competitions before their windows close.",
        ],
      },
    ],
    faqs: [
      {
        question: "Which competition types are covered?",
        answer:
          "Hackathons, CTFs, robotics and engineering contests, data and AI challenges, and similar judged tech competitions from curated sources.",
      },
      {
        question: "Are prize amounts verified?",
        answer:
          "Only when the official page states them. Unsupported prize claims are dropped or flagged.",
      },
      {
        question: "Do team requirements show up?",
        answer:
          "Yes. Solo, team or either participation and skill level are extracted when the page states them.",
      },
      {
        question: "I'm a student. Will I see student-only competitions?",
        answer:
          "Yes. Set your stage and age, and events whose stated rules exclude you are ruled out or flagged.",
      },
    ],
    related: [
      {
        href: "/hackathons",
        label: "Hackathons",
        description: "How Lineup verifies and ranks hackathons.",
      },
      {
        href: "/ai-hackathons",
        label: "AI hackathons",
        description: "AI and machine-learning opportunities matched by topic fit.",
      },
      {
        href: "/online-hackathons",
        label: "Online hackathons",
        description: "Remote competitions scored without the usual noise.",
      },
    ],
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Tech competitions" }],
  },
  {
    path: "/ai-hackathons",
    title: "AI hackathons — tracked, verified, scored for you | Lineup",
    description:
      "Find AI and ML hackathons and summer schools. Lineup checks deadlines, eligibility and prizes on each page and scores each opportunity 0 to 10 for you.",
    heading: "AI hackathons matched to what you actually build",
    intro:
      "Lineup tracks AI and machine-learning hackathons, competitions and summer schools, online and in person, then scores each 0 to 10 against your interests and goals. Topic tags and your stated interests decide fit, so a generic AI title does not automatically rank.",
    sections: [
      {
        heading: "AI events with a fit check",
        paragraphs: [
          "AI covers agents, machine-learning research, applied data, robotics and more. Lineup matches the event's stated themes and tags against your interests instead of treating every AI title as relevant.",
        ],
      },
      {
        heading: "Including AI summer schools",
        paragraphs: [
          "Beyond weekend hackathons, Lineup tracks machine-learning and AI summer schools and programmes through curated datasets. That matters when a course or research programme is a better next step than another competition.",
        ],
      },
      {
        heading: "Verified details before you apply",
        paragraphs: [
          "Deadline, access type, team rules, skill level, prizes, cost and eligibility are extracted with evidence. Vague pages keep their unverified flags visible.",
        ],
      },
      {
        heading: "Online and local together",
        paragraphs: [
          "AI events are heavily remote. Turn on the online format to see them beside local Athens events, or your beta city, in one ranked lineup instead of maintaining separate lists.",
        ],
      },
    ],
    faqs: [
      {
        question: "How does Lineup tell AI events apart?",
        answer:
          "Each event carries topic tags and a factual summary from its page. Your interests decide the topic-fit score; an unrelated AI event scores lower for you.",
      },
      {
        question: "Does it cover AI summer schools, not just hackathons?",
        answer:
          "Yes. Fellowships, summer schools and similar programmes are separate opportunity types you can choose.",
      },
      {
        question: "Are online AI hackathons included?",
        answer:
          "Yes, from major platforms and curated lists. Low-payoff online events are capped so they do not crowd out stronger matches.",
      },
      {
        question: "Can I add an AI event Lineup missed?",
        answer:
          "Paste its link to have it read and scored for you, or watch up to three public pages or calendars.",
      },
    ],
    related: [
      {
        href: "/online-hackathons",
        label: "Online hackathons",
        description: "Remote hackathons scored by payoff, not convenience alone.",
      },
      {
        href: "/tech-competitions",
        label: "Tech competitions",
        description: "CTFs, robotics cups, data challenges and judged competitions.",
      },
      {
        href: "/fellowships",
        label: "Fellowships and programmes",
        description: "Longer-form AI and tech programmes with strict eligibility.",
      },
    ],
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "AI hackathons" }],
  },
];
