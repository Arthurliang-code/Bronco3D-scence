import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  getLocalBiomeFactor,
  getLocalBiomeWeights,
  getTerrainHeight,
  getTrailCenterX,
} from './terrain';

const SPAN_Z = 144;
const HALF_SPAN_Z = SPAN_Z * 0.5;

// Props farther behind the vehicle than this (localZ > 0 is behind; the vehicle drives toward -Z)
// sit outside every camera preset (Chase +7.6, Aerial +12.2) and outside every collider query
// window (±14m), so their per-frame work can be skipped entirely. Distant mesas are exempt.
const BEHIND_CULL_Z = 32;

// Pre-allocated scratch objects — zero GC inside update loop
const _localWeights = new THREE.Vector3(1, 0, 0);

// Frost-dusted alpine blue-spruce target RGB (linear-ish tint applied to instanceColor in Snow)
const _ALPINE_FROST_R = 0.42;
const _ALPINE_FROST_G = 0.54;
const _ALPINE_FROST_B = 0.62;

export type PropColliderKind = 'rock' | 'tree' | 'cactus' | 'mesa' | 'brush';

export interface PropCollider {
  x: number;
  z: number;
  radius: number;
  kind: PropColliderKind;
}

type BiomePresenceMode = 'desert' | 'forest' | 'snow' | 'forestOrSnow';

interface PropSlot {
  side: number; // -1 left, +1 right
  trailOffset: number; // perpendicular offset from trail centerline
  baseZ: number; // initial world Z in [0, SPAN_Z)
  scaleBase: number;
  rotY: number;
  cosRotY: number; // cached cos(rotY) for the fully-emerged fast path
  sinRotY: number; // cached sin(rotY) for the fully-emerged fast path
  swayPhase: number;
}

interface LayerColliderSlice {
  kind: PropColliderKind;
  radiusFactor: number;
  xs: Float32Array;
  zs: Float32Array;
  rs: Float32Array;
  count: number;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Elastic spring-like emergence curve for biome transfer pop-in.
 * Returns 0 when t <= 0, overshoots subtly around 0.8, settles to 1.0 at t = 1.
 */
function springEmerge(t: number): number {
  if (t <= 0.001) return 0;
  if (t >= 0.999) return 1;
  // Smooth elastic pop: fast rise with gentle organic overshoot
  const inv = 1 - t;
  const base = 1 - inv * inv * inv;
  const overshoot = Math.sin(t * Math.PI) * 0.14 * t;
  return Math.max(0, base + overshoot);
}

/**
 * Normalizes a geometry to non-indexed with position + normal only so mergeGeometries never mismatches.
 */
function prepForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  // Keep only position and normal for clean uniform merging
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal') {
      g.deleteAttribute(attr);
    }
  }
  geo.dispose();
  return g;
}

/**
 * Composite Multi-Part Saguaro Cactus (main fluted trunk + dome cap + 2 curved TubeGeometry arms + arm caps)
 * Pivoted at bottom-center (Y = 0).
 */
function buildSaguaroGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Main trunk (slightly tapered 10-sided fluted cylinder)
  const trunk = new THREE.CylinderGeometry(0.21, 0.27, 4.1, 10, 1);
  trunk.translate(0, 2.05, 0);
  parts.push(prepForMerge(trunk));

  // Rounded top crown
  const topCap = new THREE.SphereGeometry(0.215, 10, 8);
  topCap.translate(0, 4.1, 0);
  parts.push(prepForMerge(topCap));

  // Left curved arm via TubeGeometry
  const armCurve1 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.12, 1.55, 0),
    new THREE.Vector3(0.68, 1.62, 0.04),
    new THREE.Vector3(0.86, 2.15, 0.06),
    new THREE.Vector3(0.84, 3.25, 0.05),
  ]);
  const arm1 = new THREE.TubeGeometry(armCurve1, 12, 0.155, 8, false);
  parts.push(prepForMerge(arm1));

  const cap1 = new THREE.SphereGeometry(0.155, 8, 6);
  cap1.translate(0.84, 3.25, 0.05);
  parts.push(prepForMerge(cap1));

  // Right higher curved arm
  const armCurve2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.12, 2.05, 0),
    new THREE.Vector3(-0.62, 2.14, -0.08),
    new THREE.Vector3(-0.76, 2.65, -0.1),
    new THREE.Vector3(-0.74, 3.55, -0.09),
  ]);
  const arm2 = new THREE.TubeGeometry(armCurve2, 12, 0.145, 8, false);
  parts.push(prepForMerge(arm2));

  const cap2 = new THREE.SphereGeometry(0.145, 8, 6);
  cap2.translate(-0.74, 3.55, -0.09);
  parts.push(prepForMerge(cap2));

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Composite Layered Sandstone Mesa / Desert Butte (3 stepped strata tiers + talus base)
 * Pivoted at bottom-center (Y = 0).
 */
function buildSandstoneMesaGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Broad talus apron
  const base = new THREE.CylinderGeometry(3.4, 5.2, 2.6, 8, 1);
  base.translate(0, 1.3, 0);
  parts.push(prepForMerge(base));

  // Mid cliff stratum (offset subtly for natural erosion)
  const mid = new THREE.CylinderGeometry(2.55, 3.25, 3.2, 7, 1);
  mid.rotateY(0.4);
  mid.translate(0.25, 4.1, -0.15);
  parts.push(prepForMerge(mid));

  // Flat-topped caprock crown
  const cap = new THREE.CylinderGeometry(2.2, 2.4, 1.4, 7, 1);
  cap.rotateY(0.25);
  cap.translate(0.2, 6.2, -0.12);
  parts.push(prepForMerge(cap));

  // Flanking sandstone spire buttress
  const spire = new THREE.CylinderGeometry(0.85, 1.75, 4.2, 6, 1);
  spire.translate(-2.4, 2.1, 1.1);
  parts.push(prepForMerge(spire));

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Composite Desert Agave / Yucca Rosette (9 angled sculpted succulent blades + core)
 * Pivoted at bottom-center (Y = 0).
 */
function buildAgaveGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bladeCount = 9;
  for (let i = 0; i < bladeCount; i++) {
    const ang = (i / bladeCount) * Math.PI * 2;
    const tilt = i % 2 === 0 ? 0.58 : 0.92;
    const h = i % 2 === 0 ? 1.05 : 0.82;
    const blade = new THREE.ConeGeometry(0.15, h, 4);
    blade.scale(1.0, 1.0, 0.35);
    blade.translate(0, h * 0.5, 0);
    blade.rotateX(tilt);
    blade.rotateY(ang);
    parts.push(prepForMerge(blade));
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Composite Evergreen Pine Tree — split into Trunk Geometry, 4-Tiered Foliage Crown Geometry,
 * and Sculpted Alpine Snow-Cap Mantle Geometry so bark, pine boughs, and winter snow caps
 * each have authentic distinct PBR materials. All pivoted at bottom-center (Y = 0).
 */
function buildPineGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
  snowCapGeo: THREE.BufferGeometry;
} {
  // Trunk with flared base roots
  const trunkParts: THREE.BufferGeometry[] = [];
  const mainTrunk = new THREE.CylinderGeometry(0.14, 0.34, 4.6, 8, 1);
  mainTrunk.translate(0, 2.3, 0);
  trunkParts.push(prepForMerge(mainTrunk));

  const rootFlare = new THREE.CylinderGeometry(0.32, 0.55, 0.85, 7, 1);
  rootFlare.translate(0, 0.42, 0);
  trunkParts.push(prepForMerge(rootFlare));

  const trunkGeo = mergeGeometries(trunkParts, false);
  for (const p of trunkParts) p.dispose();

  // 4-tiered sculpted overlapping pine bough cones + matching perched snow-cap mantles
  const foliageParts: THREE.BufferGeometry[] = [];
  const snowCapParts: THREE.BufferGeometry[] = [];
  const tiers: [number, number, number, number][] = [
    // [radius, height, yCenter, rotOffset]
    [2.35, 3.0, 3.3, 0.0],
    [1.92, 2.8, 5.05, 0.42],
    [1.45, 2.55, 6.65, 0.85],
    [0.92, 2.2, 8.15, 0.25],
  ];
  for (const [rad, h, yc, rot] of tiers) {
    const tier = new THREE.ConeGeometry(rad, h, 8, 1);
    tier.rotateY(rot);
    tier.translate(0, yc, 0);
    foliageParts.push(prepForMerge(tier));

    // Upper snow blanket resting cleanly atop each bough tier without z-fighting
    const capH = h * 0.56;
    const capRad = rad * 0.62;
    const capY = yc + h * 0.25 + 0.05;
    const cap = new THREE.ConeGeometry(capRad, capH, 8, 1);
    cap.rotateY(rot + 0.14);
    cap.translate(0, capY, 0);
    snowCapParts.push(prepForMerge(cap));
  }

  const foliageGeo = mergeGeometries(foliageParts, false);
  for (const p of foliageParts) p.dispose();

  const snowCapGeo = mergeGeometries(snowCapParts, false);
  for (const p of snowCapParts) p.dispose();

  return { trunkGeo, foliageGeo, snowCapGeo };
}

/**
 * Composite Woodland Fern Cluster (7 arching outward fronds)
 * Pivoted at bottom-center (Y = 0).
 */
function buildFernGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const frondCount = 7;
  for (let i = 0; i < frondCount; i++) {
    const ang = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.15;
    const len = 0.85 + (i % 3) * 0.18;
    const frond = new THREE.ConeGeometry(0.24, len, 4);
    frond.scale(1.0, 1.0, 0.22);
    frond.translate(0, len * 0.5, 0);
    frond.rotateX(1.02 + (i % 2) * 0.16);
    frond.rotateY(ang);
    parts.push(prepForMerge(frond));
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Composite Multi-Rock Cluster (3 interlocked faceted boulders)
 * Pivoted at bottom-center (Y = 0).
 */
function buildRockClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const r1 = new THREE.DodecahedronGeometry(0.95, 1);
  r1.scale(1.25, 0.78, 1.05);
  r1.translate(0, 0.52, 0);
  parts.push(prepForMerge(r1));

  const r2 = new THREE.DodecahedronGeometry(0.62, 1);
  r2.scale(1.1, 0.72, 0.9);
  r2.translate(0.82, 0.34, 0.38);
  parts.push(prepForMerge(r2));

  const r3 = new THREE.DodecahedronGeometry(0.48, 0);
  r3.scale(1.0, 0.65, 1.15);
  r3.translate(-0.72, 0.26, -0.35);
  parts.push(prepForMerge(r3));

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Wind-sculpted Alpine Snowdrift / Powder Bank (3 overlapping low crescent mounds)
 * Pivoted at bottom-center (Y = 0).
 */
function buildSnowdriftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const mainBank = new THREE.IcosahedronGeometry(1.15, 1);
  mainBank.scale(1.48, 0.42, 0.88);
  mainBank.translate(0, 0.24, 0);
  parts.push(prepForMerge(mainBank));

  const tailBank = new THREE.IcosahedronGeometry(0.82, 1);
  tailBank.scale(1.35, 0.34, 0.75);
  tailBank.rotateY(0.32);
  tailBank.translate(0.98, 0.16, 0.28);
  parts.push(prepForMerge(tailBank));

  const crestBank = new THREE.IcosahedronGeometry(0.68, 1);
  crestBank.scale(1.22, 0.36, 0.72);
  crestBank.rotateY(-0.28);
  crestBank.translate(-0.76, 0.18, -0.22);
  parts.push(prepForMerge(crestBank));

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function generateSlots(
  count: number,
  seed: number,
  minOffset: number,
  maxOffset: number,
  minScale: number,
  maxScale: number,
): PropSlot[] {
  const rand = seededRand(seed);
  const slots: PropSlot[] = [];
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    // Evenly distribute Z with jitter so density stays rich everywhere along the trail
    const baseZ = ((i + rand() * 0.85) / count) * SPAN_Z;
    const trailOffset = minOffset + Math.pow(rand(), 1.15) * (maxOffset - minOffset);
    const scaleBase = minScale + rand() * (maxScale - minScale);
    const rotY = rand() * Math.PI * 2;
    slots.push({
      side,
      trailOffset,
      baseZ,
      scaleBase,
      rotY,
      cosRotY: Math.cos(rotY),
      sinRotY: Math.sin(rotY),
      swayPhase: rand() * Math.PI * 2,
    });
  }
  return slots;
}

