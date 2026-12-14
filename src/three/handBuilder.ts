import * as THREE from 'three';
import { HandModelId } from '../game/types';

export class HandAvatar3D {
  public readonly root = new THREE.Group();
  private pivot = new THREE.Group();
  private indexFingerPivot = new THREE.Group();
  private currentModel: HandModelId = 'claw';
  private disposables: { dispose: () => void }[] = [];

  private targetPos = new THREE.Vector3(0, 0.96, 0);
  private tapTimer = 0;
  private tapDuration = 0.28;
  private isHoveringCube = false;

  constructor(initialModel: HandModelId, accentHex: number) {
    this.root.add(this.pivot);
    this.buildModel(initialModel, accentHex);
  }

  public setModel(model: HandModelId, accentHex: number): void {
    if (this.currentModel === model) return;
    this.buildModel(model, accentHex);
  }

  public setTargetPosition(x: number, z: number, hoveringCube: boolean): void {
    this.targetPos.set(x, hoveringCube ? 0.95 : 1.04, z);
    this.isHoveringCube = hoveringCube;
  }

  public triggerTap(x: number, z: number): void {
    this.targetPos.set(x, 0.94, z);
    this.tapTimer = this.tapDuration;
  }

  public update(dt: number, elapsed: number, visible: boolean): void {
    this.root.visible = visible;
    if (!visible) return;

    this.root.position.x = THREE.MathUtils.damp(this.root.position.x, this.targetPos.x, 16, dt);
    this.root.position.z = THREE.MathUtils.damp(this.root.position.z, this.targetPos.z, 16, dt);
    const hoverBob = Math.sin(elapsed * 2.6) * 0.025;
    this.root.position.y = THREE.MathUtils.damp(
      this.root.position.y,
      this.targetPos.y + hoverBob,
      14,
      dt,
    );

    if (this.tapTimer > 0) {
      this.tapTimer = Math.max(0, this.tapTimer - dt);
      const t = 1 - this.tapTimer / this.tapDuration;
      const strike = Math.sin(t * Math.PI);
      this.pivot.position.y = -strike * 0.28;
      this.pivot.rotation.x = strike * 0.22;
      this.indexFingerPivot.rotation.x = strike * 0.3;
    } else {
      this.pivot.position.y = THREE.MathUtils.damp(this.pivot.position.y, 0, 14, dt);
      this.pivot.rotation.x = THREE.MathUtils.damp(
        this.pivot.rotation.x,
        this.isHoveringCube ? 0.08 : 0,
        12,
        dt,
      );
      this.indexFingerPivot.rotation.x = THREE.MathUtils.damp(
        this.indexFingerPivot.rotation.x,
        0,
        12,
        dt,
      );
    }
  }

  private clearGeometry(): void {
    while (this.pivot.children.length > 0) {
      this.pivot.remove(this.pivot.children[0]);
    }
    this.indexFingerPivot = new THREE.Group();
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
  }

  /**
   * Builds a compact, clearly legible 3D hand angled toward the viewer (+Z -> -Z)
   * so fingers, palm, and wrist read cleanly from the elevated camera while the
   * index fingertip points accurately at local (0, -0.35, 0) over the target cube.
   */
  private buildModel(model: HandModelId, accentHex: number): void {
    this.clearGeometry();
    this.currentModel = model;

    // Angle hand diagonally from front-right (+Z, +X) toward target so fingers read clearly
    this.pivot.scale.setScalar(1.32);
    this.pivot.rotation.set(0, -0.28, 0);

    if (model === 'claw') {
      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x262e3f,
        roughness: 0.34,
        metalness: 0.72,
      });
      const clawTipMat = new THREE.MeshStandardMaterial({
        color: accentHex,
        roughness: 0.18,
        metalness: 0.85,
        emissive: accentHex,
        emissiveIntensity: 0.42,
      });
      this.disposables.push(bodyMat, clawTipMat);

      // Extended angled forearm cuff reaching back along +Z
      const cuffGeo = new THREE.CylinderGeometry(0.085, 0.105, 0.28, 8);
      const cuff = new THREE.Mesh(cuffGeo, bodyMat);
      cuff.position.set(0.04, 0.16, 0.36);
      cuff.rotation.x = 1.28;
      this.pivot.add(cuff);

