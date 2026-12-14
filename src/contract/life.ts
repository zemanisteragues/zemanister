/**
 * The life of a world, as data: who lives there, what grows there, and where their small
 * settlement stands. Every world looks inhabited (the moon and Mars included).
 *
 * OWNER: the kit (the shared beings and the plant scatter under src/world) owns this type; a
 * world's pack turns it into meshes with that kit. The designs themselves are code. What is
 * data is what other code must agree on before a pack exists: the names (the page view, a
 * card) and the ground the settlement takes, so the world's roads, landforms and activity
 * course keep off it and it keeps off them.
 *
 * RULES (decision 11): original designs only, friendly, low-poly. Beings are ambient: they go
 * about their day, notice the rover, step aside and are never run over; about 10 to 20 a
 * world, thinned at low quality. Plants are instanced; big trunks are solid, small plants bend
 * or snap.
 *
 * WHERE. The life of a world is fenced by `makeFence(ctx, world)` (src/world/life/fence.ts),
 * from the world's data and its built ground: no plant and no being beyond the world's
 * `radius`, on a zone's disc, on a road, within ROCKET.apron of the pad, on a `clear` strip
 * or on the `settlement` disc (which only the settlement's own things may use), none where
 * `terrain.surfaceAt` answers 'void' or 'lava' or where a liquid stands over the ground (a body of `ctx.water.bodies` whose
 * level is above the ground, swimmable or not: `levelAt` does not answer for lava), and
 * none on ground steeper than the fence's limit (0.65 rise over run by default). A pack adds
 * what the data does not say (discs, strips, a distance function for ground its own rocks or
 * finds have claimed) to its fence BEFORE it registers its life layers, and pours its water
 * before that. So an activity's course is kept bare by declaring it in `WorldDef.clear`, and
 * a world's builder who moves a road or a place moves the fence with it. Margins are honoured
 * up to 16 m (10 m against void, water, lava and steep ground). On a world of decks, where
 * every floor is a zone's disc, a road's strip or a shape, the scatter fills only the shapes;
 * planters and beings along a pier or round a yard are stood by the pack as spots, at the
 * edges, off the driving line: spots are the pack's word and are not fenced.
 */
export interface WorldLifeDef {
  /** The world's own beings: what they are called, and one line on them. */
  people: { name: string; about: string };
  /** Its plants, by species: name and one line. */
  plants: readonly { name: string; about: string }[];
  /**
   * The disc of free ground their settlement stands on: inside the world's radius, clear of
   * every zone disc, road, pad and `clear` strip. Absent until the world's builder has found
   * the ground for it.
   */
  settlement?: { center: readonly [number, number]; radius: number };
}
