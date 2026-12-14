import * as THREE from 'three';

interface ParticleSlot {
  active: boolean;
  age: number;
  duration: number;
  start: THREE.Vector3;
  ctrl: THREE.Vector3;
  end: THREE.Vector3;
  color: THREE.Color;
  scale: number;
}

const POOL_SIZE = 180;

export class ParticleStreamSystem {
  public readonly mesh: THREE.InstancedMesh;
  private pool: ParticleSlot[] = [];
  private cursor = 0;
  private dummy = new THREE.Object3D();
  private tmpPos = new THREE.Vector3();
  private geo: THREE.BufferGeometry;
  private mat: THREE.MeshBasicMaterial;

  constructor() {
    this.geo = new THREE.OctahedronGeometry(0.065, 0);
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, POOL_SIZE);
    this.mesh.frustumCulled = false;

    const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
    const white = new THREE.Color(0xffffff);

    for (let i = 0; i < POOL_SIZE; i++) {
      this.pool.push({
        active: false,
        age: 0,
        duration: 1,
        start: new THREE.Vector3(),
        ctrl: new THREE.Vector3(),
        end: new THREE.Vector3(),
        color: new THREE.Color(0xffffff),
        scale: 1,
      });
      this.mesh.setMatrixAt(i, zeroMatrix);
      this.mesh.setColorAt(i, white);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public emitStream(
    from: THREE.Vector3,
    to: THREE.Vector3,
    hexColor: string,
    count = 24,
  ): void {
    const color = new THREE.Color(hexColor);
    for (let i = 0; i < count; i++) {
      const slot = this.pool[this.cursor];
      this.cursor = (this.cursor + 1) % POOL_SIZE;

      slot.active = true;
      slot.age = -i * 0.018; // staggered departure for a flowing stream
      slot.duration = 0.72 + Math.random() * 0.28;
      slot.start.copy(from).add(
        new THREE.Vector3(
          (Math.random() - 0.5) * 0.35,
          Math.random() * 0.25,
          (Math.random() - 0.5) * 0.35,
        ),
      );
      slot.end.copy(to);
      // Graceful upward arc midpoint
      slot.ctrl
        .copy(from)
        .lerp(to, 0.45)
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 1.1,
            1.6 + Math.random() * 1.1,
            (Math.random() - 0.5) * 1.1,
          ),
        );
      slot.color.copy(color);
      slot.scale = 0.7 + Math.random() * 0.8;
    }
  }

  public update(dt: number): boolean {
    let anyActive = false;
    let dirtyMatrix = false;
    let dirtyColor = false;

    for (let i = 0; i < POOL_SIZE; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age < 0) {
        anyActive = true;
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        dirtyMatrix = true;
        continue;
      }

      if (p.age >= p.duration) {
        p.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        dirtyMatrix = true;
        continue;
      }

      anyActive = true;
      const t = p.age / p.duration;
      const inv = 1 - t;
      // Quadratic Bezier curve interpolation
      this.tmpPos.set(
        inv * inv * p.start.x + 2 * inv * t * p.ctrl.x + t * t * p.end.x,
        inv * inv * p.start.y + 2 * inv * t * p.ctrl.y + t * t * p.end.y,
        inv * inv * p.start.z + 2 * inv * t * p.ctrl.z + t * t * p.end.z,
      );

      const envelope = Math.sin(t * Math.PI);
      this.dummy.position.copy(this.tmpPos);
      this.dummy.rotation.set(p.age * 4, p.age * 3, 0);
      this.dummy.scale.setScalar(p.scale * (0.35 + envelope * 0.95));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, p.color);
      dirtyMatrix = true;
      dirtyColor = true;
    }

    if (dirtyMatrix) this.mesh.instanceMatrix.needsUpdate = true;
    if (dirtyColor && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    return anyActive;
  }

  public dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
