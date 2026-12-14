import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getLocalBiomeFactor, getTerrainHeight, getTrailCenterX } from './terrain';

const SPAN_Z = 144;
const HALF_SPAN_Z = SPAN_Z * 0.5;

// Pre-allocated scratch objects — zero GC inside update loop
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _mat4 = new THREE.Matrix4();

interface PropSlot {
  side: number; // -1 left, +1 right
  trailOffset: number; // perpendicular offset from trail centerline
  baseZ: number; // initial world Z in [0, SPAN_Z)
  scaleBase: number;
  rotY: number;
  swayPhase: number;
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
 * Composite Evergreen Pine Tree — split into Trunk Geometry & 4-Tiered Foliage Crown Geometry
 * so bark (warm dark brown, roughness 0.92) and pine boughs (rich cedar/spruce, roughness 0.82)
 * have authentic distinct materials! Both pivoted at bottom-center (Y = 0).
 */
function buildPineGeometries(): { trunkGeo: THREE.BufferGeometry; foliageGeo: THREE.BufferGeometry } {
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

  // 4-tiered sculpted overlapping pine bough cones
  const foliageParts: THREE.BufferGeometry[] = [];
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
  }

  const foliageGeo = mergeGeometries(foliageParts, false);
  for (const p of foliageParts) p.dispose();

