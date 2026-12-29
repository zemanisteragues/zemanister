/**
 * Everything personal lives here. Edit this file to make the portfolio yours —
 * the 3D world, the HUD and the plain "page view" are all generated from it.
 */
import type { WorldId } from './contract/ids';

export interface LinkItem {
  label: string;
  href: string;
}

export interface ProjectMilestone {
  /** ISO date for a recorded event, or YYYY-MM for a month-level timeline. */
  date: string;
  label: string;
  /** A short label selects this milestone for the one-page résumé. */
  resumeLabel?: string;
}

export interface Project {
  id: string;
  title: string;
  /** One short line above the title, e.g. the kind of work. */
  kicker: string;
  summary: string;
  /** Confirmed tenure or approximate period covered by the project work. */
  year: string;
  milestones: ProjectMilestone[];
  tags: string[];
  /** First link is the primary one (opened with Enter). */
  links: LinkItem[];
  /** Hex colour for this project's billboard and beacon. */
  accent: string;
}

export interface SkillGroup {
  title: string;
  items: string[];
  /** A short example of these skills at work, shared by the scan card and page view. */
  example?: string;
}

export interface ExperienceItem {
  period: string;
  current?: boolean;
  title: string;
  org: string;
  note: string;
}

export type ContactIcon = 'mail' | 'github' | 'linkedin' | 'x' | 'web' | 'resume';

export interface ContactLink {
  id: string;
  label: string;
  handle: string;
  href: string;
  icon: ContactIcon;
}

export interface PortfolioContent {
  site: {
    title: string;
    description: string;
    /** Name of the world, used in the intro and HUD. */
    worldName: string;
  };
  owner: {
    name: string;
    initials: string;
    role: string;
    tagline: string;
    location: string;
    status: string;
    bio: string[];
  };
  projects: Project[];
  skills: SkillGroup[];
  experience: ExperienceItem[];
  contact: ContactLink[];
  /** What has all your time right now: the black hole is this, read by driving, and it heads the page view. */
  now: NowContent;
  /** One chapter about you per world, read at its landing place. Keyed by world id. */
  chapters: Record<WorldId, Chapter>;
  /** What an admissions reader is shown: Ceres, the memory trail, the notes on the rings, the tracks. */
  college: CollegeContent;
}

/** A list the owner writes. While `placeholder` is true every place that shows it marks it as waiting for the owner's words. */
export interface Section<T> {
  placeholder: boolean;
  items: T[];
}

/** A titled paragraph, with an optional date as written ('2019') and an optional link. */
export interface Entry {
  title: string;
  body: string;
  when?: string;
  link?: LinkItem;
}

/**
 * The college application. In the world: Ceres holds `why`, `achievements` and `teams` beside
 * the projects (which are `projects` above, switched on one by one); Mercury's memory trail is
 * `milestones`; the notes collected on Saturn's rings are `notes`; Jupiter's music game hands
 * out `tracks`. The link `?for=college` opens on Ceres with `welcome`.
 *
 * Nothing here is ever written for you. A section marked `placeholder` holds neutral stand-in
 * text, or text drafted only from what this file already says, and is labelled as such wherever
 * it shows (PLACEHOLDER_LABEL in contract/words.ts).
 */
export interface CollegeContent {
  /** What you are applying for, as it reads after "applying for": 'a master\'s degree in …'. */
  programme: string;
  /** Shown once to a reader who arrives by the college link. */
  welcome: { title: string; body: string; placeholder: boolean };
  /** Why this subject. */
  why: Section<Entry>;
  /** The hall of achievements. */
  achievements: Section<Entry>;
  /** Teams and leadership. */
  teams: Section<Entry>;
  /** Early-life milestones, in order: Mercury's memory trail. */
  milestones: Section<Entry>;
  /** Notes from your circle, each signed: collected on Saturn's rings. Only ever their own words. */
  notes: Section<{ from: string; body: string }>;
  /** Favourite tracks as titles and names, with a link to listen: Jupiter's music game. No lyrics, covers or clips. */
  tracks: Section<{ title: string; by: string; link?: LinkItem }>;
}

