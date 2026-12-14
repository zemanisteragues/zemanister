# The thirteen worlds

A catalogue of the thirteen worlds of Zemanister, one section per world, written from the files
under `src/worlds/` and the code each world's pack builds from. For how worlds are loaded,
built and stepped in general, see [architecture](architecture.md); for the shape of the data
see [data-model](data-model.md); for what happens over time (a trip between worlds, a run of an
activity, the fall into the black hole) see [flows](flows.md); for running, testing and adding
a world see [development](development.md).

## How to read this file

- Paths are written from the repository root. Ids in backticks (`dawnline`, `mercury.dawn`,
  `venus:crossing`) are spelled exactly as in the code.
- Tuning values (radii, gravities, speeds, medal marks, lengths of runs) change often and are
  not quoted. Each is named by its field or constant and the file that holds it.
- The owner's own text lives in `src/content.ts` and is not repeated here. Where a world shows
  content, this file names the field and its shape only.
- The diagrams are Mermaid flowcharts. A box is a place (a zone, a deck, a site, a landform).
  A plain line between two boxes is ground that joins them, labelled with the id of the road
  or with how they join. An arrow is movement in one direction (a trip, the course of a run,
  a fall). A dotted arrow is a marked way that is not a road.
- The sections follow the order of the `WORLDS` table in `src/worlds/index.ts`, which is the
  display order of `WORLD_IDS` in `src/contract/ids.ts`: outward from the sun, the Wheel after
  the Moon it keeps station by, the black hole last. That is not the order of a visit: every
  ordinary visit starts on the Moon.
- The two ships are called what the visitor reads: the Moon lander and the Mars ship. In the
  code their ids are `'lander'` and `'liner'` (`ShipId` in `src/contract/ship.ts`), and the
  Moon lander's measures keep their older `ROCKET_` names (`src/worlds/rocket.ts`).

## What a world is made of

A world is two things kept strictly apart. Its **data** is a `WorldDef`
(`src/contract/world.ts`): a plain object exported by `src/worlds/<id>/def.ts` and composed
from the aspect files beside it. It is always loaded, needs no WebGL, and is what the map, the
records, the world picker and the written page view read for a world whose code was never
fetched. Its **code** is a `WorldPack` (`src/types.ts`): the default export of
`src/worlds/<id>/pack.ts`, fetched by dynamic import through `WORLD_PACKS` in
`src/worlds/index.ts` the first time the visitor goes there. The Moon is the exception: it is
the home world (`HOME_WORLD` in `src/contract/ids.ts`), its pack is imported statically by
`src/main.ts` and built at boot. All thirteen worlds stand in one scene and one physics world,
each round its own centre; being on a world is a fact about where the rover stands
(`worldAt` in `src/worlds/index.ts`). The loader, the context a pack builds against and the
stream that builds places in the background are described in [architecture](architecture.md).

The diagram shows the files of one world folder and what each side produces.

```mermaid
flowchart LR
  subgraph data_files["Data, always loaded"]
    aspects["ground.ts, sky.ts, sound.ts, feel.ts, words.ts, life.ts, places.ts"] -->|"composed by"| defts["def.ts exports the WorldDef"]
  end
  defts --> worldtable["WORLDS in src/worlds/index.ts"]
  subgraph code_files["Code, fetched on arrival"]
    packts["pack.ts exports the WorldPack"] -->|"imports"| packdir["pack folder, the systems and their layout"]
  end
  loader["WORLD_PACKS, one dynamic import per world"] --> packts
  packts -->|"host.install"| worldsys["World systems, built before the world is ready"]
  packts -->|"host.site"| sites["Sites, built with the world or in the background"]
```

| File in `src/worlds/<id>/` | Exports | Type (contract) | What it says |
| --- | --- | --- | --- |
| `def.ts` | the world's def (`MERCURY`, `MOON`, ...) | `FieldWorldDef` or `PlatformWorldDef` (`src/contract/world.ts`); the Wheel's is `WorldCore & GroundCommon & CustomGround` | id, `name`, `center`, `radius`, `recallRadius`, `gravity`, `seed`, `home`, `port`, optional `open`, `map`, `view`, and the blocks below |
| `ground.ts` | `GROUND` | `FieldGroundDef` or `PlatformGroundDef` (`src/contract/ground.ts`); the Wheel's is `GroundCommon & CustomGround` | the surface, the rim or the decks, landforms, the palette, `fallY`, `recall`. It is spread into the def, so it is read as `world.surface`, `world.landforms`, `world.shapes` |
| `places.ts` | `ZONES`, `ROADS`, `CLEAR`, `PAD`, `ACTIVITIES` (Mars spells them `MARS_ZONES`, `MARS_ROADS`, `MARS_CLEAR`, `MARS_PAD`, `MARS_ACTIVITIES`; the Moon exports no `CLEAR`, its def says `clear: []`) | `ZoneDef`, `RoadDef`, `ClearStrip`, `PadDef`, `ActivityDef` | the places, the roads, the ground kept bare, where a ship stands, the challenges |
| `feel.ts` | `FEEL` | `WorldFeel` (`src/contract/feel.ts`) | how the rover drives |
| `sky.ts` | `SKY` | `WorldSkyDef` (`src/contract/sky.ts`) | the look of the sky, the bodies that hang in it (its own moons and neighbouring worlds), and `space`: how the world itself looks from outside, in another world's sky and on a trip |
| `sound.ts` | `SOUND` | `WorldSoundDef` (`src/contract/sound.ts`, `src/contract/score.ts`) | the sound bed, the arrival figure, and `score`: the generated music under the bed |
| `words.ts` | `WORDS` | `WorldWords` (`src/contract/words.ts`) | short names, the tagline, the accent colour, the small picture (`glyph`) |
| `life.ts` | `LIFE` | `WorldLifeDef` (`src/contract/life.ts`) | the names of its beings and plants, and the disc their settlement stands on |
| `pack.ts` | default `WorldPack` | `WorldPack` (`src/types.ts`) | the code: what is installed for the whole world, and its sites |
| `pack/` | | | the systems the pack installs, and a `layout.ts` (or similar) with where they stand |

Five worlds have one more data file: `src/worlds/earth/pitch.ts` (the five-a-side pitch),
`src/worlds/neptune/course.ts` (the pier, the wall, the fins, the gale),
`src/worlds/pluto/vents.ts` (the geyser vents), and `src/worlds/moon/showers.ts` and
`src/worlds/mercury/showers.ts` (each a `ShowerDef`, the table of that world's meteor
showers). The Wheel's two ground files carry more than the others': `src/worlds/wheel/places.ts`
holds the lie of its land as numbers and `src/worlds/wheel/ground.ts` exports that land as two
pure functions (`floorHeight`, `floorKind`), because its pack lays its own ground.

The rule that keeps the two sides apart is written at the top of `src/worlds/index.ts`: nothing
in a def or an aspect file may import `src/config.ts`, three.js, the physics engine or any
system at run time, because `src/config.ts` re-exports the world data and the page view reads
it without WebGL. `pack.ts`, with whatever only it imports, is the one exception: it is code,
it may import anything, and nothing may import it statically. Two data files do read a file of
their pack folder: `src/worlds/mercury/places.ts` reads
`src/worlds/mercury/pack/trail-course.ts` and `src/worlds/saturn/life.ts` reads
`src/worlds/saturn/pack/layout.ts`. Both are pure numbers and must stay so, because they are
loaded with the data.

### Vocabulary

| Term | Meaning | Defined in |
| --- | --- | --- |
| zone | A named place with a level disc at height 0, a spawn and a colour. Its `kind` is `'portfolio'`, `'activity'` or `'port'`. Zone ids are a closed list, `ZONE_IDS` | `ZoneDef` in `src/contract/world.ts`, `src/contract/ids.ts` |
| port, pad | The port is the zone a ship stands in (`WorldDef.port`). The pad is the point inside it where the ship stands (`WorldDef.pad`): the Moon lander on the Moon, the Mars ship on every other world. The lander's ramp and the Mars ship's lift come down on the south side on every world | `PadDef` in `src/contract/world.ts`, `src/world/flight/index.ts` |
| launch plate | A round plate on the lane south of the pad of the world the rover is on, where the rover's own flight begins. There is one plate, moved; it belongs to the flight, not to a pack | `SPACE.plate` in `src/contract/space.ts`, `src/world/flight/solo/plate.ts` |
| ring of lights (in the code: the dial) | The Grand Tour's mark at a landing place: a ring with one light per world near the port's spawn, which appears once a tour is armed. Driving onto it tours the world | `TOUR.dial` in `src/contract/tour.ts`, `tourMark` in `src/core/tour/route.ts`, `src/core/tour/dial.ts` |
| neighbour | Another world hung in a world's own sky: an entry of `sky.bodies` whose `body` is a world id, drawn from that world's `sky.space` | `SkyFixtureDef` in `src/contract/sky.ts` |
| home | The zone a lost rover is sent to when no other is nearer, and where a quick trip arrives (`WorldDef.home`). Only on the Moon is it not the port | `WorldCore` in `src/contract/world.ts` |
| site | A place a pack declares with `host.site`. It is built with the world when it is `eager` or is the port, otherwise in the background, nearest to the rover first. Its systems are stepped only while the rover is near (`wake`) or one of the site's own activities is running. A site may be a zone (its id is the zone's id) or a place that is no zone (`venus:crossing`) | `SiteDef` in `src/contract/stream.ts` |
| world system | A system a pack installs with `host.install` from `WorldPack.build`. It is built before the world is ready, is updated while the world is shown and gets fixed steps while the world is current | `WorldHost` in `src/types.ts` |
| field, platforms, custom | The three kinds of ground (`surface`). A field is a heightfield disc. A world of platforms is decks declared as data: a disc per zone, a strip per road, and the `shapes`. `'custom'` is a ground the world's pack supplies itself through `ctx.terrain.provide`; only the Wheel uses it | `src/contract/ground.ts`, `TerrainApi` in `src/types.ts` |
| rim | How a field world ends (`rim.kind`). `'curve'`: the picture falls away past the radius and the rover is carried round to the far side (`src/contract/edge.ts`). `'shore'`: an island in a sea. `'wall'` exists in the contract and the terrain, and no world uses it today | `RimDef` in `src/contract/ground.ts` |
| recall | Where a rover that left the world is put: `'zone'` (the spawn of the nearest zone) or `'last-safe'` (where it last stood safely). `fallY` is the height below which it counts as fallen | `GroundCommon` in `src/contract/ground.ts` |
| landform, basin, clear strip | Shapes the terrain raises or digs on a field (`landforms`), a hollow dug into a zone disc (`basins`), and ground that must stay bare (`clear`) | `src/contract/ground.ts` |
| feel | How the rover drives on a world, as data. What it cannot say a pack adds in code: a wind or a pull is a push (`ctx.rover.addPush`, a `RoverPush`), a change of grip is `ctx.rover.setGrip` | `src/contract/feel.ts`, `src/types.ts` |
| fence | The one answer to "may something live here?" on a world: not beyond the radius, not on a zone disc, a road, the pad's apron, a `clear` strip or the settlement's disc, not on void or lava or where a liquid stands, not on steep ground, plus whatever the pack adds | `makeFence` in `src/world/life/fence.ts`; the rules are written on `WorldLifeDef` in `src/contract/life.ts` |
| chapter | The part of the content one world shows at its landing place: `content.chapters[worldId]`, a `Chapter` (a title, an intro, cards with an optional link, a `placeholder` flag). The black hole's is the Now page, `content.now` | `src/content.ts`, `src/contract/words.ts` |
| activity | A challenge with a record. `kind: 'time'` is seconds, lower is better. `kind: 'score'` is a count, higher is better. `medals` are the marks for gold, silver and bronze. `roaming` keeps a run alive outside its zone's disc. `limit` is the length of a scored run that its place ends on the clock. Most are runs a pad starts; three are never started, only reported when the thing happens (`ctx.activities.report`): `earth.wave`, `wheel.float` and `playground.bughunt` | `ActivityDef` in `src/types.ts` |
| ghost | The visitor's best run of an activity, kept in the browser and replayed beside the next run as a translucent rover. An activity has one when its data says `ghost` | `GhostSpec` in `src/contract/ghost.ts`, `src/core/ghosts.ts` |
| score | The generated music under a world's sound bed: ranges, densities and timbres as data, never a written sequence of notes | `ScoreDef` in `src/contract/score.ts`, `src/audio/score.ts` |
| dress kit, life kit | The shared builders packs use: road furniture, rim markers, the rock field, the standard pad and the chapter boards (`src/world/dress/`), and beings, settlements and plants (`src/world/life/`) | see [architecture](architecture.md) |

Where to look:

- `src/worlds/index.ts`: `WORLDS`, `WORLD_LIST`, `worldAt`, `ALL_ZONES`, `ALL_ACTIVITIES`, `WORLD_PACKS`
- `src/contract/world.ts`, `src/contract/ground.ts`, `src/contract/feel.ts`, `src/contract/life.ts`, `src/contract/words.ts`: the types of the data
- `src/types.ts`: `WorldPack`, `WorldHost`, `ActivityDef`
- `src/contract/stream.ts`: `SiteDef`, `SiteHandle`

## The thirteen at a glance

The chapter themes are the ones the comment on `Chapter` in `src/content.ts` assigns to each
world. That comment names no theme for the Wheel, whose chapter is `content.chapters.wheel`
like any other, and none for Ceres, which carries the college application (`CollegeContent`).

| id | Name shown (`WorldDef.name`) | Chapter or theme | Ground and edge | Zones | Activities | Only here |
| --- | --- | --- | --- | --- | --- | --- |
| `mercury` | Mercury | Early life | Field of cratered rock, rim `'curve'` | `dawnline` | `mercury.dawn` | A world laid out as a sundial; a day that sweeps round it; the memory trail (`content.college.milestones`); with the Moon, one of the two worlds whose meteor showers dig craters |
| `venus` | Venus | School years | Field of basalt, rim `'curve'`, a volcano and a lava lake | `cinder` | `venus.crust` | Lava that puts the rover back; thick air that makes a hop a steered flight |
| `earth` | Earth | Home | Field, rim `'shore'`: an island in a swimmable sea | `shore` | `earth.roundup`, `earth.dribble`, `earth.wave` | The only `'shore'` rim; a sea and a current; a flock that reacts to how the rover drives; a big wave that rolls onto the beach, and a horn that calls one |
| `moon` | The Moon | The owner's work | Field of regolith, rim `'curve'`, one flooded basin | `landing`, `projects`, `about`, `skills`, `contact`, `playground`, `stadium`, `lake`, `circuit`, `garden`, `gym`, `launch` | `stadium.penalties`, `lake.sprint`, `lake.dive`, `circuit.lap`, `garden.echo`, `gym.sled`, `gym.shuttle`, `playground.bughunt` | The home world, built at boot; the portfolio; where the Moon lander is built and the only pad it stands on; meteor showers |
| `wheel` | The Wheel | `content.chapters.wheel` | Custom: a strip of meadow between two walls that the picture rolls into a ring; its two ends are one line, and beyond the walls there is no ground | `roundhouse` | `wheel.lap`, `wheel.float` | The only `'custom'` ground; weight made by the ring's spin; the land goes up ahead and over the rover's head; a sky that wheels round |
| `mars` | Mars | What is next | Field, rim `'curve'`, a canyon, a mesa, dunes and a dry channel | `base`, `canyon`, `mesa`, `dunes` | `canyon.run`, `mesa.leap`, `dunes.samples` | Dust devils that carry the rover; courses that run far out of their zones; a colony row with settlers of its own |
| `ceres` | Ceres | The college application | Small field, rim `'curve'` | `commons` | `ceres.hop` | Open from the first visit; where the college link starts and the reader's checklist is kept; four exhibits; a workshop that shows how the site is built; a stair of rocks hung off the rim |
| `jupiter` | Jupiter | Favourites | Platforms: the port's disc, five more round decks and three strips; a fall off any edge | `stormwatch` | `jupiter.stomp`, `jupiter.radio` | The heaviest gravity; a game for the ear that hands out `content.college.tracks` |
| `saturn` | Saturn | The owner's circle | Platforms: three rings of ice with two gaps, bridged only by the port's disc, and the lip of the wormhole; the void all round | `ringside` | `saturn.record` | A solid planet at the centre that pulls a fallen rover in; notes to collect (`content.college.notes`); a camera that leans towards the planet; one mouth of the wormhole |
| `uranus` | Uranus | Odd facts | Field of ice (`openSurface: 'ice'`), rim `'curve'` | `tiltyard` | `uranus.curl` | Grip only on rubber; the rover becomes a curling stone |
| `neptune` | Neptune | Places | Platforms: the port's disc, one long pier and three more round decks; a fall off any edge | `gale` | `neptune.dash` | A gale and gusts that push the rover; calm only behind a wall or a fin |
| `pluto` | Pluto | Small things | Field, rim `'curve'`, a heart-shaped plain of ice | `farpost` | `pluto.hang` | The lightest gravity; geysers that throw the rover |
| `blackhole` | The Black Hole | Now (the Now page) | Platforms: a ring of light round a hole, a pier, a station, the lip of the wormhole's far mouth; no ground in the middle | `horizon` | `blackhole.deep`, `blackhole.dock`, `blackhole.orbit` | Open from the first visit; a pull towards the centre; light bent round the hole; a fall that is played; the tesseract; the other mouth of the wormhole; the finale of the passport |

## Where the worlds lie, and how each is reached

Every centre is a point of a square lattice (`LATTICE` in `src/worlds/layout.ts`). A world's
whole ground fits inside its own cell (`MAX_GROUND`), so the world under a point is the one
whose centre is nearest, which is what `worldAt` computes. North is -Z and east is +X. The
Moon stands at the origin.

| `CENTERS` entry | x | z |
| --- | --- | --- |
| `venus` | -1000 | -1000 |
| `earth` | 0 | -1000 |
| `jupiter` | 1000 | -1000 |
| `wheel` | 2000 | -1000 |
| `blackhole` | -1000 | 0 |
| `moon` | 0 | 0 |
| `saturn` | 1000 | 0 |
| `mercury` | 2000 | 0 |
| `mars` | 3000 | 0 |
| `pluto` | -1000 | 1000 |
| `neptune` | 0 | 1000 |
| `uranus` | 1000 | 1000 |
| `ceres` | 2000 | 1000 |

The diagram shows the same lattice: each row runs west to east, and a line joins two worlds
one lattice step apart. The lines are not roads. Nothing is driven between worlds.

```mermaid
flowchart LR
  subgraph row_north["North row, z = -1000"]
    venus["Venus"] --- earth["Earth"] --- jupiter["Jupiter"] --- wheel["The Wheel"]
  end
  subgraph row_middle["Middle row, z = 0"]
    blackhole["The Black Hole"] --- moon["The Moon, at the origin"] --- saturn["Saturn"] --- mercury["Mercury"] --- mars["Mars"]
  end
  subgraph row_south["South row, z = 1000"]
    pluto["Pluto"] --- neptune["Neptune"] --- uranus["Uranus"] --- ceres["Ceres"]
  end
```

The Wheel's centre lies north of Mercury's and east of Jupiter's. Its strip is longer from
north to south than any other ground and still ends inside its own cell: `checkWorlds` holds
it to that (see the rules below).

### What hangs in each sky

The sun stands in the same direction on every world (`SUN` in `src/worlds/layout.ts`); a
world's sky sets its size and colour only. `HOME_PLANET` in the same file is where the Earth
hangs in the Moon's sky.

Every sky also hangs other worlds. An entry of `sky.bodies` (`SkyFixtureDef` in
`src/contract/sky.ts`) is either a body of the sky's own (a moon, written out in the entry) or
a world id, and a world id is drawn from that world's own `sky.space`, the same data a trip
shows as a globe. A body hangs at infinity: it has no parallax and everything draws over it.
Where each hangs (`bearing`, `elevation`, `radius`) is in the world's `sky.ts`, with a comment
that says why there; most neighbours hang low, so that they are in the driving camera's
picture.

| World | Moons of its own in `sky.bodies` | Worlds hung in its sky |
| --- | --- | --- |
| Mercury | none | Venus, Earth |
| Venus | none | Earth, Mercury |
| Earth | none | the Moon, Venus, Mars, the Wheel |
| The Moon | none | Earth (at `HOME_PLANET`), Venus, Mars |
| The Wheel | none | Earth, the Moon |
| Mars | two small lumpy moons (`family: 'lump'`) | Earth, Jupiter |
| Ceres | none | Jupiter, Mars |
| Jupiter | four small moons | Saturn, Mars |
| Saturn | one small moon wrapped in haze | Jupiter, Uranus |
| Uranus | none | Saturn, Neptune |
| Neptune | one small pale moon | Uranus, Pluto |
| Pluto | one large moon, low in the north | Neptune, the black hole |
| The Black Hole | none | Neptune, Pluto |

Earth's is the only sky that hangs the Wheel. Two more things cross a sky and are no body of
it (`src/world/sky/train.ts`). A string of satellites, steady points in single file, passes
over the ground of Earth and of Mars every few minutes. And over the Moon, once the Moon
lander is complete, one point of light crosses: the ship that waits above. Neither is named
anywhere a visitor reads.

### How each is reached

A world is reached in one of five ways. The steps of each, in time, are in [flows](flows.md).

