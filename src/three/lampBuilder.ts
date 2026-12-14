import * as THREE from 'three';
import { LampState, PAIR_COLORS } from '../game/types';
import { getLampWorldPosition, TOTAL_ROOM_LAMPS } from '../game/rules';

interface LampVisual {
  index: number;
  group: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  haloMat: THREE.MeshBasicMaterial;
  lit: boolean;
  targetColor: THREE.Color;
  glowFactor: number;
  tipWorldPos: THREE.Vector3;
}

const SECTOR_LIGHT_COUNT = 5;

export class LampRingManager {
  public readonly root = new THREE.Group();
  private lamps: LampVisual[] = [];
  private sectorLights: THREE.PointLight[] = [];
  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedStandMat: THREE.MeshStandardMaterial;

  constructor() {
    this.sharedStandMat = new THREE.MeshStandardMaterial({
      color: 0x161a24,
      roughness: 0.45,
      metalness: 0.72,
    });

    const baseGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.24, 12);
    const stemGeo = new THREE.CylinderGeometry(0.06, 0.08, 1.95, 10);
    const collarGeo = new THREE.CylinderGeometry(0.22, 0.16, 0.14, 12);
    const glassGeo = new THREE.CylinderGeometry(0.24, 0.22, 0.56, 8);
    const coreGeo = new THREE.OctahedronGeometry(0.14, 0);
    const capGeo = new THREE.ConeGeometry(0.3, 0.22, 8);
    const haloGeo = new THREE.CircleGeometry(1.15, 24);
    this.sharedGeos.push(baseGeo, stemGeo, collarGeo, glassGeo, coreGeo, capGeo, haloGeo);

    // Soft radial floor halo texture
    const haloCanvas = document.createElement('canvas');
    haloCanvas.width = 64;
    haloCanvas.height = 64;
    const hctx = haloCanvas.getContext('2d')!;
    const hg = hctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    hg.addColorStop(0, 'rgba(255,255,255,0.9)');
    hg.addColorStop(0.45, 'rgba(255,255,255,0.28)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    hctx.fillStyle = hg;
    hctx.fillRect(0, 0, 64, 64);
    const haloTex = new THREE.CanvasTexture(haloCanvas);

    for (let i = 0; i < TOTAL_ROOM_LAMPS; i++) {
      const pos = getLampWorldPosition(i, TOTAL_ROOM_LAMPS, 6.2);
      const group = new THREE.Group();
      // Grounded on room floor at y = -1.6
      group.position.set(pos.x, -1.6, pos.z);
      group.lookAt(0, -1.6, 0);

      // 1. Stepped Base Plinth
      const base = new THREE.Mesh(baseGeo, this.sharedStandMat);
      base.position.y = 0.12;
      group.add(base);

      // 2. Slim Stand Column
      const stem = new THREE.Mesh(stemGeo, this.sharedStandMat);
      stem.position.y = 1.2;
      group.add(stem);

      // 3. Lantern Collar
      const collar = new THREE.Mesh(collarGeo, this.sharedStandMat);
      collar.position.y = 2.18;
      group.add(collar);

      // 4. Faceted Lantern Glass Diffuser
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0x1a2030,
        roughness: 0.18,
        metalness: 0.05,
        transparent: true,
        opacity: 0.55,
        emissive: 0x000000,
        emissiveIntensity: 0,
      });
      const glass = new THREE.Mesh(glassGeo, glassMat);
      glass.position.y = 2.52;
      group.add(glass);

      // 5. Inner Glowing Filament Core
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x10141f,
        roughness: 0.3,
        metalness: 0.2,
        emissive: 0x000000,
        emissiveIntensity: 0,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.y = 2.52;
      group.add(core);

      // 6. Finial Cap
      const cap = new THREE.Mesh(capGeo, this.sharedStandMat);
      cap.position.y = 2.91;
      group.add(cap);

