import type { SeoPageContent } from "./content.ts";

export const ARTICLE_SEO_PAGES: readonly SeoPageContent[] = [
  {
    path: "/guides/how-to-choose-a-hackathon",
    kind: "article",
    title: "How to choose a hackathon worth your time — Lineup guide",
    description:
      "A practical framework for picking hackathons: fit, payoff, hands-on depth, logistics, eligibility and deadlines, plus red flags to check before applying.",
    heading: "How to choose a hackathon worth your time",
    intro:
      "Most hackathon advice optimizes for finding more events. The harder problem is saying no. This guide gives you the same four-part check Lineup uses to score events: fit, payoff, hands-on depth and getting there, plus the constraints that quietly disqualify you.",
    sections: [
      {
        heading: "Start with topic fit, not the title",
        paragraphs: [
          "Ask whether the theme matches a skill you want to build or a goal you have actually set. An AI hackathon is not automatically relevant because it says AI, and a robotics cup is not automatically irrelevant because it is niche. The right question is whether the event moves one of your goals forward.",
          "If topic fit is weak, big prizes should not rescue the event. You will spend the weekend working on a problem you do not care about, with a project you may never use again.",
        ],
      },
      {
        heading: "Weigh the payoff honestly",
        paragraphs: [
          "Payoff can mean cash prizes, interviews, accelerator access, investor exposure, a portfolio piece, learning or a strong community. It does not need to be money, but it does need to be concrete. If the page cannot explain what participants gain, assume the payoff is weak until proven otherwise.",
        ],
      },
      {
        heading: "Check hands-on depth",
        paragraphs: [
          "Will you build, compete or practice? A weekend of talks in hackathon clothing is a conference, and it should be judged like one. Strong hackathons create time, constraints and feedback for real work.",
        ],
      },
      {
        heading: "Do the logistics math before applying",
        paragraphs: [
          "Check the application deadline, participation cost, travel cost, travel support, team requirements and eligibility rules such as age, student status or invite-only access. This is where many apparently great events quietly fail.",
          "This is also where a [hackathon deadline tracker](/hackathon-deadline-tracker) matters: the best event is useless if you notice the application window after it closes.",
        ],
      },
      {
        heading: "Watch for red flags on the event page",
        paragraphs: [
          "Be careful when the page has no stated deadline, no organizer identity, vague prizes, unclear eligibility or important rules hidden in linked documents. Missing information is not automatically a scam, but it is uncertainty you should price into the decision.",
        ],
        bullets: [
          "No application deadline or event date.",
          "Prizes described only as to be announced.",
          "No clear organizer or venue.",
          "Eligibility rules that contradict the marketing copy.",
          "Travel required with no cost or support information.",
        ],
      },
      {
        heading: "A simple decision rule",
        paragraphs: [
          "Apply when the topic fits, the payoff is concrete, the work is hands-on and the logistics are survivable. Save the event, export the deadline and make a fast decision. Skip events that fail eligibility or require wishful thinking. If you want the manual framework automated, that is exactly what [Lineup's scoring method](/how-scoring-works) does every morning.",
        ],
      },
    ],
    faqs: [
      {
        question: "Should I pick online or in-person hackathons?",
        answer:
          "Online wins on logistics; in-person often wins on depth and network. Let payoff and fit decide rather than treating either format as automatically better.",
      },
      {
        question: "How many hackathons should I apply to?",
        answer:
          "Fewer, better. Save the strongest matches, export their deadlines and spend effort where you are eligible and the payoff is real.",
      },
      {
        question: "What if key details are missing from the page?",
        answer:
          "Treat them as unknown rather than assumed. Ask the organizer, check linked rules or deprioritize the event if the uncertainty affects money, travel or eligibility.",
      },
      {
        question: "Are big prizes the most important factor?",
        answer:
          "No. Prizes are one part of payoff. Eligibility, fit, hands-on depth and practical access often matter more than the largest headline number.",
      },
    ],
    related: [
      {
        href: "/hackathons",
        label: "Hackathons, scored for you",
        description: "How Lineup automates the same decision framework.",
      },
      {
        href: "/online-hackathons",
        label: "Online hackathons",
        description: "Why remote convenience does not guarantee a high score.",
      },
      {
        href: "/hackathons-for-students",
        label: "Hackathons for students",
        description: "Student status, age limits and cost constraints explained.",
      },
    ],
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Guides", href: "/guides" },
      { label: "How to choose a hackathon" },
    ],
  },
  {
    path: "/guides/athens-tech-scene",
    kind: "article",
    title: "The Athens tech scene: events and communities — Lineup",
    description:
      "Where Athens tech events actually live: Meetup groups, Luma calendars, university pages and community feeds, and how to track them without ten tabs.",
    heading: "Where Athens tech events actually live",
    intro:
      "Athens tech events are scattered across Meetup groups, Luma calendars, university announcement pages and community sites. This guide maps where they hide and explains why a watched, scored feed beats manual tracking.",
    sections: [
      {
        heading: "The sources, by kind",
        paragraphs: [
          "Developer meetups often live on Meetup. Startup, AI and community events often appear on Luma. University seminars, career-office opportunities and entrepreneurship programmes live on department pages and RSS feeds. Competitions and hackathons can appear on global platforms before local communities repost them.",
          "That fragmentation is the core problem. There is no single public page that reliably represents the Athens tech scene.",
        ],
      },
      {
        heading: "Why events slip through",
        paragraphs: [
          "Organizers post on one channel, reposts arrive late, and important details such as deadlines or eligibility sit in the fine print. If you only follow one community or platform, you miss events that were public all along.",
        ],
      },
      {
        heading: "How Lineup handles Athens",
        paragraphs: [
          "Lineup reads public Athens calendars and pages daily, filters out non-tech noise, extracts facts with evidence and scores each opportunity for your profile. Athens is the product's fullest coverage area because these local sources are already part of the scout.",
          "The result is not a public events mirror. It is a personal feed of the events most worth your time, whether that means [hackathons in Athens](/hackathons/athens), developer meetups, startup events or university opportunities.",
        ],
      },
      {
        heading: "If your community is not covered",
        paragraphs: [
          "You can watch up to three public pages, feeds or calendars from your account. That is useful for university departments, student clubs and niche communities that do not publish on major platforms. You can also paste an individual event link and Lineup will read and score it for you.",
        ],
      },
      {
        heading: "A practical way to use the scene",
        paragraphs: [
          "Use the highest-scoring events as a shortlist, not a command. Open the official page, confirm the details, save the promising ones and export deadlines. The point of tracking the Athens scene is not to attend more events; it is to attend the few that compound your skills, network or goals.",
        ],
      },
    ],
    faqs: [
      {
        question: "Is Athens tech coverage complete?",
        answer:
          "It is the fullest coverage Lineup offers, but no tracker catches everything. Watch your own sources for niche communities and check official pages before committing.",
      },
      {
        question: "What about Thessaloniki and other Greek cities?",
        answer:
          "They are supported in beta, with local feeds being added and online or same-country events filling the gap meanwhile.",
      },
      {
        question: "Do I need an account to see events?",
        answer:
          "The public guides describe coverage. The personal scored lineup requires sign-up because the ranking depends on your city, interests, goals and constraints.",
      },
      {
        question: "What kinds of communities does Athens coverage include?",
        answer:
          "Developer meetups, AI and data communities, startup events, university pages, career-office feeds, hackathon platforms and public Luma or Meetup calendars.",
      },
    ],
    related: [
      {
        href: "/tech-events/athens",
        label: "Athens tech events",
        description: "The product guide to Athens coverage and scoring.",
      },
      {
        href: "/hackathons/athens",
        label: "Athens hackathons",
        description: "Hackathons and competitions in Athens, scored for you.",
      },
      {
        href: "/hackathons/greece",
        label: "Hackathons in Greece",
        description: "How Greece-wide coverage works beyond Athens.",
      },
    ],
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Guides", href: "/guides" },
      { label: "Athens tech scene" },
    ],
  },
];
