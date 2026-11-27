/**
 * Mature Open-Source Game AI Stack for Bay Area Life 2.0 (`#world2`):
 *   1. `yuka` (Mugen87/yuka): Autonomous Vehicle Steering (`ArriveBehavior`, `SeparationBehavior`,
 *      `ObstacleAvoidanceBehavior`) so police cruisers never overlap and steer smoothly around obstacles.
 *   2. `mistreevous`: Declarative Behavior Trees (MDSL) governing Police Tactical AI & Three-Tier NPC AI.
 *   3. AI-Town / Smallville-inspired `SocialMemoryStream`: Recency x Importance x SpatialRelevance
 *      neighborhood memory so citizens remember gunfights, explosions & heroic arrests.
 */
import * as YUKA from "yuka";
import { BehaviourTree, State } from "mistreevous";

// =============================================================================
// 1. YUKA Autonomous Vehicle Steering Manager (Police Cruisers & Escort AI)
// =============================================================================
export interface YukaPursuitAgent {
  vehicle: YUKA.Vehicle;
  arrive: YUKA.ArriveBehavior;
  separation: YUKA.SeparationBehavior;
  obstacleAvoid: YUKA.ObstacleAvoidanceBehavior;
}

export class YukaPoliceSteeringWorld {
  readonly manager = new YUKA.EntityManager();
  readonly obstacles: YUKA.GameEntity[] = [];
  readonly agents = new Map<string, YukaPursuitAgent>();

  syncObstacles(circles: ReadonlyArray<{ x: number; z: number; radius: number }>): void {
    for (const obs of this.obstacles) this.manager.remove(obs);
    this.obstacles.length = 0;
    for (const c of circles) {
      const e = new YUKA.GameEntity();
      e.position.set(c.x, 0, c.z);
      e.boundingRadius = Math.max(1.5, c.radius);
      this.manager.add(e);
      this.obstacles.push(e);
    }
    for (const agent of this.agents.values()) {
      agent.obstacleAvoid.obstacles = this.obstacles;
    }
  }

  registerAgent(id: string, x: number, z: number, maxSpeed = 14.5): YukaPursuitAgent {
    const existing = this.agents.get(id);
    if (existing) return existing;

    const vehicle = new YUKA.Vehicle();
    vehicle.position.set(x, 0, z);
    vehicle.maxSpeed = maxSpeed;
    vehicle.maxForce = 24;
    vehicle.mass = 1.4;
    vehicle.boundingRadius = 2.6;
    vehicle.neighborhoodRadius = 11;
    vehicle.updateNeighborhood = true;

    const arrive = new YUKA.ArriveBehavior(new YUKA.Vector3(x, 0, z), 2.8, 1.2);
    arrive.weight = 1.0;

    const separation = new YUKA.SeparationBehavior();
    separation.weight = 2.4;

    const obstacleAvoid = new YUKA.ObstacleAvoidanceBehavior(this.obstacles);
    obstacleAvoid.dBoxMinLength = 5.5;
    obstacleAvoid.brakingWeight = 0.25;
    obstacleAvoid.weight = 1.8;

    vehicle.steering.add(arrive);
    vehicle.steering.add(separation);
    vehicle.steering.add(obstacleAvoid);

    this.manager.add(vehicle);
    const entry: YukaPursuitAgent = { vehicle, arrive, separation, obstacleAvoid };
    this.agents.set(id, entry);
    return entry;
  }

  unregisterAgent(id: string): void {
    const entry = this.agents.get(id);
    if (!entry) return;
    this.manager.remove(entry.vehicle);
    this.agents.delete(id);
  }

  step(
    dt: number,
    target: { x: number; z: number },
  ): void {
    for (const agent of this.agents.values()) {
      agent.arrive.target.set(target.x, 0, target.z);
    }
    this.manager.update(Math.min(0.05, dt));
  }

