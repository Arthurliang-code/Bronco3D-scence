import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getLocalBiomeFactor, getLocalBiomeWeights, getTerrainHeight } from './terrain';
import type { ProceduralTexturePack } from './textures';
import { BRONCO_VEHICLE_META, type VehicleSpecMeta } from './vehicleRig';

const _campWeights = new THREE.Vector3(1, 0, 0);

export interface CampModeSystem {
  /** Permanently attached to the scene root; follows the active vehicle body only while deploying */
  vehicleGroup: THREE.Group;
  /** Attached to scene root (terrain-grounded stone-ring campfire + embers) */
  worldGroup: THREE.Group;
  /** Adapt rooftop / bed-top Mobox tent, balcony & 220V camp light to the active vehicle rig */
  setVehicleMeta: (meta: VehicleSpecMeta) => void;
  /** Current 0..1 smooth deployment progress */
  getDeployProgress: () => number;
  update: (
    dt: number,
    time: number,
    campActive: boolean,
    broncoPos: THREE.Vector3,
    broncoYaw: number,
    travelZ: number,
    biomeProgress: number,
    waveRadius: number,
    waveDirection: number,
    fromBiome?: THREE.Vector3,
    toBiome?: THREE.Vector3,
    waveProgress?: number,
    vehicleBodyGroup?: THREE.Object3D,
  ) => void;
  dispose: () => void;
}

function easeOutCubic(t: number): number {
  const inv = 1 - THREE.MathUtils.clamp(t, 0, 1);
  return 1 - inv * inv * inv;
}

function prepCampGeo(geo: THREE.BufferGeometry, keepUv = false): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  if (keepUv && !g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && !(keepUv && attr === 'uv')) {
      g.deleteAttribute(attr);
    }
  }
  geo.dispose();
  return g;
}

function mergeCampParts(
  parts: THREE.BufferGeometry[],
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error('Failed to merge Camp Mode geometries');
  }
  return trackGeo(merged);
}

