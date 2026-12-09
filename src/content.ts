/**
 * Everything personal lives here. Edit this file to make the portfolio yours —
 * the 3D world, the HUD and the plain "page view" are all generated from it.
 */

export interface LinkItem {
  label: string;
  href: string;
}

export interface Project {
  id: string;
  title: string;
  /** One short line above the title, e.g. the kind of work. */
  kicker: string;
  summary: string;
  year: string;
  tags: string[];
  /** First link is the primary one (opened with Enter). */
  links: LinkItem[];
  /** Hex colour for this project's billboard and beacon. */
  accent: string;
}

export interface SkillGroup {
  title: string;
  items: string[];
}

export interface ExperienceItem {
  period: string;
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
}

export const CONTENT: PortfolioContent = {
  site: {
    title: 'Vimanyu — a drivable portfolio',
    description:
      'Drive a little rover around a moon outpost to explore the work of Vimanyu, cofounder and CTO at dwll.ai and software developer at NVIDIA.',
    worldName: 'Outpost',
  },
  owner: {
    name: 'Vimanyu',
    initials: 'V',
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
  // `year` is printed as written: a year, or "Ongoing" for work in progress. Give a project a link
  // only if it has a page of its own: without one, its pad opens the written portfolio instead.
  projects: [
    {
      id: 'dwll',
      title: 'dwll.ai',
      kicker: 'Startup · Cofounder & CTO',
      summary:
        'An AI-driven property-tech startup rethinking how people are matched with property. As cofounder and CTO I lead the engineering behind it.',
      year: 'Ongoing',
      tags: ['AI', 'Property tech', 'Startup'],
      links: [{ label: 'Visit dwll.ai', href: 'https://dwll.ai' }],
      accent: '#35e0cf',
    },
    {
      id: 'property-matching',
      title: 'Property Matching',
      kicker: 'AI / ML research',
      summary:
        'Research into property-matching algorithms and recommendation systems — the intelligence behind dwll.ai.',
      year: 'Ongoing',
      tags: ['Machine learning', 'Recommendation systems'],
      links: [],
      accent: '#ff7a3d',
    },
    {
      id: 'realtime-chat',
      title: 'Real-time Chat',
      kicker: 'Performance engineering',
      summary: 'Performance work on real-time chat systems: keeping messaging fast and dependable as it scales.',
      year: 'Ongoing',
      tags: ['Socket.io', 'Real-time', 'Scalability'],
      links: [],
      accent: '#ffd166',
    },
    {
      id: 'task-manager',
      title: 'Task Manager',
      kicker: 'Native app',
      summary:
        'A task manager written in SwiftUI: a sidebar of task groups, All / Upcoming / Done views and search, in a split-view layout.',
      year: '2025',
      tags: ['Swift', 'SwiftUI'],
      links: [{ label: 'Source', href: 'https://github.com/ZemanisterD/task-manager' }],
      accent: '#b48cff',
    },
    {
      id: 'vim-config',
      title: 'Neovim Config',
      kicker: 'Developer tooling',
      summary:
        'My Neovim setup in Lua: lazy.nvim plugins, LSP through Mason, Telescope, Treesitter, completion, linting and formatting.',
      year: '2024',
      tags: ['Lua', 'Neovim', 'lazy.nvim'],
      links: [{ label: 'Source', href: 'https://github.com/ZemanisterD/vim-config' }],
      accent: '#ff4d6d',
    },
    {
      id: 'outpost',
      title: 'Outpost',
      kicker: 'This site',
      summary:
        'The world you are driving through: a physics-driven 3D portfolio where the rover, the moon base and even the sound are generated in code.',
      year: '2026',
      tags: ['Three.js', 'Rapier', 'TypeScript', 'WebGL'],
      links: [],
      accent: '#9fe8ff',
    },
  ],
  skills: [
    { title: 'Frontend', items: ['Next.js', 'React Native', 'TypeScript'] },
    { title: 'Backend & Infra', items: ['Node.js', 'Express.js', 'Socket.io', 'AWS', 'Pulumi'] },
    { title: 'Data & Storage', items: ['PostgreSQL', 'Redis', 'MinIO'] },
    { title: 'AI/ML & Analytics', items: ['TensorFlow', 'Hugging Face', 'Grafana', 'Prometheus'] },
    { title: 'Tools & Services', items: ['Stripe', 'RabbitMQ', 'Temporal'] },
  ],
  // Newest first. `period` is printed as written; real years (e.g. "2024 — present") read best.
  experience: [
    {
      period: 'Present',
      title: 'Cofounder & CTO',
      org: 'dwll.ai',
      note: 'Leading engineering at an AI-driven property-tech startup that matches people and property with AI.',
    },
    { period: 'Present', title: 'Software Developer', org: 'NVIDIA', note: 'Contributing to software at NVIDIA.' },
    {
      period: 'Before software',
      title: 'International Athlete',
      org: 'Football & swimming',
      note: 'Silver medal in international football at the South Asian Games, and a national-level swimmer.',
    },
  ],
  contact: [
    { id: 'email', label: 'Email', handle: 'vimanyu@dwll.ai', href: 'mailto:vimanyu@dwll.ai', icon: 'mail' },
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
};