  dispose(): void {
    for (const id of [...this.agents.keys()]) this.unregisterAgent(id);
    for (const obs of this.obstacles) this.manager.remove(obs);
    this.obstacles.length = 0;
  }
}

// =============================================================================
// 2. Mistreevous Behavior Tree for Police Tactical Decision Making
// =============================================================================
export type PoliceDecision = "fire" | "arrest" | "pursue" | "idle";

export interface PoliceBtContext {
  wantedStars: number;
  distToPlayer: number;
  playerInCoverOrIndoors: boolean;
  blockedByFenceSec: number;
  fireReady: boolean;
  decision: PoliceDecision;
}

const POLICE_BT_MDSL = `root {
  selector {
    sequence {
      condition [shouldReturnFire]
      action [decideFire]
    }
    sequence {
      condition [shouldExitAndArrest]
      action [decideArrest]
    }
    sequence {
      condition [hasActiveTarget]
      action [decidePursue]
    }
    action [decideIdle]
  }
}`;

export function createPoliceBehaviorTree(ctx: PoliceBtContext): BehaviourTree {
  const agent = {
    shouldReturnFire: () =>
      !ctx.playerInCoverOrIndoors && ctx.wantedStars >= 2 && ctx.distToPlayer < 34 && ctx.fireReady,
    shouldExitAndArrest: () =>
      !ctx.playerInCoverOrIndoors &&
      ctx.wantedStars >= 1 &&
      (ctx.distToPlayer < 9.5 || (ctx.distToPlayer < 22 && ctx.blockedByFenceSec >= 0.85)),
    hasActiveTarget: () => ctx.wantedStars >= 1,
    decideFire: () => {
      ctx.decision = "fire";
      return State.SUCCEEDED;
    },
    decideArrest: () => {
      ctx.decision = "arrest";
      return State.SUCCEEDED;
    },
    decidePursue: () => {
      ctx.decision = "pursue";
      return State.SUCCEEDED;
    },
    decideIdle: () => {
      ctx.decision = "idle";
      return State.SUCCEEDED;
    },
  };
  return new BehaviourTree(POLICE_BT_MDSL, agent);
}

// =============================================================================
// 3. AI-Town / Smallville-Inspired Social Memory Stream (Recency x Importance x Proximity)
// =============================================================================
export interface StreetMemoryRecord {
  id: number;
  kind: "gunshot" | "explosion" | "aim_threat" | "melee_hit" | "police_resist" | "heroic";
  summary: string;
  x: number;
  z: number;
  importance: number; // 1..10
  createdAt: number;
}

export class SocialMemoryStream {
  private readonly records: StreetMemoryRecord[] = [];
  private nextId = 1;
  private readonly maxRecords = 48;

  remember(
    kind: StreetMemoryRecord["kind"],
    summary: string,
    pos: { x: number; z: number },
    importance: number,
  ): StreetMemoryRecord {
    const rec: StreetMemoryRecord = {
      id: this.nextId++,
      kind,
      summary,
      x: pos.x,
      z: pos.z,
      importance: Math.max(1, Math.min(10, importance)),
      createdAt: Date.now(),
    };
    this.records.push(rec);
    if (this.records.length > this.maxRecords) this.records.shift();
    return rec;
  }

  /** Retrieve top relevant neighborhood memories scored by Recency x Importance x SpatialProximity. */
  recallNear(pos: { x: number; z: number }, limit = 3): StreetMemoryRecord[] {
    const now = Date.now();
    return [...this.records]
      .map((r) => {
        const ageMin = Math.max(0, (now - r.createdAt) / 60_000);
        const recency = Math.exp(-ageMin * 0.18);
        const dist = Math.hypot(r.x - pos.x, r.z - pos.z);
        const proximity = Math.exp(-dist / 120);
        const score = recency * (r.importance / 10) * (0.35 + 0.65 * proximity);
        return { r, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((x) => x.r);
  }

  clear(): void {
    this.records.length = 0;
  }
}