- **By ship.** The Moon lander stands on the Moon's pad and on no other. It shows as many
  sections as the visitor has stacked at the Moon's `launch` zone (`ROCKET_STAGES` in
  `src/worlds/rocket.ts`), and with the last it opens. From then on the Mars ship stands on
  the pad of every other world the rover is on. The visitor drives aboard (up the lander's
  ramp, onto the Mars ship's outer lift) and a pad aboard asks where to: the helm, and in the
  Mars ship also the berth in its cargo bay. The chooser (`src/ui/chooser.ts`) offers every
  world a trip could go to and shows the one being left as "here". A trip takes one of three
  routes (`Route` in `src/world/flight/plan.ts`): `'out'` from the Moon, in the lander up to
  the Mars ship above it and on in that; `'home'` to the Moon, in the Mars ship to the lander
  above the Moon and down in that; `'across'` between two other worlds, in the Mars ship all
  the way. It is played from inside the ship, leg by leg; the rover is never stowed.
- **The rover flies itself.** Driven onto the launch plate south of a pad, the rover is
  offered the same chooser, lifts off, crosses open space and comes down on another world
  (`src/world/flight/solo.ts`). The plate does not wait for the lander: it can be used from
  the first minute.
- **A quick trip from the map** takes the rover alone to a world that is unlocked
  (`ctx.worlds.unlocked` in `src/core/worlds.ts`): one the rover has entered before (`enter`
  in the same file records it and emits `'world:unlock'`), or one whose def says `open: true`,
  which is Ceres and the black hole. The ship that belongs on that world is standing on its
  pad when the rover arrives (`'rocket:pad'`). While the lander is not complete, only the
  Moon's pad has anything on it.
- **The wormhole** joins Saturn and the black hole (`src/world/wormhole.ts`, each end a row of
  `WORMHOLE.ends` in `src/contract/wormhole.ts`). A rover that drives past the amber line at
  one mouth is taken, flies a passage that is played, and comes out of the other mouth.
  Saturn's mouth is not gated. The black hole's is `gated`: it opens once Saturn has been
  entered (`ctx.worlds.unlocked`). Either sleeps while the far world's code cannot be fetched.
- **The college link** (`?for=college`, or the fragment `#college`; `src/core/college.ts`)
  starts the visit on Ceres, with the lander counted as complete, so the Mars ship stands on
  Ceres's pad.

Above a world's swap height (`swapHeight` in `src/contract/space.ts`) its ground is not drawn:
the world is a globe, staged at the size `FIELD` in the same file gives its kind. On a ship's
climb and landing the ship stays where it is and the world leaves in the picture.

The diagram shows how a visitor comes to stand on a world.

```mermaid
flowchart TD
  visit["Ordinary visit"] -->|"starts at zone landing"| moon["The Moon, home world"]
  reader["College link"] -->|"starts at zone commons"| ceres["Ceres, open"]
  moon -->|"stack the three sections at zone launch"| lander["Moon lander on the pad of the Moon"]
  lander -->|"drive aboard, a pad aboard asks"| chooser["Destination chooser"]
  liner["Mars ship on the pad of any other world"] -->|"drive aboard, a pad aboard asks"| chooser
  plate["Launch plate south of the pad"] -->|"the rover flies itself"| chooser
  chooser -->|"a trip, played"| port["The chosen world"]
  port -->|"on any world but the Moon"| liner
  port -->|"on the Moon"| lander
  port -->|"the plate lies on its lane"| plate
  picker["Map and world picker"] -->|"quick trip, open from the start"| ceres
  picker -->|"quick trip, open from the start"| hole["The Black Hole, open"]
  picker -->|"quick trip, once entered"| landed["Any world the rover has entered"]
  saturn["Saturn, a mouth of the wormhole"] -->|"through the wormhole"| hole
  hole -->|"back through it, once Saturn has been entered"| saturn
```

Where to look:

- `src/worlds/layout.ts`: `CENTERS`, `LATTICE`, `MAX_GROUND`, `MAX_COORDINATE`, `SUN`, `HOME_PLANET`
- `src/contract/sky.ts`: `SkyFixtureDef`, the families of `SkyBodyDef`; `src/world/sky/bodies.ts` draws them
- `src/worlds/rocket.ts`: `ROCKET_PAD_RADIUS`, `ROCKET_APRON`, `ROCKET_STAGES`, `LANDER`; `src/worlds/liner.ts`: `LINER`
- `src/contract/ship.ts`, `src/contract/space.ts`: the two ships and open space as types and numbers
- `src/core/worlds.ts`: `unlocked`, `enter`, `load`
- `src/world/flight/index.ts`: the two ships, which stands where, and where each way of travel begins
- `src/world/flight/solo.ts`, `src/world/flight/solo/plate.ts`: the rover's own flight and its plate
- `src/world/wormhole.ts`, `src/contract/wormhole.ts`: the wormhole
- `src/core/college.ts`: the college link

## Rules every world's data obeys

`checkWorlds` in `src/worlds/check.ts` is a pure check of the world data: it returns one line
per problem and an empty list when the data is sound. `src/core/game.ts` runs it when the game
is created under a dev server or with the `debug` URL parameter present (`?debug=1`), and
prints each problem as a console warning. The limits themselves are constants in
`src/worlds/check.ts`. What it enforces:

- **Position.** A def's `center` is its `CENTERS` entry and on the lattice. The ground is no
  wider than `MAX_GROUND` and stays below `MAX_COORDINATE` (`worldHalfExtent` in
  `src/worlds/index.ts` says how wide a ground is: half the grid of a field, the recall radius
  of any other). No two grounds are nearer than `MIN_GAP`. `recallRadius` lies beyond
  `radius`. `gravity` lies inside the range the rover is proven for, and `fallY` inside a
  fixed range below every drive surface.
- **Field worlds.** `cells` and `size` give the one cell size every field shares. A `'curve'`
  rim needs enough grid and enough drawn ground beyond the radius for the rover to be carried
  round (`EDGE` in `src/contract/edge.ts`). A `'shore'` rim needs its coast inside the radius,
  a sea level below the zone discs, and every zone on dry land. A basin lies inside a zone
  disc. Volcanoes, bowls, mesas and scarps have slope limits. A landform's `tint` must exist
  in `paint.tints` or the palette, and a glowing channel needs `paint.glow`. A ground that
  meteors dig (`craters.fresh`) keeps a whole number of fresh bowls inside a fixed range and
  is large enough to dig in.
- **Worlds of platforms.** `recall` must be `'last-safe'`. Every deck lies inside the radius
  and close to height 0. The decks together must be solid for `ROCKET_APRON` round the pad
  (`deckCovers`). Every spawn stands on a deck (`onDeck`). Every road starts and ends on
  another deck.
- **Places.** Every world except the two in `FOUNDING` (the Moon and Mars) has exactly one
  zone, of kind `'port'`, with a radius inside a fixed range. A zone names its own world, lies
  inside the radius, has its spawn on its disc, and is nearest to its own world's centre. A
  world's `home` and `port` are zones of its own, and the port is of kind `'port'`. The pad
  lies inside the port's disc with `ROCKET_PAD_RADIUS` to spare. The port's spawn stands south
  of the pad and clear of it; on every world but the two in `FOUNDING` it must stand exactly
  due south and face north.
- **The landing lane.** The lane between the pad and the spawn carries two things that are
  not the pack's, and the check keeps them apart. The launch plate (`SPACE.plate`) lies
  between the two: the spawn stands clear of it, and it lies inside the funnel a flying rover
  is kept in (`SPACE.funnel`). The Grand Tour's ring of lights is centred a little up the
  lane from the spawn (`TOUR.dial.ahead`, or the world's own entry in `TOUR.dial.aheadAt`):
  all of it lies on the port's disc, clear of the launch plate, and where a rover that flies
  itself can come down on it.
- **From outside.** The globe a world is staged as in open space (`FIELD` in
  `src/contract/space.ts`) tops out under the band a flying rover is kept in (`SPACE.floor`).
- **The sky** (`checkSky`). Each body of `sky.bodies` has a sane size, hangs wholly above the
  horizon, clear of the sun and its glare and of every other body. A sky may not hang its own
  world. A world hung there stands far enough from the sun to show more than half a lit face
  (`LIT_FROM`); a hole is its own light and is exempt.
- **The rest.** Road ids are unique and roads stay inside the radius. An activity's `zone` is
  a zone of the same world, and a `ghost` it declares has a whole `course` number of at least
  one. A settlement lies inside the radius, off every zone disc, and on a deck where the world
  has decks. The chord of the sound bed, the score under it (`checkScore` in
  `src/contract/score.ts`, against the bed's own low notes and the world's zones and
  activities) and the horizon colours of sky and ground are checked too.
- **Ids are global.** No two worlds may share the id of a zone, an activity, a road, a
  landform or basin, a deck or a seed, and every id in `ZONE_IDS` must be on some world.

After the worlds one by one, `checkWorlds` holds four things that several features lean on
together:

- **The wormhole.** Each end of `WORMHOLE.ends` stands on a world of decks; its lip is a deck
  of that world; the point a rover is taken at, the point it comes out at and the amber line
  are on a deck and in that order; a rover comes out clear of the ship's apron; the far side
  leads back; the throat hangs in its own world's cell, clear of every deck.
- **The outfit.** The rover's stock paint is the palette's and is the home world's; the
  pennant and the ring of lights on the rover count the worlds; and the paint a world's stamp
  earns stands off that world's own ground colours (`LIVERIES` in `src/contract/outfit.ts`).
- **The meteor showers.** `FRESH.reach` equals the seeded craters' own reach. Each table
  (`SHOWERS` in `src/worlds/moon/showers.ts` and `src/worlds/mercury/showers.ts`) falls on a
  field with `craters.fresh` that ends in a curve or a wall, never in the first minute after
  an arrival, with craters of a size the ground's own craters allow and the store keeps.
- **The ring.** The Wheel's ground is `'custom'`. The numbers of `RING`
  (`src/contract/ring.ts`) agree with each other and with the ground's step; the world's
  `gravity` is what the spin makes at the floor; the sky turns against the spin; no fog can
  begin nearer than the ring is long; the strip with its margins lies inside the recall
  radius and inside its own cell of the lattice; the port's disc lies between the walls and
  `RING.clear` short of both ends, the pad's apron between the walls, and every road on the
  strip.

Where to look:

- `src/worlds/check.ts`: `checkWorlds`, `checkSky`, `onDeck`, `FOUNDING`
- `src/contract/ids.ts`: `WORLD_IDS`, `ZONE_IDS`, `HOME_WORLD`
- `src/contract/space.ts`, `src/contract/tour.ts`, `src/contract/wormhole.ts`, `src/contract/outfit.ts`, `src/contract/meteors.ts`, `src/contract/ring.ts`, `src/contract/score.ts`: the numbers the shared checks read

## What the packs have in common

Eleven of the thirteen packs (all but the Moon's and Mars's, which are older) follow one
pattern in `WorldPack.build`. Knowing it makes the tables below quick to read. (The Wheel
follows it too, after one step of its own: its ground is the first thing it installs.)

1. Where a world has a liquid, or something drawn with a shader of its own, that is installed
   first, so that the fence knows where the liquid stands and the load compiles the shader.
2. `dressWorld` (`src/world/dress/dress.ts`) lays road furniture (lamp posts, edge studs,
   signs), rim markers and a streamed rock field from the world's data, parks the kit's shader
   programs under the world, and returns a `Dressing`. Each part can be switched off
   (`roads: false`, `markers: false`, `rocks: false`; on a world of decks all three are off
   unless asked for), and `keep` names ground of the pack's own.
3. One fence serves all the life of the world: `dressing.lifeFence()`, or `makeFence` if the
   dressing failed to build or was skipped. (The Wheel makes its own with `makeFence`: its
   lamps keep further from the ring's two ends than its life has to.)
4. `createBeings` (`src/world/life/beings/beings.ts`) installs the world's beings.
   `declareSettlement` (`src/world/life/settlement.ts`) declares their settlement as a site
   with the default id `<world>:settlement` unless the pack names another, and hands back a
   `skyline` factory for what must show from afar, which the pack installs with the world.
   (Ceres and the Wheel have no settlement.)
5. `createPlants` (`src/world/life/plants/`) installs the plants from the world's species list
   in `src/world/life/plants/worlds/<id>.ts`, streamed by cell round the rover.
6. The port is a site with the zone's id. On these eleven worlds it stands the kit's pad
   (`makePort` in `src/world/dress/port.ts`) and the chapter boards (`makeChapterBoards` in
   `src/world/dress/boards.ts`), then the pack's own buildings.
7. The activity and the things "on the way to nothing" are further sites. What must be seen
   or judged from everywhere is a world system instead: Mercury's dawn, Neptune's gale and
   Whistle, Pluto's geysers, the black hole's pull, Earth's wave, the Wheel's spin, the meteor
   showers of the Moon and Mercury.

`WorldPack.steps` is the number of `host.install` calls made before the world is ready (the
pack's own, those of its `eager` sites and those of its port). It is the denominator of the
loading progress, so it has to match the code.

The words at every landing place come from the content, never from the pack. A chapter the
owner has not written yet has `placeholder: true`, and every board of it carries
`PLACEHOLDER_LABEL` (`src/contract/words.ts`).

### What stands at every landing place

A port builds the pad and what is round it. Three things on the pad and its lane are not the
pack's. Each hangs in the scene itself, is moved to the world the rover is on, and is the same
on all thirteen worlds, so the sections below do not repeat them.

| Thing | Where | Whose |
| --- | --- | --- |
| The ship | On the pad (`WorldDef.pad`): the Moon lander on the Moon, as many sections of it as are stacked; the Mars ship on every other world, once the lander is complete. The ship that does not belong there is not drawn and not solid, except while the two are docked on a trip | `src/world/flight/index.ts`; built by `src/world/rocket/` and `src/world/liner/` |
| The launch plate | On the lane, `SPACE.plate.z` south of the pad's centre: a dark plate with a painted ring and, while it can be used, a column of light. It has no collider. Driven onto, it offers the rover's own flight | `src/world/flight/solo/plate.ts` |
| The Grand Tour's ring of lights | Near the port's spawn, `TOUR.dial.ahead` up the lane towards the pad. Three worlds have an entry of their own in `TOUR.dial.aheadAt`: the Moon and Mars, whose lane has something of its own there, and the black hole, where the ring lies further in so that it is inside the funnel a flying rover is kept in. One light per world round a hub; nothing of it is built until a tour is first armed | `src/core/tour.ts`, `src/core/tour/dial.ts` |

From the ground near a parked ship the chase view rests looking up at it
(`src/world/flight/portview.ts`); a run, or a place that sets a rest of its own, keeps the
view.

### Chapter exhibits

At nine landing places, look for the glowing pads beside the chapter boards. Pull up
to an object to see its card. **Inspect** plays its sound and opens the written chapter.
Three objects also have a second button that opens one of the [rover tools](README.md#rover-tools).

| World | Landing place | What to look for |
| --- | --- | --- |
| Mercury | Dawnline Station | Tripod camera with **Photo missions** |
| Venus | Cinder Rest | Swimming lane rope with floats |
| Earth | Home Shore | Football and a dumbbell on a rack |
| The Wheel | The Roundhouse | Loop sculpture with repeating chevrons |
| Mars | Touchdown Base | Acoustic guitar with **Play guitar** |
| Jupiter | Stormwatch Deck | Turntable with **Scratch vinyl**, and an easel with a clapperboard |
| Uranus | The Tiltyard | Magnifier over a pattern of diamonds |
| Neptune | Gale Pier | Globe with location pins |
| Pluto | Far Post | Potted snake plant and a walking lantern |

Each pack installs its `<world>:exhibit` system after the boards. The shapes and positions
live in `src/worlds/<world>/pack/exhibit.ts`. The shared `makeExhibit`
(`src/world/dress/exhibit.ts`) checks the ground and spacing, takes the card from the
boards and sets up the solid objects and their pads. The exhibit leaves with its site.

### What belongs to no world

- The companion creature (`src/world/companion.ts`) is installed at boot and travels with the
  rover everywhere.
- The two ships, the trips, the rover's own flight and open space (`src/world/flight/`,
  `src/world/rocket/`, `src/world/liner/`, `src/world/space/`) are installed at boot and are
  updated wherever the rover is.
- The passport (`src/core/passport.ts`) stamps a world the first time the rover stands at its
  landing place, and the Moon when a visit first starts there. Every stamp but the Moon's
  earns the rover a paint in that world's colours (`LIVERIES` in `src/contract/outfit.ts`,
  held against the passport by `src/core/outfit.ts`); the Moon's is the stock paint.
- The Grand Tour (`src/core/tour.ts`) is one clock from the first ring of lights the rover
  drives onto until it has driven onto every world's. It is not an activity: an activity may
  be played during one.
- The ghosts (`src/core/ghosts.ts`) record and replay the best run of every activity whose
  data says `ghost`.
- Planting (`src/world/mark.ts`, kept by `src/core/marks.ts`): stopped on open ground on any
  world, the rover is offered a seed of whatever that ground grows there, by the world's own
  rules of where each species grows. What is planted grows by the visitor's clock between
  visits (the law is in `src/contract/mark.ts`).
- Two kits are shared code that a pack installs with its own data: the meteor showers
  (`createMeteorShower` in `src/world/meteors/index.ts`, with the world's `ShowerDef`) and the
  wormhole (`createWormholeEnd` in `src/world/wormhole.ts`, with the world's row of
  `WORMHOLE.ends`). They appear below in the tables of the worlds that install them.

### The score of each world

Every `sound.ts` carries a `score` (`ScoreDef`): a hold (held notes), and up to three
stems that may be left out by writing `null`: a pulse (the bass), an arp (a figure) and a lead
(a second melody that walks along the world's own landing figure). `follow` says how much the
music follows the rover's speed, a run, a push on the rover and the pack's weather loops.
`yield` names activities during which the place itself is the instrument and the rhythm keeps
out; `quiet` names zones where that is so all the time. The header of each `sound.ts`
describes its score in words; the tempos and levels are in the data.

| World | `hold.kind` | Pulse | Arp | Lead | `yield`, `quiet` |
| --- | --- | --- | --- | --- | --- |
| Mercury | `'glass'` | yes | yes | no | |
| Venus | `'strings'` | yes | no | no | |
| Earth | `'strings'` | yes | yes | yes | |
| The Moon | `'strings'` | yes | yes | no | `yield: ['garden.echo']`, `quiet: ['garden']` |
| The Wheel | `'brass'` | yes | yes | no | |
| Mars | `'strings'` | yes | yes | yes | |
| Ceres | `'strings'` | yes | no | yes | |
| Jupiter | `'brass'` | yes | yes | no | `yield: ['jupiter.radio']` |
| Saturn | `'glass'` | yes | yes | yes | `yield: ['saturn.record']` |
| Uranus | `'glass'` | yes | no | yes | |
| Neptune | `'strings'` | yes | yes | yes | |
| Pluto | `'glass'` | yes | no | no | |
| The Black Hole | `'organ'`, with `swell: 'stops'` | no | no | no | |

The audio that plays a score is `src/audio/score.ts` with the files under `src/audio/score/`.
Nothing is ever signalled by the score alone (the header of `src/contract/score.ts`).

### Which activities have a ghost

Ten activities replay the visitor's best run. Eight say so in their data (`ghost: { course }`
on the `ActivityDef`) and are served by the one system in `src/core/ghosts.ts`. Two are older
and keep a recorder and a store of their own; they obey the same switch ("Ghost runs" in the
pause menu, `ghostsShown` in `src/core/ghosts/store.ts`).

| Activity | World | Ghost kept by |
| --- | --- | --- |
| `mercury.dawn` | Mercury | `src/core/ghosts.ts` |
| `venus.crust` | Venus | `src/core/ghosts.ts` |
| `lake.sprint`, `gym.shuttle` | The Moon | `src/core/ghosts.ts` |
| `circuit.lap` | The Moon | `src/world/zones/circuit/ghost.ts` |
| `dunes.samples` | Mars | `src/core/ghosts.ts` |
| `canyon.run` | Mars | `src/world/mars/canyon/ghost.ts` |
| `ceres.hop` | Ceres | `src/core/ghosts.ts` |
| `neptune.dash` | Neptune | `src/core/ghosts.ts` |
| `blackhole.orbit` | The Black Hole | `src/core/ghosts.ts` |

Whoever moves the start, a gate or the finish of such a course, or retunes what it is driven
with, adds one to `course` in the same change: every kept ghost of it is then dropped. The
Wheel's lap has none on purpose: the comment on its activities in
`src/worlds/wheel/places.ts` says a recorded run's samples jump one length of the ring at
the carry. The keys the shared system stores under are `GHOST_KEYS` in
`src/contract/ghost.ts`; for the browser's store as a whole see [data-model](data-model.md).

Where to look:

- `src/world/dress/index.ts`: the dress kit in one list
- `src/world/dress/port.ts`, `src/world/dress/boards.ts`: the standard pad and the chapter boards
- `src/world/life/index.ts`, `src/world/life/settlement.ts`, `src/world/life/fence.ts`: beings, settlements, the fence
- `src/world/life/plants/worlds/`: one species list per world
- `src/contract/score.ts`, `src/contract/sound.ts`: `ScoreDef`, `WorldSoundDef`
- `src/contract/ghost.ts`, `src/core/ghosts.ts`: `GhostSpec`, the recorder and the replay
- `src/contract/tour.ts`, `src/contract/space.ts`: `TOUR.dial`, `SPACE.plate`

---

## Mercury

`MERCURY` in `src/worlds/mercury/def.ts` is a `FieldWorldDef`. `home` and `port` are both
`dawnline`.

### What the visitor finds

The world is laid out on one line, the dawn line, which runs due south from the mast on the
central massif (the Gnomon) through the pad and down the station's lane to the ring road (the
Rim Run). West of it is the night side, east of it the day. Positions round the world are
given as a clock angle measured from due south (`src/worlds/mercury/pack/layout.ts`).

| Place | Id | What it shows |
| --- | --- | --- |
| Dawnline Station (zone, port) | `dawnline` | The kit's pad and the chapter boards (`content.chapters.mercury`), a habitat and a tank on the night side, a solar array on the day side, the gate that names the Rim Run, the pad that starts the dawn run and the board with its record, a fingerpost |
| The Gnomon | world system `mercury:gnomon` | The mast on the massif, the stones round the bare dial at its foot, and the marked mouths of the rays |
| The memory trail | site `mercury:trail` | `content.college.milestones`, a `Section` of `Entry` items (title, body, optional `when` and link), one waystone per item. Driving onto a stone's pad shows its card and lights the stone for good |
| The mirror field | site `mercury:mirrors` | Rows of small mirrors on posts turned to the sun. Each breaks by itself |
| The cold trap | site `mercury:cold-trap` | A crater whose floor is ice, with a pad and a short card. The tyres lose most of their grip on it |
| The way to the caravan | site `mercury:caravan-way` | A fingerpost on the Rim Run and a file of studs leading to the caravan |
| The caravan | site `mercury:caravan` | The Sunchasers' settlement on the night side |

Which milestones were read is kept in the browser by `src/worlds/mercury/pack/trail-store.ts`
under `zemanister.trail.v1` (see [data-model](data-model.md)). It is not cleared with the records.

### The ground

`GROUND` in `src/worlds/mercury/ground.ts`: `surface: 'field'`, `rim.kind: 'curve'`,
`recall: 'zone'`. The landforms are a `'massif'` in the middle (`gnomon-massif`), three
`'scarp'` ridges across the ring road (built by `wrinkle`), one `'bowl'` (`cold-trap`, tinted
`ice`) and a `'shade'` (`night-side`) that paints the western half dark. The roads are
`rim-run`, a closed loop, and `dawnline-spur`. The `clear` strips keep bare the dial
(`gnomon-dial`), the mirror field, the rays (`rayStrips`) and the memory trail (`trailStrips`).
`craters.fresh` says that meteors dig this ground and how many of the newest bowls are kept
between visits.

`src/worlds/mercury/feel.ts` describes a fast drive with strong grip (its header calls it the
fastest in the system; Neptune's `topSpeed` is higher, but the gale takes most of it away
upwind): besides the six required fields it sets `topSpeed`, `boostSpeed`, `brake` and
`boostRefill`. `gravity` is in `def.ts`.

### The activity

| Id | Title | Kind | What the visitor does | Implemented in |
| --- | --- | --- | --- | --- |
| `mercury.dawn` | Outrun the dawn | score, in seconds, roaming | A pad on the spur puts the rover on its mark on the Rim Run and counts down. Then the day turns about the Gnomon like the hand of a clock, ever faster. The rover must stay on the night side. Time spent in the light adds up, and at `LIGHT_LIMIT` the run ends. The score is the seconds survived | `src/worlds/mercury/pack/dawn.ts` (`createDawnRun`), drawn by `src/worlds/mercury/pack/dawnlight.ts` |

Out on the Rim Run the line soon moves faster than the rover. Nearer the Gnomon it sweeps
slower, so the rays (bare lanes that curl inward from the Rim Run, `RAY_STARTS` and `rayAt` in
`src/worlds/mercury/places.ts`) are the way to last longer. How the medal marks were measured
is written in the header of `dawn.ts`. The best run is kept as a ghost (`ghost` in the
activity's data).

### Life and forces

The beings are the Sunchasers; the plants are Shutterblooms and Spike cacti
(`src/worlds/mercury/life.ts`, species in `src/world/life/plants/worlds/mercury.ts`). The sky
is black with the largest sun of any world and shooting stars; Venus hangs low in the north
and the Earth low in the west (`src/worlds/mercury/sky.ts`). No weather pushes the rover. The
only steady forces on it are the reduced grip on the cold trap's ice (`ctx.rover.setGrip` in
`src/worlds/mercury/pack/extras.ts`) and the slide that takes a rover resting on the massif
back down to the dial (`SLIDE` in `src/worlds/mercury/pack/gnomon.ts`).

Every few minutes of free driving outside the station a meteor shower comes
(`src/world/meteors/`, with Mercury's table `SHOWERS` in `src/worlds/mercury/showers.ts`).
Streaks cross the sky, small rocks flash and patter, and each big one is marked on the ground
by a ring and a column of light before it lands. A landing throws the rover and whatever lies
loose, and digs a real crater: the terrain changes its own ground (`TerrainWorldApi.dig`),
the meteorite is left lying in the bowl, and the newest bowls are kept in the browser and dug
again on the next visit (`src/world/terrain/fresh.ts`). Nothing holds the rover or takes the
view. Here the craters lie only where the pack lets solid things stand: in the ring between
the dial and the Rim Run, off every ray's berth (`where` in `src/worlds/mercury/pack.ts`).
When a shower comes and what calls it off is written in the header of
`src/world/meteors/index.ts`; `?meteors=0` switches the showers off and `?craters=0` lets them
fall without digging.

The score (`SOUND.score` in `src/worlds/mercury/sound.ts`) is brittle and quick: a glass hold,
a short dry bass and a quick figure, with no second melody.

### Systems the pack installs

| System | File | What it does |
| --- | --- | --- |
| `mercury:dressing` | `src/world/dress/dress.ts` | Lamps on the Rim Run only, a streamed rock field limited by `rockShare`, no rim markers |
| `mercury:beings` | `src/worlds/mercury/pack/people.ts` | The Sunchasers (`declareCaravan`) |
| `mercury:heliograph` | `src/worlds/mercury/pack/people.ts` | The caravan's mast, seen from the Rim Run |
| `mercury:plants` | `src/world/life/plants/` | The plants, streamed |
| `mercury:gnomon` | `src/worlds/mercury/pack/gnomon.ts` | The mast, the stones, the rays' mouths, the slide |
| `mercury:dawn` | `src/worlds/mercury/pack/dawn.ts` | The hand of light and the rules of the run, for the whole world |
| `mercury:meteors` | `src/world/meteors/index.ts` (`createMeteorShower`) | The meteor showers, after the dressing and the plants, whose fence and rocks they keep clear of |

| Site | Built | Systems inside |
| --- | --- | --- |
| `dawnline` (the port, with a radius wide enough to reach the start mark) | with the world | `mercury:station` (`src/worlds/mercury/pack/station.ts`), `mercury:exhibit` |
| `mercury:mirrors` | with the world (`eager`) | `mercury:mirror-field` (`src/worlds/mercury/pack/extras.ts`) |
| `mercury:cold-trap` | background | `mercury:ice` (`src/worlds/mercury/pack/extras.ts`) |
| `mercury:caravan-way` | background | `mercury:way` (`src/worlds/mercury/pack/extras.ts`) |
| `mercury:trail` | background | `mercury:trail` (`src/worlds/mercury/pack/trail.ts`) |
| `mercury:caravan` | background | the settlement (`declareSettlement`) |

### Before you touch it

- The dawn run is a system of the world, not of the station: the hand is seen and the rover
  judged wherever it is. The station only stands the pad and the board.
- The crater field comes from one seeded stream and is placed against the roads, the zones
  and the `clear` strips. Moving any of those moves every crater placed after it. The
  settlement and the memory trail were chosen against the crater field as built; the comments
  in `src/worlds/mercury/life.ts` and `src/worlds/mercury/pack/trail-course.ts` say so.
- A `'massif'` is not a barrier: a rover with speed runs some way up it. The Gnomon therefore
  stands on a solid plinth of the pack's own.
- The mirror field is `eager`. The comment in `src/worlds/mercury/pack.ts` gives as the
  reason that the flight picks ground cameras east of the pad. That was the directed flight,
  which no longer exists (trips are played from inside the ship); the site is still built
  with the world.
- `src/worlds/mercury/places.ts` exports helpers the pack also uses (`onRayBerth`,
  `SOLID_RING`): solid things keep off the berth of every ray, and so do the craters a meteor
  digs.
- The showers' table is data that `checkWorlds` reads at boot, so
  `src/worlds/mercury/showers.ts` imports nothing of the pack. The loose stones a landing
  leaves are spare instances of the rock field's own pool, not meshes of their own.

Where to look:

- `src/worlds/mercury/places.ts`, `src/worlds/mercury/ground.ts`: the layout as data
- `src/worlds/mercury/showers.ts`, `src/world/meteors/`: the meteor showers
- `src/worlds/mercury/pack.ts`: the order of the installs and `ownGround`
- `src/worlds/mercury/pack/dawn.ts`, `src/worlds/mercury/pack/dawnlight.ts`: the run
- `src/worlds/mercury/pack/trail.ts`, `src/worlds/mercury/pack/trail-course.ts`, `src/worlds/mercury/pack/trail-store.ts`: the memory trail

---

## Venus

`VENUS` in `src/worlds/venus/def.ts` is a `FieldWorldDef`. `home` and `port` are both `cinder`.

### What the visitor finds

| Place | Id | What it shows |
| --- | --- | --- |
| Cinder Rest (zone, port) | `cinder` | The kit's pad with a wind sock, the chapter boards (`content.chapters.venus`), radiators, a habitat, a canopy, and a fingerpost naming the ways out |
| The crossing | site `venus:crossing` | The start gate and pad on the west shore of the lava lake, the slabs and islets in it, the finish on the east shore |
| The Drifters' kilns | site `venus:settlement` | The settlement, hung with lanterns |
| Trail cairns | site `venus:trails` | Lanterns on stacks of stones from the port to the volcano and to the arch |
| The basalt arch | site `venus:arch` | A bridge of rock over the west lava channel |
| The crater lookout | site `venus:lookout` | A cairn, a scope and a pad under the lip of the volcano's crater. The scope names each place of the world and how far off it lies |

### The ground

`GROUND` in `src/worlds/venus/ground.ts`: `surface: 'field'`, `rim.kind: 'curve'`,
`recall: 'zone'`. The landforms are a `'volcano'` (`cinder-cone`), two glowing `'channel'`
landforms (`lava-run`, `lava-west`, both `glow: true`, so their floors answer `'lava'` to
`surfaceAt`) and a `'bowl'` (`lava-lake`). `paint.glow` is set, which the glowing channels
require. One road, `cinder-shore`, leads from the station to the lake.

The lake and the pond in the volcano's crater are water bodies with a lava look that nothing
floats in. The pack pours them (`src/worlds/venus/pack/lava.ts`); the level and the bowl are
`LAVA_LAKE` in `ground.ts`.

`src/worlds/venus/feel.ts` sets `sink` (a cap on the fall speed) and `airSteer` (steering in
the air), and `topSpeed`, `boostSpeed` and `brake`.

### The activity

| Id | Title | Kind | What the visitor does | Implemented in |
| --- | --- | --- | --- | --- |
| `venus.crust` | Crust crossing | time, roaming | Hop from the west shore to the east shore over slabs of crust and islets of rock. A slab starts to sink shortly after the wheels touch it. The islets must be taken in order. A dip in the lava puts the rover back on the last islet it reached with time added. The clock stops when the wheels stand on the east shore | `src/worlds/venus/pack/crossing.ts` (`createCrossing`), with the slabs and islets in `src/worlds/venus/pack/slabs.ts` |

The best crossing is kept as a ghost (`ghost` in the activity's data).

### Life and forces

The beings are the Drifters; the plants are Ember trees and Chimney corals
(`src/worlds/venus/life.ts`). The sky is an overcast with no sun disc and silent lightning;
the Earth hangs low in the north and Mercury low in the west-north-west
(`src/worlds/venus/sky.ts`). The score (`SOUND.score` in `src/worlds/venus/sound.ts`) is heavy:
dark strings and a bass that does not keep time, with no figure and no second melody. It
follows the pack's rumble and hiss nearly as much as the driving.

The air is a set of pushes on the rover (`src/worlds/venus/pack/weather.ts`): a drag on the
wheels that sets the real top speed, a stronger drag in the air that the throttle paddles
against (so a hop is steered and carried), and a heavier drag on the crust of the lake. During
a lightning flash (`'sky:flash'`) the volcano's summit is drawn through the haze.

Lava is not driven through. A rover whose wheels go under a lava body, or that stands on the
glowing floor of a channel, is put back where it last stood on cool ground; if it goes in
again from the same place within a few seconds, it is recalled to the port.

### Systems the pack installs

| System | File | What it does |
| --- | --- | --- |
| `venus:lava` | `src/worlds/venus/pack/lava.ts` | Pours the lake and the crater's pond, and enforces the rule for a rover in lava |
| `venus:air` | `src/worlds/venus/pack/weather.ts` | The drag, the paddle in the air, the crust's drag, the summit shown in a flash, the bed's gusts |
| `venus:dressing` | `src/world/dress/dress.ts` | Road lamps, rim markers, the streamed rock field |
| `venus:beings` | `src/worlds/venus/pack/people.ts` | The Drifters (`declareDrifters`) |
| `venus:lantern-mast` | `src/worlds/venus/pack/people.ts` | The settlement's mast, seen from the port |
| `venus:plants` | `src/world/life/plants/` | The plants |

| Site | Built | Systems inside |
| --- | --- | --- |
| `cinder` (the port) | with the world | `venus:port`, `venus:chapter`, `venus:exhibit`, `venus:station` (`src/worlds/venus/pack/port.ts`) |
| `venus:crossing` | with the world (`eager`), in slices | `venus:crust` (`src/worlds/venus/pack/crossing.ts`) |
| `venus:settlement` | background | the settlement |
| `venus:trails`, `venus:arch`, `venus:lookout` | background | one system each, of the same name (`src/worlds/venus/pack/extras.ts`) |

### Before you touch it

- The lake is a `'bowl'` landform, not a basin: a basin must lie inside a zone disc and this
  lake is far larger. The bed's `surfaceAt` is `'regolith'`. Whatever must keep off the lava
  asks `ctx.water.bodyAt`.
- `topSpeed` and `boostSpeed` in `feel.ts` are not the speeds reached. They are where the
  engine's force fades to nothing, chosen so that it balances the pack's drag at the intended
  speeds. Change the drag and the feel together.
- The crossing takes the lava rule over while one of its runs is on (`intercept` in
  `lava.ts`): there a dip costs time instead of sending the rover to cool ground.
- The east channel runs along the grid's diagonal, which the terrain can only lay as a
  staircase of short legs. Its floor is kept narrow on purpose.
- The lava is installed before the dressing so that the one fence keeps life off it.

Where to look:

- `src/worlds/venus/ground.ts`: `LAVA_LAKE`, the landforms
- `src/worlds/venus/pack/layout.ts`: where everything of the pack stands
- `src/worlds/venus/pack/lava.ts`, `src/worlds/venus/pack/weather.ts`: the lava and the air
- `src/worlds/venus/pack/crossing.ts`, `src/worlds/venus/pack/slabs.ts`: the activity

---

## Earth

`EARTH` in `src/worlds/earth/def.ts` is a `FieldWorldDef`. `home` and `port` are both `shore`.

### What the visitor finds

| Place | Id | What it shows |
| --- | --- | --- |
| Home Shore (zone, port) | `shore` | The kit's pad with a wind sock, the chapter boards (`content.chapters.earth`), changing huts, a notice board, and due south the beach with the Holiday-makers' deck chairs and parasols, and the wave horn: a post where the walk meets the sand, with a pad that calls a wave in |
| The big wave | world system `earth:wave` | A wall of water that rises far out to the south after a horn sounds, rolls in, breaks, runs up the beach and drains back |
| The Round-up | site `earth:roundup` | The meadow, the stone pen and the start pad at the meadow's gate |
| The five-a-side pitch | site `earth:football` | A rectangle of sand east of the port with two goals, defenders on spring bases, gates and a ball |
| The fishing village | site `earth:village` | Huts at the top of the west beach, where the lane from the port ends |
| The jetty | site `earth:jetty` | A plank deck the rover can drive out on, with two boats beside it |
| The lookout | site `earth:lookout` | At the foot of the lighthouse: a plaque, a bell, a telescope, a bench |
| The field walls | site `earth:walls` | Dry stone walls along the lanes that tumble when rammed and are stood up again unseen |

### The ground

`GROUND` in `src/worlds/earth/ground.ts`: `surface: 'field'`, `rim.kind: 'shore'`,
`recall: 'zone'`. It is the only world with a `'shore'` rim: the ground falls to a beach and
then to a level sea bed. The rim's fields are `level`, `coast`, `wander`, `beachRun`, `bedRun`
and `depth`. There are no craters (`craters.count` is 0), because the sea level must stay
below every inland hollow. The landforms are two `'plain'` landforms (`meadow`, and
`fives-pitch` with `surface: 'sand'`) and a `'mesa'` (`lighthouse-hill`) with one ramp. The
roads are `shore-meadow`, `lookout-track`, `village-lane` and `beach-walk`. The `clear` strips
are the pitch and the way onto it (`PITCH_CLEAR` in `src/worlds/earth/pitch.ts`).

The sea is not part of the ground. The pack adds it as one ring-shaped, swimmable water body
(`earth:sea`, with `innerRadius` at the top of the beach). `WorldDef.radius` lies out in the
sea, as the contract says for an island.

`src/worlds/earth/feel.ts` describes the heaviest rocky world: a low hop, tyres that bite, a
`brake` of its own, and `hillAssist` so the hill's ramp stays climbable.

### The activities

| Id | Title | Kind | What the visitor does | Implemented in |
| --- | --- | --- | --- | --- |
| `earth.roundup` | Round-up | time, roaming | Drive the flock of sheep through the gate of the stone pen. Approached slowly from behind they walk ahead in a bunch; approached fast, or on boost, they bolt, each its own way. The clock stops when the last one is in | `src/worlds/earth/pack/roundup.ts` (`createRoundup`), the flock in `src/worlds/earth/pack/flock.ts` |
| `earth.dribble` | Beach five-a-side | score, in points, roaming | A run of fixed length on the sand pitch. Dribble the ball past the defenders; a goal scores a point, and one more for each gate the ball was taken through on the way. Then the attack goes the other way. Flattening a defender is a foul and costs time | `src/worlds/earth/pack/football.ts` (the game) and `src/worlds/earth/pack/football-pitch.ts` (the pitch and the ball) |
| `earth.wave` | Wave ride | score, in metres, roaming | Not a run that is started. Whoever paddles out and rides the face of the big wave shoreward has the metres of the longest ride reported as a result when the wave is over | `src/worlds/earth/pack/wave.ts` (`createWave`) |

All three belong to the one zone, `shore`. The comments on `earth.dribble` and `earth.wave`
in `src/worlds/earth/places.ts` state that their medal marks are reasoned, not measured. None
of the three has a ghost.

### Life and forces

Earth has no people of its own. The Holiday-makers are visitors from the other worlds, one or
two of a kind, each kind drawn from scratch in `src/worlds/earth/pack/people.ts` (`visitors`
chooses who is there for the quality tier's level of detail). Some keep the village, some sit
on the beach, and up to two roam, each on a patch chosen so that it never touches the
pasture. The sheep (`SHEEP`) are the island's own. The plants are Palms, Oaks and pines,
Flowers, and Bushes and grass (`src/worlds/earth/life.ts`).

`src/worlds/earth/pack/shoreline.ts` holds what is felt everywhere on the island: a drag and a
little less grip on sand, the current that carries a rover back to the beach once it swims
past the ring of buoys, the buoys themselves, a lamp blinking on the Moon in the day sky, and
a wind that is a little stronger on the hill and at sea.

The big wave (`src/worlds/earth/pack/wave.ts`) comes by itself after a wait that runs down
only in free time (the rover on Earth, not held, no run, no trip, no card being read), and at
once when the horn on the beach is sounded. A horn warns of it either way. It is played, not
shown: nothing holds the rover or takes the view. The sea is lifted by it (`ctx.water.lift`),
so the rover floats on the lifted surface and the buoys and whatever is loose ride it; one
push carries the rover down its face, along with the bore and back out with the wash
(`src/worlds/earth/pack/wave/force.ts`); the deck chairs and parasols go over, and the
Holiday-makers walk up the sand to their refuge and back. A rover can outrun it up the beach,
be caught and set down by the palms, or paddle out and ride its face, which is the activity
`earth.wave`. The wave's shape and numbers are `src/worlds/earth/pack/wave/form.ts`, its
picture `src/worlds/earth/pack/wave/look.ts`. A run that begins well before landfall makes it
subside. `?wave=0` stops waves coming by themselves; the horn still calls one. With reduced
motion the wall is lower and slower.

The sky is a blue day sky with one still layer of clouds (`src/worlds/earth/sky.ts`). The
Moon hangs pale in the north-west with the Wheel small beside it, and the two neighbours,
Venus and Mars, hang low in the north and the west; the clouds part round all four. A string
of satellites passes over now and then (`src/world/sky/train.ts`). The score (`SOUND.score`
in `src/worlds/earth/sound.ts`) is the fullest: strings, the one bass that sounds while the
rover is parked, a busy figure, and from a fast cruise a second melody. It follows the wave's
push in full.

### Systems the pack installs

| System | File | What it does |
| --- | --- | --- |
| `earth:shapes` | `src/worlds/earth/pack/things.ts` | The cache of prop geometry everything else is built from. Installed first so that it is disposed last |
| `earth:sea` | `src/worlds/earth/pack.ts` | Adds the sea as a water body (`ctx.water.add`) |
| `earth:dressing` | `src/world/dress/dress.ts` | Road lamps and rocks; no rim markers (the buoys mark the edge) and no rocks on the pasture |
| `earth:beings` | `src/world/life/` | The Holiday-makers and the sheep |
| `earth:village-skyline` | `src/worlds/earth/pack/village.ts` | The village's signal mast |
| `earth:plants` | `src/world/life/plants/` | The plants |
| `earth:lighthouse` | `src/worlds/earth/pack/lookout.ts` | The lighthouse on the hill, seen from the whole island |
| `earth:shoreline` | `src/worlds/earth/pack/shoreline.ts` | Sand, the current, the buoys, the light on the Moon, the wind |
| `earth:wave` | `src/worlds/earth/pack/wave.ts` | The big wave: its wait, its lift of the sea, its push, its picture, the ride. Installed before the port, whose beach asks it for the horn |

| Site | Built | Systems inside |
| --- | --- | --- |
| `shore` (the port, with the beach) | with the world | `earth:port`, `earth:chapter`, `earth:exhibit`, `earth:yard`, `earth:waysign`, `earth:beach` (`src/worlds/earth/pack/port.ts`; the beach builds the wave horn) |
| `earth:roundup` | background | `earth:pen`, `earth:roundup` (`src/worlds/earth/pack/roundup.ts`) |
| `earth:village` | background | the settlement (`src/worlds/earth/pack/village.ts`) |
| `earth:jetty` | background | `earth:jetty` (`src/worlds/earth/pack/village.ts`) |
| `earth:lookout` | background | `earth:lookout`, `earth:lookout-plate`, `earth:lookout-seat`, `earth:lookout-glass` (`src/worlds/earth/pack/lookout.ts`) |
| `earth:walls` | background | `earth:walls` (`src/worlds/earth/pack/lookout.ts`) |
| `earth:football` | background | `earth:football-pitch`, `earth:football`, `earth:football-rules` (`src/worlds/earth/pack/football.ts`) |

### Before you touch it

- The sea must be poured before the dressing and the life: the fence keeps life off ground a
  liquid stands over.
- The pack works the whole fence out at load time, a stream cell at a time, because leaving it
  to the stream cost long single steps while the visitor drove (the comment is in
  `src/worlds/earth/pack.ts`).
- `src/worlds/earth/pitch.ts` is read by three sides: the ground (the sand), the places (the
  bare strips) and the pack (the game). Move the pitch there and nowhere else.
- Every road keeps outside the pasture the sheep run on, except the stub that ends at the
  meadow's gate. The flock never leaves the pasture, so a road or a rock inside it is in the
  way of a run.
- Nothing on the pitch stops the rover except the two goal frames: defenders, poles, flags
  and the keepers' boards stand on spring bases. The ball's meeting with a defender or a
  keeper's board is worked out by hand each step, not with colliders.
- The beach and the wave never call each other. The pack hands both one plain object, a
  `WaveShore`: the beach puts its furniture and the way to send the bathers up the sand into
  it, and the wave sets `shore.horn`, which the horn's pad calls. Without a wave the beach is
  the beach it was.
- The wave lifts the sea's surface for the physics and the camera (`ctx.water.lift`); the
  still level (`levelAt`) stays what it was. The sea's own sheet is one shader shared by every
  body of water on every world and is not touched: what rises is drawn by a mesh of the
  wave's own (`wave/look.ts`), shown only while a wave stands. Every way out of a wave
  (another world, a trip, a curtain, a cinematic, the world unloaded) settles it at once.
- The header of `wave.ts` says nobody has yet seen this wave, been caught by it or ridden it:
  its numbers are reckoned.

Where to look:

- `src/worlds/earth/ground.ts`, `src/worlds/earth/places.ts`, `src/worlds/earth/pitch.ts`
- `src/worlds/earth/pack/layout.ts`: where everything stands, `KEEP`, `HORN`, `REFUGE`
- `src/worlds/earth/pack/shoreline.ts`: sand, current, buoys
- `src/worlds/earth/pack/wave.ts` and `src/worlds/earth/pack/wave/`: the big wave
- `src/worlds/earth/pack/roundup.ts`, `src/worlds/earth/pack/flock.ts`, `src/worlds/earth/pack/football.ts`, `src/worlds/earth/pack/football-pitch.ts`

---

## The Moon

`MOON` in `src/worlds/moon/def.ts` is a `FieldWorldDef`. It is the home world: `HOME_WORLD`,
the one world built at boot, and the world `worldAt` answers for a position that is not a
number. It is the only world whose `home` (`landing`) is not its `port` (`launch`).

### What the visitor finds

Twelve zones: six of kind `'portfolio'`, five of kind `'activity'` on an outer ring, and the
port. The code of every one is under `src/world/zones/`, not under `src/worlds/moon/`.

| Zone id | Name shown | Kind | What it shows | Content it reads | Code |
| --- | --- | --- | --- | --- | --- |
| `landing` | Landing Pad | portfolio | Where every visit starts: a gate with the owner's name, a painted compass with one lane per road, pads on who built this and how it works | `content.owner`, `content.site.worldName` | `src/world/zones/landing.ts` |
| `projects` | Hangar Row | portfolio | A horseshoe of docks, one bay per project with a screen and a pad that shows the project's card and links. Choose **Try demo** to play the project. This site's bay (`WORKSHOP.project` in `src/contract/workshop.ts`) also offers a quick trip to the workshop on Ceres | `content.projects` (a list of `Project`) | `src/world/zones/projects.ts` |
| `about` | Observatory | portfolio | A bio station (name, role, tagline) and the career timeline riding an orbit round the mound, oldest first | `content.owner`, `content.experience`, `content.contact` | `src/world/zones/about.ts` |
| `skills` | Crystal Field | portfolio | One crystal formation per skill group with a tagged shard per skill | `content.skills` (a list of `SkillGroup`) | `src/world/zones/skills.ts` |
| `contact` | Comms Array | portfolio | One transmitter station per contact entry; parking at one opens its channel | `content.contact` (a list of `ContactLink`), `content.owner` | `src/world/zones/contact.ts` |
| `playground` | Crater Park | portfolio | A stunt park: a long jump, a hoop, a half-pipe with balls and a goal, a slalom. No portfolio content | none besides the owner's initials | `src/world/zones/playground.ts` |
| `stadium` | Low-G Stadium | activity | A football pitch with a keeper drone, a crowd and a scoreboard | one `content.experience` entry, found by a keyword test in the zone's code | `src/world/zones/stadium.ts` |
| `lake` | Crater Lake | activity | A flooded crater run as a pool: a start pier, roped lanes, a diving ramp, a float | one `content.experience` entry, found the same way | `src/world/zones/lake.ts` |
| `circuit` | Dust Circuit | activity | A closed race track with a pit lane, a start gantry, a jump and boost pads | none | `src/world/zones/circuit.ts` |
| `garden` | Echo Garden | activity | Tone pads, chime gates, a gong and a step sequencer played by driving | none | `src/world/zones/garden.ts` |
| `gym` | The Gym | activity | A sled lane, jump boxes, free weights, an agility court | one `content.experience` entry, found the same way | `src/world/zones/gym.ts` |
| `launch` | Launch Complex | port | The pad, a service tower, a crane with a status board, and the three sections of the Moon lander on their cradles | none | `src/world/zones/launch.ts` |

At the launch complex the visitor builds the Moon lander, and the build needs no key: while
the rover stands on the plate of the section that is next, the crane lifts it onto the stack,
and the place reports each seated section to the flight (`ctx.flight.stack()`), which shows
that section on the lander in the same frame. The count is kept between visits. While a
section is set down the chase view turns round the stack instead of the rover
(`CameraApi.setSubject`); a drag and the zoom still work, and no scripted shot is taken. The
lander itself, its ramp and its trips belong to the flight system (`src/world/flight/`,
`src/world/rocket/`). With the third section it opens: lights on, ramp down. This place only
follows it: the yard shows the sections that do not stand on the pad yet, the tower's arm is
across while a finished lander stands here, and the board says when the lander is up with the
Mars ship. The launch plate on the ramp's lane is the flight's too; this place keeps off it.
The Grand Tour's ring of lights lies south of the spawn here and not up the lane (the Moon's
entry in `TOUR.dial.aheadAt`), off the complex's info ring and painted glyph.

No chapter boards stand on the Moon: its pack never calls `makeChapterBoards` (the only call
for the Moon is in the review gallery, `src/world/dress/gallery.ts`). The Moon's chapter
(`content.chapters.moon`, which the comment on `Chapter` themes as the owner's work) is
printed in the page view, and its title is the Moon's chapter line in the world picker.

The **Signal hunt** in [Rover tools](README.md#rover-tools) opens a developer room above
the Moon once you've recovered all five letters. Choose **Enter developer room** to try
a longer hop, take a rover model apart or play a scale. Follow the orange lane to the
return lift to get back to the landing pad.

The diagram shows the Moon's zones and the roads between them, by road id. Each of the four
link roads forks off the middle of an inner road (the `fork` boxes are those points, not
places), and the outer ring joins the activity zones and calls at the launch complex.

```mermaid
flowchart TD
  landing["landing, Landing Pad"]
  projects["projects, Hangar Row"]
  about["about, Observatory"]
  skills["skills, Crystal Field"]
  contact["contact, Comms Array"]
  playground["playground, Crater Park"]
  stadium["stadium, Low-G Stadium"]
  lake["lake, Crater Lake"]
  circuit["circuit, Dust Circuit"]
  garden["garden, Echo Garden"]
  gym["gym, The Gym"]
  launch["launch, Launch Complex, port"]
  fork_a["fork on skills-projects"]
  fork_b["fork on about-projects"]
  fork_c["fork on landing-skills"]
  fork_d["fork on landing-about"]
  landing ---|"landing-projects"| projects
  landing ---|"landing-contact"| contact
  landing ---|"landing-playground"| playground
  landing ---|"landing-circuit"| circuit
  landing ---|"landing-skills"| fork_c
  fork_c ---|"landing-skills"| skills
  landing ---|"landing-about"| fork_d
  fork_d ---|"landing-about"| about
  skills ---|"skills-projects"| fork_a
  fork_a ---|"skills-projects"| projects
  about ---|"about-projects"| fork_b
  fork_b ---|"about-projects"| projects
  fork_a ---|"link-stadium"| stadium
  fork_b ---|"link-lake"| lake
  fork_c ---|"link-garden"| garden
  fork_d ---|"link-gym"| gym
  lake ---|"ring-north-west"| launch
  launch ---|"ring-north"| stadium
  stadium ---|"ring-east"| garden
  garden ---|"ring-south-east"| circuit
  circuit ---|"ring-south-west"| gym
  gym ---|"ring-west"| lake
```

Between the places lies the scatter (`src/world/scatter.ts` and `src/world/scatter/`): lamp
posts, studs and signs along every road, a rock field, survey drones on patrol, and eight
things to find off the roads, each with a beacon and a card
(`src/world/scatter/discoveries.ts`).

### The ground

`GROUND` in `src/worlds/moon/ground.ts`: `surface: 'field'`, `rim.kind: 'curve'`,
`recall: 'zone'`. It has no landforms. It has the only basin of the thirteen worlds: `lake`, a
hollow dug into the `lake` zone's disc, which that zone fills with water. Its grid is larger
than the other fields' (`MOON_SIZE`); the drivable radius, the recall radius and the gravity
are `MOON_RADIUS`, `MOON_RECALL_RADIUS` and `MOON_GRAVITY` in the same file. `craters.fresh`
says that meteors dig this ground and how many of the newest bowls are kept between visits.

`src/worlds/moon/feel.ts` sets only the six required fields. It is the feel every other world
is measured against.

### The activities

| Id | Zone | Title | Kind | What the visitor does | Implemented in |
| --- | --- | --- | --- | --- | --- |
| `stadium.penalties` | `stadium` | Penalty shoot-out | score, in goals | A fixed number of shots at one goal past the keeper drone, which shows before each shot whether it will dive and where | `src/world/zones/stadium.ts` and `src/world/zones/stadium/` |
| `lake.sprint` | `lake` | 50 m sprint | time | Held on the start pad through the countdown, dive, swim to the turn boom, swim back and touch the start wall | `src/world/zones/lake.ts` |
| `lake.dive` | `lake` | Long dive | score, in metres | A standing start in front of the diving ramp, flat out over the lip. The score is how far from the lip the rover hits the water | `src/world/zones/lake.ts` |
| `circuit.lap` | `circuit` | Hot lap | time | Driving under the gantry starts a flying lap; the gates must be passed in order; crossing the line ends the lap and starts the next. The best lap is replayed as a ghost | `src/world/zones/circuit.ts` and `src/world/zones/circuit/` |
| `garden.echo` | `garden` | Echo | score, in notes | The garden plays a melody on five pads; the visitor repeats it by driving onto them in order; each success adds a note. The score is the longest melody repeated | `src/world/zones/garden/echo.ts` |
| `gym.sled` | `gym` | Sled push | time | Push the weighted sled down its lane | `src/world/zones/gym.ts` |
| `gym.shuttle` | `gym` | Shuttle run | time | Run the shuttles between the lines of the agility court | `src/world/zones/gym.ts` |
| `playground.bughunt` | `playground` | Bug hunt | score, in bugs | Not a run. Bugs hide round the portfolio places and beside the roads; driving into one, or using it from beside it, files it. The number filed is the score | `src/world/zones/bughunt/` |

None of the Moon's activities is `roaming`: a run is cancelled when the rover leaves the zone.
Three have a ghost. The best lap of the circuit is replayed by the circuit's own recorder and
kept under `zemanister.circuit.ghost.v1`. The 50 m sprint and the shuttle run say `ghost` in
their data and are served by `src/core/ghosts.ts`. The filed bugs are kept under
`zemanister.bughunt.v1`. When the last bug is filed the hunt emits `'bughunt:complete'`.

### Life and forces

The beings are the Burrowers, whose burrows stand by the western rim; the plants are
Moonshrooms and Glass lilies (`src/worlds/moon/life.ts`). The kit code for the burrows is
`src/world/life/moon.ts`. The sky is a dusk with a large low sun and the Earth hanging a
little west of north; Venus hangs low in the west-north-west and Mars low in the
west-south-west (`src/worlds/moon/sky.ts`). Once the
lander is complete, one point of light crosses this sky now and then: the Mars ship that
waits above (`src/world/sky/train.ts`). There is no weather.

The one thing that pushes the rover is a meteor shower (`src/world/meteors/`, with the Moon's
table `SHOWERS` in `src/worlds/moon/showers.ts`). Every few minutes of free driving outside
the twelve places streaks cross the sky, small rocks flash and patter, and each big one is
marked on the ground by a ring and a column of light before it lands. A landing throws the
rover and whatever lies loose, sends over road furniture near it, and digs a real crater that
the rover can drive into: the terrain changes its own ground (`TerrainWorldApi.dig`), the
meteorite is left in the bowl, and the newest bowls are kept in the browser
(`src/world/terrain/fresh.ts`) and dug again when the ground is next built. A shower never
comes in the first minute after an arrival (`checkWorlds` holds the table to that), and a
rock never lands within a fixed distance of a place.

The score (`SOUND.score` in `src/worlds/moon/sound.ts`) is spare: open fifths over the pad, a
low bass from a steady drive, a sparse plucked figure from a fast one, and no second melody.
The Echo Garden is an instrument, so the rhythm keeps out of it and out of its echo game.

### Systems the pack installs

| System | File | What it does |
| --- | --- | --- |
| `scatter` | `src/world/scatter.ts` | Road furniture, the rock field, the finds, the drones |
| `moon:bughunt` | `src/world/zones/bughunt/index.ts` | Plans where the bugs hide, owns what they share, keeps the count |
| `moon:burrows-far` | `src/world/life/moon.ts` (`tendBurrows`) | What the burrows need whether their site is awake or not: it owns their light material, parked on a hidden mesh so the load compiles it, and hides the settlement's still parts once they are too far off to make out |
| `moon:beings` | `src/world/life/moon.ts` | The Burrowers |
| `moon:plants` | `src/worlds/moon/pack/life.ts` | The plants of the open ground, streamed |
| `moon:crowns` | `src/worlds/moon/pack/crowns.ts` | Colliders that only rays find, round the caps of the tall elder Moonshrooms, so the camera stays out of them |
| `moon:meteors` | `src/world/meteors/index.ts` (`createMeteorShower`) | The meteor showers, after the scatter and the life: a rock lands clear of what they put down |
| `moon:lab` | `src/worlds/moon/pack/lab.ts` | Builds the developer room on entry and removes it and its gravity effect on departure |

| Site | Built | Systems inside |
| --- | --- | --- |
| each of the twelve zones | at boot (`eager`) | `zone:<id>`, the installer of that zone |
| `moon:burrows` | background | the settlement |
| `moon:bugs:<key>`, one per place that hides bugs | background | the bugs of that place (`src/world/zones/bughunt/site.ts`) |

### Before you touch it

- The pack is `src/worlds/moon/pack.ts`, imported statically by `src/main.ts` and built behind
  the loading card. There is no `moon` entry in `WORLD_PACKS`.
- All twelve zones are `eager`: each installer is one block of work too long to run while the
  visitor drives, and each brings shader programs of its own. A place meant for the background
  must be written in slices and draw with programs already compiled; the burrows and the bugs
  are. Zones marked `seenFromAfar` in the pack never sleep (`wake: 0`).
- The header of `src/world/life/moon.ts` says the Moon stood at its limit of draw calls before
  anything lived on it, which is why the whole settlement is baked into a few merged meshes.
  Count the draw calls before adding anything that is seen from the open ground.
- The crater field is placed against `MOON_FOUNDING` (the discs and roads the Moon was first
  laid out with), not against today's layout, so that later zones and roads did not move every
  crater. Craters a later disc or road blocks are dropped.
- The order in `build` matters: the scatter, then the bug hunt (which hides bugs clear of the
  scatter), then the life (which keeps off both), then the meteor showers (a rock lands clear
  of all of it), then the places.
- The pack is built before the rover, the camera rig and the audio exist (`src/main.ts`). The
  shower therefore reads none of `ctx.rover`, `ctx.cameraRig` or `ctx.audio` until it is
  stepped, and whatever else is added to this pack cannot read them while it is built either.
- Two places were trimmed for the draw-call budget, and their headers say how. The view from
  the Comms Array's spawn is where the Moon draws most. So the Comms Array pours what the kit
  stands still there into its own merged meshes (`absorb` in
  `src/world/zones/contact/build.ts`) and draws the stations' pads as one row, and Crater
  Park draws its loose toys as one mesh while they lie still and as instances only while they
  move (`src/world/zones/playground/toys.ts`). Both count what they hand the renderer:
  `debug.draws` of `zone:contact` and of `zone:playground`. Keep both that way.
- For the same reason what was added later costs the Moon nothing at rest: a shower is one
  draw call while it is on, its craters are the terrain's own tiles, the stones it leaves are
  spare instances of the scatter's loose-stone mesh, the ship that waits above is one spare
  vertex of the stars' buffer, and the Wheel is hung in Earth's sky and not in this one.
- The activities are declared in `src/worlds/moon/places.ts` and registered at boot from
  there. The places still register definition objects of their own under the same ids, which
  replace the declared ones and carry no `ghost` (only the bug hunt looks its declared
  definition up), so the ghosts read `ALL_ACTIVITIES` by id. Mars's three places do the
  same. A title or a medal mark is therefore written twice, in the data and in the place's
  file: change both.
- `?bays=` previews Hangar Row with another number of projects (see
  [development](development.md)).

Where to look:

- `src/worlds/moon/places.ts`, `src/worlds/moon/ground.ts`: zones, roads, activities, `MOON_FOUNDING`
- `src/worlds/moon/showers.ts`, `src/world/meteors/`: the meteor showers
- `src/worlds/moon/pack.ts`: `PLACES` and the order of the build
- `src/world/zones/`: one file and one folder per zone, and `bughunt/`
- `src/world/scatter.ts`, `src/world/scatter/`: everything between the places
- `src/world/life/moon.ts`, `src/worlds/moon/pack/life.ts`, `src/worlds/moon/pack/crowns.ts`: the life
- `src/world/zones/launch.ts`, `src/world/rocket/`, `src/world/flight/index.ts`: the launch complex, the Moon lander, and what the flight keeps of it

---

## The Wheel

`WHEEL` in `src/worlds/wheel/def.ts` is typed `WorldCore & GroundCommon & CustomGround`: the
one world whose `surface` is `'custom'`. `home` and `port` are both `roundhouse`. It is a ring
station driven on from inside. As the world stands, for the physics and for every lookup, it
is a level strip of meadow, long from north to south, between two walls. The picture rolls
that strip into a ring round an axis that runs east-west, so the land ahead climbs like a
wall and the far side of the ring hangs overhead. What a ring is, and the arithmetic of its
roll, is `src/contract/ring.ts`; this section quotes none of its numbers.

### How the ring works

Four pieces make the ring, and only the last is the pack's.

- **The contract** (`RING` and `ROLL` in `src/contract/ring.ts`). `RING.length` is exactly the
  circumference of a circle of `RING.radius`, so a point and its image one length further on
  are drawn at the same place: the far side closes by arithmetic. The two ends of the strip
  are one line, the Meridian. Whatever judges a thing by where it is drawn uses the helpers of
  this file (`ringNear`, `ringMap`, `ringRiseAt`, `ringImage`), which answer as a flat world
  would wherever no ring is on show.
- **The core system** (`src/core/ring.ts`) writes `ROLL` once a frame and the numbers the
  shaders roll the land by: slot 5 of the bend's uniform in `src/render/bend.ts`, the sixth.
  It belongs to the core for the reason the lean does: a pack is updated only while its world
  is shown and could never take its roll away again. It also stands in for three.js's tests
  of what is in view while a ring is on show, because nearly nothing on a ring is drawn where
  it stands. `?ring=flat` draws the strip level, for comparison.
- **The carry** (`src/vehicle/rover.ts`). A rover that drives `RING.hold` past an end is
  carried one length round to the other (`'rover:shift'` with `by: 'ring'`). Nothing on
  screen changes and no run ends.
- **The spin** (`src/worlds/wheel/pack/spin.ts`). The weight on the Wheel is its turning. The
  world's `gravity` is what the spin makes for a rover at rest on the floor, and one push adds
  the difference for a rover that moves: driving north, with the spin, it is heavier and its
  engine labours; driving south it is lighter; a hop against the spin is a long float. A
  second push is the air, which turns with the Wheel and ends a float. Because a tyre holds
  less when it carries less, the grip is scaled up on every fixed step to a floor
  (`GRIP_FLOOR` in `src/worlds/wheel/pack/layout.ts`). `?spin=0` stills both pushes and the
  grip's floor.

The diagram shows what the loop road passes from the north end of the strip to the south
end. The two ends are the same line, so the road is one closed lap.

```mermaid
flowchart TD
  north["the Meridian, north end of the strip"]
  pond["the Long Pond, west of the road"]
  rise["the Rise, east of the road, its lip to the south"]
  runout["clear strip wheel-runout, bare meadow south of the lip"]
  walk["the glass walk along the west wall"]
  startgate["the first gate, start and finish of the lap"]
  roundhouse["zone roundhouse, the pad, the Weigh pad and the board"]
  south["the Meridian, south end of the strip"]
  north ---|"road wheel-loop"| pond
  pond ---|"road wheel-loop"| rise
  rise ---|"road wheel-loop"| startgate
  startgate ---|"road wheel-loop"| roundhouse
  roundhouse ---|"road wheel-loop, joined by the spur roundhouse-loop"| south
  walk ---|"open meadow"| startgate
  rise -->|"off the lip, a float"| runout
  south -->|"the carry, one length round"| north
```

### What the visitor finds

| Place | Id | What it shows |
| --- | --- | --- |
| The Roundhouse (zone, port) | `roundhouse` | The kit's pad, the chapter boards (`content.chapters.wheel`), the Weigh pad (a scale plate: standing on it brings up what the rover weighs at rest) and one board about how the Wheel makes weight, whose numbers are worked out from `RING` |
| The loop road | road `wheel-loop` | Once round the ring in two meanders, lit by the kit's lamps, with block numerals painted across it |
| Once round | site `wheel:lap` | The start pad where the loop road enters the Roundhouse from the north, and gates of light across the loop road, evenly spaced all the way round (`GATES`) |
| The Rise | world systems `wheel:ground` (the ramp) and `wheel:land` (its rails), data `RISE` | A ramp on the east side whose lip faces south, with a bare run-up and run-out: the place to float from |
| The Long Pond | world system `wheel:land`, data `POND` | A pond at the antipode of the spawn, so that water hangs over the landing place |
| The glass walk | world systems `wheel:ground` (the plates) and `wheel:hull` (the bars), data `WALK` | Panels along the west wall, every other one bars over nothing, through which the stars show |
| The rim walls and the sunline | world system `wheel:hull` | Two walls of open windows the whole way round, and outboard of the east wall the bright band that holds the sunlight on the land |
| Groves and cabins | world system `wheel:land` | Trees and cabins with warm roofs all the way round, so that the far side overhead is never bare |

### The ground

`GROUND` in `src/worlds/wheel/ground.ts`: `surface: 'custom'`, `recall: 'zone'`. A field is a
disc on a square grid and decks are level and have no rectangle, so neither fits a long
strip. The pack lays its own grid and hands it to the terrain with `ctx.terrain.provide`
(`src/worlds/wheel/pack/ground.ts`): one heightfield collider over the strip and a margin
past each end, the lookups, and the drawn floor over exactly one turn. What is seen past an
end is the other end, by the roll; the margins are collider only.

The land itself is data and two pure functions. `src/worlds/wheel/places.ts` holds, in metres
east and south of the centre: the loop road (`LOOP`, `loopEast`), the spur to it (`SPUR`), the
landing place (`PORT`), the Rise (`RISE`), the pond (`POND`), the glass walk (`WALK`,
`walkOpen`), the knolls (`KNOLLS`) and the lap's gates (`GATES`, `gateSouth`).
`floorHeight` in `ground.ts` turns that into heights and is periodic in the ring's length;
`floorKind` says what the land is made of and answers `'void'` beyond the walls and the
margins. Outside itself the Wheel is no ground at all, as off a deck. The roads are
`wheel-loop` and `roundhouse-loop`. The `clear` strips are a band across each end
(`wheel-seam-north`, `wheel-seam-south`) and the Rise's approach and run-out
(`wheel-approach`, `wheel-runout`).

`src/worlds/wheel/feel.ts` gives a light, firm rover, sets `brake` and `airSteer`, and says
the weight is not there: it changes with the way the rover drives. The def's `view` rests the
chase view lower than elsewhere (`pitch`) and lets the visitor lower it past its floor to
look up at the land overhead (`up`); both are `ViewHints` in `src/contract/world.ts`.

### The activities

| Id | Title | Kind | What the visitor does | Implemented in |
| --- | --- | --- | --- | --- |
| `wheel.lap` | Once round | time, roaming | The start pad puts the rover on the first gate's line and holds it for the count. The lap may be driven either way: the first gate taken sets the direction, and from there the gates are taken in turn, the lit one ahead. A gate is taken by crossing its line under its bar and between its uprights; a rover that floats over one has not taken it. The first gate again stops the clock | `src/worlds/wheel/pack/lap.ts` (`createLap`); the gates are built by `src/worlds/wheel/pack/land.ts` |
| `wheel.float` | Long float | score, in metres, roaming | Not a run that is started. A hop or a leap off the Rise that floats far enough is kept as a result and announced when the rover lands. A rover that goes over on its side or roof was sliding, and nothing is kept | `src/worlds/wheel/pack/spin.ts` (`createSpin`) |

Both belong to the one zone. Going north is with the spin, heavy and sure; going south is
against it, light and fast in the air, where the gates are low. The lap crosses the Meridian,
and the carry there changes nothing: a gate is found by its place along the ring and the
gates are counted. Neither has a ghost. The comment on `ACTIVITIES` in
`src/worlds/wheel/places.ts` states that the marks of both are reasoned or reckoned, not
driven.

### Life and forces

The beings are the Turners, who roll wherever they go; the plants are Wheel grass and Wheel
bloom (`src/worlds/wheel/life.ts`, species in `src/world/life/plants/worlds/wheel.ts`). There
is no settlement: a few Turners roam the middle of the strip, fewer where detail is low.

The sky is black with stars all the way round, and the whole of it wheels about the ring's
axis, because the Wheel turns and its sky does not (`turn` in `src/worlds/wheel/sky.ts`): the
stars, the sun's disc, the Earth and the Moon go round as one, behind the land overhead and
under the floor, while the light on the land holds still. The Earth and the Moon are the two
worlds hung in it. From outside, the Wheel is a body of its own family (`family: 'wheel'` in
`sky.space`): an open band, land inside and hull outside. That is what hangs small in Earth's
sky and what the ring is handed over to as a craft leaves.

The forces are the spin's two pushes, described above. What the rover is told of them is one
standing readout (`'wheel:spin'`): the weight and the way of driving, and the seconds and
metres of a float. The first time ever on the Wheel one notice says what the place does;
that it was said is kept under `zemanister.wheel.v1` and is not cleared with the records.

The score (`SOUND.score` in `src/worlds/wheel/sound.ts`) is soft horns over a lilting metre
of its own, a low bass and a dark figure above, with no second melody. Its tempo is chosen
so that a whole number of bars fills one turn of the Wheel, and it follows the push of the
spin besides the speed.

### Systems the pack installs

| System | File | What it does |
| --- | --- | --- |
| `wheel:ground` | `src/worlds/wheel/pack/ground.ts` | The grid, its collider, the lookups handed to the terrain, and the drawn floor with a shader of its own. Installed first: nothing can be placed on the Wheel before the terrain has it |
| `wheel:hull` | `src/worlds/wheel/pack/hull.ts` | The rim walls and their colliders, the sunline, the lights, the bars of the glass walk, and the outer skin that is seen from outside |
| `wheel:land` | `src/worlds/wheel/pack/land.ts` | Groves, cabins, the Rise's rails, the lap's gates and the pond (a water body). It hands back `discs`, the ground these stand on, for whoever else stands or grows something |
| `wheel:dressing` | `src/world/dress/dress.ts` | Lamps and studs along the loop road only (`only`), no markers, no rocks, no sign |
| `wheel:beings` | `src/world/life/` (`TURNER` in `src/world/life/beings/peoples.ts`) | The Turners |
| `wheel:plants` | `src/world/life/plants/` | The meadow, grown by cell near the rover |
| `wheel:spin` | `src/worlds/wheel/pack/spin.ts` | The two pushes, the grip's floor, the readout, the record of the longest float |

| Site | Built | Systems inside |
| --- | --- | --- |
| `roundhouse` (the port) | with the world | `wheel:pad` and `wheel:chapter` (the kit's `makePort` and `makeChapterBoards`, called from `src/worlds/wheel/pack.ts`), `wheel:exhibit`, `wheel:roundhouse` (`src/worlds/wheel/pack/roundhouse.ts`) |
| `wheel:lap` | with the world (`eager`); `wake: 0`, it never sleeps | `wheel:lap` (`src/worlds/wheel/pack/lap.ts`) |

### Before you touch it

- The world as it stands is flat. Colliders, the terrain's lookups, the stream and every
  position in the data are those of the strip. Only the picture is rolled. A check that
  compares a place in the scene with a place on screen must go through `src/contract/ring.ts`.
- The picture rolls every vertex. Whatever runs the length of the ring is cut into pieces no
  longer than a wall's bay, or it would be drawn as a chord through the ring
  (`src/worlds/wheel/pack/layout.ts`).
- The whole ring is in the picture from everywhere on it. So the hull and the land are built
  with the world, are never tested for the view or left to the far-cull, and are a handful of
  draw calls each. Plants, beings and small things are still grown by cell near the rover.
- Three distances keep the Meridian clear, all in `RING`: nothing solid within `clear` of an
  end, nothing the camera's probe avoids within `stand` (groves, cabins, lamp posts; the
  gates have no collider for that reason), no roaming band's home within `herd`.
  `debug.seamClear()` of `wheel:ground` checks all three against what was built.
- `ROLL` is written by `src/core/ring.ts` and, for three of its numbers while a trip sinks
  the ring, by `src/world/space/handover.ts`. No pack writes it.
- The fog is set out of reach in `sky.ts` on purpose. A shader of its own reckons fog depth
  from where a thing stands, and a thing on the far sheet stands one length away while it is
  drawn beside the rover; `checkWorlds` holds the fog beyond that.
- The kit is given the loop road alone. Given the spur as well it would hang a sign over the
  loop road at the height a float flies, and a hung plate is not solid. The header of
  `pack.ts` has the whole reasoning.
- Whatever lies on a line of the floor's grid (the Rise's lane, the glass walk) is written as
  a whole number of cells (`CELL` in `places.ts`), so that the grid, which is the collider,
  holds its edge exactly.
- Both pushes carry `world: 'wheel'` and are not sampled for a rover a ship has or one that
  flies itself. Leaving by its own flight, the rover is kept over the strip (`RING.band`,
  `RING.draught`) and the ring is drawn away to the west as it climbs (`ringAway`).
- The headers of the Wheel's files (the places, the ground, the feel, the sky, the sound and
  every file of the pack) say that their numbers are reckoned and have not yet been seen,
  heard or driven. Treat the marks, the feel and the spin's numbers as first values.

Where to look:

- `src/contract/ring.ts`, `src/core/ring.ts`, `src/render/bend.ts`: the ring, its roll, the shader's slot
- `src/worlds/wheel/places.ts`, `src/worlds/wheel/ground.ts`: the lie of the land as data and as two functions
- `src/worlds/wheel/pack.ts`: the order of the installs and why the kit gets one road
- `src/worlds/wheel/pack/ground.ts`, `src/worlds/wheel/pack/hull.ts`, `src/worlds/wheel/pack/land.ts`, `src/worlds/wheel/pack/layout.ts`: what the ring is built of
- `src/worlds/wheel/pack/spin.ts`: gravity as spin, the readout, the float
- `src/worlds/wheel/pack/lap.ts`, `src/worlds/wheel/pack/roundhouse.ts`: the lap and the landing place's own things

---

## Mars

`MARS` in `src/worlds/mars/def.ts` is a `FieldWorldDef`. `home` and `port` are both `base`.
With the Moon it is one of the two worlds in `FOUNDING`: it has four zones where every later
world has one.

### What the visitor finds

The code of the four zones and of the dressing is under `src/world/mars/`. The pack's own
additions (the life, the chapter boards) are under `src/worlds/mars/pack/`.

| Zone id | Name shown | Kind | What it shows | Code |
| --- | --- | --- | --- | --- |
| `base` | Touchdown Base | port | A camp round the Mars ship's pad: an arrivals board with the records of Mars, a flag to plant, a kiosk to send a postcard from, a habitat, a fuel farm, a cargo yard, a solar field, and the chapter boards (`content.chapters.mars`) | `src/world/mars/base.ts`, `src/worlds/mars/pack/chapter.ts` |
| `canyon` | Split Canyon | activity | The trailhead of the canyon run, a gantry and a board with the checkpoint times | `src/world/mars/canyon.ts` |
| `mesa` | High Table | activity | The foot of the mesa's ramp, an arch, and on the top a painted run-up, a lookout and the sheer north lip | `src/world/mars/mesa.ts` |
| `dunes` | Dune Sea | activity | A camp at the west edge of the dunes with a gate and a drop-off plate | `src/world/mars/dunes.ts` |

Off the roads there are three finds (`src/world/mars/dressing/finds.ts`), and east of the mesa
the Canal folk's village (site `mars:canal-row`), reached by a trail of cairns from the foot of
High Table.

Outside the base's disc, to the north-east and in view of the port, stands the colony row
(site `mars:colony`, `src/world/mars/colony.ts`): Mars as a place people have settled. A row
of habitats with lit windows, a greenhouse dome, tanks, solar arrays and street lamps, behind
them an older ship set down for good and lived in, and settlers in suits who walk between
them. It stands on a bare disc the world's data keeps for it (`MARS_COLONY` in
`src/worlds/mars/places.ts`), and the row is laid out in a frame that looks at the pad from
wherever that disc is. Every structure has a collider that is the shape drawn. The settlers
are a people of their own (`SETTLER`), plainly not the Canal folk, and keep to the disc.

The diagram shows the four zones, the roads between them, where the two course roads go, and
the two places that are no zone.

```mermaid
flowchart TD
  base["base, Touchdown Base, port"]
  canyon["canyon, Split Canyon"]
  mesa["mesa, High Table"]
  dunes["dunes, Dune Sea"]
  cut["landform split-canyon"]
  tabletop["landform high-table, the top and its north lip"]
  strip["clear strip leap-landing"]
  sand["landform dune-sea"]
  village["site mars:canal-row"]
  colony["site mars:colony, on the clear strip colony"]
  base ---|"base-canyon"| canyon
  base ---|"base-mesa"| mesa
  base ---|"base-dunes"| dunes
  canyon -->|"canyon-run, in by the east mouth"| cut
  cut -->|"canyon-run, out by the west mouth and round"| base
  mesa -->|"mesa-runway, up the ramp"| tabletop
  tabletop -->|"off the lip"| strip
  dunes -->|"course of the sample run"| sand
  mesa -.->|"trail of cairns"| village
  base ---|"open ground north-east of the disc"| colony
```

### The ground

`GROUND` in `src/worlds/mars/ground.ts`: `surface: 'field'`, `rim.kind: 'curve'`,
`recall: 'zone'`. `MARS_LANDFORMS` holds a `'canyon'` (`split-canyon`), a `'mesa'`
(`high-table`), `'dunes'` (`dune-sea`) and a `'channel'` (`dry-run`). The canyon has no
position of its own: its axis is the road `canyon-run` between the control points `from` and
`to`. The road `mesa-runway` climbs the mesa's ramp and ends in the air at the north lip; the
`clear` strip `leap-landing` is where a leaping rover comes down, and the `clear` strip
`colony` (`MARS_COLONY`) is the bare, crater-free disc the colony row stands on.

`src/worlds/mars/feel.ts` sets the six required fields: heavier than the Moon, a short hop,
more grip.

### The activities

| Id | Zone | Title | Kind | What the visitor does | Implemented in |
| --- | --- | --- | --- | --- | --- |
| `canyon.run` | `canyon` | Canyon run | time, roaming | From the gantry at the trailhead down the east mouth, along the canyon's floor, out of the west mouth and over open ground to a gate at the edge of the base. The checkpoints must be passed in order. The best run is replayed as a ghost | `src/world/mars/canyon.ts`, the course in `src/world/mars/canyon/course.ts` |
| `mesa.leap` | `mesa` | Big air | score, in metres, roaming | A start pad gives a full boost and counts down. Up the ramp, across the top and off the lip. The score is how far beyond the lip line the rover is when its first wheel touches the ground, if it lands within the strip's width | `src/world/mars/mesa.ts` |
| `dunes.samples` | `dunes` | Sample run | time, roaming | Canisters light up out in the dunes, each under a beam. Drive through each ring to take it, in any order, then onto the drop-off plate to stop the clock | `src/world/mars/dunes.ts`, positions in `src/world/mars/dunes/layout.ts` |

Two of the three have a ghost. The canyon keeps a recorder and a store of its own
(`src/world/mars/canyon/ghost.ts`); the sample run says `ghost` in its data and is served by
`src/core/ghosts.ts`.

Mars keeps four small entries in the browser, each read and written by the place that owns it:

| Key | File | What it holds |
| --- | --- | --- |
| `zemanister.base.v1` | `src/world/mars/base.ts` | whether the flag at the base was planted, and when |
| `zemanister.canyon.v1` | `src/world/mars/canyon/ghost.ts` | the best canyon run as a ghost with its checkpoint times, and the checkpoint times of the latest run for the board |
| `zemanister.mesa.v1` | `src/world/mars/mesa.ts` | where across the strip the best leap and the last leap came down (the two marks painted there) |
| `zemanister.dunes.v1` | `src/world/mars/dunes.ts` | the split at each sample of the best sample run |

### Life and forces

The beings are the Canal folk; the plants are Bottle trees and Rust thorns
(`src/worlds/mars/life.ts`). A second people, the settlers of the colony row, is listed in the
pack beside them and not in the world's data. The sky is a dusty day with a small sun and two
small moons low in the north; the Earth hangs beside them and Jupiter low in the west
(`src/worlds/mars/sky.ts`). A string of satellites passes over now and then
(`src/world/sky/train.ts`). The score (`SOUND.score` in `src/worlds/mars/sound.ts`) is dry and
wide: short notes and long gaps, a figure thrown far left and right, and from a fast cruise a
second melody. It follows the dust devils' push and the wind as well as the driving.

The weather is dust devils (`src/world/mars/dressing/weather.ts`): funnels that wander the
open plain, each round its own patch, away from every road and place. From some way out the
rover is tugged in; at the core it is taken off its wheels, carried round, and thrown clear,
and loose bodies near the foot go with it. Their force is in
`src/world/mars/dressing/twister-force.ts`. Tumbleweeds circle each devil's foot
(`src/worlds/mars/pack/tumbleweeds.ts`).

### Systems the pack installs

| System | File | What it does |
| --- | --- | --- |
| `mars:kit` | `src/world/dress/swatch.ts` (`parkKit`) | Parks the kit's shader programs so later places compile nothing |
| `mars:dressing` | `src/world/mars/dressing.ts` | Rocks, rim markers, the dust devils, the finds, the roadside furniture |
| `mars:tumbleweeds` | `src/worlds/mars/pack/tumbleweeds.ts` | Tumbleweeds that roll with the devils |
| `mars:folk` | `src/world/life/`, species in `src/worlds/mars/pack/folk.ts` and `src/world/mars/colony.ts` | Two peoples in one herd: the Canal folk (`CANAL_FOLK`) and the settlers of the colony row (`SETTLER`) |
| `mars:great-cairn` | `src/worlds/mars/pack/village.ts` | The village's tall cairn, seen from the mesa and the road |
| `mars:cairn-trail` | `src/worlds/mars/pack/village.ts` | The trail of cairns to the village |
| `mars:plants` | `src/world/life/plants/` | The plants |

| Site | Built | Systems inside |
| --- | --- | --- |
| `base` (the port) | with the world (`eager`) | `mars:base` (`src/world/mars/base.ts`), `mars:chapter` (`src/worlds/mars/pack/chapter.ts`), `mars:exhibit` |
| `canyon`, `mesa`, `dunes` | with the world (`eager`), each with a centre and radius wider than its zone | `mars:canyon`, `mars:mesa`, `mars:dunes` (the files of the same name under `src/world/mars/`) |
| `mars:canal-row` | background | the settlement (`src/worlds/mars/pack/village.ts`) |
| `mars:colony` (the disc of `MARS_COLONY`) | with the world (`eager`), in slices | `mars:colony` (`src/world/mars/colony.ts`) |

### Before you touch it

- The pad here is the camp's own, drawn by `src/world/mars/base.ts`: Mars does not call the
  kit's `makePort`. The Mars ship that stands on it, its lift and the launch plate on the
  lane are the flight's, as on every world. The Grand Tour's ring of lights is centred on the
  spawn itself here (Mars's entry in `TOUR.dial.aheadAt`), where the base's painted compass
  ring is centred.
- The colony row is `eager` because it stands in view of the port. Its disc is a `clear`
  strip of the world's data, so the fence already keeps the plants and the Canal folk's
  roamers off it; the settlers ask a keep-off of their own that lets them onto it and nowhere
  else that is fenced. Moving `MARS_COLONY` turns the whole row with it, and the comment
  above it in `places.ts` says which craters and roadside lamps the disc displaced.
- Mars was dressed before the dress kit and the life kit existed. Its dressing is its own
  (`createMarsDressing`), not `dressWorld`, and its roadside furniture is the Moon's scatter
  code. The life fence is therefore told by hand about everything the dressing put down
  (`marsGround` in `src/worlds/mars/pack/ground.ts`).
- The courses of the three activity zones run far out of their discs, so each site is given
  the circle round everything it builds (`PLACES` in `src/worlds/mars/pack.ts`). Without that
  a place would sleep while the rover was still on its course.
- The four places are single blocks of work with programs of their own, so all are `eager`.
- Coordinates are written as `MARS_X` plus an offset (`MARS_X` is the x of `CENTERS.mars`).
- The dust devils' force must run once per fixed physics step; the dressing forwards its own
  `fixedUpdate` and keeps the cadence itself under a host that does not.
- Some comments still describe a rim that rises behind the village and a rim wall beyond the
  landing strip (`src/worlds/mars/life.ts`, `src/worlds/mars/pack/village.ts`,
  `src/world/mars/mesa.ts`). The data in `src/worlds/mars/ground.ts` says the rim's `kind` is
  `'curve'`. Where the two disagree, the data is what is built.

Where to look:

- `src/worlds/mars/places.ts`, `src/worlds/mars/ground.ts`: zones, roads, landforms
- `src/worlds/mars/pack.ts`: `PLACES` and the order of the build
- `src/world/mars/base.ts`, `src/world/mars/canyon.ts`, `src/world/mars/mesa.ts`, `src/world/mars/dunes.ts`: the four places
- `src/world/mars/colony.ts`: the colony row and its settlers
- `src/world/mars/dressing.ts` and `src/world/mars/dressing/`: rocks, markers, weather, finds
- `src/worlds/mars/pack/`: the chapter boards, the Canal folk, the village, the tumbleweeds

---

## Ceres

`CERES` in `src/worlds/ceres/def.ts` is a `FieldWorldDef`. `home` and `port` are both
`commons`. It is the world kept for the admissions reader: the college application as places.
Three more things stand on it that are no part of the application: a workshop that shows how
the site itself is built, a stair of rocks hung off the rim, and, on the college link only,
the reader's checklist.

### What the visitor finds

One zone, four exhibits, the workshop and the stair. The exhibits and the workshop are sites,
not zones; each stands at the end of a walk (a road named `commons-<key>`), on a disc of its
own (`EXHIBIT_SPOTS`, `WORKSHOP_SPOT` and `EXHIBIT_RADIUS` in `src/worlds/ceres/places.ts`).

| Place | Id | What it shows | Content it reads |
| --- | --- | --- | --- |
| The Commons (zone, port) | `commons` | The kit's pad, the chapter boards, and two fingerposts that name the four exhibits; the east post also points at the workshop. On the college link, the checklist's board west of the landing lane | `content.chapters.ceres` |
| The project yard | site `ceres:projects` | One stand per project. Each is dark until the visitor drives onto its pad and uses it; then it lights in the project's colour, shows the project's card and opens its first link. A board keeps count | `content.projects` (title, kicker, summary, year, tags, links) |
| The hall of achievements | site `ceres:achievements` | Plinths under a colonnade, one board per entry | `content.college.achievements`, a `Section` of `Entry` |
| Why this subject | site `ceres:why` | Boards under a title sign built from `content.college.programme`, with a telescope | `content.college.why`, a `Section` of `Entry` |
| Teams and leadership | site `ceres:teams` | Boards in front of a dome | `content.college.teams`, a `Section` of `Entry` |
| The workshop | site `ceres:workshop` | A yard of workbenches under a copper mast, east of the pad at the end of a short copper-studded walk. Each bench has a pad and a lever that shows how the site is built, in the running engine. The gate board carries the card of the project that this site is | `content.projects`, the one entry whose id is `WORKSHOP.project` |
| The stair of rocks | world system `ceres:hop-rocks`, site `ceres:hop` | Flat-crowned rocks that climb from the ground inside the east rim, round the north-east and up to a broad rock over the north rim, the Lookout. A cairn there takes "Light the beacon", which stays lit on later visits; a painted lane is the way down | none |

A section that is still a placeholder is marked as one on every board, as a chapter is. Which
projects were switched on is kept under `zemanister.ceres.v1` (`src/worlds/ceres/pack/store.ts`)
and goes dark again when the records are cleared while the yard is built.

### The workshop

`src/worlds/ceres/pack/workshop.ts` is the place where the visitor throws switches to see how
this site is made. The rover drives onto a bench's pad and uses it with the ordinary interact
control; the lever is thrown and the world round the rover changes. All of it is the real
thing, read from or switched in the running engine.

| Bench | What it shows | File under `src/worlds/ceres/pack/workshop/` |
| --- | --- | --- |
| Wireframe (`'wire'`) | Every triangle of the picture as three lines | `wire.ts` |
| Shapes (`'shapes'`) | Every collider in outline, the ground's height grid and the rover's own hull and wheel rays among them | `shapes.ts`, `lines.ts` |
| Meters (`'meter'`) | The frame's draw calls and triangles on the HUD against the budget this world is held to (`viewBudget` in `src/contract/budget.ts`), and a sweep of frame times on the bench | `meter.ts` |
| Bend (`'bend'`) | The planet's curve rolled out flat (`claimFlat` in `src/core/edge.ts`), along a ruler laid on the ground | `ruler.ts` |
| Cells (`'cells'`) | The stream's cells drawn on the land, lit as they are built, and a pad that releases the land and lets it build again | `cells.ts` |
| Glow (`'post'`) | The post chain stood aside (`claimPostAside` in `src/render/postfx.ts`) | none of its own |
| Seed dial | A rock and this world's own plant, grown from a number | `seed.ts` |
| The frame | A board: one frame, in the order the game runs it | `words.ts` holds the benches' words |

The six ids in quotes are `LeverId` in `src/contract/workshop.ts`. The four levers that change
the picture itself (wireframe, shapes, bend, glow) go back the moment the rover leaves the
yard (`YARD.leave` in `workshop/plan.ts`); the meters and the cells go with the rover anywhere
on Ceres, because what they show changes as it drives. A breaker pad by the gate, the reset
control, a run, a ship, a flight, a quick trip and leaving the world put everything back at
once (`workshop/breaker.ts`). What the levers need beyond what stands (the collider lines and
their one new program, the wireframe's indices, the ruler, the dial's specimens) is made by a
warm-up that starts only for a visitor who lingers in the yard, or at a lever's first throw.
While a picture-changing lever is thrown in the yard `ctx.state.inspecting` is true, so the
watchdogs that give up quality do not judge those frames. Which of the levers and the dial
the visitor has tried is kept under `zemanister.workshop.v1` (`WORKSHOP.key`) and goes with
the records when those are cleared.

Two places point at the workshop without importing the pack, through the leaf
`src/contract/workshop.ts`: the Moon's bay of this very project
(`src/world/zones/projects.ts`), which offers the quick trip there and leaves word in
`WORKSHOP_CALL`, and the stand of the same project in the yard here
(`src/worlds/ceres/pack/yard.ts`).

### The reader's checklist

On the college link, and only there, Ceres keeps count of the cards of the application that
the reader has had on the HUD for as long as it takes to read them. What is counted and for
how long is `src/contract/checklist.ts`; what was seen is kept by `src/core/checklist.ts`
under `zemanister.checklist.v1`; how it shows on the HUD, the maps, the pause menu and the
page view is `src/ui/checklist.ts`. In the world there are two pieces, both in
`src/worlds/ceres/pack/checklist.ts`:

- **The watcher** (`createChecklistWatch`, the system `ceres:checklist`, installed first). A
  tracker, not a guide: it reads the pad in focus, where the rover is, the view's yaw and the
  store, and calls nothing of the rover, the camera or the worlds. The pack tells it where
  each exhibit and the chapter boards stand (`place`) and, as each place is built, which pads
  carry its cards (`stand`). A card counts as seen when it has been up without a break for
  its reading time. It feeds `'ui:checklist'` with the nearest group that still holds
  something unseen.
- **The board** (`createChecklistBoard`, the system `ceres:checklist-board`, in the port's
  site). A billboard west of the landing lane, turned to the spawn, with the count, what is
  left and a pad that opens the page view.

A mark is a thing seen, not a result: clearing the records leaves it, and its own "Start
over" empties it. `?checklist=drafts` counts placeholder sections too, as a review aid.

### The ground

`GROUND` in `src/worlds/ceres/ground.ts`: `surface: 'field'`, `rim.kind: 'curve'`,
`recall: 'zone'`. It is a small world with no landforms and a few shallow craters. The roads
are the four walks to the exhibits and `commons-workshop` (`WORKSHOP.road`). The `clear`
strips are one disc per exhibit (`ceres-exhibit-<key>`) and one for the workshop
(`ceres-workshop`). The stair of rocks is no part of the ground: its rocks are the pack's own
meshes and colliders, and it never leaves Ceres's disc in plan.

`src/worlds/ceres/feel.ts` describes a light world that is still tame enough to park in front
of a board; it sets `brake` and `airSteer`, and its header says the values are not yet
measured.

### The activity

| Id | Title | Kind | What the visitor does | Implemented in |
| --- | --- | --- | --- | --- |
| `ceres.hop` | Asteroid hop | time, roaming | A timed climb of the stair. The pad at its foot puts the rover on the first rock's crown and holds it for the count. The lowest rocks are ordinary Ceres jumps. Higher up Ceres has let go: line up on the pulsing lip, drive for the edge and hop, and the next rock draws the rover across the gap and down onto its crown. Each first landing on a higher rock is a split. Two wheels on the Lookout stop the clock | `src/worlds/ceres/pack/hop.ts` (`createHop`); the law and the rocks' places in `hop/plan.ts`, the colliders and the two pushes in `hop/field.ts`, what is drawn in `hop/rocks.ts` |

The stair is there to be climbed without a run too. Only a hop lets go of a rock: rolling off
an edge goes nowhere, and a hop made away from both neighbours drifts back. The best climb is
kept as a ghost (`ghost` in the activity's data). The place keeps three things of its own
under `zemanister.ceres.hop.v1` (`hop/store.ts`): the highest rock ever stood on, whether the
beacon was lit, and the splits of the best climb. Clearing the records clears the splits and
leaves the other two. The comment on the activity in `src/worlds/ceres/places.ts` states that
its medal marks are reckoned, not driven.

### Life and forces

The beings are the Ushers; the plants are Salt lanterns and Brine moss
(`src/worlds/ceres/life.ts`). There is no settlement: two Ushers keep each exhibit, the
workshop has Ushers of its own, and a few roam the open ground between the four exhibits. The
sky is black with a small bright sun and the asteroid belt as a faint band; Jupiter hangs low
in the north and Mars low in the west-south-west (`src/worlds/ceres/sky.ts`). There is no
weather.

The only forces are the stair's two pushes (`hop/field.ts`), which act among its rocks and
nowhere else: one takes Ceres's weight off as the rover climbs and puts a crown's own on over
a crown, the other draws a hopping rover towards the rock it is going to. Both stand still
while a ship or the rover's own flight has the rover.

The score (`SOUND.score` in `src/worlds/ceres/sound.ts`) is a study: held notes when reading,
and two quiet lines only once the rover moves, so the walk from board to board is silent. It
follows the speed in full and gives no weight to a push or to weather (`follow` in the data),
so the stair's two pushes do not move it.

### Systems the pack installs

| System | File | What it does |
| --- | --- | --- |
| `ceres:checklist` (college link only) | `src/worlds/ceres/pack/checklist.ts` | The checklist's watcher, installed before anything it watches is built |
| `ceres:dressing` | `src/world/dress/dress.ts` | Lamps along the walks, rim markers, a few rocks. The studs of the workshop's walk are copper |
| `ceres:beings` | `src/world/life/`, species in `src/worlds/ceres/pack/ushers.ts` | The Ushers, of whom a few roam |
| `ceres:plants` | `src/world/life/plants/` | The plants |
| `ceres:hop-rocks` | `src/worlds/ceres/pack/hop/rocks.ts` | Everything of the stair that can be seen, so that it stands in the sky from the first frame and its programs are compiled in Ceres's load |

| Site | Built | Systems inside |
| --- | --- | --- |
| `commons` (the port) | with the world | `ceres:pad` and `ceres:chapter` (the kit's `makePort` and `makeChapterBoards`, called from `src/worlds/ceres/pack.ts`), `ceres:way-out` (the two fingerposts, `src/worlds/ceres/pack/signs.ts`), and on the college link `ceres:checklist-board` |
| `ceres:projects` | background, on approach | `ceres:projects` (`src/worlds/ceres/pack/yard.ts`) |
| `ceres:achievements`, `ceres:why`, `ceres:teams` | background, on approach | one system each, of the same name (`src/worlds/ceres/pack/exhibits.ts`) |
| `ceres:workshop` | background, on approach | `ceres:workshop` (`src/worlds/ceres/pack/workshop.ts`) |
| `ceres:hop` (`HOP_SITE`; `wake: 0`, it never sleeps while Ceres is on show) | background | `ceres:hop` (`src/worlds/ceres/pack/hop.ts`), only if the rocks were installed |

`WorldPack.steps` is a getter here: it counts two more on the college link, for the watcher
and the board.

### Before you touch it

- `open: true` in the def makes Ceres reachable by quick trip from the first visit.
- The college link starts here. `adoptCollegeLink` in `src/core/college.ts` also makes the
  visit start with every section of the Moon lander stacked, so the Mars ship stands on
  Ceres's pad and the reader can fly on; `COLLEGE_ZONE` is `commons`.
- The stair is split in two on purpose. What is seen is a world system, so the far rocks
  never pop in; what it does is a site built in the background. The colliders are made from
  the same points as the drawn rocks. The plan checks itself against the ground as built
  (`verifyPlan`), because the foot of the stair was placed against Ceres's craters.
- Nothing in the workshop's `update` may throw: the whole of it runs inside a catch that
  trips the breaker. The workshop's own benches, pads and boards stay solid and readable
  whatever is thrown.
- The checklist's board is never stood east of the landing lane, where the workshop's walk
  begins, and is left out with a warning if no spot west of it is free.
- An exhibit stands on a `clear` strip, which the world's fence keeps everything off. The two
  Ushers of each exhibit therefore ask a keep-off of their own
  (`src/worlds/ceres/pack/ushers.ts`); with the world's fence they would find no ground to
  step aside onto.
- The pack reads the way into each exhibit from the last leg of its road, so a road and its
  exhibit move together.
- Every word about the owner on the exhibits is the content's. The figures over the project
  stands illustrate nothing on purpose.

Where to look:

- `src/worlds/ceres/places.ts`: `EXHIBIT_SPOTS`, `WORKSHOP_SPOT`, the walks
- `src/worlds/ceres/pack/layout.ts`: `EXHIBITS`, `WORKSHOP_GROUND`, the frame each place is laid out in
- `src/worlds/ceres/pack/yard.ts`, `src/worlds/ceres/pack/exhibits.ts`: the exhibits
- `src/worlds/ceres/pack/workshop.ts`, `src/worlds/ceres/pack/workshop/`, `src/contract/workshop.ts`, `src/contract/budget.ts`: the workshop
- `src/worlds/ceres/pack/hop.ts`, `src/worlds/ceres/pack/hop/`: the stair of rocks and its climb
- `src/worlds/ceres/pack/checklist.ts`, `src/core/checklist.ts`, `src/contract/checklist.ts`, `src/ui/checklist.ts`: the reader's checklist
- `src/core/college.ts`, `src/ui/college.ts`: the college link and its welcome

---

## Jupiter

`JUPITER` in `src/worlds/jupiter/def.ts` is a `PlatformWorldDef`. `home` and `port` are both
`stormwatch`.

### What the visitor finds

Decks in the cloud tops. The diagram shows which decks there are and how they join.

```mermaid
flowchart TD
  port["zone stormwatch, Stormwatch Deck, the pad"]
  radio["shape radio-deck, the listening deck"]
  main["shape main-deck, the stomp floor"]
  east["shape east-deck, the moorings"]
  west["shape west-deck, the weigh station"]
  eye["shape eye, the far end of the balcony"]
  port ---|"discs overlap, one floor"| main
  port ---|"discs overlap, one floor"| radio
  main ---|"road bridge-east"| east
  main ---|"road bridge-west"| west
  main ---|"road eye-balcony"| eye
```

| Place | Id | What it shows |
| --- | --- | --- |
| Stormwatch Deck (zone, port) | `stormwatch` | The kit's pad with a wind sock and the chapter boards (`content.chapters.jupiter`), a lookout with a wind gauge, a fingerpost, a painted trail to the stomp floor and a second start pad for the stomp, crates to shove about |
| The stomp floor | site `jupiter:stomp` | The middle of the main deck, kept bare, its outline painted on the plating |
| The listening deck | site `jupiter:radio` | A dial painted as an arc round the deck's middle, an aerial, a board that reveals one track per station tuned in |
| The Eye Balcony | site `jupiter:eye` | The one place from which the storm is seen whole. Standing on its pad lifts the view over the rail. A bell that the storm answers with lightning and thunder |
| The weigh station | site `jupiter:weigh` | A plate to drive onto and a dial that says how much more the rover weighs here than on the Moon, worked out from the two worlds' data |
| The moorings | site `jupiter:moorings` | The Gasfarers' diving-bell homes on the east deck |

The storm radio reads `content.college.tracks`, a `Section` of items with a `title`, a name
(`by`) and an optional `link`. Nothing of a track is played, drawn or quoted. Which stations
were tuned in is kept under `zemanister.radio.v1` (`src/worlds/jupiter/pack/radio-store.ts`) and
is not cleared with the records.

### The ground

`GROUND` in `src/worlds/jupiter/ground.ts`: `surface: 'platforms'`, `recall: 'last-safe'`.
`SHAPES` holds five `'disc'` decks (`main-deck`, `east-deck`, `west-deck`, `eye`,
`radio-deck`); the three roads (`bridge-east`, `bridge-west`, `eye-balcony`) are strips of
deck. The `clear` strips are the stomp floor (`STOMP_FLOOR`) and the listening deck
(`RADIO_DECK`). `map.backdrop` in the def gives the map its cloud bands.

There is no rim: off any deck the rover falls, and is put back where it last stood safely.
The kerbs hold a rover that bumps them and give way to one going flat out.

`gravity` is the heaviest of the thirteen. `src/worlds/jupiter/feel.ts` gives a very low hop
and sets `topSpeed`, `boostSpeed`, `brake` and `hillAssist`.

### The activities

| Id | Title | Kind | What the visitor does | Implemented in |
| --- | --- | --- | --- | --- |
| `jupiter.stomp` | Spark stomp | score, in sparks, roaming | For a fixed time, charge nodes come up out of the plating ahead of the rover, each with a column of light that shrinks as its time runs out. Hop and land near a node to ground it. Several grounded by one landing count double | `src/worlds/jupiter/pack/stomp.ts` (`createStomp`), drawn by `src/worlds/jupiter/pack/sparks.ts` |
| `jupiter.radio` | Storm radio | score, in stations, roaming | The rover is the needle on the dial. A station calls on one note at a time; the set answers with a tone that slides with the rover, and the two beat against each other, slower the closer they are. Hold still on the note to lock it. A station is a call sign of a few notes; each station tuned in reveals the next track. The score is the stations tuned in a row | `src/worlds/jupiter/pack/radio.ts` (`createRadio`) |

Both belong to the one zone. The stomp can be started from either of two pads. A fall off the
deck does not stop a stomp. With the sound off the radio is the same game by eye: a ring of
light round the rover stands for the beat. The comment on `jupiter.radio` in
`src/worlds/jupiter/places.ts` states that its medal marks are reasoned, not measured.

### Life and forces

The beings are the Gasfarers; the plants are Sky kelp, which rises from the clouds past the
deck edges, and Anvil moss in planters (`src/worlds/jupiter/life.ts`). The Gasfarers' airships
are moored to the decks and one circles them (`src/worlds/jupiter/pack/airships.ts`).

The weather (`src/worlds/jupiter/pack/weather.ts`) is everything under and round the decks: a
banded cloud sea drawn by a shader of its own, drifting cloud tops, the Red Storm, and
lightning with thunder a moment after each `'sky:flash'`. It does not push the rover. The
weight is the force of this world.

The sky hangs four small moons of its own and, low down, the two neighbours: Saturn with its
rings in the north and Mars in the west (`src/worlds/jupiter/sky.ts`). That is as many
bodies as a cloud layer can part for (`CLEARINGS` in `src/world/sky/bodies.ts`). The score
(`SOUND.score` in
`src/worlds/jupiter/sound.ts`) is heavy: a great slow drum, horns that open with the storm
(it follows the weather in full) and a thin dark figure, with no second melody. The storm
radio is an instrument: while it is tuned the rhythm keeps out (`yield`).

### Systems the pack installs

| System | File | What it does |
| --- | --- | --- |
| `jupiter:weather` | `src/worlds/jupiter/pack/weather.ts` | The cloud sea, the cloud tops, the storm, lightning and thunder |
| `jupiter:dressing` | `src/world/dress/dress.ts` | With `roads`, `markers` and `rocks` all off: it parks the kit's programs and keeps the fence |
| `jupiter:decks` | `src/worlds/jupiter/pack/decks.ts` | Kerbs with gaps, rails, lamps, planters, the floats under the decks, names painted at the bridges |
| `jupiter:airships` | `src/worlds/jupiter/pack/airships.ts` | The airships |
| `jupiter:beings` | `src/world/life/`, species in `src/worlds/jupiter/pack/people.ts` | The Gasfarers |
| `jupiter:skyline` | `src/worlds/jupiter/pack/people.ts` | The mooring mast |
| `jupiter:plants` | `src/world/life/plants/` | The plants, with a longer reach than the kit's default |

| Site | Built | Systems inside |
| --- | --- | --- |
| `stormwatch` (the port) | with the world | `jupiter:port` (`src/worlds/jupiter/pack/port.ts`), `jupiter:exhibit` |
| `jupiter:stomp` | background | `jupiter:stomp` (`src/worlds/jupiter/pack/stomp.ts`) |
| `jupiter:radio` | background | `jupiter:radio` (`src/worlds/jupiter/pack/radio.ts`) |
| `jupiter:eye`, `jupiter:weigh` | background | one system each, of the same name (`src/worlds/jupiter/pack/extras.ts`) |
| `jupiter:moorings` | background | the settlement |

### Before you touch it

- On a world of decks every floor is a zone's disc, a road's strip or a shape, and the plant
  scatter fills only the shapes. Planters and bystanders are stood by the pack as spots at the
  kerbs. `src/worlds/jupiter/pack/rims.ts` works the kerbs, gaps and planters out from the
  world's data alone; the plants read the same lists, so moss always grows in a planter.
- The kit's roaming beings look for open ground and find none here. The Gasfarers away from
  their moorings are bands stood by hand (`src/worlds/jupiter/pack/folk.ts`).
- The port's disc must stay joined to the main deck: `checkWorlds` tests that the decks carry
  the whole apron round the pad.
- The listening deck is a shape that overlaps the port's disc, because the port's own disc
  has no room for the dial. Decks that overlap must agree in height.
- The weather is installed with the world, not a site: it is seen from every deck and feeds
  loops of the sound bed that a sleeping site would let go of.
- Every random number of the stomp comes from one seeded stream that restarts with each run.

Where to look:

- `src/worlds/jupiter/ground.ts`, `src/worlds/jupiter/places.ts`: `SHAPES`, `STOMP_FLOOR`, `RADIO_DECK`
- `src/worlds/jupiter/pack/layout.ts`: where everything stands
- `src/worlds/jupiter/pack/stomp.ts`, `src/worlds/jupiter/pack/radio.ts`: the activities
- `src/worlds/jupiter/pack/weather.ts`, `src/worlds/jupiter/pack/decks.ts`, `src/worlds/jupiter/pack/rims.ts`

---

## Saturn

`SATURN` in `src/worlds/saturn/def.ts` is a `PlatformWorldDef`. `home` and `port` are both
`ringside`. The world is the rings, not the planet.

### What the visitor finds

Positions are given as a bearing round the planet and a distance from its centre
(`src/worlds/saturn/pack/layout.ts`). One lap of the main band passes everything.

| Place | Id | What it shows |
| --- | --- | --- |
| Ringside (zone, port) | `ringside` | A raft moored across all three bands: the kit's pad, the chapter boards (`content.chapters.saturn`), a fingerpost, the lit lead-in of the groove, and the station log with the best of the activity and a stamp for every lap of the planet |
| The groove | site `saturn:record` | A lit line along the main band and, between two hops, the inner band, with notes hung over it |
| Notes from the circle | site `saturn:notes` | Lit capsules floating in the lanes all round the planet, and the note board beside the raft that they come home to |
| The ice works | site `saturn:ice-works` | Cut blocks of ice to punt, a saw frame, a sled |
| The fishing camp | site `saturn:camp` | The Ringkeepers' huts on the outer band, on the far side from the raft |
| The wormhole's mouth | world system `saturn:wormhole` | Off the outer band south-east of the planet, on a tongue of ice (shape `wormhole-lip`): a ball of glass with the black hole's sky inside it, grains streaming off the deck into it, an amber bar across the deck, edge lights, a pad with a card and "Ping the far side", and a fingerpost |

The notes are `content.college.notes`, a `Section` of items with a `from` and a `body`. They
are other people's words and are shown exactly as the content has them. Which were collected
is kept under `zemanister.notes.v1` (`src/worlds/saturn/pack/notes-store.ts`) and is not cleared
with the records. The count of laps is kept under `zemanister.saturn.v1`
(`src/worlds/saturn/pack/extras.ts`) and goes back to nothing when the records are cleared.

### The ground

`GROUND` in `src/worlds/saturn/ground.ts`: `surface: 'platforms'`, `recall: 'last-safe'`.
`SHAPES` holds three `'ring'` decks with `surface: 'ice'`: `inner-band`, `main-band` and
`outer-band` (their radii are `BANDS`). Between them are two gaps that a hop clears. There are
no roads: the bands are the roads. The raft's zone disc is wider than the main band, so there,
and only there, both gaps are bridged. A fourth shape, the `'disc'` `wormhole-lip`, is the
tongue of ice off the outer band that pokes into the wormhole's glass; where it lies and how
large it is come from `WORMHOLE.ends.saturn` in `src/contract/wormhole.ts`, not from this
file.

The planet in the middle is not ground and not a body of the sky. It is a solid globe the
pack builds (`GLOBE_RADIUS`); the def's `map.body` tells the map to draw it.

`gravity` is a light value chosen for the rings, not the giant's own (the comment is in the
def). `src/worlds/saturn/feel.ts` sets `brake` and `airSteer`: grip is low enough that the
rover runs wide at speed, and it can be steered a good deal in the air to line up a landing.

### The activity

| Id | Title | Kind | What the visitor does | Implemented in |
| --- | --- | --- | --- | --- |
| `saturn.record` | Play the ring | score, in notes, roaming | The rings are a record and the rover is the needle. After the countdown a playhead sets off down the groove. A note sounds, and counts, only if the rover drives through it while the playhead is near. The two hops over the gap are the bass notes: they are played by landing inside the ring on the far side. The score is the notes played | `src/worlds/saturn/pack/record.ts` (`createRecord`), the course in `src/worlds/saturn/pack/groove.ts`, the look in `src/worlds/saturn/pack/record-look.ts` |

A fall into a gap does not end the run: the needle is set back in the groove a little ahead of
the playhead (`setBack`) at the cost of the notes that went by.

### Life and forces

The beings are the Ringkeepers, who skate the ice; the plants are Frost ferns and Snowflake
trees (`src/worlds/saturn/life.ts`). The sky is black with stars below as well as above
(`src/worlds/saturn/sky.ts`). It hangs one small moon of its own, wrapped in haze, and the two
neighbours: Jupiter beside the globe and Uranus in the west. They are placed for the raft,
where the visitor arrives, because the real globe hides whatever hangs behind it.

Two things pull the rover here.

The planet's pull (`src/worlds/saturn/pack/pull.ts`) takes a rover that leaves the rings. It
does not go on falling down: once it is clear below the bands, or off the inner edge, it is
pulled towards the globe, and at the cloud tops it is recalled to where it last stood safely.
A hop over a gap is untouched, because the pull begins below the bands. While the planet has
the rover the pack takes the camera to watch it from under the rings. It does not with
reduced motion, nor from a visitor who has the picture from the rover's own seat
(`src/core/camera/seat.ts`): that view is under the rings with the rover already.

The wormhole (`src/world/wormhole.ts`, with this end's row `WORMHOLE.ends.saturn`) pulls a
rover that comes near its mouth: one push towards the mouth's middle, on the level (`pullAt`
in `src/world/wormhole/plan.ts`). On the outer band a coasting rover curves in and a parked
one holds. Past the amber line there is no stopping: the parking brake lets go and the tyres
are left a share of their grip (`RoverApi.setGrip`). A rover whose middle comes within the
end's `capture` of the mouth's middle is taken. The passage is played, with every control
live and the HUD up: the rover rolls into the glass, a white flood covers the hand-over into
the throat, which is staged far off the decks, and there it floats weightless while the black
hole is built. Then it is set down on the deck in front of the black hole's mouth, facing
that world's middle. If the far world cannot be built, the rover is turned back and stood at
this end's own `out` point. The mouth takes nobody for `WORMHOLE.rest` seconds after the
rover was placed on this world, nor while a flight, a quick trip or a cinematic has it.
`?wormhole=0` builds nothing of it: the lip is then a bare tongue of deck. No stamp is
granted by the passage itself; the stamp lands by the passport's own rule, at the landing
place.

The score (`SOUND.score` in `src/worlds/saturn/sound.ts`) turns in three: glass over the pad,
a soft bass, a figure that goes round and round, and from a fast cruise a second melody high
up. The ring is an instrument: while "Play the ring" is on, the rhythm keeps out (`yield`).

### Systems the pack installs

| System | File | What it does |
| --- | --- | --- |
| `saturn:globe` | `src/worlds/saturn/pack/globe.ts` | The planet: one solid mesh at the centre |
| `saturn:rings` | `src/worlds/saturn/pack/rings.ts` | Hides the terrain's plain slabs and draws the bands as ringlets, with the planet's shadow across them |
| `saturn:pull` | `src/worlds/saturn/pack/pull.ts` | The pull on a rover that left the rings, and the view of it |
| `saturn:wormhole` | `src/world/wormhole.ts` (`createWormholeEnd(ctx, 'saturn')`) | The mouth off the outer band, its pull, what stands by it, and the passage it plays to the black hole |
| `saturn:dressing` | `src/world/dress/dress.ts` | Ice chunks on the bands' margins (`iceField` in `src/worlds/saturn/pack/ice.ts`); no road furniture or markers; nothing round the wormhole's lip (`wormholeKeep`) |
| `saturn:beings` | `src/world/life/`, species in `src/worlds/saturn/pack/people.ts` | The Ringkeepers |
| `saturn:camp-lantern` | `src/worlds/saturn/pack/people.ts` | The camp's lantern |
| `saturn:plants` | `src/world/life/plants/` | The plants |
| `saturn:laps` | `src/worlds/saturn/pack/extras.ts` | Counts laps of the planet wherever the rover drives |

| Site | Built | Systems inside |
| --- | --- | --- |
| `ringside` (the port) | with the world (`eager`) | `saturn:pad` and `saturn:chapter` (the kit's `makePort` and `makeChapterBoards`, called from `src/worlds/saturn/pack.ts`), `saturn:raft` (`src/worlds/saturn/pack/raft.ts`) |
| `saturn:record` (the whole ring) | with the world (`eager`) | `saturn:record` (`src/worlds/saturn/pack/record.ts`) |
| `saturn:ice-works` | background | `saturn:ice-works` (`src/worlds/saturn/pack/extras.ts`) |
| `saturn:notes` (the whole ring) | background | `saturn:notes` (`src/worlds/saturn/pack/notes.ts`) |
| `saturn:camp` | background | the settlement |

### Before you touch it

- The bands are drawn by the pack and carried by the terrain. `rings.ts` and `raft.ts` hide
  the terrain's default slabs and add no collider where the terrain already has one.
- `recallRadius` lies beyond the outermost band on purpose: a fall off it at speed should end
  at `fallY`, back where the rover last stood, not at the rim, back at the port.
- `view.lean` in the def is a camera hint (`ViewHints` in `src/contract/world.ts`): the chase
  camera's resting view turns towards the centre while the rover drives across the direction
  to it, so the planet is in shot on a lap. It is not the lean of the picture that the black
  hole uses (`src/contract/lean.ts`).
- The groove is pure numbers in `groove.ts`, solved so that the notes fall on the beat. Change
  a radius or an angle there and the bearings are solved again.
- The fence keeps life off the groove (`courseGap`), off the lane past the camp
  (`campLaneGap`) and off every note's spot (`notesKeep`, which depends on how many notes the
  content holds).
- Nothing is collected while a run of the activity is on.
- The wormhole is one shared module that Saturn's pack and the black hole's each install with
  their own row of `WORMHOLE.ends`. It imports no pack, so neither world's chunk carries the
  other's. An end is moved in `src/contract/wormhole.ts` and nowhere else: the ground's lip,
  the fingerpost and `checkWorlds` read the same row.
- A weightless rover is exempt from every limit of its world, so in the throat the wormhole
  owns the bounds: a rover further than `throat.reach` from where the throat hangs is stood
  at this end's `out` point. Nothing in its `update` or `fixedUpdate` may throw.

Where to look:

- `src/worlds/saturn/ground.ts`: `BANDS`, `GLOBE_RADIUS`, `SHAPES`
- `src/world/wormhole.ts`, `src/world/wormhole/`, `src/contract/wormhole.ts`: the wormhole, its two ends as data
- `src/worlds/saturn/pack/layout.ts`: bearings of everything round the ring
- `src/worlds/saturn/pack/record.ts`, `src/worlds/saturn/pack/groove.ts`: the activity
- `src/worlds/saturn/pack/pull.ts`, `src/worlds/saturn/pack/globe.ts`, `src/worlds/saturn/pack/rings.ts`
- `src/worlds/saturn/pack/notes.ts`, `src/worlds/saturn/pack/notes-layout.ts`, `src/worlds/saturn/pack/notes-store.ts`

---

## Uranus

`URANUS` in `src/worlds/uranus/def.ts` is a `FieldWorldDef`. `home` and `port` are both
`tiltyard`. It is a world of ice lying on its side: everything that stands leans one way
(`URANUS_TILT` in `src/world/life/plants/worlds/uranus.ts`, which the pack uses as `TILT` from
`src/worlds/uranus/pack/tones.ts`).

### What the visitor finds

| Place | Id | What it shows |
| --- | --- | --- |
| The Tiltyard (zone, port) | `tiltyard` | The kit's pad and the chapter boards (`content.chapters.uranus`) on a grip mat, a station hut that has tipped over, a tilt gauge, signs bolted on sideways, and marks leading to the Rink and to the settlement |
| The Rink | site `uranus:rink` | The curling sheet with its house (the target rings) and, east of it, the spin dial, which counts the rover's half turns |
| The fallen pole | site `uranus:pole` | A striped mast lying in the north-east dish. It can be rung |
| The Sidlers' houses | site `uranus:settlement` | Ice houses built on their sides |

### The ground

`GROUND` in `src/worlds/uranus/ground.ts`: `surface: 'field'`, `rim.kind: 'curve'`,
`recall: 'zone'`, and `openSurface: 'ice'`, so the whole open ground answers `'ice'` to
`surfaceAt`. The landforms are a `'plain'` pressed smooth in the middle (`rink`) and three
shallow `'bowl'` dishes. One road, `yard-rink`, is the rubber walkway from the port to the
push-off of the sheet. The `clear` strip `curling-sheet` keeps the sheet bare. The measures of
the sheet are `SHEET` in `src/worlds/uranus/places.ts`.

`src/worlds/uranus/feel.ts` holds the numbers for ice: a very low `slip` and `handbrakeSlip`,
a `lateralAccel` well above what the tyres can give, so the nose comes round long before the
path does, and a weak `brake`. On rubber the pack scales the grip up every fixed step.

### The activity

| Id | Title | Kind | What the visitor does | Implemented in |
| --- | --- | --- | --- | --- |
| `uranus.curl` | The long slide | score, in points, roaming | The rover is the curling stone. It drives down the lane; at the hack line the engine is cut and the steering goes dead, and it slides on in the line and at the speed it crossed with. Only the handbrake is left, and it only scrubs speed. Where the stone rests is scored by the ring of the house it lies in (`SHEET.rings`, `SHEET.points`). A run is `SHEET.stones` stones | `src/worlds/uranus/pack/curl.ts` (`createRink`), drawn by `src/worlds/uranus/pack/rink.ts` |

### Life and forces

The beings are the Sidlers, who walk only sideways; the plants are Flat pines and Combed
frost, laid along the ground the way everything points (`src/worlds/uranus/life.ts`). The sky
is a blank haze. The planet's rings stand up out of the horizon as one thin arch, which is far
geometry of the pack's own (`src/worlds/uranus/pack/arch.ts`), not a sky body. The two
neighbours are sky bodies: Saturn low in the north, clear of the arch's near leg, and Neptune
low and due west (`src/worlds/uranus/sky.ts`). The score (`SOUND.score` in
`src/worlds/uranus/sound.ts`) is cold: glass, a soft low bass, no figure, and a line that
slides from note to note, sooner the faster the rover goes.

The force of this world is grip. `src/worlds/uranus/pack/ice.ts` gives the rover more grip
wherever the terrain answers `'pad'` (the port's disc, the grip mat) or `'road'` (the
walkway), and a much smaller one for a stone on the sheet. During a slide one push holds the
rover to the stone's model, so the outcome depends on the speed and the line at the hack line
and on the handbrake, not on the tyres.

### Systems the pack installs

| System | File | What it does |
| --- | --- | --- |
| `uranus:arch` | `src/worlds/uranus/pack/arch.ts` | The rings as an arch over the sky, with a small shader of its own |
| `uranus:ice` | `src/worlds/uranus/pack/ice.ts` | The rule of ice and rubber (`RUBBER_GRIP`, `STONE_GRIP`, set with `ctx.rover.setGrip` every fixed step), and the whistle of the sound bed's wind, which rises with the rover's speed. Nothing here pushes the rover |
| `uranus:lamps` | `src/worlds/uranus/pack.ts`, the lamp in `src/worlds/uranus/pack/props.ts` | The leaning lamp posts round the mat, down the walkway and out to the settlement |
| `uranus:dressing` | `src/world/dress/dress.ts` | Ice blocks and rim markers; no road furniture |
| `uranus:beings` | `src/world/life/`, species in `src/worlds/uranus/pack/people.ts` | The Sidlers |
| `uranus:skyline` | `src/worlds/uranus/pack/people.ts` | The leaning pole over the settlement |
| `uranus:plants` | `src/world/life/plants/` | The plants, all pointing along `TILT` |

| Site | Built | Systems inside |
| --- | --- | --- |
| `tiltyard` (the port) | with the world | `uranus:tiltyard` (`src/worlds/uranus/pack/port.ts`), `uranus:exhibit` |
| `uranus:rink` | with the world (`eager`), in slices | `uranus:rink` (`src/worlds/uranus/pack/curl.ts`), `uranus:dial` (`src/worlds/uranus/pack/extras.ts`) |
| `uranus:pole` | background | `uranus:pole` (`src/worlds/uranus/pack/extras.ts`) |
| `uranus:settlement` | background | the settlement |

### Before you touch it

- The pack tells rubber from ice by what `surfaceAt` answers. Adding a road or a zone here
  adds a strip of full grip. The palette's `road` colour is the rubber's.
- The header of `feel.ts` notes that the `slip` is below what a world with ramps needs
  (`WorldFeel.slip` in `src/contract/feel.ts`), which is why Uranus has no ramps.
- The arch must look the same before and after the rover is carried round the world's curve,
  so out on the rover's dome it is drawn as seen from the middle of the world. The reasoning
  is in the header of `arch.ts`.
- The zone has a `chime` of its own in `places.ts`, because the derived one would be
  Mercury's.

Where to look:

- `src/worlds/uranus/places.ts`: `SHEET`, `CURL_MEDALS`
- `src/worlds/uranus/ground.ts`: `RINK_RADIUS`, `DISHES`, `openSurface`
- `src/worlds/uranus/pack/curl.ts`, `src/worlds/uranus/pack/rink.ts`, `src/worlds/uranus/pack/ice.ts`
- `src/worlds/uranus/pack/arch.ts`, `src/worlds/uranus/pack/tones.ts`

---

## Neptune

`NEPTUNE` in `src/worlds/neptune/def.ts` is a `PlatformWorldDef`. `home` and `port` are both
`gale`. The wind blows from the north, straight down the pier: +Z in scene axes. "Upwind" is
north.

### What the visitor finds

The diagram shows the decks, from the upwind end of the pier to the yard behind the wall.

```mermaid
flowchart TD
  head["shape whistle-head, under the Whistle"]
  pier["road pier, the fins and the Gust dash"]
  lee["zone gale, the Lee, the pad"]
  village["shape lee-village, the Kitefolk"]
  grove["shape grove, the Streamer Grove"]
  head ---|"upwind end"| pier
  pier ---|"the Gale Gate in the wall"| lee
  lee ---|"east side"| village
  lee ---|"west side"| grove
```

| Place | Id | What it shows |
| --- | --- | --- |
| Gale Pier (zone, port) | `gale` | The Lee, a yard behind a windbreak wall: the kit's pad, the chapter boards (`content.chapters.neptune`), the Gale Gate with a gantry that names the dash, a fingerpost |
| The pier | site `neptune:pier` | The deck running dead upwind to the Whistle, windbreak fins standing across it left and right in turn, each with a painted calm wedge and a lamp that says what the air is doing, rails that break, the finish line, and two boards by the gate |
| The Whistle | world system `neptune:whistle` | A tall mast at the pier's upwind end with a round shield that keeps its foot calm. It calls before each gust |
| The Streamer Grove | site `neptune:grove` | The one deck with free ground to plant: streamer trees, blocks of ice, a wind harp that is plucked by driving through it |
| The windmill houses | site `neptune:settlement` | The Kitefolk's village on the deck east of the yard |

### The ground

`GROUND` in `src/worlds/neptune/ground.ts`: `surface: 'platforms'`, `recall: 'last-safe'`.
`SHAPES` holds three `'disc'` decks (`whistle-head`, `lee-village`, `grove`); the one road,
`pier`, is the pier itself. Every measure of what stands on the decks is in
`src/worlds/neptune/course.ts`: `PIER`, `LEE`, `VILLAGE`, `GROVE`, `HEAD`, `WALL`, `GATE`,
`FIN` and `FINS`, `WHISTLE`, `DASH`, and the wind itself, `GALE` and `GUST`. `CLEAR` is empty.
`map.backdrop` in the def gives the map its stripes behind the decks.

`src/worlds/neptune/feel.ts` gives a sure-footed rover with a `topSpeed` and `boostSpeed`
above the rover's own defaults (which the Moon uses), because the gale takes the speed away
again, and a `boostRefill` that fills the reserve between two gusts.

### The activity

| Id | Title | Kind | What the visitor does | Implemented in |
| --- | --- | --- | --- | --- |
| `neptune.dash` | Gust dash | time, roaming | A pad in the mouth of the Gale Gate puts the rover on its mark outside the gate. From there it is dead upwind, round the fins, to the chequered line before the Whistle's head. A gust in the open blows the rover back; behind a fin the air is still. A fall puts the rover back where it last stood and the clock runs on | `src/worlds/neptune/pack/dash.ts` (`createPier`), the pier as built in `src/worlds/neptune/pack/pier.ts` |

The gusts' clock is set with the countdown, so every run meets the same gusts. The ride home
with the gale behind is no part of the run, but the fastest speed reached on it is shown on
the second board at the gate. That speed, and the clock at each fin and at the line of the
best run, are kept under `zemanister.neptune.v1` (in `dash.ts`). The best run itself is kept
as a ghost (`ghost` in the activity's data).

### Life and forces

The beings are the Kitefolk, who hang in the air on lines; the plants are Streamer trees and
Wind grass (`src/worlds/neptune/life.ts`). The sky is the deepest blue, with streak clouds
tearing past the same way always. It hangs one small pale moon of its own and the two
neighbours: Uranus, face-on in its thin rings, low in the north down the pier, and Pluto low
in the west (`src/worlds/neptune/sky.ts`). The streaks cross them: a cloud layer on the move
parts for nothing. The score (`SOUND.score` in `src/worlds/neptune/sound.ts`) is driven: its
bass is the gale, following the wind the pack feeds and the push on the rover in full, under
strings, a short figure and a second melody.

The force is the gale (`src/worlds/neptune/pack/gale.ts`): one push on the rover, a drag
towards the speed of the air where the rover is. How much of the gale reaches a point (behind
the wall, in the wedge behind a fin, behind the Whistle's shield, in the grove) is worked out
by pure functions in `src/worlds/neptune/pack/air.ts`. Gusts come at a fixed period, for ever,
whether a run is on or not: the Whistle calls, and a front runs down the pier with the gust
behind it.

### Systems the pack installs

| System | File | What it does |
| --- | --- | --- |
| `neptune:paint` | `src/worlds/neptune/pack.ts` | Makes the deck paint material and parks it on a hidden swatch, so later places draw with a material the load has drawn |
| `neptune:dressing` | `src/world/dress/dress.ts` | Blocks of ice in the grove and nowhere else |
| `neptune:gale` | `src/worlds/neptune/pack/gale.ts` | The push, the gusts and their clock, the streaks, the wind's sound |
| `neptune:whistle` | `src/worlds/neptune/pack/whistle.ts` | The mast, its rotor and its lamp |
| `neptune:beings` | `src/world/life/beings/beings.ts`, species in `src/worlds/neptune/pack/folk.ts` | The Kitefolk |
| `neptune:kite-mast` | `src/worlds/neptune/pack/folk.ts` | The village's mast with a kite flying from it |
| `neptune:plants` | `src/world/life/plants/` | The plants, streaming downwind |

| Site | Built | Systems inside |
| --- | --- | --- |
| `gale` (the port) | with the world | `neptune:lee` (`src/worlds/neptune/pack/lee.ts`), `neptune:exhibit` |
| `neptune:settlement` | with the world (`eager`) | the settlement |
| `neptune:pier` (a circle round the whole pier and the head) | background | `neptune:dash` (`src/worlds/neptune/pack/dash.ts`) |
| `neptune:grove` | background | `neptune:grove` (`src/worlds/neptune/pack/grove.ts`) |

### Before you touch it

- The gust clock is stepped with the physics. Everything that shows a gust (the streaks, the
  lamps on the fins, the houses' sails) reads that one clock.
- The village's site is `eager`. The comment in `folk.ts` gives as the reason that the flight
  picks ground cameras east of the pad; that was the directed flight, which no longer exists.
  The mechanism stands: `declareSettlement` declares its own site without that choice, so
  `declareVillage` in `folk.ts` hands it a host that cannot declare one and declares the site
  itself.
- The pier's site is declared only if the gale was installed (`if (gale)` in `pack.ts`): a
  world whose gale was left out or failed to build has no dash.
- `recallRadius` lies beyond the decks for the same reason as on Saturn.
- The grove is the one deck that is neither a place nor a road, so it is the one deck where
  the plant scatter may grow. The dressing's blocks of ice are limited to it for the same
  reason (`where` in `pack.ts`).

Where to look:

- `src/worlds/neptune/course.ts`: every measure, `GALE`, `GUST`, `FINS`, `DASH`
- `src/worlds/neptune/pack/gale.ts`, `src/worlds/neptune/pack/air.ts`: the wind
- `src/worlds/neptune/pack/dash.ts`, `src/worlds/neptune/pack/pier.ts`: the activity and its course
- `src/worlds/neptune/pack/lee.ts`, `src/worlds/neptune/pack/folk.ts`, `src/worlds/neptune/pack/grove.ts`

---

## Pluto

`PLUTO` in `src/worlds/pluto/def.ts` is a `FieldWorldDef`. `home` and `port` are both
`farpost`. Its grid is sized as the smallest that holds its radius and the level ground the
world is driven round on beyond it, and its `gravity` is the lightest of the thirteen.

### What the visitor finds

| Place | Id | What it shows |
| --- | --- | --- |
| Far Post (zone, port) | `farpost` | In the notch of the heart: the kit's pad with lantern-coloured lights, the chapter boards (`content.chapters.pluto`), a tall lantern on a cairn of ice with the place's name, a post house with stores to shove about, fingerposts |
| The start of Hang time | site `pluto:hang` | The start mark and board at the head of the track onto the heart |
| The geysers | world system `pluto:geysers` | Vents on the heart that blow and rest, each with a ring of light that tells how hard it is blowing |
| The last post | site `pluto:last-post` | A lone lantern at the far rim. Whoever drives out to it may light it |
| The Lanternkeepers' village | site `pluto:settlement` | A ring of ice huts at the edge of the heart's west lobe, at the end of the western track |

### The ground

`GROUND` in `src/worlds/pluto/ground.ts`: `surface: 'field'`, `rim.kind: 'curve'`,
`recall: 'zone'`. The landforms are a `'plain'` of ice in the shape of a heart (`heart`, with
`surface: 'ice'` and a painted `pattern`; its outline is `heartOutline` from
`src/contract/ground.ts`) and four `'massif'` ice mountains along its north side. `onHeart`
in the same file answers whether a point is on the plain. The roads are `post-heart` and
`post-village`. The `clear` strips are one disc per vent (`VENTS` and `VENT_CLEAR` in
`src/worlds/pluto/vents.ts`).

`src/worlds/pluto/feel.ts` describes a feather-light rover: a very high hop, gentle
acceleration, a soft `brake`, and enough `airSteer` to steer for the next plume. What the feel
cannot say is `AIR` in the same file, which the pack applies as two pushes
(`src/worlds/pluto/pack/air.ts`): a glide that keeps the rover's speed along its nose in the
air, and a slide that carries a rolling rover on over the ice.

### The activity

| Id | Title | Kind | What the visitor does | Implemented in |
| --- | --- | --- | --- | --- |
| `pluto.hang` | Hang time | score, in seconds, roaming | A start pad puts the rover on its mark facing the vent by the station and counts down while every vent rises. A plume throws whatever drives onto it; the clock runs from the moment the wheels leave the ice. Steer for another plume and arrive while it is blowing to be thrown again. The run ends when the wheels are back on the ground. The score is the seconds aloft, with a cap | `src/worlds/pluto/pack/hang.ts` (`createHang`) |

When each vent rests during a run is data (`vents.ts`), the same way every run, so a route can
be learned.

### Life and forces

The beings are the Lanternkeepers; the plants are Frost puffs and Heart moss
(`src/worlds/pluto/life.ts`). The sky is black and crowded with stars (its header calls it the
blackest sky), with one huge moon of its own low in the north. Neptune, the next world
inward, hangs beside that moon, and the black hole, the one thing further out, hangs small
and low in the south-south-west, behind the rover as it arrives (`src/worlds/pluto/sky.ts`).
The score (`SOUND.score` in `src/worlds/pluto/sound.ts`) is far: two glass pipes, a very slow
tempo and at most one low note a bar, with no figure and no second melody. It follows a
plume's push in full.

The geysers are this world's weather (`src/worlds/pluto/pack/geysers.ts`). Inside a plume the
rover is carried towards the speed of the gas through its push, never by moving its body, and
is thrown the way it faces. A ring on the ground marks where a rover in the air will come
down. They are at work whether a run is on or not.

### Systems the pack installs

| System | File | What it does |
| --- | --- | --- |
| `pluto:dressing` | `src/world/dress/dress.ts` | Lamps along the two tracks, rim markers, ice rocks on the highland only (not on the heart) |
| `pluto:beings` | `src/world/life/`, species in `src/worlds/pluto/pack/people.ts` | The Lanternkeepers |
| `pluto:village-skyline` | `src/worlds/pluto/pack/people.ts` | The village's great lantern |
| `pluto:plants` | `src/world/life/plants/` | The plants |
| `pluto:geysers` | `src/worlds/pluto/pack/geysers.ts` | The vents, the plumes, the throw, the landing mark |
| `pluto:air` | `src/worlds/pluto/pack/air.ts` | The glide and the slide |

| Site | Built | Systems inside |
| --- | --- | --- |
| `farpost` (the port) | with the world, in six pieces | `pluto:pad` and `pluto:chapter` (the kit's `makePort` and `makeChapterBoards`, called from `src/worlds/pluto/pack.ts`), `pluto:exhibit`, `pluto:far-post`, `pluto:post-house`, `pluto:way-on` (`src/worlds/pluto/pack/port.ts`) |
| `pluto:hang` | background | `pluto:hang` (`src/worlds/pluto/pack/hang.ts`) |
| `pluto:last-post` | background | `pluto:last-post` (`src/worlds/pluto/pack/extras.ts`) |
| `pluto:settlement` | background | the settlement |

### Before you touch it

- The geysers are installed with the world and never sleep: they are seen from the pad and
  heard across the plain.
- The site `pluto:hang` is declared only if the geysers were installed.
- A `'massif'` is not a barrier; see Mercury.
- The heart is where a thrown rover comes down, so the dressing strews no rock on it
  (`where` in `pack.ts` asks `onHeart`).
- At this gravity small things matter: the village has no lamp posts of the kit's, because a
  short post between two huts held up a rover that had climbed them (the comment is in
  `pack.ts`).

Where to look:

- `src/worlds/pluto/ground.ts`: `HEART`, `HEART_OUTLINE`, `onHeart`
- `src/worlds/pluto/vents.ts`: `VENTS`, `CYCLE`, when each vent rests
- `src/worlds/pluto/feel.ts`: `FEEL` and `AIR`
- `src/worlds/pluto/pack/geysers.ts`, `src/worlds/pluto/pack/hang.ts`, `src/worlds/pluto/pack/air.ts`

---

## The Black Hole

`BLACKHOLE` in `src/worlds/blackhole/def.ts` is a `PlatformWorldDef`. `home` and `port` are
both `horizon`. It is the owner's Now page, read by driving: every word about the owner on it
comes from `content.now` (a `NowContent`: a headline, a summary, an optional date as written,
cards, one line for the middle of the hole, an optional link, a `placeholder` flag).

This section quotes no numbers for the pull or for the clocks. Both are under active tuning:
read the constants named below.

### What the visitor finds

The diagram shows the places from the station inward, where a fall leads, and the two ways
off the decks that are not a fall: the dock and the wormhole.

```mermaid
flowchart TD
  station["zone horizon, the station, pad and chapter boards"]
  gate["the gate over the mouth of the pier"]
  pier["road now-pier, three panels of the Now page"]
  pierhead["the head of the pier, two clocks and the start pad of the dive"]
  orbitpad["site blackhole:orbit, a start pad on the Safe Line"]
  outer["shape accretion-disc outside the line"]
  safeline["shape safe-line"]
  course["shape accretion-disc inside the line, the course of the dive and of the orbit"]
  lip["inner edge of the disc, no ground beyond it"]
  well["the well, where the fall is played"]
  tess["the tesseract, the rover is weightless"]
  farside["site blackhole:far-side, a lookout"]
  watchers["site blackhole:settlement, the Watchers"]
  dock["site blackhole:dock, a spinning module beyond the rim of the station"]
  mouth["shape wormhole-far-lip, the far mouth of the wormhole"]
  saturn["Saturn"]
  station --> gate --> pier --> pierhead --> safeline --> course --> lip
  course -->|"back out over the line, the dive counts"| safeline
  pierhead ---|"along the line to the east"| orbitpad
  orbitpad -->|"a run of the orbit, inside the line"| course
  lip -->|"the rover falls in"| well
  well -->|"handed over at the end of the fall"| tess
  well -->|"no landing can take it"| station
  tess -->|"the pad Back to now, the reset key or a quick trip"| station
  station -->|"Cast off, afloat"| dock
  dock -->|"reeled in, or flown home"| station
  pierhead --- outer
  outer --- farside
  outer --- watchers
  outer --- mouth
  mouth -->|"through the wormhole, once Saturn has been entered"| saturn
  saturn -->|"through the wormhole"| mouth
```

| Place | Id | What it shows | Content it reads |
| --- | --- | --- | --- |
| Last Stable Orbit (zone, port) | `horizon` | The station's deck: the kit's pad, the Now page as chapter boards, a rail, a habitat, a dish, mooring lines that hold the ship against the pull; the gate over the pier with the headline in lights; three panels down the pier, one per card, each shown on the HUD to whoever drives past; a fingerpost at the pier's head | `content.now` through `nowCards` (`src/contract/words.ts`); `content.chapters.blackhole` holds only the title |
| The dive | site `blackhole:dive` | Two clocks and a start pad at the head of the pier | none |
| The orbit | site `blackhole:orbit` | A start pad on the Safe Line, east of the pier's head (it has no post of its own: the fingerpost at the pier's head points to it); during a run, one lit ring on the disc | none |
| The dock | site `blackhole:dock` | A pad with a short mast on the deck by the station's south-west rim, and beyond the rim a module that spins: a plate with a bar across it and a rail either side, inside a ring of light where the hole's pull is all but taken off | none |
| The wormhole's far mouth | world system `blackhole:wormhole` | Off the rim of the disc east of south, on a tongue of plating (shape `wormhole-far-lip`): the same ball of glass, amber bar, lights, pad and fingerpost as at Saturn, with Saturn's sky inside the glass. Dark and solid until Saturn has been entered | none |
| The far side | site `blackhole:far-side` | A lookout near the disc's northern rim: a spyglass, a lamp, a pad that says how far it is back | none |
| The finale | site `blackhole:finale` | A sign on the station that says how many passport stamps are missing, and a pad that plays the finale once none is | `content.owner.name`, `content.now.headline` |
| The Watchers' houses | site `blackhole:settlement` | Watch-houses on the disc just outside the Safe Line | none |
| The tesseract | neither a zone nor a site | Where a fall arrives: see below | `content.chapters`, `content.experience`, `content.skills`, `content.projects`, `content.now`; for the message, `content.site.worldName` and two fields of `content.owner` |

### The ground

`GROUND` in `src/worlds/blackhole/ground.ts`: `surface: 'platforms'`, `recall: 'last-safe'`.
`SHAPES` holds two `'ring'` decks: `accretion-disc`, a flat annulus round the centre (`DISC`),
and `safe-line`, a hair of deck lying on it at the radius `SAFE_LINE`, there so that the map,
which draws a world of decks from its shapes alone, shows the one line a visitor steers by.
A third shape, the `'disc'` `wormhole-far-lip`, is the tongue of plating off the disc's rim
that pokes into the glass of the wormhole's far mouth; its place and size come from
`WORMHOLE.ends.blackhole` in `src/contract/wormhole.ts`. The station is the zone's disc, and
the road `now-pier` is the pier. The `clear` strip `dive-course` keeps everything inside the
Safe Line bare.

Inside the disc's inner radius there is no ground. The hole itself (`HOLE_RADIUS`) is a sphere
the pack draws. The def's `map.body` tells the map to draw it.

`src/worlds/blackhole/feel.ts` gives an ordinary, sure-footed rover with the six required
fields. What makes the world is not in the feel.

### The activities

| Id | Title | Kind | What the visitor does | Implemented in |
| --- | --- | --- | --- | --- |
| `blackhole.deep` | How deep? | score, in metres, roaming | The pad at the pier's head puts the rover on its mark just outside the Safe Line, nose to the hole, with a full boost tank. Cross the line, go in as far as you dare, and come back out over the line anywhere round it. Only then does the dive count. The score is how far past the line the rover was at its deepest. A rover that goes over the inner edge is the hole's: the run is cancelled and the rover falls | `src/worlds/blackhole/pack/dive.ts` (`buildDive`) |
| `blackhole.dock` | Match the spin | time, roaming | "Cast off" at the pad by the station's south-west rim puts the rover afloat beyond the rim, nose to the spinning module, and counts down. Float out over the module, spin the rover up until the module stands still under it, line the nose up with the bar, and sink onto the collar between the rails. When the two rates, the nose, the place and the tyres are all within tolerance for a moment, the clamps close and the clock stops. A bad touch throws the rover back up and the clock runs on | `src/worlds/blackhole/pack/dock.ts` (`buildDock`), with `dock/plan.ts` (where and how large) and `dock/module.ts` (what is built) |
| `blackhole.orbit` | Hold an orbit | score, in orbits, roaming, with a `limit` | The pad on the Safe Line puts the rover on its mark just inside the line, nose along it the way the disc turns, with a full boost tank, and counts down. For the length of the run the rover rides light on its wheels, and going round is what holds it out of the hole. One lit ring on the disc is the nearest circle the present speed can hold. The score is the angle gone round the hole, in orbits; a nearer circle scores more. The run ends on the clock, on the Safe Line crossed outward, or at the lip, and each of the three keeps what was made | `src/worlds/blackhole/pack/orbit.ts` (`buildOrbit`), with `orbit/law.ts` (the hold law) and `orbit/plan.ts` (the numbers and the words) |

All three belong to the one zone and are `roaming`, because their courses lie outside its
disc. The comment at the top of `src/worlds/blackhole/places.ts` says where the medal marks
come from: the dive's are measured, the dock's are reasoned and not driven, the orbit's come
from a replica of the rover's wheels and are not driven in the game. Only the orbit has a
ghost. The orbit's entry is appended to `ACTIVITIES`, never inserted: the first entry is read
as the dive.

The two clocks at the pier's head show the rover's own time and the time of everyone who
stayed on the station. They run together on the station and the rim, and the outside one runs
away the deeper the rover goes (`outsideRate` in `src/worlds/blackhole/pack/layout.ts`).

**The dock.** In the bay the rover is weightless and turning is a torque
(`WeightlessSpec.spin` in `src/types.ts`): the steering changes the rate of turn, the rate is
kept when the stick is let go, and the brake takes it off. Which way the module turns changes
with every run. Round the module is the Still, a ring of light inside which the dock's own
push takes back most of whatever else pushes the rover; outside it the hole's pull carries off
a rover that hesitates. The float never ends over the void: a run that ends with the rover
still afloat, and a rover adrift that leaves the bay, is reeled in along a line drawn from
the pad's mast and let down on the deck. Docked, the clamps hold the rover and it rides the
module round; holding rise casts it loose. With reduced motion the module turns so slowly
that a rover which does not spin at all is inside the tolerance.

**The orbit's trim.** On this world's ordinary tyres nothing has to be balanced: a rover can
circle at any speed anywhere on the disc by steering alone. So for the length of a run, and
only then, the orbit changes three things, and undoes them on every way out. The tyres are
made slick (`rover.setGrip` on every fixed step of the run). The nose-in lever of the two
pulls is cancelled by an opposite torque on the chassis, worked out from `rover.push` and
`TIDE.lever`. And while the boost burns, the rover itself is pushed along its nose, as an
impulse on the chassis and not as a `RoverPush`, because slick tyres cannot deliver the boost
in a slide. The pull itself is untouched, and outside a run the grip, the lever and the boost
are what they were, so the dive's measured numbers stand. The numbers of the trim are `ORBIT`
in `orbit/plan.ts`; the header of `orbit.ts` says they come from the physics library run
alone with the rover's wheel numbers and are to be set from driven runs.

### Life and forces

The beings are the Watchers, columns of light who tend clocks; besides their settlement, pairs
of them stand at posts round the Safe Line (`WATCH_POSTS`). The plants are Glass reeds and
Spiral vines, which lean towards the centre (`src/worlds/blackhole/life.ts`). The sky is black
with no sun disc, and the stars near the hole are smeared into arcs. No hole hangs in this
sky as a body (the hole is real geometry at the world's centre); the last two worlds before
it do, small: Neptune to the north-west, left of the hole as the rover arrives, and Pluto
low in the west-north-west (`src/worlds/blackhole/sky.ts`).

Five things act on the rover and on the picture:

- **The pull** (`src/worlds/blackhole/pack/hole.ts`): a push on the rover towards the centre
  that grows as the rover nears it, acting a little ahead of the centre of mass so the nose
  wants to turn inward. Its law is `pullAt` and its strength `PULL`, both in
  `src/worlds/blackhole/pack/layout.ts`. It is what the dive is driven against.
- **The tide** (`src/worlds/blackhole/pack/tide.ts`): the rest of the pull, in four parts. A
  second push keeps a floor under the law out where the law has faded, so that the pull is
  felt on the station too. It adds only the difference between the floor and the law
  (`tideAt`), and nothing at all inside the radius where the two meet (`R0` in the same file,
  worked out from `PULL` and `TIDE.top`); from there out to the world's radius the floor runs
  in a straight line from `TIDE.top` to `TIDE.rim`. The same push steers a coasting rover
  towards the hole and hangs its whip that way (`RoverPush.steer`, `RoverPush.whip`). The
  picture leans towards the hole. Slivers of dust stream inward across the decks
  (`src/worlds/blackhole/pack/drift.ts`; none with reduced motion). Every loose body is
  dragged in but the rover and what lies loose aboard a ship. The push, the lean and the dust
  stand down while the rover is in the fall's well, in the tesseract or in the wormhole's
  throat (`tideElsewhere`), and the lean eases off while a flight is busy so that the ship
  stands upright.
- **The lean of the picture** (`src/contract/lean.ts`, `src/core/lean.ts`): masts, lamps,
  boards and the ship on the pad are drawn tipped towards the hole, more the nearer they
  stand. Only the projected position moves; colliders, shadows and light are those of the
  world as it stands. The pack only asks for it (`claimLean`); the constants are `LEAN`.
- **The lens** (`src/worlds/blackhole/pack/lens.ts`): real light-bending, a picture only.
  What the hole's gravity makes of whatever lies behind it is drawn, where it used to be
  modelled: the far side of the disc arched over the shadow, the thin ring of light that has
  been all the way round, a shadow that is round to the pixel. One sheet (`lens/sheet.ts`)
  turns each pixel's ray by one law (`lens/law.ts`) and looks up the disc's own pattern
  function (`DISC_LIGHT` in `disc.ts`), so what is seen over the hole is the real disc; the
  disc steps aside for it (`setLensed`). It is drawn on the medium and high tiers, or with
  `?lens=1` on any, and not with `?lens=0`. The low tier, and a machine on which the sheet's
  program does not link, keep the modelled rim, arch and ring. Reduced motion changes
  nothing: it is a still mapping.
- **The far mouth of the wormhole** (`src/world/wormhole.ts`, with the row
  `WORMHOLE.ends.blackhole`): the same thing as at Saturn, and the way back there. Its pull
  reaches only a short way from the glass, so the hole's own pull is what it was everywhere
  else. This end is `gated`: until Saturn has been entered the mouth is dark, solid glass
  that stops a rover, and its card says so.

The score (`SOUND.score` in `src/worlds/blackhole/sound.ts`) is an organ and nothing else: a
`hold` of kind `'organ'` whose pipes open in stops (`swell: 'stops'`), with no pulse, no
figure and no melody. The stops are set against what the pack feeds the audio: the drone's
level and the pull on a rover on its wheels. The header of `sound.ts` has the table, and says
that whoever changes the pull or the drone's feed moves the stops with it.

### The fall

Falling in is not a punishment and not a film. The fall is played: the rover is the
visitor's, every control is live, the view is theirs to turn and the HUD stays up. A dive in
progress is cancelled as the rover goes over.

1. At the lip the pull drags the rover down the gap and into the hole's sphere. Once it is out
   of sight the interface's curtain is black for a moment.
2. Behind the curtain the rover is put, weightless, into the well: a dark drum staged away
   from the decks (`WELL` in `src/worlds/blackhole/pack/fall/plan.ts`). There the fall's beats
   play in order (`BEATS`; the `Beat` type names them `edge`, `horizon`, `plunge`, `quiet`,
   `lattice`): the light closes to a ring overhead, a storm of sparks streams past, a quiet in
   which `content.now.center` is read on the HUD, and a lattice of amber comes up from below.
   The rover hangs where it is and everything else goes past. Its thrusters move it a little
   and the well's own pull (`HOLD` in `hole.ts`) brings it back. Holding sink, or thrusting
   ahead, runs the fall's clock faster (up to `DIVE_RATE`, in `fall/plan.ts`). With reduced
   motion the same well plays a calm version (`STILLS` in the same file).
3. At its end the fall hands the rover to whoever offered to receive it (a `Landing` in
   `hole.ts`), which is the tesseract. With no landing, or one that cannot take the rover, the
   fall ends on the station.

The pieces of the well are in `src/worlds/blackhole/pack/fall/`: `descent.ts` directs them,
`horizon.ts` is the closing ring, `storm.ts` the sparks, `lattice.ts` the lattice seen from
above, `dark.ts` the drum, `curtain.ts` the interface's curtain as the fall uses it. The steps
in time are in [flows](flows.md).

### The tesseract

`src/worlds/blackhole/pack/tesseract.ts` is where a fall arrives: a lattice of corridors
walled with bookcases seen from behind, staged north of the hole. Its header says the look is
a homage to a film's, built from a description, and lists what must stay out whatever else
changes (any image, sound, dialogue, name or prop of the film). The credit is shown to the
visitor in one place: a plaque under the glass beside where a rover arrives (`PLAQUE` in
`src/worlds/blackhole/pack/tesseract/place.ts`, printed by `tesseract/windows.ts`).

- **The float.** The rover is weightless (`rover.setWeightless`): it thrusts and turns as it
  drives, rises while hop is held and sinks while boost is, and drifts to rest.
- **The windows.** One per world along the lane, in the order of `WORLD_IDS`, each with the
  world's small picture, name, chapter title and the chapter's opening line. A window is lit
  if the passport holds that world's stamp and dark otherwise. The passport is only read. The
  lane has one slot fewer than there are worlds, so the last two windows face each other
  across it (`windowAt` and `windowSide` in `tesseract/place.ts`): the black hole's own, the
  thirteenth, hangs opposite the one before it, and each of the two has its prompt off the
  lane's middle, towards its own wall.
- **The gallery.** Further gaps deeper in show the content's `experience`, `skills` and
  `projects`.
- **The message.** One row north of the lane, on the lane's own level, a wall keeps a low
  shelf of loose books at its foot (`MESSAGE` and `LEDGE` in `tesseract/place.ts`), and two
  pale strands along the floor lead to it from the lane. A rover that noses into a group of
  three loose books, or presses Use beside it, sends books through into the room beyond: one
  nudge makes a dot, a second a dash, a third puts the three back. Plates over the shelf
  carry the letters of one word, a chart of dots and dashes hangs in the window over it, and
  the HUD names the letter at the nose with its code. When the whole word is written the
  shelf reads it back in light and tone and the window opens. The word is
  `content.site.worldName` and no other string is ever tried; what the window then shows is
  three fields of the content as written (the owner's name, the site's name, the tagline).
  How the shelf stands is kept in the browser under `zemanister.message.v1`
  (`tesseract/message/store.ts`). No book is a rigid body: they are instances moved along a
  written path, and the rover meets the wall's own face. A word that cannot be spelled,
  `?message=0`, or anything that fails gives an inert shelf of plain books.
- **The present.** The wall across the lane's east end, with the headline of the Now page, the
  owner's line for the middle of the hole, and the pad "Back to now", which is the way out.
  The reset key and a quick trip lead out too.
- **The two clocks.** A readout on the HUD (`'ui:readout'`) and a printed board over the pad
  count the stay in here and the time gone by outside. The ratio between the two is
  `INSIDE_RATE` in `src/worlds/blackhole/pack/layout.ts`, and the words are made by
  `src/worlds/blackhole/pack/time.ts`. Back on the station the hole says in one line how long
  the rover was gone by both clocks. Nothing of a stay is kept between visits: no total, no
  record. The one thing in here that is kept is how the loose shelf was left.

Its files are in `src/worlds/blackhole/pack/tesseract/`: `place.ts` (where it lies, what is
solid), `build.ts` (puts the lattice together in slices), `grid.ts` (every piece of wall as a
table), `shelves.ts` and `stacks.ts` (the bookcases, stocked round the rover), `strands.ts`
(the threads of light and the arrows that lead back), `windows.ts`, `counter.ts`, `dust.ts`,
and `message.ts` with its folder `message/` (`code.ts` the alphabet and the one word,
`layout.ts` where every book stands, `shelf.ts` what is drawn and moved, `chart.ts` what is
printed, `store.ts` what the browser keeps).

### The finale

`src/worlds/blackhole/pack/finale.ts` is what the passport is for (`src/core/passport.ts`
keeps the stamps; `FINALE_WORLD` is `blackhole`). A sign on the station says how many stamps
are missing, and once none is, a pad in front of it plays the finale.

The finale is played, not shown, like the fall. Nothing is taken from the visitor: no
cinematic, no bars, nothing to skip, nobody held. One light per world, in the worlds' own
order and each on its own note, rises out of the deck round the rover, circles and leaves,
and the ring's middle goes after the rover as it drives (`ROUND` in `finale.ts`). The closing
card is read line by line on the HUD's readout (`'ui:readout'`): a title and the passport's
count, the site's name over the owner's (`content.owner.name`), then the headline of the Now
page (`content.now.headline`). The chase view is given a rest only, which a drag overrides.
Hurrying it is driving on: the lights are let go when the rover leaves the station
(`REACH.leave`), when the pad is used again, when a run starts, when a ship is boarded, or
when the rover is weightless, stowed or placed by somebody else. The score swells with the
lights (`AudioApi.swell`).

It plays by itself once: when the rover has stood on the station for a few seconds with every
other world's stamp, and nobody else has the camera or the rover. It never plays on top of an
arrival (`ARRIVAL`), and never while a Grand Tour is armed or its clock runs (`tour.on` in
`src/core/tour.ts`); the pad then says why it waits. After that only the pad plays it. With
reduced motion it is a still version: the lights come on where they stand and go out at the
end.

`?finale=directed` keeps the finale as it was first built, a short cinematic of its own with
the HUD away and the rover held, for comparison. The header of `finale.ts` says the played
finale's numbers are reckoned and that nobody has yet seen the ring over a driven rover.

### Systems the pack installs

| System | File | What it does |
| --- | --- | --- |
| `blackhole:disc` | `src/worlds/blackhole/pack/disc.ts` | Hides the terrain's slabs and draws the disc of light (a shader of its own), the Safe Line, the hole, and the station and pier as plating. During an orbit run it also carries the one lit line where the rover's speed holds |
| `blackhole:lens` | `src/worlds/blackhole/pack/lens.ts` | Decides whether the lens is drawn and changes over between it and the modelled look of the hole, so that nobody sees both |
| `blackhole:hole` | `src/worlds/blackhole/pack/hole.ts` | The pull, the drone of the sound bed, and the fall |
| `blackhole:tesseract` | `src/worlds/blackhole/pack/tesseract.ts` | Offers itself to the hole as the landing of a fall. Builds nothing until the first fall |
| `blackhole:tide` | `src/worlds/blackhole/pack/tide.ts` | The pull's floor, the claim on the lean, the dust, the drag on loose bodies |
| `blackhole:wormhole` | `src/world/wormhole.ts` (`createWormholeEnd(ctx, 'blackhole', { elsewhere: tideElsewhere })`) | The far mouth off the disc's rim, its pull, what stands by it, and the passage back to Saturn |
| `blackhole:pastimes` | `src/worlds/blackhole/pack/icons.ts` | Five small models of the Moon's activities, adrift on the disc and spiralling in. Looks only |
| `blackhole:dressing` | `src/world/dress/dress.ts` | Rock on the outer disc only, thickening towards the rim; no loose stones, no road furniture, no markers |
| `blackhole:beings` | `src/world/life/`, species in `src/worlds/blackhole/pack/watchers.ts` | The Watchers (`declareWatchers`) |
| `blackhole:gnomon` | `src/worlds/blackhole/pack/watchers.ts` | The settlement's gnomon, seen from the station |
| `blackhole:watch` | `src/worlds/blackhole/pack/watchers.ts` | The posts along the Safe Line (`createWatchPosts`) |
| `blackhole:plants` | `src/world/life/plants/` | The plants |

| Site | Built | Systems inside |
| --- | --- | --- |
| `horizon` (the port, a circle that takes in the station and the whole pier; `wake: 0`, it never sleeps) | with the world, in four slices | `blackhole:port`, `blackhole:chapter`, `blackhole:station`, `blackhole:pier` (`src/worlds/blackhole/pack/port.ts`) |
| `blackhole:dive` | with the world (`eager`) | `blackhole:dive` (`src/worlds/blackhole/pack/dive.ts`) |
| `blackhole:dock` (`DOCK_SITE`) | background | `blackhole:dock` (`src/worlds/blackhole/pack/dock.ts`) |
| `blackhole:orbit` (`ORBIT_SITE`) | background | `blackhole:orbit` (`src/worlds/blackhole/pack/orbit.ts`) |
| `blackhole:far-side` | background | `blackhole:far-side` (`src/worlds/blackhole/pack/farside.ts`) |
| `blackhole:finale` | background | `blackhole:finale` (`src/worlds/blackhole/pack/finale.ts`) |
| `blackhole:settlement` | background | the settlement |

### Before you touch it

- `open: true` in the def makes the black hole reachable by quick trip from the first visit.
- The Grand Tour's ring of lights lies further up the lane here than elsewhere (the black
  hole's entry in `TOUR.dial.aheadAt`), so that it is inside the funnel a rover that flies
  itself is kept in. `checkWorlds` holds every world's ring to that.
- The order of the installs is load-bearing: the disc before the lens (which bends the disc's
  light and has its far side step aside); the hole before the tesseract (the hole hands it
  the rover); both before the tide (which stands down while the rover is in the well or in
  the tesseract, and asks the hole which); the tide before the wormhole's far mouth (which
  hands the tide a test for a rover in its throat, `tideElsewhere`).
- A weightless rover is exempt from every limit of its world (the fall, the radius, being
  stranded; `src/types.ts` says which). So whoever sets the rover afloat owns the bounds: the
  hole in the well (`WELL.reach`, `WELL.span`), the tesseract in the tesseract (`inVolume`),
  the dock in its bay (it reels the rover in), the wormhole in its throat. On every fixed
  step a rover outside them is brought back. Nothing in the `update` or `fixedUpdate` of the
  tesseract, the dock or the wormhole is allowed to throw, because a system that throws
  repeatedly is left out and the rover would be adrift with no net.
- The dock reads what else pushes the rover instead of assuming it: `rover.push` is zeroed
  and summed afresh inside the rover's step, so the dock copies it in its own `fixedUpdate`,
  where it is the last step's whole sum. The header of `dock.ts` has the reasoning.
- The orbit writes to the rover's body from a pack (a torque and an impulse), as the dock
  does. The torque cancels the pulls' lever only as long as it reads `rover.push` and
  `TIDE.lever` and copies no number of theirs. Outside a run it changes nothing.
- The lens's sheet is not in the scene at all while the lens is not wanted. Hidden would not
  do: the loader's upload draw and the scene's recompile after a change of tier take hidden
  things too, and would link its program on the tier that never draws it. Its verdict (does
  the program run) comes from the sheet's own first draw, not from a timer.
- The message's shelf has rules of its own, stated in the header of `tesseract/message.ts`:
  it reads the rover's body, not `rover.position`, and every way into it runs inside a guard
  that jams the shelf quietly instead of throwing.
- The tesseract is not a zone and not a site. It is built in slices during the first fall,
  stays hidden afterwards, and is drawn, stepped and solid only while a rover is in it. A
  build that throws is given up for good, and falls then end on the station.
- The dive is not independent of the tide. The floor is added only outside the radius where
  it meets the law (`R0` in `tide.ts`), and that radius moves whenever `PULL` or `TIDE.top`
  is tuned. Where the dive's mark (`DIVE.mark`) and the outer part of its course lie outside
  it, a run feels the floor on the way in. The headers of `tide.ts` and
  `src/worlds/blackhole/feel.ts` say what was reckoned for the runs and state that the
  measured runs behind the medal marks (in `dive.ts` and `src/worlds/blackhole/places.ts`)
  were driven under the law alone and are to be driven again. After tuning the pull, compare
  `R0` with `SAFE_LINE` and drive the dive again before trusting the medals.
- The header comments of `src/worlds/blackhole/feel.ts`, `tide.ts`, `layout.ts` and
  `src/contract/lean.ts` quote many measured and reckoned values for the pull, the clocks and
  the lean. They describe the tuning at the time they were written: read the constants, not
  the prose, for what holds now.
- The lean is drawn by the core in the vertex stage; the shader's copy of the function is in
  `src/render/bend.ts` and the plants' in `src/world/life/plants/material.ts`. The header of
  `src/contract/lean.ts` says they are kept the same by hand.
- The dressing strews no loose stones: the tide would drag each into the hole and the physics
  would fetch it back, again and again.
- Each of the hole, the tide, the tesseract, the lens, the dock, the orbit, the finale and the
  wormhole's far mouth has a debug object under `__zemanister.systems`, named in the header
  of its file (see [development](development.md)). The dock's, the orbit's and the finale's
  are there only once their site is built.

Where to look:

- `src/worlds/blackhole/ground.ts`, `src/worlds/blackhole/places.ts`: `DISC`, `HOLE_RADIUS`, `SAFE_LINE`, `STATION_DISTANCE`, the three activities
- `src/worlds/blackhole/pack/layout.ts`: where everything stands, `pullAt`, `PULL`, `outsideRate`, `INSIDE_RATE`
- `src/worlds/blackhole/pack/hole.ts`, `src/worlds/blackhole/pack/tide.ts`, `src/contract/lean.ts`, `src/core/lean.ts`: the pull, the tide, the lean
- `src/worlds/blackhole/pack/lens.ts`, `src/worlds/blackhole/pack/lens/`, `src/worlds/blackhole/pack/disc.ts`: the lens and the disc it bends
- `src/world/wormhole.ts`, `src/contract/wormhole.ts`: the far mouth
- `src/worlds/blackhole/pack/dive.ts`, `src/worlds/blackhole/pack/dock.ts` and `dock/`, `src/worlds/blackhole/pack/orbit.ts` and `orbit/`: the three activities
- `src/worlds/blackhole/pack/fall/plan.ts` and the rest of `src/worlds/blackhole/pack/fall/`: the fall
- `src/worlds/blackhole/pack/tesseract.ts` and `src/worlds/blackhole/pack/tesseract/`: the tesseract
- `src/worlds/blackhole/pack/port.ts`, `src/worlds/blackhole/pack/finale.ts`, `src/core/passport.ts`: the Now page and the finale
