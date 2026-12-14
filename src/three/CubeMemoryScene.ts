import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  getCubeWorldPosition,
  isOpponentHandVisible,
  isOwnHandVisible,
} from '../game/rules';
import { HandModelId, PAIR_COLORS, PlayerSlot, RoomSnapshot } from '../game/types';
import { CubeGridManager } from './cubeBuilder';
import { buildRoomEnvironment, EnvironmentHandles } from './environmentBuilder';
import { HandAvatar3D } from './handBuilder';
import { LampRingManager } from './lampBuilder';
import { ParticleStreamSystem } from './particleSystem';

export interface SceneCallbacks {
  onCubeClick: (cubeId: number) => void;
  onCursorMove: (x: number, z: number) => void;
  onContextLostChange?: (lost: boolean) => void;
  sampleBeatLevels?: (dt: number) => Float32Array;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class CubeMemoryScene {
  private container: HTMLElement;
  private callbacks: SceneCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private envHandles: EnvironmentHandles;
  private cubeGrid: CubeGridManager;
  private lampRing: LampRingManager;
  private particles: ParticleStreamSystem;
  private ownHand: HandAvatar3D;
  private opponentHand: HandAvatar3D;

  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.35);
  private planeHit = new THREE.Vector3();
  private hoveredCubeId: number | null = null;
  private lastCursorEmitMs = 0;
  private lastHoverCheckMs = 0;
  private lastTickMs = performance.now();
  private elapsedSeconds = 0;

  private snapshot: RoomSnapshot | null = null;
  private mySlot: PlayerSlot | null = null;
  private uiMode: 'title' | 'playing' | 'paused' | 'gameover' = 'title';
  private illuminationFactor = 0;
  private targetIllumination = 0;
  private previewGridCols = 6;
  private previewGridRows = 5;

  private frameId = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver;
  private envMapTexture: THREE.Texture | null = null;

  private camPosTarget = new THREE.Vector3(0, 5.5, 8.2);
  private camLookCurrent = new THREE.Vector3(0, 0.28, -0.35);
  private camLookTarget = new THREE.Vector3(0, 0.28, -0.35);
  private titleParallax = new THREE.Vector2(0, 0);

  constructor(container: HTMLElement, callbacks: SceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020306);
    this.fog = new THREE.FogExp2(0x020306, 0.036);
    this.scene.fog = this.fog;

