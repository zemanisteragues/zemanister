# Data model: ER diagrams

Zemanister has no database and no server. Nothing in `src/` sends data anywhere or reads it from
anywhere but the visitor's own browser; the only thing loaded after the first page is more of
the project's own code (a world's "pack", the code that builds one world, fetched by dynamic
`import()` when the visitor first goes there; a few review aids behind URL parameters are
fetched the same way).

So the "entities" of this document are not tables. They are:

- **TypeScript types** (interfaces and unions) that say what shape a thing has;
- **constant data** written in the code that fills those shapes (the portfolio content, the
  thirteen world definitions, the tables of the features that span worlds);
- **live objects** that exist while the game runs (the game, its systems, the rover, a run of
  an activity, a trip between two worlds);
- **small values kept in the browser** between visits (`localStorage`).

An ER diagram here shows what kinds of thing exist, what each one holds, and how they refer to
each other. It does not describe storage.

The document has five parts:

1. [The content model](#1-the-content-model): what the owner writes.
2. [The world model](#2-the-world-model): the thirteen worlds as data, the code that builds them, and the contracts of the features that span worlds.
3. [The runtime model](#3-the-runtime-model): the objects alive while the game runs.
4. [What is saved in the browser](#4-what-is-saved-in-the-browser): every stored key, and the URL parameters that act as input.
5. [The catalogue of events](#5-the-catalogue-of-events): every event of `GameEvents`.

Related documents: [architecture](architecture.md) (how the project is made),
[data flow](data-flow.md) (data flow diagrams), [flows](flows.md) (sequences and state
machines), [worlds](worlds.md) (the thirteen worlds one by one) and
[development](development.md) (running, testing, URL parameters in use, recipes).

## How to read this document

**The diagrams.** Every diagram is a Mermaid `erDiagram`. A line such as

    WorldDef ||--o{ RoadDef : "roads"

reads "one `WorldDef` has zero or more `RoadDef`, through its field `roads`". The two ends of a
line give how many:

| Mark | Meaning |
| --- | --- |
| `\|\|` | exactly one |
| `o\|` or `\|o` | zero or one |
| `o{` or `}o` | zero or more |
| `\|{` or `}\|` | one or more |

The label on a line is the field (or the function) that makes the link.

**Attributes in a diagram** are written `type name`, with an optional note in quotes. The type
is shortened to one word so that the diagram stays readable: `string_list` stands for
`string[]`, `number_list` for `number[]`, `pair`, `triple` and `quad` for tuples of two, three
and four numbers (a `pair` is usually a point `[x, z]`), `pair_list` for a list of points,
`WorldId_list` for a list of world ids and `WorldId_set` for a set of them. `PK` marks the id
other things key on, `FK` a field that holds the id of another entity. A diagram shows the
important fields; the tables under it give the exact TypeScript type and every field.

**Names.** Types, fields, constants, functions and events are spelled exactly as in the code.
Where the code declares an object shape inline, without a name of its own (the `site` and
`owner` blocks of the content, for example), the diagram has to call it something. Those names
are marked "diagram name", in the table or in the line under the diagram, and do not exist in
the code.

**Tables.** Each entity's table is headed by the file that defines its type. A field marked
"optional" may be left out; its default is in the comment beside it in the code.

**Numbers.** Tuning values change often, so this document names the constant and its file
instead of quoting a value. Structural facts (thirteen worlds, three quality tiers) are stated.

**The two ships.** Two ships carry the rover between worlds, and this document calls them what
the interface calls them: the Moon lander (in the code: `'lander'`, built under
`src/world/rocket/`) and the Mars ship (in the code: `'liner'`, built under `src/world/liner/`).
Older names in the code still say "rocket" for the lander and its pad (`ROCKET`, the events
`'rocket:stage'` and `'rocket:pad'`, the storage key `zemanister.rocket.v1`); they are spelled
here as the code spells them.

**Conventions of the code** (from the headers of `src/types.ts` and `src/contract/ground.ts`):
units are metres, seconds and radians; `+Y` is up and the ground is the XZ plane; "north" is
`-Z`; positions on the ground are written `[x, z]`, in the coordinates of the one scene.
Directions come in two forms. A **heading** (the rover, a spawn) is a rotation about `+Y` in
radians: heading 0 faces north and a positive heading turns left. A **bearing** (things in the
data: a ramp, a body in the sky) is degrees clockwise from north.

---

## 1. The content model

Everything personal is in one file, `src/content.ts`. It exports one constant, `CONTENT`, of
type `PortfolioContent`. Three things are generated from it: the 3D world, the HUD (the
readouts and buttons laid over the 3D view) and the "page view" (the same portfolio written
out as an ordinary web page). The game hands the content to every system as `ctx.content` (see
[the runtime model](#3-the-runtime-model)); the interface also imports `CONTENT` directly,
because the page view must work where the 3D world cannot start (`showUnsupported` in
`src/ui/index.ts` builds it without a game).

Two words used throughout: a **place** (in the code, a zone) is a named disc of ground on a
world with something built on it; a world's **landing place** is the place whose pad a ship
stands on (the Moon lander on the home world, the Mars ship on every other).

This section describes the shape of the content only. The values are the owner's and are not
reproduced here.

### 1.1 Diagram: the portfolio content

The content as one tree: the root, its lists, the "Now" page and the per-world chapters.

```mermaid
erDiagram
    PortfolioContent ||--|| SiteBlock : "site"
    PortfolioContent ||--|| OwnerBlock : "owner"
    PortfolioContent ||--o{ Project : "projects"
    PortfolioContent ||--o{ SkillGroup : "skills"
    PortfolioContent ||--o{ ExperienceItem : "experience"
    PortfolioContent ||--o{ ContactLink : "contact"
    PortfolioContent ||--|| NowContent : "now"
    PortfolioContent ||--|{ Chapter : "chapters, one per WorldId"
    PortfolioContent ||--|| CollegeContent : "college"
    Project ||--o{ LinkItem : "links"
    Project ||--|{ ProjectMilestone : "milestones"
    NowContent ||--o{ NowCard : "cards"
    NowContent ||--o| LinkItem : "link"
    Chapter ||--o{ ChapterCard : "cards"
    ChapterCard ||--o| LinkItem : "link"

    SiteBlock {
        string title
        string description
        string worldName
    }
    OwnerBlock {
        string name
        string initials
        string role
        string tagline
        string location
        string status
        string_list bio
    }
    Project {
        string id PK
        string title
        string kicker
        string summary
        string year
        string_list tags
        string accent "hex colour"
    }
    ProjectMilestone {
        string date
        string label
        string resumeLabel "optional"
    }
    SkillGroup {
        string title
        string_list items
        string example "optional"
    }
    ExperienceItem {
        string period
        string title
        string org
        string note
    }
    ContactLink {
        string id PK
        string label
        string handle
        string href
        ContactIcon icon
    }
    LinkItem {
        string label
        string href
    }
    NowContent {
        string headline
        string summary
        string updated
        string center
        boolean placeholder
    }
    NowCard {
        string kicker
        string title
        string body
    }
    Chapter {
        string title
        string intro
        boolean placeholder
    }
    ChapterCard {
        string title
        string body
    }
```

### 1.2 Diagram: the college application

The `college` block: a welcome and six sections, each a list with its own placeholder flag.

```mermaid
erDiagram
    CollegeContent ||--|| WelcomeBlock : "welcome"
    CollegeContent ||--|{ EntrySection : "why, achievements, teams, milestones"
    CollegeContent ||--|| NoteSection : "notes"
    CollegeContent ||--|| TrackSection : "tracks"
    EntrySection ||--o{ Entry : "items"
    NoteSection ||--o{ NoteItem : "items"
    TrackSection ||--o{ TrackItem : "items"
    Entry ||--o| LinkItem : "link"
    TrackItem ||--o| LinkItem : "link"

    CollegeContent {
        string programme
    }
    WelcomeBlock {
        string title
        string body
        boolean placeholder
    }
    EntrySection {
        boolean placeholder
    }
    NoteSection {
        boolean placeholder
    }
    TrackSection {
        boolean placeholder
    }
    Entry {
        string title
        string body
        string when "optional"
    }
    NoteItem {
        string from
        string body
    }
    TrackItem {
        string title
        string by
    }
    LinkItem {
        string label
        string href
    }
```

`EntrySection`, `NoteSection` and `TrackSection` are diagram names for the one generic type
`Section<T>` with `T` set to `Entry`, to `{ from, body }` and to `{ title, by, link? }`.

### 1.3 Entities

All of the types in this section are defined in `src/content.ts`.

**`PortfolioContent`** (the root; the constant `CONTENT`)

| Field | Type | Meaning |
| --- | --- | --- |
| `site` | inline object | The site's own words: see `site` below. |
| `owner` | inline object | Who the portfolio is about: see `owner` below. |
| `projects` | `Project[]` | The projects. |
| `skills` | `SkillGroup[]` | Skills, in titled groups. |
| `experience` | `ExperienceItem[]` | Work and other experience, one entry per period. |
| `contact` | `ContactLink[]` | Ways to reach the owner. |
| `now` | `NowContent` | What has the owner's time right now. In the world it is the black hole; it also heads the page view. |
| `chapters` | `Record<WorldId, Chapter>` | One chapter about the owner per world, read at that world's landing place. Keyed by world id, so there are exactly thirteen. |
| `college` | `CollegeContent` | What an admissions reader is shown. |

**`site`** (diagram name `SiteBlock`)

| Field | Type | Meaning |
| --- | --- | --- |
| `title` | `string` | The page title. |
| `description` | `string` | The page description. |
| `worldName` | `string` | The name of the place itself, used in the intro and the HUD. |

**`owner`** (diagram name `OwnerBlock`)

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | `string` | The owner's name. |
| `initials` | `string` | Short form, for badges and flags. |
| `role` | `string` | One line on what the owner does. |
| `tagline` | `string` | One sentence under the name. |
| `location` | `string` | Where the owner is based. |
| `status` | `string` | What the owner is doing at present. |
| `bio` | `string[]` | Paragraphs of biography. |

**`Project`**

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable id. Ceres remembers which projects were switched on by this id (see [section 4](#4-what-is-saved-in-the-browser)). |
| `title` | `string` | The project's name. |
| `kicker` | `string` | One short line above the title, such as the kind of work. |
| `summary` | `string` | What it is. |
| `year` | `string` | Confirmed role period or estimated month range of the listed work phases. |
| `milestones` | `ProjectMilestone[]` | Dated work, earliest first. Each entry has an ISO date, a label and an optional short résumé label. |
| `tags` | `string[]` | Short labels. |
| `links` | `LinkItem[]` | Links out. The first is the primary one, opened with the interact key (the control that uses whatever the rover has driven up to). |
| `accent` | `string` | Hex colour of the project's billboard and beacon. |

**`SkillGroup`**

| Field | Type | Meaning |
| --- | --- | --- |
| `title` | `string` | Name of the group. |
| `items` | `string[]` | The skills in it. |
| `example` | `string`, optional | How the skills are used in projects, shown on the Crystal Field card and in page view. |

**`ExperienceItem`**

| Field | Type | Meaning |
| --- | --- | --- |
| `period` | `string` | When, as written. |
| `title` | `string` | The role or the activity. |
| `org` | `string` | Where. |
| `note` | `string` | One or two sentences. |

There is no separate list for hobbies or sport: the moon's activity places find their line by
searching the `experience` entries for a word (see [1.6](#16-who-reads-each-part)). The words
of the activities themselves (a title such as the name of a challenge, the unit of a score)
are not content either: they are world data, in `ActivityDef`
([2.3](#23-the-world-its-places-and-its-challenges)).

**`ContactLink`** and **`ContactIcon`**

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable id. |
| `label` | `string` | Name of the channel. |
| `handle` | `string` | The address or user name as shown. |
| `href` | `string` | The link itself. |
| `icon` | `ContactIcon` | One of `'mail'`, `'github'`, `'linkedin'`, `'x'`, `'web'`, `'resume'`. |

**`LinkItem`**

| Field | Type | Meaning |
| --- | --- | --- |
| `label` | `string` | Text of the link. |
| `href` | `string` | Where it goes. |

**`NowContent`**

| Field | Type | Meaning |
| --- | --- | --- |
| `headline` | `string` | A few words on what the owner is doing. Also the black hole's line in the world picker. |
| `summary` | `string` | One or two sentences under it. |
| `updated` | `string` | Printed after "as of", as written. Empty: no "as of" line is shown anywhere. |
| `cards` | `{ kicker: string; title: string; body: string }[]` | The panels (diagram name `NowCard`). |
| `center` | `string` | One line shown when the rover falls into the hole. |
| `link` | `LinkItem \| null` | The one link out; it is attached to the last card. |
| `placeholder` | `boolean` | True while this is a stand-in: see [1.4](#14-the-placeholder-mechanism). |

**`Chapter`**

| Field | Type | Meaning |
| --- | --- | --- |
| `title` | `string` | A word or two. Shown on the chapter's first card, in the page view and in the world picker. |
| `intro` | `string` | One or two sentences that open the chapter. |
| `cards` | `{ title: string; body: string; link?: LinkItem }[]` | Short cards (diagram name `ChapterCard`). |
| `placeholder` | `boolean` | True until the owner has written it. |

The black hole's chapter (`chapters.blackhole`) holds only a title: its body is `now`
(`src/contract/words.ts`, "chapters").

**`CollegeContent`**

| Field | Type | Meaning |
| --- | --- | --- |
| `programme` | `string` | What is applied for, worded to follow "applying for". |
| `welcome` | `{ title: string; body: string; placeholder: boolean }` | Shown once to a reader who arrives by the college link (diagram name `WelcomeBlock`). |
| `why` | `Section<Entry>` | Why this subject. |
| `achievements` | `Section<Entry>` | The hall of achievements. |
| `teams` | `Section<Entry>` | Teams and leadership. |
| `milestones` | `Section<Entry>` | Early-life milestones, in order. |
| `notes` | `Section<{ from: string; body: string }>` | Notes from other people, each signed. |
| `tracks` | `Section<{ title: string; by: string; link?: LinkItem }>` | Favourite tracks as titles and names, with an optional link. |

**`Section<T>`**

| Field | Type | Meaning |
| --- | --- | --- |
| `placeholder` | `boolean` | True while the list holds stand-in text. |
| `items` | `T[]` | The entries. |

**`Entry`**

| Field | Type | Meaning |
| --- | --- | --- |
| `title` | `string` | Heading. |
| `body` | `string` | A paragraph. |
| `when` | `string`, optional | A date as written. |
| `link` | `LinkItem`, optional | A link out. |

### 1.4 The placeholder mechanism

The content file never invents anything about the owner. A part the owner has not written yet
holds neutral stand-in text (or, as the comment on `CollegeContent` allows, text drafted only
from what the file already says) and carries a flag, and everything that shows it marks it.

**The flags.** The types declare nine, all booleans named `placeholder`:

| Flag | On |
| --- | --- |
| `Chapter.placeholder` | each of the thirteen chapters |
| `NowContent.placeholder` | the Now page |
| `CollegeContent.welcome.placeholder` | the college welcome |
| `Section.placeholder` | each of the six college sections (`why`, `achievements`, `teams`, `milestones`, `notes`, `tracks`) |

**The stand-in.** `unwritten(title, prompt)` in `src/content.ts` builds a chapter that is still
to be written: a title, one neutral sentence, one card that says what is to come, and
`placeholder: true`.

**The mark.** `PLACEHOLDER_LABEL` in `src/contract/words.ts` is the one word that marks a
placeholder wherever it shows. The agreement, written at the head of the "chapters" block of
that file:

- on a card, the label leads the card's `kicker`, the small line above its title
  (`chapterCards` and `nowCards` do this through the local helper `marked`);
- in the page view and the world picker, the label is printed as a tag (`placeholderTag` in
  `src/ui/page.ts` and `src/ui/college.ts`; `chapterLine` in `src/ui/zone-info.ts` returns it
  as `tag`);
- on a board in the world, the board carries the label as a tag and is drawn as a draft
  (`src/world/dress/boards.ts`).

The places that show college sections follow the same rule by themselves:
`src/worlds/ceres/pack/exhibits.ts`, `src/worlds/mercury/pack/trail.ts`,
`src/worlds/saturn/pack/notes.ts` and `src/worlds/jupiter/pack/radio.ts` each lead their cards'
kickers with `PLACEHOLDER_LABEL` when their section's flag is set. The black hole does the same
for `now.placeholder` (`src/worlds/blackhole/pack/port.ts`, `src/worlds/blackhole/pack/hole.ts`,
`src/worlds/blackhole/pack/finale.ts` and `src/worlds/blackhole/pack/tesseract/windows.ts`).

The flags also decide what is **counted**. The reader's checklist
([2.16](#216-feature-contracts-entities)) lists a group whose section is a placeholder, marks
it with the same label (`src/ui/checklist.ts`, `src/worlds/ceres/pack/checklist.ts`) and leaves
its items out of the count.

### 1.5 From content to cards

A world's code never writes a word about the owner. It asks two pure functions in
`src/contract/words.ts` for cards and shows every card it is given.

How content becomes what a place shows: the two functions and the card type.

```mermaid
erDiagram
    Chapter ||--|{ CardData : "chapterCards(content, world)"
    NowContent ||--o{ CardData : "nowCards(content)"
    Interactable ||--o| CardData : "card"
    CardData ||--o{ CardFact : "facts"
    CardData ||--o{ CardLink : "links"

    CardData {
        string kicker "optional, carries the placeholder label"
        string title
        string body "optional"
        string_list tags "optional"
        string accent "optional hex colour"
    }
    CardFact {
        string label
        string value
    }
    CardLink {
        string label
        string href
    }
```

**`CardData`** (`src/types.ts`)

| Field | Type | Meaning |
| --- | --- | --- |
| `kicker` | `string`, optional | Small line above the title. |
| `title` | `string` | The heading. |
| `body` | `string`, optional | The text. |
| `facts` | `{ label: string; value: string }[]`, optional | Short labelled facts under the body (diagram name `CardFact`). |
| `tags` | `string[]`, optional | Short labels. |
| `links` | `{ label: string; href: string }[]`, optional | Links; the first is the primary action (diagram name `CardLink`). |
| `accent` | `string`, optional | Hex accent colour. |

**The functions** (`src/contract/words.ts`)

| Function | Returns | What it does |
| --- | --- | --- |
| `chapterOf(content, world)` | `Chapter` | One world's chapter. |
| `chapterCards(content, world)` | `CardData[]` | First a card for the chapter itself (its title and intro), then one per card of the chapter, each with its link if it has one. A new array of new objects on every call. |
| `nowCards(content)` | `CardData[]` | `content.now.cards` in order; the last one carries `now.link`. |
| `copyText(text, content)` | `string` | Resolves a `Copy`. |

**`Copy`** (`src/contract/words.ts`) is `string | ((content: PortfolioContent) => string)`: text
that may be computed from the content so that it stays true when the content changes. A zone's
`blurb` and a world's `tagline` are `Copy` (see [the world model](#2-the-world-model)).

### 1.6 Who reads each part

"In the world" lists the code that builds something from the part; "in the interface" lists
the DOM side.

| Part of the content | In the world | In the interface |
| --- | --- | --- |
| `site.title`, `site.description` | none | `src/ui/index.ts` sets the document title and the description meta tag; `src/ui/page.ts` prints the description; `src/ui/photo.ts` uses the title when a picture is shared |
| `site.worldName` | `src/world/zones/landing.ts` and `src/world/zones/landing/gate.ts` (the landing pad's sign and card), `src/world/mars/base.ts` (the flag and the postcard), `src/worlds/blackhole/pack/finale.ts`, and the tesseract's message puzzle, whose one word it is (`src/worlds/blackhole/pack/tesseract/message.ts`, `src/worlds/blackhole/pack/tesseract/message/code.ts`) | `src/ui/start.ts`, `src/ui/index.ts`, `src/ui/map-dialog.ts`, `src/ui/passport.ts`, `src/ui/college.ts`, `src/ui/photo.ts`, `src/ui/page.ts` |
| `owner` | `src/world/zones/landing.ts` and `src/world/zones/landing/gate.ts`, `src/world/zones/about.ts` and `src/world/zones/about/dressing.ts`, `src/world/zones/contact.ts`, flags with the initials in `src/world/zones/playground.ts`, `src/world/zones/lake.ts` and `src/world/mars/dunes/camp.ts`, `src/world/zones/gym.ts`, `src/world/mars/base.ts` (the emblem on the flag, and the name and status on the postcard), `src/worlds/blackhole/pack/finale.ts`, `src/worlds/blackhole/pack/tesseract/message.ts` (the name and the tagline on the card shown once the word is spelled), and the `about` zone's blurb in `src/worlds/moon/places.ts` | `src/ui/start.ts`, `src/ui/hud.ts`, `src/ui/college.ts`, `src/ui/photo.ts`, `src/ui/page.ts` |
| `projects` | `src/world/zones/projects.ts` (one bay per project, at most `MAX_BAYS`; the bay of the project that is this site itself, found by `WORKSHOP.project`, offers a quick trip to the workshop on Ceres), `src/worlds/ceres/pack/yard.ts` (one stand per project, at most its own `MOST`), `src/worlds/ceres/pack/workshop/words.ts` (the card of that same project on the workshop's gate board), `src/worlds/blackhole/pack/tesseract/windows.ts`, the `projects` zone's blurb in `src/worlds/moon/places.ts`; `src/world/zones/bughunt/plan.ts` reads the count to place its bugs; `checklistOf` in `src/contract/checklist.ts` makes one checklist item per project | `src/ui/page.ts` |
| `skills` | `src/world/zones/skills.ts` (one formation per group, at most `MAX_FORMATIONS`), `src/worlds/blackhole/pack/tesseract/windows.ts`, the `skills` zone's blurb | `src/ui/page.ts` |
| `experience` | `src/world/zones/about.ts` with `src/world/zones/about/timeline.ts` (one marker per entry, oldest first), `src/world/zones/stadium.ts`, `src/world/zones/lake.ts` and `src/world/zones/gym.ts` (each looks for an entry that mentions its sport and shows it on a card), `src/worlds/blackhole/pack/tesseract/windows.ts` | `src/ui/page.ts` |
| `contact` | `src/world/zones/contact.ts` (one station per link, at most `MAX_STATIONS`), `src/world/zones/about.ts`, the `contact` zone's blurb; `src/world/zones/bughunt/plan.ts` reads the count | `src/ui/page.ts` |
| `now` | the black hole: `src/worlds/blackhole/pack/port.ts` (gate sign and panels), `src/worlds/blackhole/pack/hole.ts` (the `center` line), `src/worlds/blackhole/pack/finale.ts`, `src/worlds/blackhole/pack/tesseract/windows.ts`; `src/world/dress/boards.ts`; the world's `tagline` in `src/worlds/blackhole/words.ts` and its zone's blurb in `src/worlds/blackhole/places.ts` | the Now block that heads `src/ui/page.ts` |
| `chapters` | `src/world/dress/boards.ts` (the chapter boards at a world's landing place, from `chapterCards`), `src/worlds/blackhole/pack/tesseract/windows.ts`; the black hole's `src/worlds/blackhole/pack/port.ts`, `src/worlds/blackhole/pack/hole.ts` and `src/worlds/blackhole/pack/finale.ts` read the title of `chapters.blackhole`; `checklistOf` in `src/contract/checklist.ts` makes the checklist's first group from the chapter of `CHECKLIST_WORLD` | `src/ui/page.ts` (each world's chapter), the world picker (`src/ui/worlds.ts`) through `chapterLine` in `src/ui/zone-info.ts` |
| `college.programme`, `college.welcome` | `src/worlds/ceres/pack/exhibits.ts` (the "Applying for" sign) | `src/ui/college.ts` (the welcome dialog and the Application block of the page view) |
| `college.why`, `college.achievements`, `college.teams` | `src/worlds/ceres/pack/exhibits.ts` (one exhibit per section, with at most its own `MOST` boards); `checklistOf` in `src/contract/checklist.ts` makes one checklist group per section | `src/ui/college.ts`; the checklist's list in the page view (`src/ui/checklist.ts`, from the keeper in `src/core/checklist.ts`) |
| `college.milestones` | `src/worlds/mercury/pack/trail.ts` (the memory trail) | only as a count: `furtherOut` in `src/core/checklist.ts` reports how many were read, and `src/ui/checklist.ts` says so once the checklist is complete |
| `college.notes` | `src/worlds/saturn/pack/notes.ts` (notes collected on the rings) | only as a count, in the same line |
| `college.tracks` | `src/worlds/jupiter/pack/radio.ts` (stations of the storm radio; `radioStations` in `src/worlds/jupiter/pack/radio-store.ts` takes at most `MAX_STATIONS`) | only as a count, in the same line |

Three of the college sections also have progress kept in the browser (which milestones were
read, which notes collected, which stations tuned in), and so has the reader's checklist (which
cards of the application were seen): see [section 4](#4-what-is-saved-in-the-browser).

Two review aids also read the content to fill sample cards: `src/world/props-gallery.ts` and
the deck it adds from `src/world/dress/gallery.ts`. Both exist only with the URL parameter
`gallery`; a visitor never sees them.

### Where to look

- `src/content.ts`: every content type and the constant `CONTENT`.
- `src/contract/words.ts`: `Copy`, `copyText`, `PLACEHOLDER_LABEL`, `chapterOf`, `chapterCards`, `nowCards`.
- `src/contract/checklist.ts`: `checklistOf`, which turns the application into the checklist's groups and items.
- `src/types.ts`: `CardData`.
- `src/world/dress/boards.ts`: the chapter boards every world stands at its landing place.
- `src/ui/page.ts`, `src/ui/college.ts`, `src/ui/zone-info.ts`: the written side.

---

## 2. The world model

A world has two halves, kept apart on purpose (`src/contract/world.ts`, `src/worlds/index.ts`):

- **Data**, always loaded: a `WorldDef`, a plain object in `src/worlds/<id>/def.ts`, importable
  without WebGL. It holds everything other code needs to know about a world before that
  world's own code exists: the map can draw it, the records can list its challenges, the
  picker can name it.
- **Code**, loaded on arrival: a `WorldPack`, the default export of `src/worlds/<id>/pack.ts`,
  fetched by dynamic import the first time the visitor goes there. Only the home world's pack
  is imported statically (`src/main.ts`).

The types of the data are the **contracts** in `src/contract/`. There are two kinds. The first
is one file per subsystem of a world (`ground`, `sky`, `sound`, `feel`, `words`, `life`,
`stream`, `edge` and `lean`, with `world` and `ids` above them), each owned by the subsystem
that reads it: sections 2.2 to 2.14, and [3.6](#36-rover-input-camera-and-interaction) for the
two that bend the picture. The second is one file per feature that several modules must agree on
before any of them exists (the two ships, open space, the wormhole, ghosts, the rover's outfit,
the ring, the seat, the Grand Tour, meteor showers, the reader's checklist, the score, planting,
the workshop, the frame budget): sections [2.15](#215-diagram-the-contracts-of-the-features)
and [2.16](#216-feature-contracts-entities). `src/types.ts` and `src/config.ts` re-export most
of them.

### 2.1 Identifiers

The model hangs on two closed sets of ids, both in `src/contract/ids.ts`:

| Name | What it is |
| --- | --- |
| `WORLD_IDS` | The thirteen world ids as a tuple, in display order (outward from the sun, the Wheel beside the Earth and the Moon, the black hole last): `mercury`, `venus`, `earth`, `moon`, `wheel`, `mars`, `ceres`, `jupiter`, `saturn`, `uranus`, `neptune`, `pluto`, `blackhole`. |
| `WorldId` | The union of those thirteen strings. |
| `HOME_WORLD` | `'moon'`: where every visit starts, the one world built at boot. |
| `ZONE_IDS` | Every place (zone) on every world, as a tuple of twenty-seven ids: the moon's twelve, Mars's four, and one landing place for each of the other eleven worlds (the Wheel's, `roundhouse`, is the last). |
| `ZoneId` | The union of those strings. |
| `isWorldId(value)`, `isZoneId(value)` | Type guards for ids read from storage or a URL. |

Two more closed sets belong to travel (`src/contract/ship.ts`): `ShipId` is `'liner' | 'lander'`
(the Mars ship and the Moon lander), and `FlightWay` is `'ship' | 'rover'` (a trip in a ship, or
the rover flying itself).

Ids are global. The header of `src/contract/ids.ts` says why: `zoneById`, the map's caches,
element ids in the interface and the records store all key on the bare id, so no two worlds
may share the id of a zone, an activity, a road, a landform, a basin or a deck. `checkWorlds`
in `src/worlds/check.ts` reports a duplicate.

Other ids are plain strings with a naming convention rather than a closed type:

| Id of | Form | Where the convention is written |
| --- | --- | --- |
| an activity | `'<place or world>.<name>'`, for example `circuit.lap` or `neptune.dash` | the `ACTIVITIES` lists in `src/worlds/<id>/places.ts` (`MARS_ACTIVITIES` for Mars) |
| a site (a place as the loader builds it) | a zone's id, or a name unique across worlds for a place that is no zone, such as `'mars:colony'` (`COLONY.id` in `src/world/mars/colony.ts`) or `'ceres:workshop'` (`WORKSHOP.site`) | `SiteDef.id` in `src/contract/stream.ts` |
| an installed system | unique across worlds, prefixed with the world's id (`'venus:lake'`); the moon's places are `'zone:<zone id>'`; the game's own systems have bare names (`'flight'`, `'ghosts'`, `'tour'`) | `WorldHost.install` in `src/types.ts`, `src/worlds/moon/pack.ts`, `src/main.ts` |
| a stream layer | unique across worlds, prefixed with the world's id (`'venus:ember-trees'`) | `StreamLayer.id` in `src/contract/stream.ts` |
| an interactable | any unique string; registering one twice replaces the first with a warning. The pads aboard a ship are `'flight:helm'`, `'flight:berth'` and `'flight:watch'`, the launch plate is `'flight:plate'` (`PLATE_ID`), the offer of a seed is `'mark:offer'` | `Interactions.add` in `src/core/interactions.ts`, `src/world/flight/index.ts`, `src/world/flight/solo/plate.ts`, `src/world/mark.ts` |
| a planted thing | `'<world id>:<the second it was planted>'` | `Mark.id` in `src/contract/mark.ts` |
| a checklist item | its key is `'<group>:<index>'`; its mark (what is stored) is `'<group>:<index, or the project's id>:<hash of its words>'` | `ChecklistItem` in `src/contract/checklist.ts` |
| a stored value | `zemanister.<what>.v1` (two older keys carry no version: `zemanister.quality`, `zemanister.muted`; the kept runs of the ghosts share the prefix `zemanister.ghost.v1.` followed by an activity id) | [section 4](#4-what-is-saved-in-the-browser) |

### 2.2 Diagram: a world and its parts

One world definition and everything it holds or points to.

```mermaid
erDiagram
    WorldDef ||--|{ ZoneDef : "zones"
    WorldDef ||--o{ RoadDef : "roads"
    WorldDef ||--o{ ClearStrip : "clear"
    WorldDef ||--|| PadDef : "pad"
    WorldDef ||--o{ ActivityDef : "activities"
    WorldDef ||--o| MapHints : "map"
    WorldDef ||--o| ViewHints : "view"
    WorldDef ||--|| GroundDef : "spread into the def"
    WorldDef ||--|| WorldSkyDef : "sky"
    WorldDef ||--|| WorldSoundDef : "sound"
    WorldDef ||--|| WorldFeel : "feel"
    WorldDef ||--|| WorldWords : "words"
    WorldDef ||--|| WorldLifeDef : "life"
    WorldDef ||--o| WorldPack : "its code, loaded on arrival"
    WorldDef ||--|| Chapter : "content.chapters by world id"
    ZoneDef ||--|| SpawnDef : "spawn"
    ZoneDef ||--o{ ActivityDef : "zone"
    WorldWords ||--|| WorldGlyph : "glyph"

    WorldDef {
        WorldId id PK
        string name
        pair center
        number radius
        number recallRadius
        number gravity
        number seed
        ZoneId home FK
        ZoneId port FK
        boolean open "optional"
    }
    ZoneDef {
        ZoneId id PK
        WorldId world FK
        string name
        string subtitle
        string kind "portfolio, activity or port"
        pair center
        number radius
        string color
        Copy blurb
    }
    SpawnDef {
        number x
        number z
        number heading
    }
    PadDef {
        number x
        number z
    }
    RoadDef {
        string id PK
        pair_list points
        number width
        boolean closed "optional"
    }
    ClearStrip {
        string id PK
        pair from
        pair to
        number halfWidth
    }
    ActivityDef {
        string id PK
        ZoneId zone FK
        string title
        string kind "time or score"
        number_list medals "optional: gold, silver, bronze"
        boolean roaming "optional"
        number limit "optional"
        GhostSpec ghost "optional"
    }
```

`WorldDef` is not one interface: it is `WorldCore & GroundDef`. The ground block is spread into
the definition rather than nested, so its members are read as `world.surface`,
`world.landforms`, `world.fallY` and so on; `world.ground` is the palette. Two narrower
aliases exist for a world whose kind of ground is known: `FieldWorldDef`
(`WorldCore & FieldGroundDef`) and `PlatformWorldDef` (`WorldCore & PlatformGroundDef`). The
one world whose ground is `'custom'`, the Wheel, has no alias: its definition is typed
`WorldCore & GroundCommon & CustomGround` where it is written (`src/worlds/wheel/def.ts`).

### 2.3 The world, its places and its challenges

**`WorldCore`** (`src/contract/world.ts`): what every world has, whatever its ground

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `WorldId` | The world's id. |
| `name` | `string` | Display name, with its article where it has one. |
| `center` | `readonly [number, number]` | Centre in scene coordinates `[x, z]`, taken from `CENTERS` in `src/worlds/layout.ts`. |
| `radius` | `number` | How far from the centre the rover may go. |
| `recallRadius` | `number` | Past this distance the rover is recalled, that is, put back on safe ground. (A world that ends in its own curve carries the rover round to its far side instead: `src/contract/edge.ts`. So does the ring, from one end of its strip to the other: `src/contract/ring.ts`.) |
| `gravity` | `number` | m/s², negative. Bodies get it through a per-body gravity scale. |
| `seed` | `number` | Seed of the terrain and of everything laid out from it. Unique per world. |
| `zones` | `readonly ZoneDef[]` | Its places. |
| `roads` | `readonly RoadDef[]` | Packed tracks. On a world of decks (one whose ground is built platforms with nothing under them) they are strips of deck. |
| `clear` | `readonly ClearStrip[]` | Ground that must stay bare. |
| `pad` | `PadDef` | Where a ship stands: the Moon lander on the home world, the Mars ship on every other. |
| `activities` | `readonly ActivityDef[]` | Every challenge of its places. Registered at boot, so records and medals show for a world whose code is not loaded. |
| `home` | `ZoneId` | The zone a lost rover is sent to when no other is nearer, and where a quick trip (fast travel from the map) arrives. |
| `port` | `ZoneId` | The zone the pad lies in: the world's landing place. The chapter read there is `content.chapters[id]`. |
| `open` | `boolean`, optional | On the map from the first visit and reachable by quick trip before the visitor has landed there: `ctx.worlds.unlocked(id)` is true from the start. |
| `map` | `MapHints`, optional | Hints for the map. |
| `view` | `ViewHints`, optional | Hints for the camera. |
| `sky` | `WorldSkyDef` | The sky block ([2.7](#27-sky-entities)). |
| `sound` | `WorldSoundDef` | The sound block ([2.8](#28-sound-entities)). |
| `feel` | `WorldFeel` | How the rover drives here ([2.9](#29-feel-words-and-life)). |
| `words` | `WorldWords` | What the interface says and draws for it ([2.9](#29-feel-words-and-life)). |
| `life` | `WorldLifeDef` | Who lives here and what grows here ([2.9](#29-feel-words-and-life)). |

**`ZoneDef`** (`src/contract/world.ts`): a place

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `ZoneId` | The place's id. |
| `world` | `WorldId` | The world it stands on. |
| `name` | `string` | Place name shown in the world and on the HUD. |
| `subtitle` | `string` | What the place holds. |
| `kind` | `'portfolio' \| 'activity' \| 'port'` | `'portfolio'`: shows the owner's work. `'activity'`: a place to play at. `'port'`: where the pad is and a ship stands. |
| `center` | `readonly [number, number]` | Centre on the ground plane, `[x, z]`. |
| `radius` | `number` | Radius of the flattened, buildable disc. The disc is level at `y = 0` on every world. |
| `spawn` | `SpawnDef` | Where the rover is placed when teleported or respawned here. |
| `color` | `string` | Signature colour of the zone's beacons, signage and minimap dot. |
| `blurb` | `Copy` | One line on what the place holds, for the map, screen readers and the page view. |
| `short` | `string`, optional | One word for small map labels. |
| `chime` | `readonly number[]`, optional | Its arrival chime as scale degrees, only where the derived one will not do (`zoneChime` in `src/contract/sound.ts`). |

**`SpawnDef`** (`src/contract/world.ts`)

| Field | Type | Meaning |
| --- | --- | --- |
| `x`, `z` | `number` | Where the rover is put, on the ground. |
| `heading` | `number` | Which way it faces, radians; 0 faces north (`-Z`). |

**`PadDef`** (`src/contract/world.ts`)

| Field | Type | Meaning |
| --- | --- | --- |
| `x`, `z` | `number` | Centre of the round pad a ship stands on, at `y = 0`, inside the port's disc. |

The comment on `PadDef` is the agreement between the flight (which owns the two ships and
stands one of them here) and every port (which builds round it): the pad's radius is
`ROCKET.padRadius`, the boarding ramp or lift comes down on the south side, and there is solid
ground for `ROCKET.apron` all round. Two more things are measured from the pad and are not
part of `PadDef`: the launch plate from which the rover flies itself lies `SPACE.plate.z` south
of the pad's centre (`src/contract/space.ts`, `src/world/flight/solo/plate.ts`), and the Grand
Tour's ring of lights lies on the landing lane by the port's spawn (`TOUR.dial` in
`src/contract/tour.ts`, `tourMark` in `src/core/tour/route.ts`). `checkWorlds` holds both to
each world's port.

**`MapHints`** (`src/contract/world.ts`)

| Field | Type | Meaning |
| --- | --- | --- |
| `extent` | `number`, optional | Metres from the centre to the edge of the whole-world map. |
| `viewRadius` | `number`, optional | Metres from the rover to the edge of the minimap. |
| `body` | `{ kind: 'planet' \| 'hole'; radius: number; color: string }`, optional | What stands in the middle of the world and is no ground (Saturn's globe, the hole). |
| `backdrop` | `readonly string[]`, optional | Stripes behind a world of decks, top to bottom. |

**`ViewHints`** (`src/contract/world.ts`)

| Field | Type | Meaning |
| --- | --- | --- |
| `far` | `number`, optional | Far plane while on this world. Default `CONFIG.camera.far`. |
| `featureBearing` | `number`, optional | Bearing the start-screen and establishing views keep in shot. Default `HOME_PLANET.bearing`. |
| `lean` | `number`, optional | Degrees the chase camera's resting view turns towards the world's centre while the rover drives across the direction to it. (A camera hint. It is not the lean of the picture described in [3.6](#36-rover-input-camera-and-interaction), which a pack claims in code.) |
| `pitch` | `number`, optional | Degrees above level the chase view rests at on this world, in place of the rig's own. The Wheel gives one: its land climbs into the upper picture. |
| `up` | `number`, optional | Degrees the visitor may raise the look above the rover by lowering the view past its floor. Default 0: the view stops at its floor. The Wheel gives one, so that the land overhead can be looked at. |

**`ActivityDef`** (`src/types.ts`): a timed or scored challenge that belongs to a place

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | The activity's id. The records are keyed on it. |
| `zone` | `ZoneId` | The place it belongs to. |
| `title` | `string` | Shown on the HUD and in the records list. |
| `kind` | `'time' \| 'score'` | `'time'`: seconds, lower is better. `'score'`: a count, higher is better. |
| `unit` | `string`, optional | Word after a score. |
| `unitOne` | `string`, optional | The same word for a score of exactly 1. |
| `runNoun` | `string`, optional | What one go is called (the HUD says "Last lap" for a chained run). |
| `decimals` | `number`, optional | Decimal places shown for a score. |
| `medals` | `readonly [number, number, number]`, optional | Marks for gold, silver and bronze, in the activity's own unit. |
| `roaming` | `boolean`, optional | Keep running when the rover leaves the zone. Default: the run is cancelled. |
| `limit` | `number`, optional | Seconds a run lasts, for a scored run that its place ends on the clock: the run panel shows the time left. The service ends nothing by it; the place finishes the run. |
| `ghost` | `GhostSpec`, optional | The best run is kept and replayed as a ghost by the game-level ghost system ([3.12](#312-ghosts-the-grand-tour-the-outfit-the-checklist-and-the-marks)). `GhostSpec` is `{ course: number }`: a stamp of the course, raised whenever the course is changed, so that every kept ghost of the old course is dropped. Read from the world's data by id. |

**`Medal`** (`src/types.ts`) is `'gold' | 'silver' | 'bronze'`. `medalFor(def, value)` in
`src/core/activities.ts` gives the medal a value earns: the first mark it equals or beats.

### 2.4 Diagram: the ground

The ground block of a world: what is common to every ground, and the three kinds.

```mermaid
erDiagram
    GroundDef ||--|| GroundCommon : "always"
    GroundDef ||--o| FieldGround : "surface is field"
    GroundDef ||--o| PlatformGround : "surface is platforms"
    GroundDef ||--o| CustomGround : "surface is custom"
    GroundCommon ||--|| GroundPalette : "ground"
    FieldGround ||--|| RimDef : "rim"
    FieldGround ||--|| TerrainPaint : "paint"
    FieldGround ||--o{ BasinDef : "basins"
    FieldGround ||--o{ LandformDef : "landforms"
    FieldGround ||--|| CraterFieldDef : "craters"
    PlatformGround ||--o{ PlatformShape : "shapes"
    PlatformGround ||--o{ RoadHeights : "roadHeights, by road id"
    BasinDef }o--|| ZoneDef : "lies inside a zone disc"
    LandformDef }o--o| RoadDef : "a canyon names its road"
    LandformDef }o--o| TerrainPaint : "tint is a key of paint.tints"
    CraterFieldDef ||--o| FoundingLayout : "founding"
    CraterFieldDef ||--o| FreshKeep : "fresh"
    FreshKeep ||--o{ FreshCrater : "the newest bowls, kept in the browser"
    CustomGround ||--|| GroundProvider : "supplied by the pack"

    GroundCommon {
        string dust
        number fallY
        string recall "zone or last-safe"
    }
    FieldGround {
        string surface "field"
        number cells
        number size
        number rimFadeStart
        number rimEnd
        SurfaceKind openSurface "optional"
    }
    PlatformGround {
        string surface "platforms"
        number thickness
    }
    CustomGround {
        string surface "custom"
    }
    RimDef {
        string kind "wall, curve or shore"
    }
    BasinDef {
        string id PK
        pair center
        number radius
        number floorRadius
        number depth
        number waterLevel
    }
    LandformDef {
        string kind "one of ten kinds"
        string id PK
    }
    PlatformShape {
        string kind "disc or ring"
        string id PK
        pair center
        number y "optional"
        SurfaceKind surface "optional"
        string color "optional"
    }
    CraterFieldDef {
        number count
        number minRadius
        number maxRadius
        number within "optional"
    }
    TerrainPaint {
        number peakHeight
        number seed
        number strata
        string glow "optional"
    }
    FreshKeep {
        number keep
    }
    FreshCrater {
        number x
        number z
        number radius
        number depth
        number rim
    }
```

`GroundDef` is `GroundCommon & (FieldGround | PlatformGround | CustomGround)`: a union
discriminated on `surface`. `RoadHeights`, `FoundingLayout` and `FreshKeep` are diagram names
for inline shapes. `FreshCrater` is in `src/contract/meteors.ts`
([2.16](#216-feature-contracts-entities)) and `GroundProvider` in `src/types.ts`
([2.11](#211-pack-entities)).

### 2.5 Ground entities

All of the types in this subsection are defined in `src/contract/ground.ts`.

**`SurfaceKind`**: what the ground is made of at a point. The terrain only reports it; what a
kind does is each reader's own (the rover lays dust and tracks on it or not, the audio gives
the wheels a sound for it, a pack slows the rover on it or sends it home).

| Value | Meaning |
| --- | --- |
| `'regolith'` | Loose open ground. The default. |
| `'road'` | A packed track. |
| `'pad'` | A zone's level disc. |
| `'sand'` | A beach and its sea bed, or a landform that says so. |
| `'ice'` | A frozen plain or a ring of ice. |
| `'deck'` | A built platform. |
| `'lava'` | Glowing ground that harms (the hazard rule is the pack's, not the terrain's). |
| `'void'` | Nothing to stand on. |

`NO_GROUND` is the height that stands for "no ground here". `terrain.surfaceAt` answers
`'void'` exactly where `heightAt` answers `NO_GROUND`.

**`GroundCommon`**: what every ground has

| Field | Type | Meaning |
| --- | --- | --- |
| `ground` | `GroundPalette` | The colours of the ground. Every world has one, a world of decks too. |
| `dust` | `string` | Colour of the dust the wheels and a ship's exhaust raise. |
| `fallY` | `number` | Below this height the rover has fallen off the world and is recalled. A fixed margin below it, a loose body is fetched home by the physics and a break piece is dropped. |
| `recall` | `'zone' \| 'last-safe'` | Where a recalled rover goes: the spawn of the nearest zone, or where it last stood safely. |

**`GroundPalette`**

| Field | Type | Meaning |
| --- | --- | --- |
| `ground`, `groundDark`, `groundLight` | `string` | The ground's mid, dark and light tones. |
| `crater` | `string` | Crater floors. |
| `road` | `string` | Packed tracks. |
| `rock`, `rockDark` | `string` | Rock tones. |
| `peak` | `string` | Tint of the highest rock. |
| `horizon` | `string` | The sky's colour at the horizon: the far rim fades towards it. |
| `sand`, `bed` | `string`, optional | Dune sand and dry river beds, where a world has them. |

**`FieldGround`**: a heightfield disc (`surface: 'field'`)

| Field | Type | Meaning |
| --- | --- | --- |
| `surface` | `'field'` | The discriminant. |
| `cells` | `number` | Terrain grid: cells along one edge. |
| `size` | `number` | Edge length of the grid in metres. |
| `rimFadeStart`, `rimEnd` | `number` | The rim fades out into nothing between these distances from the centre; nothing is drawn past `rimEnd`. |
| `rim` | `RimDef` | How the world ends. |
| `paint` | `TerrainPaint` | How the ground is painted, besides its palette. |
| `basins` | `readonly BasinDef[]` | Hollows dug into zone discs. |
| `landforms` | `readonly LandformDef[]` | Shapes raised or dug besides the plain, craters, discs and roads. |
| `craters` | `CraterFieldDef` | The crater field. |
| `openSurface` | `SurfaceKind`, optional | What the open ground is where nothing else says. Default `'regolith'`. |

**`RimDef`**: how a field world ends. A union on `kind`.

| `kind` | Fields | Meaning |
| --- | --- | --- |
| `'wall'` | `stature`, `ridges`, `chip`, `table` (all `number`); `saddle: { bearing, halfWidth, shoulder, stature } \| null` | The ground rises into a range just past the drivable radius. The contract notes that no world ends in one today; the terrain still builds it. |
| `'curve'` | `fall: number` | A small planet: the world is drawn falling away past the radius while the ground itself is level there, and the rover is carried round. The whole rule is `src/contract/edge.ts`. |
| `'shore'` | `level`, `coast`, `wander`, `beachRun`, `bedRun`, `depth` (all `number`) | An island: the ground falls to a beach and a level sea bed. The sea itself is a water body the world's pack adds. |

**`TerrainPaint`**

| Field | Type | Meaning |
| --- | --- | --- |
| `peakHeight` | `number` | Height at which the rock of the rim reaches the colour of its peaks. |
| `seed` | `number` | Seed of the albedo patches and the grain. |
| `strata` | `number` | How strongly steep open ground is painted as rock in level layers, 0 to 1. |
| `tints` | `Readonly<Record<string, string>>`, optional | Named colours the landforms paint with. A landform's `tint` is a key of this table. |
| `glow` | `string`, optional | Colour of glowing ground (lava), as emissive paint. |

**`BasinDef`**: a hollow the terrain digs into a zone disc

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | The basin's id (`basinById` in `src/config.ts` finds it on any world). |
| `center` | `readonly [number, number]` | Centre; must lie inside a zone disc. |
| `radius` | `number` | Where the basin meets the level ground of its zone. |
| `floorRadius` | `number` | The floor is level out to this radius, then slopes up to the edge. |
| `depth` | `number` | Depth of the floor below the zone's level ground. |
| `waterLevel` | `number` | Height of the water surface. The terrain only shapes the ground; the zone that owns the basin fills it through `ctx.water`. |

`basinShoreRadius(basin)` gives the distance from a basin's centre to its waterline.

**`LandformDef`**: a closed union of ten kinds. Every kind has `kind` and `id`.

| `kind` | Other fields | What it is |
| --- | --- | --- |
| `'canyon'` | `road: string`, `from`, `to`, `floorWidth`, `depth`, `wallRun`, `mouth` | A canyon whose axis is the centre-line of a road, between two of that road's control points. |
| `'mesa'` | `center`, `topRadius`, `height`, `cliffRun`, `ramp: { bearing, length, width }` | A flat-topped hill with one ramp up. |
| `'dunes'` | `center`, `radius`, `wavelength`, `height` | A field of dunes. |
| `'channel'` | `points`, `floorWidth`, `depth`, `bankRun`, `glow?`, `tint?` | A dry river bed, or a lava flow when `glow` is set (its floor is then `'lava'`). |
| `'volcano'` | `center`, `radius`, `height`, `craterRadius`, `craterDepth`, `floorRadius`, `breach?: { bearing, width }`, `tint?` | A cone with a crater in its top. |
| `'scarp'` | `points`, `height`, `faceRun`, `top`, `backRun`, `ends`, `ramps: { at, width, length }[]` | A line with a steep face on one side and a long back slope. |
| `'bowl'` | `center`, `radius`, `floorRadius`, `depth`, `rings?`, `tint?` | A broad shallow depression with a level floor. |
| `'shade'` | `center`, `bearing`, `blend`, `strength`, `radius?` | Paint only: the ground on one side of a line is darker. |
| `'plain'` | `outline`, `offset`, `bankRun`, `tint`, `surface?: SurfaceKind`, `pattern?` | A smooth plain inside a closed outline (`heartOutline` and `circleOutline` make outlines). |
| `'massif'` | `center`, `radius`, `height`, `ridges` | Ridged rock under a round envelope. The contract says plainly that it is not a barrier. |

**`CraterFieldDef`**

| Field | Type | Meaning |
| --- | --- | --- |
| `count` | `number` | How many craters are tried. |
| `minRadius`, `maxRadius` | `number` | Their radii. |
| `within` | `number`, optional | Bowls keep inside this radius. Default: the world's `radius`. |
| `founding` | `{ discs: [x, z, radius][]; roads: RoadDef[] }`, optional | The layout the bowls were first placed against, where that is not today's (the moon: `MOON_FOUNDING`). |
| `fresh` | `{ keep: number }`, optional | This ground may be dug while the game runs (`TerrainWorldApi.dig`: a meteor's crater) and keeps its newest `keep` fresh bowls in the visitor's browser, dug into the field again when it is next built. Absent: the ground is as it was laid out, for good. Two worlds have it: the Moon and Mercury, the two with meteor showers. |

**`PlatformGround`**: decks declared as data (`surface: 'platforms'`)

| Field | Type | Meaning |
| --- | --- | --- |
| `surface` | `'platforms'` | The discriminant. |
| `shapes` | `readonly PlatformShape[]` | Decks besides the implied ones. Every zone implies a level disc and every road a strip as wide as the road. |
| `thickness` | `number` | Thickness of the slabs. |
| `roadHeights` | `Readonly<Record<string, readonly number[]>>`, optional | Height of each road's control points, by road id, for ramps between decks. |

**`PlatformShape`**: a union on `kind`

| `kind` | Fields | Meaning |
| --- | --- | --- |
| `'disc'` | `id`, `center`, `radius`, `y?`, `surface?`, `color?` | A round deck. |
| `'ring'` | `id`, `center`, `inner`, `outer`, `y?`, `surface?`, `color?` | A flat annulus. |

`surface` defaults to `'deck'`; `color` is the colour of the default slab and of the deck on
the map.

**`CustomGround`** has only `surface: 'custom'`: the escape hatch for a world whose pack
supplies its ground through `ctx.terrain.provide` (see `GroundProvider` in
[2.11](#211-pack-entities)). One world uses it: the Wheel.

**The ring ground.** The Wheel is a strip of land, long from north to south, that the picture
rolls up into a ring driven on from inside. A field is a disc on a square grid and decks are
level and have no rectangle, so the strip is neither, and its ground is the pack's own. Three
things stand for it in the data:

| Name | File | What it is |
| --- | --- | --- |
| `GROUND` | `src/worlds/wheel/ground.ts` | The `GroundCommon & CustomGround` block: the palette, `dust`, `fallY`, `recall`. |
| `floorHeight(x, z)`, `floorKind(x, z)` | `src/worlds/wheel/ground.ts` | The land itself as two pure functions: its height over the floor, periodic in the ring's length, and what it is made of (`'void'` beyond the walls and the margins). The pack samples its height grid from them and hands the result to the terrain (`src/worlds/wheel/pack/ground.ts`). |
| `RING` | `src/contract/ring.ts` | The strip's measures and the arithmetic of the roll: [2.16](#216-feature-contracts-entities). |

The Wheel's roads, bare strips, pad and zone are ordinary `RoadDef`, `ClearStrip`, `PadDef` and
`ZoneDef` values in `src/worlds/wheel/places.ts`, like any other world's.

**`RoadDef`**

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | The road's id. |
| `points` | `readonly (readonly [number, number])[]` | Control points `[x, z]`; they are smoothed before use. |
| `width` | `number` | Full width of the track. |
| `closed` | `boolean`, optional | The last point joins the first: a loop. |

**`ClearStrip`**

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | The strip's id. |
| `from`, `to` | `readonly [number, number]` | The two ends. The same point twice makes a disc. |
| `halfWidth` | `number` | Bare ground this far either side, and past both ends. An activity's course outside its zone disc is declared this way. |

### 2.6 Diagram: sky and sound

The sky block and the sound block of a world.

```mermaid
erDiagram
    WorldSkyDef ||--|| SkyLookDef : "extends"
    WorldSkyDef ||--|| SkyBodyDef : "space"
    SkyLookDef ||--o{ SkyFixtureDef : "bodies"
    SkyFixtureDef }o--|| SkyBodyDef : "body, its own or a world id"
    SkyBodyDef ||--o| RockBodyDef : "family rock"
    SkyBodyDef ||--o| GasBodyDef : "family gas"
    SkyBodyDef ||--o| HoleBodyDef : "family hole"
    SkyBodyDef ||--o| LumpBodyDef : "family lump"
    SkyBodyDef ||--o| WheelBodyDef : "family wheel"
    WorldSoundDef ||--|| BedDef : "bed"
    WorldSoundDef ||--o| ArrivalFigure : "arrival"
    WorldSoundDef ||--o| ScoreDef : "score"
    ScoreDef ||--|| ScoreHold : "hold"
    ScoreDef ||--o| ScorePulse : "pulse"
    ScoreDef ||--o| ScoreArp : "arp"
    ScoreDef ||--o| ScoreLead : "lead"
    BedDef ||--|| BedPad : "pad"
    BedDef ||--o| BedBells : "bells"
    BedDef ||--o| BedWind : "wind"
    BedDef ||--o| BedCrackle : "crackle"
    BedDef ||--o| BedRumble : "rumble"
    BedDef ||--o| BedDrone : "drone"
    BedDef ||--o| BedThunder : "thunder"

    SkyLookDef {
        SkyColor top
        SkyColor mid
        SkyColor sunGlow
        SkyColor sunCore
        number sunRadius
        number stars
        number turn "optional"
        number fogNear
        number fogFar
        SkyColor sunColor
        number sunIntensity
        SkyColor fillSky
        SkyColor fillGround
        number fillIntensity
    }
    SkyFixtureDef {
        number bearing
        number elevation
        number radius
    }
    WheelBodyDef {
        SkyColor hull
        SkyColor land
        SkyColor light
        SkyColor night
        number width
        number open
        number spin "optional"
    }
    WorldSoundDef {
        triple roll
        number home "optional"
    }
    ScoreDef {
        number bpm
        pair meter
        number_list stations
        pair bars
    }
    BedPad {
        number level
        number cutoff
        quad chord
        pair range
    }
    BedBells {
        pair range
        pair rest
    }
    ArrivalFigure {
        number_list notes
        number root
    }
```

`SkyBodyDef` is the union `RockBodyDef | GasBodyDef | HoleBodyDef | LumpBodyDef | WheelBodyDef`,
discriminated on `family`. `ArrivalFigure` is a diagram name.

### 2.7 Sky entities

All of the types in this subsection are defined in `src/contract/sky.ts`. `SkyColor` is
`string | readonly [number, number, number]`: a `'#rrggbb'` string, or `[r, g, b]` in linear
light (above 1 is HDR and blooms).

**`WorldSkyDef`** extends `SkyLookDef` with one field:

| Field | Type | Meaning |
| --- | --- | --- |
| `space` | `SkyBodyDef` | The world itself as it is seen from outside: as a globe in open space on a trip, and hung small in another world's sky. |

**`SkyLookDef`**: one world's look. A field marked optional takes the default written beside
it in the contract.

| Field | Type | Meaning |
| --- | --- | --- |
| `top`, `mid` | `SkyColor` | The gradient: zenith and a third of the way up. |
| `horizon`, `below` | `SkyColor`, optional | The horizon, and the one flat colour under it. |
| `rim`, `rimAmount`, `rimWidth` | `SkyColor`, `number`, `number`, all optional | A thin bright band on the horizon: colour, strength, width. |
| `sunGlow` | `SkyColor` | Colour of the glow around the sun and of the warm side of the horizon. |
| `sunCore` | `SkyColor` | The disc itself. |
| `sunRadius` | `number` | Angular radius of the disc, degrees. 0 hides the disc. |
| `warmth`, `corona`, `coronaSize`, `sunGlare` | `number`, optional | Strength of the warm horizon, strength and size of the corona, and how far from the sun stars fade. |
| `bandHaze`, `bandHazeAmount` | `SkyColor`, `number`, optional | The dusty river along the star band. |
| `stars` | `number` | Star brightness, 0 to 1. |
| `starFade`, `starCut`, `sphere` | `number`, optional | Where stars dim into the horizon, the smallest star shown, and whether stars go all the way round (space, a ring, a void). |
| `turn` | `number`, optional | Radians a second the whole sky turns about the world's east-west axis: stars, star band, bodies and the sun's disc as one, while the lights stay where they are. For a habitat that spins; the Wheel gives it (the opposite of `RING.spin`, which `checkWorlds` holds it to). Still with reduced motion. Default 0. |
| `fog` | `SkyColor`, optional | Colour of the distance haze. |
| `fogNear`, `fogFar` | `number` | Where the haze starts and ends, metres from the camera. |
| `sunColor`, `sunIntensity` | `SkyColor`, `number` | The sun as a light. |
| `shadow` | `number`, optional | How dark its shadows are. |
| `fillSky`, `fillGround`, `fillIntensity` | `SkyColor`, `SkyColor`, `number` | Fill from the sky above and from the ground below. |
| `shineColor`, `shineIntensity`, `shineFrom` | `SkyColor`, `number`, `[bearing, elevation]`, all optional | A faint second directional light and where it comes from. |
| `moteColor`, `motes`, `moteDrift` | `SkyColor`, `number`, `[x, y, z]`, all optional | Dust motes near the camera. |
| `cloudCover`, `cloudLit`, `cloudShade`, `cloudScale`, `cloudStretch`, `cloudDrift` | all optional | One cloud layer above the horizon: cover, lit and shaded colours, size, stretch, drift. |
| `meteors` | `boolean`, optional | Shooting stars. |
| `lightning` | `boolean`, optional | The sky flashes by itself now and then (`'sky:flash'` each time). |
| `bloomThreshold`, `bloomStrength` | `number`, optional | What is bright enough to glow and how strongly it is added back. |
| `lens`, `lensRadius` | `number`, optional | Star lensing round a black hole. |
| `bodies` | `readonly SkyFixtureDef[]`, optional | What hangs in this world's own sky. |

Every world's `bodies` list includes its neighbouring worlds as fixtures whose `body` is a
world id (the files `src/worlds/<id>/sky.ts` say which and where), beside whatever is the
world's own (a moon, a planet a ring goes round).

**`SkyFixtureDef`**: a body that hangs in a world's own sky, at infinity

| Field | Type | Meaning |
| --- | --- | --- |
| `body` | `WorldId \| SkyBodyDef` | Another world as seen from space (`WORLDS[id].sky.space`), or a body of its own. |
| `bearing`, `elevation`, `radius` | `number` | Where it hangs and how large: degrees clockwise from north, degrees above the horizon, angular radius in degrees. |
| `roll` | `number`, optional | Roll about the line of sight. |
| `daylight` | `number`, optional | 0: airless, the night side is dark. 1: a day sky, only the lit side shows. |
| `sink` | `number`, optional | How far the lower limb sinks into the horizon haze. |

**`RockBodyDef`** (`family: 'rock'`): a rocky world or moon

| Field | Type | Meaning |
| --- | --- | --- |
| `ground`, `dark`, `light`, `pit`, `night` | `SkyColor` | Mid tone, dark country, pale country, crater floors, the unlit side. |
| `facetTilt`, `pits`, `canyon`, `spin` | `number`, optional | How far facets tip out of round, craters, one long canyon, spin. |
| `sand` | `{ color, amount }`, optional | Pale dust patches. |
| `caps` | `{ color, north, south }`, optional | Polar caps. |
| `air` | `{ color, amount, glow? }`, optional | Air seen edge-on at the limb. |
| `sea` | `{ level, deep, shallow }`, optional | Seas. |
| `clouds` | `{ color, cover }`, optional | A swirl of cloud. |
| `heart` | `{ color, size }`, optional | One pale heart-shaped plain. |
| `country` | `{ scale?, offset?, dark?, pale?, paleAmount? }`, optional | The lie of the land. |

**`GasBodyDef`** (`family: 'gas'`): a banded giant

| Field | Type | Meaning |
| --- | --- | --- |
| `deep`, `mid`, `bright`, `pale`, `night`, `rim` | `SkyColor` | Its tones and the glow of air at the limb. |
| `bands`, `turbulence`, `streaks` | `number` | Number of cloud bands, how far they churn, pale storm streaks. |
| `storm` | `{ color, collar, size, latitude }`, optional | One oval storm. |
| `rings` | `{ inner, outer, color, gap?, opacity, open, drawn? }`, optional | Rings. `drawn: false` draws only their shadow on the globe. |
| `axis`, `spin` | `number`, optional | Tilt of the axis, spin. |

**`HoleBodyDef`** (`family: 'hole'`): a black hole

| Field | Type | Meaning |
| --- | --- | --- |
| `ring`, `hot`, `cool` | `SkyColor` | The photon ring, and the disc from its hot inner edge to its cool rim. |
| `inner`, `outer` | `number` | Disc radii, in shadow radii. |
| `open` | `number` | Degrees the disc is opened towards the viewer. |
| `beaming` | `number` | One-sided brightening of the approaching side. |

**`LumpBodyDef`** (`family: 'lump'`): a small lumpy moon

| Field | Type | Meaning |
| --- | --- | --- |
| `color` | `SkyColor` | Its colour. |
| `stretch` | `readonly [number, number, number]` | How far it is pulled out of round. |
| `spin` | `number` | Radians per second. |
| `seed` | `number` | Seed of its shape, so it is the same every visit. |

**`WheelBodyDef`** (`family: 'wheel'`): a ring habitat seen from outside, an open band with
land inside and hull outside. It is the `space` body of the Wheel.

| Field | Type | Meaning |
| --- | --- | --- |
| `hull`, `land`, `night` | `SkyColor` | The hull outside, the land inside, the unlit side. |
| `light` | `SkyColor` | The line of light on its rims. |
| `width` | `number` | Width of the band as a share of its radius. |
| `open` | `number` | Degrees its plane is opened towards the viewer. |
| `spin` | `number`, optional | Radians a second about its own axis. |

### 2.8 Sound entities

All of the types in this subsection are defined in `src/contract/sound.ts`. A world's **bed**
is its continuous background sound. Every pitch is a whole-number degree of one pentatonic
scale, which is why any chime fits over any bed.

**`WorldSoundDef`**

| Field | Type | Meaning |
| --- | --- | --- |
| `bed` | `BedDef` | The world's continuous sound. |
| `roll` | `readonly [number, number, number]` | Wheel noise as multiples of the moon's: pitch, level, crunch. |
| `arrival` | `{ notes: readonly number[]; root: number }`, optional | The figure played on landing. Default: `arrivalFigure`. |
| `home` | `number`, optional | Degree the derived zone chimes are built on. Default: `chimeHome`. |
| `space` | `{ reverb?: number; echo?: number }`, optional | Multipliers on the reverb and echo returns. |
| `score` | `ScoreDef`, optional | The generated music under the bed (below). Left out: `defaultScore` of the bed's root. All thirteen worlds give one. |

**`BedDef`**

| Field | Type | Meaning |
| --- | --- | --- |
| `pad` | `BedPad` | The pad chord. |
| `bells` | `BedBells \| null` | The generated bell line; `null`: no bells. |
| `wind`, `crackle`, `rumble`, `drone`, `thunder` | `BedWind`, `BedCrackle`, `BedRumble`, `BedDrone`, `BedThunder`, all optional | The weather layers a world may have. |

**The bed's layers**

| Type | Fields | Meaning |
| --- | --- | --- |
| `BedPad` | `level`, `cutoff`, `q?`, `spread?`, `sub?`, `chord: [n, n, n, n]`, `range: [n, n]` | Four soft voices through one low-pass, over a sub. `chord[0]` is the root most of a world's sound follows from (`bedRoot`). |
| `BedBells` | `range`, `rest`, `level?`, `decay?`, `attack?`, `shine?`, `most?` | The bell line: its range of degrees, the rest between phrases, and how the bells ring. |
| `BedWind` | `amount`, `pitch?`, `q?`, `gust?`, `pace?` | Wind. |
| `BedCrackle` | `level`, `pitch?`, `rate?`, `ragged?`, `bySpeed?` | Ticks on the hull: grit, ice grains, radiation, spitting lava. |
| `BedRumble` | `level`, `cutoff?`, `gust?` | A low rumble. |
| `BedDrone` | `degree`, `level`, `beat?`, `cutoff?` | A drone of two voices. |
| `BedThunder` | `rest`, `level?`, `far?` | Thunder the bed schedules by itself, for a world with no visible lightning. |

**Pure functions** of the same file derive the rest: `bedRoot(sound)`, `arrivalFigure(sound)`,
`chimeHome(sound)` and `zoneChime(world, zone)` (a place's arrival chime: its own `chime`, or
one derived from its world's home degree, its `kind` and its number among the zones of that
kind). `ChimeZone` and `ChimeWorld` are the narrow shapes `zoneChime` needs; `ZoneDef` and
`WorldDef` both fit them.

**The score** (`src/contract/score.ts`; played by `src/audio/score.ts` and the files under
`src/audio/score/`). A world's score is the generated music under its bed, in the same scale
degrees. The contract's rule is that no sequence of notes is ever written in a score: it holds
ranges, densities and timbres, and what is played is drawn bar by bar. The visitor's word for
it is Music, and its level is a setting of its own
([section 4](#4-what-is-saved-in-the-browser), the events `'music:set'` and `'music:change'`).

**`ScoreDef`**

| Field | Type | Meaning |
| --- | --- | --- |
| `bpm` | `number` | Beats a minute. |
| `meter` | `readonly [number, number]` | Beats in a bar and steps in a beat. |
| `stations` | `readonly number[]` | Where the bass may stand, as offsets from the root in degrees; the first is 0. |
| `bars` | `readonly [number, number]` | Bars a station is held, shortest and longest. |
| `follow` | `{ speed; run; force; weather }`, each `number` | What the music follows on this world, 0 to 1 each: the rover's speed, a run of an activity, a push on the rover, the weather loops. |
| `hold` | `ScoreHold` | The held notes. |
| `pulse` | `ScorePulse \| null` | The low pulse, if the world has one. |
| `arp` | `ScoreArp \| null` | The climbing figure, if it has one. |
| `lead` | `ScoreLead \| null` | A second melody, whose phrases walk along the world's landing figure (`arrivalFigure`). |
| `yield` | `readonly string[]`, optional | Ids of activities during which the place is the instrument: held notes only. |
| `quiet` | `readonly ZoneId[]`, optional | Zones where that is so all the time. |

**The parts of a score**

| Type | Fields | Meaning |
| --- | --- | --- |
| `ScoreHold` | `kind` (`'strings' \| 'brass' \| 'glass' \| 'organ'`), `stack`, `cutoff`, `drift`, `swell?` (`'gain' \| 'stops'`), `stops?`, `level?` | Up to six held pipes, the first the pedal: their degrees, the corner of the low-pass at rest and at full energy, how often an upper pipe steps, and whether they swell together or come in one after another. |
| `ScorePulse` | `root`, `hits`, `loose?`, `voice`, `level?`, `floor?`, `from?` | The pulse: its note, the hits in a bar when it opens and at full energy, and the energy at which it begins. |
| `ScoreArp` | `root`, `span`, `fill`, `voice`, `level?`, `from?` | The arp: its root, how far up the chord it may climb, the share of steps that sound. |
| `ScoreLead` | `range`, `rest`, `most`, `voice`, `level?`, `from?` | The lead: its range of degrees, the bars of rest between phrases, the most notes in a phrase. |
| `ScoreVoice` | `wave`, `partials?`, `bright?`, `q?`, `attack?`, `decay?`, `strike?`, `glide?`, `pan?`, `swing?`, `echo?` | How one sequenced voice sounds: every such voice is the same few audio nodes, and these are its settings. |
| `ScorePartial` | `ratio`, `level`, `wave?` | One more oscillator beside a voice's own. `CARRY` and `CARRY_LOW` are two ready lists of partials that carry a low note on a small speaker. |

`checkScore(score, low, zones, activities)` returns every problem in a score, one line each
(`checkWorlds` prints them), and `defaultScore(root)` is the score of a world that gives none.

### 2.9 Feel, words and life

**`WorldFeel`** (`src/contract/feel.ts`): how the rover drives on a world

| Field | Type | Meaning |
| --- | --- | --- |
| `hopApex` | `number` | Height of a hop, metres. |
| `slip` | `number` | Traction budget of a tyre relative to its load. |
| `handbrakeSlip` | `number` | The same for the rear tyres while the handbrake is held. |
| `lateralAccel` | `number` | Lateral acceleration the steering may ask for. |
| `accel`, `boostAccel` | `number` | Drive acceleration, and with boost. |
| `topSpeed`, `boostSpeed` | `number`, optional | Top speed and top speed on boost. Default: the rover's own (`TUNING` in `src/vehicle/tuning.ts`). |
| `brake` | `number`, optional | Deceleration of the service brakes. |
| `hillAssist` | `number`, optional | Share of a slope's pull the engine adds on a climb. |
| `sink` | `number`, optional | Cap on the fall speed: thick air. |
| `airSteer` | `number`, optional | How far the rover can be steered in the air. |
| `boostRefill` | `number`, optional | Multiplier on how quickly the boost reserve refills. |

Gravity is not here: it is `WorldDef.gravity`. What a world cannot say as data, its pack says
in code: a wind or a pull is `ctx.rover.addPush`, a patch of ice or a grip mat is
`ctx.rover.setGrip`.

**`WorldWords`** (`src/contract/words.ts`): what the interface says for a world

| Field | Type | Meaning |
| --- | --- | --- |
| `short` | `string` | On a button. |
| `inSentence` | `string` | In the middle of a sentence. |
| `where` | `string` | With its preposition. |
| `tagline` | `Copy` | One line on the world itself, for the world picker and the page view. The black hole's is computed from `content.now.headline`. |
| `accent` | `string` | Colour of its chips, tiles and headings. |
| `glyph` | `WorldGlyph` | Its small picture. |
| `badge` | `string`, optional | A short label on its bead in the picker. |

**`WorldGlyph`** (`src/contract/words.ts`): an inline SVG the interface draws from a few shapes

| Field | Type | Meaning |
| --- | --- | --- |
| `base`, `shade` | `string` | Lit side and shaded side. |
| `bands` | `readonly string[]`, optional | Cloud bands, top to bottom. |
| `patches` | `{ color: string; points: [x, y][] }[]`, optional | Flat patches as polygons in unit-disc coordinates. |
| `ring` | `{ inner, outer, tilt, color }`, optional | A ring. |
| `hole` | `{ glow: string }`, optional | The black hole: a dark disc with a bright ring. |
| `wheel` | `{ rim: string; land: string; tilt: number }`, optional | A ring habitat: a tilted band and nothing in the middle. |

**`WorldLifeDef`** (`src/contract/life.ts`): who lives on a world and what grows there

| Field | Type | Meaning |
| --- | --- | --- |
| `people` | `{ name: string; about: string }` | The world's own beings: what they are called, and one line on them. |
| `plants` | `readonly { name: string; about: string }[]` | Its plants, by species. |
| `settlement` | `{ center: readonly [number, number]; radius: number }`, optional | The disc of free ground their settlement stands on. |

The designs themselves are code (under `src/world/life/`); what is data is what other code
must agree on before a pack exists: the names, and the ground the settlement takes. The
plants' names in `plants` are plurals; the singular of each species that a visitor can plant
is kept beside the planting feature (`MARK_NAMES` in `src/contract/mark.ts`).

### 2.10 Diagram: the pack and what it installs

A world's code: how it is found, what it is handed, and what it adds to the running game.

```mermaid
erDiagram
    WorldPackTable ||--o{ WorldPackImporter : "one entry per lazily loaded world"
    WorldPackImporter ||--|| WorldPack : "resolves to its default export"
    WorldPack ||--|| WorldHost : "build(host)"
    WorldHost ||--|| GameContext : "ctx, with the group of the world as scene"
    WorldHost ||--|| WorldDef : "world"
    WorldHost ||--o{ System : "install"
    WorldHost ||--o{ SiteDef : "site"
    SiteDef ||--|| SiteHandle : "returns"
    SiteHandle ||--o{ System : "systems its build installs"
    WorldPack ||--o{ StreamLayer : "registers with ctx.stream.add"
    StreamLayer ||--o{ StreamCell : "build(cell)"
    StreamCell ||--o| StreamChunk : "what the layer built there"
    WorldPack ||--o{ WaterBodyDef : "ctx.water.add"
    WorldPack ||--o{ RoverPush : "ctx.rover.addPush"
    WorldPack ||--o{ Interactable : "ctx.interactions.add"
    WorldPack ||--o{ BreakableDef : "ctx.breakables.add"
    WorldPack ||--o| GroundProvider : "ctx.terrain.provide, custom ground only"

    WorldPack {
        number steps
    }
    SiteDef {
        string id PK
        pair center "optional"
        number radius "optional"
        boolean eager "optional"
        number wake "optional"
        string label "optional"
    }
    SiteHandle {
        string id PK
        WorldId world FK
        pair center
        number radius
        SiteState state
        boolean awake
    }
    StreamLayer {
        string id PK
        WorldId world FK
        number near
        number far
        boolean exact "optional"
    }
    StreamCell {
        WorldId world FK
        number ix
        number iz
        number x
        number z
        number size
        number seed
    }
```

### 2.11 Pack entities

**`WorldPack`** (`src/types.ts`): the default export of `src/worlds/<id>/pack.ts`

| Field | Type | Meaning |
| --- | --- | --- |
| `steps` | `number` | Number of `host.install` calls made before the world is ready. The denominator of the load's progress. |
| `build(host)` | `(host: WorldHost) => Promise<void>` | Installs what belongs to the whole world and declares the world's places. It does not build a place itself. |

`WorldPackImporter` is `() => Promise<{ default: WorldPack }>`. `WorldPackTable` is
`Partial<Record<WorldId, WorldPackImporter>>`; the one instance is `WORLD_PACKS` in
`src/worlds/index.ts`, with an entry for every world but the home world.

**`WorldHost`** (`src/types.ts`): what a pack builds with

| Field | Type | Meaning |
| --- | --- | --- |
| `ctx` | `GameContext` | The game's context with one difference: its `scene` is the world's own group, so whatever a system adds to "the scene" hangs under its world and is drawn only while that world is shown. |
| `world` | `WorldDef` | The world being built. |
| `install(name, label, factory)` | returns `Promise<T \| null>` | Builds one system of this world and puts it into the update order. A factory that throws is logged and recorded and resolves `null`; it does not fail the pack. |
| `site(def, build)` | returns `SiteHandle` | Declares one place and how to build it. |
| `breath(label?)` | returns `Promise<void>` | Resolves when the background has time: the slice point between pieces of work. |

There are two kinds of host, both made in `src/core/worlds.ts`. The one given to
`WorldPack.build` (`worldHost`) is as above. The one given to a site's `build` (`siteHost`)
goes one step further: its `ctx.scene` is the site's own group, which stays hidden until the
site is whole, and its `ctx.activities` notes which site started a run, so that the site stays
awake for as long as that run lasts. Calling `site` on a site's host throws: places are
declared in `WorldPack.build` only, before it returns.

**`SiteDef`** and **`SiteHandle`** (`src/contract/stream.ts`): a place as the loader sees it

A **site** is a place that a pack declares and the core builds when it is needed: with its
world if it is `eager` or the world's port, otherwise afterwards, in the background, nearest
to the rover first. Once built, its systems sleep while the rover is far.

| Field | Type | Meaning |
| --- | --- | --- |
| `SiteDef.id` | `string` | A zone's id, or a name unique across worlds for a place that is no zone. |
| `SiteDef.center`, `SiteDef.radius` | optional | Centre and radius of what it builds. Default: the disc of the zone `id` names. |
| `SiteDef.eager` | `boolean`, optional | Built before the curtain lifts (the curtain is the dark screen a load is hidden behind), wherever the rover arrives. |
| `SiteDef.wake` | `number`, optional | Metres beyond `radius` at which its systems sleep. Default `STREAM.siteWake`; 0: never sleeps. |
| `SiteDef.label` | `string`, optional | Label for the loading card and the debug overlay. |
| `SiteHandle.id`, `world`, `center`, `radius` | | The same facts, resolved. |
| `SiteHandle.state` | `SiteState` | `'waiting'`, `'building'`, `'ready'` or `'failed'`. |
| `SiteHandle.awake` | `boolean` | Its systems are being stepped. |
| `SiteHandle.ensure()` | returns `Promise<boolean>` | Resolves true once it is built; asking moves it to the front of the queue. |

**`StreamLayer`**, **`StreamCell`**, **`StreamChunk`** (`src/contract/stream.ts`): what fills free ground

The **stream** (`ctx.stream`) is the service that builds whatever fills free ground (plants,
roaming beings, rock fields) by square cell round the rover and releases it behind. A pack
registers one **layer** per kind of dressing; the stream calls the layer for each **cell** it
wants, and the layer answers with a **chunk**: what it built there.

| Field | Type | Meaning |
| --- | --- | --- |
| `StreamLayer.id` | `string` | Unique across worlds. |
| `StreamLayer.world` | `WorldId` | The world it dresses. |
| `StreamLayer.near`, `far` | `number` | A cell is built once any part of it is within `near` of the focus (the point the stream builds round: normally the rover) and released once all of it is beyond `far`. |
| `StreamLayer.exact` | `boolean`, optional | `near` and `far` are never scaled by the quality tier or by the frame watchdog (the check in the frame loop that gives up detail when frames are slow). For layers that make colliders. |
| `StreamLayer.build(cell)` | returns `StreamBuild` | Builds one cell: a `StreamChunk`, `null` (nothing stands there), or a generator that yields between pieces of work and returns the chunk. |
| `StreamCell.world` | `WorldId` | The world the cell belongs to. |
| `StreamCell.ix`, `iz` | `number` | Cell indices counted from the world's centre. |
| `StreamCell.x`, `z`, `size` | `number` | Its minimum corner in scene coordinates and its edge (`STREAM.cell`). |
| `StreamCell.seed` | `number` | A stable seed from the world's seed and the two indices. A cell's content must be a pure function of the seed and the layer, so a cell released and built again looks the same. |
| `StreamChunk.dispose()` | | Gives everything back: meshes, instance slots, colliders, break registrations, interactables. |

**`System`** and **`SystemFactory`** (`src/types.ts`): the unit a pack installs

| Field | Type | Meaning |
| --- | --- | --- |
| `fixedUpdate(dt)` | optional | Runs once per fixed physics step, before the physics steps. |
| `update(dt, elapsed)` | optional | Runs once per rendered frame. |
| `dispose()` | optional | Cleans up what the system made. |

`SystemFactory<T>` is `(ctx: GameContext) => T | Promise<T>`: a module is a factory
`createX(ctx)` that returns a `System`.

**`GroundProvider`** (`src/types.ts`): a pack's own ground, for a `'custom'` world

| Field | Type | Meaning |
| --- | --- | --- |
| `heightAt(x, z)` | returns `number` | The lowest solid surface, or `NO_GROUND`. |
| `normalAt(x, z, target)` | optional | The surface's own normal. Default `+Y`. |
| `surfaceAt(x, z)` | optional | Default `'deck'` where there is ground, `'void'` elsewhere. |
| `dispose()` | optional | Cleans up. |

**`WaterBodyDef`** and **`WaterLook`** (`src/types.ts`): a body of water, or of lava, that a place adds with `ctx.water.add`

| Field | Type | Meaning |
| --- | --- | --- |
| `WaterBodyDef.id` | `string` | The body's id. |
| `x`, `z`, `radius` | `number` | Centre and radius of the (round) body. |
| `level` | `number` | Height of the still surface. |
| `color` | `string`, optional | Hex tint. Ignored when `look` is given. |
| `innerRadius` | `number`, optional | No water inside this radius: the island a sea lies round. |
| `horizon` | `number`, optional | Draw a plain skirt of deep water out to this radius. |
| `look` | `WaterLook`, optional | Its colours, glow and swell. |
| `swimmable` | `boolean`, optional | False: the rover does not float here (lava). |
| `surf` | `number`, optional | Surf at its shore. |
| `sound` | `'water' \| 'lava' \| 'none'`, optional | What it sounds like. |
| `WaterLook.shallow`, `deep`, `sheen`, `foam` | `string` | Its colours. |
| `WaterLook.alpha` | `readonly [number, number]` | Opacity over no depth and over deep water. |
| `WaterLook.glow`, `swell`, `pace`, `maxSpacing` | optional | Glow colour, scale of the swell and of its clock, largest facet. |

**`WaterLift`** (`src/types.ts`): something that lifts the surface of one body of water for a
while. It has one member, `heightAt(x, z)`: metres the surface stands above its still level at
a point right now. A pack sets it with `ctx.water.lift(id, lift)` and takes it back with
`null`; the rover floats on the lifted surface and `swellAt` includes it, while `levelAt` stays
the still level. One caller today: the wave on Earth's sea (`src/worlds/earth/pack/wave.ts`).

`RoverPush`, `Interactable` and `BreakableDef` are described with the runtime model
([3.6](#36-rover-input-camera-and-interaction), [3.8](#38-activities-records-passport-and-breakables)).

**The rules a pack follows** are written on `WorldPack` in `src/types.ts`. The ones that
shape the data model:

- everything it builds hangs under the world's group;
- its activities are in the world's data: it looks them up, it does not declare them;
- what it adds to a shared service it tags with its world or removes in `dispose` (a
  `RoverPush` carries `world`; water bodies and interactables are removed);
- the words of its landing place come from the content (`chapterCards`, and at the black hole
  `content.now`), never from the pack.

### 2.12 The thirteen world definitions

Each world is one folder, `src/worlds/<id>/`. Its `src/worlds/<id>/def.ts` exports the
definition and composes it from the files beside it:

| File | Exports (the usual names) | Holds |
| --- | --- | --- |
| `src/worlds/<id>/def.ts` | the world's constant (`MOON`, `MARS`, `WHEEL`, `JUPITER`, and so on) | The `WorldCore` fields, with the ground block spread in. |
| `src/worlds/<id>/places.ts` | `ZONES`, `ROADS`, `CLEAR`, `PAD`, `ACTIVITIES` (Mars prefixes them: `MARS_ZONES` and so on; the moon has no `CLEAR`, its `clear` is an empty list) | The places, tracks, bare strips, the pad and the challenges. |
| `src/worlds/<id>/ground.ts` | `GROUND`, and often `LANDFORMS` or `SHAPES` (the Wheel: `floorHeight` and `floorKind`) | The `GroundDef` block. |
| `src/worlds/<id>/sky.ts` | `SKY` | The `WorldSkyDef` block. |
| `src/worlds/<id>/sound.ts` | `SOUND` | The `WorldSoundDef` block. |
| `src/worlds/<id>/feel.ts` | `FEEL` | The `WorldFeel` block. |
| `src/worlds/<id>/words.ts` | `WORDS` | The `WorldWords` block. |
| `src/worlds/<id>/life.ts` | `LIFE` | The `WorldLifeDef` block. |
| `src/worlds/<id>/pack.ts` and the folder `src/worlds/<id>/pack/` | the default export | The world's code (not data). |

A few worlds have one more data file for what both the data and the pack read:
`src/worlds/earth/pitch.ts`, `src/worlds/neptune/course.ts`, `src/worlds/pluto/vents.ts`, and
`src/worlds/moon/showers.ts` and `src/worlds/mercury/showers.ts` (each exports `SHOWERS`, a
`ShowerDef`: that world's meteor showers, [2.16](#216-feature-contracts-entities)).

The structural facts of the thirteen definitions, in display order:

| World id | Type of the definition | `surface` | `rim.kind` | `recall` | `home` | `port` | `open` | Zones | Activities |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `mercury` | `FieldWorldDef` | `'field'` | `'curve'` | `'zone'` | `dawnline` | `dawnline` | | 1 | 1 |
| `venus` | `FieldWorldDef` | `'field'` | `'curve'` | `'zone'` | `cinder` | `cinder` | | 1 | 1 |
| `earth` | `FieldWorldDef` | `'field'` | `'shore'` | `'zone'` | `shore` | `shore` | | 1 | 3 |
| `moon` | `FieldWorldDef` | `'field'` | `'curve'` | `'zone'` | `landing` | `launch` | | 12 | 8 |
| `wheel` | `WorldCore & GroundCommon & CustomGround` | `'custom'` | none | `'zone'` | `roundhouse` | `roundhouse` | | 1 | 2 |
| `mars` | `FieldWorldDef` | `'field'` | `'curve'` | `'zone'` | `base` | `base` | | 4 | 3 |
| `ceres` | `FieldWorldDef` | `'field'` | `'curve'` | `'zone'` | `commons` | `commons` | `true` | 1 | 1 |
| `jupiter` | `PlatformWorldDef` | `'platforms'` | none | `'last-safe'` | `stormwatch` | `stormwatch` | | 1 | 2 |
| `saturn` | `PlatformWorldDef` | `'platforms'` | none | `'last-safe'` | `ringside` | `ringside` | | 1 | 1 |
| `uranus` | `FieldWorldDef` | `'field'` | `'curve'` | `'zone'` | `tiltyard` | `tiltyard` | | 1 | 1 |
| `neptune` | `PlatformWorldDef` | `'platforms'` | none | `'last-safe'` | `gale` | `gale` | | 1 | 1 |
| `pluto` | `FieldWorldDef` | `'field'` | `'curve'` | `'zone'` | `farpost` | `farpost` | | 1 | 1 |
| `blackhole` | `PlatformWorldDef` | `'platforms'` | none | `'last-safe'` | `horizon` | `horizon` | `true` | 1 | 3 |

The moon's twelve zones are six of kind `'portfolio'`, five of kind `'activity'` and one
`'port'` (`launch`). Mars has one `'port'` (`base`) and three of kind `'activity'`. Every other
world has exactly one zone, of kind `'port'`, and whatever activity it has roams beyond that
zone's disc. Two worlds are `open` (unlocked from the first visit): Ceres, where the college
link starts, and the black hole. Two worlds are joined by more than a trip: Saturn and the
black hole each hold one mouth of the wormhole, whose two ends are data in
`src/contract/wormhole.ts`, and each world's ground lists the small deck its mouth stands off
as one of its `shapes`. What each world looks like and holds is in [worlds](worlds.md).

### 2.13 The activity definitions

There are twenty-eight `ActivityDef` objects, in the `ACTIVITIES` lists of the files
`src/worlds/<id>/places.ts` (`MARS_ACTIVITIES` in Mars's). `ALL_ACTIVITIES` in `src/worlds/index.ts` joins them, and the game
registers every one at boot (`src/core/game.ts`). The medal marks are in the same lists, with
the measurements behind them in comments; they are tuning values and are not quoted here.

| Activity id | World | Zone | `kind` | `roaming` | `ghost` | `limit` |
| --- | --- | --- | --- | --- | --- | --- |
| `stadium.penalties` | `moon` | `stadium` | `'score'` | | | |
| `lake.sprint` | `moon` | `lake` | `'time'` | | yes | |
| `lake.dive` | `moon` | `lake` | `'score'` | | | |
| `circuit.lap` | `moon` | `circuit` | `'time'` | | | |
| `garden.echo` | `moon` | `garden` | `'score'` | | | |
| `gym.sled` | `moon` | `gym` | `'time'` | | | |
| `gym.shuttle` | `moon` | `gym` | `'time'` | | yes | |
| `playground.bughunt` | `moon` | `playground` | `'score'` | | | |
| `wheel.lap` | `wheel` | `roundhouse` | `'time'` | `true` | | |
| `wheel.float` | `wheel` | `roundhouse` | `'score'` | `true` | | |
| `canyon.run` | `mars` | `canyon` | `'time'` | `true` | | |
| `mesa.leap` | `mars` | `mesa` | `'score'` | `true` | | |
| `dunes.samples` | `mars` | `dunes` | `'time'` | `true` | yes | |
| `ceres.hop` | `ceres` | `commons` | `'time'` | `true` | yes | |
| `mercury.dawn` | `mercury` | `dawnline` | `'score'` | `true` | yes | |
| `venus.crust` | `venus` | `cinder` | `'time'` | `true` | yes | |
| `earth.roundup` | `earth` | `shore` | `'time'` | `true` | | |
| `earth.dribble` | `earth` | `shore` | `'score'` | `true` | | |
| `earth.wave` | `earth` | `shore` | `'score'` | `true` | | |
| `jupiter.stomp` | `jupiter` | `stormwatch` | `'score'` | `true` | | |
| `jupiter.radio` | `jupiter` | `stormwatch` | `'score'` | `true` | | |
| `saturn.record` | `saturn` | `ringside` | `'score'` | `true` | | |
| `uranus.curl` | `uranus` | `tiltyard` | `'score'` | `true` | | |
| `neptune.dash` | `neptune` | `gale` | `'time'` | `true` | yes | |
| `pluto.hang` | `pluto` | `farpost` | `'score'` | `true` | | |
| `blackhole.deep` | `blackhole` | `horizon` | `'score'` | `true` | | |
| `blackhole.dock` | `blackhole` | `horizon` | `'time'` | `true` | | |
| `blackhole.orbit` | `blackhole` | `horizon` | `'score'` | `true` | yes | yes |

Three of these are not runs but results reported to the activity service with
`ctx.activities.report` (see [3.8](#38-activities-records-passport-and-breakables)):
`playground.bughunt` (an untimed collection, reported bug by bug), `earth.wave` (a ride on the
wave, reported when it ends) and `wheel.float` (a long float in the Wheel, reported when the
rover lands).

The eight activities with a `ghost` are the ones the game-level ghost system records and
replays ([3.12](#312-ghosts-the-grand-tour-the-outfit-the-checklist-and-the-marks)). Two more
have ghosts of their own that are older than that system and are kept by their places:
`circuit.lap` and `canyon.run` ([4.4](#44-the-places-keepers-in-detail)).

### 2.14 Lookups built from the definitions

Nothing is copied: these are tables and functions over the same thirteen objects.

| Name | File | What it gives |
| --- | --- | --- |
| `WORLDS` | `src/worlds/index.ts` | Every world by id. Each entry keeps its own kind of ground in its type. |
| `WORLD_LIST` | `src/worlds/index.ts` | Every world in display order. |
| `worldById(id)` | `src/worlds/index.ts` | One world. |
| `worldAt(x, z)` | `src/worlds/index.ts` | The world whose centre is nearest to a point: "which world is this point on" is a fact about its position. Never null. |
| `worldHalfExtent(world)` | `src/worlds/index.ts` | Half the edge of the square a world's ground lies in. |
| `ALL_ZONES`, `zoneById(id)` | `src/worlds/index.ts` | Every place, and one place by id (throws on an unknown id). |
| `ALL_ACTIVITIES` | `src/worlds/index.ts` | Every challenge. |
| `WORLD_PACKS` | `src/worlds/index.ts` | The importers of the lazily loaded packs. |
| `CENTERS` | `src/worlds/layout.ts` | The centre of every world in the one scene. Every centre is a point of a square lattice of spacing `LATTICE`; `MAX_GROUND` and `MAX_COORDINATE` bound a ground. |
| `SUN`, `HOME_PLANET` | `src/worlds/layout.ts` | The two directions in the sky every world shares. |
| `ROCKET` | `src/config.ts` | The measures of the Moon lander's pad, hull and sections (the name is the code's older one): `pads` (an alias built from every world's `pad`), `padRadius`, `radius`, `apron`, and `stages` (the three sections the visitor stacks, from `ROCKET_STAGES` in `src/worlds/rocket.ts`). |
| `LANDER`, `LINER` | `src/worlds/rocket.ts`, `src/worlds/liner.ts`, re-exported by `src/config.ts` | Each ship's own measures in its own space: the Moon lander's and the Mars ship's rooms, doors, ramp or lifts, pads aboard and resting views. |
| `FIELD` | `src/contract/space.ts` | How large each world is staged as a globe in open space and how high its top stands: one entry per world id ([2.16](#216-feature-contracts-entities)). |
| `LIVERIES` | `src/contract/outfit.ts` | The paint each world's stamp earns the rover: one entry per world id. |
| `PALETTE` | `src/worlds/palette.ts` | The single source of colour. |
| `CONFIG` | `src/config.ts` | Cross-module constants: the moon's ground numbers, the sky's two bearings, `physics`, `camera`, and `stream` (which is `STREAM`). |
| `basinById(id)` | `src/config.ts` | A basin of any world, by id. |
| `ZONES`, `ROADS`, `BASINS`, `MOON_FOUNDING`, `MARS_ZONES`, `MARS_ROADS`, `MARS_CLEAR`, `MARS_LANDFORMS`, `MARS_X` | re-exported by `src/config.ts` | The moon's and Mars's own lists under the names older modules use. |
| `checkWorlds()` | `src/worlds/check.ts` | A check of the world data against the rules the rest of the code leans on, the feature contracts included (the ring against the Wheel's data, the paints against the grounds, the wormhole's ends, the launch plate and the tour's ring against each port, every score). It returns one line per problem; the game runs it on a dev server or with `?debug=1`. |

### 2.15 Diagram: the contracts of the features

The features that span worlds, as data: each table of constants, the shapes it goes with, and
the world data it is held against. The entities in capitals are constant tables; the tables
under the diagram say what each holds.

```mermaid
erDiagram
    WORMHOLE ||--|{ WormholeEnd : "ends, saturn and blackhole"
    WormholeEnd }o--|| WorldDef : "world, and to"
    WormholeEnd ||--|| PlatformShape : "lip, a deck of the ground"
    SPACE ||--|| FIELD : "read together"
    FIELD }o--|| WorldDef : "one entry per world id"
    Passer }o--|| WorldDef : "id"
    RING }o--|| WorldDef : "world, the Wheel"
    RING ||--|| ROLL : "the roll as it stands"
    LIVERIES ||--|{ Livery : "one per world id"
    Livery }o--|| WorldDef : "earned by its stamp"
    OutfitChoice }o--o| Livery : "paint, newest or a world id"
    RoverOutfit ||--|| Livery : "livery"
    ActivityDef ||--o| GhostSpec : "ghost"
    GhostSpec ||--o| StoredGhost : "the kept run of that course"
    TOUR ||--o| StoredTour : "kept under TOUR_KEYS.run"
    StoredTour ||--o{ TourRun : "best and last"
    TOUR ||--o| StoredTourGhost : "kept under TOUR_KEYS.ghost"
    ShowerDef }o--|| WorldDef : "world"
    ShowerDef ||--o{ FreshCrater : "digs"
    FRESH ||--o{ FreshCrater : "what a sane bowl is"
    ChecklistGroup ||--|{ ChecklistItem : "items"
    ChecklistGroup ||--o| ChecklistPlace : "where it stands on Ceres"
    MARK ||--o{ MarkRecord : "what is stored"
    MarkRecord }o--|| WorldDef : "world"
    WORKSHOP }o--|| ZoneDef : "zone"
    WORKSHOP }o--|| Project : "project, by id"
    VIEWBUDGET ||--|{ FrameBudget : "one per quality tier"
    SEAT }o--o{ ActivityDef : "outside, runs shown from behind"

    WormholeEnd {
        WorldId world FK
        WorldId to FK
        number bearing
        number capture
        number amber
        boolean gated
    }
    Passer {
        WorldId id FK
        number along
        number miss
        number side
    }
    Livery {
        string hull
        string shade
        string accent
    }
    OutfitChoice {
        string paint "newest or a world id"
        boolean pennant
        boolean lamps
        boolean lights
        boolean told
    }
    GhostSpec {
        number course
    }
    TourRun {
        number time
        number at
        WorldId_list order
        number_list splits
    }
    ShowerDef {
        WorldId world FK
        pair first
        pair every
        number big
        number small
        pair radius
        number dig
    }
    ChecklistItem {
        string key PK
        string mark
        ChecklistGroupId group
        number index
        string title
        number seconds
    }
    ChecklistGroup {
        ChecklistGroupId id PK
        string title
        string short
        boolean placeholder
    }
    FrameBudget {
        number calls
        number triangles
    }
```

`VIEWBUDGET` stands for `VIEW_BUDGET` (an entity name in a diagram is one plain word). The
runtime interfaces of the same contracts (`Ship`, `Space`, `Solo`, `FlightKit`) are in
[3.10](#310-ships-trips-and-open-space).

### 2.16 Feature contracts: entities

Each of these files is a leaf: it imports types only (or nothing), so the data under
`src/worlds/`, `src/config.ts`, the systems and the checks can all read it without a cycle.
Nearly all the numbers in them are tuning values; they are named here, not quoted.

**The wormhole** (`src/contract/wormhole.ts`): one mouth by Saturn and one by the black hole.
One shared module, `src/world/wormhole.ts`, is installed by each of the two packs with its own
row of the table.

| Name | What it is |
| --- | --- |
| `WORMHOLE` | `{ rest, ends: { saturn, blackhole } }`: the seconds a mouth takes nobody after the rover was placed on its world, and the two ends. |
| `WormholeEndId` | `'saturn' \| 'blackhole'`: the keys of `WORMHOLE.ends`. |
| `wormholePoint(center, bearing, r)` | The point at a bearing and a distance from a world's centre, as `[x, z]`. |
| `wormholeOut(center, end)` | Where a rover comes out of an end, and the heading that faces the world's centre from there. |

**`WormholeEnd`**

| Field | Type | Meaning |
| --- | --- | --- |
| `world`, `to` | `WorldId` | The world this mouth hangs by, and the world its far side is. |
| `bearing` | `number` | Degrees clockwise from north; everything of an end lies on it. |
| `mouth` | `{ r; y; radius }` | The ball: the distance of its middle from the world's centre, its height, its radius. |
| `lip` | `{ id; r; radius; surface: SurfaceKind; color; paint }` | The deck that pokes into the glass: a disc of the world's ground data, by `id`. |
| `capture` | `number` | The rover is taken when its centre is within this of the mouth's middle. |
| `out` | `{ r }` | Where a rover stands that comes out of this mouth. |
| `amber` | `number` | From this distance outward no parked brake holds: where the amber lights stand. |
| `pull` | `{ far; grip; core }` | The strengths of the pull towards the mouth. |
| `throat` | `{ dx; dz; y; heading; shell; reach }` | Where the passage between the mouths is staged, and how far the rover may stray in it. |
| `gated` | `boolean` | The mouth sleeps until its far world has been visited (`ctx.worlds.unlocked(to)`). The black hole's end is gated; Saturn's is not. |

**Open space** (`src/contract/space.ts`): what the trips, the rover's own flight, the sky and
the picture's bend agree on about the space between worlds.

| Name | What it is |
| --- | --- |
| `SPACE` | One table: the height at which a world's ground leaves the picture (`swap`), the blend of the look, the band a rover that flies itself is kept in (`funnel`, `floor`, `ceiling`, `box`), where the two ships dock (`orbit`, `tether`), which worlds pass on a way (`pass`), how many globes hang round a flying rover (`field`), the launch plate (`plate`), and how the picture changes over (`centre`, `swing`, `thin`, `veil`, `dip`). |
| `FIELD` | `Record<WorldId, { radius, top }>`: how large each world is staged in open space and how high its top stands. |
| `SUNK` | A `Float32Array` of three: where the world on show is drawn off its own place (x, y, z). Written by `src/world/space/` alone, zero outside a ship's climb or landing and a rover's own flight over the ring; read by the edge system, the far-cull, the camera's subject and, as the uniform `zemanisterSunk` (`SUNK_UNIFORM`), by shaders. |
| `swapHeight(radius)` | The height over a world of that radius at which its ground gives way to its globe. |
| `globeRadius(radius)` | The radius of the globe that hangs under a world's disc at the hand-over. |
| `passers(from, to, centers, all?)` | The worlds that pass on the way between two worlds, in the order they are passed, as a new array of `Passer`. Pure: `centers` is `CENTERS`. |

**`Passer`**: one world that passes the windows on a trip

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `WorldId` | The world. |
| `along` | `number` | How far along the way it is passed, 0 to 1. |
| `miss` | `number` | Metres off the straight line between the two centres. |
| `side` | `1 \| -1` | Right or left of the way. |

**The two ships** (`src/contract/ship.ts`): the closed sets a ship is described with. The
interfaces a ship and a flight implement are in [3.10](#310-ships-trips-and-open-space).

| Name | Values | What it names |
| --- | --- | --- |
| `ShipId` | `'liner' \| 'lander'` | The Mars ship and the Moon lander. |
| `FlightWay` | `'ship' \| 'rover'` | How a trip is made. |
| `ShipPart` | `'ramp' \| 'mate' \| 'cargo' \| 'gangway' \| 'legs'` | A part that opens or folds, set from 0 (shut or stowed) to 1 (open or out). |
| `ShipAnchor` | `'approach'`, `'foot'`, `'sill'`, `'well'`, `'berth'`, `'helm'`, `'watch'`, `'mate'`, `'gangway'`, `'plaque'`, `'nozzles'`, `'middle'`, `'top'` | A named point of a ship, asked with `Ship.anchor`. |

**The ring** (`src/contract/ring.ts`): the Wheel's strip and the arithmetic of its roll. The
world as it stands is flat; the picture rolls it (slot 5 of the bend's uniform,
[3.6](#36-rover-input-camera-and-interaction)). The strip's length is exactly two pi times its
radius, so a point and its image one length on are drawn at the same place.

| Name | What it is |
| --- | --- |
| `RING` | The strip's measures (`world`, `lattice`, `steps`, `length`, `radius`, `width`, `margin`), where the rover is carried from one end to the other (`hold`, `slack`), what keeps clear of the two ends (`clear`, `stand`, `herd`), the level column round the roll's centre (`flat`, `craft`, `pad`), how near an end the stream also builds round the rover's image (`mirror`), the `spin`, what holds the lens and the rover inside (`lens`, `wall`), and how a craft leaves the ring (`rise`, `out`, `band`, `draught`). |
| `ROLL` | The roll as it stands: `{ active, centre, flat, floor, slide, middle }`. Written once a frame by `src/core/ring.ts`; `active` is false wherever no ring is on show. The three numbers a trip sinks and slides a ring by (`floor`, `slide`, `middle`) are written a second time, ahead of it, by `src/world/space/handover.ts`. |
| `ringOf(world)`, `ringLength(world)` | `RING` or `null`, and the strip's length or 0: the test for "is this world a ring". |
| `ringImage(world, x, z, out)` | Where a point is carried to when it goes round the ring (one length along `z`). |
| `ringNear(z, ref)` | `z` moved by whole lengths to its image nearest `ref`, while a ring is in the picture. |
| `ringShare(along, flat)`, `ringMap(y, z, out)` | The shader's arithmetic on the CPU: how much of the roll a point takes, and where the picture draws it. |
| `ringRise(d)`, `ringRiseAt(x, z)` | How high the drawn floor stands over the flat one. |
| `ringCentre(roverZ, padZ, out)` | Where the roll's centre lies and how wide its level column is, for a rover and a pad. |
| `ringAway(altitude, out)` | How a craft that climbs stands to the ring in the picture: the ring down under it, then away to the west. |

**The seat** (`src/contract/seat.ts`): the rover's own eye.

| Name | What it is |
| --- | --- |
| `CameraView` | `'chase' \| 'cockpit'`: the visitor's view of the rover, from behind it or from the camera on its mast. |
| `SEAT` | Where the head turns (`pivot`), where the eye is from there (`up`, `ahead`), what of the rover the lens must stay out of (`gear`, `mast`, `skull`, `roof`, `ball`, `crest`), and `outside`: the ids of the activities that are played at the bumper, for which the seat stands down. |

**Ghosts** (`src/contract/ghost.ts`): what an activity says to have its best run kept, and how a
kept run is stored.

| Name | What it is |
| --- | --- |
| `GhostSpec` | `{ course: number }`: the value of `ActivityDef.ghost`. |
| `GHOST` | The numbers the recorder and the replay agree on (the sample rate, the longest run, the fades by the rover and by the lens, and `epoch`, raised when the rover is retuned so that every kept ghost goes). |
| `StoredGhost` | One kept run as it is stored: `{ v: 1, e, c, t, n, r, d }` (format, epoch, course, result, samples, samples a second, the samples as base64). |
| `GHOST_KEYS` | `{ index, run }`: the key of the index and the prefix of one entry per activity id ([4.3](#43-the-games-keepers-in-detail)). |

**The rover's outfit** (`src/contract/outfit.ts`): what the passport's stamps earn the rover.

| Name | What it is |
| --- | --- |
| `Livery` | One paint: `{ hull, shade, accent }`, three colours. |
| `STOCK` | The rover's paint as it starts. |
| `LIVERIES` | `Record<WorldId, Livery>`: the paint each world's stamp earns. The home world's is `STOCK`. `checkWorlds` holds every paint to stand off its own world's ground. |
| `Fitting` | `'pennant' \| 'lamps' \| 'lights'`: the three things that come with a count of stamps. |
| `OutfitChoice` | What the visitor wants, and what is stored (below). |
| `OutfitWorn` | What the rover wears: the choice held against the passport (below). |
| `RoverOutfit` | What `RoverApi.wear` is handed (below). |
| `RoverOutfitState` | `RoverApi.outfit`: what is worn and how it is drawn right now (below). |
| `PAINT`, `PaintRole`, `PaintTags` | What a vertex colour of the rover's model stands for (`fixed`, `hull`, `shade`, `accent`), and the tags `src/vehicle/mesh.ts` leaves on a geometry so that `src/vehicle/outfit.ts` can repaint it. |
| `OUTFIT` | The stamp counts at which the pennant and the lamps are earned (`pennantAt`, `lampsAt`), `lightsAt` (the lights come with every world's stamp: `checkWorlds` holds this number, the count of lights and the pennant's spans to the number of worlds), and the measures of the three fittings. |

**`OutfitChoice`** and **`OutfitWorn`**: what is wanted, and what is worn

| Field | Type | Meaning |
| --- | --- | --- |
| `OutfitChoice.paint` | `'newest' \| WorldId` | The paint wanted: one world's, or `'newest'`. |
| `OutfitChoice.pennant`, `lamps`, `lights` | `boolean` | The three switches. All on for a first visit. |
| `OutfitChoice.told` | `boolean` | The hint that the outfit can be changed in the passport has been said. |
| `OutfitWorn.paint` | `WorldId` | The paint worn, by its world. The home world's is the stock paint. |
| `OutfitWorn.pennant`, `lamps`, `lights` | `boolean` | Each fitting is worn where it is both wanted and earned. |

**`RoverOutfit`**: what `RoverApi.wear` is handed

| Field | Type | Meaning |
| --- | --- | --- |
| `livery` | `Livery` | The paint. |
| `pennant` | `readonly string[] \| null` | The pennant's band colours, hoist first: from one band to one per world. `null`: no pennant. |
| `lamps` | `boolean` | The bright lamps. |
| `lights` | `readonly string[] \| null` | One colour per light, one light per world. `null`: none. |

**`RoverOutfitState`**: `RoverApi.outfit`, one live object

| Field | Type | Meaning |
| --- | --- | --- |
| `livery` | `Livery` | The paint worn. |
| `blend` | `number` | 0 to 1: how far a change of paint has turned; 1 at rest. |
| `bands` | `number` | Bands flown on the pennant; 0: none. |
| `fly` | `{ x, y, z }` | Where the pennant points, a unit vector in the chassis's axes. |
| `lamps` | `boolean` | The lamps are worn. |
| `lights` | `number` | 0, or one per world. |
| `turn` | `number` | The turn of the ring of lights, radians. |
| `wrote` | `number` | Vertices rewritten on the last frame. |

**The Grand Tour** (`src/contract/tour.ts`): one clock from the first landing place's ring of
lights the rover drives onto until it has driven onto the ring of every world.

| Name | What it is |
| --- | --- |
| `TourPhase` | `'idle' \| 'armed' \| 'running' \| 'done'`. |
| `TourRun` | One finished tour (below). |
| `StoredTour` | What is kept of the times: `{ v: 1, e, best, last, runs, told }`. |
| `StoredTourGhost` | The best run's ghost: `{ v: 1, e, t, legs, flights }`. `legs` holds one recorded lane a world; `flights` the legs flown by the rover itself. |
| `TOUR_KEYS` | `{ run, ghost }`: the two storage keys. |
| `TOUR` | Where the ring lies on a landing lane and how near counts as on it (`dial`), what a reset costs (`reset`, `resetAloft`), how long an armed tour waits (`armedFor`), the reckoning of the suggested way (`leg`), what the ghost keeps (`ghost`), the medal marks (`medals`) and `epoch`, raised when travel is retimed so that kept times are dropped. |

**`TourRun`**: one finished tour

| Field | Type | Meaning |
| --- | --- | --- |
| `time` | `number` | Seconds on the clock at the last stop, penalties included. |
| `at` | `number` | When it was finished, as `Date.now()` gives it. |
| `order` | `readonly WorldId[]` | The worlds in the order they were toured: every world once. |
| `splits` | `readonly number[]` | The clock at each stop of `order`, rising: 0 first, `time` last. |

**Meteor showers** (`src/contract/meteors.ts`): what a fresh crater is, and a world's showers.

| Name | What it is |
| --- | --- |
| `FreshCrater` | One bowl dug into a field world's ground after it was built: a meteor's crater (below). |
| `FRESH` | What a sane bowl is (`radius`, `depth`, `rim`), how far it changes the ground (`reach`, `wobble`), where one may lie (`edge`, `berth`, `discs`), how many stones a landing leaves (`stones`), `epoch`, and `key`: the storage key. |
| `freshReach(radius)`, `freshShape(radius, roll, lip)` | How far a bowl changes the ground, and its depth and lip by the formula of the world's own seeded craters. |
| `ShowerDef` | A world's showers as data (below). One per world that has showers, in `src/worlds/<id>/showers.ts`. |

**`FreshCrater`**: one bowl, in scene coordinates

| Field | Type | Meaning |
| --- | --- | --- |
| `x`, `z` | `number` | Its centre. |
| `radius` | `number` | Its radius. |
| `depth`, `rim` | `number` | Depth of the bowl below the ground round it, and height of its lip above it. |

**`ShowerDef`**: a world's showers. Its seconds are seconds of free time.

| Field | Type | Meaning |
| --- | --- | --- |
| `world` | `WorldId` | The world the showers fall on. |
| `first`, `every` | `readonly [number, number]` | The wait before the first shower of an arrival, and between showers: from, to. |
| `big`, `small` | `number` | Rocks in one shower: those that dig, and those that only flash. |
| `radius` | `readonly [number, number]` | Radius of a big one's crater: from, to. |
| `dig` | `number` | Craters dug in one visit at the most. How many are kept is the ground's (`craters.fresh.keep`). |
| `colors` | `{ streak, ring, ember }` | The colours of the streaks, of the ring and column, and of the ember. |

**The reader's checklist** (`src/contract/checklist.ts`): what an admissions reader is counted
through on Ceres, on the college link.

| Name | What it is |
| --- | --- |
| `CHECKLIST_WORLD` | `'ceres'`: the world the application stands on. |
| `ChecklistGroupId` | `'chapter' \| 'why' \| 'achievements' \| 'teams' \| 'projects'`, in reading order. |
| `ChecklistItem` | One card of the application (below). |
| `ChecklistGroup` | The items of one part of the application, under a name (below). |
| `ChecklistPlace` | Where a group stands in the world (below). Told by Ceres's pack in `'ui:checklist'`. |
| `CHECKLIST` | The reading rate and the least and most a card has to be up, how many items of a group the world has room for (`shown`), how many marks are read back (`kept`, `markChars`), and the timings of the HUD's marker. |
| `readSeconds(words)` | Seconds a card of that many words has to be up. |
| `checklistOf(content)` | The application as groups of items, in reading order: a new array on every call, a group with no item left out. |

**`ChecklistItem`**, **`ChecklistGroup`** and **`ChecklistPlace`**

| Field | Type | Meaning |
| --- | --- | --- |
| `ChecklistItem.key` | `string` | `'<group>:<index>'`: its place in the content. Unique. |
| `ChecklistItem.mark` | `string` | What is kept: its place (the index, or a project's id) and a hash of its words. |
| `ChecklistItem.group`, `index` | `ChecklistGroupId`, `number` | The group it belongs to and its place in it. |
| `ChecklistItem.title` | `string` | The card's title, as the content has it. |
| `ChecklistItem.seconds` | `number` | How long its card has to be up to count as seen: `readSeconds` of the words of its title and body. |
| `ChecklistGroup.id` | `ChecklistGroupId` | The group. |
| `ChecklistGroup.title`, `short` | `string` | Its name in full and in a word: labels of the interface, not the owner's words (the chapter's is its own title). |
| `ChecklistGroup.placeholder` | `boolean` | Its section is still a placeholder: listed and marked, never counted (but for `?checklist=drafts`). |
| `ChecklistGroup.items` | `readonly ChecklistItem[]` | Its items, in order. |
| `ChecklistPlace.group` | `ChecklistGroupId` | The group that stands there. |
| `ChecklistPlace.x`, `z` | `number` | Where it stands in the world. |
| `ChecklistPlace.radius` | `number` | The ground it has to itself: the rover is "here" inside it. |
| `ChecklistPlace.color` | `string` | The colour it is lit in. |

**Planting** (`src/contract/mark.ts`): what a visitor plants, and the law it grows by between
visits.

| Name | What it is |
| --- | --- |
| `MARK` | The numbers of the feature: seeds a world (`perWorld`), when a seed is offered and how the offer takes no for an answer, where the spot is, the days to full growth (`days`), how long a new plant is tender and cannot be broken (`tender`), and the ring of light on the ground (`collar`). |
| `MARK_KEY` | The storage key. |
| `MarkRecord` | One planted thing as it is stored, a tuple: `[world, species, east, south, planted, heading, full]`. Its size is not stored: it follows from its age. |
| `StoredMarks` | What is kept: `{ v: 1, p: MarkRecord[], seen, told }`. |
| `Mark` | One planted thing as the game and the interface read it (below). |
| `markDays`, `markGrowth`, `markFirst`, `markStart`, `markShare`, `markHeight`, `markStage` | The law, as pure functions of the time of planting and the clock: a plant's age in days, the share of its full height it stands at, its height, its stage (0 to 4). |
| `MARK_NAMES`, `markName(species)`, `withArticle(name)` | The singular name of every species that can take root, by species id. |

**`Mark`**: one planted thing. The keeper (`src/core/marks.ts`) alone writes it.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | `'<world>:<the second it was planted>'`: unique, and the same for as long as the page lives. |
| `world` | `WorldId` | The world it stands on. |
| `species` | `string` | The species' id among its world's plants. |
| `east`, `south` | `number` | Metres east and south of its world's centre, so that a world may be moved in the scene. |
| `planted` | `number` | Seconds since 1970 when it was planted. |
| `heading` | `number` | Radians. |
| `full` | `number` | The height it grows to, metres. |
| `asleep` | `boolean` | It is kept but does not stand: its spot was built over with no clear ground near, or nothing of its world's grows there any more. Known only for a world the rover has been on in this visit, and not stored. |

**The workshop** (`src/contract/workshop.ts`): the place on Ceres where the visitor throws
switches to see how the site is built, as far as code outside its own files must know it.

| Name | What it is |
| --- | --- |
| `WORKSHOP` | `project` (the id of the content's project that is this site itself), `zone` (where a quick trip to it ends), `site`, `road`, `key` (the storage key) and `at` (where it stands, from Ceres's centre). |
| `LeverId` | `'wire' \| 'shapes' \| 'meter' \| 'bend' \| 'cells' \| 'post'`: the six switches. |
| `WORKSHOP_CALL` | `{ due }`: one flag of state. Set by the Moon's bay of this project as it asks for the trip, read and cleared by the workshop once the rover is free on Ceres. |

**The frame budget** (`src/contract/budget.ts`): what a frame may cost.

| Name | What it is |
| --- | --- |
| `FrameBudget` | `{ calls, triangles }`: draw calls and triangles of a whole frame. |
| `VIEW_BUDGET` | One `FrameBudget` per quality tier. |
| `WORLD_BUDGET` | A world's own budget where it differs (the Moon's). |
| `viewBudget(world, tier)` | The budget in force for a world and a tier. The workshop on Ceres shows it beside the live counts. |

### Where to look

- `src/contract/ids.ts`: the two closed sets of ids.
- `src/contract/world.ts`: `WorldCore`, `WorldDef`, `ZoneDef`, `SpawnDef`, `PadDef`, `MapHints`, `ViewHints`.
- `src/contract/ground.ts`: every ground type, `SurfaceKind`, `NO_GROUND`.
- `src/contract/sky.ts`, `src/contract/sound.ts`, `src/contract/score.ts`, `src/contract/feel.ts`, `src/contract/words.ts`, `src/contract/life.ts`: one block each.
- `src/contract/stream.ts`: `SiteDef`, `SiteHandle`, `StreamLayer`, `StreamCell`, `StreamChunk`, `STREAM`.
- `src/contract/edge.ts`, `src/contract/lean.ts`, `src/contract/ring.ts`: the rules and constants of the three ways the picture is bent (`EDGE`, `LEAN`, `RING`).
- `src/contract/ship.ts`, `src/contract/space.ts`, `src/contract/wormhole.ts`: travel.
- `src/contract/ghost.ts`, `src/contract/outfit.ts`, `src/contract/seat.ts`, `src/contract/tour.ts`, `src/contract/meteors.ts`, `src/contract/checklist.ts`, `src/contract/mark.ts`, `src/contract/workshop.ts`, `src/contract/budget.ts`: one feature each.
- `src/types.ts`: `ActivityDef`, `WorldPack`, `WorldHost`, `System`, `GroundProvider`, `WaterBodyDef`.
- `src/worlds/index.ts`, `src/worlds/layout.ts`, `src/worlds/rocket.ts`, `src/worlds/liner.ts`, `src/worlds/palette.ts`, `src/worlds/check.ts`.
- `src/worlds/<id>/def.ts` and the files beside it: the data of one world.
- `src/config.ts`: the re-exports, `CONFIG`, `ROCKET`.

---

## 3. The runtime model

This section describes the objects that exist while the game runs and how they hold each
other. How they behave over time (boot, the frame, a trip) is in [flows](flows.md); how the
systems are built and what each does is in [architecture](architecture.md).

Two ideas come first.

A **system** is one module of the game: an object with up to three methods (`fixedUpdate`,
`update`, `dispose`; see `System` in [2.11](#211-pack-entities)) made by a factory
`createX(ctx)`. The rover is a system; so are the sky, the audio and each place of a world.

**There is one scene and one physics world.** Every world stands round its own centre in the
same coordinates, so "which world is this on" is a fact about a position (`worldAt`), and "the
world the rover is on" is one field (`ctx.worlds.current`). Only the shown world's group is
drawn, so nothing lives at the scene's root but the rover, the two ships and global effects.

A third idea is used by several newer features: a **module-level keeper**. The passport, the
rover's outfit, the Grand Tour, the reader's checklist and the planted marks are each one
exported object (`passport`, `outfit`, `tour`, `checklist`, `marks`) that reads its own store
on first use and needs no game. The interface reads the same object the game does, and the
page view can show it where the 3D world could not start. Where such a keeper also has work to
do every frame, a system beside it (`createPassport`, `createOutfit`, `createTour`,
`createMark`) is installed in the update order.

### 3.1 Diagram: the game, the context and the systems

The game owns the update order; the context is what every system is handed.

```mermaid
erDiagram
    Game ||--|| GameContext : "ctx"
    Game ||--o{ Entry : "entries, the update order"
    Entry ||--|| System : "system"
    Entry }o--o| WorldDef : "world, optional"
    Entry }o--o| Site : "site, optional"
    GameContext ||--|| GameState : "state"
    GameContext ||--|| EventBus : "events"
    GameContext ||--|| PortfolioContent : "content"
    GameContext ||--|| PhysicsApi : "physics"
    GameContext ||--|| InteractionApi : "interactions"
    GameContext ||--|| QualityApi : "quality"
    GameContext ||--|| ActivitiesApi : "activities"
    GameContext ||--|| WorldsApi : "worlds"
    GameContext ||--|| BreakablesApi : "breakables"
    GameContext ||--|| StreamApi : "stream"
    GameContext ||--o| InputSystem : "input"
    GameContext ||--o| SkySystem : "sky"
    GameContext ||--o| TerrainSystem : "terrain"
    GameContext ||--o| WaterSystem : "water"
    GameContext ||--o| FlightSystem : "flight"
    GameContext ||--o| RoverSystem : "rover"
    GameContext ||--o| CameraSystem : "cameraRig"
    GameContext ||--o| AudioSystem : "audio"
    GameContext ||--o| PhotoApi : "photo"
    QualityApi ||--|| QualitySettings : "settings"

    Game {
        boolean ready
        number fps
        string_list failures
    }
    Entry {
        string name PK
        WorldId world FK "optional"
        number turn
        number slot
        number faults "optional"
        boolean dead "optional"
    }
    GameContext {
        URLSearchParams params
        boolean debug
        boolean isTouch
        boolean reducedMotion
    }
    GameState {
        boolean started
        boolean paused
        boolean inputLocked
        ZoneId zone "or null"
        boolean cinematic
        boolean transit
        boolean photo
        boolean inspecting
    }
    QualitySettings {
        QualityTier tier
        number pixelRatio
        boolean shadows
        number shadowMapSize
        boolean bloom
        number detail
    }
```

The eight systems drawn with "zero or one" (`input` to `audio`) are **slots**: fields of the
context that are filled as each system is built, in a fixed order (`Slot` in
`src/core/game.ts`). The type declares them as always there; in fact a slot is empty until
its system is installed and stays undefined if that system failed to build, which is why code
guards the optional ones (`ctx.flight?.`). `photo` is the one field the type itself marks
optional: the interface fills it in when it is built.

### 3.2 The game and the context

**`Game`** (`src/core/game.ts`): the one object that builds everything and runs the frame loop

| Field | Type | Meaning |
| --- | --- | --- |
| `ctx` | `GameContext` | The context handed to every factory. |
| `failures` | `string[]` | What went wrong, by name: a system that failed to build (its install name), a system that threw while stepped (`'<name>:update'`, `'<name>:fixedUpdate'`), a place whose build failed (`'site:<id>'`), a pack whose build failed (`'<world id>:pack'`) and a stream layer that threw (`'stream:<layer id>'`). The game goes on without each. |
| `ready` | `boolean` | The first frames have been drawn; `'ready'` has been emitted. |
| `fps` | `number` | Frames per second, measured once a second. |
| `entries` (private) | `Entry[]` | Every installed system, in the order they are stepped. |
| `worldStart`, `worldEnd` (private) | `number` | The bounds of the block of `entries` in which the worlds' systems run: just before the rover. |
| `pipeline` (private) | `RenderPipeline \| null` | The post-processing chain; when present the game calls it instead of `renderer.render`. |
| `accumulator`, `elapsed`, `fixedSteps`, `renderedFrames` (private) | `number` | The clocks of the loop. |
| `skipped` (private) | `ReadonlySet<string>` | The names given with `?skip=`: installs to leave out. |
| `drawn` (private) | `{ calls, triangles }` | Draw calls and triangles of the last frame drawn, all passes together. |
| `farCull` (private) | `Entry \| null` | The far-cull's entry: the one system that keeps its turn in photo mode. |
| `stepping` (private) | `{ count, done } \| null` | A test stepping the paused game by hand through the debug API; `null` for a visitor, always. |

The game also holds the concrete core services it created (`Physics`, `Quality`,
`Interactions`, `ActivitiesSystem`, `BreakablesSystem`, `StreamSystem`, `WorldsSystem`); the
context exposes the same objects through their public interfaces.

**`Entry`** (`src/core/worlds.ts`): one system in the update order

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | `string` | The name it was installed under. |
| `system` | `System` | The system itself. |
| `world` | `WorldId`, optional | The world it belongs to: updated while that world is shown, stepped while it is current. Absent: always. |
| `site` | `Site`, optional | The place it belongs to: it rests while the place sleeps. |
| `turn`, `slot` | `number` | Where it sorts among the worlds' systems: its world's turn, then the pack's own order. |
| `faults` | `number`, optional | Times its `update` or `fixedUpdate` threw. |
| `dead` | `boolean`, optional | The loop has given it up. Only a world's or a place's system can be: it is left out once it has thrown repeatedly, so that the rest of its world goes on (`Game.fault`). |

**The update order.** `entries` is filled in this order (`Game.create`, `src/main.ts`,
`Game.start`):

| Position | Name of the entry | Installed by |
| --- | --- | --- |
| 1 | `activities` | `Game.create` (first, so a run's clock has ticked before the places read it) |
| 2 | `passport` | `Game.create` |
| 3 | `ui` | `src/main.ts`, before anything else is built |
| 4 to 8 | `input`, `sky`, `terrain`, `water`, `flight` | `src/main.ts`, each into its slot. The flight's factory is handed a `FlightKit` made on the spot: the two ships, open space, the pad effects and the factory of the rover's own flight ([3.10](#310-ships-trips-and-open-space)) |
| the worlds' block | the home pack's systems, then the systems of every world loaded later | `game.home(MOON_PACK)`, and `Game.place` for each later system |
| after it | `rover`, `camera` (slot `cameraRig`), `edge`, `lean`, `ring`, `audio`, `ghosts`, `companion`, `mark`, `outfit`, `tour` | `src/main.ts`, in that order |
| optional | `gallery`, `rocketlab`, `lifelab`, `soundlab` | `src/main.ts`, only with their URL parameters |
| last | `interactions`, `breakables`, `farcull` | `Game.start` |

A system with a `world` gets `fixedUpdate` only while that world is the current one and
`update` only while it is the shown one; a system with a `site` gets neither while the site is
asleep (`Game.fixedStep`, `Game.updateAll`).

**`GameContext`** (`src/types.ts`)

| Field | Type | Meaning |
| --- | --- | --- |
| `canvas` | `HTMLCanvasElement` | The canvas the world is drawn on. |
| `renderer` | `THREE.WebGLRenderer` | The renderer. |
| `scene` | `THREE.Scene` | The scene. For a world's own systems this is that world's group standing in for it. |
| `camera` | `THREE.PerspectiveCamera` | The one camera. |
| `events` | `EventBus<GameEvents>` | The event bus ([section 5](#5-the-catalogue-of-events)). |
| `physics` | `PhysicsApi` | The physics world and helpers for static and dynamic bodies. |
| `rapier` | `typeof RAPIER` | Shorthand for `physics.rapier`. |
| `interactions` | `InteractionApi` | Things the rover can drive up to. |
| `quality` | `QualityApi` | The quality tier and its settings. |
| `activities` | `ActivitiesApi` | Timed and scored challenges. |
| `worlds` | `WorldsApi` | The worlds and which one the rover is on. |
| `breakables` | `BreakablesApi` | Props that break when rammed. |
| `stream` | `StreamApi` | Background building by cell and by place. |
| `content` | `PortfolioContent` | The content ([section 1](#1-the-content-model)). |
| `state` | `GameState` | The shared state flags ([3.13](#313-the-state-flags)). |
| `params` | `URLSearchParams` | The URL query parameters ([4.6](#46-url-parameters-and-the-hash)). |
| `debug` | `boolean` | `?debug` is present. |
| `isTouch` | `boolean` | Primary input is touch (coarse pointer). |
| `reducedMotion` | `boolean` | The visitor asked for reduced motion (the media query, or `?motion=reduced`). |
| `input` | `InputSystem` | Slot. The live driving axes. |
| `sky` | `SkySystem` | Slot. The look of the sky, the light and the haze. |
| `terrain` | `TerrainSystem` | Slot. The ground of every world. |
| `water` | `WaterSystem` | Slot. Bodies of water. |
| `flight` | `FlightSystem` | Slot. The two ships and every trip between worlds. |
| `rover` | `RoverSystem` | Slot. The rover. |
| `cameraRig` | `CameraSystem` | Slot. The camera rig. |
| `audio` | `AudioSystem` | Slot. Sound. |
| `photo` | `PhotoApi`, optional | Photo mode. The interface installs it when it is built. |

Everything from `canvas` down to `reducedMotion` exists from the start: `Game.create` makes it
before any factory runs. The eight slots fill as the world is built, in the order `input`,
`sky`, `terrain`, `water`, `flight`, then the home world's pack, then `rover`, `cameraRig`,
`audio`. A factory may only rely on what was installed before it.

**`QualitySettings`** and **`QualityApi`** (`src/types.ts`; implemented by `Quality` in `src/core/quality.ts`)

| Field | Type | Meaning |
| --- | --- | --- |
| `QualitySettings.tier` | `QualityTier` | `'low'`, `'medium'` or `'high'`. |
| `pixelRatio` | `number` | Device pixel ratio actually used by the renderer. |
| `shadows` | `boolean` | Shadows are drawn. |
| `shadowMapSize` | `number` | Size of the shadow map. |
| `bloom` | `boolean` | Bloom is on. |
| `detail` | `number` | Multiplier for particle counts and other optional detail, 0 to 1. |
| `QualityApi.settings` | `Readonly<QualitySettings>` | The live settings object, mutated in place when the tier changes. |
| `QualityApi.pinned` | `boolean` | The tier was chosen by the visitor or a URL parameter; auto-tuning then stays off. |
| `QualityApi.reach` | `number` | A multiplier, from `STREAM.minReach` to 1, on how far round the rover the stream builds: what the frame watchdog has left of it. |
| `QualityApi.set(tier, pinned?)` | | Change the tier; emits `'quality:change'`. |

The values of the three tiers are the table `TIERS` in `src/core/quality.ts`.

### 3.3 Diagram: worlds, places and the stream

What the loader keeps for each world, and what the stream keeps for each layer.

```mermaid
erDiagram
    WorldsSystem ||--|{ WorldRecord : "one per WorldId"
    WorldRecord ||--|| WorldDef : "def"
    WorldRecord ||--|| WorldRoot : "root, a group in the scene"
    WorldRecord ||--o| WorldPack : "pack"
    WorldRecord ||--o{ Site : "sites"
    WorldRecord ||--o{ Entry : "entries"
    Site ||--o{ Entry : "entries"
    Site ||--|| SiteGroup : "group, hidden until whole"
    StreamSystem ||--o{ LayerEntry : "one per registered layer"
    LayerEntry ||--|| StreamLayer : "layer"
    LayerEntry ||--o{ CellSlot : "slots, by cell key"
    CellSlot ||--|| StreamCell : "cell"
    CellSlot ||--o| StreamChunk : "chunk"
    StreamSystem ||--o{ Job : "run"
    StreamSystem ||--o{ Hold : "warm"
    StreamSystem ||--o{ Waiter : "breath"
    StreamSystem ||--o| StreamFocus : "setFocus"

    WorldsSystem {
        WorldDef current
        WorldId shown "or null"
        boolean travelling
        boolean loading
    }
    WorldRecord {
        WorldLoadState state
        boolean sealed
        string phase "boot, load or idle"
        number done
        number total
    }
    Site {
        string id PK
        WorldId world FK
        SiteState state
        boolean awake
        boolean claimed
        boolean eager
        number wake
        number slot
    }
    LayerEntry {
        boolean exact
        number near
        number far
        number cost
        number failures
        boolean removed
        boolean broken
    }
    CellSlot {
        number key PK
        number state "waiting, building, built or gone"
        boolean empty
        number rank
    }
    StreamFocus {
        WorldId world FK
        number x
        number z
    }
    Job {
        string label
        number rank
        number cost
    }
    Hold {
        number x
        number z
        number deadline
        number until
    }
    Waiter {
        string label
    }
```

Names in this diagram: `WorldRecord` is an interface private to `src/core/worlds.ts`. Inside
`src/core/stream.ts` the per-layer record is called `Entry` and the per-cell record `Slot`;
the diagram calls them `LayerEntry` and `CellSlot` to keep them apart from the game's `Entry`.
`WorldRoot` and `SiteGroup` are diagram names for `THREE.Group` objects.

### 3.4 Worlds, places and the stream

**`WorldsApi`** (`src/types.ts`; implemented by `createWorlds` in `src/core/worlds.ts`)

| Field | Type | Meaning |
| --- | --- | --- |
| `current` | `WorldDef` | The world the rover is on. |
| `shown` | `WorldId \| null` | Which world is drawn: normally the current one. None is in open space. During a trip only `src/world/space/` chooses it. |
| `travelling` | `boolean` | A trip between worlds is in the air: a ship's from lift-off to touchdown, the rover's own flight from wheels up to wheels down. `Space.open` sets it and `Space.close` clears it. |
| `loading` | `boolean` | Some world is being loaded right now. |
| `at(x, z)` | returns `WorldDef` | The world whose ground lies under a point. |
| `unlocked(id)` | returns `boolean` | The visitor has landed there at least once, or the world is the home world, or its definition is `open`. Kept between visits. |
| `enter(id, opts?)` | | Make a world the current one. Emits `'world:change'`, and `'world:unlock'` on a first landing. Refused while the world is not loaded. With `{ carried: true }` the rover was not placed there but rode in a ship or flew: the world is not shown yet, and `'world:change'` says `carried`, on which nothing cuts. |
| `state(id)`, `loaded(id)` | `WorldLoadState`, `boolean` | Where the world's code stands. |
| `load(id, opts?)` | returns `Promise<boolean>` | Build a world the first time it is needed. Never rejects. |
| `prefetch(id)` | returns `Promise<boolean>` | Fetch the pack's code and build nothing. |
| `site(id)`, `sites(world)` | `SiteHandle \| null`, `readonly SiteHandle[]` | The declared places of a loaded world. |
| `unload(id)` | returns `boolean` | Debug only: tear a world down. |
| `root(id)` | returns `THREE.Group` | The group a world's own things hang under. One exists for every world from the start. |
| `show(id)` | | Choose which world is drawn. |

**`WorldLoadState`** (`src/types.ts`) is `'unloaded' | 'loading' | 'ready' | 'failed'`.

**`WorldRecord`** (private to `src/core/worlds.ts`): what the loader keeps per world

| Field | Type | Meaning |
| --- | --- | --- |
| `def` | `WorldDef` | The world's data. |
| `root` | `THREE.Group` | The world's group, named `world:<id>`; visible only while the world is shown. |
| `state` | `WorldLoadState` | Where its code stands. The home world starts `'ready'`. |
| `loading` | `Promise<boolean> \| null` | The load in flight, shared by everyone who asks meanwhile. |
| `pack` | `WorldPack \| null` | Its code, once fetched. |
| `fetching` | `Promise<WorldPack \| null> \| null` | The fetch in flight. |
| `ctx` | `GameContext \| null` | The game's context with this world's group for a scene. |
| `sites` | `Site[]` | Its declared places. |
| `entries` | `Entry[]` | Every system of the world, the places' included, in the order they were built. |
| `sealed` | `boolean` | `pack.build` has returned: no more places may be declared. |
| `slots`, `turn` | `number` | Counters that place its systems in the update order. |
| `phase` | `'boot' \| 'load' \| 'idle'` | Whether it is being built behind the loading card, by a lazy load, or neither. |
| `done`, `total` | `number` | Steps done and steps expected, for the progress. |
| `watchers` | functions | The `onProgress` callbacks of the callers of `load`. |

**`Site`** (`src/core/worlds.ts`; implements `SiteHandle`): a place of a world at run time

| Field | Type | Meaning |
| --- | --- | --- |
| `id`, `world`, `center`, `radius` | | As `SiteHandle`. |
| `state` | `SiteState` | `'waiting'`, `'building'`, `'ready'` or `'failed'`. Each change is announced with `'site:state'`. |
| `awake` | `boolean` | Its systems are being stepped. |
| `claimed` | `boolean` | Somebody is building it or about to. |
| `wake`, `eager`, `label`, `slot` | | From its `SiteDef`, and its place in the pack's order. |
| `group` | `THREE.Group` | What it draws hangs here, named `site:<id>`, hidden until it is whole. |
| `entries` | `Entry[]` | The systems its build installed. |
| `build` | function | The pack's builder for it. |
| `buildMs`, `blockMs`, `compileMs`, `uploadMs`, `uploadWorst` | `number` | What its build cost (reported by the debug API as `SiteReport`). |
| `mark` | `number` | When its build last came back from a pause: what `blockMs` is measured from. |
| `done`, `settle` | `Promise<boolean>`, function | `done` settles when the site is built or has failed; `settle` is the function that settles it. |
| `ensure()` | returns `Promise<boolean>` | As `SiteHandle`: resolves once it is built, and moves it to the front of the queue. |

**`StreamApi`** (`src/contract/stream.ts`; implemented by `createStream` in `src/core/stream.ts`)

| Member | Meaning |
| --- | --- |
| `cell` | The edge of a cell (`STREAM.cell`). |
| `add(layer)` | Register a layer; returns its removal. |
| `setFocus(focus)` | Build round somewhere other than the rover; `null` follows the rover again. |
| `warm(focus?)` | Resolves when every layer's cells near a point are built. For whoever holds a curtain. |
| `solid(x, z)`, `ready(x, z)` | Whether every exact layer's cell, or every layer's cell, under a point is built. |
| `setShare(share)` | How much of what the pooled meshes hold is drawn, 0 to 1. A trip thins the dressing out as the ground falls away and fills it in on the way down; nothing is built or released by it. |
| `run(job, opts?)` | Run a generator inside the shared frame budget. |
| `breath(label?)` | Resolves when the background has time. |
| `park(world)` | Release every cell of a world. |
| `stats()` | A `StreamStats` object (reused): cells built and waiting, sites built and waiting, milliseconds spent, the worst step, the reach in force, and so on. |

The stream's own records (private to `src/core/stream.ts`):

| Record | Fields | Meaning |
| --- | --- | --- |
| `Entry` (diagram: `LayerEntry`) | `layer`, `world`, `exact`, `near`, `far`, `slots`, `cost`, `failures`, `removed`, `broken` | One registered layer and its cells. `broken`: one of its cells never finished, so it is asked for nothing more. |
| `Slot` (diagram: `CellSlot`) | `entry`, `key`, `cell`, `cx`, `cz`, `state`, `chunk`, `work`, `empty`, `rank`, `steps`, `took` | One layer's cell. `state` is one of the constants `WAITING`, `BUILDING`, `BUILT`, `GONE`; `work` is the generator of a cell that is built in pieces; `empty` means no ground in it. |
| `Job` | `work`, `world`, `priority`, `label`, `resolve`, `rank`, `cost` | A piece of background work given to `run`. |
| `Hold` | `world`, `x`, `z`, `resolve`, `deadline`, `until` | A point being warmed, and how long its cells are kept afterwards. |
| `Waiter` | `resolve`, `label` | A caller of `breath` waiting for time. |

The numbers of the stream (cell size, frame budgets, the lead of the focus, the touch ring,
the reach per quality tier, the distances at which a site jumps the queue and sleeps) are the
constant `STREAM` in `src/contract/stream.ts`, re-exported as `CONFIG.stream`.

### 3.5 Diagram: rover, input, camera and interaction

The objects round the rover, and the two states that bend the picture.

```mermaid
erDiagram
    InputSystem ||--|| ControlState : "state"
    RoverSystem }o--|| ControlState : "reads every fixed step"
    RoverSystem }o--|| WorldFeel : "feel of the current world"
    RoverSystem ||--o{ RoverPush : "addPush"
    RoverSystem ||--o| WeightlessSpec : "setWeightless"
    RoverSystem ||--|| RoverOutfitState : "outfit, set by wear"
    CameraSystem }o--|| RoverSystem : "follows"
    CameraSystem ||--o| CameraShot : "setScripted"
    CameraSystem ||--o| PhotoView : "setPhotoView"
    CameraSystem ||--o| CameraSubject : "setSubject"
    InteractionApi ||--o{ Interactable : "all"
    InteractionApi ||--o| Interactable : "focused"
    Interactable ||--o| CardData : "card"
    EdgeState }o--|| RoverSystem : "measured from its position"
    LeanState }o--o| LeanSource : "claimLean, one per world"
    RollState }o--|| RoverSystem : "centred by its position"
    EdgeState ||--|| BendUniform : "writes floats 0 to 7"
    LeanState ||--|| BendUniform : "writes floats 8 to 19"
    RollState ||--|| BendUniform : "writes floats 20 to 23"

    ControlState {
        number throttle
        number steer
        boolean brake
        boolean boost
        boolean hop
    }
    RoverSystem {
        Vector3 position
        Quaternion quaternion
        Vector3 velocity
        Vector3 forward
        number heading
        number speed
        boolean grounded
        boolean swimming
        number boostEnergy
        boolean held
        boolean stowed
        boolean weightless
        boolean sheltered
        Vector3 push
    }
    RoverPush {
        WorldId world FK "optional"
        number grounded "optional"
        number lever "optional"
        number steer "optional"
        number whip "optional"
        boolean laden "optional"
    }
    RoverOutfitState {
        Livery livery
        number blend
        number bands
        boolean lamps
        number lights
    }
    CameraSystem {
        CameraView view
        boolean seated
        boolean scripted
        boolean away
        number zoom
    }
    CameraSubject {
        Vec3Like position
        number heading
        number distance
        number drop "optional"
        Vec3Like offset "optional"
    }
    Interactable {
        string id PK
        Vector3 position
        number radius
        string prompt
        string href "optional"
        boolean yields "optional"
        boolean aboard "optional"
    }
    CameraShot {
        Vec3Like position
        Vec3Like target
        number fov "optional"
        number roll "optional"
    }
    PhotoView {
        number yaw
        number pitch
        number distance
        number fov
        number roll
    }
    EdgeState {
        boolean active
        number weight
        number tail
        number past
        number wraps
        number shiftX
        number shiftZ
        number flat
    }
    LeanState {
        number x
        number z
        number inner
        number gain
        number floor
        number phase
        number depth
        number swell
    }
    LeanSource {
        number x
        number z
        number inner
        number floor
    }
    RollState {
        boolean active
        number centre
        number flat
        number floor
        number slide
        number middle
    }
```

`BendUniform` is a diagram name for `BEND` in `src/render/bend.ts`: one `Float32Array` of six
groups of four numbers that every material's shader reads. The edge system writes the first
two groups, the lean system the next three and the ring system the last. `RollState` is a
diagram name for `ROLL` in `src/contract/ring.ts`.

### 3.6 Rover, input, camera and interaction

**`ControlState`** and **`InputApi`** (`src/types.ts`; implemented by `createInput` in `src/input/input.ts`)

| Field | Type | Meaning |
| --- | --- | --- |
| `ControlState.throttle` | `number` | -1 (full reverse) to +1 (full forward). |
| `ControlState.steer` | `number` | -1 (full right) to +1 (full left). |
| `ControlState.brake` | `boolean` | Handbrake held. |
| `ControlState.boost` | `boolean` | Boost held. |
| `ControlState.hop` | `boolean` | The hop control is held down. The hop itself is the event `'action:hop'`. |
| `InputApi.sample(dt)` | `void` | Reads the devices once per running frame before any fixed steps. |
| `InputApi.state` | `Readonly<ControlState>` | The live axes. Neutral while the game has not started, is paused, `state.inputLocked` is set or a cinematic runs. |
| `InputApi.lastDevice` | `InputDevice` | `'keyboard'`, `'touch'` or `'gamepad'`: the device that produced the most recent input. |
| `InputApi.look` | `{ x, y, zoom, keys: { x, y } }` | What steers a view directly: a pad's right stick and triggers (`x`, `y`, `zoom`), and the keyboard's look keys (`keys`). They are kept apart because from the rover's seat they mean different things: the stick is a place to look and springs back, a key turns the gaze and leaves it there. |
| `InputApi.setOverride(override)` | | Tests and demos: values that replace the real device values. |

Continuous driving is this state; discrete presses arrive as `action:*` events.

**`RoverApi`** (`src/types.ts`; implemented by `createRover` in `src/vehicle/rover.ts`)

| Field | Type | Meaning |
| --- | --- | --- |
| `group` | `THREE.Object3D` | Visual root of the chassis. Follows the physics body. |
| `body` | `RAPIER.RigidBody` | The physics body. |
| `position`, `quaternion` | `THREE.Vector3`, `THREE.Quaternion` | Interpolated pose of the chassis centre. Read-only. |
| `velocity`, `forward` | `THREE.Vector3` | World linear velocity, and the unit forward vector. Read-only. |
| `heading` | `number` | Heading in radians derived from `forward`. |
| `speed` | `number` | Signed speed along `forward`. |
| `grounded` | `boolean` | At least two wheels touch the ground. |
| `swimming` | `boolean` | Afloat: the hull is in water deep enough to carry it. |
| `boostEnergy` | `number` | Boost reserve, 0 to 1. |
| `held` | `boolean` | Held where it is (`setHeld`): for countdowns and set-pieces. |
| `stowed` | `boolean` | Put away (`setStowed`): body off, mesh hidden, engine silent. For a set-piece that owns the rover, as the black hole's fall does. No trip between worlds stows it. |
| `weightless` | `boolean` | No gravity, wheels not solved (`setWeightless`). The rover floats: aboard a ship in open space, on its own flight, in the wormhole's throat, and at the black hole's dock, fall and tesseract. |
| `sheltered` | `boolean` | Set for the rover's next step (`setSheltered`): a push that carries a `world` is not sampled then. Whoever wants it (a ship's hull, the rover's own flight) sets it on every fixed step. |
| `footprint` | `{ halfWidth, halfLength, bottom, top }` | The box the hull sweeps, in the rover's own axes. |
| `push` | `THREE.Vector3` | Sum of all pushes on the last fixed step. Read-only. |
| `outfit` | `Readonly<RoverOutfitState>` | What the rover wears and how that is drawn right now ([2.16](#216-feature-contracts-entities)). |
| `sway` | `{ pitch, roll }` | How the sprung body stands on its springs as last drawn. The cockpit view takes both, so the eye rides where the head is drawn. |
| `teleport(x, z, heading?, surfaceY?)` | | Place the rover at rest. A point on another world also changes world. |
| `shift(dx, dy, dz)` | | Move the rover by a vector with everything about it as it was (heading, speed, spin, weightlessness). For whoever carries it: a lift's platform, a ship moved with the rover inside. Emits `'rover:shift'` with `by: 'carry'`; it is not a placement and does not change world. |
| `respawn()`, `recall()` | | Return to a spawn; treat the rover as having fallen off its world now. |
| `refillBoost(amount?)`, `setHeld(held)`, `setStowed(stowed)`, `setGrip(scale)`, `setWeightless(spec)`, `setSheltered(sheltered)` | | The switches other systems use. |
| `addPush(push)` | returns `{ remove() }` | Add something that pushes the rover. |
| `wear(outfit, opts?)` | | Dress the rover in a `RoverOutfit`: its three paints, the pennant, the lamps, the ring of lights. Colours and vertices of meshes the rover already draws are rewritten; nothing is added to the scene. |
| `setGaze(gaze)` | | Tell the head where to look (`{ yaw, pitch }`), until released with `null`. The cockpit view calls it every frame, so the head and its shadow turn where the visitor looks. |
| `clearTracks()` | | Wipe the tracks, dust, trail and foam the rover has laid. They hang in the scene, not under a world, so whoever takes the ground out of the picture calls it. |
| `makeGhost(color?)` | returns `THREE.Object3D` | A translucent, non-colliding copy of the rover's body, for replays. A ghost wears no outfit. |

Inside `createRover` the rest of the rover's state is local variables, not a type: the feel in
force (taken from the current world's `WorldFeel` and reset on `'world:change'`), the wheels'
contacts and suspension lengths, the boost reserve and its cooldown, the hop buffer, the swim
state, the ring of spots where the rover last stood safely (used by `recall: 'last-safe'`),
the timers that decide a rover is buried, stranded or wedged, and the signal amount sent with
`'rover:signal'`. The handling numbers are `TUNING` in `src/vehicle/tuning.ts`.

**`RoverPush`** (`src/types.ts`): something that pushes the rover (a wind, a pull towards a point)

| Field | Type | Meaning |
| --- | --- | --- |
| `world` | `WorldId`, optional | The world it acts on. It is sampled only while that is the current world. Absent: it acts on every world. |
| `sample(position, velocity, out)` | function | Writes the acceleration for this step to `out`. Called once per fixed step. |
| `grounded` | `number`, optional | Share of it felt with two or more wheels on the ground. |
| `lever` | `number`, optional | Metres ahead of the centre of mass at which it acts, so that it turns the nose. |
| `steer` | `number`, optional | How far it also bends the path of a coasting rover. |
| `whip` | `number`, optional | How far the rover's antenna hangs towards the sum of all pushes. |
| `laden` | `boolean`, optional | This push is weight (a ship's burn): for as long as it presses the rover down on its wheels, the engine labours. |

**`WeightlessSpec`** (`src/types.ts`): how a weightless rover moves. Every field is optional
and has a default: `speed`, `reverse`, `climb`, `turn`, `response`, and `spin` (above 0 the
steering changes the yaw rate instead of setting it, and the rate is kept when the stick is let
go: for a place where a rotation has to be matched, the black hole's dock).

**`RespawnCause`** (`src/types.ts`) is `'reset' | 'range' | 'fall' | 'stranded' | 'recall'`: why
the rover was put back. It is the payload of `'rover:respawn'`.

**`CameraApi`** (`src/types.ts`; implemented by `createCameraRig` in `src/core/camera.ts`)

| Member | Meaning |
| --- | --- |
| `yaw` | Yaw of the current view direction on the ground plane. |
| `scripted` | A scripted shot has the camera. |
| `away` | The picture is not the chase view round the rover: a free view, a scripted one or a subject's. The view from the rover's seat is not away. |
| `view` | The visitor's choice of view of the rover, a `CameraView`: `'chase'` or `'cockpit'`. Kept between visits; changed on `'action:view'` and `'view:set'`. |
| `seated` | The picture is from the rover's eye on this frame. False with `view` `'cockpit'` while something else has the camera or the head cannot have the picture (the rover on its side, something solid in the head's place). |
| `setView(view, opts?)` | As `'view:set'`, for whoever has the rig in hand (tests). |
| `zoom` | The visitor's zoom as the view now has it. |
| `subject` | The `CameraSubject` the chase view turns round instead of the rover, or `null`. |
| `rest` | The resting view in force, as `setRest` last left it: `{ pitch, distance, fov, lift }`. The rig keeps one hint, so a place that shares it with others reads here whose it is before replacing or clearing it. |
| `shake(amount)` | Add trauma that decays into screen shake. Ignored with reduced motion. |
| `playIntro()` | Sweep from the establishing view down to the rover. |
| `setScripted(shot, opts?)` | Look through a `CameraShot` until released with `null`. A trip between worlds takes no scripted view. Three callers are left: the black hole's finale in its directed form (the one cinematic, `src/worlds/blackhole/pack/finale.ts`), and two places that take the view with the controls live and `state.cinematic` unset: Saturn's pull on a rover that has left the rings (`src/worlds/saturn/pack/pull.ts`) and the balcony over Jupiter's storm (`src/worlds/jupiter/pack/extras.ts`). |
| `setSubject(subject, opts?)` | Turn the chase view round something other than the rover until released with `null`: a ship while the visitor has its helm, the lander's stack while the launch complex sets a section down. The view stays the visitor's in everything (drag, zoom, shake). |
| `setPhotoView(view)`, `readOrbit(out)` | Photo mode: hold the camera on a free orbit round the rover, and read the view as such an orbit. |
| `setRest(rest)` | A hint to the chase view: where it rests (`pitch`, `distance`, `fov`, `lift`, each optional). A drag always wins. Cleared by the rig whenever the rover is placed. |
| `setDebugView(view)`, `setFreeView(view)` | Tests: pin the orbit, or detach from the rover. |

Inside the rig the view is one of three modes (`'establish'`, `'intro'`, `'chase'`), each
described as an `OrbitView` (a pivot, a yaw, a pitch, a distance, and offsets of the look-at
point), so that blending between them is blending a handful of numbers. The cockpit view is
not a fourth mode: it is a second way to show the rover where the chase view would have the
picture, made by the seat (`src/core/camera/seat.ts`, from the places in `SEAT`). Each frame
the seat decides whether the head can have the picture, and where it cannot it stands down and
the rig shows the chase view until it can come back.

**`CameraShot`**, **`PhotoView`** and **`CameraSubject`** (`src/types.ts`)

| Field | Type | Meaning |
| --- | --- | --- |
| `CameraShot.position`, `target` | `Vec3Like` | Where the camera stands and what it looks at. The rig keeps the object and reads it every frame. |
| `CameraShot.fov`, `roll` | `number`, optional | Vertical field of view, and roll about the view axis. |
| `PhotoView.yaw`, `pitch`, `distance` | `number` | The orbit round the rover. |
| `PhotoView.fov`, `roll` | `number` | Field of view and roll. |
| `CameraSubject.position` | `Vec3Like` | The point the view turns round. The rig keeps the object and reads it every frame. |
| `CameraSubject.heading` | `number` | The way the resting view looks. |
| `CameraSubject.distance` | `number` | Metres from the lens to `position` at rest. |
| `CameraSubject.drop` | `number`, optional | How far below the middle of the picture `position` sits. |
| `CameraSubject.body` | `RAPIER.RigidBody \| null`, optional | The subject's own solid body: its colliders are left out of the lens's probe. |
| `CameraSubject.offset` | `Vec3Like`, optional | Where the world in the picture stands off its physics (a ship climbing: the world's group is sunk and slid). The helm keeps it equal to `SUNK`. |

**`Interactable`** and **`InteractionApi`** (`src/types.ts`; implemented by `Interactions` in `src/core/interactions.ts`)

| Field | Type | Meaning |
| --- | --- | --- |
| `Interactable.id` | `string` | Unique id. |
| `position` | `THREE.Vector3` | World position of the trigger centre (height is ignored for the distance test). |
| `radius` | `number` | The rover is "at" it within this distance. |
| `prompt` | `string` | Verb phrase for the prompt. |
| `card` | `CardData`, optional | Shown by the interface while focused. |
| `secondary` | `{ label: string; activate(): void }`, optional | A separate button on the full card. Pressing it leaves the main interaction untouched. |
| `inspectSound` | `InspectSound`, optional | Identifies an exhibit for the generated sound and signal hunt when the visitor chooses Inspect. |
| `href` | `string`, optional | Opened in a new tab on activate when no `onActivate` is given. |
| `onFocus`, `onBlur`, `onActivate` | functions, optional | Callbacks. |
| `yields` | `boolean`, optional | An offer that travels with the rover: focused only where the rover is at nothing else. |
| `aboard` | `boolean`, optional | Offered only to a rover that is on or in a ship (`ctx.flight.aboard`). Everything without it is offered only to a rover that is not, and nothing is offered to one that flies itself. This is what keeps a deck's prompt from the ground under it. |
| `InteractionApi.add(item)`, `remove(id)` | | Register and remove. |
| `InteractionApi.focused` | `Interactable \| null` | The nearest item whose radius contains the rover. |
| `InteractionApi.all` | `readonly Interactable[]` | Every registered item. |

The same service decides which zone the rover is in: it writes `ctx.state.zone` and emits
`'zone:enter'` and `'zone:leave'`.

**`EdgeState`** (`src/core/edge.ts`; the one instance is the exported `edge`)

Most field worlds end in their own curve (`rim.kind` is `'curve'`): past the drivable radius
the picture is bent so that the world looks like a small planet, and a rover that drives out
over the horizon is carried round to the far side without a cut. `EdgeState` is what the game
knows about that, worked out once a frame.

| Field | Type | Meaning |
| --- | --- | --- |
| `active` | `boolean` | The world on show ends in its own curve. |
| `weight` | `number` | 0 to 1: how much of the bend is the rover's own dome. |
| `tail` | `number` | The dome's far slope; 0 whenever the weight is. |
| `past` | `number` | Metres the rover is past the radius (negative inside it). `-Infinity` where the world has no such edge. |
| `wraps` | `number` | Times the rover has been carried round since the page was opened. |
| `shiftX`, `shiftZ` | `number` | The vector of the last carry. |
| `flat` | `number` | 0 to 1: how far the world's own curve is rolled out of the picture. 0 unless somebody asked with `claimFlat`. |

What the edge is for, and its numbers (the constant `EDGE`), are in `src/contract/edge.ts`.
`claimFlat(world, wanted)` in `src/core/edge.ts` asks for a world's curve to be laid flat for as
long as `wanted()` says so, and returns its release; the core owns it for the same reason it
owns the lean (a pack's systems stop when their world is not shown, and could never take it
back). One caller today: a switch of the workshop on Ceres
(`src/worlds/ceres/pack/workshop.ts`).

**`LeanState`**, **`LeanSource`**, **`LeanClaim`** (`src/contract/lean.ts` and `src/core/lean.ts`; the one instance is the exported `lean`)

The lean is a second bend of the picture: on a world whose pack claims it (the black hole
does), everything that stands is drawn tipping towards one axis, as if pulled that way; the
rover and what is right beside it are drawn upright. Only the picture leans; colliders,
shadows and light are those of the world as it stands.

| Field | Type | Meaning |
| --- | --- | --- |
| `LeanState.x`, `z` | `number` | The axis everything leans towards. |
| `LeanState.inner` | `number` | Nothing nearer the axis than this leans. |
| `LeanState.gain` | `number` | `LEAN.gain` times the eased strength; 0: nothing leans. |
| `LeanState.roverX`, `roverY`, `roverZ` | `number` | The rover's centre, round which nothing leans. |
| `LeanState.floor` | `number` | Only what is above this height leans. |
| `LeanState.phase`, `depth`, `swell` | `number` | The surge: its phase, its depth for things and for plants. |
| `lean.strength`, `lean.world` | `number`, `WorldId \| null` | The eased strength, and the world it is in force on. |
| `LeanSource.x`, `z`, `inner`, `floor` | `number` | What a world's pack says about its lean. |
| `LeanSource.strength()` | returns `number` | How much of the lean is wanted now, 0 to 1. Asked once a frame while the world is shown. |
| `LeanClaim.release()`, `cut()` | | What `claimLean(world, source)` returns: give the claim up, or take the strength without easing on the next frame. |

A pack only asks (`claimLean`); the lean system, which has its turn on every frame whatever is
shown, writes zeros unless the world in the picture has a claim. Today one world claims a
lean: the black hole, in `src/worlds/blackhole/pack/tide.ts`. How strong the lean is, and
every other number of it, is the constant `LEAN` in `src/contract/lean.ts`; those are tuning
values and are not quoted here.

**The roll** (`ROLL` in `src/contract/ring.ts`, written by `createRing` in `src/core/ring.ts`)

The third bend of the picture is the ring's. While the world on show is the Wheel, every
vertex is drawn rolled round an axis that runs east-west above the roll's centre, so that the
flat strip is seen as a ring from inside. The core owns it for the lean's reason: the ring
system has its turn on every frame whatever is shown and writes zeros unless a ring is the
world in the picture.

| Field | Type | Meaning |
| --- | --- | --- |
| `active` | `boolean` | A ring is on show and is rolled. False everywhere else: every helper of the contract then answers as on flat land. |
| `centre` | `number` | Scene z of the roll's centre: the rover's own place, or the pad's while the rover is near the pad or a ship's trip is on (`ringCentre`). |
| `flat` | `number` | Half the width of the level column round the centre, in which nothing is rolled. |
| `floor`, `slide`, `middle` | `number` | Where a ring that a trip has sunk and slid is drawn: `SUNK`'s y and z, and the scene x of the strip's middle line. `src/world/space/handover.ts` writes these three as well, ahead of the ring system, where it places a rolled ring's group. |

While a ring is on show the same system stands in for three's two tests of whether a thing is
in view, so that a thing is judged by where it is drawn and not by where it stands, and it
writes a second array, `BEND_SHADOW`, that the shadow pass reads to draw the strip unrolled
round the rover.

**The one uniform.** `BEND` (`src/render/bend.ts`) holds `BEND_SLOTS` groups of four numbers:

| Group | Written by | Holds |
| --- | --- | --- |
| 0 | `src/core/edge.ts` | The rover's x and z, the weight of its dome, the dome's far slope. |
| 1 | `src/core/edge.ts` | The world's centre, its radius, its fall (0: this world has no such edge). |
| 2 | `src/core/lean.ts` | The lean's axis, its inner radius, its gain (0: nothing leans). |
| 3 | `src/core/lean.ts` | The rover's centre, and the height above which things lean. |
| 4 | `src/core/lean.ts` | The surge: its phase and its two depths. |
| 5 | `src/core/ring.ts` | The ring's centre z, its radius (0: nothing is rolled), its floor's y, the level column's half-width. |

**The rules behind the three states** are pure functions in the three contract files (the
ring's are listed in [2.16](#216-feature-contracts-entities)). The shaders carry a copy of the
same arithmetic (`BEND_PARS` in `src/render/bend.ts`), kept the same by hand.

| Function | File | What it answers |
| --- | --- | --- |
| `edgeFall(world)` | `src/contract/edge.ts` | The `fall` of a world whose rim is `'curve'`; `null` for every other kind of edge. This is the test for "does this world end in its own curve". |
| `edgeWeight(past)` | `src/contract/edge.ts` | How much of the bend is the rover's dome, 0 to 1, for a rover `past` metres beyond the radius. |
| `edgeLevel(past)` | `src/contract/edge.ts` | How level the ground is made out there, 0 to 1. |
| `edgeFlatGuard(past)` | `src/contract/edge.ts` | How much of an asked-for flattening (`claimFlat`) a rover is given: all of it well inside the radius, none from the radius on. |
| `worldDrop(past, fall)`, `roverDrop(distance)`, `edgeTail(past)` | `src/contract/edge.ts` | The three parts of the bend: the world's own curve, the rover's dome, and the dome's far slope. |
| `dropAt(world, x, z, roverX, roverZ, weight, tail)` | `src/contract/edge.ts` | Metres a point is drawn below where it stands. For the few things that place something on the drawn ground from the CPU. |
| `edgeImage(world, x, z, out)` | `src/contract/edge.ts` | Where a point is carried to when it goes round the world. The rover uses it for the carry; the stream and the pack loader use it to build the far side first. |
| `leanSlope(state, r)`, `leanAt(state, x, y, z, out)` | `src/contract/lean.ts` | The slope of the lean at a distance from the axis, and how far a point is drawn towards the axis. |
| `leanReach(state, x, y, z, radius)` | `src/contract/lean.ts` | The most that anything inside a bounding sphere is drawn outside it. The lean system adds it to every sphere tested against a view, so that a leaning thing is culled by where it is drawn. |

### 3.7 Diagram: activities, records, passport and breakables

The objects of play: a run and its result, the stamps, the props that break.

```mermaid
erDiagram
    ActivitiesApi ||--o{ ActivityDef : "defs"
    ActivitiesApi ||--o| ActivityRun : "current"
    ActivityRun }o--|| ActivityDef : "def"
    ActivityDef ||--o| ActivityRecord : "record(id)"
    ActivityRun ||--o| ActivityResult : "finish"
    Passport ||--o{ Stamp : "stamps"
    Stamp }o--|| WorldDef : "one per world"
    Passport ||--o| StampRider : "setStampRider"
    BreakablesApi ||--o{ BreakableDef : "add"
    BreakableDef ||--|| BreakableHandle : "add returns"
    BreakableDef ||--o{ BreakPiece : "shatter returns"
    BreakableDef ||--o| BreakHit : "shatter is given"

    ActivityRun {
        string phase "countdown or running"
        number countdown
        number time
        number score
        string status
    }
    ActivityRecord {
        number best "or null"
        number last "or null"
        number plays
        Medal medal "or null"
    }
    ActivityResult {
        string id FK
        number value
        number previous "or null"
        boolean improved
        Medal medal "or null"
    }
    Passport {
        number total
        number count
        boolean complete
        number missing
        boolean finalePlayed
    }
    Stamp {
        WorldId world PK
        number earned "milliseconds since the epoch"
    }
    BreakableDef {
        BreakKind kind
        Vec3Like position
        number radius
        number height
        boolean lit "optional"
    }
    BreakableHandle {
        boolean broken
    }
    BreakPiece {
        number mass
        ImpactKind impact "optional"
        number hullFree "optional"
    }
    BreakHit {
        Vec3Like point
        Vec3Like velocity
        number speed
    }
```

`Stamp` is a diagram name: the passport keeps its stamps as a `Map<WorldId, number>`.
`StampRider` is a diagram name for the one function `setStampRider` takes.

### 3.8 Activities, records, passport and breakables

**`ActivitiesApi`** (`src/types.ts`; implemented by `createActivities` in `src/core/activities.ts`)

| Member | Meaning |
| --- | --- |
| `register(def)` | Add a definition, or replace the one with the same id. |
| `defs` | Every registered `ActivityDef`. |
| `record(id)` | The `ActivityRecord` of an activity. |
| `current` | The `ActivityRun` in progress, or `null`. One run at a time. |
| `start(id, opts?)` | Begin a run with a countdown. A run in progress is replaced. |
| `setStatus(text)`, `setScore(score)`, `addTime(seconds)`, `split(label, delta?)` | What a place tells the service during a run. |
| `finish(value?)` | End the run and record it; returns an `ActivityResult`. |
| `cancel(reason?)` | Abandon the run. |
| `report(id, value)` | Record a result that no run produced (an untimed collection). Nothing is announced. |
| `clearRecords()` | Forget every record; emits `'activity:records'`. |

**`ActivityRun`** (`src/types.ts`): the run in progress. Live: the service mutates it in place.

| Field | Type | Meaning |
| --- | --- | --- |
| `def` | `ActivityDef` | The activity being run. |
| `phase` | `'countdown' \| 'running'` | Before or after the start. |
| `countdown` | `number` | Seconds left before the start; 0 once running. |
| `time` | `number` | Seconds since the start. Advances only while the game is unpaused. |
| `score` | `number` | The score so far. |
| `status` | `string` | Line for the HUD. |

**`ActivityResult`** (`src/types.ts`): what `finish` returns and `'activity:finish'` carries

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | The activity. |
| `value` | `number` | The result: the clock for `'time'`, the score for `'score'`, or the value passed to `finish`. |
| `previous` | `number \| null` | Best before this run; `null` marks a first result. |
| `improved` | `boolean` | True for a new best, and also for any first result. |
| `medal` | `Medal \| null` | The medal this result earns. |

**`ActivityRecord`** (`src/types.ts`): what is kept per activity

| Field | Type | Meaning |
| --- | --- | --- |
| `best` | `number \| null` | The best result. |
| `last` | `number \| null` | The latest result. |
| `plays` | `number` | How many results were recorded. |
| `medal` | `Medal \| null` | Medal earned by `best`. It is computed from the definition's marks, not stored. |

`best`, `last` and `plays` are what is stored in the browser
([section 4](#4-what-is-saved-in-the-browser)). `formatResult(def, value)` in
`src/core/activities.ts` turns a value into text for the HUD, the records list and in-world
boards.

**`Passport`** (`src/core/passport.ts`; the one instance is the exported `passport`)

The passport holds one stamp per world. A stamp is earned the first time the rover has stood
in a world's landing place (the zone its `port` names) for `DWELL` seconds; the home world's
is earned the moment a visit first starts there, wherever on it the rover stands. The system
that stamps (`createPassport`) does nothing before the start, during a cinematic, behind a
quick trip's curtain or while a trip is in the air, so a stamp is always seen landing.
Holding every stamp but the black hole's own (`FINALE_WORLD`) is what the finale, a closing
set-piece at the black hole, waits for.

| Member | Type | Meaning |
| --- | --- | --- |
| `total` | `number` | How many stamps there are to earn: one per world. |
| `count` | `number` | How many are held. |
| `stamps` | `readonly WorldId[]` | The worlds stamped, in display order. |
| `has(world)` | returns `boolean` | A world's stamp is held. |
| `earned(world)` | returns `number \| null` | When it was earned, milliseconds since the epoch. |
| `complete` | `boolean` | Every stamp is held. |
| `missing` | `number` | Stamps still to earn before the finale: every world's but `FINALE_WORLD`'s own. |
| `finalePlayed` | `boolean` | The finale has been shown. |
| `grant(world)` | returns `boolean` | Stamp a world, with its notice and its chime. False if the stamp is held already. |
| `markFinale()` | | The finale has begun. |
| `onChange(listener)` | returns its removal | Called after every change. |

The passport is one module-level object read from several sides: the system that stamps
(`createPassport`), the interface (`src/ui/passport.ts`, `src/ui/page.ts`, `src/ui/index.ts`),
the black hole's pack (the finale, and the tesseract with its windows), and the keepers and
systems that lean on the stamps: the rover's outfit (`src/core/outfit.ts`), the Grand Tour
(`src/core/tour.ts`), the rover's own flight (`src/world/flight/solo.ts`) and the boards aboard
the Mars ship (`src/world/liner/boards.ts`). The companion also watches it through `onChange`, because a
stamp is not announced on the event bus. It reads its store by itself, so it works where the
3D world could not start.

A stamp may earn something that is not the passport's to know. `setStampRider(next)` gives the
passport one function, asked as the line for a stamp is put together; what it answers follows
the count on that line, so that one arrival is one notice. One rider at a time. The outfit
system sets it, so that a stamp's line also says what paint or fitting it earned.

The two ships and the trips between worlds have a section of their own:
[3.10](#310-ships-trips-and-open-space).

**`BreakableDef`**, **`BreakableHandle`**, **`BreakPiece`**, **`BreakHit`** (`src/types.ts`; the service is `createBreakables` in `src/core/breakables.ts`)

| Field | Type | Meaning |
| --- | --- | --- |
| `BreakableDef.kind` | `BreakKind` | `'post'`, `'sign'`, `'cone'`, `'rail'`, `'panel'` or `'mast'`: for the sound and the effect of its break. |
| `position` | `Vec3Like` | Its foot on the ground. |
| `radius`, `height`, `base` | `number` (`base` optional) | The part the rover can strike. |
| `colliders` | `readonly RAPIER.Collider[]` | The static colliders that stand for it while whole. |
| `speed`, `carry` | `number`, optional | Speed at which it gives way, and the share of its speed the rover keeps. Defaults by kind. |
| `lit` | `boolean`, optional | It carries a lamp. |
| `shatter(hit)` | returns `BreakPiece[]` | Hide the whole prop and hand over the pieces that fall. An empty array declines. |
| `restore()` | | Show the whole prop again. |
| `BreakableHandle.broken` | `boolean` | It lies broken. |
| `BreakableHandle.break(hit?, opts?)`, `restore()`, `remove()` | | Break it now, put it back now, forget it. With `{ quiet: true }` the break is not the visitor's doing (a wave): it is not counted in `total` and `'prop:break'` is not sent. |
| `BreakPiece.object`, `colliders`, `mass` | | One piece: its object in world space, its shapes, its mass. |
| `BreakPiece.impact`, `hullFree` | optional | What it sounds like when it lands; seconds for which it does not touch the rover's hull. |
| `BreakHit.point`, `velocity`, `speed` | | Where and how hard a prop was struck. |

`BreakablesApi` adds `restoreAll()`, `broken` (props lying broken now), `total` (props knocked
over on all visits, kept in the browser) and `forget(world)`. Inside the service each
registered prop is a private `Entry` record with its world, its boxes, its loose pieces and
whether it is broken.

**Other runtime types** in `src/types.ts`, each the public face of one system: `PhysicsApi`
with `DynamicHandle`, `StaticOptions`, `DynamicOptions`, `RayHit` and `ImpactKind`;
`TerrainApi` with `TerrainWorldApi`; `SkyApi` with `SkyBody`, `SkyLight`, `SkyLookId` and
`SkyTrain`; `WaterApi` with `WaterLift`; `AudioApi` with `SfxName`, `LoopName` and
`MusicLevel`; `PhotoApi` with `PhotoShot`; `RenderPipeline`. What each system does is in
[architecture](architecture.md). Four members of them carry data this document describes
elsewhere:

| Member | What it is |
| --- | --- |
| `TerrainWorldApi.fresh` | The fresh craters dug into a field world's ground since it was laid out, those kept from earlier visits first: a live list of `FreshCrater`. |
| `TerrainWorldApi.dig(crater)` | Dig one fresh crater now: the height grid, the collider, the drawn tiles and the paint change together. Present only on a field world whose data says `craters.fresh`. The one caller is the meteor showers (`src/world/meteors/index.ts`). |
| `SkyApi.train` | The `SkyTrain`: a string of steady points of light in the sky (`src/world/sky/train.ts`). `ring(direction, angularRadiusDeg?)` rings it round a globe hung from space (`null` takes it away); its passes over a world's ground are the sky's own. |
| `AudioApi.swell(level)` | A set-piece raises the score: fed every frame while it should hold. The one caller is the black hole's finale. |

The companion (`src/world/companion.ts`), a small creature that travels with the rover on
every world, is a system without a slot. Its state as the debug API reports it is
`CompanionState`: `visible`, `mode` (a `CompanionMode`: `'hidden'`, `'follow'`, `'stream'`,
`'idle'`, `'attend'` or `'guide'`), `position`, `shown`, `target`, `glow`, `emote`, `flips`,
`chirps`.

### 3.9 Diagram: the two ships and a trip

What the flight system is made of, and what a trip between two worlds holds while it lasts.

```mermaid
erDiagram
    FlightSystem ||--|| FlightKit : "handed in by main"
    FlightKit ||--|| Lander : "lander"
    FlightKit ||--|| Ship : "liner"
    FlightKit ||--|| Space : "space"
    FlightKit ||--|| PadEffects : "effects"
    FlightKit ||--|| Solo : "solo, built with a SoloHost"
    Lander ||--|| Ship : "is a Ship with stages"
    FlightSystem ||--|| FlightMemory : "memory, kept in the browser"
    FlightMemory ||--o{ Landing : "landings, by world id"
    FlightSystem }o--|| WorldDef : "at"
    FlightSystem ||--|| Aboard : "aboard"
    FlightSystem ||--|| PortView : "portview"
    FlightSystem ||--|| Trip : "trip"
    Trip ||--o| TripOrder : "begin is given"
    Trip }o--|| Plan : "the plan in force"
    Trip }o--o{ Ship : "ship and other"
    Trip ||--|| Helm : "helm"
    Trip ||--|| Dock : "dock"
    Trip ||--|| Stage : "stage"
    Trip ||--|| TripReadout : "readout"
    Stage ||--o{ Passer : "the worlds that pass"
    Stage }o--|| Space : "hangs globes through"
    Helm ||--o| CameraSubject : "the view round the ship"
    Ship ||--o| ShipSpot : "locate"
    Ship ||--o| ShipTrip : "setTrip, for the boards aboard"
    Solo }o--|| Space : "flies through"
    Solo ||--|| Plate : "the launch plate"
    Space ||--|| SunkOffset : "writes SUNK"

    FlightSystem {
        WorldId at FK
        ShipId ship
        number stages
        boolean built
        ShipId aboard "or null"
        boolean busy
        boolean choosing
        FlightPhase phase "or null"
        FlightWay way "or null"
        boolean helm
        boolean holding
        boolean waiting
    }
    FlightMemory {
        number stages
        WorldId_set sailed
    }
    Landing {
        number off
        number speed
    }
    Ship {
        ShipId id PK
        Group object
        RigidBody body "or null"
        Vector3 position
    }
    Lander {
        number stages
    }
    ShipSpot {
        number deck
        number floor
        string name
        boolean well
        boolean portal
        boolean glass
    }
    ShipTrip {
        WorldId from FK
        WorldId to FK
        WorldId_list route
        number leg
        number seconds
        string words
        string inView
    }
    TripOrder {
        boolean skip
        boolean tour
        boolean brief
    }
    Trip {
        boolean active
        FlightPhase phase "or null"
        Leg leg "or null"
        boolean helm
        boolean holding
        boolean docked
    }
    Plan {
        string name "full, brief or calm"
        boolean calm
        number pace
    }
    Solo {
        boolean active
        boolean waiting
    }
    Space {
        boolean on
    }
```

`SunkOffset` is a diagram name for `SUNK` in `src/contract/space.ts`. `FlightSystem` is
`System & FlightApi`.

### 3.10 Ships, trips and open space

There are four ways between worlds. Two begin in the flight system
(`src/world/flight/index.ts`): **by ship**, and **the rover flying itself** from a launch plate
beside a pad. The third is **the quick trip** from the map, which the interface runs
(`src/ui/index.ts`): it takes the rover alone, and the flight stands the right ship on the pad
of the world the rover arrives on. The fourth joins two worlds only: **the wormhole** between
Saturn and the black hole (`src/world/wormhole.ts`). A trip of the first two kinds is played,
not shown: the rover is never stowed, `state.cinematic` is never set, the HUD stays up and the
controls are the visitor's. How a trip goes over time is in [flows](flows.md).

**`FlightApi`** (`src/types.ts`; implemented by `createFlight` in `src/world/flight/index.ts`)

| Member | Type | Meaning |
| --- | --- | --- |
| `at` | `WorldId` | The world whose pad a ship stands on for the rover: the world the rover is on. During a ship's trip, the world it left, until touchdown. |
| `ship` | `ShipId` | The ship that stands on `at`'s pad: the lander on the home world, the Mars ship anywhere else. |
| `stages` | `number` | Lander sections standing on the home pad, 0 to `ROCKET.stages.length`. Kept between visits. |
| `built` | `boolean` | All sections are stacked: both ships fly. (The rover's own flight does not wait for it.) |
| `aboard` | `ShipId \| null` | The ship the rover is on or in (its ramp, lift, gangway or rooms, or outside it on the tether while the two ships are docked), parked or in flight; `null` on the ground and while it flies itself. |
| `busy` | `boolean` | The rover is aboard a ship, a choice of destination is pending, or a trip is under way: nobody else starts, pulls or takes the rover. |
| `choosing` | `boolean` | `'flight:choose'` was sent and its answer has not arrived. |
| `phase` | `FlightPhase \| null` | The part of a ship's trip that is on, as `'flight:phase'` last said. |
| `way` | `FlightWay \| null` | How the trip under way is made. |
| `helm` | `boolean` | The visitor has the ship's controls. |
| `holding` | `boolean` | The ship is held in open space at the visitor's wish (the viewing pad). |
| `waiting` | `boolean` | The trip under way is being held for its destination alone: a cruise that has run its length and waits for the world to be built, or a flying rover held above a world it cannot yet stand on. For whoever keeps a clock over trips (the Grand Tour). |
| `stack()`, `setStages(count)` | | The next lander section now stands; set the count outright. |
| `canFly(to, way?)` | returns `boolean` | A trip to `to` could begin now. By ship the lander must be complete; the rover's own flight does not wait for it. |
| `flown(to)` | returns `boolean` | A played ship's trip has landed on `to` before: the next one there is the shorter one. Kept between visits. |
| `launch(to, opts?)` | | Begin a trip to `to`. `opts` is a `FlightLaunchOptions`: `skip` (scripts only: cut the trip to a short curtain), `way` (default `'ship'`) and `tour` (by ship: the long way round, every other world passing the windows once). A second, deprecated form `launch(opts?)` names no destination. |

`FlightPhase` (`src/types.ts`) names the six parts of a ship's trip as the event
`'flight:phase'` announces them: `'board'`, `'countdown'`, `'ascent'`, `'space'`, `'descent'`,
`'touchdown'`. The rover's own flight sends none.

**`FlightKit`** (`src/contract/ship.ts`): what `createFlight(ctx, kit)` is given. `src/main.ts`
composes it, so that the builders of the ships, of space and of the rover's flight meet only
in the contract.

| Field | Type | Made by |
| --- | --- | --- |
| `lander` | `Lander` | `makeLander` in `src/world/rocket/`. |
| `liner` | `Ship` | `makeLiner` in `src/world/liner/`. |
| `space` | `Space` | `createSpace` in `src/world/space/`. |
| `effects` | `PadEffects` | `createPadEffects` in `src/world/rocket/`: smoke and dust at a pad. |
| `solo(ctx, host)` | returns `Solo` | `createSolo` in `src/world/flight/solo.ts`, called by the flight with a `SoloHost`. |

**`Ship`** and **`Lander`** (`src/contract/ship.ts`): a hull at the scene's root on one fixed
physics body, with rooms a rover drives and floats in. A ship moves only by `moveTo`, and with
a rover aboard only together with `RoverApi.shift` of the same vector. It never moves while it
climbs or lands: the world leaves in the picture instead.

| Member | Meaning |
| --- | --- |
| `id` | `'lander'` or `'liner'`. |
| `object` | Its `THREE.Group`, at the scene's root. Never tilted. |
| `body` | The one fixed body everything solid of it hangs on; `null` until built. |
| `ensure(part)`, `finish(part)` | Build what is missing of `'outside'` or `'inside'`: in slices, or now in one call (behind a curtain). |
| `moveTo(x, y, z)`, `position` | Put its origin somewhere: model, body and what lies loose aboard, by the same vector. |
| `setSolid(on)`, `setShown(outside, inside)`, `setParked(parked)`, `setLights(on)` | Whether it collides, what of it is drawn, whether it stands on a pad between trips (it then runs its own lifts) or is in a trip. |
| `set(part, t)`, `get(part)` | Open or fold a `ShipPart`, 0 to 1. A door never begins to shut through a rover. |
| `setThrust(level, vacuum?)`, `setLean(x, z)`, `setGround(y)` | The flames: how strong, how far they lean (drawn only), and the height of the ground they strike. |
| `setWeight(g)` | What presses the loose things aboard onto the decks; 0 sets them adrift. |
| `setPose(pose)`, `callLift(deck)` | Optional, the Mars ship's: its flaps, and its freight platform. |
| `anchor(name, out)` | One of its named points (`ShipAnchor`), in scene coordinates. |
| `locate(point)` | Where aboard a point is, as a `ShipSpot`, or `null` when the point is not on or in the ship. |
| `setTrip(trip)` | What the boards aboard show, a `ShipTrip`; `null` when parked. |
| `fixedUpdate(dt)`, `update(dt, elapsed)`, `dispose()` | Its own steps, called by the flight. |
| `debug` | A `ShipDebug`. |
| `Lander.stages`, `Lander.setStages(count)` | The lander alone: how many of its sections are shown. |

**`ShipSpot`**: where aboard a point is. One object, reused.

| Field | Type | Meaning |
| --- | --- | --- |
| `deck` | `number` | 0 the lowest room; -1 on its ramp, lift or gangway. The lander has one room; the Mars ship has three decks. |
| `floor` | `number` | That floor's height in the scene. |
| `name` | `string` | What that part of the ship is called: a room or deck, the ramp, the lift, the gangway. |
| `well` | `boolean` | The point is over the Mars ship's lift shaft. |
| `portal` | `boolean` | The point is in a doorway: a door that would shut through it waits. |
| `glass` | `boolean` | That deck has glass to look out of. |
| `view` | `{ distance, fov, pitch? } \| null` | The chase view's rest there, handed to `CameraApi.setRest`. |

**`ShipTrip`**: what the boards aboard show during a trip

| Field | Type | Meaning |
| --- | --- | --- |
| `from`, `to` | `WorldId` | The two ends. |
| `route` | `readonly WorldId[]` | From, the worlds of the way in the order they are met, to. |
| `leg` | `number` | The index in `route` of the world next ahead. |
| `seconds` | `number` | Whole seconds since the trip began, for the clock aboard. |
| `words` | `string` | The title of the trip's readout for the leg that is on. |
| `inView` | `string` | The name of the world in the windows: one that passes, or the destination. |

**The parts of a ship's trip.** One trip at a time; each part is one object that lives as long
as the flight system and is used only within `src/world/flight/`.

| Part | File | What it holds |
| --- | --- | --- |
| `Trip` | `src/world/flight/trip.ts` | The trip's clock and its legs: `active`, `phase`, `leg`, `helm`, `holding`, `docked`, the `ship` the rover rides and the `other` one while it is in play. `begin(from, to, order)` starts it; every ending goes through one function that stands the right ship on the right pad and gives everything back. |
| `TripOrder` | `src/world/flight/trip.ts` | What `begin` is given: `skip`, `tour`, `brief` (a played trip has landed there before: the shorter plan) and `loading`, the promise of `ctx.worlds.load(to)`. |
| `Route`, `Leg`, `LEGS`, `Plan` | `src/world/flight/plan.ts` | `Route` is `'out' \| 'home' \| 'across'`: from the home world (in the lander, then the Mars ship), to it (the other way round), or between two other worlds in the Mars ship all the way. `LEGS` lists each route's legs in order; a `Leg` is one of sixteen (`'board'`, `'countdown'`, `'ascent'`, `'away'`, `'rendezvous'`, `'dock'`, `'transfer'`, `'undock'`, `'burn'`, `'cruise'`, `'trim'`, `'swing'`, `'turn'`, `'arrive'`, `'descent'`, `'touchdown'`), and `phaseOf(leg)` gives the `FlightPhase` it is announced as. A `Plan` holds the seconds of each leg; there are three (`FULL`, `BRIEF`, `CALM`: a first trip, a repeat, reduced motion), chosen by `planOf`. |
| `Stage` | `src/world/flight/stage.ts` | What hangs in the windows: the world left, the world ahead and the worlds that pass (`passers`), each handed to `Space.hang`. |
| `Helm` | `src/world/flight/helm.ts` | What the visitor has while holding a ship's controls: the pace of the trip's clock, a landing to fly against a drift, the mark it earns (a `HelmMark`), and the two views (round the ship through a `CameraSubject`, or from the bridge). |
| `Dock` | `src/world/flight/dock.ts` | The change of ships above the home world: the gangway, the tether, and the draught that leads a rover across when the visitor does not. |
| `Aboard` | `src/world/flight/aboard.ts` | The rover aboard: which ship and deck it is on (asked of `Ship.locate` once a fixed step), the room's resting view, the shelter from the worlds outside, and the pushes that stand for a burn and for a draught. |
| `PortView` | `src/world/flight/portview.ts` | The resting view on the ground near a parked ship, raised so that the ship is in the picture. |
| `TripReadout` | `src/world/flight/readout.ts` | The one standing readout of a trip on the HUD (`'ui:readout'`). |
| `Reach` | `src/world/flight/trip.ts` | How far a world is from being stood on: it asks for every place of the destination with `SiteHandle.ensure` and answers `{ ready, share }`. |
| `FlightMemory`, `Landing` | `src/world/flight/store.ts` | What the flight remembers between visits ([4.3](#43-the-games-keepers-in-detail)): `stages`, `sailed` (the worlds a played trip has landed on), `landings` (the best landing flown from the helm, by world: `{ off, speed }`) and `flown`, a value older visits stored that is written back as it was read and read by nothing. |

**`Space`** (`src/contract/space.ts`; made by `createSpace` in `src/world/space/index.ts`): open
space between the worlds, staged for a ship's trip and for the rover's own flight alike. It is
the one owner of three things: the hand-over between a world's ground and its globe, the sky's
bodies during a trip, and the choice of the world on show.

| Member | Meaning |
| --- | --- |
| `open()`, `close()`, `on` | Take the sky for a trip (sets `ctx.worlds.travelling`), and give everything back by any way out: globes disposed, every world's group at its own place, `SUNK` zero, `travelling` false. |
| `sink(world, altitude, way, offX?, offZ?)` | A ship over a world: the ship stays and the world leaves in the picture. It moves the world's group down and aside, writes `SUNK`, blends the look, thins the dressing, and chooses the world on show: the world below the swap height (`swapHeight`), none at and above it. Called every frame of a climb or a landing. |
| `above(world, way)` | A rover that flies itself, over a world at its true place: the same hand-over, with nothing moved but a ring. `null`: open space. |
| `surge` | The picture's sideways acceleration under `sink`: what a rover aboard should feel a share of. |
| `hang(world, bearing, elevation, radius, open?)`, `where(world, out)`, `drop(world?)` | One globe, staged in the sky: put it somewhere, ask where it hangs, take it away. |
| `field(keep, over?, k?)` | Every world's globe at its true place round the camera, sized by `FIELD`: for the rover's own flight. |
| `convoy(run)` | The near string of satellites past a ship. |
| `update(dt)`, `debug` | Its own frame, and a `SpaceDebug`. |

It is made of four parts, one file each under `src/world/space/`: `handover.ts` (`sink` and
`above`), `globes.ts` (every world as a body of the sky), `convoy.ts` and `veil.ts` (the glow
over the change from ground to globe, sent to the interface as `'cine:fade'`).

**`Solo`** and **`SoloHost`** (`src/contract/ship.ts`; `createSolo` in
`src/world/flight/solo.ts`): the rover flying itself. The body really climbs, crosses the scene
and comes down; it is the weightless rover (`RoverApi.setWeightless`) with numbers that go by
where it is, and two pushes.

| Member | Meaning |
| --- | --- |
| `Solo.active` | A flight of the rover's own is on. |
| `Solo.waiting` | Held above a world that cannot yet be stood on, or over ground that is still building: what `FlightApi.waiting` answers for a rover that flies itself. |
| `Solo.begin(from, to, loading)` | Begin; false when it cannot begin where the rover stands. |
| `Solo.abort()` | End it where the rover is, now. |
| `SoloHost.space`, `effects` | The same `Space` and `PadEffects` the ships use. |
| `SoloHost.canOffer()` | Nothing has the rover and the game runs. |
| `SoloHost.ask()` | Ask where to: `'flight:choose'` with `way: 'rover'`. The answer comes back as `Solo.begin`. |
| `SoloHost.reach(world)` | Ask for every place of a world and say how far it is: `{ ready, share }`. |
| `SoloHost.settle(world)` | Stand the ship that belongs there on that world's pad. |

Its legs are a `SoloLeg` (`'pad'`, `'climb'`, `'space'`, `'approach'`, `'descent'`, `'down'`);
its numbers are `SOLO` in `src/world/flight/solo/plan.ts`. The launch plate is a `Plate`
(`src/world/flight/solo/plate.ts`): one plate for the whole game, hung in the scene itself
like the ships and laid south of the pad of the world the rover is on, with one interactable
(`PLATE_ID`).

**The wormhole** (`createWormholeEnd` in `src/world/wormhole.ts`): one system per mouth, named
`'saturn:wormhole'` and `'blackhole:wormhole'`, each built from its row of `WORMHOLE.ends`
([2.16](#216-feature-contracts-entities)). A rover taken by a mouth flies a passage that is
played while the far world is built, and comes out of the other mouth. The system keeps one
thing in the browser: that the one line about the wormhole has been said
([4.4](#44-the-places-keepers-in-detail)).

### 3.11 Diagram: ghosts, the Grand Tour, the outfit, the checklist and the marks

The features that belong to no world: each a keeper that the game and the interface both read.

```mermaid
erDiagram
    GhostSystem ||--o{ Course : "one per activity whose data says ghost"
    Course }o--|| ActivityDef : "def"
    Course ||--o| GhostRun : "the kept run"
    GhostSystem ||--|| GhostRecorder : "records the run in progress"
    GhostSystem ||--|| GhostReplay : "replays the kept run"
    GhostRun ||--o| StoredGhost : "encodeGhost and decodeGhost"
    Tour ||--o{ TourRun : "best and last"
    Tour ||--o{ TourStop : "stops and splits of this run"
    Tour }o--|| Passport : "says once that it is open, when every stamp is held"
    TourSystem ||--|| Tour : "runs"
    TourSystem ||--o| Dial : "the ring of lights"
    TourSystem ||--o| KeptGhost : "the best run's ghost"
    Outfit ||--|| OutfitChoice : "choice, what is stored"
    Outfit ||--|| OutfitWorn : "worn, worked out on every read"
    Outfit }o--|| Passport : "held against"
    OutfitWorn ||--|| RoverOutfit : "handed to rover.wear"
    Checklist ||--|{ ChecklistGroup : "groups, from the content"
    ChecklistGroup ||--|{ ChecklistItem : "items"
    Checklist ||--o{ SeenMark : "the marks held"
    Marks ||--o{ Mark : "all"
    Mark }o--|| WorldDef : "world"
    MarkSystem }o--|| Marks : "stands and grows what is kept"

    GhostRun {
        number value
        number course
        number rate
        number count
    }
    Tour {
        TourPhase phase
        boolean live
        boolean running
        boolean on
        number time
        WorldId next "or null"
        string via "flight or wormhole"
        number runs
    }
    TourStop {
        WorldId world FK
        number split
    }
    Outfit {
        OutfitChoice choice
        OutfitWorn worn
    }
    OutfitWorn {
        WorldId paint FK
        boolean pennant
        boolean lamps
        boolean lights
    }
    Checklist {
        boolean drafts
        number total
        number seen
        boolean complete
        number waiting
    }
    Marks {
        number perWorld
        number total
        number seen "or null"
        number told
        string storage "ok, full or blocked"
    }
    Mark {
        string id PK
        WorldId world FK
        string species
        number east
        number south
        number planted
        number heading
        number full
        boolean asleep
    }
```

Names in this diagram: `GhostSystem`, `TourSystem` and `MarkSystem` stand for what
`createGhosts`, `createTour` and `createMark` return; `Course` is an interface private to
`src/core/ghosts.ts`; `TourStop` stands for one entry of the tour's two parallel arrays `stops`
and `splits`; `SeenMark` for one string of the checklist's set of marks.

### 3.12 Ghosts, the Grand Tour, the outfit, the checklist and the marks

**Ghosts** (`createGhosts` in `src/core/ghosts.ts`, with `src/core/ghosts/`)

One game-level system follows the activities service, records every run of an activity whose
data says `ghost`, keeps the best one per activity and replays it beside the visitor as the
rover's own translucent copy (`RoverApi.makeGhost`). Which activities have one is read from
`ALL_ACTIVITIES` by id.

| Object | File | What it holds |
| --- | --- | --- |
| `Course` | `src/core/ghosts.ts` | An activity that has a ghost: its `def`, its `course` stamp, its `world`, that world's centre (what a stored run counts from) and the colour of its place. |
| `GhostRun` | `src/core/ghosts/codec.ts` | A run as it is replayed: `value` (what the run earned), `course`, `rate`, `count`, and `data`, a `Float32Array` of `STRIDE` numbers a sample (a position and an attitude). `encodeGhost` and `decodeGhost` turn it into the stored text and back. |
| `GhostRecorder` | `src/core/ghosts/recorder.ts` | The rover's pose through the run in progress, keyed to the run's own clock (`ActivityRun.time`), so that a ghost replayed against a later run's clock stands where the rover stood at that reading. |
| `GhostReplay` | `src/core/ghosts/replay.ts` | The one ghost object of the whole game, driven by a kept run. Its `ReplayPhase` is `'wait' \| 'on' \| 'done' \| 'out'`. It has no body. |
| `ghostStore`, `ghostsShown()`, `ghostKept(id)` | `src/core/ghosts/store.ts` | What is kept and the one switch every ghost obeys ([4.3](#43-the-games-keepers-in-detail)). The circuit's and the canyon's older ghosts ask `ghostsShown()` too. |

A run becomes the ghost when it finishes as a new best, or when no ghost is kept, or when it
beats the kept ghost's own result. The switch is the pair of events `'ghost:show'` and
`'ghost:change'`.

**The Grand Tour** (`tour` and `createTour` in `src/core/tour.ts`, with `src/core/tour/`)

One clock from the first landing place's ring of lights the rover drives onto until it has
driven onto the ring of every world. It is not an activity: the activities service ends a run
on a change of world, so the tour keeps its own clock and its own list of stops, and an
activity may be played during one. A tour is armed from the passport's panel (`'tour:order'`)
and needs no stamp: the passport is never written by the tour, and holding every stamp only
brings the one line, said once per browser, that the tour is open.

**`Tour`** (the exported object `tour`)

| Member | Type | Meaning |
| --- | --- | --- |
| `phase` | `TourPhase` | `'idle'`, `'armed'` (the next ring driven onto starts the clock), `'running'` or `'done'` (a finished tour's result is still shown). |
| `live` | `boolean` | A system is attached. False in the page view and with `?skip=tour`. |
| `running`, `on` | `boolean` | The clock runs; armed or running. The quick trip, the destination picker and the black hole's finale ask these. |
| `time` | `number` | Seconds on the clock; the result while `done`. |
| `stops`, `splits` | `readonly WorldId[]`, `readonly number[]` | The worlds toured in this run, in order, and the clock at each. |
| `has(world)` | returns `boolean` | That world is toured in this run. |
| `next`, `via`, `fly` | `WorldId \| null`, `'flight' \| 'wormhole'`, `WorldId \| null` | The world the tour suggests next, how the reckoning reaches it, and the world it suggests flying to from here. The order is the visitor's: the tour only suggests. |
| `marks` | `readonly [number, number, number]` | The three medal marks in force. |
| `best`, `last`, `runs` | `TourRun \| null`, `TourRun \| null`, `number` | What is kept between visits. |
| `ghostAt(time)` | returns `number` | How many stops the best run had made by that time. |
| `at`, `asleep` | `WorldId \| null`, `boolean` | The world whose ring is out, and whether that ring does not count yet (the rover was put on it and has not rolled off). |
| `waiting` | `WorldId \| null` | The clock stands while this world builds under a trip (`FlightApi.waiting`). |
| `ringRange`, `ghostRange` | `number` | Metres to an untoured world's ring, and to the best run while both fly; -1 otherwise. |
| `onChange(listener)` | returns its removal | Called after a phase change, a stop, and a change of what is kept. |

The system beside it (`createTour`) tests the touch on every fixed step, adds the clock in
`update`, and builds nothing until a tour is first armed. Its parts: the `Dial`
(`src/core/tour/dial.ts`: the ring of lights on a landing lane), the routes
(`src/core/tour/route.ts`: `planRoutes`, `suggest`, `tourMark`, with a `Passage` for each open
mouth of the wormhole), and the best run's ghost (`src/core/tour/ghost.ts`: a `KeptGhost` of
`LaneLeg` and `FlightLeg`, a `TourRecorder`, and `packGhost` and `unpackGhost` to and from a
`StoredTourGhost`). It is ordered about with `'tour:order'` and reports with `'tour:phase'`,
`'tour:stop'`, `'tour:penalty'` and `'tour:finish'`.

**The rover's outfit** (`outfit` and `createOutfit` in `src/core/outfit.ts`)

**`Outfit`** (the exported object `outfit`)

| Member | Type | Meaning |
| --- | --- | --- |
| `choice` | `Readonly<OutfitChoice>` | What the visitor wants. This is what is stored. |
| `worn` | `OutfitWorn` | What the rover wears: the choice held against the passport, worked out on every read. |
| `held(item)` | returns `boolean` | A paint (by its world) or a fitting has been earned. |
| `needs(fitting)` | returns `number` | Stamps still to earn before a fitting is held. |
| `setPaint(paint)`, `setFitting(fitting, on)` | | Pin a paint or go back to `'newest'`; switch a fitting. |
| `onChange(listener)` | returns its removal | Called after every change of what is wanted or of what is held. |

Wanted and worn are two things on purpose: nothing kept can dress a rover in what it has not
earned, and a passport that is emptied undresses it. A paint is held if it is the home world's
or its world is stamped; `'newest'` is the home world's while fewer than two stamps are held,
and from then on the paint of the stamp earned last (`newestPaint`); a fitting is worn if it is
wanted and enough stamps are held. The system (`createOutfit`) hands
the rover what is worn through `RoverApi.wear`, at boot and after every change of the choice
or of the passport, and puts its words on the stamp's own line through `setStampRider`. On the
rover's side, `fitOutfit` in `src/vehicle/outfit.ts` builds the `RigOutfit` that rewrites
colours and vertices of meshes the rover already draws. The panel is `src/ui/outfit.ts`.

**The reader's checklist** (`checklist` in `src/core/checklist.ts`)

**`Checklist`** (the exported object `checklist`)

| Member | Type | Meaning |
| --- | --- | --- |
| `groups` | `readonly ChecklistGroup[]` | The groups as the content has them now (`checklistOf`), made on first use. |
| `drafts` | `boolean` | Placeholders are counted too (`?checklist=drafts`). |
| `counted(group)` | returns `boolean` | A group's items count. |
| `total`, `seen`, `complete`, `waiting` | `number`, `number`, `boolean`, `number` | Items that count, how many of them are seen, whether all are, and how many groups are listed as placeholders and not counted. |
| `has(key)`, `left(group)`, `item(key)` | | Whether an item is seen, how many of a group are still unseen, and one item by its key. |
| `mark(key, by)` | returns `boolean` | Mark an item seen. `by` says where the change was made: `'world'`, `'page'` or `'hand'`. |
| `forget(key)`, `reset()` | | Take one item's mark away; forget everything. |
| `onChange(listener)` | returns its removal | Called after every change with a `ChecklistChange`: `{ kind: 'seen' \| 'forgotten' \| 'reset', key, by }`. |

It has no game-level system in the update order. On the college link Ceres's pack installs
the watcher (`createChecklistWatch` in `src/worlds/ceres/pack/checklist.ts`, as the system
`'ceres:checklist'`), which marks a card seen once it has been on the HUD for its reading time
and feeds `'ui:checklist'` every frame, and a board at the landing place
(`createChecklistBoard`, the system `'ceres:checklist-board'`); the interface
(`src/ui/checklist.ts`) draws the HUD's marker, the pause menu's row and the page view's list.

**The marks** (`marks` in `src/core/marks.ts`; the system is `createMark` in
`src/world/mark.ts`)

**`Marks`** (the exported object `marks`)

| Member | Type | Meaning |
| --- | --- | --- |
| `perWorld`, `total` | `number` | Seeds a world, and how many are planted on every world together. |
| `worlds`, `all`, `on(world)` | | The worlds with something planted, every planted thing, and what is planted on one world, oldest first. |
| `left(world)` | returns `number` | Seeds left for a world. |
| `add(seed)` | returns `Mark \| null` | Plant one, or put back what `remove` handed out. |
| `remove(id)` | returns `Mark \| null` | Dig one up. |
| `amend(id, patch)` | returns `Mark \| null` | Change one: its kind, its place, its time of planting, or whether it sleeps. |
| `clear()` | returns `number` | Empty the garden, and say how many went. For tests. |
| `seen`, `visit(nowMs)` | `number \| null` | When the visit before this one began; and "this visit has begun", kept for the next one. |
| `told`, `tell(count?)` | `number` | How often the offer has been explained. |
| `storage` | `'ok' \| 'full' \| 'blocked'` | How the last write went. |
| `onChange(listener)` | returns its removal | Called after every change. Nobody is told on the event bus. |

A planted thing's size is never stored: `markHeight` works it out from the time of planting
and the visitor's clock, so it grows between visits whether the page is open or not. The
system offers a seed through one interactable (`'mark:offer'`, with `yields`), which joins the
interactions once: while a seed is offered it stands at the spot ahead of the rover, and it is
parked out of every reach the rest of the time. The system also stands every planted thing of
the world the rover is on as one more plant of its species, and draws the ring of light round
each (`src/world/mark/collars.ts`). The panel is `src/ui/mark.ts`.

### 3.13 The state flags

`GameState` (`src/types.ts`) is the small set of flags every system may read through
`ctx.state`. Each flag is written in one place, except `cinematic`, which whoever directs a
cinematic sets and clears.

| Flag | Type | Set by | Meaning |
| --- | --- | --- | --- |
| `started` | `boolean` | `Game.bind` in `src/core/game.ts`, on the event `'start'` | The visitor pressed start. |
| `paused` | `boolean` | `Game.bind`, on the event `'pause'` (which the interface emits from `syncBlocking` in `src/ui/index.ts`) | The game is paused: no fixed steps, no updates. |
| `inputLocked` | `boolean` | `syncBlocking` in `src/ui/index.ts` | A dialog, the page view, photo mode, a quick trip or the college welcome owns the keyboard. |
| `zone` | `ZoneId \| null` | `Interactions.update` in `src/core/interactions.ts` | The zone the rover is inside, if any. |
| `cinematic` | `boolean` | the black hole's finale (`src/worlds/blackhole/pack/finale.ts`), and only in its directed form (`?finale=directed`) | A cinematic is running: the input is neutral, nothing is focused, no dialog opens, the HUD is hidden. A trip between worlds is played and never sets it. |
| `transit` | `boolean` | the quick trip in `src/ui/index.ts` | A quick trip is behind its curtain. |
| `photo` | `boolean` | `src/ui/photo.ts` | Photo mode is on: the game is paused, the HUD is away and the camera is a free orbit round the rover. |
| `inspecting` | `boolean` | the workshop on Ceres (`src/worlds/ceres/pack/workshop.ts`); the game clears it on `'world:change'` | A place is showing the engine's own workings (wireframe, collider lines, the post chain stood aside). Frames then say nothing about the machine, so the watchdogs that give up quality do not judge them. |

The interface keeps a second, private set in `src/ui/index.ts` (the object `flags`): `ready`,
`started`, `dialog` (the open dialog's name or `null`: `'pause'`, `'map'`, `'records'`,
`'chooser'` or `'passport'`), `page` (the page view is open), `cine` (between `'cine:begin'` and
`'cine:end'`) and `transit`. `syncBlocking` derives `inputLocked` and the paused state from
them.

Other flags that act like state, each owned by the object that carries it:

| Flag | On | Meaning |
| --- | --- | --- |
| `travelling` | `ctx.worlds` | A trip between worlds is in the air (a ship's, or the rover's own flight). |
| `loading` | `ctx.worlds` | A world is being loaded. |
| `shown` | `ctx.worlds` | Which world is drawn; none in open space. |
| `held`, `stowed`, `weightless`, `sheltered` | `ctx.rover` | The rover is held on its mark, put away, adrift without gravity, or sheltered from its world's own pushes for its next step. |
| `built`, `busy`, `choosing`, `aboard`, `phase`, `way`, `helm`, `holding`, `waiting` | `ctx.flight` | The lander is complete; something of the flight has the rover; a destination is being chosen; which ship the rover is aboard; which part of a ship's trip is on and how the trip is made; the visitor has the helm, holds the ship, or the trip waits for its destination to be built. |
| `scripted`, `away`, `view`, `seated`, `subject` | `ctx.cameraRig` | A scripted shot has the camera; the picture is not the chase view; the visitor's choice of view and whether the picture is from the seat; what the view turns round instead of the rover. |
| `pinned` | `ctx.quality` | The quality tier was chosen, so auto-tuning is off. |
| `muted` | `ctx.audio` | Sound is muted. |
| `on` | `ctx.photo` | Photo mode is on (the same fact as `state.photo`). |
| `debug`, `isTouch`, `reducedMotion` | `ctx` | Fixed for the visit, read at boot. |
| `phase`, `running`, `on` | `tour` (`src/core/tour.ts`) | Where the Grand Tour stands. The quick trip is refused while its clock runs, and the finale waits while it is armed or running. |
| `active` | `ROLL` (`src/contract/ring.ts`), `edge` (`src/core/edge.ts`) | The world on show is rolled into a ring; the world on show ends in its own curve. |
| `due` | `WORKSHOP_CALL` (`src/contract/workshop.ts`) | A visitor asked for the workshop from another world and has not been pointed to it yet. |

### Where to look

- `src/types.ts`: `GameContext`, `GameState`, `System`, and the public interface of every system.
- `src/core/game.ts`: `Game`, the update order, the frame loop, the debug API.
- `src/main.ts`: the order in which the systems are installed.
- `src/core/worlds.ts`: `Entry`, `Site`, `WorldRecord`, the pack loader.
- `src/core/stream.ts`, `src/core/stream/cells.ts`: the stream's records, the arithmetic of cells.
- `src/vehicle/rover.ts`, `src/vehicle/tuning.ts`: the rover and its numbers.
- `src/input/input.ts`: the control state and the action events.
- `src/core/camera.ts`: the camera rig.
- `src/core/interactions.ts`: focus and zone membership.
- `src/core/camera/seat.ts`: the view from the rover's seat.
- `src/core/edge.ts`, `src/core/lean.ts`, `src/core/ring.ts`, `src/render/bend.ts`: the edge state, the lean state, the roll, the uniform they write.
- `src/core/activities.ts`, `src/core/passport.ts`, `src/core/breakables.ts`, `src/core/quality.ts`.
- `src/world/flight/index.ts` and the files beside it (`trip.ts`, `plan.ts`, `stage.ts`, `helm.ts`, `dock.ts`, `aboard.ts`, `portview.ts`, `readout.ts`, `store.ts`): the ships' trips. `src/world/flight/solo.ts` and `src/world/flight/solo/`: the rover's own flight.
- `src/world/rocket/`, `src/world/liner/`: the Moon lander and the Mars ship. `src/world/space/`: open space.
- `src/world/wormhole.ts` and `src/world/wormhole/`: the wormhole.
- `src/core/ghosts.ts` and `src/core/ghosts/`, `src/core/tour.ts` and `src/core/tour/`, `src/core/outfit.ts` with `src/vehicle/outfit.ts`, `src/core/checklist.ts`, `src/core/marks.ts` with `src/world/mark.ts`.
- `src/world/companion.ts`.

---

## 4. What is saved in the browser

The only persistence is the browser's `localStorage`. There are thirty-five fixed keys and one
family of keys (one per kept ghost run), all under the prefix `zemanister.`. Nothing keeps
anything in `sessionStorage`, cookies, IndexedDB or the Cache API.

A **keeper**, in this section, is the piece of code that owns one stored value: a constant
with the key, a function that reads and a function that writes. Every keeper follows the same
pattern:

- one small entry per keeper, named `zemanister.<what>.v1` (the two oldest, `zemanister.quality` and
  `zemanister.muted`, carry no version);
- the entry is read **once**, when its owner is built (or on first use), and kept in memory
  from then on;
- every read and every write is wrapped in `try`/`catch`. Storage that is blocked (private
  browsing), a full disk or damaged JSON is never an error: the reader falls back to "nothing
  kept", and a write that fails means the value lasts for this visit only;
- what is read is validated field by field. Ids that this version of the code does not know
  are dropped.

A few keepers bend that pattern where a value is large or is written in the middle of play,
and each says so in its header: the ghosts and the fresh craters do not write inside a frame
(the ghosts after the frame and on `'pagehide'`, the craters a moment after a dig and on
`'pagehide'`), and the ghosts, the tour, the marks and the craters tell apart a store that is
full from one that is forbidden, because a run or a planting that could not be kept is worth a
line to the visitor.

**The move from the old names.** The project's first name was Outpost, and what it kept in the
browser was first kept under keys that began with `outpost.`. `src/core/migrate.ts` is the
first import of `src/main.ts`, so it runs before anything reads the storage. It goes through
every key of `localStorage` and of `sessionStorage` that begins with `outpost.`, copies its
value to the same name under `zemanister.` unless something is already kept there, and removes
the old key. It never throws: where storage is forbidden nothing is moved, and a value that
could not be moved stays under its old name. A new key must therefore begin with
`zemanister.`: one that began with `outpost.` would be taken away on the next load.

### 4.1 Diagrams: the stored values

The settings and the progress of the game as a whole. The label on each line is the storage
key.

```mermaid
erDiagram
    LocalStorage ||--o| QualityChoice : "zemanister.quality"
    LocalStorage ||--o| MuteChoice : "zemanister.muted"
    LocalStorage ||--o| MusicChoice : "zemanister.music.v1"
    LocalStorage ||--o| ViewChoice : "zemanister.view.v1"
    LocalStorage ||--o| RecordsStore : "zemanister.records.v1"
    LocalStorage ||--o| KnockedStore : "zemanister.stats.v1"
    LocalStorage ||--o| PassportStore : "zemanister.passport.v1"
    LocalStorage ||--o| ProgressStore : "zemanister.progress.v1"
    LocalStorage ||--o| RocketStore : "zemanister.rocket.v1"
    LocalStorage ||--o| CompanionStore : "zemanister.companion.v1"
    LocalStorage ||--o| SeenStore : "zemanister.ui.seen.v1"
    RecordsStore ||--o{ StoredRecord : "one per activity id"
    StoredRecord }o--|| ActivityDef : "keyed by its id"
    PassportStore ||--o{ StoredStamp : "stamps, by world id"
    StoredStamp }o--|| WorldDef : "keyed by its id"
    ProgressStore }o--o{ WorldDef : "worlds"
    RocketStore }o--o{ WorldDef : "sailed"
    RocketStore ||--o{ StoredLanding : "landings, by world id"
    SeenStore }o--o{ WorldDef : "a list of world ids"

    QualityChoice {
        string tier "low, medium or high, not JSON"
    }
    MuteChoice {
        string flag "1 or 0, not JSON"
    }
    MusicChoice {
        number level "0 to 3"
    }
    ViewChoice {
        string view "chase or cockpit"
    }
    StoredRecord {
        number best "or null"
        number last "or null"
        number plays
    }
    KnockedStore {
        number knocked
    }
    PassportStore {
        boolean finale
    }
    StoredStamp {
        number earned "milliseconds since the epoch"
    }
    RocketStore {
        number stages
        unknown flown "as older visits stored it"
    }
    StoredLanding {
        number off
        number speed
    }
    CompanionStore {
        boolean shown
        boolean met
    }
```

The keepers of the features that span worlds.

```mermaid
erDiagram
    LocalStorage ||--o| GhostIndex : "zemanister.ghosts.v1"
    LocalStorage ||--o{ StoredGhost : "zemanister.ghost.v1. and an activity id"
    GhostIndex ||--o{ StoredGhost : "kept, the result of each stored run"
    StoredGhost }o--|| ActivityDef : "the best run of"
    LocalStorage ||--o| StoredTour : "zemanister.tour.v1"
    StoredTour ||--o{ TourRun : "best and last"
    LocalStorage ||--o| StoredTourGhost : "zemanister.tour.ghost.v1"
    StoredTourGhost }o--|| StoredTour : "valid only for exactly its best time"
    LocalStorage ||--o| OutfitChoice : "zemanister.outfit.v1"
    OutfitChoice }o--o| WorldDef : "paint, a world id or newest"
    LocalStorage ||--o| StoredMarks : "zemanister.mark.v1"
    StoredMarks ||--o{ MarkRecord : "p"
    MarkRecord }o--|| WorldDef : "world"
    LocalStorage ||--o| ChecklistStore : "zemanister.checklist.v1"
    ChecklistStore }o--o{ ChecklistItem : "the marks of the items seen"
    LocalStorage ||--o| CraterStore : "zemanister.craters.v1"
    CraterStore ||--o{ WorldCraters : "w, by world id"
    WorldCraters }o--|| WorldDef : "valid only for its seed"
    WorldCraters ||--o{ FreshCrater : "c"

    GhostIndex {
        boolean on
        boolean met
    }
    StoredGhost {
        number v
        number e
        number c
        number t
        number n
        number r
        string d
    }
    StoredTour {
        number v
        number e
        number runs
        boolean told
    }
    TourRun {
        number time
        number at
        WorldId_list order
        number_list splits
    }
    StoredTourGhost {
        number v
        number e
        number t
    }
    OutfitChoice {
        string paint
        boolean pennant
        boolean lamps
        boolean lights
        boolean told
    }
    StoredMarks {
        number v
        number seen
        number told
    }
    MarkRecord {
        string world
        string species
        number east
        number south
        number planted
        number heading
        number full
    }
    ChecklistStore {
        string_list seen
    }
    CraterStore {
        number v
        number t
    }
    WorldCraters {
        number s
        number e
    }
```

The keepers that belong to one place. Several are only valid beside a record, or beside the
content they mark.

```mermaid
erDiagram
    LocalStorage ||--o| BugHuntStore : "zemanister.bughunt.v1"
    LocalStorage ||--o| CircuitGhostStore : "zemanister.circuit.ghost.v1"
    LocalStorage ||--o| CanyonStore : "zemanister.canyon.v1"
    LocalStorage ||--o| MesaStore : "zemanister.mesa.v1"
    LocalStorage ||--o| DunesStore : "zemanister.dunes.v1"
    LocalStorage ||--o| BaseStore : "zemanister.base.v1"
    LocalStorage ||--o| TrailStore : "zemanister.trail.v1"
    LocalStorage ||--o| RadioStore : "zemanister.radio.v1"
    LocalStorage ||--o| NotesStore : "zemanister.notes.v1"
    LocalStorage ||--o| SaturnStore : "zemanister.saturn.v1"
    LocalStorage ||--o| NeptuneStore : "zemanister.neptune.v1"
    LocalStorage ||--o| CeresStore : "zemanister.ceres.v1"
    LocalStorage ||--o| HopStore : "zemanister.ceres.hop.v1"
    LocalStorage ||--o| WorkshopStore : "zemanister.workshop.v1"
    LocalStorage ||--o| MessageStore : "zemanister.message.v1"
    LocalStorage ||--o| WheelStore : "zemanister.wheel.v1"
    LocalStorage ||--o| WormholeStore : "zemanister.wormhole.v1"
    CircuitGhostStore }o--|| StoredRecord : "valid only for the best of circuit.lap"
    CanyonStore }o--|| StoredRecord : "valid only for the best of canyon.run"
    HopStore }o--|| StoredRecord : "its splits go with the record of ceres.hop"
    TrailStore }o--o{ Entry : "marks of college.milestones"
    RadioStore }o--o{ TrackItem : "marks of college.tracks"
    NotesStore }o--o{ NoteItem : "marks of college.notes"
    CeresStore }o--o{ Project : "ids of the projects switched on"
    MessageStore }o--|| SiteBlock : "valid only for the word of site.worldName"

    BugHuntStore {
        string_list caught
    }
    CircuitGhostStore {
        number v
        number t
        number r
        number_list s
        number_list d
    }
    CanyonStore {
        number v
        number t "optional"
        number r "optional"
        number_list s "optional"
        number_list d "optional"
        number_list l "optional"
    }
    MesaStore {
        number bestX "or null"
        number lastX "or null"
    }
    DunesStore {
        number_list splits
    }
    BaseStore {
        boolean flag
        string when
    }
    TrailStore {
        string_list read
    }
    RadioStore {
        string_list tuned
    }
    NotesStore {
        string_list collected
    }
    SaturnStore {
        number laps
    }
    NeptuneStore {
        number_list splits "optional"
        number top "optional"
    }
    CeresStore {
        string_list on
    }
    HopStore {
        number top
        boolean lit
        number_list splits
    }
    WorkshopStore {
        boolean told
        string_list tried
    }
    MessageStore {
        number v
        string word
        boolean solved
        string states
    }
    WheelStore {
        boolean told
    }
    WormholeStore {
        boolean told
    }
```

Most entity names in the three diagrams are diagram names: in the code each keeper is a pair
of small functions (a reader and a writer) beside a constant that holds the key. The ones that
are types of the code are `StoredGhost`, `StoredTour`, `TourRun`, `StoredTourGhost`,
`OutfitChoice`, `StoredMarks`, `MarkRecord` and `FreshCrater`
([2.16](#216-feature-contracts-entities)).

### 4.2 The keys at a glance

| Key | Kept by | What it holds | Cleared with the records |
| --- | --- | --- | --- |
| `zemanister.quality` | `src/core/quality.ts` | The quality tier the visitor chose. | no |
| `zemanister.muted` | `src/audio/audio.ts` | Whether sound is muted. | no |
| `zemanister.music.v1` | `src/audio/score/store.ts` | The level of the generated score. | no |
| `zemanister.loop.v1` | `src/ui/studio.ts` | Sixteen notes, rests or scratch directions. | no |
| `zemanister.garage.v1` | `src/ui/garage.ts` | The five part choices, independent of passport paint. | no |
| `zemanister.weather.v1` | `src/world/weather.ts` | A forecast setting each for Earth, Mars and Pluto. | no |
| `zemanister.orbit.v1` | `src/ui/hunt.ts` | Letters recovered in the signal hunt. | no |
| `zemanister.album.v1` | `src/ui/album.ts` | Completed photo missions. | no |
| `zemanister.album.v1.<world id>` | `src/ui/album.ts` | One photo chosen by the visitor for that world. | no |
| `zemanister.view.v1` | `src/core/camera/seat.ts` | The visitor's view of the rover: from behind it or from its seat. | no |
| `zemanister.records.v1` | `src/core/activities.ts` | Best, last and number of plays of every activity. | it is the records |
| `zemanister.stats.v1` | `src/core/breakables.ts` | How many props were knocked over on all visits. | yes |
| `zemanister.passport.v1` | `src/core/passport.ts` | The stamps and whether the finale was shown. | no |
| `zemanister.progress.v1` | `src/core/worlds.ts` | The worlds the visitor has landed on. | no |
| `zemanister.rocket.v1` | `src/world/flight/store.ts` | Sections stacked on the Moon lander, the worlds a played trip has landed on, and the best landing flown from the helm on each. | no |
| `zemanister.companion.v1` | `src/world/companion.ts` | The companion's switch, and that the two have met. | no |
| `zemanister.ui.seen.v1` | `src/ui/index.ts` | Worlds the visitor has stood on, as the interface remembers them. | no |
| `zemanister.ghosts.v1` | `src/core/ghosts/store.ts` | The ghosts' switch, that the visitor was told once, and the result of each kept run. | the results, yes; the switch, no |
| `zemanister.ghost.v1.<activity id>` | `src/core/ghosts/store.ts` | One kept run each: the best run of that activity, as the ghost replays it. | yes |
| `zemanister.tour.v1` | `src/core/tour/store.ts` | The best and the last Grand Tour, how many were finished, and that the visitor was told the tour is open. | the runs and the count, yes; that it was told, no |
| `zemanister.tour.ghost.v1` | `src/core/tour/store.ts` | The ghost of the best Grand Tour. | yes |
| `zemanister.outfit.v1` | `src/core/outfit.ts` | What the visitor wants the rover to wear. | no |
| `zemanister.mark.v1` | `src/core/marks.ts` | Everything the visitor has planted, when the last visit began, and how often the offer was explained. | no |
| `zemanister.checklist.v1` | `src/core/checklist.ts` | Which cards of the application an admissions reader has seen. | no |
| `zemanister.craters.v1` | `src/world/terrain/fresh.ts` | The newest craters meteors dug, by world, and that the visitor was told craters stay. | yes |
| `zemanister.bughunt.v1` | `src/world/zones/bughunt/store.ts` | Which bugs of the moon's bug hunt are filed. | yes |
| `zemanister.circuit.ghost.v1` | `src/world/zones/circuit/ghost.ts` | The ghost of the best lap of the circuit (a ghost is a translucent rover that replays the record run beside the visitor). | yes |
| `zemanister.canyon.v1` | `src/world/mars/canyon/ghost.ts` | The ghost and the checkpoint times of the canyon run. | yes |
| `zemanister.mesa.v1` | `src/world/mars/mesa.ts` | Where the best and the latest leap came down. | yes |
| `zemanister.dunes.v1` | `src/world/mars/dunes.ts` | The pickup times of the best sample run. | yes |
| `zemanister.base.v1` | `src/world/mars/base.ts` | That the flag at the Mars base was planted, and when. | no |
| `zemanister.trail.v1` | `src/worlds/mercury/pack/trail-store.ts` | Which milestones of Mercury's memory trail were read. | no |
| `zemanister.radio.v1` | `src/worlds/jupiter/pack/radio-store.ts` | Which stations of Jupiter's storm radio are tuned in. | no |
| `zemanister.notes.v1` | `src/worlds/saturn/pack/notes-store.ts` | Which notes on Saturn's rings were collected. | no |
| `zemanister.saturn.v1` | `src/worlds/saturn/pack/extras.ts` | Laps driven round the planet. | yes |
| `zemanister.neptune.v1` | `src/worlds/neptune/pack/dash.ts` | The fin times of the best gust dash, and the fastest ride downwind. | the times, yes; the fastest ride, no |
| `zemanister.ceres.v1` | `src/worlds/ceres/pack/store.ts` | Which projects were switched on in Ceres's yard. | yes |
| `zemanister.ceres.hop.v1` | `src/worlds/ceres/pack/hop/store.ts` | The stair of rocks off Ceres: the highest rock ever stood on, whether the beacon was lit, and the time at each rock of the best climb. | the times, yes; the highest rock and the beacon, no |
| `zemanister.workshop.v1` | `src/worlds/ceres/pack/workshop/store.ts` | That the visitor was told where the workshop is, and which of its switches were tried. | what was tried, yes; that it was told, no |
| `zemanister.message.v1` | `src/worlds/blackhole/pack/tesseract/message/store.ts` | How the tesseract's loose shelf was left, and whether its word has been spelled. | no |
| `zemanister.wheel.v1` | `src/worlds/wheel/pack/spin.ts` | That the one notice about the Wheel has been said. | no |
| `zemanister.wormhole.v1` | `src/world/wormhole.ts` (the key is `FOUND.key` in `src/world/wormhole/plan.ts`) | That the one line about the wormhole has been said. | no |

### 4.3 The game's keepers in detail

**`zemanister.quality`**

| | |
| --- | --- |
| Shape | The bare string `low`, `medium` or `high` (not JSON). |
| Written | By `Quality.set(tier, pinned)` when `pinned` is true: the visitor changed the tier from the HUD or the pause menu (`setTier` in `src/ui/index.ts`). The frame watchdog's own step down calls `set(tier, false)` and stores nothing. |
| Read | Once, in the constructor of `Quality`. The URL parameter `q` wins over the stored value. |
| Missing or malformed | The tier is `'medium'` on a touch device and `'high'` otherwise, and it is not pinned, so auto-tuning stays on. A valid stored tier pins it. |

**`zemanister.muted`**

| | |
| --- | --- |
| Shape | The string `1` or `0` (not JSON). |
| Written | By `setMuted` in `src/audio/audio.ts`, on every change of the mute. |
| Read | Once, when the audio system is created. The URL parameter `mute` also mutes, for that visit. |
| Missing or malformed | Not muted. |

**`zemanister.records.v1`**

| | |
| --- | --- |
| Shape | A JSON object keyed by activity id: `{ "<activity id>": { "best": number or null, "last": number or null, "plays": number } }`. |
| Written | By `finish` (a run ended), by `report` (an untimed result) and by `clearRecords` (which writes an empty object), all in `src/core/activities.ts`. |
| Read | Once, in `createActivities`. |
| Missing or malformed | No records. Entry by entry: a value that is not an object is skipped; `best` and `last` that are not finite numbers read as `null`; `plays` is floored and never below zero. |

The medal is not stored: `record(id)` computes it from `best` and the definition's marks every
time, so changing a mark in the data changes the medals shown for old records.

**`zemanister.stats.v1`**

| | |
| --- | --- |
| Shape | `{ "knocked": number }`. |
| Written | By `createBreakables` each time a prop breaks by the visitor's doing (a break asked with `{ quiet: true }` is not counted), and set back to zero when the records are cleared and no activity has a play left. |
| Read | Once, in `createBreakables` (`readTotal`). It is `ctx.breakables.total` and the `total` of `'prop:break'`. |
| Missing or malformed | Zero. |

**`zemanister.passport.v1`**

| | |
| --- | --- |
| Shape | `{ "stamps": { "<world id>": milliseconds since the epoch }, "finale": boolean }`. |
| Written | In `src/core/passport.ts`: when a stamp lands (`stamp`, reached from the passport system and from `passport.grant`), by `markFinale`, and by the debug API's `reset`. |
| Read | On first use of `passport` (the private `held`), then kept. Read by the stamping system, by `src/ui/passport.ts`, `src/ui/index.ts` and `src/ui/page.ts`, by the companion, by the outfit and the Grand Tour (`src/core/outfit.ts`, `src/core/tour.ts`), by the rover's own flight and the boards aboard the Mars ship (`src/world/flight/solo.ts`, `src/world/liner/boards.ts`), and by the black hole's pack (`src/worlds/blackhole/pack/finale.ts`, `src/worlds/blackhole/pack/tesseract.ts`, `src/worlds/blackhole/pack/tesseract/windows.ts`). |
| Missing or malformed | An empty passport. Ids that are not world ids and times that are not finite numbers are dropped; `finale` is true only if it is exactly `true`. |

**`zemanister.progress.v1`**

| | |
| --- | --- |
| Shape | `{ "worlds": [world ids] }`. |
| Written | By `enter` in `src/core/worlds.ts`, the first time the rover lands on a world that is not yet in the set (the same moment `'world:unlock'` is emitted). |
| Read | Once, in `createWorlds` (`readUnlocked`). It answers `ctx.worlds.unlocked(id)`, together with the definition's `open` flag. |
| Missing or malformed | The home world alone. Ids that are not worlds are dropped; the home world is always in the set. |

**`zemanister.rocket.v1`**

| | |
| --- | --- |
| Shape | `{ "stages": number, "flown": whatever older visits stored, "sailed": [world ids], "landings": { "<world id>": { "off": number, "speed": number } } }`. The key keeps its older name; the stages are the Moon lander's. |
| Written | Through `writeMemory` in `src/world/flight/store.ts`: by `createFlight` when the number of sections changes after the visit has begun (`stack`, `setStages`), and by a trip at touchdown (`src/world/flight/trip.ts`), which adds the world to `sailed` and keeps a landing flown from the helm if it is the best there. The count a visit starts with is never written back, so the URL parameter `rocket` is for that visit only. |
| Read | Once, in `createFlight` (`readMemory`). It answers `ctx.flight.stages` and `ctx.flight.flown(to)` (from `sailed`), and the helm's card shows the best landing. |
| Missing or malformed | An empty pad, nothing sailed and no landing. `stages` is clamped by `clampStages`; ids that are not world ids and landings that are not two finite numbers are dropped. `flown` is what a flight of older visits stored (a list, or a plain `true`): it is written back exactly as it was read and nothing reads it, so a visitor who only watched that older flight still gets the long first trip. |

**`zemanister.companion.v1`**

| | |
| --- | --- |
| Shape | `{ "shown": boolean, "met": boolean }`. |
| Written | By the companion (`src/world/companion.ts`): when its switch changes (it hears `'companion:show'`), and once when it has introduced itself. |
| Read | Once, when the companion is created. |
| Missing or malformed | It comes along and introduces itself again: `shown` is false only if stored as exactly `false`, `met` is true only if stored as exactly `true`. The URL parameter `companion=0` sends it home for one visit without touching the entry. |

**`zemanister.ui.seen.v1`**

| | |
| --- | --- |
| Shape | A JSON array of world ids. |
| Written | By `noteSeen` in `src/ui/index.ts`: when the interface is built (for the world the rover is on) and on every `'world:change'`. |
| Read | Once, when the interface is built (`readSeen`). A world whose definition is `open` is unlocked before the visitor has been there; this list is what lets the world picker still call it new. |
| Missing or malformed | An empty list: every open world is new again. Ids that are not world ids are dropped. |

**`zemanister.music.v1`**

| | |
| --- | --- |
| Shape | `{ "level": 0, 1, 2 or 3 }` (a `MusicLevel`: off, low, as mixed, forward). |
| Written | By `storeMusic` in `src/audio/score/store.ts`, when the audio answers `'music:set'` with a change of level. |
| Read | Once, by `readMusic` when the audio system is created. The URL parameter `music` wins for one visit and is never written. |
| Missing or malformed | `MUSIC_DEFAULT`. Muting the sound silences the music with it and leaves this level alone. |

**Rover tools**

The tools read their settings when the game creates them and save changes as they happen.
If storage is unavailable, changes last for this visit.

- `loop.v1` stores 16 integers. Positive values are MIDI notes from 40 to 67, zero is a rest,
  and −1 and −2 are reverse and forward scratches. An invalid loop loads as silence.
- `garage.v1` stores a `RoverSetup`. Each unknown or missing part falls back to its stock option.
- `weather.v1` holds `auto`, `off` or `on` by world. Missing settings default to `auto`.
- `orbit.v1` is the plain string recovered so far. Only prefixes of the five-letter code count.
- `album.v1` begins as an empty array at the tripod and keeps the world ids of completed
  missions. The separate photo keys load on demand. Each holds a JPEG data URL of up to
  115,000 characters, the time taken in milliseconds and a zone id or null. Deleting a
  photo removes that world's key and preserves the mission. Only **Keep in album** and
  **Replace album photo** write photos. Saving a PNG leaves browser storage unchanged.

**`zemanister.view.v1`**

| | |
| --- | --- |
| Shape | `{ "view": "chase" or "cockpit" }` (a `CameraView`). |
| Written | By the seat of the camera rig (`src/core/camera/seat.ts`), when the visitor changes the view (`'action:view'`, `'view:set'`). Not written while the URL parameter `seat` forces a view. |
| Read | Once, when the seat is created. The URL parameter `seat=0\|1` forces the view for a visit without reading or writing what is kept. |
| Missing or malformed | `'chase'`. |

**`zemanister.ghosts.v1`** (`GHOST_KEYS.index`)

| | |
| --- | --- |
| Shape | `{ "on": boolean, "met": boolean, "kept": { "<activity id>": the result of the stored run } }`. |
| Written | By `src/core/ghosts/store.ts`, never inside a frame: a change is queued and written after the frame, and the ghost system flushes on `'pagehide'`. It changes when the switch is thrown (`setShown`), when the visitor is first told that a run is kept (`setMet`), when a run is kept or dropped, and when a read of a run finds something other than what the index said (`note`). |
| Read | Once for the life of the page, on the first call of `ghostsShown()` or `ghostKept(id)`. It is the one ghost key read at boot, so that the game can tell whether a world has a ghost to build without opening the runs. The circuit and the canyon ask `ghostsShown()` for their own ghosts too. |
| Missing or malformed | Ghosts are shown, the visitor has not been told, nothing is kept. `on` is false only if stored as exactly `false`, `met` true only if exactly `true`; a result that is not a finite number is dropped. The URL parameter `ghost=0` hides the ghosts for one visit without touching the entry. |

**`zemanister.ghost.v1.<activity id>`** (`GHOST_KEYS.run` followed by the activity's id)

| | |
| --- | --- |
| Shape | The text `encodeGhost` writes (`src/core/ghosts/codec.ts`): a `StoredGhost`, `{ "v": 1, "e": epoch, "c": course, "t": result, "n": samples, "r": samples a second, "d": the samples as base64 }`, with positions counted from the centre of the activity's world. |
| Written | After the frame in which a run of an activity with a `ghost` finished as the run to keep. Removed when the run is dropped: the records were cleared and the activity holds no result, the start of the course was moved, or the write found no room (an older run must not come back as the ghost of a newer result). |
| Read | When the activity's place is entered (`'zone:enter'`) or its first countdown begins; never at boot. |
| Missing or malformed | No ghost for that activity. `decodeGhost` refuses, and the system then drops, anything that is not of today's format, epoch (`GHOST.epoch`) and course (`ActivityDef.ghost.course`). With storage full the ghost lives on in memory for the visit and the visitor is told once. |

**`zemanister.tour.v1`** (`TOUR_KEYS.run`)

| | |
| --- | --- |
| Shape | A `StoredTour`: `{ "v": 1, "e": epoch, "best": TourRun or null, "last": TourRun or null, "runs": number, "told": boolean }`, a `TourRun` being `{ "time", "at", "order": [world ids], "splits": [seconds] }`. |
| Written | By `writeTour` in `src/core/tour/store.ts`: when a tour finishes, when the visitor has been told the tour is open or has armed one (`told`), and by `clearTour` when the records are cleared (no best, no last, no count; `told` stays). The time is written first and by itself, apart from the ghost, so that it survives a browser with no room for the ghost. |
| Read | On first use of `tour` (`readTour`), by the game or by the interface. |
| Missing or malformed | No best, no last, no count, not told. `told` and `runs` are kept whatever else is wrong. A best or a last is kept only where `e` is `TOUR.epoch` and the run is a finite time with an order that names every world once and that many rising splits, the first 0 and the last the time. |

**`zemanister.tour.ghost.v1`** (`TOUR_KEYS.ghost`)

| | |
| --- | --- |
| Shape | A `StoredTourGhost`: `{ "v": 1, "e": epoch, "t": the best time it belongs to, "legs": [{ "w": world id, "d": text }], "flights": [{ "t0": seconds, "n": samples, "d": base64 }] }`. |
| Written | By `writeTourGhost` when a tour finishes as the best. A ghost that does not fit is tried again without its flight legs, then not at all; the time is kept either way. Removed by `clearTour`. |
| Read | By `readTourGhost(time)` when the tour's system first wants the ghost of the best run. |
| Missing or malformed | No ghost; the best time still stands. Anything that is not exactly the best run's (another epoch, another time, too long, a leg or a flight of the wrong shape) is removed, key and all. |

**`zemanister.outfit.v1`**

| | |
| --- | --- |
| Shape | An `OutfitChoice`: `{ "paint": "newest" or a world id, "pennant": boolean, "lamps": boolean, "lights": boolean, "told": boolean }`. What the visitor wants, never what is earned. |
| Written | By `src/core/outfit.ts`: when the visitor picks a paint or switches a fitting in the passport's Rover panel (`outfit.setPaint`, `outfit.setFitting`), and once when the hint that the outfit can be changed has been said. Removed by the debug handle's `reset`. |
| Read | On first use of `outfit`, by the game or by the interface (`src/ui/outfit.ts`). |
| Missing or malformed | The choice of a first visit: the newest paint and every fitting wanted, the hint not yet said. A paint that is neither `'newest'` nor a world id reads as `'newest'`. Whether anything stood under the key is remembered for the visit: a returning visitor with stamps and no entry is told once what the stamps have earned. The URL parameter `outfit=all\|stock` forces what is worn for one visit and keeps nothing. |

**`zemanister.mark.v1`** (`MARK_KEY`)

| | |
| --- | --- |
| Shape | A `StoredMarks`: `{ "v": 1, "p": [MarkRecord], "seen": seconds since 1970 when the last visit began, "told": how often the offer was explained }`. A `MarkRecord` is a tuple: world id, species id, centimetres east and south of the world's centre, the second it was planted, its heading in degrees, and the full-grown height of its kind in centimetres. The size is not stored. |
| Written | By `src/core/marks.ts` after every change: a planting, a digging-up, an amendment, the start of a visit (`visit`, only where something is planted), the explaining of the offer (`tell`). |
| Read | On first use of `marks`, by the game (`src/world/mark.ts`), the companion or the passport's Planted panel (`src/ui/mark.ts`). |
| Missing or malformed | An empty garden. A value that is too long, bad JSON or another version is an empty garden in memory, and the stored value is left alone until the next write. Every entry is checked alone and dropped alone (a known world, a well-formed species id, a place within reach, a plausible time, heading and height); more than `MARK.perWorld` on a world, and the oldest are kept. `marks.storage` says whether the last write went in. |

**`zemanister.checklist.v1`**

| | |
| --- | --- |
| Shape | `{ "seen": [marks] }`. A mark is an item's place and a hash of its words, so a card that is rewritten is one nobody has seen. |
| Written | By `src/core/checklist.ts` after every change: an item marked seen (by Ceres's watcher, by the page view's reading head, or by hand), one forgotten, or a reset. Marks the content no longer holds are dropped at the same time; the entry is removed when nothing is held. |
| Read | On first use of `checklist`: by Ceres's pack (`src/worlds/ceres/pack/checklist.ts`), by the interface (`src/ui/checklist.ts`, `src/ui/college.ts`) or by the debug API. |
| Missing or malformed | Nothing seen. At most `CHECKLIST.kept` marks of at most `CHECKLIST.markChars` characters are read back. It has its own "Start over"; clearing the records leaves it. |

**`zemanister.craters.v1`** (`FRESH.key`)

| | |
| --- | --- |
| Shape | One key for every world: `{ "v": 1, "t": 1 or 0, "w": { "<world id>": { "s": the world's seed, "e": epoch, "c": [[x, z, radius, depth, rim]] } } }`, in centimetres. `t` says the visitor has been told once that craters stay. |
| Written | By `flushFresh` in `src/world/terrain/fresh.ts`: a moment after a dig (asked by the terrain system's `update`), and on `'pagehide'` if a dig is still unwritten. Only the newest `craters.fresh.keep` bowls of each world are written. Removed by `clearFresh` when the records are cleared. |
| Read | Once, when a world's ground is first asked for (`readFresh`): the terrain digs the kept bowls into the field as it builds it. A world whose ground says no `fresh` reads and writes nothing. |
| Missing or malformed | The ground as it was laid out. A kept bowl is dropped, never mended, if the world's seed or `FRESH.epoch` is not the one it was kept under, if it is not a sane bowl, or if today's layout has put a place, a road, a bare strip or the settlement on it. |

### 4.4 The places' keepers in detail

| Key | Shape | Written | Read | Missing or malformed |
| --- | --- | --- | --- | --- |
| `zemanister.bughunt.v1` | `{ "caught": [bug ids] }` | `bugStore.add` when a bug is filed; `bugStore.clear` when the records are cleared or the hunt is reset by its debug hook. The entry is removed when the list is empty. | On first use, by the hunt (`src/world/zones/bughunt/index.ts`) and by `bugSummary` for the debug API. | Nothing filed. Ids that are no longer in `BUGS` are dropped. |
| `zemanister.circuit.ghost.v1` | `{ "v": 1, "t": lap time, "r": samples per second, "s": [sector times], "d": [four integers per sample] }`. A sample is centimetres east, up and south of the middle of the disc, and the heading in milliradians. | `saveGhost`, when a lap of `circuit.lap` improves the record. Removed (`clearGhost`) when that lap was too long to record, when the records are cleared, and when the write fails. | `loadGhost(record)` when the circuit is built, with the stored best of `circuit.lap`. | No ghost. The entry is ignored unless it was written for exactly that record: wrong version, a time that differs from the record, too long (`STORED_CHARS`), a sample count that does not span the lap, or any sample out of range (`REACH`, `CEILING`). |
| `zemanister.canyon.v1` | `{ "v": 1, "t"?, "r"?, "s"?: [checkpoint times of the best run], "d"?: [five integers per sample], "l"?: [checkpoint times of the latest run] }`. A sample adds the pitch to the four values above, and is measured from the centre of the canyon's zone (the trailhead). | `saveMemory`, after every finished run of `canyon.run`. Removed (`clearMemory`) when the records are cleared and when the write fails. | `loadMemory(record)` when the canyon is built, with the stored best of `canyon.run`. | Nothing. Wrong version or no record: nothing is used. A time that differs from the record: only the latest run's times are used. Samples that fail the same checks as the circuit's: the times are used, the ghost is not. |
| `zemanister.mesa.v1` | `{ "bestX": number or null, "lastX": number or null }`: scene x of where the best and the latest leap came down. | After every finished run of `mesa.leap`; both set to `null` when the records are cleared. | Once, when the mesa is built. | Both `null` (the marks are painted on the centre line). A value that is not a number, or lies off the landing strip, reads as `null`. |
| `zemanister.dunes.v1` | `{ "splits": [clock at each pickup of the best run] }` | When a run of `dunes.samples` improves the record. Removed when the records are cleared. | Once, when the dunes are built. | No times to compare with. The list must hold exactly one finite number per sample. |
| `zemanister.base.v1` | `{ "flag": boolean, "when": ISO date string }` | When the visitor plants the flag at the Mars base. | Once, when the base is built. | The flag is not planted. |
| `zemanister.trail.v1` | `{ "read": [marks] }` | `markMilestone`, when a milestone is driven up to; marks of milestones the content no longer holds are dropped at the same time. `forgetMilestones` is a debug hook. | On first use: by the trail (`src/worlds/mercury/pack/trail.ts`) and by `trailProgress`, which the debug API and the checklist's "further out" line ask (`furtherOut` in `src/core/checklist.ts`). | Nothing read. |
| `zemanister.radio.v1` | `{ "tuned": [marks] }` | `markStation`, when a station is tuned in; stale marks are dropped. `forgetStations` is a debug hook. | On first use: by the radio (`src/worlds/jupiter/pack/radio.ts`) and by `radioProgress` (the same two callers). | Nothing tuned in. |
| `zemanister.notes.v1` | `{ "collected": [marks] }` | `markNote`, when a note is collected; stale marks are dropped. `forgetNotes` is a debug hook. | On first use: by the notes (`src/worlds/saturn/pack/notes.ts`) and by `notesProgress` (the same two callers). | Nothing collected. |
| `zemanister.saturn.v1` | `{ "laps": number }` | `createLaps`, when a lap of the planet is stamped; set to zero when the records are cleared. | Once, in `createLaps`. | Zero. |
| `zemanister.neptune.v1` | `{ "splits"?: [clock at each fin and at the line of the best run], "top"?: fastest speed downwind }` | When a run of `neptune.dash` improves the record (`splits`), and when a ride downwind beats the fastest kept (`top`). `splits` is dropped when the records are cleared. | Once, when the dash is built. | Nothing to compare with. `splits` must hold exactly one finite number per fin; `top` must be a plausible positive number. |
| `zemanister.ceres.v1` | `{ "on": [project ids] }` | `writeSwitched`, when a project's stand is switched on; emptied when the records are cleared. The entry is removed when the list is empty. | Once, when the yard is built (`readSwitched`). | Every stand starts dark. Ids that are not strings, or too long, or beyond a cap (`MOST`), are dropped. |
| `zemanister.ceres.hop.v1` | `{ "top": highest rock ever stood on, "lit": boolean, "splits": [seconds into the best climb at each rock] }` | `writeHop`, from `src/worlds/ceres/pack/hop.ts`, whenever one of the three changes; when the records are cleared the splits go and the other two stay. The entry is removed when nothing is held. | `readHop`, when the stair is drawn with the world (`src/worlds/ceres/pack/hop/rocks.ts`: a beacon that was lit burns from the first frame) and again when the place is built. | No rock stood on, the beacon dark, no times. Every field is checked for what it is: a damaged entry reads as empty, never half. Splits found without a record of `ceres.hop` are dropped when the place is built. |
| `zemanister.workshop.v1` (`WORKSHOP.key`) | `{ "told": boolean, "tried": [names] }`, a name being one of the six `LeverId` or `'seed'` | `writeKept`, from `src/worlds/ceres/pack/workshop/breaker.ts`, when the one notice that names the place has been said and when a switch is first tried; `tried` is emptied when the records are cleared and no activity has a play left. The entry is removed when nothing is held. | Once, when the workshop is built (`readKept`). | Not told and nothing tried. Only the names there are are read. No switch's position is kept: every visit begins with everything normal. |
| `zemanister.message.v1` | `{ "v": 1, "word": the word the shelf was written with, "solved": boolean, "states": one character a group of books }` | `writeMessage`, from `src/worlds/blackhole/pack/tesseract/message.ts`: at every nudge of a book, when the word is spelled and when the books are put back. `forgetMessage` is a debug hook. | Once, then held in memory (`readMessage`). | The shelf is whole. An entry is taken whole or not at all: another version, another word (the content's word has changed), or a string of the wrong length or with any other character, and the shelf is whole again. |
| `zemanister.wheel.v1` | `{ "told": true }` | `writeTold` in `src/worlds/wheel/pack/spin.ts`, once the first notice about the Wheel has been said. | Once, when the Wheel's spin is built (`readTold`). | The notice is said again. |
| `zemanister.wormhole.v1` | `{ "told": true }` | `keepTold` in `src/world/wormhole.ts`: when the one line about the wormhole has been said, or the visitor has been through it from either end. | By `wasTold`, when an end of the wormhole is built and before the line would be said. | The line is said once a visit. |

**Marks.** The three stores that follow the content (`trail`, `radio`, `notes`) do not keep
indices or text. They keep a mark per item: its place in the list and a hash of its words
(`milestoneMark`, `stationMark`, `noteMark`: FNV-1a as eight hex digits). An item stays marked
for as long as it says what it said; an item that is rewritten (a placeholder that got its
text) is one nobody has read yet. The three functions `trailProgress`, `radioProgress` and
`notesProgress` work out progress from the store and the content alone, with no engine code,
so the debug API can answer for a world whose pack was never loaded, and so can the reader's
checklist, which lists the three counts as "further out" once everything on Ceres is seen
(`furtherOut` in `src/core/checklist.ts`). The reader's checklist
(`zemanister.checklist.v1`, in [4.3](#43-the-games-keepers-in-detail)) keeps marks of the same
kind, made by `checklistOf` in `src/contract/checklist.ts`.

These marks are not the planted marks of `zemanister.mark.v1`, which share the word and
nothing else.

### 4.5 What clearing the records clears

The records dialog (`src/ui/records.ts`) calls `ctx.activities.clearRecords()`. That writes an
empty `zemanister.records.v1` and emits `'activity:records'`. Each keeper that goes with the
records listens for that event and clears its own entry. `clearRecords` is the event's one
emitter, but it only says that the stored records changed, so most listeners first look at the
records themselves: a keeper beside one activity clears when that activity's record is gone
(its `best` is `null`, or it has no plays left), and the three that belong to no activity (the
props, the yard on Ceres, what was tried at the workshop) clear when no activity has a play
left. Three clear on the event itself, without a look: the Grand Tour's times, the fresh
craters and the splits of the stair off Ceres.

| Keeper | What its listener does |
| --- | --- |
| `zemanister.stats.v1` | The count of props knocked over goes back to zero (once no activity has a play left). |
| `zemanister.bughunt.v1` | The bugs are loose again. |
| `zemanister.circuit.ghost.v1` | The ghost is removed. |
| `zemanister.canyon.v1` | The ghost and the times are removed. |
| `zemanister.mesa.v1` | The landing marks are forgotten. |
| `zemanister.dunes.v1` | The times are removed. |
| `zemanister.saturn.v1` | The lap count goes back to zero. |
| `zemanister.neptune.v1` | The times are dropped; the fastest ride stays. |
| `zemanister.ceres.v1` | Every stand goes dark. |
| `zemanister.ceres.hop.v1` | The times of the best climb go; the highest rock and the beacon stay. |
| `zemanister.workshop.v1` | What was tried is forgotten (once no activity has a play left); that the visitor was told stays. |
| `zemanister.ghosts.v1` and `zemanister.ghost.v1.<activity id>` | Every kept run whose activity holds no result is dropped, key and index entry alike. The switch stays. |
| `zemanister.tour.v1` and `zemanister.tour.ghost.v1` | The best and the last tour and their count go, and the ghost with them; that the visitor was told stays. |
| `zemanister.craters.v1` | The key is removed and every world's list emptied (`clearFresh`, heard by the terrain system whichever world is loaded). Bowls that are in a ground at that moment stay in it for the visit and are never written again. |

What is **not** cleared with the records, because it is a place visited, a thing made or a
setting and not a result: the passport, the unlocked worlds, the lander's sections and the
worlds sailed to, the companion's switch, the worlds seen, the quality tier, the mute, the
level of the music, the view, the rover's outfit, what was planted, the reader's checklist,
the flag on Mars, the tesseract's shelf, the three stores of marks (trail, radio, notes), and
the two notices said once (the Wheel's, the wormhole's).

### 4.6 URL parameters and the hash

The address is the other input. `src/main.ts` reads the query string once into a
`URLSearchParams` that becomes `ctx.params`; every system reads its own parameters from there.
This table says what each one does to the data; how to use them when developing is in
[development](development.md).

**The two links a visitor arrives by**

| Parameter | Read by | Effect |
| --- | --- | --- |
| `for=college`, or the hash `#college` | `adoptCollegeLink` in `src/core/college.ts`, at boot | Marks the visit as an admissions reader's: it starts on Ceres at `COLLEGE_ZONE`, the Moon lander starts fully stacked so that the Mars ship stands on Ceres's pad (the parameter `rocket` is filled in unless the address gave it), the interface greets with the college welcome and its page view leads with the application. On this link Ceres's pack also feeds the reader's checklist (`'ui:checklist'`). Both spellings become `for=college` in `ctx.params`; later code asks `isCollegeVisit(ctx.params)`. The link itself stores nothing. |
| `view=page` | `src/ui/index.ts` | Opens on the written page view. The interface also writes it: opening and closing the page view rewrites the address. |

**Test hooks and review aids** (the comment in `src/main.ts` lists most of them)

| Parameter | Read by | Effect |
| --- | --- | --- |
| `zone=<zone id>` | `startAt` in `src/main.ts` | The visit starts at that place. Its world is loaded first if it is another one. An unknown id is ignored with a warning. |
| `q=low\|medium\|high` | `Quality` in `src/core/quality.ts` | Pins the quality tier for the visit (it wins over the stored tier and is not stored itself). |
| `motion=reduced` | `Game.create` in `src/core/game.ts`; also `src/world/props.ts`, `src/world/rocket/shared.ts` and `src/core/tour.ts`, which read the address themselves | Sets `ctx.reducedMotion`, as the browser's reduced-motion preference does. |
| `mute` | `src/audio/audio.ts`, `src/main.ts` | Starts muted. |
| `autostart` | `src/core/game.ts`, `src/core/camera.ts`, `src/ui/index.ts` | The game emits `'start'` by itself as soon as it is ready. |
| `debug` | `src/core/game.ts` | Sets `ctx.debug`. Among other things the world data is checked at boot and the automatic lowering of quality is off. |
| `physdebug` | `src/core/game.ts` | Draws the physics colliders. |
| `skip=<name>,<name>` | `src/core/game.ts` | Leaves the named systems out (never one that fills a slot). `skip=tour` leaves the Grand Tour out; `tour.live` is then false. |
| `cam=<yaw>,<pitch>,<distance>` | `src/main.ts` | Pins the camera's orbit. |
| `rocket=<count>` | `src/world/flight/index.ts` (and filled in by `src/core/college.ts`) | The number of sections the Moon lander starts this visit with. Not written back to storage. |
| `companion=0` | `src/world/companion.ts` | The companion stays home for this visit; its stored switch is untouched. |
| `ghost=0` | `src/core/ghosts/store.ts` | Ghosts are hidden for the visit. Runs are still recorded and kept; the stored switch is untouched. |
| `outfit=all\|stock` | `src/core/outfit.ts` | Forces what the rover wears for the visit and keeps nothing: `stock` is the rover as it starts, `all` wears every fitting and counts every paint as held. |
| `music=0..3` | `src/audio/score/store.ts` | The score's level for this visit. Never written. |
| `seat=0\|1` | `src/core/camera/seat.ts` | Forces the chase view or the cockpit view for this visit, without reading or writing what is kept. `seatfov=<degrees>` sets the seat's lens at rest, for a measurement. |
| `mark=0` | `src/world/mark.ts` | Nothing planted is stood and no seed is offered, for one visit. The store is not touched. |
| `checklist=drafts` | `src/core/checklist.ts` | Placeholders count on the reader's checklist too: a review aid. |
| `finale=directed` | `src/worlds/blackhole/pack/finale.ts` | The black hole's finale as a cinematic of its own (`'cine:*'`, `state.cinematic`) instead of played. |
| `lens=0\|1` | `src/worlds/blackhole/pack/lens.ts` | The black hole's light-bending off, or on whatever the quality tier. |
| `wormhole=0` | `src/world/wormhole.ts`, `src/core/tour.ts` | Both mouths of the wormhole are left unbuilt, and the tour reckons no way through it. |
| `message=0` | `src/worlds/blackhole/pack/tesseract/message.ts` | The tesseract's loose shelf is left inert. |
| `wave=0` | `src/worlds/earth/pack/wave.ts` | No wave comes by itself on Earth's beach; the horn still calls one. |
| `meteors=0\|now` | `src/world/meteors/index.ts` | No showers; or every wait short, for a review. `craters=0`: showers dig nothing and leave no stones. |
| `ring=flat` | `src/core/ring.ts` | The Wheel is drawn as a level strip, for comparison. |
| `spin=0` | `src/worlds/wheel/pack/spin.ts` | The Wheel's spin is stilled: its pushes and the floor under the grip. |
| `stream=0` | `src/core/stream.ts`, `src/core/worlds.ts` | Builds every place with its world and every cell of the world: the comparison case. |
| `bare=1` | `src/core/worlds.ts`, `src/ui/index.ts` | A world without a pack loads as bare ground and sky. |
| `lazy=1` | `src/core/worlds.ts` | Builds no place with its world but its port. |
| `nofx=1` | `src/render/postfx.ts`, `src/ui/photo.ts` | Renders without the post-processing chain. |
| `aa=msaa\|fxaa` | `src/render/postfx.ts` | Pins the anti-aliasing mode. |
| `gallery` | `src/main.ts` | Installs the prop gallery beside the landing pad. With `dress` (`src/world/props-gallery.ts`) worlds without a pack are dressed as they load. |
| `rocketlab`, `rocketlab=mars` | `src/main.ts`, `src/world/rocket/lab.ts` | Stands a Moon lander and its launch tower on a pad for review. |
| `lifelab` | `src/main.ts` | Installs the life lab. `plants=<world id>`, `dense=<number>` and `lifestream=own` are read by `src/world/life/plants/lab.ts`; `parade=<x>,<z>,<bearing>` by `src/world/life/beings/lab.ts`. |
| `soundlab` | `src/main.ts` | Installs the mixing desk (`src/audio/lab.ts`): a meter and a trim for every bus, the score's energy by hand, every sound on a button. |
| `streamlab=<density>` | `src/core/stream.ts`, `src/core/stream/lab.ts` | Plants a test layer for the stream. |
| `bays=<count>` | `src/world/zones/projects.ts`, `src/world/zones/bughunt/plan.ts` | Previews Hangar Row with that many bays, recombined from the projects in the content. |

**Other things the page writes outside itself**

- The history: `rewriteUrl` in `src/ui/index.ts` uses `history.replaceState` and
  `history.pushState` to put `view=page` in the address, and keeps the chapter a page view was
  opened at in the history entry's state under the key `zemanisterChapter` (`CHAPTER_STATE`), so
  that Forward comes back to the same place. `chapterInHistory` reads it back and accepts only
  a world id.
- Photo mode (`src/ui/photo.ts`) saves or shares a PNG; its name has the form
  `zemanister-<world>-<yyyymmdd-hhmmss>.png` (`PhotoShot.name`). The page keeps nothing of it.
- The college row of the pause menu copies the college link to the clipboard
  (`src/ui/college.ts`, `collegeUrl` in `src/core/college.ts`).
- A Grand Tour lives in the tab: nothing of an unfinished run is stored. From its second stop
  until the clock stops, `src/core/tour.ts` listens for `'beforeunload'`, so that the browser
  asks before the page is left.

### Where to look

- The files named in [4.2](#42-the-keys-at-a-glance): each keeper's key, reader and writer stand together near the top of its file.
- `src/core/migrate.ts`: the move from the old names.
- `src/core/college.ts`: the college link.
- `src/main.ts`: the comment that lists the URL parameters, and `startAt`.
- `src/ui/index.ts`: `viewUrl`, `rewriteUrl`, `chapterInHistory`, `readSeen`.
- `src/ui/records.ts`: the "Clear records" button.

---

## 5. The catalogue of events

Systems do not call each other to announce things: they emit events on one bus,
`ctx.events`. The interface `GameEvents` in `src/types.ts` declares every event and the type of
its payload. The long comments on the events in that file are the
contract (who may emit, who must answer, in what order) and are worth reading in full.

Many of the newer events come in pairs that share one shape: something asks (`'music:set'`,
`'ghost:show'`, `'view:set'`, `'companion:show'`), exactly one system listens, keeps the choice
between visits and answers with the state as it stands (`'music:change'`, `'ghost:change'`,
`'view:change'`, `'companion:change'`). The interface draws its control from the answer, and
where the answer never comes (the system failed to build) it offers no control. `'tour:order'`
and `'tour:phase'` are the same pair for an order instead of a setting: one listener, and
nothing of an order is kept. A second shared shape is the event that is fed every frame for as
long as something should show and lets go by itself when it is no longer fed: `'ui:readout'`,
`'ui:checklist'` and `'ui:mark'`.

Not everything is announced on the bus. The passport, the outfit, the tour, the checklist and
the marks each tell whoever asked through their own `onChange`
([3.12](#312-ghosts-the-grand-tour-the-outfit-the-checklist-and-the-marks)).

### 5.1 The bus

`EventBus<E>` (`src/core/events.ts`) is a small typed bus:

| Member | Meaning |
| --- | --- |
| `on(type, handler)` | Subscribe. Returns an unsubscribe function. |
| `once(type, handler)` | Subscribe for one event. |
| `off(type, handler)` | Unsubscribe. |
| `emit(type, payload)` | Call every handler, synchronously, in subscription order, inside `emit`. A handler that throws is logged and the others still run. |

Three things follow from that and are relied on throughout:

- an event is a function call: when `emit` returns, every listener has run;
- events are global, and a world's listeners outlive the visit to that world, so a pack's
  listener checks `ctx.worlds.current.id` (or `shown`) before it acts;
- some payload objects are reused from one emit to the next (`'rover:signal'`,
  `'rover:shift'`, `'world:load'`, `'ui:checklist'`, and `'ui:readout'` and `'ui:mark'` may
  be): a listener reads the payload and does not keep it.

### 5.2 Diagrams: who emits what

The game's core systems and the groups of events they emit.

```mermaid
erDiagram
    EventBus }o--|| GameEvents : "typed by"
    Game ||--o{ LifecycleEvents : "emits"
    InputSystem ||--o{ ActionEvents : "emits"
    InputSystem ||--o{ MenuEvents : "emits ui:nav, ui:accept, ui:back"
    Interactions ||--o{ ZoneEvents : "emits"
    Interactions ||--o{ InteractEvents : "emits"
    Physics ||--o{ PhysicsEvents : "emits"
    RoverSystem ||--o{ RoverEvents : "emits"
    WorldsSystem ||--o{ WorldEvents : "emits"
    BreakablesSystem ||--o{ PropEvents : "emits"
    ActivitiesSystem ||--o{ ActivityEvents : "emits"
    Quality ||--o{ QualityEvents : "emits"
    SkySystem ||--o{ SkyEvents : "emits"
    WaterSystem ||--o{ WaterEvents : "emits"
    AudioSystem ||--o{ AudioEvents : "emits audio:mute and music:change"
    CameraSystem ||--o{ ViewEvents : "answers with view:change"
    GhostSystem ||--o{ GhostEvents : "answers with ghost:change"
    TourSystem ||--o{ TourEvents : "emits tour:phase, tour:stop, tour:penalty, tour:finish"
```

The flight, the interface, the companion and the places.

```mermaid
erDiagram
    FlightSystem ||--o{ RocketEvents : "emits rocket:stage and rocket:pad"
    FlightSystem ||--o{ FlightEvents : "emits flight:choose, flight:phase, flight:helm, flight:trip"
    FlightSystem ||--o{ CineEvents : "emits cine:fade and nothing else of a cinematic"
    FlightSystem ||--o{ NoticeEvents : "feeds ui:readout and ui:mark"
    UserInterface ||--o{ FlightEvents : "answers with flight:chosen"
    UserInterface ||--o{ LifecycleEvents : "emits start and pause"
    UserInterface ||--o{ ActionEvents : "emits action:interact, action:reset and action:mute from its buttons"
    UserInterface ||--o{ TravelEvents : "emits rover:travel and ui:transit"
    UserInterface ||--o{ CineEvents : "emits cine:skip"
    UserInterface ||--o{ SettingEvents : "asks with music:set, ghost:show, view:set, companion:show, tour:order"
    InputSystem ||--o{ CineEvents : "emits cine:skip"
    Companion ||--o{ CompanionEvents : "answers with companion:change"
    WorldPlaces ||--o{ NoticeEvents : "emit ui:notice, ui:readout, ui:checklist, ui:page, ui:chapter, ui:travel"
    WorldPlaces ||--o{ CineEvents : "the directed finale, and the curtains of the black hole and the wormhole"
    WorldPlaces ||--o{ PhysicsEvents : "hits staged by hand"
```

In both diagrams the right-hand entities are groups of events, not types: the label on a line
or the tables below say which events a group holds. `UserInterface` stands for `src/ui/`,
`WorldPlaces` for the places and packs under `src/world/` and `src/worlds/`, `FlightSystem`
for everything under `src/world/flight/` and `src/world/space/`, `CameraSystem` for the rig
with its seat, and `GhostSystem` and `TourSystem` for `src/core/ghosts.ts` and
`src/core/tour.ts`.

### 5.3 Lifecycle

| Event | Payload | Emitted by | Main listeners |
| --- | --- | --- | --- |
| `load:progress` | `{ progress: number; label: string }` | `src/core/game.ts` (before each install, for the home pack's steps, and once with "Ready"); `startAt` in `src/main.ts` | `src/ui/index.ts` (the loading card) |
| `ready` | none | `src/core/game.ts`, once the first frames have been drawn | `src/ui/index.ts`, `src/audio/audio.ts`, `src/world/mars/base.ts` |
| `start` | none | `src/ui/index.ts` (the visitor chose to start); `src/core/game.ts` with `?autostart` | `src/core/game.ts` (sets `state.started`), `src/core/camera.ts`, `src/audio/audio.ts`, `src/input/touch.ts`, `src/ui/index.ts`, `src/world/mark.ts`, `src/world/zones/landing.ts` |
| `pause` | `{ paused: boolean }` | `syncBlocking` in `src/ui/index.ts` | `src/core/game.ts` (sets `state.paused`), `src/audio/audio.ts`, `src/input/input.ts`, `src/input/touch.ts`, `src/core/outfit.ts` (a paint in mid-turn is snapped), `src/world/mark.ts`, `src/world/sky.ts`, `src/world/space/index.ts` (the glow is let go), `src/world/wormhole.ts`, `src/world/zones/garden.ts`, `src/world/zones/garden/echo.ts`, `src/worlds/blackhole/pack/hole.ts` |
| `resize` | `{ width: number; height: number }` | `Game.resize` in `src/core/game.ts` | `src/core/camera.ts`, `src/input/touch.ts`, `src/ui/index.ts`, `src/world/sky.ts` |

### 5.4 Input actions

Discrete presses. `src/input/input.ts` emits them through the table `ACTION_EVENT`, from the
keyboard, a gamepad and the touch controls, straight from the DOM event that caused them (the
gamepad from its poll). None of them carries a payload. Two rules of that file decide whether
a press becomes an event at all:

- during a cinematic the hop, interact and pause presses become `'cine:skip'` instead
  (`SKIP_ACTIONS`);
- while driving input is not accepted (before the start, while paused, while a dialog owns
  the input, during a cinematic) every action is dropped except pause, mute and photo.

| Event | Emitted by | Main listeners |
| --- | --- | --- |
| `action:hop` | `src/input/input.ts` | `src/vehicle/rover.ts`, `src/world/companion.ts`, `src/world/flight/helm.ts` (at a ship's helm a press goes to the other view) |
| `action:reset` | `src/input/input.ts`; `src/ui/index.ts` (the pause menu's recall) | `src/vehicle/rover.ts`, `src/world/companion.ts`, and five activities that end their run on it (`src/worlds/earth/pack/roundup.ts`, `src/worlds/jupiter/pack/stomp.ts`, `src/worlds/mercury/pack/dawn.ts`, `src/worlds/neptune/pack/dash.ts`, `src/worlds/uranus/pack/curl.ts`) |
| `action:interact` | `src/input/input.ts`; `src/ui/index.ts` (the card's button) | `src/core/interactions.ts` (activates the focused item), `src/world/companion.ts` |
| `action:ping` | `src/input/input.ts` | `src/audio/audio.ts`, `src/world/companion.ts` |
| `action:mute` | `src/input/input.ts`; `src/ui/index.ts` | `src/audio/audio.ts` |
| `action:pause` | `src/input/input.ts`; `src/world/zones/landing.ts` | `src/ui/index.ts` |
| `action:photo` | `src/input/input.ts` | `src/ui/index.ts` (opens or leaves photo mode) |
| `action:view` | `src/input/input.ts`, only while driving input is live | `src/core/camera/seat.ts` (the rig goes to its other view of the rover); `src/world/flight/helm.ts` (at a ship's helm the helm hears it instead) |

### 5.5 Zones and interaction

All emitted by `Interactions` in `src/core/interactions.ts`.

| Event | Payload | Emitted by | Main listeners |
| --- | --- | --- | --- |
| `zone:enter` | `{ id: ZoneId }` | `Interactions.update` | `src/audio/audio.ts`, `src/ui/index.ts`, `src/world/companion.ts`, `src/world/zones/launch.ts`, `src/core/ghosts.ts` (reads the kept runs of that place's activities), `src/world/mark.ts`, `src/world/wormhole.ts` |
| `zone:leave` | `{ id: ZoneId }` | `Interactions.update` | `src/core/activities.ts` (abandons a run that does not roam), `src/world/mark.ts`, `src/world/zones/lake.ts`, `src/world/zones/stadium.ts` |
| `interact:focus` | `{ item: Interactable }` | `Interactions`; also re-emitted by a few places to show a card that changed while it was focused (`src/world/mars/base.ts`, `src/world/zones/bughunt/board.ts`, `src/world/zones/bughunt/site.ts`, `src/worlds/ceres/pack/yard.ts`, `src/worlds/ceres/pack/checklist.ts`, `src/worlds/ceres/pack/workshop.ts`, `src/worlds/blackhole/pack/finale.ts`) | `src/ui/index.ts` (the card and the prompt), `src/audio/audio.ts`, `src/core/camera.ts`, `src/input/touch.ts`, `src/world/companion.ts` |
| `interact:blur` | `{ item: Interactable }` | `Interactions` | `src/ui/index.ts`, `src/core/camera.ts`, `src/input/touch.ts` |
| `interact:activate` | `{ item: Interactable }` | `Interactions.activate` | `src/audio/audio.ts`, `src/ui/hunt.ts` |

### 5.6 Physics, water, sky

| Event | Payload | Emitted by | Main listeners |
| --- | --- | --- | --- |
| `physics:impact` | `{ kind: ImpactKind; other: ImpactKind \| 'ground'; force: number; position: THREE.Vector3; collider?: RAPIER.Collider; otherCollider?: RAPIER.Collider }` | `src/core/physics.ts` for a watched collider; a place may emit it for a hit it stages by hand (`src/world/zones/gym.ts`, `src/world/zones/stadium/ball.ts`, `src/worlds/earth/pack/football-pitch.ts`, `src/world/life/plants/layers.ts`, `src/worlds/blackhole/pack/dock.ts`, `src/worlds/blackhole/pack/tesseract/message.ts`) | `src/audio/audio.ts`, `src/core/camera.ts`, `src/world/zones/gym.ts` |
| `water:splash` | `{ x: number; z: number; strength: number }` | `src/world/water.ts` | `src/audio/audio.ts` |
| `sky:flash` | `{ strength: number }` | `src/world/sky.ts`, for every flash | `src/worlds/jupiter/pack/weather.ts`, `src/worlds/venus/pack/weather.ts` |

### 5.7 Rover

Emitted by `src/vehicle/rover.ts`, except `rover:travel`.

| Event | Payload | Emitted by | Main listeners |
| --- | --- | --- | --- |
| `rover:hop` | none | the rover | `src/audio/audio.ts`, `src/world/companion.ts`, and packs that react to a hop (`src/worlds/earth/pack/football-pitch.ts`, `src/worlds/jupiter/pack/stomp.ts`, `src/worlds/venus/pack/weather.ts`, `src/worlds/ceres/pack/hop/field.ts`) |
| `rover:land` | `{ speed: number }` | the rover | `src/audio/audio.ts`, `src/core/camera.ts`, `src/world/mars/mesa.ts`, `src/worlds/jupiter/pack/stomp.ts`, `src/worlds/pluto/pack/geysers.ts`, `src/worlds/saturn/pack/record.ts` |
| `rover:boost` | `{ active: boolean }` | the rover | `src/audio/audio.ts`, `src/core/camera.ts`, `src/ui/index.ts`, two files of Earth's pack, `src/worlds/blackhole/pack/orbit.ts` |
| `rover:respawn` | `{ cause: RespawnCause }` | the rover, whenever it is put back | `src/audio/audio.ts`, `src/core/camera.ts`, `src/core/edge.ts`, `src/core/lean.ts`, `src/core/ring.ts`, `src/core/stream.ts`, `src/core/tour.ts` (the reset key costs seconds), `src/ui/index.ts`, `src/world/companion.ts`, `src/world/flight/index.ts` and `src/world/flight/solo.ts` (a trip ends or goes on where the rover now is), `src/world/liner/lifts.ts`, `src/world/mark.ts`, `src/world/meteors/index.ts`, `src/world/wormhole.ts`, and nearly every activity (which ends or resets its run) |
| `rover:teleport` | none | `rover.teleport` | `src/core/camera.ts` (cuts instead of swinging round), `src/core/edge.ts`, `src/core/lean.ts`, `src/core/ring.ts`, `src/core/stream.ts`, `src/core/tour.ts` (the ring the rover was put on sleeps), `src/world/companion.ts`, `src/world/flight/index.ts`, `src/world/flight/solo.ts`, `src/world/liner/lifts.ts`, `src/world/mark.ts`, `src/world/meteors/index.ts`, `src/world/wormhole.ts`, `src/world/zones/launch.ts`, several packs |
| `rover:shift` | `{ dx: number; dz: number; dy: number; by: 'edge' \| 'carry' \| 'ring' }`, reused | the rover: `'edge'` when it is carried round a world that ends in its own curve and `'ring'` when it is carried once round the ring (both inside its fixed step, with `dy` 0), `'carry'` at once from `RoverApi.shift` (a lift, a ship moved with the rover inside) | everything that keeps a place that follows the rover adds the vector in its handler: `src/core/camera.ts`, `src/core/edge.ts`, `src/core/ring.ts`, `src/world/companion.ts`, `src/world/sky.ts`, `src/world/space/index.ts`, `src/world/mark.ts`, `src/world/meteors/index.ts`, and three places (`src/world/mars/dressing/twister-force.ts`, `src/worlds/pluto/pack/geysers.ts`, `src/worlds/venus/pack/lava.ts`). On `'edge'` only, `src/core/activities.ts` abandons the run and `src/core/ghosts.ts` drops the recording |
| `rover:travel` | `{ id: ZoneId }` | `src/ui/index.ts`, just before a quick trip moves the rover | `src/core/activities.ts` (abandons the run), `src/core/breakables.ts`, `src/core/ghosts.ts`, `src/core/tour.ts` (a running tour ends), most activity places |
| `rover:signal` | `{ amount: number }`, reused | the rover, while it is beyond the drivable radius | `src/audio/audio.ts`, `src/ui/index.ts` |
| `rover:swim` | `{ active: boolean }` | the rover | `src/audio/audio.ts` |
| `rover:weightless` | `{ active: boolean }` | the rover, on every change of `weightless` | `src/ui/index.ts`, `src/input/touch.ts`, and four places that end a run, withdraw an offer or put their switches back when the rover goes afloat (`src/worlds/blackhole/pack/dive.ts`, `src/worlds/blackhole/pack/orbit.ts`, `src/worlds/ceres/pack/hop.ts`, `src/worlds/ceres/pack/workshop.ts`) |

### 5.8 Worlds and places

Emitted by `src/core/worlds.ts`.

| Event | Payload | Emitted by | Main listeners |
| --- | --- | --- | --- |
| `world:change` | `{ from: WorldId; to: WorldId; carried?: boolean }` | `enter`. `carried`: the rover was not placed there, it rode in a ship or flew; no `'rover:teleport'` follows, nothing cuts, and the new world is not shown yet | `src/vehicle/rover.ts` (takes the new world's gravity and feel), `src/world/sky.ts`, `src/audio/audio.ts`, `src/core/camera.ts`, `src/core/game.ts` (clears `state.inspecting`), `src/core/lean.ts`, `src/core/ring.ts`, `src/core/stream.ts`, `src/core/activities.ts` (abandons the run), `src/core/breakables.ts`, `src/core/ghosts.ts`, `src/core/outfit.ts`, `src/core/tour.ts`, `src/world/flight/index.ts`, `src/world/flight/solo.ts`, `src/ui/index.ts`, `src/ui/photo.ts`, `src/world/companion.ts`, `src/world/mark.ts`, `src/world/meteors/index.ts`, `src/world/wormhole.ts`, and listeners in most packs |
| `world:unlock` | `{ id: WorldId }` | `enter`, on a first landing | `src/ui/index.ts` (a notice, unless the world is `open`), `src/world/companion.ts` |
| `world:load` | `{ id: WorldId; state: WorldLoadState; progress: number; label: string }`, reused | the pack loader, and it alone | `src/ui/index.ts` (it alone speaks for a load), `src/audio/audio.ts`, `src/world/dress/gallery.ts`, `src/world/flight/trip.ts` |
| `site:state` | `{ world: WorldId; id: string; state: SiteState }` | the pack loader, when a place changes state | `src/ui/index.ts` (the map and the travel tiles) |

### 5.9 Props

| Event | Payload | Emitted by | Main listeners |
| --- | --- | --- | --- |
| `prop:break` | `{ kind: BreakKind; position: THREE.Vector3; speed: number; lit: boolean; total: number }` | `src/core/breakables.ts`; not for a break asked with `{ quiet: true }` | `src/audio/audio.ts`, `src/core/camera.ts`, `src/ui/index.ts` (a line at certain counts) |
| `prop:restore` | `{ kind: BreakKind; position: THREE.Vector3 }` | `src/core/breakables.ts` | no listener in the code today |

### 5.10 The ships, trips and cinematics

A trip between worlds is played, so it sends none of the `cine:*` events but `'cine:fade'`.
The one cinematic left is the black hole's finale in its directed form (`?finale=directed`).

| Event | Payload | Emitted by | Main listeners |
| --- | --- | --- | --- |
| `rocket:stage` | `{ count: number }` | `src/world/flight/index.ts`, when a section is stacked on the lander or the count is set | `src/world/zones/launch.ts` |
| `rocket:pad` | `{ world: WorldId }` | `src/world/flight/index.ts`: a ship now stands on this world's pad (it touched down there, or followed the rover there after a quick trip or the rover's own flight) | `src/world/dress/port.ts`, `src/world/mars/base.ts`, `src/world/mars/mesa.ts`, `src/world/zones/launch.ts` |
| `flight:choose` | `{ from: WorldId; way?: FlightWay }` | `src/world/flight/index.ts`: from a pad aboard a ship, or (with `way: 'rover'`) from the launch plate for the rover's own flight | `src/ui/index.ts` (opens the destination chooser) |
| `flight:chosen` | `{ from: WorldId; to: WorldId \| null; tour?: boolean }` | `src/ui/index.ts`, exactly once per `flight:choose`. `tour`: by ship, the long way round was asked for | `src/world/flight/index.ts` (begins the load and the trip, or stands down on `null`), `src/audio/audio.ts` |
| `flight:phase` | `{ phase: FlightPhase; from: WorldId; to: WorldId }` | `src/world/flight/trip.ts`, for a ship's trip only: each phase once, `'touchdown'` also when a trip is cut short | `src/audio/audio.ts`, `src/world/dress/port.ts`, `src/world/mars/base.ts`, `src/world/zones/launch.ts`, `src/worlds/blackhole/pack/dive.ts`, `src/worlds/blackhole/pack/dock.ts`, `src/worlds/ceres/pack/workshop.ts`, `src/worlds/earth/pack/wave.ts` |
| `flight:helm` | `{ active: boolean; leg: 'up' \| 'down' \| 'space' }` | `src/world/flight/helm.ts`: the visitor has a ship's controls, or has let go; `leg` says what the controls do now | `src/ui/index.ts` (hints), `src/input/touch.ts` (labels) |
| `flight:trip` | `{ way: FlightWay; from: WorldId; to: WorldId; active: boolean; arrived: boolean }` | `src/world/flight/trip.ts` and `src/world/flight/solo.ts`, at the two ends of a trip by ship and of the rover's own flight | `src/ui/index.ts`, `src/audio/audio.ts`, `src/core/tour.ts`, `src/world/companion.ts`, `src/world/sky.ts`, `src/worlds/ceres/pack/workshop.ts` |
| `cine:begin` | `{ id: string; skippable: boolean }` | `src/worlds/blackhole/pack/finale.ts`, directed only | `src/ui/index.ts`, `src/input/input.ts`, `src/world/zones/launch.ts`, a few packs |
| `cine:caption` | `{ text: string; kicker?: string }` | `src/worlds/blackhole/pack/finale.ts`, directed only | `src/ui/index.ts` |
| `cine:fade` | `{ opacity: number; seconds: number; color?: 'black' \| 'white' }` | `src/world/flight/trip.ts` (the short curtain of a trip that is cut), `src/world/space/veil.ts` (the glow as ground and globe change places), `src/world/wormhole/curtain.ts`, `src/worlds/blackhole/pack/fall/curtain.ts`, `src/worlds/blackhole/pack/tesseract.ts` | `src/ui/index.ts`, `src/world/space/index.ts` |
| `cine:end` | `{ id: string; skipped: boolean }` | `src/worlds/blackhole/pack/finale.ts`, directed only | `src/ui/index.ts`, `src/input/input.ts` |
| `cine:skip` | none | `src/input/input.ts`; `src/ui/index.ts` | `src/worlds/blackhole/pack/finale.ts`, `src/ui/index.ts`, `src/input/input.ts` |

### 5.11 Activities

Emitted by `createActivities` in `src/core/activities.ts`. "The places" means the files that
run an activity (the moon's zones, Mars's places, and one or two files in each other world's
pack).

| Event | Payload | Emitted by | Main listeners |
| --- | --- | --- | --- |
| `activity:countdown` | `{ id: string; count: number }` | `start` and the service's `fixedUpdate` | `src/audio/audio.ts`, `src/ui/activity.ts`, `src/core/ghosts.ts` (the ghost takes its mark), a few places |
| `activity:start` | `{ id: string }` | when a countdown reaches zero | `src/ui/activity.ts`, `src/core/breakables.ts`, `src/core/ghosts.ts` (recording begins), `src/world/dress/dress.ts`, the places |
| `activity:split` | `{ id: string; label: string; time: number; delta: number \| null }` | `split` | `src/audio/audio.ts`, `src/ui/activity.ts` |
| `activity:finish` | `ActivityResult` | `finish` | `src/audio/audio.ts`, `src/ui/activity.ts`, `src/ui/index.ts`, `src/world/companion.ts`, `src/core/ghosts.ts` (the run is kept if it is the one to keep), the places (boards, their own ghosts, the offer to go again) |
| `activity:cancel` | `{ id: string; reason: string; restart: boolean }` | `cancel`, and `start` when it replaces a run | `src/audio/audio.ts`, `src/ui/activity.ts`, `src/ui/index.ts`, `src/core/ghosts.ts`, the places |
| `activity:records` | none | `clearRecords` | `src/core/breakables.ts`, `src/core/ghosts.ts`, `src/core/tour.ts`, `src/world/terrain.ts` (the fresh craters), `src/ui/index.ts`, and every place that keeps something beside the records ([4.5](#45-what-clearing-the-records-clears)) |
| `bughunt:complete` | `{ total: number }` | `src/world/zones/bughunt/index.ts`, when the last bug is filed | no listener in the code today |

The reason a run is cancelled with is a plain string, and some reasons are compared by the
places that hear them: a rover that goes aboard a ship or lifts off on its own flight cancels
the run with `'Boarded the rocket'` (`src/world/flight/index.ts`, `src/world/flight/solo.ts`).

### 5.12 The Grand Tour

The tour is not an activity and has events of its own. The first is an order to the tour's
system (`src/core/tour.ts`), which is its only listener; the other four are emitted by that
system and heard by `src/ui/tour.ts` (the strip on the HUD, the passport's panel, the records'
card).

| Event | Payload | Emitted by | Main listeners |
| --- | --- | --- | --- |
| `tour:order` | `{ order: 'arm' \| 'disarm' \| 'end' }` | `src/ui/index.ts` (the passport's Grand Tour panel), or anything | `src/core/tour.ts` alone. An order that does not fit the phase is ignored |
| `tour:phase` | `{ phase: TourPhase; reason: string }` | the tour, on every change of phase. `reason`: why a tour ended without a result, in words for the visitor | `src/ui/tour.ts` |
| `tour:stop` | `{ world: WorldId; count: number; time: number; delta: number \| null }` | the tour, in its fixed step, when the rover drives onto a world's ring. `delta`: seconds against the best run's stop of the same count | `src/ui/tour.ts` |
| `tour:penalty` | `{ seconds: number; why: 'reset' }` | the tour, when the reset key adds seconds to the clock | `src/ui/tour.ts` |
| `tour:finish` | `{ value: number; previous: number \| null; improved: boolean; medal: Medal \| null }` | the tour, at the last stop: it follows the last `'tour:stop'` in the same step and comes before `'tour:phase'` with `'done'` | `src/ui/tour.ts` |

### 5.13 Interface

| Event | Payload | Emitted by | Main listeners |
| --- | --- | --- | --- |
| `ui:notice` | `{ text: string }` | anything that wants a short notice: `src/core/passport.ts`, `src/core/outfit.ts`, `src/core/ghosts.ts`, `src/core/tour.ts`, `src/core/camera/seat.ts`, `src/world/companion.ts`, `src/world/flight/`, `src/world/mark.ts`, `src/world/meteors/index.ts`, `src/world/wormhole.ts`, and most places | `src/ui/index.ts` (a short notice near the top of the screen; dropped during a cinematic) |
| `ui:readout` | `{ id: string; title: string; cells: readonly { label: string; value: string; fine?: string }[]; note?: string; say?: string }`, may be reused | fed every frame by whoever has something standing to say: a ship's trip (`src/world/flight/readout.ts`), the rover's own flight (`src/world/flight/solo.ts`), the Mars ship's lifts (`src/world/liner/lifts.ts`), a meteor shower (`src/world/meteors/index.ts`), the wormhole (`src/world/wormhole.ts`), and places (`src/worlds/blackhole/pack/hole.ts`, `src/worlds/blackhole/pack/tesseract.ts`, `src/worlds/blackhole/pack/finale.ts`, `src/worlds/ceres/pack/hop.ts`, `src/worlds/ceres/pack/workshop/meter.ts`, `src/worlds/earth/pack/wave.ts`, `src/worlds/wheel/pack/spin.ts`) | `src/ui/index.ts` (a standing readout on the HUD; one at a time, another `id` replaces it); `src/worlds/ceres/pack/workshop/meter.ts` |
| `ui:checklist` | `{ world: WorldId; stamp: number; places: readonly Readonly<ChecklistPlace>[]; next: number; here: boolean; metres: number; turn: number; reading: number }`, reused | `src/worlds/ceres/pack/checklist.ts`, every frame while the rover is free on Ceres on the college link | `src/ui/index.ts` (the HUD's small marker that points at the next unseen group or card). The counts are not in it: the interface reads them from `checklist` |
| `ui:mark` | `{ label: string; fine: string; x: number; y: number; inside: boolean }`, may be reused | `src/world/flight/solo.ts`, every frame while the destination of the rover's own flight should be bracketed | `src/ui/index.ts` (a bracket on the destination's globe, or an arrow at the edge of the picture when it is out of it) |
| `ui:page` | none | `src/world/dress/boards.ts`, four of the moon's places, `src/worlds/ceres/pack/yard.ts`, `src/worlds/ceres/pack/checklist.ts`, `src/worlds/ceres/pack/workshop.ts`, `src/worlds/blackhole/pack/tesseract/windows.ts`, `src/worlds/blackhole/pack/tesseract/message.ts` | `src/ui/index.ts` (opens the page view) |
| `ui:chapter` | `{ world: WorldId }` | `src/world/dress/boards.ts`, `src/world/dress/exhibit.ts`, `src/worlds/blackhole/pack/port.ts`, `src/worlds/blackhole/pack/tesseract/windows.ts` | `src/ui/index.ts` (opens the page view at that world's chapter) |
| `ui:tool` | `{ id: string; detail?: string }` | Project bays, the pit, chapter exhibits, the portfolio tour and the photo album | `src/ui/index.ts` opens the tool and passes on its detail. |
| `lab:enter` | none | `src/ui/hunt.ts`, once the Moon has loaded after the hunt | `src/ui/route.ts` ends the portfolio tour and `src/worlds/moon/pack/lab.ts` builds the room. |
| `music:play` | `{ midi: number; delay?: number }` or `{ scratch: number }` | `src/ui/studio.ts` | `src/audio/audio.ts` plays a generated sound on the interface bus. |
| `ui:nav` | `{ dx: -1 \| 0 \| 1; dy: -1 \| 0 \| 1 }` | `src/input/input.ts`, only while a dialog owns the input | `src/ui/index.ts` |
| `ui:accept`, `ui:back` | none | `src/input/input.ts` | `src/ui/index.ts` |
| `ui:travel` | `{ id: ZoneId }` | The project bay for this site, the wormhole fallback, the portfolio tour, weather, album, signal hunt and the developer room's return lift | `src/ui/index.ts` applies the travel rules. `src/core/tour.ts` counts requests during the Grand Tour. |
| `ui:transit` | `{ from: WorldId; to: WorldId; active: boolean; arrived: boolean }` | `src/ui/index.ts`, in step with `state.transit` | `src/world/flight/index.ts`, `src/world/flight/solo.ts`, `src/audio/audio.ts`, `src/core/tour.ts` (a running tour ends), `src/world/zones/projects.ts`, `src/worlds/ceres/pack/workshop.ts`, `src/worlds/earth/pack/wave.ts` |

### 5.14 Settings, the companion, the ghosts and the view

| Event | Payload | Emitted by | Main listeners |
| --- | --- | --- | --- |
| `quality:change` | `{ settings: QualitySettings }` | `Quality.set` in `src/core/quality.ts` | `src/core/game.ts`, `src/core/stream.ts`, `src/core/worlds.ts`, `src/core/ring.ts`, `src/render/postfx.ts`, `src/ui/index.ts`, `src/world/sky.ts`, `src/world/scatter.ts`, a few dressing layers, and a few packs (`src/worlds/blackhole/pack/lens.ts`, `src/worlds/ceres/pack/workshop.ts`, `src/worlds/earth/pack/wave/look.ts`, `src/worlds/jupiter/pack/weather.ts`) |
| `audio:mute` | `{ muted: boolean }` | `src/audio/audio.ts` | `src/ui/index.ts` |
| `music:set` | `{ level: MusicLevel }` | `src/ui/index.ts` (the pause menu's Music control), or anything | `src/audio/audio.ts` alone, which keeps the choice between visits |
| `music:change` | `{ level: MusicLevel }` | `src/audio/audio.ts`, on `'ready'` and after every change | `src/ui/index.ts`, whose control shows it |
| `companion:show` | `{ shown: boolean }` | `src/ui/index.ts` (the pause menu's switch) | `src/world/companion.ts` |
| `companion:change` | `{ shown: boolean }` | `src/world/companion.ts`, once when it is built and after every change | `src/ui/index.ts` |
| `ghost:show` | `{ shown: boolean }` | `src/ui/index.ts` (the pause menu's switch); the ghost system's own debug handle | `src/core/ghosts.ts` alone, which keeps the choice between visits |
| `ghost:change` | `{ shown: boolean }` | `src/core/ghosts.ts`, once when it is built and after every change | `src/ui/index.ts` |
| `view:set` | `{ view: CameraView }` | `src/ui/index.ts` (the HUD's view button, the pause menu's View row), or anything | `src/core/camera/seat.ts` alone (the camera rig's seat), which keeps the choice between visits |
| `view:change` | `{ view: CameraView; seated: boolean }` | `src/core/camera/seat.ts`: once when the rig is built, then whenever the choice or `seated` is not what the last one said | `src/ui/index.ts` (its button, the pause menu's row, a notice, what a screen reader is told) |

### Where to look

- `src/types.ts`: `GameEvents`, with the contract of each event in its comment.
- `src/core/events.ts`: `EventBus`.
- `src/input/input.ts`: `ACTION_EVENT` and the rule that turns presses into `cine:skip`.
- To find every emitter or listener of one event, search `src/` for `emit('<name>'` and `on('<name>'`.

