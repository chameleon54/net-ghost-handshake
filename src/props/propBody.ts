import { Box3, Matrix4, Quaternion, Vector3 } from 'three';

// Where a prop is and how it is turned, for drawing it and for the hit tests (5.5e). Since 5.5e Part 2 the physics world
// (`PhysicsWorld`, Rapier) moves the prop; this is the game's own copy of its pose, read back after each physics update.
// No drawing and no physics here.
export class PropBody {
  /** The middle of the prop's box, in the world. */
  readonly centre = new Vector3();
  readonly turn = new Quaternion();
  /** Half the box's size along the model's own axes, in metres: the physics shape's size. */
  readonly half = new Vector3();

  /** Moves the model's middle (its own units) to its origin, and its metres per unit: for the matrix it is drawn with. */
  private readonly toMiddle = new Matrix4();
  private readonly scaleVector = new Vector3();

  /** `bounds` is the model's own box (its units), `scale` metres per unit. */
  constructor(bounds: Box3, scale: number) {
    bounds.getSize(this.half).multiplyScalar(scale / 2);
    const middle = bounds.getCenter(new Vector3());
    this.toMiddle.makeTranslation(-middle.x, -middle.y, -middle.z);
    this.scaleVector.setScalar(scale);
  }

  /** The matrix its model is drawn with: the model's middle at the centre, turned and scaled. */
  matrix(out: Matrix4): Matrix4 {
    return out.compose(this.centre, this.turn, this.scaleVector).multiply(this.toMiddle);
  }
}