      // Sculpted armored palm
      const palmGeo = new THREE.BoxGeometry(0.24, 0.065, 0.24);
      const palm = new THREE.Mesh(palmGeo, bodyMat);
      palm.position.set(0.02, 0.06, 0.16);
      palm.rotation.x = 0.28;
      this.pivot.add(palm);

      // Extended pointing index finger ending at (0, -0.28, 0)
      this.indexFingerPivot.position.set(-0.04, 0.04, 0.04);
      const idxGeo = new THREE.CylinderGeometry(0.024, 0.03, 0.22, 6);
      const idx = new THREE.Mesh(idxGeo, bodyMat);
      idx.position.set(0.02, -0.07, -0.03);
      idx.rotation.x = 0.55;
      this.indexFingerPivot.add(idx);

      const clawGeo = new THREE.ConeGeometry(0.026, 0.16, 6);
      const claw = new THREE.Mesh(clawGeo, clawTipMat);
      claw.position.set(0.035, -0.22, -0.05);
      claw.rotation.x = Math.PI - 0.18;
      this.indexFingerPivot.add(claw);
      this.pivot.add(this.indexFingerPivot);

      // Three splayed curved talons + thumb for unmistakable claw silhouette
      const segGeo = new THREE.CylinderGeometry(0.02, 0.026, 0.16, 6);
      const tipGeo = new THREE.ConeGeometry(0.022, 0.12, 6);
      this.disposables.push(cuffGeo, palmGeo, idxGeo, clawGeo, segGeo, tipGeo);

      [
        { x: 0.04, z: 0.05, s: 0.96, rz: -0.08 },
        { x: 0.1, z: 0.08, s: 0.88, rz: -0.18 },
        { x: 0.15, z: 0.12, s: 0.76, rz: -0.28 },
      ].forEach((f) => {
        const seg = new THREE.Mesh(segGeo, bodyMat);
        seg.position.set(f.x, -0.01, f.z);
        seg.rotation.set(0.95, 0, f.rz);
        seg.scale.setScalar(f.s);
        this.pivot.add(seg);

        const tip = new THREE.Mesh(tipGeo, clawTipMat);
        tip.position.set(f.x + 0.01, -0.1, f.z + 0.04);
        tip.rotation.set(2.35, 0, f.rz);
        tip.scale.setScalar(f.s);
        this.pivot.add(tip);
      });

      const thumb = new THREE.Mesh(segGeo, bodyMat);
      thumb.position.set(-0.14, 0.01, 0.14);
      thumb.rotation.set(0.75, 0, -0.7);
      this.pivot.add(thumb);

