export const SITE_ORIGIN = "https://www.meetlineup.app";
export const SITE_NAME = "Lineup";
export const SEO_DATE = "2026-12-12";
export const SEO_DATE_LABEL = "12 December 2026";

export interface Faq {
  question: string;
  answer: string;
}

export const HOME_FAQS: readonly Faq[] = [
  {
    question: "What is Lineup?",
    answer:
      "Lineup is a web app that scouts tech opportunities every morning and turns them into a personal lineup. It tracks hackathons, fellowships, conferences, meetups, competitions, summer schools, scholarships, internships and Erasmus+ opportunities, then scores each one from 0 to 10 for your interests, goals, city and constraints.",
  },
  {
    question: "How does Lineup score opportunities?",
    answer:
      "Each score combines four parts: topic fit, payoff, hands-on depth and getting there. Hard eligibility gates such as age or student status can rule an opportunity out, and travel or cost constraints can cap the score. A short reason explains the number instead of leaving you with a bare ranking.",
  },
  {
    question: "Does Lineup guess missing event details?",
    answer:
      "No. Lineup extracts facts from the event page with evidence quotes. If the page does not support a detail, the field is marked unverified or left empty rather than guessed. You should still check the official page before applying, especially for deadlines, eligibility and cost.",
  },
  {
    question: "Can I add an opportunity Lineup missed?",
    answer:
      "Yes. Paste the event link into Lineup and it will fetch, read and score it for you. You can also watch up to three public announcement pages, RSS feeds or calendars, which Lineup checks during its daily scout run.",
  },
];

export interface SeoSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface SeoLink {
  href: string;
  label: string;
  description: string;
}

export interface SeoPageContent {
  path: string;
  kind?: "guide" | "article";
  title: string;
  description: string;
  heading: string;
  intro: string;
  sections: SeoSection[];
  faqs: Faq[];
  related: SeoLink[];
  breadcrumbs: { label: string; href?: string }[];
}

