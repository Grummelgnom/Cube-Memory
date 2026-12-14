import * as THREE from 'three';
import { PAIR_COLORS } from '../game/types';
import { getCubeWorldPosition } from '../game/rules';

export interface CubeVisual {
  id: number;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  outerMesh: THREE.Mesh;
  coreMesh: THREE.Mesh;
  baseRingMesh: THREE.Mesh;
  outerMat: THREE.MeshPhysicalMaterial;
  coreMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshBasicMaterial;
  baseY: number;
  currentLift: number;
  dissolveProgress: number;
  status: 'inactive' | 'selected' | 'solved';
  colorIndex: number | null;
}

function createBeveledCubeGeometry(size: number, bevel: number): THREE.ExtrudeGeometry {
  const half = (size - bevel * 2) / 2;
  const r = 0.04;
  const shape = new THREE.Shape();
  shape.moveTo(-half + r, -half);
  shape.lineTo(half - r, -half);
  shape.quadraticCurveTo(half, -half, half, -half + r);
  shape.lineTo(half, half - r);
  shape.quadraticCurveTo(half, half, half - r, half);
  shape.lineTo(-half + r, half);
  shape.quadraticCurveTo(-half, half, -half, half - r);
  shape.lineTo(-half, -half + r);
  shape.quadraticCurveTo(-half, -half, -half + r, -half);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: size - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geo.center();
  return geo;
}

export class CubeGridManager {
  public readonly root = new THREE.Group();
  public readonly hitMeshes: THREE.Mesh[] = [];
  public readonly cubes: CubeVisual[] = [];
  private sharedOuterGeo: THREE.BufferGeometry;
  private sharedCoreGeo: THREE.BufferGeometry;
  private sharedHitGeo: THREE.BufferGeometry;
  private sharedRingGeo: THREE.BufferGeometry;

  constructor(isSoftwareGl: boolean) {
    this.sharedOuterGeo = createBeveledCubeGeometry(0.62, 0.04);
    this.sharedCoreGeo = new THREE.OctahedronGeometry(0.18, 0);
    this.sharedHitGeo = new THREE.BoxGeometry(0.76, 0.72, 0.76);
    this.sharedRingGeo = new THREE.RingGeometry(0.28, 0.34, 24);
    void isSoftwareGl;
  }

  public rebuildGrid(rows: number, cols: number, isSoftwareGl: boolean): void {
    this.clearGrid();

    const total = rows * cols;
    for (let id = 0; id < total; id++) {
      const row = Math.floor(id / cols);
      const col = id % cols;
      const pos = getCubeWorldPosition(row, col, rows, cols);

      const group = new THREE.Group();
      group.position.set(pos.x, pos.y, pos.z);

      // 1. Semi-transparent beveled smoked glass shell
      const outerMat = new THREE.MeshPhysicalMaterial({
        color: 0x9fb3d1,
        metalness: 0.05,
        roughness: 0.14,
        transmission: isSoftwareGl ? 0 : 0.78,
        transparent: true,
        opacity: isSoftwareGl ? 0.34 : 0.92,
        ior: 1.52,
        thickness: 0.65,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        emissive: 0x000000,
        emissiveIntensity: 0,
        depthWrite: false,
      });

      const outerMesh = new THREE.Mesh(this.sharedOuterGeo, outerMat);
      outerMesh.renderOrder = 2;
      group.add(outerMesh);

      // 2. Inner suspended crystal core (lights up weakly in pair color on selection)
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x3b4861,
        roughness: 0.25,
        metalness: 0.35,
        emissive: 0x1b2436,
        emissiveIntensity: 0.14,
        transparent: true,
        opacity: 0.78,
      });
      const coreMesh = new THREE.Mesh(this.sharedCoreGeo, coreMat);
      coreMesh.rotation.y = (id * 0.45) % Math.PI;
      group.add(coreMesh);

      // 3. Subtle table socket ring at base (non-Z-fighting offset)
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x4b5c78,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const baseRingMesh = new THREE.Mesh(this.sharedRingGeo, ringMat);
      baseRingMesh.rotation.x = -Math.PI / 2;
      baseRingMesh.position.y = -pos.y + 0.012;
      group.add(baseRingMesh);

      // Invisible simplified raycast proxy box
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(this.sharedHitGeo, hitMat);
      hitMesh.userData.cubeId = id;
      group.add(hitMesh);