function createColliderSlice(
  capacity: number,
  kind: PropColliderKind,
  radiusFactor: number,
): LayerColliderSlice {
  return {
    kind,
    radiusFactor,
    xs: new Float32Array(capacity),
    zs: new Float32Array(capacity),
    rs: new Float32Array(capacity),
    count: 0,
  };
}

export interface BiomePropsSystem {
  group: THREE.Group;
  update: (
    travelZ: number,
    broncoX: number,
    biomeProgress: number,
    waveRadius: number,
    waveDirection: number,
    time: number,
    fromBiome?: THREE.Vector3,
    toBiome?: THREE.Vector3,
    waveProgress?: number,
  ) => void;
  /** Zero-alloc spatial query returning active wrapped obstacles near (localX, localZ). */
  queryNearbyColliders: (
    localX: number,
    localZ: number,
    maxRadius: number,
    out: PropCollider[],
  ) => number;
  dispose: () => void;
}

export function createBiomePropsSystem(): BiomePropsSystem {
  const group = new THREE.Group();
  group.name = 'BiomePropsSystem';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const instancedMeshes: THREE.InstancedMesh[] = [];

  // --- Geometries ---
  const saguaroGeo = buildSaguaroGeometry();
  const mesaGeo = buildSandstoneMesaGeometry();
  const agaveGeo = buildAgaveGeometry();
  const {
    trunkGeo: pineTrunkGeo,
    foliageGeo: pineFoliageGeo,
    snowCapGeo: pineSnowCapGeo,
  } = buildPineGeometries();
  const fernGeo = buildFernGeometry();
  const rockGeo = buildRockClusterGeometry();
  const snowdriftGeo = buildSnowdriftGeometry();

  geometries.push(
    saguaroGeo,
    mesaGeo,
    agaveGeo,
    pineTrunkGeo,
    pineFoliageGeo,
    pineSnowCapGeo,
    fernGeo,
    rockGeo,
    snowdriftGeo,
  );

  // --- Materials (PBR with distinct roughness and color palettes) ---
  const saguaroMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.76,
    metalness: 0.04,
  });

  const mesaMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.03,
    flatShading: true,
  });

  const agaveMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.68,
    metalness: 0.05,
  });

  const desertRockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.04,
    flatShading: true,
  });

  const pineTrunkMat = new THREE.MeshStandardMaterial({
    color: 0x4b3626,
    roughness: 0.94,
    metalness: 0.02,
  });

  const pineFoliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.03,
    flatShading: true,
  });

  const pineSnowCapMat = new THREE.MeshStandardMaterial({
    color: 0xf0f7ff,
    roughness: 0.72,
    metalness: 0.02,
    flatShading: true,
  });

  const fernMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.04,
  });

  const forestRockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.06,
    flatShading: true,
  });

  const glacialRockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.64,
    metalness: 0.08,
    flatShading: true,
  });

  const snowdriftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.02,
  });

  materials.push(
    saguaroMat,
    mesaMat,
    agaveMat,
    desertRockMat,
    pineTrunkMat,
    pineFoliageMat,
    pineSnowCapMat,
    fernMat,
    forestRockMat,
    glacialRockMat,
    snowdriftMat,
  );

  // --- InstancedMeshes & Slots ---
  const saguaroSlots = generateSlots(42, 201, 6.2, 34, 0.75, 1.32);
  const mesaSlots = generateSlots(18, 307, 25, 58, 1.15, 2.25);
  const agaveSlots = generateSlots(56, 419, 4.4, 24, 0.7, 1.35);
  const desertRockSlots = generateSlots(36, 521, 5.2, 30, 0.65, 1.65);

  const pineSlots = generateSlots(88, 631, 6.4, 44, 0.82, 1.48);
  const fernSlots = generateSlots(72, 743, 4.2, 24, 0.78, 1.4);
  const forestRockSlots = generateSlots(34, 857, 5.4, 28, 0.7, 1.55);

  const glacialRockSlots = generateSlots(34, 967, 5.2, 30, 0.72, 1.65);
  const snowdriftSlots = generateSlots(42, 1087, 4.5, 28, 0.78, 1.55);

  // Pre-allocated zero-GC collider slices (one per prop family)
  const saguaroColliders = createColliderSlice(saguaroSlots.length, 'cactus', 0.56);
  const mesaColliders = createColliderSlice(mesaSlots.length, 'mesa', 4.1);
  const agaveColliders = createColliderSlice(agaveSlots.length, 'brush', 0.85);
  const desertRockColliders = createColliderSlice(desertRockSlots.length, 'rock', 1.15);
  const pineColliders = createColliderSlice(pineSlots.length, 'tree', 0.66);
  const fernColliders = createColliderSlice(fernSlots.length, 'brush', 0.85);
  const forestRockColliders = createColliderSlice(forestRockSlots.length, 'rock', 1.12);
  const glacialRockColliders = createColliderSlice(glacialRockSlots.length, 'rock', 1.16);
  const snowdriftColliders = createColliderSlice(snowdriftSlots.length, 'brush', 1.32);

  const allColliderSlices: LayerColliderSlice[] = [
    saguaroColliders,
    mesaColliders,
    agaveColliders,
    desertRockColliders,
    pineColliders,
    fernColliders,
    forestRockColliders,
    glacialRockColliders,
    snowdriftColliders,
  ];

  interface ColoredInstanced {
    mesh: THREE.InstancedMesh;
    slotColors: Float32Array;
    /** Signature of the slot order + frost tint last written into instanceColor. */
    colorSig: number;
  }

  const buildSlotColors = (count: number, palette: number[], seed: number): Float32Array => {
    const rand = seededRand(seed);
    const col = new THREE.Color();
    const out = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const hex = palette[Math.floor(rand() * palette.length)];
      col.setHex(hex);
      col.offsetHSL((rand() - 0.5) * 0.03, (rand() - 0.5) * 0.06, (rand() - 0.5) * 0.06);
      out[i * 3] = col.r;
      out[i * 3 + 1] = col.g;
      out[i * 3 + 2] = col.b;
    }
    return out;
  };

  const makeInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    count: number,
    castShadow: boolean,
    slotColors: Float32Array,
  ): ColoredInstanced => {
    const im = new THREE.InstancedMesh(geo, mat, count);
    im.castShadow = castShadow;
    im.receiveShadow = true;
    im.frustumCulled = false;
    im.count = 0;
    im.visible = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      col.setRGB(slotColors[i * 3], slotColors[i * 3 + 1], slotColors[i * 3 + 2]);
      im.setColorAt(i, col);
    }
    if (im.instanceColor) {
      im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.instanceColor.needsUpdate = true;
    }
    group.add(im);
    instancedMeshes.push(im);
    return { mesh: im, slotColors, colorSig: -1 };
  };

  // Shadow-frustum radius around vehicle (sun shadow camera is ±14m; 18m keeps long sunset shadows seamless)
  const SHADOW_FRUSTUM_HALF = 18;

  const saguaroColors = buildSlotColors(
    saguaroSlots.length,
    [0x4f7844, 0x5c844c, 0x476b3d, 0x628b52],
    1001,
  );
  const saguaroShadow = makeInstanced(
    saguaroGeo,
    saguaroMat,
    saguaroSlots.length,
    true,
    saguaroColors,
  );
  const saguaroFar = makeInstanced(
    saguaroGeo,
    saguaroMat,
    saguaroSlots.length,
    false,
    saguaroColors,
  );

  const mesaLayer = makeInstanced(
    mesaGeo,
    mesaMat,
    mesaSlots.length,
    false,
    buildSlotColors(mesaSlots.length, [0xb85e38, 0xc77044, 0xa85332, 0xcf804e], 1002),
  );
  const agaveLayer = makeInstanced(
    agaveGeo,
    agaveMat,
    agaveSlots.length,
    false,
    buildSlotColors(agaveSlots.length, [0x678861, 0x7b9869, 0x5d7a58, 0x899a62], 1003),
  );
  // Small ground rocks stay shadow-receivers only (skipping small boulders from shadow pass)
  const desertRockLayer = makeInstanced(
    rockGeo,
    desertRockMat,
    desertRockSlots.length,
    false,
    buildSlotColors(desertRockSlots.length, [0xb5683d, 0xc47d4e, 0x9c5534, 0xad6d45], 1004),
  );

  // Pine trunks sit underneath the 4-tier canopy; canopy casts the tree shadow
  const pineTrunkMesh = new THREE.InstancedMesh(pineTrunkGeo, pineTrunkMat, pineSlots.length);
  pineTrunkMesh.castShadow = false;
  pineTrunkMesh.receiveShadow = true;
  pineTrunkMesh.frustumCulled = false;
  pineTrunkMesh.count = 0;
  pineTrunkMesh.visible = false;
  pineTrunkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(pineTrunkMesh);
  instancedMeshes.push(pineTrunkMesh);

  // Alpine pine snow caps (compacted to count = 0 outside Snow biome)
  const pineSnowCapMesh = new THREE.InstancedMesh(pineSnowCapGeo, pineSnowCapMat, pineSlots.length);
  pineSnowCapMesh.castShadow = false;
  pineSnowCapMesh.receiveShadow = true;
  pineSnowCapMesh.frustumCulled = false;
  pineSnowCapMesh.count = 0;
  pineSnowCapMesh.visible = false;
  pineSnowCapMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(pineSnowCapMesh);
  instancedMeshes.push(pineSnowCapMesh);

  const pineFoliageColors = buildSlotColors(
    pineSlots.length,
    [0x244a32, 0x2d593b, 0x1e3f2b, 0x356440, 0x285038],
    1005,
  );
  const pineFoliageShadow = makeInstanced(
    pineFoliageGeo,
    pineFoliageMat,
    pineSlots.length,
    true,
    pineFoliageColors,
  );
  const pineFoliageFar = makeInstanced(
    pineFoliageGeo,
    pineFoliageMat,
    pineSlots.length,
    false,
    pineFoliageColors,
  );

  const fernLayer = makeInstanced(
    fernGeo,
    fernMat,
    fernSlots.length,
    false,
    buildSlotColors(fernSlots.length, [0x3c763e, 0x4b8744, 0x336538, 0x59934c], 1006),
  );
  const forestRockLayer = makeInstanced(
    rockGeo,
    forestRockMat,
    forestRockSlots.length,
    false,
    buildSlotColors(forestRockSlots.length, [0x56635b, 0x4c5851, 0x646f65, 0x465249], 1007),
  );

  // Snow-biome Glacial Boulders & Sculpted Snowdrifts
  const glacialRockLayer = makeInstanced(
    rockGeo,
    glacialRockMat,
    glacialRockSlots.length,
    false,
    buildSlotColors(glacialRockSlots.length, [0x8fa4b8, 0xa2b6c8, 0x7b8fa3, 0xc2d4e2], 1008),
  );
  const snowdriftLayer = makeInstanced(
    snowdriftGeo,
    snowdriftMat,
    snowdriftSlots.length,
    false,
    buildSlotColors(snowdriftSlots.length, [0xeaf4fc, 0xdfeef9, 0xf4faff, 0xd4e6f5], 1009),
  );

  // Zero-GC scratch for the deferred instanceColor rewrite (sized to the largest layer)
  const maxSlotCount = Math.max(
    saguaroSlots.length,
    mesaSlots.length,
    agaveSlots.length,
    desertRockSlots.length,
    pineSlots.length,
    fernSlots.length,
    forestRockSlots.length,
    glacialRockSlots.length,
    snowdriftSlots.length,
  );
  const slotBucketScratch = new Uint8Array(maxSlotCount);
  const slotFrostScratch = new Float32Array(maxSlotCount);

  function wrapLocalZ(baseZ: number, travelZ: number): number {
    // Seamless wrap into [-HALF_SPAN_Z, +HALF_SPAN_Z)
    const shifted = (((baseZ + travelZ) % SPAN_Z) + SPAN_Z) % SPAN_Z;
    return shifted - HALF_SPAN_Z;
  }

  function writeTransform(
    arr: Float32Array,
    o: number,
    localX: number,
    posY: number,
    localZ: number,
    cosY: number,
    sinY: number,
    finalScale: number,
    yScale: number,
    hasSway: boolean,
    timeFreq: number,
    swayPhase: number,
    windSwayAmp: number,
    pop: number,
  ): void {
    if (!hasSway) {
      // Fast direct yaw-only transform for static mesas, boulders & snowdrifts (no Euler/Quaternion overhead)
      arr[o] = cosY * finalScale;
      arr[o + 1] = 0;
      arr[o + 2] = -sinY * finalScale;
      arr[o + 3] = 0;
      arr[o + 4] = 0;
      arr[o + 5] = yScale;
      arr[o + 6] = 0;
      arr[o + 7] = 0;
      arr[o + 8] = sinY * finalScale;
      arr[o + 9] = 0;
      arr[o + 10] = cosY * finalScale;
      arr[o + 11] = 0;
      arr[o + 12] = localX;
      arr[o + 13] = posY;
      arr[o + 14] = localZ;
      arr[o + 15] = 1;
    } else {
      // Analytic column-major form of Euler XYZ (rx = sway * 0.55, ry = yaw, rz = sway) using the
      // small-angle cos/sin of the sway tilt (|sway| <= ~0.05 rad): no Euler/Quaternion/Matrix4.
      const sway = Math.sin(timeFreq + swayPhase) * windSwayAmp * pop;
      const sx = sway * 0.55;
      const sz = sway;
      arr[o] = cosY * finalScale;
      arr[o + 1] = (sz + sx * sinY) * finalScale;
      arr[o + 2] = (sx * sz - sinY) * finalScale;
      arr[o + 3] = 0;
      arr[o + 4] = -cosY * sz * yScale;
      arr[o + 5] = (1 - sx * sz * sinY) * yScale;
      arr[o + 6] = (sx + sz * sinY) * yScale;
      arr[o + 7] = 0;
      arr[o + 8] = sinY * finalScale;
      arr[o + 9] = -sx * cosY * finalScale;
      arr[o + 10] = cosY * finalScale;
      arr[o + 11] = 0;
      arr[o + 12] = localX;
      arr[o + 13] = posY;
      arr[o + 14] = localZ;
      arr[o + 15] = 1;
    }
  }

  function writeInstanceColor(
    dst: Float32Array,
    dstC: number,
    slotColors: Float32Array,
    ci: number,
    frostMix: number,
  ): void {
    if (frostMix > 0.004) {
      dst[dstC] = slotColors[ci] + (_ALPINE_FROST_R - slotColors[ci]) * frostMix;
      dst[dstC + 1] = slotColors[ci + 1] + (_ALPINE_FROST_G - slotColors[ci + 1]) * frostMix;
      dst[dstC + 2] = slotColors[ci + 2] + (_ALPINE_FROST_B - slotColors[ci + 2]) * frostMix;
    } else {
      dst[dstC] = slotColors[ci];
      dst[dstC + 1] = slotColors[ci + 1];
      dst[dstC + 2] = slotColors[ci + 2];
    }
  }

  function evalLocalWeights(
    localX: number,
    localZ: number,
    broncoX: number,
    biomeProgress: number,
    waveRadius: number,
    waveDirection: number,
    fromBiome?: THREE.Vector3,
    toBiome?: THREE.Vector3,
    waveProgress?: number,
  ): THREE.Vector3 {
    if (fromBiome && toBiome) {
      return getLocalBiomeWeights(
        localX,
        localZ,
        broncoX,
        fromBiome,
        toBiome,
        waveProgress ?? biomeProgress,
        waveRadius,
        _localWeights,
      );
    }
    const f = getLocalBiomeFactor(
      localX,
      localZ,
      broncoX,
      biomeProgress,
      waveRadius,
      waveDirection,
    );
    return _localWeights.set(1 - f, f, 0);
  }

  function updateLayer(
    layer: ColoredInstanced,
    slots: PropSlot[],
    colliderSlice: LayerColliderSlice,
    travelZ: number,
    broncoX: number,
    biomeProgress: number,
    waveRadius: number,
    waveDirection: number,
    presenceMode: BiomePresenceMode,
    time: number,
    windSwayAmp: number,
    sinkOffset: number,
    fromBiome?: THREE.Vector3,
    toBiome?: THREE.Vector3,
    waveProgress?: number,
    farLayer?: ColoredInstanced,
    coupledMesh?: THREE.InstancedMesh,
    snowCapMesh?: THREE.InstancedMesh,
  ) {
    const primaryMesh = layer.mesh;
    const primaryArr = primaryMesh.instanceMatrix.array as Float32Array;
    const primaryCol = primaryMesh.instanceColor
      ? (primaryMesh.instanceColor.array as Float32Array)
      : null;
    const farMesh = farLayer ? farLayer.mesh : null;
    const farArr = farMesh ? (farMesh.instanceMatrix.array as Float32Array) : null;
    const farCol = farMesh?.instanceColor
      ? (farMesh.instanceColor.array as Float32Array)
      : null;
    const coupledArr = coupledMesh ? (coupledMesh.instanceMatrix.array as Float32Array) : null;
    const snowCapArr = snowCapMesh ? (snowCapMesh.instanceMatrix.array as Float32Array) : null;
    const slotColors = layer.slotColors;

    const twistDir = presenceMode === 'desert' ? 0.45 : -0.45;
    const hasSway = windSwayAmp > 0;
    const timeFreq = time * 1.45;
    const waveProg = waveProgress ?? biomeProgress;
    // Mid-transfer: emerging/shrinking props must not double the shadow-pass instance count
    const activeWave = waveProg > 0.001 && waveProg < 0.999;
    // Mesas stay visible at any distance; every other family culls far-behind-camera props
    const cullBehind = colliderSlice.kind !== 'mesa';

    let primaryCount = 0;
    let farCount = 0;
    let coupledCount = 0;
    let snowCapCount = 0;
    let colCount = 0;
    let primarySig = 0;
    let farSig = 0;

    const bucketScratch = slotBucketScratch;
    const frostScratch = slotFrostScratch;
    const colXs = colliderSlice.xs;
    const colZs = colliderSlice.zs;
    const colRs = colliderSlice.rs;
    const radiusFactor = colliderSlice.radiusFactor;

    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      const localZ = wrapLocalZ(s.baseZ, travelZ);
      // Far-behind-camera cull: these props are invisible from every camera preset and are never
      // reached by the ±14m collider queries, so skip biome/terrain evaluation and matrix writing
      if (cullBehind && localZ > BEHIND_CULL_Z) {
        bucketScratch[i] = 0;
        continue;
      }
      const wz = localZ - travelZ;
      const trailX = getTrailCenterX(wz);
      const localX = trailX + s.side * s.trailOffset;

      const w = evalLocalWeights(
        localX,
        localZ,
        broncoX,
        biomeProgress,
        waveRadius,
        waveDirection,
        fromBiome,
        toBiome,
        waveProgress,
      );

      let rawPresence: number;
      if (presenceMode === 'desert') {
        rawPresence = w.x;
      } else if (presenceMode === 'forest') {
        rawPresence = w.y;
      } else if (presenceMode === 'snow') {
        rawPresence = w.z;
      } else {
        rawPresence = Math.min(1, w.y + w.z);
      }

      const pop = springEmerge(rawPresence);

      // Compact out hidden instances instead of submitting degenerate zero-scale matrices
      if (pop <= 0.002) {
        bucketScratch[i] = 0;
        continue;
      }

      const groundY = getTerrainHeight(localX, localZ, travelZ, w.y, w);
      const clampedPop = pop < 1 ? pop : 1;
      const invPop = 1 - clampedPop;
      // Graceful rise from earth as the biome wave passes over this prop
      const emergeLift = invPop * -sinkOffset;
      const finalScale = s.scaleBase * pop;
      // Subtle vertical stretch during emergence makes sprouting trees & cacti feel magical
      const yScale = finalScale * (0.85 + 0.15 * clampedPop);
      const posY = groundY - 0.14 + emergeLift;

      // Record active collider when prop is meaningfully emerged
      if (pop > 0.18) {
        colXs[colCount] = localX;
        colZs[colCount] = localZ;
        colRs[colCount] = finalScale * radiusFactor;
        colCount++;
      }

      // Snow-dusted alpine pine color frost tint when pine sits inside snow weight
      const snowRatio =
        presenceMode === 'forestOrSnow' && rawPresence > 0.001
          ? Math.min(1, w.z / rawPresence)
          : 0;
      const frostMix = snowRatio * 0.56;
      const frostQ = frostMix > 0.004 ? Math.round(frostMix * 255) | 0 : 0;

      // Only the twist during emergence needs fresh trig; settled props reuse the cached yaw
      let cosY: number;
      let sinY: number;
      if (invPop < 0.0005) {
        cosY = s.cosRotY;
        sinY = s.sinRotY;
      } else {
        const yaw = s.rotY + invPop * twistDir;
        cosY = Math.cos(yaw);
        sinY = Math.sin(yaw);
      }

      const isNearShadow =
        !farArr ||
        (Math.abs(localX - broncoX) <= SHADOW_FRUSTUM_HALF &&
          Math.abs(localZ) <= SHADOW_FRUSTUM_HALF &&
          (!activeWave || pop > 0.35));

      frostScratch[i] = frostMix;
      let srcArr: Float32Array;
      let srcOffset: number;

      if (isNearShadow) {
        srcOffset = primaryCount * 16;
        srcArr = primaryArr;
        bucketScratch[i] = 1;
        primarySig = (Math.imul(primarySig, 31) + (i + 1) + frostQ * 131) | 0;
        writeTransform(
          primaryArr,
          srcOffset,
          localX,
          posY,
          localZ,
          cosY,
          sinY,
          finalScale,
          yScale,
          hasSway,
          timeFreq,
          s.swayPhase,
          windSwayAmp,
          pop,
        );
        primaryCount++;
      } else {
        srcOffset = farCount * 16;
        srcArr = farArr;
        bucketScratch[i] = 2;
        farSig = (Math.imul(farSig, 31) + (i + 1) + frostQ * 131) | 0;
        writeTransform(
          farArr,
          srcOffset,
          localX,
          posY,
          localZ,
          cosY,
          sinY,
          finalScale,
          yScale,
          hasSway,
          timeFreq,
          s.swayPhase,
          windSwayAmp,
          pop,
        );
        farCount++;
      }

      if (coupledArr) {
        const co = coupledCount * 16;
        for (let k = 0; k < 16; k++) coupledArr[co + k] = srcArr[srcOffset + k];
        coupledCount++;
      }

      // Compacted snow-cap instances on pines inside Snow biome
      if (snowCapArr && w.z > 0.015) {
        const capPop = springEmerge(w.z);
        if (capPop > 0.02) {
          const capScaleXZ = finalScale * (0.72 + 0.30 * capPop);
          const capScaleY = yScale * (0.76 + 0.26 * capPop);
          const so = snowCapCount * 16;
          writeTransform(
            snowCapArr,
            so,
            localX,
            posY,
            localZ,
            cosY,
            sinY,
            capScaleXZ,
            capScaleY,
            hasSway,
            timeFreq,
            s.swayPhase,
            windSwayAmp,
            pop,
          );
          snowCapCount++;
        }
      }
    }

    colliderSlice.count = colCount;

    // Deferred instanceColor rewrite: only when the compacted slot order or frost tint changed,
    // so steady-state layers stop re-uploading the whole color buffer every frame.
    const primaryColorsChanged = primaryCol !== null && primarySig !== layer.colorSig;
    const farColorsChanged = farCol !== null && farLayer !== undefined && farSig !== farLayer.colorSig;
    if (primaryColorsChanged || farColorsChanged) {
      let pIdx = 0;
      let fIdx = 0;
      for (let i = 0; i < slots.length; i++) {
        const bucket = bucketScratch[i];
        if (bucket === 0) continue;
        if (bucket === 1) {
          if (primaryCol) {
            writeInstanceColor(primaryCol, pIdx * 3, slotColors, i * 3, frostScratch[i]);
          }
          pIdx++;
        } else {
          if (farCol) {
            writeInstanceColor(farCol, fIdx * 3, slotColors, i * 3, frostScratch[i]);
          }
          fIdx++;
        }
      }
      if (primaryColorsChanged) layer.colorSig = primarySig;
      if (farColorsChanged && farLayer) farLayer.colorSig = farSig;
    }

    primaryMesh.count = primaryCount;
    primaryMesh.visible = primaryCount > 0;
    if (primaryCount > 0) {
      primaryMesh.instanceMatrix.clearUpdateRanges();
      primaryMesh.instanceMatrix.addUpdateRange(0, primaryCount * 16);
      primaryMesh.instanceMatrix.needsUpdate = true;
      if (primaryColorsChanged && primaryMesh.instanceColor) {
        primaryMesh.instanceColor.clearUpdateRanges();
        primaryMesh.instanceColor.addUpdateRange(0, primaryCount * 3);
        primaryMesh.instanceColor.needsUpdate = true;
      }
    }

    if (farMesh) {
      farMesh.count = farCount;
      farMesh.visible = farCount > 0;
      if (farCount > 0) {
        farMesh.instanceMatrix.clearUpdateRanges();
        farMesh.instanceMatrix.addUpdateRange(0, farCount * 16);
        farMesh.instanceMatrix.needsUpdate = true;
        if (farColorsChanged && farMesh.instanceColor) {
          farMesh.instanceColor.clearUpdateRanges();
          farMesh.instanceColor.addUpdateRange(0, farCount * 3);
          farMesh.instanceColor.needsUpdate = true;
        }
      }
    }

    if (coupledMesh) {
      coupledMesh.count = coupledCount;
      coupledMesh.visible = coupledCount > 0;
      if (coupledCount > 0) {
        coupledMesh.instanceMatrix.clearUpdateRanges();
        coupledMesh.instanceMatrix.addUpdateRange(0, coupledCount * 16);
        coupledMesh.instanceMatrix.needsUpdate = true;
      }
    }

    if (snowCapMesh) {
      snowCapMesh.count = snowCapCount;
      snowCapMesh.visible = snowCapCount > 0;
      if (snowCapCount > 0) {
        snowCapMesh.instanceMatrix.clearUpdateRanges();
        snowCapMesh.instanceMatrix.addUpdateRange(0, snowCapCount * 16);
        snowCapMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  let prevTravelZ = Number.NaN;
  let prevBroncoX = Number.NaN;
  let prevBiomeProgress = Number.NaN;
  let prevWaveRadius = Number.NaN;
  let prevWaveDirection = 0;
  let prevWaveProgress = Number.NaN;
  const prevFromBiome = new THREE.Vector3(-1, -1, -1);
  const prevToBiome = new THREE.Vector3(-1, -1, -1);
  let prevTime = Number.NaN;
  let prevDesertVisible = false;
  let prevForestVisible = false;
  let prevPineVisible = false;
  let prevSnowVisible = false;

  return {
    group,
    update: (
      travelZ: number,
      broncoX: number,
      biomeProgress: number,
      waveRadius: number,
      waveDirection: number,
      time: number,
      fromBiome?: THREE.Vector3,
      toBiome?: THREE.Vector3,
      waveProgress?: number,
    ) => {
      let desertVisible: boolean;
      let forestVisible: boolean;
      let snowVisible: boolean;

      if (fromBiome && toBiome) {
        const wp = waveProgress ?? biomeProgress;
        if (wp <= 0.0005) {
          desertVisible = fromBiome.x > 0.0005;
          forestVisible = fromBiome.y > 0.0005;
          snowVisible = fromBiome.z > 0.0005;
        } else if (wp >= 0.9995) {
          desertVisible = toBiome.x > 0.0005;
          forestVisible = toBiome.y > 0.0005;
          snowVisible = toBiome.z > 0.0005;
        } else {
          desertVisible = fromBiome.x > 0.0005 || toBiome.x > 0.0005;
          forestVisible = fromBiome.y > 0.0005 || toBiome.y > 0.0005;
          snowVisible = fromBiome.z > 0.0005 || toBiome.z > 0.0005;
        }
      } else {
        desertVisible = biomeProgress < 0.9995;
        forestVisible = biomeProgress > 0.0005;
        snowVisible = false;
      }
      const pineVisible = forestVisible || snowVisible;

      if (!desertVisible) {
        saguaroShadow.mesh.visible = false;
        saguaroShadow.mesh.count = 0;
        saguaroFar.mesh.visible = false;
        saguaroFar.mesh.count = 0;
        mesaLayer.mesh.visible = false;
        mesaLayer.mesh.count = 0;
        agaveLayer.mesh.visible = false;
        agaveLayer.mesh.count = 0;
        desertRockLayer.mesh.visible = false;
        desertRockLayer.mesh.count = 0;
        saguaroColliders.count = 0;
        mesaColliders.count = 0;
        agaveColliders.count = 0;
        desertRockColliders.count = 0;
      }

      if (!pineVisible) {
        pineTrunkMesh.visible = false;
        pineTrunkMesh.count = 0;
        pineFoliageShadow.mesh.visible = false;
        pineFoliageShadow.mesh.count = 0;
        pineFoliageFar.mesh.visible = false;
        pineFoliageFar.mesh.count = 0;
        pineSnowCapMesh.visible = false;
        pineSnowCapMesh.count = 0;
        pineColliders.count = 0;
      } else if (!snowVisible) {
        pineSnowCapMesh.visible = false;
        pineSnowCapMesh.count = 0;
      }

      if (!forestVisible) {
        fernLayer.mesh.visible = false;
        fernLayer.mesh.count = 0;
        forestRockLayer.mesh.visible = false;
        forestRockLayer.mesh.count = 0;
        fernColliders.count = 0;
        forestRockColliders.count = 0;
      }

      if (!snowVisible) {
        glacialRockLayer.mesh.visible = false;
        glacialRockLayer.mesh.count = 0;
        snowdriftLayer.mesh.visible = false;
        snowdriftLayer.mesh.count = 0;
        glacialRockColliders.count = 0;
        snowdriftColliders.count = 0;
      }

      const wpVal = waveProgress ?? biomeProgress;
      const weightsChanged = fromBiome && toBiome
        ? Math.abs(fromBiome.x - prevFromBiome.x) > 1e-5 ||
          Math.abs(fromBiome.y - prevFromBiome.y) > 1e-5 ||
          Math.abs(fromBiome.z - prevFromBiome.z) > 1e-5 ||
          Math.abs(toBiome.x - prevToBiome.x) > 1e-5 ||
          Math.abs(toBiome.y - prevToBiome.y) > 1e-5 ||
          Math.abs(toBiome.z - prevToBiome.z) > 1e-5 ||
          Math.abs(wpVal - prevWaveProgress) > 1e-5
        : prevFromBiome.x >= 0;

      const spatialChanged =
        Number.isNaN(prevTravelZ) ||
        Math.abs(travelZ - prevTravelZ) > 1e-5 ||
        Math.abs(broncoX - prevBroncoX) > 1e-5 ||
        Math.abs(biomeProgress - prevBiomeProgress) > 1e-5 ||
        Math.abs(waveRadius - prevWaveRadius) > 1e-4 ||
        waveDirection !== prevWaveDirection ||
        weightsChanged;
      const timeChanged = Number.isNaN(prevTime) || Math.abs(time - prevTime) > 1e-6;

      // Desert layers (skipped completely outside Desert; static layers skipped when stationary)
      if (desertVisible) {
        const forceDesert = !prevDesertVisible;
        if (forceDesert || spatialChanged || timeChanged) {
          updateLayer(
            saguaroShadow,
            saguaroSlots,
            saguaroColliders,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            'desert',
            time,
            0.006,
            1.8,
            fromBiome,
            toBiome,
            waveProgress,
            saguaroFar,
          );
          updateLayer(
            agaveLayer,
            agaveSlots,
            agaveColliders,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            'desert',
            time,
            0.025,
            0.55,
            fromBiome,
            toBiome,
            waveProgress,
          );
        }
        if (forceDesert || spatialChanged) {
          updateLayer(
            mesaLayer,
            mesaSlots,
            mesaColliders,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            'desert',
            time,
            0,
            4.2,
            fromBiome,
            toBiome,
            waveProgress,
          );
          updateLayer(
            desertRockLayer,
            desertRockSlots,
            desertRockColliders,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            'desert',
            time,
            0,
            0.95,
            fromBiome,
            toBiome,
            waveProgress,
          );
        }
      }

      // Evergreen Pine layers (shared by Forest + Snow; frost tint + snow caps activate in Snow)
      if (pineVisible) {
        const forcePine = !prevPineVisible || snowVisible !== prevSnowVisible;
        if (forcePine || spatialChanged || timeChanged) {
          updateLayer(
            pineFoliageShadow,
            pineSlots,
            pineColliders,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            'forestOrSnow',
            time,
            0.022,
            2.8,
            fromBiome,
            toBiome,
            waveProgress,
            pineFoliageFar,
            pineTrunkMesh,
            snowVisible ? pineSnowCapMesh : undefined,
          );
        }
      }

      // Forest-only undergrowth & mossy rocks
      if (forestVisible) {
        const forceForest = !prevForestVisible;
        if (forceForest || spatialChanged || timeChanged) {
          updateLayer(
            fernLayer,
            fernSlots,
            fernColliders,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            'forest',
            time,
            0.045,
            0.45,
            fromBiome,
            toBiome,
            waveProgress,
          );
        }
        if (forceForest || spatialChanged) {
          updateLayer(
            forestRockLayer,
            forestRockSlots,
            forestRockColliders,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            'forest',
            time,
            0,
            0.9,
            fromBiome,
            toBiome,
            waveProgress,
          );
        }
      }

      // Snow-only glacial boulders & wind-carved snowdrifts
      if (snowVisible) {
        const forceSnow = !prevSnowVisible;
        if (forceSnow || spatialChanged) {
          updateLayer(
            glacialRockLayer,
            glacialRockSlots,
            glacialRockColliders,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            'snow',
            time,
            0,
            0.92,
            fromBiome,
            toBiome,
            waveProgress,
          );
          updateLayer(
            snowdriftLayer,
            snowdriftSlots,
            snowdriftColliders,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            'snow',
            time,
            0,
            0.52,
            fromBiome,
            toBiome,
            waveProgress,
          );
        }
      }

      prevTravelZ = travelZ;
      prevBroncoX = broncoX;
      prevBiomeProgress = biomeProgress;
      prevWaveRadius = waveRadius;
      prevWaveDirection = waveDirection;
      prevWaveProgress = wpVal;
      if (fromBiome && toBiome) {
        prevFromBiome.copy(fromBiome);
        prevToBiome.copy(toBiome);
      } else {
        prevFromBiome.set(-1, -1, -1);
        prevToBiome.set(-1, -1, -1);
      }
      prevTime = time;
      prevDesertVisible = desertVisible;
      prevForestVisible = forestVisible;
      prevPineVisible = pineVisible;
      prevSnowVisible = snowVisible;
    },
    queryNearbyColliders: (
      localX: number,
      localZ: number,
      maxRadius: number,
      out: PropCollider[],
    ): number => {
      let written = 0;
      for (let s = 0; s < allColliderSlices.length; s++) {
        const slice = allColliderSlices[s];
        const count = slice.count;
        if (count === 0) continue;
        const xs = slice.xs;
        const zs = slice.zs;
        const rs = slice.rs;
        const kind = slice.kind;

        for (let i = 0; i < count; i++) {
          const cx = xs[i];
          const cz = zs[i];
          const cr = rs[i];
          const reach = maxRadius + cr;
          const dx = cx - localX;
          const dz = cz - localZ;
          if (dx * dx + dz * dz <= reach * reach) {
            if (written < out.length) {
              const slot = out[written];
              slot.x = cx;
              slot.z = cz;
              slot.radius = cr;
              slot.kind = kind;
            } else {
              out.push({ x: cx, z: cz, radius: cr, kind });
            }
            written++;
          }
        }
      }
      return written;
    },
    dispose: () => {
      for (const im of instancedMeshes) im.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
