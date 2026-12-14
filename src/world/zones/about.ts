/**
 * OBSERVATORY: who the owner is.
 *
 * A quiet mound with an observatory on it, laid out like an orrery. You come in by the east
 * road between two name totems and stop at the foot of the stairs, where the bio station is:
 * a pad, and above the wall a hologram with name, role and tagline. From there the career
 * timeline rides the orbit clockwise round the mound, oldest first, one ringed globe and sign
 * per chapter. The orbit ends at the viewing deck in the north-west, which faces the home
 * planet the dome's telescope is tracking: that is where "currently" lives.
 *
 * Nearly everything static is merged into four meshes (see about/sculpt.ts), and every sign
 * shares one texture (about/atlas.ts). The three lamp posts are part of those meshes too, and
 * are cut out of them when the rover knocks one down (about/dressing.ts).
 */
import * as THREE from 'three';
import { PALETTE } from '../../config';
import { createPropSet, makeHoloScreen } from '../props';
import type { CardData, GameContext, System } from '../../types';
import { TextAtlas } from './about/atlas';
import { DECK_SIGN_PX, TOTEM_PX, buildDeck, buildEntrance, buildGarden, buildHome, buildOrbit, buildSurroundings } from './about/dressing';
import { C, HILL, MOUND, ORBIT, TAU, headingOf, polar, type Site } from './about/layout';
import { buildObservatory } from './about/observatory';
import { StaticBatch, bakePlate, createPlaceMaterials, singlePassLights } from './about/sculpt';
import { MARKER_CLEARANCE, READ_ON, SIGN_PX, buildTimeline, chronological } from './about/timeline';

/** Where the hologram's projector stands on the mound wall, and the way the image faces. */
const HOLO = { radius: MOUND.wall - 0.5, deg: -31, faceDeg: -11, width: 5.6, height: 3.15 } as const;
/** Characters of upper-case mono kicker that fit across the hologram at its size. */
const HOLO_KICKER_CHARS = 42;

export function createAboutZone(ctx: GameContext): System {
  const { owner, experience, contact } = ctx.content;
  const detail = ctx.quality.settings.detail;
  const props = createPropSet(ctx, 'about');
  const materials = createPlaceMaterials();
  const group = new THREE.Group();
  group.name = 'about-static';
  ctx.scene.add(group);
  const batch = new StaticBatch(ctx, group);
  const site: Site = {
    ctx,
    batch,
    y: ctx.terrain.heightAt(HILL.x, HILL.z),
    rich: detail >= 0.6,
    full: detail >= 0.9,
  };

  const entries = chronological(experience);
  const atlas = new TextAtlas(
    1024,
    Math.ceil(entries.length / 2) * SIGN_PX.h + TOTEM_PX.h + DECK_SIGN_PX.h,
    PALETTE.uiBg,
  );

  const observatory = buildObservatory(site, materials);
  buildEntrance(site, atlas);
  const garden = buildGarden(site, materials);
  buildHome(site, props);
  buildSurroundings(site, props);

  // A card here already shows all it has to say, so its action leads on to the written
  // portfolio, as the story pads at the lake and the gym do.
  const openPage = (): void => ctx.events.emit('ui:page');

  /* ------------------------------------------------------------ bio station */
  const [bioX, bioZ] = polar(ORBIT, 0);
  const bio: CardData = {
    kicker: owner.role,
    title: owner.name,
    body: owner.bio.join(' '),
    facts: [
      { label: 'Based', value: owner.location },
      { label: 'Status', value: owner.status },
    ],
    accent: C.violet,
  };
  // The hologram's projector sits on top of the mound wall beside the stairs, clear of the
  // orbit. It has no pier of its own and no collider: a flat-topped pedestal there was one
  // more thing a hopping rover could come down on and stay on, and nothing reaches it by road.
  const [holoX, holoZ] = polar(HOLO.radius, HOLO.deg);
  const holoY = MOUND.wallHeight + 0.08;
  const [faceX, faceZ] = polar(1, HOLO.faceDeg);
  // The panel's kicker is one line and is cut with an ellipsis when it does not fit, which a
  // two-job role does not. A long role goes into the body instead, where it wraps.
  const roleFits = owner.role.length <= HOLO_KICKER_CHARS;
  const screen = props.place(
    makeHoloScreen({
      card: {
        kicker: roleFits ? owner.role : undefined,
        title: owner.name,
        body: roleFits ? owner.tagline : `${owner.role}\n${owner.tagline}`,
        accent: C.violet,
      },
      width: HOLO.width,
      height: HOLO.height,
      elevation: 1.18,
      color: C.violet,
    }),
    { x: holoX, z: holoZ, y: holoY, heading: headingOf(faceX - HILL.x, faceZ - HILL.z) },
    { collide: false },
  );
  singlePassLights(screen.object);
  const bioPad = props.beacon(
    {
      id: 'about-bio',
      position: new THREE.Vector3(bioX, site.y, bioZ),
      radius: 3.2,
      prompt: READ_ON,
      card: bio,
      onFocus: () => screen.setActive(true),
      onBlur: () => screen.setActive(false),
      onActivate: openPage,
    },
    { radius: 1.8, color: C.violet },
  );
  singlePassLights(bioPad.object);
  bakePlate(batch, bioPad.object);

  /* --------------------------------------------------------------- timeline */
  const markers = buildTimeline(site, props, atlas, entries, openPage);

  /* -------------------------------------------------------------- currently */
  const deck = buildDeck(site, atlas);
  const hello = contact[0];
  const now: CardData = {
    kicker: 'Currently',
    title: owner.status,
    facts: [{ label: 'Based', value: owner.location }],
    links: hello ? [{ label: `${hello.label} · ${hello.handle}`, href: hello.href }] : undefined,
    accent: C.violet,
  };
  const nowPad = props.beacon(
    {
      id: 'about-now',
      position: new THREE.Vector3(deck.x, site.y, deck.z),
      radius: 2.6,
      prompt: hello ? 'Get in touch' : READ_ON,
      card: now,
      href: hello?.href,
      onActivate: hello ? undefined : openPage,
    },
    { radius: 1.3, color: C.violet },
  );
  nowPad.object.position.y += deck.lift + 0.004;
  singlePassLights(nowPad.object);
  bakePlate(batch, nowPad.object);

  buildOrbit(site, [
    { x: bioX, z: bioZ, radius: 2.05 },
    ...markers.map((marker) => ({ x: marker.x, z: marker.z, radius: MARKER_CLEARANCE })),
  ]);

  batch.finish(materials);
  const signs = atlas.build();
  group.add(signs.mesh);
  // For tests and the console: `scene.getObjectByName('about-static').userData.breakables`.
  group.userData.breakables = batch.fragile;

  const still = ctx.reducedMotion;
  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
      observatory.update(elapsed);
      if (!still) garden.cups.rotation.y = (garden.cups.rotation.y - dt * 1.4) % TAU;
    },
    dispose() {
      props.dispose();
      observatory.dispose();
      garden.dispose();
      signs.dispose();
      delete group.userData.breakables;
      batch.dispose();
      materials.dispose();
      group.removeFromParent();
    },
  };
}