/**
 * The "Now" page. In the world it is the black hole: a gate sign over the pier (the headline
 * and "as of" `updated`), three panels down the pier (the cards; the last carries `link`) and
 * the one line shown while falling in (`center`).
 */
export interface NowContent {
  /** A few words: what you are doing. Also the black hole's line in the world picker. */
  headline: string;
  /** One or two sentences under it. */
  summary: string;
  /**
   * Printed after "as of", as written: a month and a year read best. Empty: no "as of" line is
   * shown anywhere (the gate sign, the page view). It is empty until you date it yourself.
   */
  updated: string;
  /** Three read best: what it is, the hard part, what it needs. */
  cards: { kicker: string; title: string; body: string }[];
  /** One line of yours, shown when the rover falls into the hole. */
  center: string;
  /** The one link out, or null. */
  link: LinkItem | null;
  /**
   * True while this is a stand-in drafted from the rest of this file: the world and the page
   * view mark it as such (PLACEHOLDER_LABEL in contract/words.ts; `nowCards` there turns the
   * cards into what the black hole shows).
   */
  placeholder: boolean;
}

/**
 * A chapter about you, read by driving up to short cards and boards at one world's landing
 * place, beside that world's own activity; it also appears in the page view, and its title is
 * the world's chapter line in the picker. (How a chapter is shown, and how a placeholder is
 * marked, is written down once: see "chapters" in contract/words.ts.) Flying outward from the
 * sun reads like a story:
 * mercury early life · venus school years · earth home · moon your work · mars what is next ·
 * jupiter favourites · saturn your circle · uranus odd facts · neptune places · pluto small
 * things · blackhole now.
 *
 * Favourites are titles and names with optional links, drawn in the site's own style: no
 * album covers, posters, lyrics or clips.
 */
export interface Chapter {
  /** A game guide can occupy an unwritten chapter's boards without becoming part of a personal story or checklist. */
  guide?: boolean;
  /** A word or two: 'Early life'. On the chapter's first card, in the page view and in the picker. */
  title: string;
  /** One or two sentences that open the chapter. */
  intro: string;
  /** Short cards, a few sentences each at most; about three to six read well at a landing place. */
  cards: { title: string; body: string; link?: LinkItem }[];
  /**
   * True until you have written it: the world and the page view then mark the chapter as
   * waiting for your words. Nothing about your life is ever filled in for you.
   */
  placeholder: boolean;
}

/**
 * A chapter that is still to be written: neutral text that says nothing about anyone, and one
 * line of what is to come there, worded for the visitors who read it on the boards (not
 * addressed to the owner). Marked `placeholder`, so it is labelled as such wherever it shows.
 */
function unwritten(title: string, prompt: string): Chapter {
  return {
    title,
    intro: 'This chapter is still to be written.',
    cards: [{ title: 'Still to come', body: `To come: ${prompt}.` }],
    placeholder: true,
  };
}

// The Black Hole chapter and the boards on its pier share this headline and draft status.
const now: NowContent = {
  headline: 'Building dwll.ai',
  summary: 'Cofounder & CTO, dwll.ai · Software Developer, NVIDIA',
  updated: '',
  cards: [
    {
      kicker: 'Developer tools',
      title: 'Zippo',
      body: 'I’m building a native Mac editor where I can write code, run it in a terminal and review the Git diff in one window.',
    },
    {
      kicker: 'Programming language',
      title: 'Cheeta',
      body: 'In Cheeta, I can write an image filter once and run it in the browser on the CPU with WebAssembly or on the GPU with WebGPU.',
    },
    {
      kicker: 'Property technology',
      title: 'dwll.ai',
      body: 'An AI-driven property-tech startup rethinking how people are matched with property. As cofounder and CTO I lead the engineering behind it.',
    },
  ],
  center: 'Building dwll.ai',
  link: { label: 'Visit dwll.ai', href: 'https://dwll.ai' },
  placeholder: false,
};

