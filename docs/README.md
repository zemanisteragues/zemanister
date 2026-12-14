# Documentation

This folder documents the project from the code: how it is made, what data it holds, how data
moves through it and how it behaves over time. The project is called **Zemanister**. It is a
drivable 3D portfolio that runs in the browser (Vite, TypeScript, three.js, Rapier), with
everything on screen and every sound made in code.

It began under the name "Outpost". Three environment variables still carry that name
(`OUTPOST_PORT`, `OUTPOST_TEST`, `OUTPOST_HOSTS`, read by `vite.config.ts`), and "the outpost"
in comments and in the site's text means the base on the Moon, not the project. Values a
visitor's browser saved under the old `outpost.` names are moved to `zemanister.` names on the
next visit (`src/core/migrate.ts`).

There is no server and no database. Where a document says "entity" or "data store" it means a
TypeScript type, constant data in the code, or a value kept in the visitor's browser.

## Where to start

| If you want to | Read |
| --- | --- |
| Understand how the whole thing is put together | [architecture.md](architecture.md) |
| See what kinds of thing exist and how they refer to each other (the ER diagrams) | [data-model.md](data-model.md) |
| See where data comes from and where it goes (the DFDs) | [data-flow.md](data-flow.md) |
| Follow what happens over time: start-up, a frame, a trip by ship, the rover's own flight, an activity, the black hole | [flows.md](flows.md) |
| Look up one of the thirteen worlds | [worlds.md](worlds.md) |
| Run, test or change the project | [development.md](development.md) |
| Take over the work as an agent or a new engineer | [AGENT-NOTES.md](AGENT-NOTES.md) |

## The documents

| File | What it holds | Diagrams |
| --- | --- | --- |
| [architecture.md](architecture.md) | The stack, the folders, start-up, the game context and its systems, the contracts, worlds and their packs, streaming, rendering (the shared uniform that bends, leans and rolls the picture), physics and the rover, camera and the view from the seat, input, audio and the generated score, the interface, travel between the worlds, and the rules the code keeps everywhere | 11 |
| [data-model.md](data-model.md) | ER diagrams with a table per entity: the content model, the world model, the runtime model, everything saved in the browser, the URL as input, and the catalogue of every event | 19 |
| [data-flow.md](data-flow.md) | Data flow diagrams: the context diagram, level 1, and a level 2 diagram with a table of flows for each main process (start-up, the frame, world loading and streaming, interactions, a trip by ship, the rover's own flight, activities and ghosts, the passport and liveries, the tour, the checklist, planting, meteors, audio and the score, the shared shader uniform, quality) | 26 |
| [flows.md](flows.md) | Sequence diagrams and state machines: start-up, the main loop, driving, places and interactions, world arrival, a trip by ship leg by leg, the rover's own flight, the quick trip, the wormhole, activities, leaving the ground, the black hole, the Wheel, the passport, photo mode, the seat, the companion, the college link, settings | 29 |
| [worlds.md](worlds.md) | A table of all thirteen worlds and a section for each: places, ground and edge, activities, what lives there, what stands in its sky and on its pad, the systems its pack installs, and what to know before touching it | 9 |
| [development.md](development.md) | Commands, URL parameters, the debug API, the check scripts, the checks the game runs on itself, recipes for the common changes, conventions, and known limits | 8 |
| [AGENT-NOTES.md](AGENT-NOTES.md) | A short hand-over: the model in one page, the owner's rules, how to check work, where things are, the state of the project and the mistakes already made once | none |

## How these documents were made, and how to keep them true

- Every statement was read from the code, and each file was then checked against the code a
  second time by a separate reader who corrected it in place. Paths are written from the
  repository root and identifiers are spelled as the code spells them, so a search for any name
  in these files should find it in `src/`.
- All 102 diagrams are Mermaid and render on GitHub. They were run through the Mermaid parser
  and renderer (version 11) with no failures.
- Tuning numbers are named by their constant and file instead of being quoted, because they
  change often. If you need a value, open the file.
- Nothing personal about the owner is copied here. The owner's text lives only in
  `src/content.ts`; these documents describe its shape.
- No maker, vehicle or network of the real world is named in this folder: the two ships are
  "the Moon lander" and "the Mars ship". A check script searches this folder for such names.
- When the code changes, change the document that describes it in the same piece of work. A
  renamed identifier is the most common way for these files to go stale: search this folder for
  the old name.
