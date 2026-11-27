declare module "yuka" {
  export class Vector3 {
    x: number;
    y: number;
    z: number;
    constructor(x?: number, y?: number, z?: number);
    set(x: number, y: number, z: number): this;
  }
  export class SteeringBehavior {
    weight: number;
  }
  export class ArriveBehavior extends SteeringBehavior {
    target: Vector3;
    constructor(target?: Vector3, deceleration?: number, tolerance?: number);
  }
  export class SeparationBehavior extends SteeringBehavior {
    constructor();
  }
  export class ObstacleAvoidanceBehavior extends SteeringBehavior {
    obstacles: GameEntity[];
    dBoxMinLength: number;
    brakingWeight: number;
    constructor(obstacles?: GameEntity[]);
  }
  export class SteeringManager {
    add(behavior: SteeringBehavior): this;
  }
  export class GameEntity {
    position: Vector3;
    boundingRadius: number;
    neighborhoodRadius: number;
    updateNeighborhood: boolean;
  }
  export class Vehicle extends GameEntity {
    velocity: Vector3;
    maxSpeed: number;
    maxForce: number;
    mass: number;
    steering: SteeringManager;
  }
  export class EntityManager {
    add(entity: GameEntity): this;
    remove(entity: GameEntity): this;
    update(delta: number): this;
  }
}