      this.root.add(group);
      this.hitMeshes.push(hitMesh);
      this.cubes.push({
        id,
        group,
        hitMesh,
        outerMesh,
        coreMesh,
        baseRingMesh,
        outerMat,
        coreMat,
        ringMat,
        baseY: pos.y,
        currentLift: 0,
        dissolveProgress: 0,
        status: 'inactive',
        colorIndex: null,
      });
    }
  }

  public syncCubeStates(
    cubeStates: { id: number; status: 'inactive' | 'selected' | 'solved'; colorIndex: number | null }[],
  ): void {
    for (const c of cubeStates) {
      const visual = this.cubes[c.id];
      if (!visual) continue;
      visual.status = c.status;
      visual.colorIndex = c.colorIndex;
    }
  }

  public update(dt: number, elapsed: number, hoveredCubeId: number | null, isSoftwareGl: boolean): void {
    const restOpacity = isSoftwareGl ? 0.34 : 0.9;

    for (const c of this.cubes) {
      const isHovered = hoveredCubeId === c.id && c.status === 'inactive';

      if (c.status === 'solved') {
        c.dissolveProgress = Math.min(1, c.dissolveProgress + dt * 2.4);
        const shrink = Math.max(0.001, 1 - c.dissolveProgress);
        c.outerMesh.scale.setScalar(shrink);
        c.coreMesh.scale.setScalar(shrink);
        c.outerMat.opacity = restOpacity * (1 - c.dissolveProgress);
        c.coreMat.opacity = 0.95 * (1 - c.dissolveProgress);
        c.ringMat.opacity = 0.08 * (1 - c.dissolveProgress);
        c.group.visible = c.dissolveProgress < 0.99;
        continue;
      }

      c.dissolveProgress = 0;
      c.group.visible = true;
      c.outerMesh.scale.setScalar(1);
      c.coreMesh.scale.setScalar(1);

      const targetLift = c.status === 'selected' ? 0.08 : isHovered ? 0.045 : 0;
      c.currentLift = THREE.MathUtils.damp(c.currentLift, targetLift, 14, dt);
      c.group.position.y = c.baseY + c.currentLift;

      // Subtle slow crystal rotation inside the glass
      c.coreMesh.rotation.y += dt * (c.status === 'selected' ? 1.4 : 0.28);

      if (c.status === 'selected' && c.colorIndex !== null) {
        const pairHex = PAIR_COLORS[c.colorIndex % PAIR_COLORS.length].hex;
        // Intentionally restrained glow per GDD §4.1 & §6.2 so lamps & dome stay dark on mere selection
        c.coreMat.color.set(pairHex);
        c.coreMat.emissive.set(pairHex);
        c.coreMat.emissiveIntensity = 1.15 + Math.sin(elapsed * 5) * 0.1;
        c.coreMat.opacity = 0.98;

        c.outerMat.emissive.set(pairHex);
        c.outerMat.emissiveIntensity = 0.18;
        c.outerMat.opacity = isSoftwareGl ? 0.54 : 0.96;

        c.ringMat.color.set(pairHex);
        c.ringMat.opacity = 0.26;
      } else {
        c.coreMat.color.setHex(isHovered ? 0x94a3b8 : 0x3b4861);
        c.coreMat.emissive.setHex(isHovered ? 0x64748b : 0x1a2438);
        c.coreMat.emissiveIntensity = isHovered ? 0.55 : 0.18;
        c.coreMat.opacity = isHovered ? 0.88 : 0.68;

        c.outerMat.emissive.setHex(isHovered ? 0x334155 : 0x000000);
        c.outerMat.emissiveIntensity = isHovered ? 0.24 : 0;
        c.outerMat.opacity = restOpacity;

        c.ringMat.color.setHex(isHovered ? 0x94a3b8 : 0x334155);
        c.ringMat.opacity = isHovered ? 0.28 : 0.12;
      }
    }
  }

  private clearGrid(): void {
    for (const c of this.cubes) {
      c.outerMat.dispose();
      c.coreMat.dispose();
      c.ringMat.dispose();
      (c.hitMesh.material as THREE.Material).dispose();
      this.root.remove(c.group);
    }
    this.cubes.length = 0;
    this.hitMeshes.length = 0;
  }

  public dispose(): void {
    this.clearGrid();
    this.sharedOuterGeo.dispose();
    this.sharedCoreGeo.dispose();
    this.sharedHitGeo.dispose();
    this.sharedRingGeo.dispose();
  }
}
