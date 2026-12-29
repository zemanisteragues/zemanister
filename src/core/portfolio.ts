import { CONTENT, type Chapter, type PortfolioContent, type Section } from '../content';

export function previewDrafts(params: URLSearchParams): boolean {
  return import.meta.env.DEV && params.get('checklist')?.toLowerCase() === 'drafts';
}

// The same publication decision applies to the world, its written fallback and the checklist.
export function visitPortfolio(params: URLSearchParams): PortfolioContent {
  return gamePortfolio(CONTENT, previewDrafts(params));
}

/**
 * The public game can still use a planet's boards and activities while its personal
 * story is in draft. Guide cards describe the game. They never count as an application
 * or appear among the author's stories. Leave the source intact for editorial review.
 */
export function gamePortfolio(source: PortfolioContent, drafts: boolean): PortfolioContent {
  if (drafts) return source;
  const { chapters, college } = source;
  const guide = (story: Chapter, title: string, intro: string): Chapter =>
    story.placeholder ? { title, intro, cards: [], placeholder: false, guide: true } : story;
  const published = <T>(section: Section<T>, fallback: T[] = []): Section<T> =>
    section.placeholder ? { placeholder: false, items: fallback } : section;

  return {
    ...source,
    chapters: {
      ...chapters,
      ceres: guide(chapters.ceres, 'The Commons', 'Follow the signs to the project yard. The workshop east of the pad shows how this portfolio runs.'),
      saturn: guide(chapters.saturn, 'Ringside', 'Follow the groove to play the rings, or explore the ice to collect notes.'),
    },
    college: {
      programme: college.welcome.placeholder ? '' : college.programme,
      welcome: college.welcome.placeholder ? {
        title: 'Explore the portfolio',
        body: 'Read about the projects or explore the project yard on Ceres in 3D. Your checklist keeps track of what you have seen in this browser.',
        placeholder: false,
      } : college.welcome,
      why: published(college.why),
      achievements: published(college.achievements),
      teams: published(college.teams),
      // The trail reuses published early-life cards. Ring notes and radio stations
      // carry game directions until personal notes and favourite tracks are ready.
      milestones: published(college.milestones, chapters.mercury.placeholder ? [] : chapters.mercury.cards.slice(0, 3)),
      notes: published(college.notes, [
        { from: 'Ringside', body: 'The raft connects all three bands of ice. Cross here to switch rings without jumping.' },
        { from: 'the groove', body: 'Follow the light along the groove and hop over the gaps to keep the notes playing.' },
        { from: 'the wormhole', body: 'Look southeast of the raft for a shortcut to the black hole.' },
      ]),
      tracks: published(college.tracks, [
        { title: 'Stormwatch Deck', by: 'Jupiter · Follow the pulse of light to find each note.' },
        { title: 'Ringside', by: 'Saturn · Play a tune by driving the rings.' },
        { title: 'Memory trail', by: 'Mercury · Light the waystones and sound the cairn.' },
        { title: 'Guitar & vinyl', by: 'Open Tools to play the guitar and turntable.' },
      ]),
    },
  };
}