export function createCampModeSystem(textures: ProceduralTexturePack): CampModeSystem {
  // Keep top-level vehicleGroup and worldGroup permanently visible so lanternLight &
  // fireLight remain in the scene light list (intensity = 0 when stowed) and never
  // change NUM_POINT_LIGHTS or trigger runtime shader recompilation stalls.
  const vehicleGroup = new THREE.Group();
  vehicleGroup.name = 'BroncoCampVehicleRig';

  const vehicleVisualGroup = new THREE.Group();
  vehicleVisualGroup.name = 'BroncoCampVehicleVisuals';
  vehicleVisualGroup.visible = false;
  vehicleGroup.add(vehicleVisualGroup);

  const worldGroup = new THREE.Group();
  worldGroup.name = 'BroncoCampWorldProps';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // =========================================================================
  // MATERIALS
  // =========================================================================
  const hardshellMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d2024,
      metalness: 0.35,
      roughness: 0.42,
    }),
  );

  const canvasKhakiMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb49c74,
      metalness: 0.02,
      roughness: 0.92,
      side: THREE.DoubleSide,
      shadowSide: THREE.FrontSide,
    }),
  );

  const awningCanvasMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9b8967,
      metalness: 0.02,
      roughness: 0.9,
      side: THREE.DoubleSide,
      shadowSide: THREE.FrontSide,
    }),
  );

  const windowGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe4b3,
      emissive: new THREE.Color(0xffb454),
      emissiveIntensity: 0,
      roughness: 0.45,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );

  const darkTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x22262b,
      metalness: 0.5,
      roughness: 0.55,
    }),
  );

  const aluMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc9d0d6,
      metalness: 0.85,
      roughness: 0.28,
    }),
  );

  const lanternGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: new THREE.Color(0xffb554),
      emissiveIntensity: 0,
      roughness: 0.2,
      metalness: 0.05,
    }),
  );

  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6b645c,
      metalness: 0.04,
      roughness: 0.94,
    }),
  );

  const charredLogMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2b211a,
      metalness: 0.02,
      roughness: 0.96,
    }),
  );

  const emberCoalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a140b,
      emissive: new THREE.Color(0xff5a14),
      emissiveIntensity: 1.6,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );

  const power220LedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff7e6,
      emissive: new THREE.Color(0xffe9c2),
      emissiveIntensity: 0,
      roughness: 0.2,
      metalness: 0.05,
    }),
  );

  const power220StatusMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: new THREE.Color(0x22c55e),
      emissiveIntensity: 0,
      roughness: 0.3,
      metalness: 0.1,
    }),
  );

  const campAccentCopperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc26c3a,
      metalness: 0.68,
      roughness: 0.34,
    }),
  );

  let activeMeta: VehicleSpecMeta = BRONCO_VEHICLE_META;

  // =========================================================================
  // 1. POP-UP HARDSHELL ROOFTOP OVERLAND TENT (Vehicle-Mounted)
  // =========================================================================
  const tentRoot = new THREE.Group();
  tentRoot.position.set(0, 2.38, 0.64);
  vehicleVisualGroup.add(tentRoot);

  // 4 steel mounting clamps down to the Bronco expedition roof rack (merged into 1 draw call)
  const clampParts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.66, 0.66]) {
    for (const sz of [-0.68, 0.68]) {
      const clampGeo = new THREE.BoxGeometry(0.08, 0.22, 0.14);
      clampGeo.translate(sx, -0.09, sz);
      clampParts.push(prepCampGeo(clampGeo));
    }
  }
  const clampsMesh = new THREE.Mesh(mergeCampParts(clampParts, trackGeo), darkTrimMat);
  tentRoot.add(clampsMesh);

  // JMC Dadao Bed-Top / Mobox Heavy-Duty Tent Riser Frame (visible only on Dadao)
  const dadaoTentMountParts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.68, 0.68]) {
    const railGeo = new THREE.BoxGeometry(0.065, 0.055, 1.72);
    railGeo.translate(sx, -0.065, 0.06);
    dadaoTentMountParts.push(prepCampGeo(railGeo));
    for (const sz of [-0.62, 0.08, 0.72]) {
      const riserGeo = new THREE.BoxGeometry(0.065, 0.28, 0.095);
      riserGeo.translate(sx, -0.17, sz);
      dadaoTentMountParts.push(prepCampGeo(riserGeo));
    }
  }
  for (const sz of [-0.62, 0.08, 0.72]) {
    const crossbarGeo = new THREE.BoxGeometry(1.44, 0.045, 0.075);
    crossbarGeo.translate(0, -0.065, sz);
    dadaoTentMountParts.push(prepCampGeo(crossbarGeo));
  }
  const dadaoTentMountMesh = new THREE.Mesh(
    mergeCampParts(dadaoTentMountParts, trackGeo),
    darkTrimMat,
  );
  dadaoTentMountMesh.visible = false;
  tentRoot.add(dadaoTentMountMesh);

  // Lower black composite hardshell pan
  const lowerPan = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.34, 0.075, 1.92)),
    hardshellMat,
  );
  lowerPan.castShadow = true;
  lowerPan.receiveShadow = true;
  tentRoot.add(lowerPan);

  // Front-hinged wedge hardshell upper lid (rotates around -X to lift rear upward)
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.04, -0.94);
  tentRoot.add(lidPivot);

  const upperLid = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.36, 0.068, 1.94)),
    hardshellMat,
  );
  upperLid.position.set(0, 0.035, 0.96);
  upperLid.castShadow = true;
  upperLid.receiveShadow = true;
  lidPivot.add(upperLid);

  // Aerodynamic front nose fairing on top lid
  const lidRib = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.92, 0.03, 1.66)),
    darkTrimMat,
  );
  lidRib.position.set(0, 0.075, 0.98);
  lidPivot.add(lidRib);

  // Expanding Khaki Canvas Wedge Enclosure (left/right triangular walls + rear entry + glowing windows)
  const canvasPivot = new THREE.Group();
  canvasPivot.position.set(0, 0.04, -0.92);
  tentRoot.add(canvasPivot);

  const tentLen = 1.84;
  const maxRearRise = 0.98;
  const sideWallShapeLeft = new THREE.Shape();
  sideWallShapeLeft.moveTo(0, 0);
  sideWallShapeLeft.lineTo(tentLen, 0);
  sideWallShapeLeft.lineTo(tentLen, maxRearRise);
  sideWallShapeLeft.lineTo(0, 0.06);
  sideWallShapeLeft.closePath();

  const sideWallShapeRight = new THREE.Shape();
  sideWallShapeRight.moveTo(0, 0);
  sideWallShapeRight.lineTo(0, 0.06);
  sideWallShapeRight.lineTo(-tentLen, maxRearRise);
  sideWallShapeRight.lineTo(-tentLen, 0);
  sideWallShapeRight.closePath();

  // Merge all 3 canvas walls, 3 window frames, and 3 glowing window panes by material (9 -> 3 calls)
  const canvasWallParts: THREE.BufferGeometry[] = [];
  const winFrameParts: THREE.BufferGeometry[] = [];
  const winPaneParts: THREE.BufferGeometry[] = [];

  for (const side of [-1, 1]) {
    const wallGeo = new THREE.ShapeGeometry(side < 0 ? sideWallShapeLeft : sideWallShapeRight);
    // Outward-facing normals (-X on left wall, +X on right wall) so shadowSide: FrontSide casts clean shadows
    wallGeo.rotateY(side < 0 ? -Math.PI / 2 : Math.PI / 2);
    wallGeo.translate(side * 0.63, 0, 0);
    canvasWallParts.push(prepCampGeo(wallGeo));

    // Warm glowing interior window panel + dark zippered fabric border
    const winFrameGeo = new THREE.BoxGeometry(0.025, 0.34, 0.62);
    winFrameGeo.translate(side * 0.635, 0.38, 1.24);
    winFrameParts.push(prepCampGeo(winFrameGeo));

    const winPaneGeo = new THREE.PlaneGeometry(0.54, 0.27);
    winPaneGeo.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2);
    winPaneGeo.translate(side * 0.65, 0.38, 1.24);
    winPaneParts.push(prepCampGeo(winPaneGeo));
  }

  // Rear canvas wall with cozy arched glowing entrance window
  const rearCanvasGeo = new THREE.PlaneGeometry(1.26, maxRearRise);
  rearCanvasGeo.translate(0, maxRearRise * 0.5, tentLen);
  canvasWallParts.push(prepCampGeo(rearCanvasGeo));

  const rearWinFrameGeo = new THREE.BoxGeometry(0.62, 0.56, 0.024);
  rearWinFrameGeo.translate(0, 0.44, tentLen + 0.005);
  winFrameParts.push(prepCampGeo(rearWinFrameGeo));

  const rearWinPaneGeo = new THREE.PlaneGeometry(0.52, 0.46);
  rearWinPaneGeo.translate(0, 0.44, tentLen + 0.02);
  winPaneParts.push(prepCampGeo(rearWinPaneGeo));

  const tentCanvasMesh = new THREE.Mesh(mergeCampParts(canvasWallParts, trackGeo), canvasKhakiMat);
  tentCanvasMesh.castShadow = true;
  canvasPivot.add(tentCanvasMesh);

  const tentWinFramesMesh = new THREE.Mesh(mergeCampParts(winFrameParts, trackGeo), darkTrimMat);
  canvasPivot.add(tentWinFramesMesh);

  const tentWinPanesMesh = new THREE.Mesh(mergeCampParts(winPaneParts, trackGeo), windowGlowMat);
  canvasPivot.add(tentWinPanesMesh);

  // Twin hydraulic gas struts inside the tent wedge (merged around shared X-tilt pivot)
  const strutParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const stGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.92, 8);
    stGeo.translate(side * 0.60, 0, 0);
    strutParts.push(prepCampGeo(stGeo));
  }
  const strutsMesh = new THREE.Mesh(mergeCampParts(strutParts, trackGeo), aluMat);
  strutsMesh.position.set(0, 0.45, 1.48);
  strutsMesh.rotation.x = 0.25;
  canvasPivot.add(strutsMesh);

  // Telescoping Aluminum Ladder angled down to ground on passenger-rear side
  const ladderPivot = new THREE.Group();
  ladderPivot.position.set(0.67, 0.0, 0.72); // Local Z = 0.64 + 0.72 = 1.36 on Bronco
  ladderPivot.rotation.z = 0.34; // Angles outward toward +X as it goes down (-Y)
  tentRoot.add(ladderPivot);

  const ladderExtend = new THREE.Group();
  ladderPivot.add(ladderExtend);

  const ladderLen = 2.52;
  const ladderAluParts: THREE.BufferGeometry[] = [];
  const ladderFootParts: THREE.BufferGeometry[] = [];

  for (const rz of [-0.18, 0.18]) {
    const railGeo = new THREE.CylinderGeometry(0.018, 0.018, ladderLen, 8);
    railGeo.translate(0, -ladderLen * 0.5, rz);
    ladderAluParts.push(prepCampGeo(railGeo));

    const footGeo = new THREE.BoxGeometry(0.06, 0.035, 0.06);
    footGeo.translate(0, -ladderLen, rz);
    ladderFootParts.push(prepCampGeo(footGeo));
  }

  for (let i = 1; i <= 8; i++) {
    const rungGeo = new THREE.BoxGeometry(0.032, 0.022, 0.36);
    rungGeo.translate(0, -i * (ladderLen / 8.8), 0);
    ladderAluParts.push(prepCampGeo(rungGeo));
  }

  const ladderAluMesh = new THREE.Mesh(mergeCampParts(ladderAluParts, trackGeo), aluMat);
  ladderAluMesh.castShadow = true;
  ladderExtend.add(ladderAluMesh);

  const ladderFeetMesh = new THREE.Mesh(mergeCampParts(ladderFootParts, trackGeo), darkTrimMat);
  ladderExtend.add(ladderFeetMesh);

  // =========================================================================
  // 2. PASSENGER-SIDE OVERLAND AWNING + SUPPORT LEGS + HANGING LANTERN
  // =========================================================================
  const awningRoot = new THREE.Group();
  awningRoot.position.set(0.73, 2.20, 0.60);
  vehicleVisualGroup.add(awningRoot);

  // Protective dark awning housing rail
  const awningCase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.11, 0.11, 1.94)),
    darkTrimMat,
  );
  awningCase.castShadow = true;
  awningRoot.add(awningCase);

  // Unfurling canvas canopy extending outward in +X with subtle rainwater slope
  const canopyExtend = new THREE.Group();
  canopyExtend.position.set(0.04, 0.02, 0);
  canopyExtend.rotation.z = -0.095;
  awningRoot.add(canopyExtend);

  const awningSpan = 2.24;
  const canopyGeo = trackGeo(new THREE.PlaneGeometry(awningSpan, 1.88));
  canopyGeo.rotateX(-Math.PI / 2);
  canopyGeo.translate(awningSpan * 0.5, 0, 0);
  const canopyMesh = new THREE.Mesh(canopyGeo, awningCanvasMat);
  canopyMesh.castShadow = true;
  canopyMesh.receiveShadow = true;
  canopyExtend.add(canopyMesh);

  // Side rafters & outer aluminum lead beam (merged into 1 draw call)
  const canopyAluParts: THREE.BufferGeometry[] = [];
  for (const rz of [-0.90, 0.90]) {
    const rafterGeo = new THREE.CylinderGeometry(0.014, 0.014, awningSpan, 8);
    rafterGeo.rotateZ(Math.PI / 2);
    rafterGeo.translate(awningSpan * 0.5, -0.025, rz);
    canopyAluParts.push(prepCampGeo(rafterGeo));
  }
  const leadBarGeo = new THREE.BoxGeometry(0.05, 0.055, 1.92);
  leadBarGeo.translate(awningSpan, -0.015, 0);
  canopyAluParts.push(prepCampGeo(leadBarGeo));
  const canopyFrameMesh = new THREE.Mesh(mergeCampParts(canopyAluParts, trackGeo), aluMat);
  canopyExtend.add(canopyFrameMesh);

  // Outer telescoping aluminum support legs (positioned at outer end of canopy; scaled uniformly in Y)
  const legOuterGroup = new THREE.Group();
  legOuterGroup.position.set(awningSpan * Math.cos(0.095) + 0.04, -awningSpan * Math.sin(0.095), 0);
  awningRoot.add(legOuterGroup);

  const legLen = 2.02;
  const legPoleParts: THREE.BufferGeometry[] = [];
  const legFootParts: THREE.BufferGeometry[] = [];
  for (const lz of [-0.88, 0.88]) {
    const poleGeo = new THREE.CylinderGeometry(0.016, 0.014, legLen, 8);
    poleGeo.translate(0, -legLen * 0.5, lz);
    legPoleParts.push(prepCampGeo(poleGeo));

    const footGeo = new THREE.CylinderGeometry(0.036, 0.04, 0.025, 8);
    footGeo.translate(0, -legLen, lz);
    legFootParts.push(prepCampGeo(footGeo));
  }
  const legPolesMesh = new THREE.Mesh(mergeCampParts(legPoleParts, trackGeo), aluMat);
  legPolesMesh.castShadow = true;
  legOuterGroup.add(legPolesMesh);

  const legFeetMesh = new THREE.Mesh(mergeCampParts(legFootParts, trackGeo), darkTrimMat);
  legOuterGroup.add(legFeetMesh);

  // Hanging Warm Camp Lantern under the awning
  const lanternPivot = new THREE.Group();
  lanternPivot.position.set(1.75, -0.15, -0.06);
  awningRoot.add(lanternPivot);

  const lanternMetalParts: THREE.BufferGeometry[] = [];
  const lanternCordGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.30, 6);
  lanternCordGeo.translate(0, -0.15, 0);
  lanternMetalParts.push(prepCampGeo(lanternCordGeo));

  const lanternCapGeo = new THREE.ConeGeometry(0.085, 0.055, 12);
  lanternCapGeo.translate(0, -0.31, 0);
  lanternMetalParts.push(prepCampGeo(lanternCapGeo));

  const lanternBaseGeo = new THREE.CylinderGeometry(0.062, 0.068, 0.04, 12);
  lanternBaseGeo.translate(0, -0.47, 0);
  lanternMetalParts.push(prepCampGeo(lanternBaseGeo));

  const lanternMetalMesh = new THREE.Mesh(mergeCampParts(lanternMetalParts, trackGeo), darkTrimMat);
  lanternPivot.add(lanternMetalMesh);

  const lanternGlobe = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.048, 0.044, 0.13, 12)),
    lanternGlassMat,
  );
  lanternGlobe.position.set(0, -0.39, 0);
  lanternPivot.add(lanternGlobe);

  // Permanently attached directly to visible vehicleGroup (outside hidden visual groups)
  const lanternLight = new THREE.PointLight(0xffb866, 0, 11, 1.7);
  lanternLight.position.set(2.48, 1.63, 0.54);
  vehicleGroup.add(lanternLight);

  // =========================================================================
  // 2B. JMC DADAO BED-TAILGATE CAMP BALCONY + 220V EXTERNAL CAMP LIGHT RIG
  // =========================================================================
  const dadaoCampGroup = new THREE.Group();
  dadaoCampGroup.name = 'DadaoTailgateBalconyAnd220V';
  dadaoCampGroup.visible = false;
  vehicleVisualGroup.add(dadaoCampGroup);

  // Tailgate Camp Balcony Extension (sits flush around Dadao's folded tailgate deck at z ≈ 2.40..3.00)
  const balconyPivot = new THREE.Group();
  balconyPivot.position.set(0, 0.90, 2.38);
  dadaoCampGroup.add(balconyPivot);

  const balconyDarkParts: THREE.BufferGeometry[] = [];
  const balconyAluParts: THREE.BufferGeometry[] = [];
  const balconyCopperParts: THREE.BufferGeometry[] = [];

  // Textured expedition camp balcony deck extension & drop-down support struts
  const deckGeo = new THREE.BoxGeometry(1.48, 0.036, 0.58);
  deckGeo.translate(0, 0.018, 0.31);
  balconyDarkParts.push(prepCampGeo(deckGeo));

  for (const sx of [-0.71, 0.71]) {
    // Low camp balcony perimeter lip & foldable side wing tray
    const railGeo = new THREE.BoxGeometry(0.036, 0.10, 0.56);
    railGeo.translate(sx, 0.068, 0.31);
    balconyAluParts.push(prepCampGeo(railGeo));

    // Angled brace legs supporting balcony extension to rear bumper frame
    const braceGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.52, 8);
    braceGeo.rotateX(0.75);
    braceGeo.translate(sx * 0.88, -0.17, 0.24);
    balconyAluParts.push(prepCampGeo(braceGeo));
  }
  // Rear brushed aluminum balcony guard bar
  const rearGuardGeo = new THREE.BoxGeometry(1.46, 0.034, 0.034);
  rearGuardGeo.translate(0, 0.11, 0.585);
  balconyAluParts.push(prepCampGeo(rearGuardGeo));

  // Foldable side camp prep table wing on passenger side (+X)
  const wingTableGeo = new THREE.BoxGeometry(0.46, 0.026, 0.44);
  wingTableGeo.translate(0.96, 0.025, 0.28);
  balconyAluParts.push(prepCampGeo(wingTableGeo));

  // Overland camp kettle + twin mugs perched on the tailgate balcony prep surface
  const kettleBodyGeo = new THREE.CylinderGeometry(0.072, 0.088, 0.12, 12);
  kettleBodyGeo.translate(0.42, 0.098, 0.36);
  balconyCopperParts.push(prepCampGeo(kettleBodyGeo));

  const kettleLidGeo = new THREE.ConeGeometry(0.065, 0.035, 12);
  kettleLidGeo.translate(0.42, 0.172, 0.36);
  balconyDarkParts.push(prepCampGeo(kettleLidGeo));

  for (const mx of [0.88, 1.04]) {
    const mugGeo = new THREE.CylinderGeometry(0.034, 0.032, 0.078, 10);
    mugGeo.translate(mx, 0.076, 0.32);
    balconyCopperParts.push(prepCampGeo(mugGeo));
  }

  const balconyDarkMesh = new THREE.Mesh(mergeCampParts(balconyDarkParts, trackGeo), darkTrimMat);
  balconyDarkMesh.castShadow = true;
  balconyDarkMesh.receiveShadow = true;
  balconyPivot.add(balconyDarkMesh);

  const balconyAluMesh = new THREE.Mesh(mergeCampParts(balconyAluParts, trackGeo), aluMat);
  balconyAluMesh.castShadow = true;
  balconyPivot.add(balconyAluMesh);

  const balconyCopperMesh = new THREE.Mesh(
    mergeCampParts(balconyCopperParts, trackGeo),
    campAccentCopperMat,
  );
  balconyCopperMesh.castShadow = true;
  balconyPivot.add(balconyCopperMesh);

  // JMC 220V External Power Discharge Box + Telescoping Camp Floodlight Mast
  const power220Root = new THREE.Group();
  power220Root.position.set(0.84, 1.42, 2.24);
  dadaoCampGroup.add(power220Root);

  // Compact weatherproof 220V AC discharge box on rear bed rail
  const inverterBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.16, 0.18)),
    darkTrimMat,
  );
  inverterBox.position.set(0, 0.04, 0);
  inverterBox.castShadow = true;
  power220Root.add(inverterBox);

  const statusLed = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.022, 0.022, 0.024)),
    power220StatusMat,
  );
  statusLed.position.set(0.068, 0.075, 0.045);
  power220Root.add(statusLed);

  // Telescoping aluminum floodlight pole + angled twin-bar 220V LED work lamp
  const power220MastGroup = new THREE.Group();
  power220Root.add(power220MastGroup);

  const mastAluParts: THREE.BufferGeometry[] = [];
  const mastPoleGeo = new THREE.CylinderGeometry(0.017, 0.022, 1.08, 8);
  mastPoleGeo.translate(0, 0.56, 0);
  mastAluParts.push(prepCampGeo(mastPoleGeo));

  const armGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.24, 8);
  armGeo.rotateX(Math.PI / 2);
  armGeo.translate(0, 1.08, 0.11);
  mastAluParts.push(prepCampGeo(armGeo));

  const mastAluMesh = new THREE.Mesh(mergeCampParts(mastAluParts, trackGeo), aluMat);
  mastAluMesh.castShadow = true;
  power220MastGroup.add(mastAluMesh);

  const floodHousing = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 0.075, 0.12)),
    darkTrimMat,
  );
  floodHousing.position.set(0, 1.09, 0.22);
  floodHousing.rotation.x = 0.42;
  floodHousing.castShadow = true;
  power220MastGroup.add(floodHousing);

  const floodDiffuser = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.24, 0.088)),
    power220LedMat,
  );
  floodDiffuser.position.set(0, 1.052, 0.242);
  floodDiffuser.rotation.x = Math.PI * 0.5 + 0.42;
  power220MastGroup.add(floodDiffuser);

  // Permanently attached directly to visible vehicleGroup (intensity = 0 unless Dadao camp deployed)
  const power220Light = new THREE.PointLight(0xfff1d8, 0, 12, 1.6);
  power220Light.position.set(0.84, 2.38, 2.52);
  vehicleGroup.add(power220Light);

  // =========================================================================
  // 3. GROUND STONE-RING CAMPFIRE + CUSTOM FLAME SHADER + RISING EMBERS
  // =========================================================================
  const fireGroup = new THREE.Group();
  fireGroup.visible = false;
  worldGroup.add(fireGroup);

  // Ash & glowing ember bed disc
  const coalBedGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.52, 0.06, 16));
  const coalBed = new THREE.Mesh(coalBedGeo, emberCoalMat);
  coalBed.position.y = 0.03;
  fireGroup.add(coalBed);

  // Weathered Stone Ring (11 irregular stones merged into 1 draw call)
  const stoneParts: THREE.BufferGeometry[] = [];
  const stoneCount = 11;
  const stoneMat4 = new THREE.Matrix4();
  const stonePos = new THREE.Vector3();
  const stoneQuat = new THREE.Quaternion();
  const stoneEuler = new THREE.Euler();
  const stoneScale = new THREE.Vector3();
  for (let i = 0; i < stoneCount; i++) {
    const ang = (i / stoneCount) * Math.PI * 2;
    const rad = 0.56 + Math.sin(i * 3.7) * 0.05;
    const stGeo = new THREE.DodecahedronGeometry(0.15, 0);
    stonePos.set(Math.cos(ang) * rad, 0.09, Math.sin(ang) * rad);
    stoneEuler.set(i * 0.7, ang + i * 0.4, i * 0.3);
    stoneQuat.setFromEuler(stoneEuler);
    stoneScale.set(
      1.0 + Math.sin(i * 2.1) * 0.25,
      0.65 + Math.cos(i * 4.3) * 0.18,
      0.95 + Math.cos(i * 1.9) * 0.22,
    );
    stoneMat4.compose(stonePos, stoneQuat, stoneScale);
    stGeo.applyMatrix4(stoneMat4);
    stoneParts.push(prepCampGeo(stGeo));
  }
  const stoneRingMesh = new THREE.Mesh(mergeCampParts(stoneParts, trackGeo), stoneMat);
  stoneRingMesh.castShadow = true;
  stoneRingMesh.receiveShadow = true;
  fireGroup.add(stoneRingMesh);

  // Crossed Charred Logs (5 logs merged into 1 draw call)
  const logParts: THREE.BufferGeometry[] = [];
  const logEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const unitScale = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + 0.3;
    const lGeo = new THREE.CylinderGeometry(0.048, 0.058, 0.78, 8);
    stonePos.set(Math.cos(ang) * 0.14, 0.18, Math.sin(ang) * 0.14);
    logEuler.set(0, ang, 0.76, 'YXZ');
    stoneQuat.setFromEuler(logEuler);
    stoneMat4.compose(stonePos, stoneQuat, unitScale);
    lGeo.applyMatrix4(stoneMat4);
    logParts.push(prepCampGeo(lGeo));
  }
  const charredLogsMesh = new THREE.Mesh(mergeCampParts(logParts, trackGeo), charredLogMat);
  charredLogsMesh.castShadow = true;
  fireGroup.add(charredLogsMesh);

  // Animated Custom-Shader Glowing Flame Mesh (3 intersecting flame tongues merged into 1 mesh)
  const flameUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 0 },
  };

  const flameMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: flameUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 pos = position;
          float h = uv.y;
          // Organic upward dancing sway that strengthens toward flame tip
          float swayX = sin(uTime * 7.2 + h * 5.0 + pos.z * 3.0) * 0.075 * h * h;
          float swayZ = cos(uTime * 6.4 + h * 4.5 + pos.x * 3.0) * 0.065 * h * h;
          pos.x += swayX;
          pos.z += swayZ;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          vec2 centered = vec2(vUv.x - 0.5, vUv.y);
          // Tapered teardrop flame silhouette
          float widthAtY = mix(0.46, 0.04, pow(max(1e-4, vUv.y), 0.85));
          float n1 = noise(vec2(vUv.x * 4.5, vUv.y * 5.2 - uTime * 4.2));
          float n2 = noise(vec2(vUv.x * 9.0 + 3.1, vUv.y * 8.5 - uTime * 6.8));
          float turb = (n1 * 0.65 + n2 * 0.35) - 0.5;

          float distX = abs(centered.x + turb * 0.14 * vUv.y) / max(0.02, widthAtY);
          float shape = smoothstep(1.0, 0.12, distX);
          float vFade = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.22, vUv.y + turb * 0.22);
          float core = shape * vFade;

          if (core < 0.02) discard;

          vec3 innerHot = vec3(1.0, 0.96, 0.72);
          vec3 midAmber = vec3(1.0, 0.56, 0.12);
          vec3 outerRed = vec3(0.86, 0.18, 0.03);

          vec3 col = mix(outerRed, midAmber, smoothstep(0.08, 0.52, core));
          col = mix(col, innerHot, smoothstep(0.55, 0.92, core) * (1.0 - vUv.y * 0.55));

          float alpha = clamp(core * 1.15 * uIntensity, 0.0, 1.0);
          gl_FragColor = vec4(col * (1.1 + core * 0.5), alpha);
        }
      `,
    }),
  );

  const flameParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const fGeo = new THREE.PlaneGeometry(0.68, 0.92, 6, 12);
    fGeo.translate(0, 0.46, 0);
    fGeo.rotateY((i / 3) * Math.PI);
    flameParts.push(prepCampGeo(fGeo, true));
  }
  const flameMesh = new THREE.Mesh(mergeCampParts(flameParts, trackGeo), flameMat);
  flameMesh.position.set(0, 0.12, 0);
  flameMesh.renderOrder = 5;
  fireGroup.add(flameMesh);

  // Flickering Warm Campfire PointLight — permanently visible on worldGroup (outside fireGroup)
  const fireLight = new THREE.PointLight(0xff7824, 0, 16, 1.55);
  fireLight.position.set(4.25, 0.75, 0.45);
  worldGroup.add(fireLight);

  // Rising Glowing Ember Particles (Zero-GC typed arrays)
  const emberCount = 44;
  const emberPositions = new Float32Array(emberCount * 3);
  const emberAges = new Float32Array(emberCount);
  const emberMaxAges = new Float32Array(emberCount);
  const emberSeeds = new Float32Array(emberCount * 3);

  for (let i = 0; i < emberCount; i++) {
    emberAges[i] = Math.random() * 1.8;
    emberMaxAges[i] = 1.1 + Math.random() * 1.2;
    emberSeeds[i * 3] = Math.random() * Math.PI * 2;
    emberSeeds[i * 3 + 1] = 0.8 + Math.random() * 1.25; // upward rise speed
    emberSeeds[i * 3 + 2] = 0.08 + Math.random() * 0.24; // spiral radius
    emberPositions[i * 3 + 1] = -20;
  }

  const emberGeo = trackGeo(new THREE.BufferGeometry());
  const emberPosAttr = new THREE.BufferAttribute(emberPositions, 3);
  emberGeo.setAttribute('position', emberPosAttr);

  const emberMat = trackMat(
    new THREE.PointsMaterial({
      size: 0.14,
      map: textures.particleSprite,
      color: 0xffa43b,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );

  const emberPoints = new THREE.Points(emberGeo, emberMat);
  emberPoints.frustumCulled = false;
  fireGroup.add(emberPoints);

  // State
  let deployProgress = 0;
  let embersInitialized = false;

  const applyVehicleMeta = (meta: VehicleSpecMeta) => {
    activeMeta = meta;
    const isDadao = meta.id === 'dadao';
    tentRoot.position.set(0, meta.campAnchorY, meta.campAnchorZ);
    awningRoot.position.set(0.73, meta.campAnchorY - 0.18, meta.campAnchorZ - 0.04);
    clampsMesh.visible = !isDadao;
    dadaoTentMountMesh.visible = isDadao;
    dadaoCampGroup.visible = isDadao;
    // Keep ladder clear of Dadao's rear 220V power mast & tailgate balcony
    ladderPivot.position.set(isDadao ? 0.70 : 0.67, 0.0, isDadao ? 0.36 : 0.72);
    if (!isDadao) {
      power220Light.intensity = 0;
      power220LedMat.emissiveIntensity = 0;
      power220StatusMat.emissiveIntensity = 0;
    }
  };
  applyVehicleMeta(BRONCO_VEHICLE_META);

  return {
    vehicleGroup,
    worldGroup,
    setVehicleMeta: applyVehicleMeta,
    getDeployProgress: () => deployProgress,
    update: (
      dt: number,
      time: number,
      campActive: boolean,
      broncoPos: THREE.Vector3,
      broncoYaw: number,
      travelZ: number,
      biomeProgress: number,
      waveRadius: number,
      waveDirection: number,
      fromBiome?: THREE.Vector3,
      toBiome?: THREE.Vector3,
      waveProgress?: number,
      vehicleBodyGroup?: THREE.Object3D,
    ) => {
      const target = campActive ? 1 : 0;
      const rate = campActive ? 0.78 : 1.15;
      if (deployProgress < target) {
        deployProgress = Math.min(target, deployProgress + rate * dt);
      } else if (deployProgress > target) {
        deployProgress = Math.max(target, deployProgress - rate * dt);
      }

      const visible = deployProgress > 0.002;
      vehicleVisualGroup.visible = visible;
      fireGroup.visible = visible;
      if (!visible) {
        lanternLight.intensity = 0;
        power220Light.intensity = 0;
        fireLight.intensity = 0;
        return;
      }

      // vehicleGroup lives permanently on the scene root (never re-parented on a vehicle swap),
      // so it only follows the active sprung body while the camp rig is actually deploying.
      if (vehicleBodyGroup) {
        vehicleBodyGroup.updateWorldMatrix(true, false);
        vehicleBodyGroup.matrixWorld.decompose(
          vehicleGroup.position,
          vehicleGroup.quaternion,
          vehicleGroup.scale,
        );
      }

      const p = easeOutCubic(deployProgress);
      const isDadao = activeMeta.id === 'dadao';

      // 1. Rooftop (Bronco) / Bed-Top Mobox (Dadao) tent opening & glowing windows
      const tentScale = THREE.MathUtils.clamp(deployProgress * 3.5, 0.001, 1);
      tentRoot.scale.set(tentScale, tentScale, tentScale);
      const tentOpen = easeOutCubic(THREE.MathUtils.clamp((deployProgress - 0.1) / 0.85, 0, 1));
      lidPivot.rotation.x = -tentOpen * 0.56;
      canvasPivot.scale.y = Math.max(0.001, tentOpen);
      windowGlowMat.emissiveIntensity = tentOpen * 1.75;

      // Keep struts upright inside opening tent
      strutsMesh.rotation.x = 0.35 - tentOpen * 0.18;

      // Telescoping ladder extension
      const ladderT = easeOutCubic(THREE.MathUtils.clamp((deployProgress - 0.25) / 0.75, 0, 1));
      ladderPivot.visible = ladderT > 0.02;
      ladderExtend.scale.set(1, Math.max(0.02, ladderT), 1);

      // 2. Passenger-side Awning unfurl + telescoping legs + gently swaying warm lantern
      const awningT = easeOutCubic(THREE.MathUtils.clamp((deployProgress - 0.08) / 0.82, 0, 1));
      awningRoot.scale.setScalar(tentScale);
      canopyExtend.scale.set(Math.max(0.001, awningT), 1, 1);

      const legT = easeOutCubic(THREE.MathUtils.clamp((deployProgress - 0.38) / 0.62, 0, 1));
      legOuterGroup.visible = legT > 0.02;
      legOuterGroup.scale.set(1, Math.max(0.02, legT), 1);

      const lanternT = easeOutCubic(THREE.MathUtils.clamp((deployProgress - 0.48) / 0.52, 0, 1));
      const lanternRotZ = Math.sin(time * 1.6) * 0.065;
      const lanternRotX = Math.cos(time * 1.25) * 0.045;
      lanternPivot.visible = lanternT > 0.02;
      lanternPivot.scale.setScalar(Math.max(0.01, lanternT));
      lanternPivot.rotation.z = lanternRotZ;
      lanternPivot.rotation.x = lanternRotX;
      lanternGlassMat.emissiveIntensity = lanternT * 2.6;
      lanternLight.intensity = lanternT * (3.2 + Math.sin(time * 3.1) * 0.15);
      const lanternDrop = 0.42 * lanternT * tentScale;
      lanternLight.position.set(
        awningRoot.position.x + 1.75 * tentScale + Math.sin(lanternRotZ) * lanternDrop,
        awningRoot.position.y -
          0.15 * tentScale -
          Math.cos(lanternRotZ) * Math.cos(lanternRotX) * lanternDrop,
        awningRoot.position.z - 0.06 * tentScale - Math.sin(lanternRotX) * lanternDrop,
      );

      // 2B. JMC Dadao Tailgate Camp Balcony + 220V Camp Floodlight
      if (isDadao) {
        const balconyT = easeOutCubic(THREE.MathUtils.clamp((deployProgress - 0.16) / 0.72, 0, 1));
        balconyPivot.visible = balconyT > 0.02;
        balconyPivot.scale.set(1, Math.max(0.02, balconyT), Math.max(0.02, balconyT));

        const powerT = easeOutCubic(THREE.MathUtils.clamp((deployProgress - 0.28) / 0.68, 0, 1));
        power220MastGroup.scale.set(1, Math.max(0.05, powerT), 1);
        power220LedMat.emissiveIntensity = powerT * 3.1;
        power220StatusMat.emissiveIntensity = powerT * (2.0 + Math.sin(time * 4.0) * 0.35);
        power220Light.intensity = powerT * 3.6;
        power220Light.position.set(0.84, 1.42 + 1.02 * powerT, 2.54);
      } else {
        power220Light.intensity = 0;
      }

      // 3. Ground Stone-Ring Campfire beside vehicle on awning side (+X right vector)
      const cosY = Math.cos(broncoYaw);
      const sinY = Math.sin(broncoYaw);
      // Right vector of vehicle is (+cosY, 0, -sinY); Forward vector is (-sinY, 0, -cosY)
      const fireOffsetRight = 4.25;
      const fireOffsetFwd = isDadao ? 0.15 : 0.45;
      const fireX = broncoPos.x + cosY * fireOffsetRight - sinY * fireOffsetFwd;
      const fireZ = broncoPos.z - sinY * fireOffsetRight - cosY * fireOffsetFwd;

      let fireGroundY: number;
      if (fromBiome && toBiome) {
        getLocalBiomeWeights(
          fireX,
          fireZ,
          broncoPos.x,
          fromBiome,
          toBiome,
          waveProgress ?? biomeProgress,
          waveRadius,
          _campWeights,
        );
        fireGroundY = getTerrainHeight(fireX, fireZ, travelZ, _campWeights.y, _campWeights);
      } else {
        const localMorph = getLocalBiomeFactor(
          fireX,
          fireZ,
          broncoPos.x,
          biomeProgress,
          waveRadius,
          waveDirection,
        );
        fireGroundY = getTerrainHeight(fireX, fireZ, travelZ, localMorph);
      }

      fireGroup.position.set(fireX, fireGroundY - 0.03, fireZ);
      const fireScale = Math.max(0.01, p);
      fireGroup.scale.set(fireScale, fireScale, fireScale);

      // Animated flames & flickering firelight
      const fireIgnite = easeOutCubic(THREE.MathUtils.clamp((deployProgress - 0.3) / 0.7, 0, 1));
      flameUniforms.uTime.value = time;
      flameUniforms.uIntensity.value = fireIgnite;
      emberCoalMat.emissiveIntensity = 0.4 + fireIgnite * (1.8 + Math.sin(time * 5.2) * 0.35);

      const flicker =
        1.0 +
        Math.sin(time * 11.3) * 0.14 +
        Math.sin(time * 19.7 + 1.2) * 0.09 +
        Math.cos(time * 7.1) * 0.08;
      fireLight.intensity = fireIgnite * 5.2 * flicker;
      fireLight.position.set(
        fireX + Math.sin(time * 8.4) * 0.06 * fireScale,
        fireGroundY - 0.03 + (0.72 + Math.sin(time * 13.0) * 0.04) * fireScale,
        fireZ + Math.cos(time * 9.1) * 0.06 * fireScale,
      );

      // Rising glowing ember particles (skip loop & upload while Photo Frozen)
      emberMat.opacity = fireIgnite * 0.92;
      if (dt > 0 || !embersInitialized) {
        embersInitialized = true;
        for (let i = 0; i < emberCount; i++) {
          emberAges[i] += dt;
          const i3 = i * 3;
          if (emberAges[i] >= emberMaxAges[i]) {
            emberAges[i] = 0;
            emberMaxAges[i] = 1.0 + Math.random() * 1.2;
          }
          const age = emberAges[i];
          const lifeT = age / emberMaxAges[i];
          const phase = emberSeeds[i3];
          const riseSpeed = emberSeeds[i3 + 1];
          const swirlR = emberSeeds[i3 + 2] * (0.4 + lifeT * 1.6);

          if (fireIgnite < 0.05) {
            emberPositions[i3 + 1] = -20;
          } else {
            emberPositions[i3] = Math.cos(phase + age * 2.8) * swirlR + lifeT * 0.28;
            emberPositions[i3 + 1] = 0.25 + age * riseSpeed;
            emberPositions[i3 + 2] = Math.sin(phase + age * 2.6) * swirlR;
          }
        }
        emberPosAttr.needsUpdate = true;
      }
    },
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