// The owner confirmed the year. These month ranges are estimates of work phases,
// separate from the December commit dates and any release or employment dates.
const projectMonths = new Intl.DateTimeFormat('en-GB', {
  month: 'short', year: 'numeric', timeZone: 'UTC',
});

function estimatedPeriod(entries: ProjectMilestone[]): string {
  const start = new Date(entries[0].date);
  const end = new Date(entries[entries.length - 1].date);
  return projectMonths.formatRange(start, end).replace(/\s*–\s*/g, '–');
}

const founderPeriod = 'Dec 2024 – Present';
const email = 'vimanyusharma.mail@gmail.com';

export const CONTENT: PortfolioContent = {
  site: {
    title: 'Vimanyu Sharma | Software Developer & CTO at dwll.ai',
    description:
      'Explore Vimanyu Sharma’s work in AI, developer tools and WebAssembly. Read the projects or drive through the 3D portfolio of a dwll.ai cofounder and NVIDIA developer.',
    worldName: 'Zemanister',
  },
  owner: {
    name: 'Vimanyu Sharma',
    initials: 'VS',
    role: 'Cofounder & CTO, dwll.ai · Software Developer, NVIDIA',
    tagline: 'I build scalable, AI-driven products — and the occasional moon base.',
    // Shown as "Based: …" on four cards and in the page view. Put your city here.
    location: 'Planet Earth',
    status: 'Building dwll.ai',
    bio: [
      "I'm Vimanyu — cofounder and CTO at dwll.ai, an AI-driven property-tech startup, and a software developer at NVIDIA. I like building systems that scale and pushing on what AI and ML can do in real products.",
      'Before software I was an international athlete: a silver medallist in football at the South Asian Games and a national-level swimmer. Away from the keyboard it is fitness, music and gaming.',
    ],
  },
  // Drafted from the public GitHub profile README and repositories — check every blurb before publishing.
  // Each project uses its id as a subdomain unless it supplies its own links.
  projects: [
    {
      id: 'dwll',
      title: 'dwll.ai',
      kicker: 'Startup · Cofounder & CTO',
      summary:
        'An AI-driven property-tech startup rethinking how people are matched with property. As cofounder and CTO I lead the engineering behind it.',
      year: founderPeriod,
      milestones: [
        { date: '2024-12', label: 'Cofounded dwll.ai as CTO' },
        { date: '2026-12-14', label: 'Added the home matching demo to the portfolio' },
      ],
      tags: ['AI', 'Property tech', 'Startup'],
      links: [{ label: 'Visit dwll.ai', href: 'https://dwll.ai' }],
      accent: '#35e0cf',
    },
    {
      id: 'zippo',
      title: 'Zippo',
      kicker: 'Native macOS IDE',
      summary:
        'A native macOS IDE with a SwiftUI and AppKit interface, a TextKit code editor, an interactive terminal, Git tools and an AI assistant, powered by a Rust engine.',
      milestones: [
        { date: '2026-10', label: 'Native Mac editor with Git and a terminal', resumeLabel: 'Native editor' },
        { date: '2026-11', label: 'AI assistant and chat history' },
        { date: '2026-12', label: 'Mac preview and installation guide' },
      ],
      tags: ['SwiftUI', 'AppKit', 'Rust', 'AI'],
      accent: '#ff7a3d',
    },
    {
      id: 'cheeta',
      title: 'Cheeta',
      kicker: 'Programming language',
      summary:
        'An experimental programming language for exact arithmetic and safe concurrency. Compile owned functions to native code or WebAssembly, with GPU compute and interactive browser labs.',
      milestones: [
        { date: '2026-09', label: 'Compiler and WebAssembly backend', resumeLabel: 'Compiler' },
        { date: '2026-11', label: 'Browser experiments with WebGPU and concurrency' },
      ],
      tags: ['Compilers', 'WebAssembly', 'GPU compute'],
      accent: '#ffd166',
    },
    {
      id: 'snake',
      title: 'Snake',
      kicker: 'Code quality & security',
      summary:
        'A Rust CLI for offline code quality scans, security hygiene, dependency review and CI quality gates, with a browser report viewer and editor integrations.',
      milestones: [
        { date: '2026-04', label: 'Offline Rust scanner and dependency review' },
        { date: '2026-05', label: 'CI quality gates and browser reports', resumeLabel: 'CI quality gates' },
      ],
      tags: ['Rust', 'Static analysis', 'CI', 'Developer tooling'],
      accent: '#b48cff',
    },
    {
      id: 'hive',
      title: 'Hive',
      kicker: 'Vector animation editor',
      summary:
        'Draw vector shapes in a native macOS editor, animate them with keyframes and make them respond to clicks. Export an interactive web page or play the animation in a SwiftUI app.',
      milestones: [
        { date: '2026-08', label: 'SwiftUI editor and keyframe animation engine', resumeLabel: 'Animation engine' },
        { date: '2026-09', label: 'Interactive web export and SwiftUI playback' },
      ],
      tags: ['SwiftUI', 'Core Graphics', 'C++20', 'JavaScript'],
      links: [
        { label: 'Visit Hive', href: 'https://hive.vimanyusharma.com' },
        { label: 'Source on GitHub', href: 'https://github.com/zemanisteragues/hive' },
      ],
      accent: '#ff4d6d',
    },
    {
      id: 'goat',
      title: 'Goat',
      kicker: 'API client & testing',
      summary:
        'A local API client for browsers, desktops, editors and the command line. Shared request files, environments and assertions support collection runs, mock servers and CI workflows.',
      milestones: [
        { date: '2026-02', label: 'HTTP and GraphQL client with shared request files' },
        { date: '2026-03', label: 'Request assertions and command-line runs' },
        { date: '2026-04', label: 'Interactive API workspace in the browser' },
      ],
      tags: ['APIs', 'Testing', 'CLI', 'Developer tooling'],
      accent: '#9fe8ff',
    },
    {
      id: 'relay',
      title: 'Relay',
      kicker: 'Agency operations',
      summary:
        'A request and billing tracker for small agencies: capture client work, assign delivery, compare estimates with recorded invoices, and find overdue requests or unbilled work. Includes optional local AI for drafting requests.',
      milestones: [
        { date: '2026-01', label: 'Client requests and delivery tracking' },
        { date: '2026-02', label: 'Invoice reconciliation and billing walkthrough' },
      ],
      tags: ['React', 'TypeScript', 'SQLite', 'Local AI'],
      accent: '#80c878',
    },
    {
      id: 'platypus',
      title: 'Platypus',
      kicker: 'Issue tracking & planning',
      summary:
        'An issue tracker for software teams with project boards, backlogs, sprints, custom workflows, timelines and reports. Built around a modular API, a React web app and a dedicated project query language.',
      milestones: [
        { date: '2026-05', label: 'Issue tracking with React and PostgreSQL' },
        { date: '2026-06', label: 'Editable sprint boards and planning workflows' },
      ],
      tags: ['React', 'NestJS', 'PostgreSQL', 'TypeScript'],
      accent: '#f5a9cb',
    },
    {
      id: 'stackwright',
      title: 'Stackwright',
      kicker: 'Infrastructure as code',
      summary:
        'Describe infrastructure and host configuration in one dependency graph with YAML or TypeScript. Stackwright orders tasks from provisioning a server to configuring it over SSH and publishing DNS.',
      milestones: [
        { date: '2026-06', label: 'Dependency graph for infrastructure and host setup', resumeLabel: 'Dependency graph' },
        { date: '2026-08', label: 'Deployment scheduling and interactive walkthrough' },
      ],
      tags: ['TypeScript', 'Infrastructure', 'Multi-cloud', 'Automation'],
      accent: '#79a8ff',
    },
  ].map((project) => ({
    ...project,
    year: project.year ?? estimatedPeriod(project.milestones),
    links: project.links ?? [{ label: `Visit ${project.title}`, href: `https://${project.id}.vimanyusharma.com` }],
  })),
  skills: [
    {
      title: 'Web & Native',
      items: ['React', 'SwiftUI', 'TypeScript', 'Next.js', 'Swift', 'AppKit'],
      example: 'I built the Platypus boards in React and the Zippo editor for macOS with SwiftUI and AppKit.',
    },
    {
      title: 'Systems',
      items: ['Rust', 'WebAssembly', 'Python', 'Compilers', 'WebGPU', 'Metal'],
      example: 'Zippo runs Git commands in Rust. Cheeta compiles the same image filter for the CPU and GPU.',
    },
    {
      title: 'Developer Tools',
      items: ['Static analysis', 'API testing', 'Tree-sitter', 'Code generation', 'CLI tools', 'CI'],
      example: 'Snake checks code before a merge, Goat tests APIs, and Hive exports animations as JavaScript modules.',
    },
    {
      title: 'Backend & Data',
      items: ['Node.js', 'PostgreSQL', 'NestJS', 'Fastify', 'SQLite', 'Valkey'],
      example: 'Platypus stores issues in PostgreSQL. Relay tracks client requests and invoices in SQLite.',
    },
    {
      title: 'Cloud & Infra',
      items: ['Docker', 'Kubernetes', 'AWS', 'Azure', 'Pulumi', 'SSH'],
      example: 'Stackwright uses one plan to provision cloud resources and configure machines over SSH.',
    },
    {
      title: 'AI & ML',
      items: ['TensorFlow', 'Ollama', 'Hugging Face', 'MCP', 'Local inference', 'GPU compute'],
      example: 'dwll.ai matches people with homes. Relay can use a local model to turn a client email into a draft request.',
    },
  ],
  // Newest first. `period` is printed as written; real years (e.g. "2024 — present") read best.
  experience: [
    {
      period: founderPeriod,
      current: true,
      title: 'Cofounder & CTO',
      org: 'dwll.ai',
      note: 'Leading engineering at an AI-driven property-tech startup that matches people and property with AI.',
    },
    {
      period: 'Dec 2024 – Present',
      current: true,
      title: 'Software Developer',
      org: 'NVIDIA',
      note: 'Contributing to software at NVIDIA.',
    },
    {
      period: 'Before software',
      title: 'International Athlete',
      org: 'Football & swimming',
      note: 'Silver medal in international football at the South Asian Games, and a national-level swimmer.',
    },
  ],
  contact: [
    { id: 'email', label: 'Email', handle: email, href: `mailto:${email}`, icon: 'mail' },
    {
      id: 'linkedin',
      label: 'LinkedIn',
      handle: 'in/vimanyu-sharma-87163a235',
      href: 'https://www.linkedin.com/in/vimanyu-sharma-87163a235/',
      icon: 'linkedin',
    },
    { id: 'github', label: 'GitHub', handle: '@ZemanisterD', href: 'https://github.com/ZemanisterD', icon: 'github' },
    { id: 'web', label: 'dwll.ai', handle: 'dwll.ai', href: 'https://dwll.ai', icon: 'web' },
  ],
  now,
  // The college application. EVERYTHING here is a stand-in until you write it: the subject is
  // not named, `why`, `milestones`, `notes` and `tracks` say only what is to come, and
  // `achievements` and `teams` are drafted from the bio and the experience list above and
  // nothing else. Write a section, then set its `placeholder` to false.
  college: {
    programme: "a master's degree",
    welcome: {
      title: 'Welcome, admissions reader',
      body: 'This small world holds the application: projects you can switch on, a hall of achievements, why this subject, the teams behind the work, and a workshop that shows how this site is built. Drive up to a board to read it. The rocket goes on to the rest.',
      placeholder: true,
    },
    why: {
      placeholder: true,
      items: [{ title: 'Still to come', body: "To come: why this subject, in the applicant's own words." }],
    },
    achievements: {
      placeholder: true,
      items: [
        // owner.bio and experience, as written there.
        { title: 'South Asian Games', body: 'Silver medal in international football at the South Asian Games.' },
        { title: 'National-level swimmer', body: 'Competed in swimming at national level.' },
        { title: 'Cofounder & CTO', body: 'Cofounded dwll.ai, an AI-driven property-tech startup, and leads its engineering.' },
      ],
    },
    teams: {
      placeholder: true,
      items: [
        // experience, as written there.
        { title: 'dwll.ai', body: 'Leading engineering at an AI-driven property-tech startup that matches people and property with AI.' },
        { title: 'NVIDIA', body: 'Contributing to software at NVIDIA.' },
        { title: 'Football & swimming', body: 'An international athlete before software: football at the South Asian Games, and swimming at national level.' },
      ],
    },
    milestones: {
      placeholder: true,
      items: [
        { title: 'Still to come', body: 'To come: the first milestone of the memory trail.' },
        { title: 'Still to come', body: 'To come: the second.' },
        { title: 'Still to come', body: 'To come: the third.' },
      ],
    },
    notes: {
      placeholder: true,
      items: [
        { from: 'Still to come', body: 'To come: a note from someone who knows the applicant, in their own words.' },
        { from: 'Still to come', body: 'To come: another.' },
        { from: 'Still to come', body: 'To come: another.' },
      ],
    },
    tracks: {
      placeholder: true,
      items: [
        { title: 'Still to come', by: 'A favourite track' },
        { title: 'Still to come', by: 'A favourite track' },
        { title: 'Still to come', by: 'A favourite track' },
        { title: 'Still to come', by: 'A favourite track' },
      ],
    },
  },
  // One chapter per world. The Moon's places hold the projects, skills, experience and
  // contact above. Where a chapter has objects beside its boards, its pack's exhibit.ts
  // selects their HUD cards by position. Check the indices if reordering. Write a chapter by
  // replacing its `unwritten(...)` with { title, intro, cards: [{ title, body, link? }],
  // placeholder: false }.
  chapters: {
    mercury: {
      title: 'Early life',
      intro: 'I was born in Mumbai, the city of dreams, and grew up moving between cities before I found what I loved.',
      cards: [
        { title: 'Born in Mumbai', body: 'I was born in Mumbai — the city of dreams — and that is where my story starts.' },
        { title: 'Moving to Bangalore', body: 'From Mumbai I moved to Bangalore, and that became the place I grew up.' },
        { title: 'School days', body: "I studied at St Mary's and at Ryan International, finding my feet one classroom at a time." },
        { title: 'Falling for video', body: 'Somewhere along the way I fell in love with videography, and it stuck with me.' },
      ],
      placeholder: false,
    },
    venus: {
      title: 'School years',
      intro: 'My school years were shaped by the pool and by a handful of teachers who taught me more than any subject.',
      cards: [
        { title: 'Swimming at three', body: 'I started swimming when I was three years old, before I can even really remember not swimming.' },
        { title: 'The school team', body: 'I was selected for the school team in second class, which made the sport feel real.' },
        { title: 'First state meet', body: 'In fifth class I swam my first state-level competition — my first taste of competing at that level.' },
        { title: 'Teachers who mattered', body: 'I met some of the most amazing teachers, who helped me improve my communication, discipline, hard work, persistence and the art of persuasion.' },
      ],
      placeholder: false,
    },
    earth: {
      title: 'Home',
      intro: 'Home is Udaipur, where my family and the people closest to me are.',
      cards: [
        { title: 'Udaipur', body: 'Home is Udaipur, where my family and the people close by stay with me.' },
        { title: 'In the water', body: 'Swimming is part of my days here — the habit I have kept the longest.' },
        { title: 'Training', body: 'I spend time in the gym and on the football pitch, keeping fit the way I always have.' },
        { title: 'The coding grind', body: 'And I grind on my coding, building things from home.' },
      ],
      placeholder: false,
    },
    moon: {
      title: 'My work',
      // owner.tagline
      intro: 'I build scalable, AI-driven products — and the occasional moon base.',
      // None of its own: Hangar Row, the Observatory, the Crystal Field and the Comms Array are this chapter.
      cards: [],
      placeholder: false,
    },
    wheel: {
      title: 'Full circle',
      intro: 'Some things keep coming back to me — the same lessons, worn in a little deeper each time.',
      cards: [
        { title: 'dwll', body: 'dwll keeps coming back around, a thread that runs through everything I do.' },
        { title: 'Swimming', body: 'Swimming always returns to me — the discipline from the pool still shapes how I work.' },
        { title: 'The small things', body: 'I keep relearning that the small things matter, even when it is tempting to overlook them.' },
        { title: 'Persistence and dedication', body: 'Persistence and dedication are the lessons that come back to me again and again.' },
      ],
      placeholder: false,
    },
    mars: {
      title: 'What is next',
      intro: 'A few things I want to build, learn and make time for next.',
      cards: [
        { title: 'Learning the guitar', body: 'I want to learn the guitar — a new skill to pick up outside the screen.' },
        { title: 'Music editing', body: 'I want to get into music editing and see where it takes me.' },
        { title: 'Writing a book', body: 'I want to write a book, whether it turns out fiction or non-fiction.' },
        { title: 'Automating home', body: 'And I want to automate things at home, to get rid of the tedious ones.' },
      ],
      placeholder: false,
    },
    ceres: unwritten('The application', 'what you are applying for, and what you would like an admissions reader to know first'),
    jupiter: {
      title: 'Favourites',
      intro: 'A few of the names I keep coming back to — in music, on screen, and in art.',
      cards: [
        {
          title: 'Music',
          body: 'Pink Floyd, Radiohead, Led Zeppelin, Two Door Cinema Club, The Weeknd, Elderbrook, The Rolling Stones, Kanye West and Wiz Khalifa.',
        },
        {
          title: 'Films',
          body: 'Pulp Fiction, Django Unchained, Shutter Island, Interstellar, The Wolf of Wall Street, Inception, Predestination, The Call, Oldboy and Kill Bill.',
        },
        {
          title: 'Art & anime',
          body: 'Luffy from One Piece, and characters from Dragon Ball Z — I would love to add some paintings here in time.',
        },
      ],
      placeholder: false,
    },
    saturn: unwritten('My circle', 'friends, mentors, teams and communities'),
    uranus: {
      title: 'Odd facts',
      intro: 'A few quirks about how I am wired.',
      cards: [
        { title: 'Overanalyser', body: 'I overanalyse things that other people would not even notice.' },
        { title: 'Ambitious, impatient', body: 'I am ambitious, but impatient with my own progress.' },
        { title: 'CEO mind, engineer curiosity', body: "I have a CEO mindset paired with an engineer's curiosity." },
        { title: 'Secretly sentimental', body: 'I am secretly sentimental, with a perfectionist streak running through it.' },
        { title: 'Competitive with myself', body: 'I can be surprisingly competitive — mostly with myself.' },
      ],
      placeholder: false,
    },
    neptune: {
      title: 'Places',
      intro: 'The places I have been, and the one answer I give for where I want to go next.',
      cards: [
        {
          title: 'Around India',
          body: 'Delhi, Madhya Pradesh, Gurugram, Bangalore, Goa, West Bengal, Rajasthan, Mumbai, Pune and Himachal Pradesh.',
        },
        { title: 'Abroad', body: 'Beyond India, I have travelled to Singapore and Bhutan.' },
        { title: 'Still to go', body: 'As for where I want to go next — all the places on Earth.' },
      ],
      placeholder: false,
    },
    pluto: {
      title: 'Small things',
      intro: 'The small habits and quiet things I hold onto, and the things I am grateful for.',
      cards: [
        { title: 'Walks', body: 'My 10 pm ambition walk and my evening walks, set to whatever music fits my mood.' },
        { title: 'Swimming memories', body: 'My swimming memories, which I carry with me.' },
        { title: 'How I think', body: 'A curiosity about symbolism, a preference for doing things properly, and a habit of asking another version of a question.' },
        { title: 'Grateful for', body: 'Personal growth, swimming, building things, nature at home, music and atmosphere, learning, and my parents.' },
        { title: 'The whole range', body: "I can go from discussing startup valuation to asking whether a snake plant's new leaf is healthy." },
      ],
      placeholder: false,
    },
    // The black hole's chapter is the Now page above; this only names it.
    blackhole: {
      title: 'Now',
      intro: now.headline,
      cards: [],
      placeholder: now.placeholder,
    },
  },
};