      const thumbTip = new THREE.Mesh(tipGeo, clawTipMat);
      thumbTip.position.set(-0.2, -0.05, 0.12);
      thumbTip.rotation.set(1.9, 0, -0.7);
      this.pivot.add(thumbTip);
      return;
    }

    if (model === 'skeleton') {
      const boneMat = new THREE.MeshStandardMaterial({
        color: 0xede5d6,
        roughness: 0.48,
        metalness: 0.05,
        emissive: 0x3b352a,
        emissiveIntensity: 0.25,
      });
      const jointMat = new THREE.MeshStandardMaterial({
        color: accentHex,
        roughness: 0.3,
        metalness: 0.35,
        emissive: accentHex,
        emissiveIntensity: 0.38,
      });
      this.disposables.push(boneMat, jointMat);

      const wristGeo = new THREE.BoxGeometry(0.18, 0.06, 0.14);
      const wrist = new THREE.Mesh(wristGeo, boneMat);
      wrist.position.set(0.02, 0.12, 0.31);
      wrist.rotation.x = 0.45;
      this.pivot.add(wrist);

      const metaGeo = new THREE.CylinderGeometry(0.015, 0.019, 0.22, 6);
      const knuckleGeo = new THREE.SphereGeometry(0.025, 8, 6);
      const phalanxGeo = new THREE.CylinderGeometry(0.014, 0.016, 0.14, 6);
      const tipPhalanxGeo = new THREE.ConeGeometry(0.016, 0.11, 6);
      this.disposables.push(wristGeo, metaGeo, knuckleGeo, phalanxGeo, tipPhalanxGeo);

      [-0.06, -0.005, 0.05, 0.105].forEach((x, idx) => {
        const meta = new THREE.Mesh(metaGeo, boneMat);
        meta.position.set(x, 0.06, 0.16);
        meta.rotation.x = 1.24;
        this.pivot.add(meta);

        const knuckle = new THREE.Mesh(knuckleGeo, jointMat);
        knuckle.position.set(x, 0.02, 0.05);
        this.pivot.add(knuckle);

        if (idx === 0) {
          this.indexFingerPivot.position.set(x, 0.02, 0.05);
          const p1 = new THREE.Mesh(phalanxGeo, boneMat);
          p1.position.set(0.03, -0.06, -0.03);
          p1.rotation.x = 0.55;
          this.indexFingerPivot.add(p1);

          const j2 = new THREE.Mesh(knuckleGeo, jointMat);
          j2.position.set(0.04, -0.14, -0.06);
          j2.scale.setScalar(0.8);
          this.indexFingerPivot.add(j2);

          const p2 = new THREE.Mesh(tipPhalanxGeo, boneMat);
          p2.position.set(0.05, -0.23, -0.06);
          p2.rotation.x = Math.PI - 0.15;
          this.indexFingerPivot.add(p2);
          this.pivot.add(this.indexFingerPivot);
        } else {
          const curl = new THREE.Mesh(phalanxGeo, boneMat);
          curl.position.set(x, -0.04, 0.03);
          curl.rotation.x = 1.95;
          curl.scale.setScalar(1 - idx * 0.08);
          this.pivot.add(curl);
        }
      });

      const thumb = new THREE.Mesh(phalanxGeo, boneMat);
      thumb.position.set(-0.13, 0.02, 0.14);
      thumb.rotation.set(0.85, 0, -0.68);
      this.pivot.add(thumb);
      return;
    }

    // 'crystal': Faceted smoky glass hand with gold articulation rings
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: 0.12,
      metalness: 0.15,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.86,
      emissive: accentHex,
      emissiveIntensity: 0.34,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.24,
      metalness: 0.88,
    });
    this.disposables.push(crystalMat, goldMat);

    const palmGeo = new THREE.OctahedronGeometry(0.15, 0);
    const palm = new THREE.Mesh(palmGeo, crystalMat);
    palm.scale.set(1.1, 0.42, 1.45);
    palm.position.set(0.02, 0.06, 0.18);
    palm.rotation.x = 0.25;
    this.pivot.add(palm);

    const ringGeo = new THREE.TorusGeometry(0.09, 0.016, 8, 16);
    const cuffRing = new THREE.Mesh(ringGeo, goldMat);
    cuffRing.position.set(0.02, 0.12, 0.31);
    cuffRing.rotation.x = 0.45;
    this.pivot.add(cuffRing);

    const pointerGeo = new THREE.ConeGeometry(0.038, 0.28, 6);
    this.indexFingerPivot.position.set(-0.02, 0.02, 0.04);
    const pointer = new THREE.Mesh(pointerGeo, crystalMat);
    pointer.position.set(0.02, -0.14, -0.04);
    pointer.rotation.x = Math.PI - 0.18;
    this.indexFingerPivot.add(pointer);
    this.pivot.add(this.indexFingerPivot);

    const shardGeo = new THREE.OctahedronGeometry(0.048, 0);
    [0.03, 0.09, 0.14].forEach((x, idx) => {
      const shard = new THREE.Mesh(shardGeo, crystalMat);
      shard.position.set(x, -0.01, 0.04 + idx * 0.03);
      shard.scale.set(0.7, 1.6, 0.7);
      shard.rotation.x = 0.85;
      this.pivot.add(shard);
    });
    this.disposables.push(palmGeo, ringGeo, pointerGeo, shardGeo);
  }

  public dispose(): void {
    this.clearGeometry();
  }
}