export const SEO_PAGES: readonly SeoPageContent[] = [
  {
    path: "/hackathons",
    title: "Hackathons, scored for you — Lineup",
    description:
      "Lineup tracks hackathons alongside fellowships, competitions and tech events, checks the facts on each page, and scores every opportunity 0 to 10 for you.",
    heading: "Hackathons, tracked and scored for you",
    intro:
      "Lineup is a hackathon discovery app for students and builders who want a few strong opportunities, not another endless calendar. It scouts hackathons and related tech opportunities every morning, verifies the details on the official page, and scores each one from 0 to 10 for your interests, goals, city and constraints.",
    sections: [
      {
        heading: "What Lineup does for hackathon hunters",
        paragraphs: [
          "Lineup turns scattered hackathon listings into one ranked lineup. Instead of asking you to read every listing on every platform, it watches curated sources once for everyone, extracts the facts that matter, and then personalizes the ranking for each person.",
          "The result is a small set of opportunities with a score and a reason. A 9 means the hackathon fits your interests, has meaningful payoff, offers real hands-on work, and is practical for you to reach. A lower score tells you not to spend your limited application time there.",
        ],
      },
      {
        heading: "Why a score beats another list",
        paragraphs: [
          "Most hackathon calendars are sorted by date or popularity. That helps you browse, but it does not answer the real question: is this worth your time? Lineup scores four separate parts so the ranking is explainable.",
        ],
        bullets: [
          "Topic fit: whether the themes, tools and community match your interests and goals.",
          "Payoff: what you can realistically gain, such as prizes, career access, funding, learning or credibility.",
          "Hands-on depth: whether you build, compete or practice rather than only listen.",
          "Getting there: location, online access, cost, travel support, deadline pressure and eligibility.",
        ],
      },
      {
        heading: "What gets checked before a hackathon appears",
        paragraphs: [
          "Lineup reads the official event page and extracts dates, application deadlines, location or online format, access type, cost, eligibility, prizes, travel support and participation details. Facts that the page does not support are marked unverified or left empty; they are not invented to make an event look complete.",
          "That matters because hackathon listings often hide the real constraint. A strong-looking event can be closed to non-students, limited by age, expensive to reach, or already past its application deadline. Lineup puts those constraints beside the score before you invest time.",
        ],
      },
      {
        heading: "How to use Lineup for your next hackathon",
        paragraphs: [
          "Set your city, formats, interests, goals and the opportunity types you care about. Check your strongest matches first, open the official page for anything promising, then save it, mark it as going, dismiss it, or add the deadline to your calendar. If a hackathon is missing, paste its link and Lineup will read and score it for you.",
        ],
      },
    ],
    faqs: [
      {
        question: "Is Lineup just another hackathon calendar?",
        answer:
          "No. A calendar shows events in date order. Lineup adds verification and personalization: it reads the official page, checks the facts, scores each hackathon from 0 to 10 for you, and explains why it fits or does not fit.",
      },
      {
        question: "Does Lineup list every hackathon?",
        answer:
          "No. Lineup prioritizes tech opportunities from curated sources and watched pages rather than trying to mirror the whole internet. You can paste a missing event link or follow a public source page when you need coverage beyond the built-in sources.",
      },
      {
        question: "Can Lineup tell whether I am eligible?",
        answer:
          "Lineup checks stated eligibility constraints such as age, student status, location and participation requirements when the event page provides them. Unsupported or unclear details are flagged, so you should confirm the final rules on the official page before applying.",
      },
      {
        question: "Does Lineup include online hackathons?",
        answer:
          "Yes. You choose whether you want nearby, online or travel-worthy opportunities. Online events still get scored for payoff and hands-on depth, so a loosely relevant event does not outrank a strong local or funded opportunity.",
      },
    ],
    related: [
      {
        href: "/hackathons/athens",
        label: "Athens hackathons and tech events",
        description: "Local coverage for students and builders in Athens, Greece.",
      },
      {
        href: "/tech-opportunities-for-students",
        label: "Tech opportunities for students",
        description: "Hackathons plus fellowships, internships, summer schools and scholarships.",
      },
      {
        href: "/signup",
        label: "Create your lineup",
        description: "Set your interests and get a personal 0–10 score for new opportunities.",
      },
    ],
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Hackathons" }],
  },
  {
    path: "/hackathons/athens",
    title: "Athens hackathons & tech events — Lineup",
    description:
      "Find Athens hackathons, meetups, conferences, competitions and tech opportunities, with each event checked on its page and scored 0 to 10 for you.",
    heading: "Athens hackathons and tech events, without the tab sprawl",
    intro:
      "Lineup helps students and builders in Athens track hackathons, meetups, conferences, competitions, fellowships and other tech opportunities in one place. Athens is Lineup's fullest local coverage area: the app watches local public calendars and pages every morning, adds relevant online and travel opportunities, and scores each one for your profile.",
    sections: [
      {
        heading: "Athens tech opportunities in one lineup",
        paragraphs: [
          "Athens tech events are scattered across Luma calendars, Meetup groups, university pages, community sites and global hackathon platforms. Lineup watches those kinds of public sources so you do not have to keep ten tabs open or rely on whoever reposted an event first.",
          "The point is not to show everything happening in the city. It is to surface the few opportunities that fit what you are trying to do: win a competition, learn AI, meet founders, find an internship, join a fellowship, or build something concrete.",
        ],
      },
      {
        heading: "What Athens coverage includes",
        paragraphs: [
          "Lineup looks for in-person events in Athens and the wider metro area, online opportunities you can join from Greece, and selected fellowships, internships, competitions and programmes that may be worth travelling for. Local source coverage includes public event calendars, community Meetup feeds, university announcement pages, RSS feeds, Luma calendars and major hackathon platforms.",
          "Athens has full local coverage in the current product. Other Greek cities are present but still beta, which means their lineups lean more heavily on online and travel opportunities until their local source coverage deepens.",
        ],
      },
      {
        heading: "How scoring works for Athens builders",
        paragraphs: [
          "A local event is not automatically a good use of your evening. Lineup still evaluates topic fit, payoff, hands-on depth and logistics. An Athens robotics cup might score highly for someone whose goal is to compete in robotics, while a general networking meetup scores lower unless it matches a concrete goal.",
          "For events outside Athens, Lineup considers whether you are willing to travel, whether travel support exists, what the event costs, and how much payoff it offers. That keeps an unfunded trip abroad from outranking a strong local or online opportunity merely because it sounds prestigious.",
        ],
      },
      {
        heading: "For students and builders across Greece",
        paragraphs: [
          "If you are outside Athens, choose your city or the country-level home when onboarding. You will still see online opportunities and selected events worth travelling for. You can also watch up to three public announcement pages, RSS feeds or calendars, which is useful for university departments, student clubs and local communities that do not publish on major platforms.",
        ],
      },
    ],
    faqs: [
      {
        question: "Does Lineup only cover Athens?",
        answer:
          "No. Athens is the fullest local coverage area today, but Lineup also supports other Greek cities, country-level homes, online opportunities and travel-worthy programmes. Coverage outside Athens is younger and improves as more sources are added or watched.",
      },
      {
        question: "What kinds of Athens events appear?",
        answer:
          "Hackathons, competitions, developer meetups, AI and data events, startup events, conferences, workshops, fellowships, internships and other tech opportunities. Non-tech events are filtered out before they reach your lineup.",
      },
      {
        question: "Can Lineup watch my university or community page?",
        answer:
          "Yes, if the page is public. You can watch up to three announcement pages, RSS feeds or calendars. Lineup checks them during its daily run and surfaces only matching events and opportunities.",
      },
      {
        question: "How often are Athens events updated?",
        answer:
          "Lineup scouts sources every morning. New matching opportunities are extracted once, then scored for each user according to their profile. Event details can still change, so the official page remains the final source before you apply or travel.",
      },
    ],
    related: [
      {
        href: "/hackathons",
        label: "Hackathons, scored for you",
        description: "How Lineup verifies and ranks hackathons beyond simple calendars.",
      },
      {
        href: "/tech-opportunities-for-students",
        label: "Tech opportunities for students",
        description: "Eligibility, deadlines, cost and travel support explained.",
      },
      {
        href: "/signup",
        label: "Create your Athens lineup",
        description: "Choose Athens, set your interests and see what scores highest for you.",
      },
    ],
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Hackathons", href: "/hackathons" },
      { label: "Athens" },
    ],
  },
  {
    path: "/tech-opportunities-for-students",
    title: "Tech opportunities for students — Lineup",
    description:
      "Lineup helps students find hackathons, fellowships, internships, summer schools, scholarships, competitions and tech events that actually fit their constraints.",
    heading: "Tech opportunities for students, ranked around real constraints",
    intro:
      "Lineup is a personal discovery app for students who want tech opportunities they can realistically use. It tracks hackathons, fellowships, internships, summer schools, scholarships, competitions, conferences and meetups, checks the details on the official page, and scores each opportunity from 0 to 10 for your interests, stage, city and constraints.",
    sections: [
      {
        heading: "What counts as a tech opportunity",
        paragraphs: [
          "A tech opportunity is more than a hackathon. It can be a summer school that teaches a scarce skill, a fellowship that helps you start a company, an internship that opens a career path, a scholarship or Erasmus+ programme that funds study or travel, a competition with a real prize, or a meetup that puts you in the right room.",
          "Lineup treats these as one decision problem: you have limited time, money and application energy, so the best opportunity is the one with the highest fit and payoff after constraints, not the one with the loudest title.",
        ],
      },
      {
        heading: "Built around student constraints",
        paragraphs: [
          "Students do not evaluate opportunities the way generic event calendars do. Eligibility, deadlines, cost, location and travel support often matter more than the theme. Lineup reads for those constraints explicitly.",
        ],
        bullets: [
          "Eligibility: student status, age ranges, education stage, team rules and invite-only access.",
          "Timing: event dates, application deadlines, results dates and closing windows.",
          "Money: participation cost, cash prizes, scholarships, stipends and travel support.",
          "Logistics: online, nearby, same-country or abroad, plus whether travel is realistic for you.",
        ],
      },
      {
        heading: "Why eligibility and evidence matter",
        paragraphs: [
          "A fellowship that excludes your stage is not an opportunity for you. A hackathon with a passed deadline is not either, no matter how good the prizes look. Lineup uses stated eligibility and date evidence to rule out or cap poor fits before they consume your attention.",
          "When a page does not confirm a detail, Lineup marks it unverified instead of guessing. That is slower and less flashy than filling every field, but it is safer for decisions involving applications, travel and money.",
        ],
      },
      {
        heading: "A practical weekly workflow",
        paragraphs: [
          "Start with your highest-scoring opportunities, not the longest list. Open the official page for anything 8 or above, confirm the rules, and decide quickly whether to save it, mark it as going, or dismiss it. Put application deadlines into your calendar immediately. Then use the lower scores to understand what is missing: topic fit, payoff, hands-on work, or logistics.",
          "If your department, student club or community publishes opportunities on a public page, add it as a watched source. That brings niche student opportunities into the same scoring system instead of forcing you to monitor the page manually.",
        ],
      },
    ],
    faqs: [
      {
        question: "Is Lineup only for students?",
        answer:
          "No. Lineup is built for students and builders, including engineers, founders, designers, data people and researchers. Student status is one of the eligibility constraints it can use when an opportunity states it.",
      },
      {
        question: "Can Lineup tell if an internship or fellowship fits my stage?",
        answer:
          "When the official page states education-stage, age or audience requirements, Lineup uses them in eligibility checks and scoring. If the requirement is unclear or unsupported, the uncertainty is shown rather than hidden.",
      },
      {
        question: "Does Lineup include opportunities outside my city?",
        answer:
          "Yes, if you choose online or travel-friendly formats. Travel opportunities are evaluated against cost, payoff, travel support and your willingness to travel so prestige alone does not crowd out realistic options.",
      },
      {
        question: "Does Lineup replace the official opportunity page?",
        answer:
          "No. Lineup helps you discover and prioritize opportunities, but the official page remains the authority. Always confirm dates, eligibility, cost and application requirements there before submitting or travelling.",
      },
    ],
    related: [
      {
        href: "/hackathons",
        label: "Hackathons, scored for you",
        description:
          "See how hackathon scoring works across fit, payoff, hands-on depth and logistics.",
      },
      {
        href: "/hackathons/athens",
        label: "Athens hackathons and tech events",
        description: "Local and online opportunities for students and builders in Athens.",
      },
      {
        href: "/signup",
        label: "Create your student lineup",
        description: "Set your stage, city and goals to get a personal score for each opportunity.",
      },
    ],
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Tech opportunities for students" }],
  },
];