  return { trunkGeo, foliageGeo };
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
    slots.push({
      side,
      trailOffset,
      baseZ,
      scaleBase,
      rotY: rand() * Math.PI * 2,
      swayPhase: rand() * Math.PI * 2,
    });
  }
  return slots;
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
  ) => void;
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
  const { trunkGeo: pineTrunkGeo, foliageGeo: pineFoliageGeo } = buildPineGeometries();
  const fernGeo = buildFernGeometry();
  const rockGeo = buildRockClusterGeometry();

  geometries.push(saguaroGeo, mesaGeo, agaveGeo, pineTrunkGeo, pineFoliageGeo, fernGeo, rockGeo);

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

  materials.push(
    saguaroMat,
    mesaMat,
    agaveMat,
    desertRockMat,
    pineTrunkMat,
    pineFoliageMat,
    fernMat,
    forestRockMat,
  );

  // --- InstancedMeshes & Slots ---
  const saguaroSlots = generateSlots(42, 201, 6.2, 34, 0.75, 1.32);
  const mesaSlots = generateSlots(18, 307, 25, 58, 1.15, 2.25);
  const agaveSlots = generateSlots(56, 419, 4.4, 24, 0.7, 1.35);
  const desertRockSlots = generateSlots(36, 521, 5.2, 30, 0.65, 1.65);

  const pineSlots = generateSlots(88, 631, 6.4, 44, 0.82, 1.48);
  const fernSlots = generateSlots(72, 743, 4.2, 24, 0.78, 1.4);
  const forestRockSlots = generateSlots(34, 857, 5.4, 28, 0.7, 1.55);

  interface ColoredInstanced {
    mesh: THREE.InstancedMesh;
    slotColors: Float32Array;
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
    return { mesh: im, slotColors };
  };

  // Shadow-frustum radius around Bronco (sun shadow camera is ±14m; 22m keeps long sunset shadows seamless)
  const SHADOW_FRUSTUM_HALF = 22;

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
  // Small ground rocks stay shadow-receivers only (skipping 70+ small boulders from shadow pass)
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
  group.add(pineTrunkMesh);
  instancedMeshes.push(pineTrunkMesh);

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
    yaw: number,
    finalScale: number,
    yScale: number,
    hasSway: boolean,
    timeFreq: number,
    swayPhase: number,
    windSwayAmp: number,
    pop: number,
  ): void {
    if (!hasSway) {
      // Fast direct yaw-only transform for static mesas & boulders (no Euler/Quaternion overhead)
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      arr[o] = cy * finalScale;
      arr[o + 1] = 0;
      arr[o + 2] = -sy * finalScale;
      arr[o + 3] = 0;
      arr[o + 4] = 0;
      arr[o + 5] = yScale;
      arr[o + 6] = 0;
      arr[o + 7] = 0;
      arr[o + 8] = sy * finalScale;
      arr[o + 9] = 0;
      arr[o + 10] = cy * finalScale;
      arr[o + 11] = 0;
      arr[o + 12] = localX;
      arr[o + 13] = posY;
      arr[o + 14] = localZ;
      arr[o + 15] = 1;
    } else {
      const sway = Math.sin(timeFreq + swayPhase) * windSwayAmp * pop;
      _pos.set(localX, posY, localZ);
      _euler.set(sway * 0.55, yaw, sway);
      _quat.setFromEuler(_euler);
      _scale.set(finalScale, yScale, finalScale);
      _mat4.compose(_pos, _quat, _scale);
      const e = _mat4.elements;
      for (let k = 0; k < 16; k++) arr[o + k] = e[k];
    }
  }

  function updateLayer(
    layer: ColoredInstanced,
    slots: PropSlot[],
    travelZ: number,
    broncoX: number,
    biomeProgress: number,
    waveRadius: number,
    waveDirection: number,
    isForestProp: boolean,
    time: number,
    windSwayAmp: number,
    sinkOffset: number,
    farLayer?: ColoredInstanced,
    coupledMesh?: THREE.InstancedMesh,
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
    const slotColors = layer.slotColors;

    const twistDir = isForestProp ? -0.45 : 0.45;
    const hasSway = windSwayAmp > 0;
    const timeFreq = time * 1.45;

    let primaryCount = 0;
    let farCount = 0;
    let coupledCount = 0;

    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      const localZ = wrapLocalZ(s.baseZ, travelZ);
      const wz = localZ - travelZ;
      const trailX = getTrailCenterX(wz);
      const localX = trailX + s.side * s.trailOffset;

      const localMorph = getLocalBiomeFactor(
        localX,
        localZ,
        broncoX,
        biomeProgress,
        waveRadius,
        waveDirection,
      );
      const rawPresence = isForestProp ? localMorph : 1 - localMorph;
      const pop = springEmerge(rawPresence);

      // Compact out hidden instances instead of submitting degenerate zero-scale matrices
      if (pop <= 0.002) continue;

      const groundY = getTerrainHeight(localX, localZ, travelZ, localMorph);
      const clampedPop = pop < 1 ? pop : 1;
      const invPop = 1 - clampedPop;
      // Graceful rise from earth as the biome wave passes over this prop
      const emergeLift = invPop * -sinkOffset;
      const yaw = s.rotY + invPop * twistDir;
      const finalScale = s.scaleBase * pop;
      // Subtle vertical stretch during emergence makes sprouting trees & cacti feel magical
      const yScale = finalScale * (0.85 + 0.15 * clampedPop);
      const posY = groundY - 0.14 + emergeLift;

      const isNearShadow =
        !farArr ||
        (Math.abs(localX - broncoX) <= SHADOW_FRUSTUM_HALF &&
          Math.abs(localZ) <= SHADOW_FRUSTUM_HALF);

      const ci = i * 3;
      if (isNearShadow) {
        const o = primaryCount * 16;
        writeTransform(
          primaryArr,
          o,
          localX,
          posY,
          localZ,
          yaw,
          finalScale,
          yScale,
          hasSway,
          timeFreq,
          s.swayPhase,
          windSwayAmp,
          pop,
        );
        if (primaryCol) {
          const dstC = primaryCount * 3;
          primaryCol[dstC] = slotColors[ci];
          primaryCol[dstC + 1] = slotColors[ci + 1];
          primaryCol[dstC + 2] = slotColors[ci + 2];
        }
        if (coupledArr) {
          const co = coupledCount * 16;
          for (let k = 0; k < 16; k++) coupledArr[co + k] = primaryArr[o + k];
          coupledCount++;
        }
        primaryCount++;
      } else {
        const o = farCount * 16;
        writeTransform(
          farArr,
          o,
          localX,
          posY,
          localZ,
          yaw,
          finalScale,
          yScale,
          hasSway,
          timeFreq,
          s.swayPhase,
          windSwayAmp,
          pop,
        );
        if (farCol) {
          const dstC = farCount * 3;
          farCol[dstC] = slotColors[ci];
          farCol[dstC + 1] = slotColors[ci + 1];
          farCol[dstC + 2] = slotColors[ci + 2];
        }
        if (coupledArr) {
          const co = coupledCount * 16;
          for (let k = 0; k < 16; k++) coupledArr[co + k] = farArr[o + k];
          coupledCount++;
        }
        farCount++;
      }
    }

    primaryMesh.count = primaryCount;
    primaryMesh.visible = primaryCount > 0;
    if (primaryCount > 0) {
      primaryMesh.instanceMatrix.needsUpdate = true;
      if (primaryMesh.instanceColor) primaryMesh.instanceColor.needsUpdate = true;
    }

    if (farMesh) {
      farMesh.count = farCount;
      farMesh.visible = farCount > 0;
      if (farCount > 0) {
        farMesh.instanceMatrix.needsUpdate = true;
        if (farMesh.instanceColor) farMesh.instanceColor.needsUpdate = true;
      }
    }

    if (coupledMesh) {
      coupledMesh.count = coupledCount;
      coupledMesh.visible = coupledCount > 0;
      if (coupledCount > 0) {
        coupledMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  let prevTravelZ = Number.NaN;
  let prevBroncoX = Number.NaN;
  let prevBiomeProgress = Number.NaN;
  let prevWaveRadius = Number.NaN;
  let prevWaveDirection = 0;
  let prevTime = Number.NaN;
  let prevDesertVisible = false;
  let prevForestVisible = false;

  return {
    group,
    update: (
      travelZ: number,
      broncoX: number,
      biomeProgress: number,
      waveRadius: number,
      waveDirection: number,
      time: number,
    ) => {
      const desertVisible = biomeProgress < 0.9995;
      const forestVisible = biomeProgress > 0.0005;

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
      }

      if (!forestVisible) {
        pineTrunkMesh.visible = false;
        pineTrunkMesh.count = 0;
        pineFoliageShadow.mesh.visible = false;
        pineFoliageShadow.mesh.count = 0;
        pineFoliageFar.mesh.visible = false;
        pineFoliageFar.mesh.count = 0;
        fernLayer.mesh.visible = false;
        fernLayer.mesh.count = 0;
        forestRockLayer.mesh.visible = false;
        forestRockLayer.mesh.count = 0;
      }

      const spatialChanged =
        Number.isNaN(prevTravelZ) ||
        Math.abs(travelZ - prevTravelZ) > 1e-5 ||
        Math.abs(broncoX - prevBroncoX) > 1e-5 ||
        Math.abs(biomeProgress - prevBiomeProgress) > 1e-5 ||
        Math.abs(waveRadius - prevWaveRadius) > 1e-4 ||
        waveDirection !== prevWaveDirection;
      const timeChanged = Number.isNaN(prevTime) || Math.abs(time - prevTime) > 1e-6;

      // Desert layers (skipped completely in pure forest; static layers skipped when stationary)
      if (desertVisible) {
        const forceDesert = !prevDesertVisible;
        if (forceDesert || spatialChanged || timeChanged) {
          updateLayer(
            saguaroShadow,
            saguaroSlots,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            false,
            time,
            0.006,
            1.8,
            saguaroFar,
          );
          updateLayer(
            agaveLayer,
            agaveSlots,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            false,
            time,
            0.025,
            0.55,
          );
        }
        if (forceDesert || spatialChanged) {
          updateLayer(
            mesaLayer,
            mesaSlots,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            false,
            time,
            0,
            4.2,
          );
          updateLayer(
            desertRockLayer,
            desertRockSlots,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            false,
            time,
            0,
            0.95,
          );
        }
      }

      // Forest layers (skipped completely in pure desert; static rocks skipped when stationary)
      if (forestVisible) {
        const forceForest = !prevForestVisible;
        if (forceForest || spatialChanged || timeChanged) {
          updateLayer(
            pineFoliageShadow,
            pineSlots,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            true,
            time,
            0.022,
            2.8,
            pineFoliageFar,
            pineTrunkMesh,
          );
          updateLayer(
            fernLayer,
            fernSlots,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            true,
            time,
            0.045,
            0.45,
          );
        }
        if (forceForest || spatialChanged) {
          updateLayer(
            forestRockLayer,
            forestRockSlots,
            travelZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
            true,
            time,
            0,
            0.9,
          );
        }
      }

      prevTravelZ = travelZ;
      prevBroncoX = broncoX;
      prevBiomeProgress = biomeProgress;
      prevWaveRadius = waveRadius;
      prevWaveDirection = waveDirection;
      prevTime = time;
      prevDesertVisible = desertVisible;
      prevForestVisible = forestVisible;
    },
    dispose: () => {
      for (const im of instancedMeshes) im.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