      // 7. Floor Light Halo Disc
      const haloMat = new THREE.MeshBasicMaterial({
        map: haloTex,
        color: 0x000000,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.015;
      group.add(halo);

      this.root.add(group);
      this.lamps.push({
        index: i,
        group,
        coreMat,
        glassMat,
        haloMat,
        lit: false,
        targetColor: new THREE.Color(0x000000),
        glowFactor: 0,
        tipWorldPos: new THREE.Vector3(pos.x, 0.92, pos.z), // world Y of lantern core (-1.6 + 2.52 = 0.92)
      });
    }

    // 5 real PointLights positioned around the lamp ring (within 4-6 light budget)
    for (let s = 0; s < SECTOR_LIGHT_COUNT; s++) {
      const angle = ((s * 3 + 1) / TOTAL_ROOM_LAMPS) * Math.PI * 2 - Math.PI / 2;
      const light = new THREE.PointLight(0xffffff, 0, 18, 1.5);
      light.position.set(Math.cos(angle) * 6.5, 1.35, Math.sin(angle) * 6.5);
      this.root.add(light);
      this.sectorLights.push(light);
    }
  }

  public getLampTipWorldPosition(index: number): THREE.Vector3 {
    return (this.lamps[index]?.tipWorldPos ?? new THREE.Vector3(0, 1, 0)).clone();
  }

  public syncLamps(lampStates: LampState[]): void {
    for (const ls of lampStates) {
      const visual = this.lamps[ls.index];
      if (!visual) continue;
      visual.lit = ls.lit;
      if (ls.lit && ls.colorIndex !== null) {
        const hex = PAIR_COLORS[ls.colorIndex % PAIR_COLORS.length].hex;
        visual.targetColor.set(hex);
      } else {
        visual.targetColor.setHex(0x000000);
      }
    }
  }

  public update(dt: number, elapsed: number, beatLevels?: Float32Array): void {
    for (const lamp of this.lamps) {
      const targetGlow = lamp.lit ? 1 : 0;
      lamp.glowFactor = THREE.MathUtils.damp(lamp.glowFactor, targetGlow, 4.5, dt);

      if (lamp.glowFactor > 0.005) {
        const beatBoost = beatLevels ? beatLevels[lamp.index] ?? 0 : 0;
        const pulse = 1 + Math.sin(elapsed * 2.1 + lamp.index * 0.7) * 0.07 + beatBoost * 0.55;
        lamp.coreMat.color.copy(lamp.targetColor);
        lamp.coreMat.emissive.copy(lamp.targetColor);
        lamp.coreMat.emissiveIntensity = 3.2 * lamp.glowFactor * pulse;

        lamp.glassMat.color.copy(lamp.targetColor);
        lamp.glassMat.emissive.copy(lamp.targetColor);
        lamp.glassMat.emissiveIntensity = (1.2 + beatBoost * 0.65) * lamp.glowFactor;
        lamp.glassMat.opacity = Math.min(0.96, 0.55 + (0.32 + beatBoost * 0.1) * lamp.glowFactor);

        lamp.haloMat.color.copy(lamp.targetColor);
        lamp.haloMat.opacity = (0.38 + beatBoost * 0.24) * lamp.glowFactor;
      } else {
        lamp.coreMat.emissiveIntensity = 0;
        lamp.glassMat.emissiveIntensity = 0;
        lamp.glassMat.color.setHex(0x161a26);
        lamp.glassMat.opacity = 0.45;
        lamp.haloMat.opacity = 0;
      }
    }

    // Blend sector PointLights from the 3 lamps in each sector
    const _accumColor = new THREE.Color();
    for (let s = 0; s < SECTOR_LIGHT_COUNT; s++) {
      let litWeight = 0;
      _accumColor.setRGB(0, 0, 0);
      for (let k = 0; k < 3; k++) {
        const lamp = this.lamps[s * 3 + k];
        if (lamp && lamp.glowFactor > 0.01) {
          litWeight += lamp.glowFactor;
          _accumColor.r += lamp.targetColor.r * lamp.glowFactor;
          _accumColor.g += lamp.targetColor.g * lamp.glowFactor;
          _accumColor.b += lamp.targetColor.b * lamp.glowFactor;
        }
      }
      const light = this.sectorLights[s];
      if (litWeight > 0.01) {
        _accumColor.multiplyScalar(1 / litWeight);
        light.color.copy(_accumColor);
        light.intensity = litWeight * 4.2;
      } else {
        light.intensity = 0;
      }
    }
  }

  public dispose(): void {
    for (const g of this.sharedGeos) g.dispose();
    this.sharedStandMat.dispose();
    for (const l of this.lamps) {
      l.coreMat.dispose();
      l.glassMat.dispose();
      l.haloMat.map?.dispose();
      l.haloMat.dispose();
    }
  }
}