    // Procedural Studio Environment Reflection (mandatory on all devices for glass/metal)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envMapTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envMapTexture;
    this.scene.environmentIntensity = 0.22;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 80);
    this.camera.position.copy(this.camPosTarget);
    this.camera.lookAt(this.camLookCurrent);

    // Warm/cool 3-point atmospheric lighting rig (initially dark per GDD §3.1)
    this.hemiLight = new THREE.HemisphereLight(0x6e88b5, 0x0c0908, 0.08);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffedd5, 0.2);
    this.keyLight.position.set(4.5, 9.5, 4.0);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      this.keyLight.shadow.camera.near = 1;
      this.keyLight.shadow.camera.far = 25;
      const d = 6;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0005;
      this.keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x60a5fa, 0.18);
    this.rimLight.position.set(-5, 6, -6);
    this.scene.add(this.rimLight);

    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.envHandles = buildRoomEnvironment(maxAnisotropy);
    this.scene.add(this.envHandles.root);

    this.cubeGrid = new CubeGridManager(this.isSoftwareGl);
    this.cubeGrid.rebuildGrid(this.previewGridRows, this.previewGridCols, this.isSoftwareGl);
    this.scene.add(this.cubeGrid.root);

    this.lampRing = new LampRingManager();
    this.scene.add(this.lampRing.root);

    this.particles = new ParticleStreamSystem();
    this.scene.add(this.particles.mesh);

    this.ownHand = new HandAvatar3D('claw', 0xf59e0b);
    this.opponentHand = new HandAvatar3D('skeleton', 0x38bdf8);
    this.scene.add(this.ownHand.root);
    this.scene.add(this.opponentHand.root);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.tick();
  }

  public updateCallbacks(callbacks: SceneCallbacks): void {
    this.callbacks = callbacks;
  }

  public setUiMode(mode: 'title' | 'playing' | 'paused' | 'gameover'): void {
    this.uiMode = mode;
  }

  public setPreviewHandModel(model: HandModelId): void {
    this.ownHand.setModel(model, 0xf59e0b);
  }

  public syncSnapshot(snapshot: RoomSnapshot | null, mySlot: PlayerSlot | null): void {
    const prevRows = this.snapshot?.rows ?? this.previewGridRows;
    const prevCols = this.snapshot?.cols ?? this.previewGridCols;

    this.snapshot = snapshot;
    this.mySlot = mySlot;

    if (!snapshot) {
      if (prevRows !== 5 || prevCols !== 6) {
        this.previewGridRows = 5;
        this.previewGridCols = 6;
        this.cubeGrid.rebuildGrid(5, 6, this.isSoftwareGl);
      }
      this.targetIllumination = 0;
      return;
    }

    if (snapshot.rows !== prevRows || snapshot.cols !== prevCols) {
      this.previewGridRows = snapshot.rows;
      this.previewGridCols = snapshot.cols;
      this.cubeGrid.rebuildGrid(snapshot.rows, snapshot.cols, this.isSoftwareGl);
    }

    this.cubeGrid.syncCubeStates(snapshot.cubes);
    this.lampRing.syncLamps(snapshot.lamps);

    this.targetIllumination =
      snapshot.totalPairs > 0 ? snapshot.foundPairs / snapshot.totalPairs : 0;

    if (mySlot) {
      const oppSlot: PlayerSlot = mySlot === 1 ? 2 : 1;
      const myColor = mySlot === 1 ? 0xf59e0b : 0x38bdf8;
      const oppColor = oppSlot === 1 ? 0xf59e0b : 0x38bdf8;
      this.ownHand.setModel(snapshot.players[mySlot].handModel, myColor);
      this.opponentHand.setModel(snapshot.players[oppSlot].handModel, oppColor);
    }
  }

  public updateOpponentCursor(x: number, z: number): void {
    this.opponentHand.setTargetPosition(x, z, false);
  }

  public triggerCubeTap(slot: PlayerSlot, cubeId: number): void {
    if (!this.snapshot) return;
    const cube = this.snapshot.cubes[cubeId];
    if (!cube) return;
    const pos = getCubeWorldPosition(
      cube.row,
      cube.col,
      this.snapshot.rows,
      this.snapshot.cols,
    );
    if (this.mySlot === slot) {
      this.ownHand.triggerTap(pos.x, pos.z);
    } else {
      this.opponentHand.triggerTap(pos.x, pos.z);
    }
  }

  public triggerMatchParticles(
    cubeIds: [number, number],
    colorIndex: number,
    lampIndices: number[],
  ): void {
    if (!this.snapshot) return;
    const hex = PAIR_COLORS[colorIndex % PAIR_COLORS.length].hex;
    const targetLampIdx = lampIndices[0] ?? 0;
    const toPos = this.lampRing.getLampTipWorldPosition(targetLampIdx);

    cubeIds.forEach((id, idx) => {
      const cube = this.snapshot?.cubes[id];
      if (!cube) return;
      const pos = getCubeWorldPosition(
        cube.row,
        cube.col,
        this.snapshot!.rows,
        this.snapshot!.cols,
      );
      const lampIdx = lampIndices[idx % Math.max(1, lampIndices.length)] ?? targetLampIdx;
      const lampTarget = this.lampRing.getLampTipWorldPosition(lampIdx);
      this.particles.emitStream(
        new THREE.Vector3(pos.x, pos.y + 0.12, pos.z),
        lampTarget.lengthSq() > 0 ? lampTarget : toPos,
        hex,
        26,
      );
    });
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    if (width <= 0 || height <= 0) return;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private updatePointerNdc(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private onPointerMove = (e: PointerEvent): void => {
    this.updatePointerNdc(e.clientX, e.clientY);

    if (this.uiMode === 'title') {
      this.titleParallax.set(this.pointerNdc.x * 0.45, this.pointerNdc.y * 0.25);
      return;
    }

    if (this.uiMode !== 'playing') return;

    const now = performance.now();
    if (now - this.lastHoverCheckMs < 24) return;
    this.lastHoverCheckMs = now;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.cubeGrid.hitMeshes, false);

    let nextHovered: number | null = null;
    if (hits.length > 0) {
      const id = hits[0].object.userData.cubeId as number;
      const cubeVisual = this.cubeGrid.cubes[id];
      if (cubeVisual && cubeVisual.status === 'inactive') {
        nextHovered = id;
      }
    }
    this.hoveredCubeId = nextHovered;

    const canControl =
      this.snapshot &&
      this.mySlot &&
      (this.snapshot.phase === 'waiting' ||
        (this.snapshot.phase === 'playing' && this.snapshot.currentTurn === this.mySlot));

    this.renderer.domElement.style.cursor =
      canControl && nextHovered !== null ? 'pointer' : 'default';

    if (this.raycaster.ray.intersectPlane(this.tablePlane, this.planeHit)) {
      const clampedX = THREE.MathUtils.clamp(this.planeHit.x, -4.1, 4.1);
      const clampedZ = THREE.MathUtils.clamp(this.planeHit.z, -3.7, 3.7);
      this.ownHand.setTargetPosition(clampedX, clampedZ, nextHovered !== null);

      if (
        this.snapshot?.phase === 'playing' &&
        this.snapshot.currentTurn === this.mySlot &&
        now - this.lastCursorEmitMs > 45
      ) {
        this.lastCursorEmitMs = now;
        this.callbacks.onCursorMove(clampedX, clampedZ);
      }
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    if (this.uiMode !== 'playing') return;
    this.updatePointerNdc(e.clientX, e.clientY);

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.cubeGrid.hitMeshes, false);
    if (hits.length > 0) {
      const cubeId = hits[0].object.userData.cubeId as number;
      const cubeVisual = this.cubeGrid.cubes[cubeId];
      if (cubeVisual && cubeVisual.status === 'inactive') {
        this.callbacks.onCubeClick(cubeId);
      }
    }
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextLostChange?.(true);
  };

  private onContextRestored = (): void => {
    this.callbacks.onContextLostChange?.(false);
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const nowMs = performance.now();
    const rawDt = (nowMs - this.lastTickMs) * 0.001;
    this.lastTickMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsedSeconds += dt;
    const elapsed = this.elapsedSeconds;

    // Smooth room illumination progression (0/15 -> 15/15)
    this.illuminationFactor = THREE.MathUtils.damp(
      this.illuminationFactor,
      this.targetIllumination,
      2.6,
      dt,
    );

    const p = this.illuminationFactor;
    this.scene.environmentIntensity = 0.22 + p * 0.85;
    this.hemiLight.intensity = 0.08 + p * 1.1;
    this.keyLight.intensity = 0.2 + p * 1.25;
    this.rimLight.intensity = 0.18 + p * 0.65;
    this.envHandles.domeMaterial.color.setScalar(0.1 + p * 0.9);
    this.envHandles.domeMaterial.emissiveIntensity = 0.005 + p * 0.95;
    this.envHandles.muralRingMaterial.opacity = Math.min(0.95, p * 1.15);
    this.envHandles.muralRingMaterial.emissiveIntensity = p * 1.25;
    this.envHandles.tableRimMaterial.emissive.setHex(0x9a7b45);
    this.envHandles.tableRimMaterial.emissiveIntensity = 0.03 + p * 0.34;
    this.fog.density = 0.036 - p * 0.022;

    // Camera choreography:
    // - Title: gentle atmospheric parallax/sway
    // - Playing: calm steady 3D angle showing table, lamps & dome wall horizon (GDD §3.1)
    // - Gameover (finished): gentle celebratory slow orbit showcasing fully lit dome murals
    if (this.uiMode === 'title') {
      this.camPosTarget.set(
        Math.sin(elapsed * 0.22) * 0.85 + this.titleParallax.x,
        5.6 + this.titleParallax.y * 0.4,
        8.4,
      );
      this.camLookTarget.set(0, 0.35, -0.35);
    } else if (this.snapshot?.phase === 'finished') {
      const orbitAngle = elapsed * 0.18;
      this.camPosTarget.set(Math.sin(orbitAngle) * 7.8, 5.2, Math.cos(orbitAngle) * 7.8);
      this.camLookTarget.set(0, 0.8, 0);
    } else {
      this.camPosTarget.set(0, 5.5, 8.2);
      this.camLookTarget.set(0, 0.28, -0.35);
    }

    const camLambda = this.uiMode === 'playing' ? 8 : 3.2;
    this.camera.position.x = THREE.MathUtils.damp(
      this.camera.position.x,
      this.camPosTarget.x,
      camLambda,
      dt,
    );
    this.camera.position.y = THREE.MathUtils.damp(
      this.camera.position.y,
      this.camPosTarget.y,
      camLambda,
      dt,
    );
    this.camera.position.z = THREE.MathUtils.damp(
      this.camera.position.z,
      this.camPosTarget.z,
      camLambda,
      dt,
    );
    this.camLookCurrent.lerp(this.camLookTarget, 1 - Math.exp(-camLambda * dt));
    this.camera.lookAt(this.camLookCurrent);

    this.cubeGrid.update(
      dt,
      elapsed,
      this.uiMode === 'playing' ? this.hoveredCubeId : null,
      this.isSoftwareGl,
    );
    const beatLevels = this.callbacks.sampleBeatLevels?.(dt);
    this.lampRing.update(dt, elapsed, beatLevels);
    this.particles.update(dt);

    // GDD §4.4 Hand visibility rules
    const showOwn =
      this.uiMode === 'playing' &&
      this.snapshot !== null &&
      isOwnHandVisible(this.snapshot.phase, this.snapshot.currentTurn, this.mySlot);
    const showOpponent =
      this.uiMode === 'playing' &&
      this.snapshot !== null &&
      isOpponentHandVisible(this.snapshot.phase, this.snapshot.currentTurn, this.mySlot);

    this.ownHand.update(dt, elapsed, showOwn);
    this.opponentHand.update(dt, elapsed, showOpponent);

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.envHandles.dispose();
    this.cubeGrid.dispose();
    this.lampRing.dispose();
    this.particles.dispose();
    this.ownHand.dispose();
    this.opponentHand.dispose();
    this.envMapTexture?.dispose();
    this.renderer.dispose();

    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
