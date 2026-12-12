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
      "Athens tech events are scattered across Meetup groups, Luma calendars, university announcement pages and community sites. Use these public calendars to find a talk, check the venue and register directly with the organizer.",
    sections: [
      {
        heading: "Athens community directory",
        paragraphs: [
          "For a talk on campus, check the department notice for visitor access and the exact room. For a meetup, check the organizer’s RSVP link and waitlist before heading across town. These links were checked on 12 December 2026.",
        ],
        sources: [
          {
            label: "NKUA Informatics and Telecommunications",
            description: "Department lectures, workshops and academic events.",
            href: "https://www.di.uoa.gr/events",
          },
          {
            label: "NTUA Career Office",
            description: "Seminars and schools with their application instructions.",
            href: "https://career-net.ntua.gr/category/seminars/",
          },
          {
            label: "Athens Python Users",
            description: "Talks and community meetings for Python developers.",
            href: "https://www.meetup.com/athens-python-users-meetup/",
          },
          {
            label: "Athens Kubernetes Meetup",
            description: "Infrastructure and cloud-native engineering sessions.",
            href: "https://www.meetup.com/athens-kubernetes-meetup/",
          },
          {
            label: "Global AI Athens",
            description: "AI community announcements and event registration.",
            href: "https://www.meetup.com/global-ai-athens/",
          },
        ],
      },
      {
        heading: "Where to look next",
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
  {
    path: "/guides/summer-programmes",
    kind: "article",
    title: "Tech fellowships and summer schools — Lineup",
    description:
      "Compare tech fellowships, mentored projects and summer schools by time commitment, funding, eligibility and what you can show afterwards.",
    heading: "Which summer programme is worth applying for?",
    intro:
      "A summer school can teach you a method in a week. A research placement can take most of your summer. Before writing either application, decide what you want to have in hand by September.",
    sections: [
      {
        heading: "Start with the work",
        paragraphs: [
          "If you want a research reference, check who supervises the project and how often you will meet. For a summer school, look for a lab or assessed project. For open source, read the contribution guide and try building the code before proposing a change.",
        ],
        sources: [
          {
            label: "CERN Summer Student Programme",
            description:
              "Look at research placements for computing, engineering, physics and maths students. Follow CERN’s current call for eligibility.",
            href: "https://home.cern/summer-student-programme",
          },
          {
            label: "Google Summer of Code",
            description:
              "Review the stages of a mentored open-source project and the contributor timeline.",
            href: "https://summerofcode.withgoogle.com/how-it-works",
          },
        ],
      },
      {
        heading: "Compare two offers on the same basis",
        paragraphs: [
          "Suppose a school waives €500 in tuition but leaves you €320 in transport and €430 in housing. Your cost is still €750 before food. For a paid placement, subtract those same expenses from your stipend. Ask when the first payment arrives before booking travel.",
        ],
      },
      {
        heading: "Give a referee enough context",
        paragraphs: [
          "Send the call, the closing time with its time zone and two sentences about the project you worked on together. Check whether the programme needs a letter uploaded by the referee or only contact details. Keep a second choice if your dates overlap with exams.",
        ],
      },
    ],
    faqs: [
      {
        question: "Is a fellowship always funded?",
        answer: "No. Check the award, expenses it covers and payment schedule in the current call.",
      },
      {
        question: "Can I apply before graduating?",
        answer:
          "Each call sets its own rules. Check when you need to be enrolled and how many semesters you must have completed.",
      },
      {
        question: "What belongs in a short proposal?",
        answer:
          "State one question, the work you can finish in the available weeks, and how someone could check the result.",
      },
    ],
    related: [
      {
        href: "/fellowships",
        label: "Fellowships",
        description: "Compare programmes against your goals.",
      },
      {
        href: "/guides/application-deadlines",
        label: "Application deadlines",
        description: "Work back from the deadline and leave time for references.",
      },
      {
        href: "/guides/erasmus-deadlines",
        label: "Erasmus+ deadlines",
        description: "Separate nomination, application and learning agreement dates.",
      },
    ],
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Guides", href: "/guides" },
      { label: "Tech fellowships and summer schools" },
    ],
  },
  {
    path: "/guides/erasmus-deadlines",
    kind: "article",
    title: "Erasmus+ deadlines for students — Lineup",
    description:
      "Track the home university call, host application and learning agreement separately so your exchange plans survive timetable changes.",
    heading: "Plan an Erasmus+ semester around three deadlines",
    intro:
      "A destination university can still be accepting students when your department has already closed nominations. Start with your home institution and build your calendar from the current call.",
    sections: [
      {
        heading: "1. Find the call that covers your department",
        paragraphs: [
          "For an Erasmus+ study exchange, contact the international office at your own institution. Check the academic year, the semester and the partner list for your degree. A previous year’s notice is useful for planning but cannot confirm this year’s deadline.",
        ],
        sources: [
          {
            label: "European Commission study exchange guide",
            description: "Read how selection, academic recognition and financial support work.",
            href: "https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/studying-abroad",
          },
          {
            label: "University of Athens Erasmus+ office",
            description:
              "Start here if you study at NKUA, then follow your department’s current instructions.",
            href: "https://www.interel.uoa.gr/erasmus/",
          },
        ],
      },
      {
        heading: "2. Track the host application separately",
        paragraphs: [
          "After selection, ask who sends the nomination and how the host confirms it. Record the host portal deadline separately. Keep the receipt and check language certificates, transcript translations and accommodation deadlines before the portal opens.",
        ],
      },
      {
        heading: "3. Agree on courses before committing",
        paragraphs: [
          "Match host modules to home requirements by semester, credits and assessment. For a computing lab, confirm access to equipment and the language used in practical sessions. Save an approved alternative if a course fills up. Follow both institutions’ instructions for signing or changing the learning agreement.",
        ],
      },
    ],
    faqs: [
      {
        question: "Is there one deadline for all Greek universities?",
        answer: "No. Use the current call for your own institution and department.",
      },
      {
        question: "Does nomination count as a host application?",
        answer:
          "Check with the host. A nomination may still require you to submit documents through a separate portal.",
      },
      {
        question: "When should I check funding?",
        answer:
          "Before committing to housing or travel. Ask which expenses the grant covers and when you can expect each payment.",
      },
    ],
    related: [
      {
        href: "/erasmus-and-exchanges",
        label: "Exchange opportunities",
        description: "Consider funding, location and eligibility together.",
      },
      {
        href: "/guides/application-deadlines",
        label: "Application deadlines",
        description: "Work back from the deadline and leave time for references.",
      },
      {
        href: "/guides/summer-programmes",
        label: "Summer programmes",
        description: "Compare supervision, funding and the work you will do.",
      },
    ],
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Guides", href: "/guides" },
      { label: "Erasmus+ deadlines for students" },
    ],
  },
  {
    path: "/guides/application-deadlines",
    kind: "article",
    title: "Application deadline checklist — Lineup",
    description:
      "A simple calendar for registration, applications and project submissions, with a worked example and a plan for ambiguous time zones.",
    heading: "How to track hackathon and programme deadlines",
    intro:
      "Registration can close before the build weekend, and the final submission can have its own cutoff. Put each action on your calendar while the organizer’s page is still open.",
    sections: [
      {
        heading: "Keep the original time next to your local time",
        paragraphs: [
          "Copy the date, year, exact time, time zone and source link into the calendar note. If the page says only “Friday”, ask the organizer and aim for Thursday. Use the time zone for the event date, since daylight saving changes can move the offset.",
        ],
      },
      {
        heading: "Work backwards from submission",
        paragraphs: [
          "Suppose proposals close on Friday at 18:00 in Athens. On Monday, confirm every teammate has an account. By Wednesday, collect the proposal and any permissions. On Thursday, upload a first version and open it from a second browser. On Friday, confirm the portal shows a submitted entry.",
        ],
      },
      {
        heading: "Separate a reminder from a receipt",
        paragraphs: [
          "In Lineup, save the opportunity and export the application deadline if it is available. Set your own calendar alerts. An exported calendar file is a snapshot. Recheck the organizer’s page before submitting and keep the confirmation email or receipt.",
        ],
      },
    ],
    faqs: [
      {
        question: "What if only the event date is listed?",
        answer:
          "Leave the application deadline unknown. Contact the organizer and set a separate date to follow up.",
      },
      {
        question: "Does saving an event register me?",
        answer: "No. Register on the organizer’s site and check for confirmation.",
      },
      {
        question: "Will a digest replace my calendar reminder?",
        answer:
          "No. A digest can highlight a saved deadline within seven days if digests are enabled. Keep your own alert for every required step.",
      },
    ],
    related: [
      {
        href: "/hackathon-deadline-tracker",
        label: "Deadline tracking",
        description: "See how Lineup handles missing and upcoming deadlines.",
      },
      {
        href: "/guides/how-to-choose-a-hackathon",
        label: "Choosing a hackathon",
        description: "Decide how much time to commit.",
      },
      {
        href: "/guides/erasmus-deadlines",
        label: "Erasmus+ deadlines",
        description: "Separate nomination, application and learning agreement dates.",
      },
    ],
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Guides", href: "/guides" },
      { label: "Application deadline checklist" },
    ],
  },
  {
    path: "/guides/thessaloniki-tech-scene",
    kind: "article",
    title: "Thessaloniki tech communities — Lineup",
    description:
      "Start with PyThess, local JavaScript and DevOps groups, AI Builders SKG and Aristotle University events. Lineup coverage is in beta.",
    heading: "Find a developer meetup in Thessaloniki",
    intro:
      "Thessaloniki coverage is in beta. Start with a community that works on your topic, then check its latest announcement for the venue, language and registration link. These are places to look, not a calendar of confirmed dates.",
    sections: [
      {
        heading: "Bring a specific question to a meetup",
        paragraphs: [
          "For a Python project that works locally but fails in production, begin with PyThess for the code and the DevOps group for deployment. If the problem is in the browser, try the JavaScript group. Check recent talks before deciding where to spend the evening.",
        ],
        sources: [
          {
            label: "PyThess",
            description: "Community news and meeting information for Python users.",
            href: "https://www.pythess.org/",
          },
          {
            label: "SKG JavaScript",
            description: "Look for browser, tooling and JavaScript talks.",
            href: "https://www.meetup.com/skg-js/",
          },
          {
            label: "Thessaloniki DevOps",
            description: "Look for infrastructure, deployment and reliability sessions.",
            href: "https://www.meetup.com/thessaloniki-devops-meetup/",
          },
          {
            label: "AI Builders SKG",
            description: "Check the next session for hands-on AI topics and prerequisites.",
            href: "https://www.meetup.com/ai-builders-skg/",
          },
        ],
      },
      {
        heading: "Check the campus calendar separately",
        paragraphs: [
          "For seminars and academic talks, read the university announcement. Confirm whether the event is open to visitors, and copy the building and room number. A department name alone may be too vague to find the room on campus.",
        ],
        sources: [
          {
            label: "Aristotle University ECE",
            description: "Events published by the School of Electrical and Computer Engineering.",
            href: "https://ece.auth.gr/category/nea/ekdiloseis/",
          },
        ],
      },
      {
        heading: "Use the beta feed as a shortlist",
        paragraphs: [
          "Set Thessaloniki as your home and pick nearby opportunities. If you also choose online or travel options, check the format before making plans. Add a missing public event by link. For a recurring series, watch the organizer’s public calendar instead of adding each meetup separately.",
        ],
      },
    ],
    faqs: [
      {
        question: "Is Thessaloniki coverage as broad as Athens?",
        answer: "No. The local feed is in beta and some announcements will be missing.",
      },
      {
        question: "Are all university seminars public?",
        answer:
          "Check the announcement for access rules and ask the department if it does not specify.",
      },
      {
        question: "What if the group has no upcoming event listed?",
        answer:
          "Check its last announcement for a calendar change. Never rely on a past venue or a recurring date alone.",
      },
    ],
    related: [
      {
        href: "/hackathons/greece",
        label: "Hackathons in Greece",
        description: "Look beyond local meetups for longer events.",
      },
      {
        href: "/tech-opportunities-for-students",
        label: "Student opportunities",
        description: "Compare programmes, events and internships.",
      },
      {
        href: "/guides/athens-tech-scene",
        label: "Athens communities",
        description: "Explore the Athens directory.",
      },
    ],
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Guides", href: "/guides" },
      { label: "Thessaloniki tech communities" },
    ],
  },
];
