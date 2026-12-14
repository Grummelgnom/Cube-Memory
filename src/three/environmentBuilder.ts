import * as THREE from 'three';

export interface EnvironmentHandles {
  root: THREE.Group;
  domeMaterial: THREE.MeshStandardMaterial;
  muralRingMaterial: THREE.MeshStandardMaterial;
  tableRimMaterial: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function createTableSurfaceTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 20, size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#161b26');
  grad.addColorStop(0.72, '#10141d');
  grad.addColorStop(1, '#090c12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Fine stone/slate grain
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const a = 0.02 + Math.random() * 0.04;
    ctx.fillStyle = `rgba(200, 214, 240, ${a})`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  // Subtle concentric architectural rings
  ctx.strokeStyle = 'rgba(180, 198, 230, 0.08)';
  ctx.lineWidth = 1.5;
  [175, 220, 244].forEach((r) => {
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#8a8a8a';
  rctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 3000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 100 + Math.floor(Math.random() * 65);
    rctx.fillStyle = `rgb(${v},${v},${v})`;
    rctx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, roughnessMap };
}

function createDomeMuralTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Deep obsidian sky gradient inside the dome
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#090d18');
  bg.addColorStop(0.5, '#111829');
  bg.addColorStop(1, '#0b0e16');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 15 architectural painted mural panels matching the 15 lamps around the dome
  const panelCount = 15;
  const panelW = width / panelCount;
  const palette = [
    '#F59E0B',
    '#EF4444',
    '#38BDF8',
    '#10B981',
    '#EC4899',
    '#8B5CF6',
    '#F97316',
    '#14B8A6',
    '#EAB308',
    '#6366F1',
    '#84CC16',
    '#FB7185',
    '#06B6D4',
    '#D946EF',
    '#FDE047',
  ];

  for (let i = 0; i < panelCount; i++) {
    const cx = i * panelW + panelW / 2;
    const col = palette[i];

    // Arched niche outline
    ctx.strokeStyle = 'rgba(220, 232, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - panelW * 0.36, height * 0.88);
    ctx.lineTo(cx - panelW * 0.36, height * 0.52);
    ctx.arc(cx, height * 0.52, panelW * 0.36, Math.PI, 0, false);
    ctx.lineTo(cx + panelW * 0.36, height * 0.88);
    ctx.stroke();

    // Inner sacred geometric motif unique per panel
    ctx.save();
    ctx.translate(cx, height * 0.62);
    ctx.strokeStyle = col;
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 2.2;

    // Outer constellation ring
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();

    // Polygon emblem based on index
    const sides = 3 + (i % 5);
    ctx.beginPath();
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2 - Math.PI / 2;
      const rx = Math.cos(a) * 14;
      const ry = Math.sin(a) * 14;
      if (s === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.stroke();

    // Vertical botanical/celestial stem
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(0, 38);
    ctx.stroke();

    // Decorative orbital nodes
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(0, -34, 3, 0, Math.PI * 2);
    ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Upper celestial meridian rings
  ctx.strokeStyle = 'rgba(226, 200, 140, 0.2)';
  ctx.lineWidth = 1.5;
  [height * 0.25, height * 0.34].forEach((y) => {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  });

  // Subtle star constellations in the upper dome
  for (let s = 0; s < 140; s++) {
    const sx = ((s * 173) % width);
    const sy = 24 + ((s * 97) % (height * 0.42));
    const r = (s % 3 === 0) ? 1.8 : 1.0;
    ctx.fillStyle = `rgba(240, 235, 220, ${0.25 + (s % 5) * 0.12})`;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

export function buildRoomEnvironment(maxAnisotropy: number): EnvironmentHandles {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const { map: tableMap, roughnessMap: tableRoughMap } = createTableSurfaceTexture(maxAnisotropy);
  const muralTexture = createDomeMuralTexture(maxAnisotropy);
  disposables.push(tableMap, tableRoughMap, muralTexture);

  // 1. Hemispherical Dome Enclosure (Halb-Kugel-Kulisse)
  const domeGeo = new THREE.SphereGeometry(13.5, 48, 28, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const domeMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: muralTexture,
    emissive: 0x090c14,
    emissiveMap: muralTexture,
    emissiveIntensity: 0.01, // Starts nearly pitch black; grows as lamps ignite
    roughness: 0.88,
    metalness: 0.04,
    side: THREE.BackSide,
  });
  const domeMesh = new THREE.Mesh(domeGeo, domeMaterial);
  domeMesh.position.y = -2.0;
  root.add(domeMesh);
  disposables.push(domeGeo, domeMaterial);

  // 2. Architectural Relief Ribs & Mural Ring inside the Dome (visible as lights turn on)
  const muralRingGeo = new THREE.CylinderGeometry(9.6, 10.0, 5.4, 30, 1, true);
  const muralRingMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: muralTexture,
    emissive: 0x111522,
    emissiveMap: muralTexture,
    emissiveIntensity: 0.008,
    roughness: 0.72,
    metalness: 0.08,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0,
  });
  const muralRing = new THREE.Mesh(muralRingGeo, muralRingMaterial);
  muralRing.position.y = 0.8;
  root.add(muralRing);
  disposables.push(muralRingGeo, muralRingMaterial);

  // 15 subtle vertical architectural pilasters along the dome perimeter
  const pilasterGeo = new THREE.BoxGeometry(0.24, 5.8, 0.32);
  const pilasterMat = new THREE.MeshStandardMaterial({
    color: 0x111520,
    roughness: 0.78,
    metalness: 0.22,
  });
  const pilasters = new THREE.InstancedMesh(pilasterGeo, pilasterMat, 15);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 15; i++) {
    const angle = (i / 15) * Math.PI * 2 - Math.PI / 2 + Math.PI / 15;
    dummy.position.set(Math.cos(angle) * 9.5, 0.8, Math.sin(angle) * 9.5);
    dummy.rotation.set(0, -angle, 0);
    dummy.updateMatrix();
    pilasters.setMatrixAt(i, dummy.matrix);
  }
  pilasters.computeBoundingSphere();
  root.add(pilasters);
  disposables.push(pilasterGeo, pilasterMat);

  // 3. Stone Room Floor (grounded at y = -1.6)
  const floorGeo = new THREE.CircleGeometry(14, 48);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e15,
    roughness: 0.88,
    metalness: 0.08,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.6;
  floor.receiveShadow = true;
  root.add(floor);
  disposables.push(floorGeo, floorMat);

  // 4. Composite Multi-Part Game Table (Top surface at y = 0.0)
  const tableGroup = new THREE.Group();

  // Primary tabletop slab (top at y = 0)
  const topGeo = new THREE.CylinderGeometry(4.45, 4.35, 0.24, 48);
  const topMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tableMap,
    roughnessMap: tableRoughMap,
    roughness: 0.62,
    metalness: 0.14,
  });
  const topSlab = new THREE.Mesh(topGeo, topMat);
  topSlab.position.y = -0.12;
  topSlab.receiveShadow = true;
  topSlab.castShadow = true;
  tableGroup.add(topSlab);
  disposables.push(topGeo, topMat);

  // Brushed bronze/titanium chamfered outer rim
  const rimGeo = new THREE.TorusGeometry(4.46, 0.075, 16, 64);
  const tableRimMaterial = new THREE.MeshStandardMaterial({
    color: 0x6b7280,
    roughness: 0.28,
    metalness: 0.82,
    emissive: 0x000000,
    emissiveIntensity: 0.1,
  });
  const rim = new THREE.Mesh(rimGeo, tableRimMaterial);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.02;
  tableGroup.add(rim);
  disposables.push(rimGeo, tableRimMaterial);

  // Sculpted tapered pedestal base connecting table to floor (-1.6 to -0.24)
  const collarGeo = new THREE.CylinderGeometry(1.75, 1.35, 0.22, 32);
  const pedestalMat = new THREE.MeshStandardMaterial({
    color: 0x131722,
    roughness: 0.55,
    metalness: 0.45,
  });
  const collar = new THREE.Mesh(collarGeo, pedestalMat);
  collar.position.y = -0.34;
  tableGroup.add(collar);

  const columnGeo = new THREE.CylinderGeometry(0.95, 1.45, 1.15, 32);
  const column = new THREE.Mesh(columnGeo, pedestalMat);
  column.position.y = -1.02;
  tableGroup.add(column);

  const plinthGeo = new THREE.CylinderGeometry(2.2, 2.35, 0.16, 36);
  const plinth = new THREE.Mesh(plinthGeo, pedestalMat);
  plinth.position.y = -1.52;
  tableGroup.add(plinth);
  disposables.push(collarGeo, columnGeo, plinthGeo, pedestalMat);

  // Soft contact shadow disc on the floor under the pedestal
  const shadowGeo = new THREE.CircleGeometry(3.2, 32);
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sctx = shadowCanvas.getContext('2d')!;
  const sg = sctx.createRadialGradient(64, 64, 12, 64, 64, 64);
  sg.addColorStop(0, 'rgba(0,0,0,0.65)');
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 128, 128);
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = -1.585;
  tableGroup.add(shadowDisc);
  disposables.push(shadowGeo, shadowTex, shadowMat);

  root.add(tableGroup);

  return {
    root,
    domeMaterial,
    muralRingMaterial,
    tableRimMaterial,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
