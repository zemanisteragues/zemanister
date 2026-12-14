/**
 * How the rover drives on a world, as data. Replaces the rover's own WORLD_FEEL table.
 *
 * OWNER: the rover subsystem (src/vehicle) owns this type and the moon's and Mars's values.
 * Gravity itself is `WorldDef.gravity`; the springs follow it by themselves (the rover sags and
 * rides the same on every world). The rover is proven from -3.5 (Pluto) to -22 (Jupiter).
 *
 * What a world CANNOT say here, a pack says in code: a wind or a pull is `ctx.rover.addPush`,
 * a patch of ice or a grip mat is `ctx.rover.setGrip`.
 */
export interface WorldFeel {
  /** Height of a hop, metres. */
  hopApex: number;
  /**
   * Traction budget of a tyre relative to its load. The load itself grows with gravity, so the
   * grip in m/s² is `slip` times the gravity. That holds sideways; along the heading (drive
   * and brakes) the tyres carry more (measured: 7.6 m/s² braking against 4.5 sideways). Not
   * below 0.8 on a world with ramps.
   */
  slip: number;
  /** The same for the rear tyres while the handbrake is held: low enough for the tail to step out. */
  handbrakeSlip: number;
  /** Lateral acceleration the steering may ask for, m/s². */
  lateralAccel: number;
  /** Drive acceleration, and with boost, m/s². */
  accel: number;
  boostAccel: number;

  /** Top speed and top speed on boost, m/s. Default: the rover's own (14 and 22). */
  topSpeed?: number;
  boostSpeed?: number;
  /** Deceleration of the service brakes, m/s². Default: the rover's own (9.5). */
  brake?: number;
  /**
   * Share of a slope's pull the engine adds on a climb, 0 … 1: heavy worlds stay climbable
   * while the flat still feels like the moon's rover. Default 0.
   */
  hillAssist?: number;
  /** Cap on the fall speed, m/s: thick air (Venus). Default none. */
  sink?: number;
  /** How far the rover can be steered in the air, 0 … 1. Default 0. */
  airSteer?: number;
  /** Multiplier on how quickly the boost reserve refills. Default 1. */
  boostRefill?: number;
}
