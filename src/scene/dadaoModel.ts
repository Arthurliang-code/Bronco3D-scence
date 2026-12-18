import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  VEHICLE_WHEEL_RADIUS,
  type RimStyleId,
  type TireSpecId,
  type VehicleConfig,
} from '../types/catalog';
import {
  DADAO_DAMPER_MAP,
  DADAO_MODE_MAP,
  DADAO_PAINTS,
  DEFAULT_DADAO_PAINT_ID,
  GOAT_MODE_MAP,
  type DadaoDamperModeId,
  type DadaoModeId,
  type GoatModeId,
  type PaintFinish,
} from '../types/scene';
import type { ProceduralTexturePack } from './textures';
import {
  DADAO_VEHICLE_META,
  mergeStaticMeshesInContainer,
  prepNonIndexed,
  type OverlandVehicleHandle,
  type VehicleApplyOptions,
  type VehicleKinematicsState,
} from './vehicleRig';

export interface DadaoModelHandle extends OverlandVehicleHandle {
  /** Syncs authentic JMC Dadao ATS mode, Crawl Control, and Tank Turn pivot state */
  setAtsState: (
    mode: DadaoModeId,
    crawlControl: boolean,
    tankTurn: boolean,
    tankTurnSteer: number,
  ) => void;
  /** Syncs K-Man nitrogen damper preset and factory 高位涉水喉 visibility */
  setFactoryConfig: (
    cfg: { damper: DadaoDamperModeId; snorkel: boolean },
    immediate?: boolean,
  ) => void;
  setOpenAir: (moboxOn: boolean, tailgateOpen: boolean, immediate?: boolean) => void;
}

/**
 * Generates a crisp 1024x384 procedural front grille texture for the JMC Dadao 敢探者
 * featuring a sharp hexagonal honeycomb mesh, brushed-metal badge housing, high-contrast
 * sculpted "J M C / D A D A O" lettering and subtle crimson accent lines.
 */
function createDadaoGrilleTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Matte blackened grille recess with subtle brushed vertical grain
  const bgGrad = ctx.createLinearGradient(0, 0, 0, 384);
  bgGrad.addColorStop(0, '#101318');
  bgGrad.addColorStop(0.5, '#0b0e12');
  bgGrad.addColorStop(1, '#0e1115');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1024, 384);
  for (let i = 0; i < 160; i++) {
    const x = (i * 73) % 1024;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.026)' : 'rgba(0,0,0,0.17)';
    ctx.fillRect(x, 0, 1 + (i % 2), 384);
  }

  // Sharp hexagonal honeycomb grille mesh (two-tone recessed cells + bevel glints)
  const hexR = 17;
  const hexW = Math.sqrt(3) * hexR;
  const rowH = hexR * 1.5;
  for (let row = -1; row * rowH < 384 + hexR; row++) {
    const cy = row * rowH;
    const ox = (row & 1) ? hexW * 0.5 : 0;
    for (let col = -1; col * hexW < 1024 + hexW; col++) {
      const cx = col * hexW + ox;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = cx + Math.cos(a) * (hexR - 1.5);
        const py = cy + Math.sin(a) * (hexR - 1.5);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = '#1b2027';
      ctx.fill();
      ctx.strokeStyle = '#05070a';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx - hexR * 0.55, cy - hexR * 0.42);
      ctx.lineTo(cx, cy - hexR * 0.84);
      ctx.lineTo(cx + hexR * 0.46, cy - hexR * 0.54);
      ctx.strokeStyle = 'rgba(126,138,152,0.34)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }

  // Central brushed-metal badge housing plate (matches UV crop [0.25..0.75] x [0.18..0.82])
  const plateGrad = ctx.createLinearGradient(256, 62, 768, 322);
  plateGrad.addColorStop(0, '#303740');
  plateGrad.addColorStop(0.28, '#161a1f');
  plateGrad.addColorStop(0.52, '#363e48');
  plateGrad.addColorStop(0.78, '#13171c');
  plateGrad.addColorStop(1, '#2a3139');
  ctx.fillStyle = plateGrad;
  ctx.fillRect(256, 62, 512, 260);
  for (let i = 0; i < 96; i++) {
    const y = 66 + ((i * 37) % 252);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(262, y, 500, 1);
  }
  ctx.strokeStyle = '#5b6672';
  ctx.lineWidth = 4;
  ctx.strokeRect(260, 66, 504, 252);
  ctx.strokeStyle = '#05070a';
  ctx.lineWidth = 3;
  ctx.strokeRect(268, 74, 488, 236);
  ctx.fillStyle = 'rgba(190,204,218,0.18)';
  ctx.fillRect(272, 78, 480, 5);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Upper "J M C" sub-brand mark with embossed shadow
  ctx.font = '700 46px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillStyle = '#040608';
  ctx.fillText('J M C', 515, 126);
  ctx.fillStyle = '#c3ccd6';
  ctx.fillText('J M C', 512, 121);

  // High-contrast sculpted "D A D A O" centerpiece lettering with 3D bevel/extrude
  ctx.font = '800 132px "Barlow Condensed", "Arial Narrow", sans-serif';
  const word = 'DADAO';
  const startX = 296;
  const stepX = 108;
  const letterGrad = ctx.createLinearGradient(0, 162, 0, 278);
  letterGrad.addColorStop(0, '#ffffff');
  letterGrad.addColorStop(0.42, '#dbe2ea');
  letterGrad.addColorStop(0.52, '#8b96a2');
  letterGrad.addColorStop(0.74, '#eef2f6');
  letterGrad.addColorStop(1, '#9aa5b1');
  for (let i = 0; i < word.length; i++) {
    const cx = startX + i * stepX;
    ctx.fillStyle = '#020304';
    ctx.fillText(word[i], cx + 5, 226);
    ctx.strokeStyle = '#040608';
    ctx.lineWidth = 10;
    ctx.strokeText(word[i], cx, 220);
    ctx.fillStyle = letterGrad;
    ctx.fillText(word[i], cx, 216);
  }

  // Subtle crimson off-road accent lines
  ctx.fillStyle = '#c8261e';
  ctx.fillRect(336, 290, 352, 6);
  ctx.fillStyle = '#e0453a';
  ctx.fillRect(336, 290, 352, 2);
  ctx.fillStyle = '#b8221b';
  ctx.fillRect(362, 303, 300, 2);
  ctx.fillStyle = '#c8261e';
  ctx.fillRect(276, 190, 4, 42);
  ctx.fillRect(744, 190, 4, 42);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Pre-allocated scratch math objects for zero-GC kinematics updates
const _wheelPos = new THREE.Vector3();
const _wheelScale = new THREE.Vector3(1, 1, 1);
const _wheelQuat = new THREE.Quaternion();
const _steerQuat = new THREE.Quaternion();
const _spinQuat = new THREE.Quaternion();
const _flipQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const _wheelMat4 = new THREE.Matrix4();
const _calOffset = new THREE.Vector3();
const _calMat4 = new THREE.Matrix4();
const _shockPos = new THREE.Vector3();
const _shockScale = new THREE.Vector3(1, 1, 1);
const _shockMat4 = new THREE.Matrix4();
const _identityQuat = new THREE.Quaternion();
const _xAxis = new THREE.Vector3(1, 0, 0);
const _yAxis = new THREE.Vector3(0, 1, 0);

/** Builds a 2D chamfered (octagonal) rectangle Shape centered on the origin. */
function makeChamferRectShape(halfW: number, halfH: number, chamfer: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-halfW + chamfer, -halfH);
  s.lineTo(halfW - chamfer, -halfH);
  s.lineTo(halfW, -halfH + chamfer);
  s.lineTo(halfW, halfH - chamfer);
  s.lineTo(halfW - chamfer, halfH);
  s.lineTo(-halfW + chamfer, halfH);
  s.lineTo(-halfW, halfH - chamfer);
  s.lineTo(-halfW, -halfH + chamfer);
  s.closePath();
  return s;
}

/**
 * Builds an authentic procedural JMC Dadao 敢探者 (Off-Road Edition) 4x4 Pickup.
 * Proportioned from real-world 5535 x 2055 x 1920 mm / 3270 mm wheelbase specs
 * (scene wheelbase 2.92 m, 220 mm+ lifted Watt's-linkage stance, 2.4 m² open cargo bed).
 *
 * Includes:
 * - Heavy-duty blackened off-road winch bumper, fairlead, red tow hooks & skid plate
 * - Bold blackened horizontal grille with JMC / DADAO bar & C-shaped LED DRL headlights
 * - Passenger-side A-pillar factory snorkel (涉水喉) & wide anti-scratch fender flares
 * - 4-door crew cab with live scrolling topo infotainment screen & animated steering wheel
 * - Rear solid axle with Watt's linkage (瓦特连杆) & K-MAN nitrogen coilover shocks
 * - 大道魔盒 (Mobox) modular hard-shell enclosure / sport rack toggle (`moboxOn`)
 * - Animated fold-down tailgate camp balcony + pull-out drawer/cabinet modules (`tailgateOpen`)
 *   + 220V/400W bed power LED indicator
 *
 * All static same-material sub-meshes are merged via `mergeGeometries`, and wheels/shocks
 * use `InstancedMesh` so total draw calls remain strictly under 42 in every state.
 */
export function createDadaoModel(
  initialPaint: PaintFinish,
  textures: ProceduralTexturePack,
): DadaoModelHandle {
  const root = new THREE.Group();
  root.name = 'DadaoRoot';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const mergePartsOrThrow = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    if (!merged) {
      throw new Error('Failed to merge Dadao procedural BufferGeometries');
    }
    return trackGeo(merged);
  };

  // =========================================================================
  // 1. CALIBRATED AUTOMOTIVE PBR MATERIALS (Zero transmission pre-pass)
  // =========================================================================
  const paintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initialPaint.hex),
      metalness: initialPaint.metalness,
      roughness: initialPaint.roughness,
      roughnessMap: textures.paintFlakeBump,
      normalMap: textures.paintFlakeNormal,
      normalScale: new THREE.Vector2(0.045, 0.045),
      clearcoat: 0.98,
      clearcoatRoughness: 0.06,
      ior: 1.5,
      iridescence: 0.10,
      iridescenceIOR: 1.32,
      iridescenceThicknessMinimum: 200,
      iridescenceThicknessMaximum: 360,
      specularIntensity: 1.0,
      specularColor: new THREE.Color('#ffffff'),
      envMapIntensity: 1.10,
    }),
  );

  // Matte composite dark armor (fender flares, snorkel, bedliner, wheel-well liners, seals, cabin dash)
  const darkArmorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x191c20,
      metalness: 0.04,
      roughness: 0.91,
      envMapIntensity: 0.12,
    }),
  );

  // Satin textured powdercoat off-road steel (frame, bumpers, Watt's linkage, rock sliders, racks)
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x22262d,
      metalness: 0.46,
      roughness: 0.58,
      envMapIntensity: 0.30,
    }),
  );

  // Brushed aluminum & machined alloy accents (skid plate, fairlead, drawer deck)
  const aluMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xc2c8d0,
      metalness: 0.88,
      roughness: 0.28,
      anisotropy: 0.55,
      envMapIntensity: 0.72,
    }),
  );

  // Calibrated satin machined wheel alloy (rim lip, lug nuts, hub cap, brake rotor — zero bloom glare)
  const wheelAlloyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9aa3ad,
      metalness: 0.78,
      roughness: 0.38,
      envMapIntensity: 0.42,
    }),
  );

  // Anodized off-road crimson (tow hooks, calipers, coil springs, winch hook, Mobox latches)
  const redAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc8261e,
      metalness: 0.36,
      roughness: 0.36,
      envMapIntensity: 0.42,
    }),
  );

  // Warm overland terracotta/saddle leather seats
  const seatLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x72492b,
      metalness: 0.02,
      roughness: 0.82,
      envMapIntensity: 0.14,
    }),
  );

  // Smoked automotive clearcoat glazing (transmission = 0 avoids full-scene transmission pre-pass!)
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x162129,
      metalness: 0.08,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      reflectivity: 1.0,
      envMapIntensity: 1.15,
      transmission: 0,
      transparent: true,
      opacity: 0.60,
      ior: 1.52,
      depthWrite: false,
    }),
  );

  // Mobox modular hard-shell composite canopy material (syncs with roofHex finish)
  const moboxShellMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialPaint.roofHex),
      metalness: 0.05,
      roughness: 0.84,
      envMapIntensity: 0.16,
    }),
  );

  // Desert-tan recovery traction boards mounted on Mobox roof rack
  const tractionBoardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc59352,
      metalness: 0.02,
      roughness: 0.90,
      envMapIntensity: 0.12,
    }),
  );

  // Shared clearcoat physical glass for the merged left/right headlight outer lens (+1 draw call)
  const headlightLensMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdfeaf2,
      transparent: true,
      opacity: 0.30,
      roughness: 0.03,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      ior: 1.5,
      reflectivity: 0.95,
      depthWrite: false,
      envMapIntensity: 1.65,
    }),
  );

  // Matte vulcanized rubber tire materials — A/T (32") and M/T (35") share the same
  // MeshStandardMaterial bump-map shader channel so swapping never triggers recompilation.
  const tireTreadAtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x181a1e,
      metalness: 0.01,
      roughness: 0.93,
      envMapIntensity: 0.09,
      bumpMap: textures.tireTreadAtBump,
      bumpScale: 0.036,
    }),
  );

  const tireSidewallAtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.tireSidewallAtMap,
      metalness: 0.02,
      roughness: 0.90,
      envMapIntensity: 0.11,
      bumpMap: textures.tireSidewallAtBump,
      bumpScale: 0.055,
    }),
  );

  const tireTreadMtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x141619,
      metalness: 0.01,
      roughness: 0.95,
      envMapIntensity: 0.08,
      bumpMap: textures.tireTreadBump,
      bumpScale: 0.064,
    }),
  );

  const tireSidewallMtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.tireSidewallMtMap,
      metalness: 0.02,
      roughness: 0.92,
      envMapIntensity: 0.10,
      bumpMap: textures.tireSidewallBump,
      bumpScale: 0.055,
    }),
  );

  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2c3138,
      metalness: 0.72,
      roughness: 0.38,
      envMapIntensity: 0.42,
    }),
  );

  // Lighting & emissive materials
  const drlWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      emissive: new THREE.Color(0xfff2d2),
      emissiveIntensity: 2.5,
      roughness: 0.12,
      metalness: 0.1,
    }),
  );

  const amberDrlMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffa629,
      emissive: new THREE.Color(0xff8e12),
      emissiveIntensity: 2.1,
      roughness: 0.18,
      metalness: 0.1,
    }),
  );

  const taillightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb61a16,
      emissive: new THREE.Color(0xe02218),
      emissiveIntensity: 1.7,
      roughness: 0.16,
      metalness: 0.15,
    }),
  );

  const reverseLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeaf0f4,
      emissive: new THREE.Color(0xdce8f0),
      emissiveIntensity: 0.35,
      roughness: 0.2,
      metalness: 0.1,
    }),
  );

  // 220V / 400W bed power panel LED indicator
  const powerLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7efce0,
      emissive: new THREE.Color(0x18e89e),
      emissiveIntensity: 0.65,
      roughness: 0.18,
      metalness: 0.08,
    }),
  );

  const dadaoGrilleTex = createDadaoGrilleTexture();
  if (dadaoGrilleTex) {
    ownedTextures.push(dadaoGrilleTex);
  }
  const grilleBadgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: dadaoGrilleTex ?? textures.grilleBadge,
      roughness: 0.62,
      metalness: 0.24,
      envMapIntensity: 0.28,
    }),
  );

  const dashScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.dashScreen,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: textures.dashScreen,
      emissiveIntensity: 0.95,
      roughness: 0.22,
      metalness: 0.05,
      envMapIntensity: 0.20,
    }),
  );

  const plateMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.dadaoLicensePlate,
      roughness: 0.54,
      metalness: 0.16,
      envMapIntensity: 0.26,
    }),
  );

  // =========================================================================
  // 2. SOFT RADIAL CONTACT SHADOW PLANE (Scaled for longer 5.5m pickup stance)
  // =========================================================================
  const shadowPlaneGeo = trackGeo(new THREE.PlaneGeometry(3.85, 6.4));
  shadowPlaneGeo.rotateX(-Math.PI / 2);
  const shadowPlaneMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const contactShadowMesh = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
  contactShadowMesh.position.set(0, 0.03, 0.02);
  root.add(contactShadowMesh);

  // =========================================================================
  // 3. CHASSIS, 220MM+ LIFTED STANCE, FRONT IFS & WATT'S-LINKAGE REAR AXLE
  // =========================================================================
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'DadaoSprungBody';
  bodyGroup.rotation.order = 'YXZ';
  root.add(bodyGroup);

  const baseWheelRadius = VEHICLE_WHEEL_RADIUS.dadao['32-at']; // 0.465m (285/70 R17 A/T)
  let wheelRadiusCurrent = baseWheelRadius;
  let wheelRadiusTarget = baseWheelRadius;
  let currentTireSpec: TireSpecId = '32-at';
  let currentRimStyle: RimStyleId = 'factory-alloy';
  const wheelTrackHalf = DADAO_VEHICLE_META.halfTrack; // 1.02
  const frontAxleZ = -1.50;
  const rearAxleZ = 1.42; // wheelbase = 2.92 (scaled from 3270 mm)
  const wheelArchR = 0.56;
  const archCenterY = 0.52;

  // Lightweight rear wheel markers for tire dust/mud particle emitters (0 draw calls)
  const rearLeftMarker = new THREE.Object3D();
  rearLeftMarker.position.set(-wheelTrackHalf, baseWheelRadius * 0.15, rearAxleZ);
  root.add(rearLeftMarker);
  const rearRightMarker = new THREE.Object3D();
  rearRightMarker.position.set(wheelTrackHalf, baseWheelRadius * 0.15, rearAxleZ);
  root.add(rearRightMarker);

  // Unsprung axle/chassis assembly: lifts dynamically with wheelRadiusCurrent - baseWheelRadius
  // and merges all steel parts into 1 draw call (same budget as before).
  const unsprungAxleGroup = new THREE.Group();
  unsprungAxleGroup.name = 'DadaoUnsprungAxle';
  root.add(unsprungAxleGroup);

  // Helper to keep castShadow consistent per material so static merging produces 1 mesh/material
  const addBodyPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    castShadow: boolean,
    receiveShadow = castShadow,
    parent: THREE.Object3D = bodyGroup,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    parent.add(m);
    return m;
  };

  // Heavy-duty boxed ladder frame rails & 5 crossmembers (sprung on bodyGroup)
  const frameRailGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.14, 4.62));
  for (const side of [-1, 1]) {
    addBodyPart(frameRailGeo, steelMat, side * 0.46, 0.56, -0.02, true);
  }
  const crossMemberGeo = trackGeo(new THREE.BoxGeometry(1.04, 0.10, 0.14));
  for (const cz of [-2.12, -1.04, 0.04, 1.06, 2.16]) {
    addBodyPart(crossMemberGeo, steelMat, 0, 0.56, cz, true);
  }
  // Underbody floor pan & transfer case armor
  addBodyPart(
    trackGeo(new THREE.BoxGeometry(1.52, 0.08, 3.64)),
    darkArmorMat,
    0,
    0.66,
    -0.16,
    true,
  );

  // Unsprung rear solid axle + differential + driveshaft + Watt's linkage (瓦特连杆)
  const rearAxleGeo = trackGeo(new THREE.CylinderGeometry(0.062, 0.062, 1.94, 14));
  rearAxleGeo.rotateZ(Math.PI / 2);
  addBodyPart(rearAxleGeo, steelMat, 0, baseWheelRadius, rearAxleZ, true, true, unsprungAxleGroup);

  const diffGeo = trackGeo(new THREE.SphereGeometry(0.155, 16, 12));
  addBodyPart(diffGeo, steelMat, 0.08, baseWheelRadius, rearAxleZ, true, true, unsprungAxleGroup);

  const driveShaftGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 1.68, 10));
  driveShaftGeo.rotateX(Math.PI / 2 - 0.1);
  addBodyPart(driveShaftGeo, steelMat, 0.04, 0.55, 0.62, true, true, unsprungAxleGroup);

  // Authentic JMC Dadao Watt's Linkage behind rear differential (center bellcrank + dual lateral arms)
  const wattsPivotBracket = addBodyPart(
    trackGeo(new THREE.BoxGeometry(0.08, 0.24, 0.08)),
    steelMat,
    0.08,
    baseWheelRadius + 0.01,
    rearAxleZ + 0.17,
    true,
    true,
    unsprungAxleGroup,
  );
  wattsPivotBracket.rotation.z = 0.12;

  const wattsArmGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.64, 8));
  wattsArmGeo.rotateZ(Math.PI / 2);
  const wattsArmL = addBodyPart(
    wattsArmGeo,
    steelMat,
    -0.25,
    baseWheelRadius - 0.05,
    rearAxleZ + 0.18,
    true,
    true,
    unsprungAxleGroup,
  );
  wattsArmL.rotation.z = 0.12;

  const wattsArmR = addBodyPart(
    wattsArmGeo,
    steelMat,
    0.40,
    baseWheelRadius + 0.07,
    rearAxleZ + 0.18,
    true,
    true,
    unsprungAxleGroup,
  );
  wattsArmR.rotation.z = 0.09;

  // Chassis-side Watt's drop brackets
  const wattsDropGeo = trackGeo(new THREE.BoxGeometry(0.07, 0.20, 0.09));
  for (const side of [-1, 1]) {
    addBodyPart(
      wattsDropGeo,
      steelMat,
      side * 0.62,
      baseWheelRadius + 0.06,
      rearAxleZ + 0.18,
      true,
      true,
      unsprungAxleGroup,
    );
  }

  // Front IFS double-wishbone control arms + CV shafts + front diff
  const armGeo = trackGeo(new THREE.BoxGeometry(0.58, 0.055, 0.18));
  const cvGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.64, 10));
  cvGeo.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const lca = addBodyPart(
      armGeo,
      steelMat,
      side * 0.66,
      baseWheelRadius - 0.05,
      frontAxleZ,
      true,
      true,
      unsprungAxleGroup,
    );
    lca.rotation.z = side * -0.1;

    addBodyPart(cvGeo, steelMat, side * 0.66, baseWheelRadius + 0.02, frontAxleZ, true, true, unsprungAxleGroup);
  }
  const frontDiff = addBodyPart(
    diffGeo,
    steelMat,
    -0.12,
    baseWheelRadius + 0.02,
    frontAxleZ,
    true,
    true,
    unsprungAxleGroup,
  );
  frontDiff.scale.setScalar(0.84);

  // K-MAN Nitrogen Coilover Shocks & Helical Springs via InstancedMesh (2 draw calls for all 4 corners!)
  const coilPts: THREE.Vector3[] = [];
  const coilTurns = 6;
  const coilSteps = 40;
  for (let i = 0; i <= coilSteps; i++) {
    const t = i / coilSteps;
    const ang = t * Math.PI * 2 * coilTurns;
    coilPts.push(new THREE.Vector3(Math.cos(ang) * 0.062, t * 0.36, Math.sin(ang) * 0.062));
  }
  const coilSpringGeo = trackGeo(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 40, 0.014, 6, false),
  );

  // Merge main damper barrel + external nitrogen reservoir canister into 1 shock geometry
  const shockParts: THREE.BufferGeometry[] = [];
  const mainBarrel = new THREE.CylinderGeometry(0.032, 0.032, 0.44, 10);
  shockParts.push(prepNonIndexed(mainBarrel, true));
  const nitroCan = new THREE.CylinderGeometry(0.024, 0.024, 0.22, 10);
  nitroCan.translate(0, 0.06, 0.068);
  shockParts.push(prepNonIndexed(nitroCan, true));
  const shockClamp = new THREE.BoxGeometry(0.05, 0.04, 0.09);
  shockClamp.translate(0, 0.08, 0.034);
  shockParts.push(prepNonIndexed(shockClamp, true));
  const shockAssemblyGeo = mergePartsOrThrow(shockParts);

  const shockCoords: readonly [number, number][] = [
    [-0.74, frontAxleZ],
    [0.74, frontAxleZ],
    [-0.74, rearAxleZ],
    [0.74, rearAxleZ],
  ];

  const coilSpringsInstanced = new THREE.InstancedMesh(coilSpringGeo, redAccentMat, 4);
  coilSpringsInstanced.frustumCulled = false;
  bodyGroup.add(coilSpringsInstanced);

  const shockStrutsInstanced = new THREE.InstancedMesh(shockAssemblyGeo, aluMat, 4);
  shockStrutsInstanced.frustumCulled = false;
  bodyGroup.add(shockStrutsInstanced);

  const updateSuspensionInstances = (heave: number, roll: number, pitch: number) => {
    for (let i = 0; i < 4; i++) {
      const [sx, sz] = shockCoords[i];
      const isLeft = i % 2 === 0;
      const isFront = i < 2;
      const cornerDelta =
        heave +
        (isLeft ? -roll * 0.74 : roll * 0.74) +
        (isFront ? pitch * 1.28 : -pitch * 1.28);
      const compScale = THREE.MathUtils.clamp(1.0 + cornerDelta * 2.5, 0.64, 1.40);

      _shockPos.set(sx, 0.51 - cornerDelta * 0.46, sz);
      _shockScale.set(1, compScale, 1);
      _shockMat4.compose(_shockPos, _identityQuat, _shockScale);
      coilSpringsInstanced.setMatrixAt(i, _shockMat4);

      _shockPos.set(sx, 0.72 - cornerDelta * 0.26, sz);
      _shockScale.set(1, 1, 1);
      _shockMat4.compose(_shockPos, _identityQuat, _shockScale);
      shockStrutsInstanced.setMatrixAt(i, _shockMat4);
    }
    coilSpringsInstanced.instanceMatrix.needsUpdate = true;
    shockStrutsInstanced.instanceMatrix.needsUpdate = true;
  };
  updateSuspensionInstances(0, 0, 0);

  // =========================================================================
  // 4. SCULPTED PICKUP LOWER BODY: FRONT END + 4-DOOR CREW CAB + 2.4M² CARGO BED
  // =========================================================================
  // 4A. Front End & 4-Door Crew Cab Lower Tub (z = -2.26 to +0.72)
  const cabBodyProfile = new THREE.Shape();
  cabBodyProfile.moveTo(-2.24, 0.73);
  cabBodyProfile.lineTo(-2.26, 1.23); // Upright bold pickup nose
  cabBodyProfile.quadraticCurveTo(-2.24, 1.32, -2.14, 1.34); // Crisp upper nose bevel
  cabBodyProfile.lineTo(-0.82, 1.36); // Broad horizontal hood shoulder
  cabBodyProfile.lineTo(0.70, 1.34); // 4-door crew cab beltline
  cabBodyProfile.lineTo(0.70, 0.66); // Rear cab wall (clean cab-to-bed gap at z = 0.72..0.76)
  cabBodyProfile.lineTo(frontAxleZ + wheelArchR * 0.94, 0.65);
  cabBodyProfile.absarc(frontAxleZ, archCenterY, wheelArchR, 0.28, Math.PI - 0.28, false);
  cabBodyProfile.lineTo(-2.14, 0.69);
  cabBodyProfile.closePath();

  const cabExtrudeGeo = trackGeo(
    new THREE.ExtrudeGeometry(cabBodyProfile, {
      depth: 1.74,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.044,
      bevelSegments: 4,
      steps: 1,
    }),
  );
  cabExtrudeGeo.translate(0, 0, -0.87);
  cabExtrudeGeo.rotateY(-Math.PI / 2);
  cabExtrudeGeo.computeVertexNormals();
  addBodyPart(cabExtrudeGeo, paintMat, 0, 0, 0, true);

  // 4B. Genuine Hollow 2.4m² Open Cargo Bed (Left & Right Sculpted Quarter Side Walls, z = +0.76..+2.36)
  const bedSideProfile = new THREE.Shape();
  bedSideProfile.moveTo(0.78, 0.66);
  bedSideProfile.lineTo(0.78, 1.33); // Front bed bulkhead edge
  bedSideProfile.lineTo(2.33, 1.33); // Crisp pickup bed rail top
  bedSideProfile.quadraticCurveTo(2.36, 1.33, 2.36, 1.26);
  bedSideProfile.lineTo(2.36, 0.74); // Rear tailgate jamb
  bedSideProfile.lineTo(2.22, 0.67); // High-clearance departure taper
  bedSideProfile.lineTo(rearAxleZ + wheelArchR * 0.94, 0.67);
  bedSideProfile.absarc(rearAxleZ, archCenterY, wheelArchR, 0.28, Math.PI - 0.28, false);
  bedSideProfile.lineTo(0.78, 0.66);
  bedSideProfile.closePath();

  const bedSideGeo = trackGeo(
    new THREE.ExtrudeGeometry(bedSideProfile, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.028,
      bevelSegments: 3,
      steps: 1,
    }),
  );
  bedSideGeo.translate(0, 0, -0.055);
  bedSideGeo.rotateY(-Math.PI / 2);
  bedSideGeo.computeVertexNormals();

  for (const side of [-1, 1]) {
    addBodyPart(bedSideGeo, paintMat, side * 0.855, 0, 0, true);
  }

  // Front bed bulkhead (painted outer backing + dark spray-in bedliner inner face)
  addBodyPart(trackGeo(new THREE.BoxGeometry(1.56, 0.56, 0.06)), paintMat, 0, 1.07, 0.79, true);
  addBodyPart(trackGeo(new THREE.BoxGeometry(1.52, 0.50, 0.03)), darkArmorMat, 0, 1.09, 0.83, true);

  // Ribbed spray-in bedliner floor (1.52 m wide x 1.56 m long ≈ 2.4 m² open cargo bed!)
  addBodyPart(trackGeo(new THREE.BoxGeometry(1.54, 0.07, 1.56)), darkArmorMat, 0, 0.82, 1.58, true);
  const bedRibGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.018, 1.48));
  for (let i = -3; i <= 3; i++) {
    addBodyPart(bedRibGeo, darkArmorMat, i * 0.19, 0.862, 1.58, true);
  }

  // Inner bed wheel-well arches & matte bed-rail protective caps + aluminum tie-down cleats
  const innerWellGeo = trackGeo(new THREE.BoxGeometry(0.19, 0.23, 0.74));
  const bedCapGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.032, 1.62));
  const cleatGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.045, 0.09));
  for (const side of [-1, 1]) {
    addBodyPart(innerWellGeo, darkArmorMat, side * 0.665, 0.96, rearAxleZ, true);
    addBodyPart(bedCapGeo, darkArmorMat, side * 0.86, 1.372, 1.56, true);
    for (const cz of [0.98, 2.12]) {
      addBodyPart(cleatGeo, aluMat, side * 0.75, 1.24, cz, true);
    }
  }

  // 220V / 400W Bed Power Outlet Panel + Glowing Status LED Indicator (inner right rear wall)
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.03, 0.18, 0.15)), darkArmorMat, 0.75, 1.12, 2.15, true);
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.036, 0.12, 0.10)), aluMat, 0.745, 1.11, 2.15, true);
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.04, 0.024, 0.075)), powerLedMat, 0.742, 1.185, 2.15, false);

  // Dark inner wheel-well liners (covers inner arch bevel cleanly without body paint bleed-through)
  const linerBandShape = new THREE.Shape();
  linerBandShape.absarc(0, 0, 0.562, 0.08, Math.PI - 0.08, false);
  linerBandShape.absarc(0, 0, 0.532, Math.PI - 0.08, 0.08, true);
  linerBandShape.closePath();
  const linerArchGeo = trackGeo(
    new THREE.ExtrudeGeometry(linerBandShape, { depth: 0.46, bevelEnabled: false }),
  );
  linerArchGeo.translate(0, 0, -0.23);
  linerArchGeo.rotateY(Math.PI / 2);

  for (const [lx, lz] of [
    [-0.78, frontAxleZ],
    [0.78, frontAxleZ],
    [-0.78, rearAxleZ],
    [0.78, rearAxleZ],
  ] as const) {
    addBodyPart(linerArchGeo, darkArmorMat, lx, archCenterY, lz, true);
  }

  // Sculpted Hood Power-Dome, Blackened Hood Vents, Cowl Vent & Wipers
  const hoodDomeShape = new THREE.Shape();
  hoodDomeShape.moveTo(-0.62, 0);
  hoodDomeShape.lineTo(0.62, 0);
  hoodDomeShape.lineTo(0.50, 0.072);
  hoodDomeShape.lineTo(-0.50, 0.072);
  hoodDomeShape.closePath();
  const hoodDomeGeo = trackGeo(
    new THREE.ExtrudeGeometry(hoodDomeShape, {
      depth: 1.28,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 3,
    }),
  );
  hoodDomeGeo.translate(0, 1.36, -2.14);
  addBodyPart(hoodDomeGeo, paintMat, 0, 0, 0, true);

  // Sculpted dual hood power ribs in the paint bucket for liquid clearcoat reflection flow
  const hoodRibShape = new THREE.Shape();
  hoodRibShape.moveTo(-0.07, 0);
  hoodRibShape.lineTo(0.07, 0);
  hoodRibShape.lineTo(0.046, 0.028);
  hoodRibShape.quadraticCurveTo(0, 0.04, -0.046, 0.028);
  hoodRibShape.closePath();
  const hoodRibGeo = trackGeo(
    new THREE.ExtrudeGeometry(hoodRibShape, {
      depth: 1.08,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
      steps: 1,
    }),
  );
  hoodRibGeo.translate(0, 0, -0.54);
  for (const side of [-1, 1]) {
    addBodyPart(hoodRibGeo, paintMat, side * 0.21, 1.425, -1.54, true);
  }

  // Refined 3D louvered hood vents (recessed frame, side rails & slanted louver slats)
  const hoodVentFrameGeo = trackGeo(new THREE.BoxGeometry(0.17, 0.026, 0.38));
  const hoodVentRailGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.034, 0.38));
  const hoodVentSlatGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.011, 0.044));
  for (const side of [-1, 1]) {
    const vx = side * 0.40;
    addBodyPart(hoodVentFrameGeo, darkArmorMat, vx, 1.436, -1.48, true);
    addBodyPart(hoodVentRailGeo, darkArmorMat, vx - 0.078, 1.446, -1.48, true);
    addBodyPart(hoodVentRailGeo, darkArmorMat, vx + 0.078, 1.446, -1.48, true);
    for (let k = -2; k <= 2; k++) {
      const slat = addBodyPart(hoodVentSlatGeo, darkArmorMat, vx, 1.457, -1.48 + k * 0.066, true);
      slat.rotation.x = 0.42;
    }
  }

  addBodyPart(trackGeo(new THREE.BoxGeometry(1.58, 0.055, 0.18)), darkArmorMat, 0, 1.37, -0.82, true);
  const wiperGeo = trackGeo(new THREE.BoxGeometry(0.50, 0.018, 0.02));
  for (const wx of [-0.34, 0.34]) {
    const wiper = addBodyPart(wiperGeo, darkArmorMat, wx, 1.41, -0.83, true);
    wiper.rotation.z = 0.08;
  }

  // 4-Door Side Character Creases, Seams, 4 Handles, Fender Badges & Fuel Door
  const cabCreaseGeo = trackGeo(new THREE.BoxGeometry(0.035, 0.048, 2.76));
  const bedCreaseGeo = trackGeo(new THREE.BoxGeometry(0.035, 0.048, 1.46));
  const seamVertGeo = trackGeo(new THREE.BoxGeometry(0.016, 0.62, 0.014));
  const seamBotGeo = trackGeo(new THREE.BoxGeometry(0.016, 0.014, 1.48));
  const handleGeo = trackGeo(new THREE.BoxGeometry(0.042, 0.038, 0.18));
  const badgeGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.06, 0.16));

  for (const side of [-1, 1]) {
    const sx = side * 0.952;
    addBodyPart(cabCreaseGeo, paintMat, side * 0.94, 1.24, -0.78, true);
    addBodyPart(bedCreaseGeo, paintMat, side * 0.94, 1.24, 1.56, true);

    // 4-door crisp vertical & rocker seams
    for (const sz of [-0.80, -0.04, 0.68]) {
      addBodyPart(seamVertGeo, darkArmorMat, sx, 1.04, sz, true);
    }
    addBodyPart(seamBotGeo, darkArmorMat, sx, 0.74, -0.06, true);

    // Front & rear door handles
    for (const hz of [-0.18, 0.52]) {
      addBodyPart(handleGeo, darkArmorMat, sx + side * 0.016, 1.16, hz, true);
    }

    // Brushed aluminum side fender off-road badge + amber fender marker
    addBodyPart(badgeGeo, aluMat, sx + side * 0.005, 1.15, -0.96, true);
    addBodyPart(
      trackGeo(new THREE.BoxGeometry(0.025, 0.04, 0.10)),
      amberDrlMat,
      sx,
      1.06,
      -2.08,
      false,
    );
  }
  // Fuel filler door on left bed quarter
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.018, 0.17, 0.20)), darkArmorMat, -0.95, 1.09, 0.98, true);

  // =========================================================================
  // 5. 4-DOOR CREW CAB GREENHOUSE, PILLARS, ROOF, GLASS & INTERIOR
  // =========================================================================
  const aPillarGeo = trackGeo(new THREE.BoxGeometry(0.095, 0.76, 0.11));
  const bPillarGeo = trackGeo(new THREE.BoxGeometry(0.085, 0.64, 0.15));
  const cPillarGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.64, 0.22));
  const sillTrimGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.036, 1.48));

  for (const side of [-1, 1]) {
    const aPillar = addBodyPart(aPillarGeo, paintMat, side * 0.80, 1.66, -0.66, true);
    aPillar.rotation.x = 0.44;

    addBodyPart(bPillarGeo, darkArmorMat, side * 0.81, 1.65, -0.04, true);
    addBodyPart(cPillarGeo, paintMat, side * 0.80, 1.65, 0.64, true);
    addBodyPart(sillTrimGeo, darkArmorMat, side * 0.86, 1.365, -0.04, true);
  }

  // Windshield upper header & sculpted Crew Cab Roof Cap
  addBodyPart(trackGeo(new THREE.BoxGeometry(1.66, 0.09, 0.14)), paintMat, 0, 1.97, -0.50, true);

  const cabRoofProfile = new THREE.Shape();
  cabRoofProfile.moveTo(-0.52, 1.93);
  cabRoofProfile.lineTo(0.70, 1.93);
  cabRoofProfile.lineTo(0.73, 1.99);
  cabRoofProfile.quadraticCurveTo(0.71, 2.04, 0.62, 2.04);
  cabRoofProfile.lineTo(-0.42, 2.04);
  cabRoofProfile.quadraticCurveTo(-0.50, 2.02, -0.52, 1.93);
  cabRoofProfile.closePath();

  const cabRoofGeo = trackGeo(
    new THREE.ExtrudeGeometry(cabRoofProfile, {
      depth: 1.56,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.04,
      bevelSegments: 3,
    }),
  );
  cabRoofGeo.translate(0, 0, -0.78);
  cabRoofGeo.rotateY(-Math.PI / 2);
  addBodyPart(cabRoofGeo, paintMat, 0, 0, 0, true);

  // Low-profile blackened cab roof rails + rear shark-fin antenna
  const cabRailGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 1.12, 10));
  cabRailGeo.rotateX(Math.PI / 2);
  const cabRailFootGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.075, 0.09));
  for (const side of [-1, 1]) {
    addBodyPart(cabRailGeo, steelMat, side * 0.68, 2.09, 0.10, true);
    for (const fz of [-0.36, 0.56]) {
      addBodyPart(cabRailFootGeo, steelMat, side * 0.68, 2.05, fz, true);
    }
  }
  const sharkFinShape = new THREE.Shape();
  sharkFinShape.moveTo(-0.08, 0);
  sharkFinShape.lineTo(0.08, 0);
  sharkFinShape.lineTo(0.05, 0.075);
  sharkFinShape.lineTo(-0.02, 0.06);
  sharkFinShape.closePath();
  const sharkFinGeo = trackGeo(new THREE.ExtrudeGeometry(sharkFinShape, { depth: 0.032, bevelEnabled: false }));
  sharkFinGeo.translate(0, 0, -0.016);
  sharkFinGeo.rotateY(-Math.PI / 2);
  addBodyPart(sharkFinGeo, darkArmorMat, 0, 2.06, 0.52, true);

  // High-mounted cab 3rd brake light
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.32, 0.048, 0.045)), taillightMat, 0, 1.98, 0.74, false);

  // Merged 6-Pane Crew Cab Glass (1 single draw call, zero transmission pre-pass!)
  const glassParts: THREE.BufferGeometry[] = [];
  const pushGlassPane = (
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    rotX: number,
    rotY: number,
  ) => {
    const p = new THREE.PlaneGeometry(w, h);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, 0, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    );
    p.applyMatrix4(m);
    glassParts.push(prepNonIndexed(p));
  };
  // Windshield (tilted cleanly back along A-pillars, facing forward -Z & upward +Y)
  pushGlassPane(1.52, 0.69, 0, 1.65, -0.66, -0.44, Math.PI);
  // Front & rear side windows (left & right)
  for (const side of [-1, 1]) {
    const ry = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    pushGlassPane(0.68, 0.53, side * 0.835, 1.64, -0.40, 0, ry);
    pushGlassPane(0.60, 0.53, side * 0.835, 1.64, 0.30, 0, ry);
  }
  // Rear cab window
  pushGlassPane(1.44, 0.50, 0, 1.64, 0.73, 0, 0);

  const cabGlassMesh = new THREE.Mesh(mergePartsOrThrow(glassParts), glassMat);
  cabGlassMesh.renderOrder = 3;
  bodyGroup.add(cabGlassMesh);

  // Crew Cab Interior (Dashboard, Live 12" Topo Screen, Console, Animated Steering Wheel & Seats)
  addBodyPart(trackGeo(new THREE.BoxGeometry(1.60, 0.32, 0.44)), darkArmorMat, 0, 1.26, -0.68, true);
  const screenBezel = addBodyPart(
    trackGeo(new THREE.BoxGeometry(0.38, 0.21, 0.024)),
    darkArmorMat,
    0,
    1.36,
    -0.46,
    true,
  );
  screenBezel.rotation.x = -0.14;

  const screenMesh = addBodyPart(
    trackGeo(new THREE.PlaneGeometry(0.35, 0.185)),
    dashScreenMat,
    0,
    1.36,
    -0.446,
    false,
  );
  screenMesh.rotation.x = -0.14;

  addBodyPart(trackGeo(new THREE.BoxGeometry(0.32, 0.36, 1.06)), darkArmorMat, 0, 0.98, -0.12, true);
  const shifter = addBodyPart(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.016, 0.22, 8)),
    aluMat,
    -0.04,
    1.21,
    -0.32,
    true,
  );
  shifter.rotation.x = -0.16;

  // Interior rear-view mirror
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.22, 0.06, 0.04)), darkArmorMat, 0, 1.84, -0.56, true);

  // Animated 3-spoke off-road steering wheel (aligned with cockpitOffset x = -0.43)
  const steeringColumn = addBodyPart(
    trackGeo(new THREE.CylinderGeometry(0.036, 0.042, 0.26, 12)),
    darkArmorMat,
    -0.43,
    1.31,
    -0.56,
    true,
  );
  steeringColumn.rotation.x = Math.PI / 2 + 0.36;

  const steeringWheelMount = new THREE.Group();
  steeringWheelMount.position.set(-0.43, 1.35, -0.44);
  steeringWheelMount.rotation.x = 0.36;
  bodyGroup.add(steeringWheelMount);

  const steeringWheelSpin = new THREE.Group();
  steeringWheelMount.add(steeringWheelSpin);

  // Merge steering rim + center hub into 1 darkArmorMat mesh, spokes into 1 aluMat mesh, 12-o'clock stripe in redAccentMat
  const swDarkParts: THREE.BufferGeometry[] = [
    prepNonIndexed(new THREE.TorusGeometry(0.165, 0.021, 10, 24)),
    prepNonIndexed(new THREE.CylinderGeometry(0.056, 0.058, 0.052, 12).rotateX(Math.PI / 2)),
  ];
  steeringWheelSpin.add(new THREE.Mesh(mergePartsOrThrow(swDarkParts), darkArmorMat));

  const swAluParts: THREE.BufferGeometry[] = [];
  for (const sgn of [-1, 1]) {
    const sp = new THREE.BoxGeometry(0.115, 0.032, 0.022);
    sp.rotateZ(sgn * -0.14);
    sp.translate(sgn * 0.098, -0.015, -0.004);
    swAluParts.push(prepNonIndexed(sp, true));
  }
  const bottomSpoke = new THREE.BoxGeometry(0.044, 0.112, 0.022);
  bottomSpoke.translate(0, -0.10, -0.004);
  swAluParts.push(prepNonIndexed(bottomSpoke, true));
  const hubBadge = new THREE.CylinderGeometry(0.026, 0.026, 0.058, 12);
  hubBadge.rotateX(Math.PI / 2);
  swAluParts.push(prepNonIndexed(hubBadge, true));
  steeringWheelSpin.add(new THREE.Mesh(mergePartsOrThrow(swAluParts), aluMat));

  const rallyStripe = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.165, 0.0235, 8, 8, 0.22)),
    redAccentMat,
  );
  rallyStripe.rotation.z = Math.PI / 2 - 0.11;
  steeringWheelSpin.add(rallyStripe);

  // Front Bucket Seats & Rear Crew-Cab Bench
  const seatCushionGeo = trackGeo(new THREE.BoxGeometry(0.50, 0.14, 0.48));
  const seatBackGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.56, 0.13));
  const headrestGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.16, 0.11));

  for (const sx of [-0.43, 0.43]) {
    addBodyPart(seatCushionGeo, seatLeatherMat, sx, 1.00, -0.14, false, true);
    const back = addBodyPart(seatBackGeo, seatLeatherMat, sx, 1.30, 0.05, false, true);
    back.rotation.x = -0.16;
    addBodyPart(headrestGeo, seatLeatherMat, sx, 1.65, 0.12, false, true);
  }
  // Crew-cab rear 3-passenger bench + 3 headrests
  addBodyPart(trackGeo(new THREE.BoxGeometry(1.42, 0.15, 0.44)), seatLeatherMat, 0, 1.02, 0.42, false, true);
  const rearBack = addBodyPart(
    trackGeo(new THREE.BoxGeometry(1.42, 0.52, 0.13)),
    seatLeatherMat,
    0,
    1.32,
    0.58,
    false,
    true,
  );
  rearBack.rotation.x = -0.12;
  for (const hx of [-0.44, 0, 0.44]) {
    addBodyPart(headrestGeo, seatLeatherMat, hx, 1.64, 0.61, false, true);
  }

  // =========================================================================
  // 6. SIGNATURE A-PILLAR FACTORY SNORKEL (涉水喉) — PASSENGER SIDE (+X)
  //    Own group so the factory 900mm-wading snorkel can be toggled with zero shader recompile
  // =========================================================================
  const snorkelPivotX = 0.96;
  const snorkelPivotY = 1.22;
  const snorkelPivotZ = -1.10;
  const snorkelGroup = new THREE.Group();
  snorkelGroup.name = 'DadaoFactorySnorkel';
  snorkelGroup.position.set(snorkelPivotX, snorkelPivotY, snorkelPivotZ);
  bodyGroup.add(snorkelGroup);

  const snorkelContent = new THREE.Group();
  snorkelContent.position.set(-snorkelPivotX, -snorkelPivotY, -snorkelPivotZ);
  snorkelGroup.add(snorkelContent);

  addBodyPart(trackGeo(new THREE.BoxGeometry(0.085, 0.14, 0.26)), darkArmorMat, 0.96, 1.22, -1.10, true, true, snorkelContent);
  const snorkelCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.97, 1.23, -1.04),
    new THREE.Vector3(0.97, 1.30, -0.89),
    new THREE.Vector3(0.92, 1.46, -0.77),
    new THREE.Vector3(0.88, 1.74, -0.63),
    new THREE.Vector3(0.86, 1.98, -0.52),
  ]);
  addBodyPart(
    trackGeo(new THREE.TubeGeometry(snorkelCurve, 24, 0.048, 10, false)),
    darkArmorMat,
    0,
    0,
    0,
    true,
    true,
    snorkelContent,
  );
  // Forward-facing ram-air snorkel head + blackened mounting clamp (all darkArmorMat → 1 draw call)
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.13, 0.135, 0.21)), darkArmorMat, 0.86, 2.02, -0.57, true, true, snorkelContent);
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.11, 0.095, 0.02)), darkArmorMat, 0.86, 2.02, -0.68, true, true, snorkelContent);
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.06, 0.032, 0.09)), darkArmorMat, 0.87, 1.73, -0.64, true, true, snorkelContent);

  /** Integrated chamfered C-shaped light-guide extrusion (outer spine on +X, opening toward center). */
  const buildCGuideGeo = (
    side: number,
    outerHalfW: number,
    halfH: number,
    barT: number,
    chamfer: number,
    depth: number,
    bevel: number,
  ): THREE.BufferGeometry => {
    const pts: [number, number][] = [
      [outerHalfW - chamfer, halfH],
      [-outerHalfW + chamfer, halfH],
      [-outerHalfW, halfH - chamfer],
      [-outerHalfW, halfH - barT],
      [outerHalfW - barT, halfH - barT],
      [outerHalfW - barT, -halfH + barT],
      [-outerHalfW, -halfH + barT],
      [-outerHalfW, -halfH + chamfer],
      [-outerHalfW + chamfer, -halfH],
      [outerHalfW - chamfer, -halfH],
      [outerHalfW, -halfH + chamfer],
      [outerHalfW, halfH - chamfer],
    ];
    const mapped = pts.map(([x, y]) => [x * side, y] as [number, number]);
    if (side < 0) mapped.reverse();
    const shape = new THREE.Shape();
    shape.moveTo(mapped[0][0], mapped[0][1]);
    for (let i = 1; i < mapped.length; i++) {
      shape.lineTo(mapped[i][0], mapped[i][1]);
    }
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel * 0.85,
      bevelSegments: 2,
      steps: 1,
    });
    g.translate(0, 0, -depth * 0.5);
    return trackGeo(g);
  };

  // =========================================================================
  // 7. OCTAGONAL BLACKENED GRILLE, SCULPTED C-LED HEADLIGHTS & COMPETITION BUMPER
  // =========================================================================
  // Extruded octagonal chamfered grille outer frame (steelMat) with open center
  const grilleFrameShape = new THREE.Shape();
  const frameOuterW = 0.70;
  const frameOuterH = 0.285;
  const frameOuterC = 0.10;
  const frameInnerW = 0.625;
  const frameInnerH = 0.205;
  const frameInnerC = 0.065;
  grilleFrameShape.moveTo(-frameOuterW + frameOuterC, -frameOuterH);
  grilleFrameShape.lineTo(frameOuterW - frameOuterC, -frameOuterH);
  grilleFrameShape.lineTo(frameOuterW, -frameOuterH + frameOuterC);
  grilleFrameShape.lineTo(frameOuterW, frameOuterH - frameOuterC);
  grilleFrameShape.lineTo(frameOuterW - frameOuterC, frameOuterH);
  grilleFrameShape.lineTo(-frameOuterW + frameOuterC, frameOuterH);
  grilleFrameShape.lineTo(-frameOuterW, frameOuterH - frameOuterC);
  grilleFrameShape.lineTo(-frameOuterW, -frameOuterH + frameOuterC);
  grilleFrameShape.closePath();
  const grilleFrameHole = new THREE.Path();
  grilleFrameHole.moveTo(-frameInnerW + frameInnerC, -frameInnerH);
  grilleFrameHole.lineTo(frameInnerW - frameInnerC, -frameInnerH);
  grilleFrameHole.lineTo(frameInnerW, -frameInnerH + frameInnerC);
  grilleFrameHole.lineTo(frameInnerW, frameInnerH - frameInnerC);
  grilleFrameHole.lineTo(frameInnerW - frameInnerC, frameInnerH);
  grilleFrameHole.lineTo(-frameInnerW + frameInnerC, frameInnerH);
  grilleFrameHole.lineTo(-frameInnerW, frameInnerH - frameInnerC);
  grilleFrameHole.lineTo(-frameInnerW, -frameInnerH + frameInnerC);
  grilleFrameHole.closePath();
  grilleFrameShape.holes.push(grilleFrameHole);
  const grilleFrameGeo = trackGeo(
    new THREE.ExtrudeGeometry(grilleFrameShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.014,
      bevelSegments: 2,
      steps: 1,
    }),
  );
  grilleFrameGeo.translate(0, 0, -0.06);
  addBodyPart(grilleFrameGeo, steelMat, 0, 1.07, -2.30, true);

  // Dark recessed grille backing behind the 1024x384 textured mesh
  addBodyPart(trackGeo(new THREE.BoxGeometry(1.27, 0.43, 0.06)), darkArmorMat, 0, 1.07, -2.28, true);

  // Split left/right horizontal wing bars — never cross the central JMC/DADAO badge
  const grilleWingGeo = trackGeo(new THREE.BoxGeometry(0.21, 0.05, 0.045));
  for (const side of [-1, 1]) {
    for (const by of [1.15, 0.99]) {
      addBodyPart(grilleWingGeo, darkArmorMat, side * 0.49, by, -2.355, true);
    }
  }

  // Central 3D chamfered badge seat (front face at z = -2.356, safely behind badge plane)
  const badgeSeatGeo = trackGeo(
    new THREE.ExtrudeGeometry(makeChamferRectShape(0.36, 0.195, 0.045), {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.010,
      bevelSegments: 2,
      steps: 1,
    }),
  );
  badgeSeatGeo.translate(0, 0, -0.018);
  addBodyPart(badgeSeatGeo, darkArmorMat, 0, 1.07, -2.326, true);

  // Textured JMC / DADAO grille face (background + forward badge plate at z = -2.362)
  const grilleFaceGeo = (() => {
    const bg = new THREE.PlaneGeometry(1.24, 0.42);
    bg.rotateY(Math.PI);
    bg.translate(0, 1.07, -2.35);
    const badge = new THREE.PlaneGeometry(0.66, 0.34);
    const uv = badge.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, 0.25 + uv.getX(i) * 0.5, 0.18 + uv.getY(i) * 0.64);
    }
    badge.rotateY(Math.PI);
    badge.translate(0, 1.07, -2.362);
    return mergePartsOrThrow([prepNonIndexed(bg, true), prepNonIndexed(badge, true)]);
  })();
  addBodyPart(grilleFaceGeo, grilleBadgeMat, 0, 0, 0, false, false);

  // 3 amber off-road upper grille clearance markers
  const grilleMarkerGeo = trackGeo(new THREE.BoxGeometry(0.085, 0.026, 0.028));
  for (const mx of [-0.26, 0, 0.26]) {
    addBodyPart(grilleMarkerGeo, amberDrlMat, mx, 1.255, -2.36, false);
  }

  // Sculpted C-shaped LED DRL Headlights + Stepped Smoked Bowls + Dual Projectors + Merged Lens
  const headHousingGeo = trackGeo(new THREE.BoxGeometry(0.34, 0.36, 0.11));
  const headCavityGeo = trackGeo(new THREE.BoxGeometry(0.30, 0.32, 0.06));
  const headCavityInnerGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.27, 0.04));
  const projBowlGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.040, 0.028, 14)).rotateX(
    Math.PI / 2,
  );
  const projBezelGeo = trackGeo(new THREE.TorusGeometry(0.044, 0.008, 4, 6));
  const projOpticGeo = trackGeo(new THREE.SphereGeometry(0.030, 14, 12));
  const turnStripGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.024, 0.028));
  const headlightLensShape = makeChamferRectShape(0.185, 0.195, 0.045);
  const headlightLensParts: THREE.BufferGeometry[] = [];

  for (const side of [-1, 1]) {
    const hx = side * 0.78;
    const hy = 1.11;
    const hz = -2.29;

    addBodyPart(headHousingGeo, darkArmorMat, hx, hy, hz, true);
    addBodyPart(headCavityGeo, darkArmorMat, hx, hy, hz - 0.035, true);
    addBodyPart(headCavityInnerGeo, darkArmorMat, hx, hy, hz - 0.055, true);

    // Integrated chamfered C-shaped light-guide DRL
    addBodyPart(
      buildCGuideGeo(side, 0.112, 0.145, 0.034, 0.022, 0.03, 0.007),
      drlWhiteMat,
      hx,
      hy,
      hz - 0.075,
      false,
    );

    // Dual stacked Bi-LED projectors with smoked stepped bowls & hexagonal metal bezels
    for (const py of [hy + 0.052, hy - 0.052]) {
      const px = hx - side * 0.018;
      addBodyPart(projBowlGeo, steelMat, px, py, hz - 0.070, true);
      addBodyPart(projBezelGeo, aluMat, px, py, hz - 0.086, true);
      const optic = addBodyPart(projOpticGeo, drlWhiteMat, px, py, hz - 0.080, false);
      optic.scale.set(1, 1, 0.6);
    }

    // Amber corner turn indicator
    addBodyPart(turnStripGeo, amberDrlMat, hx + side * 0.02, hy - 0.172, hz - 0.07, false);

    // Shared clearcoat physical lens cover geometry (merged L+R into 1 draw call)
    const lensGeo = new THREE.ExtrudeGeometry(headlightLensShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.004,
      bevelSegments: 1,
      steps: 1,
    });
    lensGeo.translate(hx, hy, hz - 0.112);
    headlightLensParts.push(prepNonIndexed(lensGeo, false));
  }
  const headlightLensMesh = new THREE.Mesh(mergePartsOrThrow(headlightLensParts), headlightLensMat);
  headlightLensMesh.renderOrder = 2;
  bodyGroup.add(headlightLensMesh);

  // Forward SpotLights & Auxiliary Off-Road Trail Light
  const headlightSpotL = new THREE.SpotLight(0xfff1cf, 0, 50, Math.PI / 4.4, 0.58, 1.15);
  headlightSpotL.position.set(-0.78, 1.10, -2.35);
  headlightSpotL.target.position.set(-0.92, 0.05, -19);
  bodyGroup.add(headlightSpotL);
  bodyGroup.add(headlightSpotL.target);

  const headlightSpotR = new THREE.SpotLight(0xfff1cf, 0, 50, Math.PI / 4.4, 0.58, 1.15);
  headlightSpotR.position.set(0.78, 1.10, -2.35);
  headlightSpotR.target.position.set(0.92, 0.05, -19);
  bodyGroup.add(headlightSpotR);
  bodyGroup.add(headlightSpotR.target);

  const auxLightSpot = new THREE.SpotLight(0xfff7e2, 0, 58, Math.PI / 3.0, 0.68, 1.05);
  auxLightSpot.position.set(0, 2.08, -0.56);
  auxLightSpot.target.position.set(0, 0.25, -24);
  bodyGroup.add(auxLightSpot);
  bodyGroup.add(auxLightSpot.target);

  // Merged Left + Right Volumetric Headlight Cones (1 draw call, NaN-safe GLSL!)
  const beamConeLength = 11.2;
  const beamParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const cone = new THREE.CylinderGeometry(0.11, 1.42, beamConeLength, 18, 1, true);
    cone.translate(0, -beamConeLength * 0.5, 0);
    cone.rotateX(Math.PI / 2 - 0.075);
    cone.rotateY(side < 0 ? 0.025 : -0.025);
    cone.translate(side * 0.78, 1.09, -2.36);
    beamParts.push(prepNonIndexed(cone, true));
  }
  const mergedBeamGeo = mergePartsOrThrow(beamParts);

  const headlightBeamUniforms = {
    uOpacity: { value: 0 },
    uColor: { value: new THREE.Color(0xfff0c8) },
  };
  const headlightBeamMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: headlightBeamUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal + vec3(1e-5));
          vViewDir = normalize(-mvPos.xyz + vec3(1e-5));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float ndv = abs(dot(normalize(vNormalView + vec3(1e-5)), normalize(vViewDir + vec3(1e-5))));
          float edgeSoft = pow(max(0.0001, ndv), 1.65);
          float nearSoft = smoothstep(1.0, 0.90, vUv.y);
          float farFade = pow(max(0.0001, clamp(vUv.y, 0.0, 1.0)), 1.75);
          float alpha = edgeSoft * nearSoft * farFade * uOpacity;
          if (alpha < 0.002) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    }),
  );

  const beamConesMesh = new THREE.Mesh(mergedBeamGeo, headlightBeamMat);
  beamConesMesh.renderOrder = 7;
  beamConesMesh.visible = false;
  bodyGroup.add(beamConesMesh);

  // Competition High-Approach-Angle Steel Front Bumper (multi-segment chamfered extrusions)
  const bumperMainShape = new THREE.Shape();
  bumperMainShape.moveTo(-0.70, -0.105);
  bumperMainShape.lineTo(-0.56, -0.155);
  bumperMainShape.lineTo(0.56, -0.155);
  bumperMainShape.lineTo(0.70, -0.105);
  bumperMainShape.lineTo(0.73, 0.06);
  bumperMainShape.lineTo(0.66, 0.12);
  bumperMainShape.lineTo(-0.66, 0.12);
  bumperMainShape.lineTo(-0.73, 0.06);
  bumperMainShape.closePath();
  const bumperMainGeo = trackGeo(
    new THREE.ExtrudeGeometry(bumperMainShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.018,
      bevelSegments: 2,
      steps: 1,
    }),
  );
  bumperMainGeo.translate(0, 0, -0.12);
  addBodyPart(bumperMainGeo, steelMat, 0, 0.74, -2.43, true);

  const bumperWingShape = new THREE.Shape();
  bumperWingShape.moveTo(-0.23, -0.12);
  bumperWingShape.lineTo(0.20, -0.14);
  bumperWingShape.lineTo(0.24, -0.06);
  bumperWingShape.lineTo(0.21, 0.11);
  bumperWingShape.lineTo(-0.18, 0.115);
  bumperWingShape.lineTo(-0.24, 0.04);
  bumperWingShape.closePath();
  const bumperWingGeo = trackGeo(
    new THREE.ExtrudeGeometry(bumperWingShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.016,
      bevelSegments: 2,
      steps: 1,
    }),
  );
  bumperWingGeo.translate(0, 0, -0.11);

  // Faceted lower lip fold under the bumper
  const bumperLipGeo = trackGeo(new THREE.BoxGeometry(1.36, 0.042, 0.17));
  const bumperLip = addBodyPart(bumperLipGeo, steelMat, 0, 0.585, -2.50, true);
  bumperLip.rotation.x = 0.62;

  // Recessed fog frames + amber pods + forged square U-shaped recovery hooks + bolt seats
  const fogFrameGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.10, 0.045));
  const fogPodGeo = trackGeo(new THREE.BoxGeometry(0.115, 0.06, 0.03));
  const towSeatGeo = trackGeo(new THREE.BoxGeometry(0.095, 0.125, 0.12));
  const towHookShape = new THREE.Shape();
  towHookShape.moveTo(-0.055, 0.068);
  towHookShape.lineTo(-0.025, 0.068);
  towHookShape.lineTo(-0.025, -0.032);
  towHookShape.lineTo(0.025, -0.032);
  towHookShape.lineTo(0.025, 0.068);
  towHookShape.lineTo(0.055, 0.068);
  towHookShape.lineTo(0.055, -0.068);
  towHookShape.lineTo(-0.055, -0.068);
  towHookShape.closePath();
  const towHookGeo = trackGeo(
    new THREE.ExtrudeGeometry(towHookShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.008,
      bevelSegments: 2,
      steps: 1,
    }),
  );
  towHookGeo.translate(0, 0, -0.0275);

  for (const side of [-1, 1]) {
    const wing = addBodyPart(bumperWingGeo, steelMat, side * 0.87, 0.75, -2.33, true);
    wing.rotation.y = side * -0.34;

    const fogFrame = addBodyPart(fogFrameGeo, darkArmorMat, side * 0.87, 0.745, -2.445, true);
    fogFrame.rotation.y = side * -0.34;
    const fogPod = addBodyPart(fogPodGeo, amberDrlMat, side * 0.87, 0.745, -2.472, false);
    fogPod.rotation.y = side * -0.34;

    addBodyPart(towSeatGeo, steelMat, side * 0.50, 0.70, -2.53, true);
    addBodyPart(towHookGeo, redAccentMat, side * 0.50, 0.675, -2.575, false, false);
  }

  // Front Recovery Winch (cable drum + motor + aluminum hawse fairlead + red winch hook)
  const winchDrum = addBodyPart(
    trackGeo(new THREE.CylinderGeometry(0.082, 0.082, 0.28, 14)),
    aluMat,
    0,
    0.89,
    -2.42,
    true,
  );
  winchDrum.rotation.z = Math.PI / 2;
  const winchMotor = addBodyPart(
    trackGeo(new THREE.CylinderGeometry(0.092, 0.092, 0.16, 12)),
    steelMat,
    -0.22,
    0.89,
    -2.42,
    true,
  );
  winchMotor.rotation.z = Math.PI / 2;
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.30, 0.08, 0.045)), aluMat, 0, 0.76, -2.575, true);
  addBodyPart(
    trackGeo(new THREE.TorusGeometry(0.042, 0.015, 8, 14)),
    redAccentMat,
    0,
    0.76,
    -2.61,
    false,
  );

  // Low-profile competition bull bar hugging the winch bumper top (arc top stays well
  // below the DADAO lettering so the central JMC / DADAO badge remains 100% unobstructed)
  const bullCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.58, 0.78, -2.43),
    new THREE.Vector3(-0.50, 0.86, -2.48),
    new THREE.Vector3(-0.26, 0.878, -2.52),
    new THREE.Vector3(0, 0.885, -2.53),
    new THREE.Vector3(0.26, 0.878, -2.52),
    new THREE.Vector3(0.50, 0.86, -2.48),
    new THREE.Vector3(0.58, 0.78, -2.43),
  ]);
  addBodyPart(trackGeo(new THREE.TubeGeometry(bullCurve, 24, 0.032, 8, false)), steelMat, 0, 0, 0, true);

  // Titanium-gray brushed aluminum skid plate with 3 stamped stiffening ribs
  const skidParts: THREE.BufferGeometry[] = [prepNonIndexed(new THREE.BoxGeometry(1.26, 0.055, 0.68), true)];
  for (const rx of [-0.36, 0, 0.36]) {
    const rib = new THREE.BoxGeometry(0.07, 0.032, 0.56);
    rib.translate(rx, -0.043, 0.02);
    skidParts.push(prepNonIndexed(rib, true));
  }
  const skidPlate = addBodyPart(mergePartsOrThrow(skidParts), aluMat, 0, 0.53, -2.16, true);
  skidPlate.rotation.x = 0.44;

  // =========================================================================
  // 8. WIDE ANTI-SCRATCH FENDER FLARES, ROCK SLIDERS, MIRRORS & REAR BUMPER
  // =========================================================================
  // Bold angular trapezoidal off-road pickup fender flares
  const flareShape = new THREE.Shape();
  flareShape.moveTo(-0.64, 0.06);
  flareShape.lineTo(-0.52, 0.46);
  flareShape.lineTo(-0.28, 0.63);
  flareShape.lineTo(0.28, 0.63);
  flareShape.lineTo(0.52, 0.46);
  flareShape.lineTo(0.64, 0.06);
  flareShape.lineTo(0.54, 0.06);
  flareShape.lineTo(0.44, 0.39);
  flareShape.lineTo(0.22, 0.53);
  flareShape.lineTo(-0.22, 0.53);
  flareShape.lineTo(-0.44, 0.39);
  flareShape.lineTo(-0.54, 0.06);
  flareShape.closePath();

  const flareGeo = trackGeo(
    new THREE.ExtrudeGeometry(flareShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.018,
      bevelSegments: 2,
    }),
  );
  flareGeo.rotateY(Math.PI / 2);

  for (const [fx, fz] of [
    [-1.09, frontAxleZ],
    [0.87, frontAxleZ],
    [-1.09, rearAxleZ],
    [0.87, rearAxleZ],
  ] as const) {
    addBodyPart(flareGeo, darkArmorMat, fx, archCenterY + 0.03, fz, true);
  }

  // Faceted outer-edge steps & recessed rivets on trapezoidal fender flares (darkArmorMat bucket)
  const flareStepTopGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.044, 0.48));
  const flareStepSlantGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.042, 0.56));
  const flareRivetGeo = trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.016, 8)).rotateZ(Math.PI / 2);
  const flareRivetOffsets: readonly [number, number][] = [
    [-0.40, 0.50],
    [-0.22, 0.61],
    [0, 0.61],
    [0.22, 0.61],
    [0.40, 0.50],
  ];
  for (const side of [-1, 1]) {
    for (const fz of [frontAxleZ, rearAxleZ]) {
      const fxOuter = side * 1.10;
      addBodyPart(flareStepTopGeo, darkArmorMat, fxOuter, archCenterY + 0.66, fz, true);
      const frontSlant = addBodyPart(
        flareStepSlantGeo,
        darkArmorMat,
        fxOuter,
        archCenterY + 0.375,
        fz - 0.46,
        true,
      );
      frontSlant.rotation.x = -1.01;
      const rearSlant = addBodyPart(
        flareStepSlantGeo,
        darkArmorMat,
        fxOuter,
        archCenterY + 0.375,
        fz + 0.46,
        true,
      );
      rearSlant.rotation.x = 1.01;
      for (const [dz, dy] of flareRivetOffsets) {
        addBodyPart(flareRivetGeo, darkArmorMat, side * 1.114, archCenterY + dy, fz + dz, true);
      }
    }
  }

  // Crew-Cab Steel Rock Sliders & Anti-Slip Step Plates + teeth & frame brackets
  const sliderTubeGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 1.88, 10)).rotateX(Math.PI / 2);
  const stepPlateGeo = trackGeo(new THREE.BoxGeometry(0.15, 0.024, 1.72));
  const stepToothGeo = trackGeo(new THREE.BoxGeometry(0.125, 0.016, 0.04));
  const stepBracketGeo = trackGeo(new THREE.BoxGeometry(0.17, 0.06, 0.075));
  const stepGussetGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.15, 0.05));
  for (const side of [-1, 1]) {
    addBodyPart(sliderTubeGeo, steelMat, side * 1.02, 0.57, -0.06, true);
    addBodyPart(stepPlateGeo, darkArmorMat, side * 0.96, 0.59, -0.06, true);
    for (let i = 0; i < 12; i++) {
      addBodyPart(stepToothGeo, steelMat, side * 0.96, 0.607, -0.82 + i * 0.138, true);
    }
    for (const bz of [-0.74, -0.06, 0.62]) {
      addBodyPart(stepBracketGeo, steelMat, side * 0.985, 0.625, bz, true);
      const gusset = addBodyPart(stepGussetGeo, steelMat, side * 0.90, 0.665, bz, true);
      gusset.rotation.z = side * 0.52;
    }
  }

  // Pickup Side Mirrors (housing + reflective glass + amber signal strip)
  for (const side of [-1, 1]) {
    addBodyPart(trackGeo(new THREE.BoxGeometry(0.20, 0.045, 0.065)), darkArmorMat, side * 0.97, 1.39, -0.78, true);
    addBodyPart(trackGeo(new THREE.BoxGeometry(0.18, 0.17, 0.095)), darkArmorMat, side * 1.09, 1.43, -0.77, true);
    addBodyPart(trackGeo(new THREE.PlaneGeometry(0.15, 0.14)), aluMat, side * 1.09, 1.43, -0.718, true);
    addBodyPart(
      trackGeo(new THREE.BoxGeometry(0.12, 0.022, 0.016)),
      amberDrlMat,
      side * 1.10,
      1.42,
      -0.822,
      false,
    );
  }

  // Heavy-Duty Rear Steel Off-Road Step Bumper, Hitch, Red Hooks, Exhaust & License Plate
  addBodyPart(trackGeo(new THREE.BoxGeometry(1.98, 0.22, 0.24)), steelMat, 0, 0.72, 2.44, true);
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.11, 0.11, 0.15)), steelMat, 0, 0.59, 2.50, true);
  addBodyPart(trackGeo(new THREE.PlaneGeometry(0.36, 0.18)), plateMat, -0.46, 0.72, 2.565, false);

  const exhaustPipe = addBodyPart(
    trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 0.34, 12)),
    aluMat,
    0.66,
    0.50,
    2.38,
    true,
  );
  exhaustPipe.rotation.x = Math.PI / 2;

  // Dual-Layer C-Signature Vertical LED Taillights + Smoked 3D Frames + Reverse Lamps + Rear Hooks
  const tailFrameRailGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.30, 0.045));
  const tailFrameCapGeo = trackGeo(new THREE.BoxGeometry(0.146, 0.014, 0.045));
  for (const side of [-1, 1]) {
    addBodyPart(trackGeo(new THREE.BoxGeometry(0.15, 0.42, 0.09)), darkArmorMat, side * 0.87, 1.09, 2.36, true);
    addBodyPart(tailFrameRailGeo, darkArmorMat, side * 0.87 - 0.065, 1.09, 2.405, true);
    addBodyPart(tailFrameRailGeo, darkArmorMat, side * 0.87 + 0.065, 1.09, 2.405, true);
    addBodyPart(tailFrameCapGeo, darkArmorMat, side * 0.87, 1.267, 2.405, true);
    addBodyPart(tailFrameCapGeo, darkArmorMat, side * 0.87, 1.128, 2.405, true);
    addBodyPart(tailFrameCapGeo, darkArmorMat, side * 0.87, 0.991, 2.405, true);

    const tailCGuideGeo = buildCGuideGeo(side, 0.052, 0.058, 0.02, 0.013, 0.024, 0.005);
    addBodyPart(tailCGuideGeo, taillightMat, side * 0.87, 1.197, 2.405, false);
    addBodyPart(tailCGuideGeo, taillightMat, side * 0.87, 1.058, 2.405, false);

    addBodyPart(trackGeo(new THREE.BoxGeometry(0.092, 0.085, 0.04)), reverseLampMat, side * 0.87, 0.94, 2.398, false);

    const rHook = addBodyPart(
      trackGeo(new THREE.TorusGeometry(0.048, 0.016, 8, 12)),
      redAccentMat,
      side * 0.58,
      0.62,
      2.56,
      false,
    );
    rHook.rotation.y = Math.PI / 2;
  }

  // =========================================================================
  // 9. 大道魔盒 (MOBOX) MODULAR SYSTEM + SPORT RACK + FOLD-DOWN TAILGATE BALCONY
  // =========================================================================
  // 9A. Factory Sport Chase Rack / 龙门架 (visible when moboxOn = false)
  const sportRackPivotY = 1.37;
  const sportRackPivotZ = 1.12;
  const sportRackGroup = new THREE.Group();
  sportRackGroup.name = 'DadaoSportRack';
  sportRackGroup.position.set(0, sportRackPivotY, sportRackPivotZ);
  bodyGroup.add(sportRackGroup);

  const sportRackContent = new THREE.Group();
  sportRackContent.position.set(0, -sportRackPivotY, -sportRackPivotZ);
  sportRackGroup.add(sportRackContent);

  for (const side of [-1, 1]) {
    const rackCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.85, 1.37, 0.86),
      new THREE.Vector3(side * 0.80, 1.96, 0.88),
      new THREE.Vector3(side * 0.78, 2.04, 0.94),
    ]);
    addBodyPart(
      trackGeo(new THREE.TubeGeometry(rackCurve, 14, 0.036, 8, false)),
      steelMat,
      0,
      0,
      0,
      true,
      true,
      sportRackContent,
    );
    // Swept rear diagonal chase strut + off-road sail plate
    const rearStrutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.78, 2.02, 0.94),
      new THREE.Vector3(side * 0.82, 1.66, 1.24),
      new THREE.Vector3(side * 0.85, 1.37, 1.54),
    ]);
    addBodyPart(
      trackGeo(new THREE.TubeGeometry(rearStrutCurve, 12, 0.032, 8, false)),
      steelMat,
      0,
      0,
      0,
      true,
      true,
      sportRackContent,
    );
    addBodyPart(
      trackGeo(new THREE.BoxGeometry(0.035, 0.14, 0.68)),
      steelMat,
      side * 0.85,
      1.44,
      1.18,
      true,
      true,
      sportRackContent,
    );
  }
  const rackTopBar = addBodyPart(
    trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 1.58, 10)),
    steelMat,
    0,
    2.04,
    0.92,
    true,
    true,
    sportRackContent,
  );
  rackTopBar.rotation.z = Math.PI / 2;
  // High-mount chase cargo LED bar
  addBodyPart(
    trackGeo(new THREE.BoxGeometry(0.68, 0.042, 0.036)),
    drlWhiteMat,
    0,
    2.04,
    0.96,
    false,
    false,
    sportRackContent,
  );

  // 9B. 大道魔盒 (Mobox) Modular Hard-Shell Overland Canopy (visible when moboxOn = true)
  const moboxPivotY = 1.68;
  const moboxPivotZ = 1.56;
  const moboxGroup = new THREE.Group();
  moboxGroup.name = 'DadaoMoboxEnclosure';
  moboxGroup.position.set(0, moboxPivotY, moboxPivotZ);
  moboxGroup.visible = false;
  bodyGroup.add(moboxGroup);

  const moboxContent = new THREE.Group();
  moboxContent.position.set(0, -moboxPivotY, -moboxPivotZ);
  moboxGroup.add(moboxContent);

  // Tapered modular hard-shell canopy profile matching crew cab roofline
  const moboxProfile = new THREE.Shape();
  moboxProfile.moveTo(-0.90, 1.37);
  moboxProfile.lineTo(0.90, 1.37);
  moboxProfile.lineTo(0.81, 2.02);
  moboxProfile.quadraticCurveTo(0.79, 2.06, 0.72, 2.06);
  moboxProfile.lineTo(-0.72, 2.06);
  moboxProfile.quadraticCurveTo(-0.79, 2.06, -0.81, 2.02);
  moboxProfile.closePath();

  const moboxShellGeo = trackGeo(
    new THREE.ExtrudeGeometry(moboxProfile, {
      depth: 1.52,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.025,
      bevelSegments: 2,
    }),
  );
  moboxShellGeo.translate(0, 0, 0.80);
  addBodyPart(moboxShellGeo, moboxShellMat, 0, 0, 0, true, true, moboxContent);

  // Left & Right sculpted gullwing modular gear-hatch panels + steel trim + handles
  for (const side of [-1, 1]) {
    const hatch = addBodyPart(
      trackGeo(new THREE.BoxGeometry(0.036, 0.44, 1.18)),
      moboxShellMat,
      side * 0.875,
      1.70,
      1.56,
      true,
      true,
      moboxContent,
    );
    hatch.rotation.z = side * 0.13;

    // Twin gullwing latch clasps & side utility track rail (steelMat so moboxGroup stays compact!)
    addBodyPart(
      trackGeo(new THREE.BoxGeometry(0.032, 0.055, 1.24)),
      steelMat,
      side * 0.89,
      1.48,
      1.56,
      true,
      true,
      moboxContent,
    );
    for (const lz of [1.14, 1.98]) {
      addBodyPart(
        trackGeo(new THREE.BoxGeometry(0.045, 0.065, 0.09)),
        steelMat,
        side * 0.895,
        1.53,
        lz,
        true,
        true,
        moboxContent,
      );
    }

    // Mobox overland roof rack side rails
    const mRail = addBodyPart(
      trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 1.44, 8)),
      steelMat,
      side * 0.67,
      2.13,
      1.56,
      true,
      true,
      moboxContent,
    );
    mRail.rotation.x = Math.PI / 2;
    for (const fz of [0.98, 1.56, 2.14]) {
      addBodyPart(
        trackGeo(new THREE.BoxGeometry(0.05, 0.07, 0.08)),
        steelMat,
        side * 0.67,
        2.09,
        fz,
        true,
        true,
        moboxContent,
      );
    }
  }
  // Mobox roof rack crossbars
  for (const cz of [1.02, 1.56, 2.10]) {
    addBodyPart(
      trackGeo(new THREE.BoxGeometry(1.36, 0.03, 0.055)),
      steelMat,
      0,
      2.13,
      cz,
      true,
      true,
      moboxContent,
    );
  }
  // Recovery traction boards mounted atop Mobox rack
  addBodyPart(
    trackGeo(new THREE.BoxGeometry(0.36, 0.06, 1.14)),
    tractionBoardMat,
    0.34,
    2.175,
    1.56,
    true,
    true,
    moboxContent,
  );
  // Smoked rear Mobox hatch window
  const moboxRearGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.26, 0.44)), glassMat);
  moboxRearGlass.position.set(0, 1.72, 2.372);
  moboxRearGlass.renderOrder = 3;
  moboxContent.add(moboxRearGlass);

  // 9C. Animated Fold-Down Tailgate Camp Balcony (pivoted at bottom hinge y = 0.85, z = 2.36)
  const tailgatePivotY = 0.85;
  const tailgatePivotZ = 2.36;
  const tailgateGroup = new THREE.Group();
  tailgateGroup.name = 'DadaoTailgateBalcony';
  tailgateGroup.position.set(0, tailgatePivotY, tailgatePivotZ);
  bodyGroup.add(tailgateGroup);

  // Painted outer tailgate shell (extends +Y from 0 to 0.50 when upright)
  addBodyPart(
    trackGeo(new THREE.BoxGeometry(1.50, 0.49, 0.075)),
    paintMat,
    0,
    0.25,
    0,
    true,
    true,
    tailgateGroup,
  );
  // Inner camp-balcony textured work-table deck + upper lip cap + handle bezel
  addBodyPart(
    trackGeo(new THREE.BoxGeometry(1.44, 0.45, 0.024)),
    darkArmorMat,
    0,
    0.25,
    -0.044,
    true,
    true,
    tailgateGroup,
  );
  addBodyPart(
    trackGeo(new THREE.BoxGeometry(1.52, 0.042, 0.095)),
    darkArmorMat,
    0,
    0.50,
    0,
    true,
    true,
    tailgateGroup,
  );
  // 3D chamfered tailgate handle base plate + brushed aluminum pull grip
  const tailgateHandleBaseGeo = trackGeo(
    new THREE.ExtrudeGeometry(makeChamferRectShape(0.18, 0.062, 0.022), {
      depth: 0.03,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.007,
      bevelSegments: 2,
      steps: 1,
    }),
  );
  addBodyPart(tailgateHandleBaseGeo, darkArmorMat, 0, 0.40, 0.04, true, true, tailgateGroup);
  addBodyPart(
    trackGeo(new THREE.BoxGeometry(0.20, 0.028, 0.018)),
    aluMat,
    0,
    0.40,
    0.082,
    true,
    true,
    tailgateGroup,
  );
  // Central recessed stamped character line + raised paint creases
  addBodyPart(
    trackGeo(new THREE.BoxGeometry(1.34, 0.024, 0.02)),
    paintMat,
    0,
    0.325,
    0.044,
    true,
    true,
    tailgateGroup,
  );
  addBodyPart(
    trackGeo(new THREE.BoxGeometry(1.34, 0.020, 0.016)),
    paintMat,
    0,
    0.155,
    0.043,
    true,
    true,
    tailgateGroup,
  );
  addBodyPart(
    trackGeo(new THREE.BoxGeometry(1.26, 0.014, 0.006)),
    darkArmorMat,
    0,
    0.292,
    0.042,
    true,
    true,
    tailgateGroup,
  );
  // Sculpted brushed aluminum DADAO rear accent bar + inner work-surface ruler/trim strip
  addBodyPart(
    trackGeo(new THREE.BoxGeometry(1.28, 0.045, 0.022)),
    aluMat,
    0,
    0.25,
    0.044,
    true,
    true,
    tailgateGroup,
  );
  addBodyPart(
    trackGeo(new THREE.BoxGeometry(1.32, 0.04, 0.016)),
    aluMat,
    0,
    0.42,
    -0.056,
    true,
    true,
    tailgateGroup,
  );

  // 9D. Pull-Out Mobox Modular Drawer & Camp Kitchen Cabinet (slides rearward onto open tailgate!)
  const drawerBaseZ = 1.62;
  const drawerGroup = new THREE.Group();
  drawerGroup.name = 'DadaoMoboxDrawers';
  drawerGroup.position.set(0, 0.86, drawerBaseZ);
  bodyGroup.add(drawerGroup);

  // Twin side-by-side modular drawers fitting cleanly between inner bed wheel wells (total width 1.10 m)
  // Left module: Camp Kitchen / Stove Pull-Out Drawer
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.52, 0.24, 1.16)), darkArmorMat, -0.28, 0.12, 0, true, true, drawerGroup);
  // Right module: Overland Gear & Tool Storage Cabinet
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.52, 0.24, 1.16)), darkArmorMat, 0.28, 0.12, 0, true, true, drawerGroup);
  // Brushed stainless steel prep tabletop + slide rails + dual camp burner grates + aluminum pull handles
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.50, 0.024, 1.12)), aluMat, -0.28, 0.25, 0, true, true, drawerGroup);
  addBodyPart(trackGeo(new THREE.BoxGeometry(0.50, 0.024, 1.12)), aluMat, 0.28, 0.25, 0, true, true, drawerGroup);
  for (const bz of [0.16, 0.40]) {
    addBodyPart(
      trackGeo(new THREE.CylinderGeometry(0.08, 0.085, 0.026, 12)),
      aluMat,
      -0.28,
      0.27,
      bz,
      true,
      true,
      drawerGroup,
    );
  }
  for (const side of [-1, 1]) {
    addBodyPart(trackGeo(new THREE.BoxGeometry(0.032, 0.055, 1.18)), aluMat, side * 0.56, 0.06, 0, true, true, drawerGroup);
    addBodyPart(trackGeo(new THREE.BoxGeometry(0.24, 0.035, 0.03)), aluMat, side * 0.28, 0.14, 0.595, true, true, drawerGroup);
    // Heavy-duty machined alloy compression latch per drawer (merged into aluMat bucket)
    addBodyPart(trackGeo(new THREE.BoxGeometry(0.075, 0.048, 0.036)), aluMat, side * 0.28, 0.21, 0.595, true, true, drawerGroup);
  }

  // =========================================================================
  // 10. PRE-BUILT 32" A/T + 35" M/T TIRES & FACTORY / BEADLOCK RIMS
  //     (ALWAYS 5 INSTANCED MESHES → ZERO DRAW-CALL DELTA ON SWAP)
  // =========================================================================
  const tireAtRadius = VEHICLE_WHEEL_RADIUS.dadao['32-at']; // 0.465m
  const tireMtRadius = VEHICLE_WHEEL_RADIUS.dadao['35-mt']; // 0.498m

  const buildTireGeo = (
    radius: number,
    halfW: number,
    lugCount: number,
    shoulderAxial: number,
    shoulderRadial: number,
    shoulderTangential: number,
    centerAxial: number,
    centerRadial: number,
    centerTangential: number,
    carcassBulge: number,
  ): THREE.BufferGeometry => {
    const pts = [
      new THREE.Vector2(0.272, -halfW * 0.86),
      new THREE.Vector2(radius - carcassBulge, -halfW),
      new THREE.Vector2(radius - 0.030, -halfW * 0.90),
      new THREE.Vector2(radius - 0.014, -halfW * 0.70),
      new THREE.Vector2(radius - 0.014, halfW * 0.70),
      new THREE.Vector2(radius - 0.030, halfW * 0.90),
      new THREE.Vector2(radius - carcassBulge, halfW),
      new THREE.Vector2(0.272, halfW * 0.86),
    ];
    const carcass = new THREE.LatheGeometry(pts, 30);
    carcass.rotateZ(Math.PI / 2);
    const parts: THREE.BufferGeometry[] = [prepNonIndexed(carcass, true)];
    for (let i = 0; i < lugCount; i++) {
      const ang = (i / lugCount) * Math.PI * 2;
      const altAng = ang + Math.PI / lugCount;
      for (const side of [-1, 1]) {
        const lug = new THREE.BoxGeometry(shoulderAxial, shoulderRadial, shoulderTangential);
        lug.translate(side * (halfW - 0.072), radius - shoulderRadial * 0.5, 0);
        lug.rotateX(side < 0 ? ang : altAng);
        parts.push(prepNonIndexed(lug, true));
      }
      const cLug = new THREE.BoxGeometry(centerAxial, centerRadial, centerTangential);
      cLug.translate((i % 2 === 0 ? 1 : -1) * 0.016, radius - centerRadial * 0.5, 0);
      cLug.rotateX(ang + 0.05);
      parts.push(prepNonIndexed(cLug, true));
    }
    return mergePartsOrThrow(parts);
  };

  const buildSidewallRingGeo = (radius: number, halfW: number): THREE.BufferGeometry => {
    const ring = new THREE.RingGeometry(0.278, radius - 0.020, 30);
    ring.rotateY(Math.PI / 2);
    ring.translate(halfW - 0.004, 0, 0);
    return trackGeo(ring);
  };

  // 32" A/T: refined compact all-terrain shoulder blocks + dense center lugs
  const tireAtGeo = buildTireGeo(
    tireAtRadius,
    0.168,
    26,
    0.088,
    0.022,
    0.048,
    0.072,
    0.020,
    0.046,
    0.068,
  );
  const sidewallAtGeo = buildSidewallRingGeo(tireAtRadius, 0.168);

  // 35" M/T: wider, taller aggressive 3D mud-terrain blocks
  const tireMtGeo = buildTireGeo(
    tireMtRadius,
    0.198,
    22,
    0.118,
    0.036,
    0.086,
    0.098,
    0.032,
    0.088,
    0.078,
  );
  const sidewallMtGeo = buildSidewallRingGeo(tireMtRadius, 0.198);

  // Shared forged alloy rim barrel
  const buildRimBarrel = (): THREE.BufferGeometry => {
    const rimBarrelProfile = [
      new THREE.Vector2(0.04, 0.105),
      new THREE.Vector2(0.246, 0.105),
      new THREE.Vector2(0.246, -0.128),
      new THREE.Vector2(0.278, -0.128),
      new THREE.Vector2(0.278, 0.125),
      new THREE.Vector2(0.04, 0.125),
    ];
    const rimBarrel = new THREE.LatheGeometry(rimBarrelProfile, 24);
    rimBarrel.rotateZ(Math.PI / 2);
    return prepNonIndexed(rimBarrel);
  };

  // Factory two-tone machined 6 split-spoke alloy rim
  const factoryRimParts: THREE.BufferGeometry[] = [buildRimBarrel()];
  for (let i = 0; i < 6; i++) {
    const baseA = (i / 6) * Math.PI * 2;
    for (const sgn of [-1, 1]) {
      const sp = new THREE.BoxGeometry(0.04, 0.195, 0.025);
      sp.translate(0.082, 0.162, sgn * 0.026);
      sp.rotateX(baseA + sgn * 0.12);
      factoryRimParts.push(prepNonIndexed(sp));
    }
  }
  const rimFactoryGeo = mergePartsOrThrow(factoryRimParts);

  // Competition 8-spoke heavy-duty rim with reinforced gusset webs
  const beadlockRimParts: THREE.BufferGeometry[] = [buildRimBarrel()];
  for (let i = 0; i < 8; i++) {
    const baseA = (i / 8) * Math.PI * 2;
    const sp = new THREE.BoxGeometry(0.046, 0.192, 0.058);
    sp.translate(0.078, 0.156, 0);
    sp.rotateX(baseA);
    beadlockRimParts.push(prepNonIndexed(sp));
    const web = new THREE.BoxGeometry(0.028, 0.10, 0.032);
    web.translate(0.048, 0.20, 0);
    web.rotateX(baseA + Math.PI / 8);
    beadlockRimParts.push(prepNonIndexed(web));
  }
  const rimBeadlockGeo = mergePartsOrThrow(beadlockRimParts);

  // Satin machined bright hardware: factory lip vs competition beadlock ring + 16 3D bolts
  const buildWheelBrightGeo = (beadlock: boolean): THREE.BufferGeometry => {
    const parts: THREE.BufferGeometry[] = [];
    if (!beadlock) {
      const lipRing = new THREE.TorusGeometry(0.268, 0.016, 8, 24);
      lipRing.rotateY(Math.PI / 2);
      lipRing.translate(0.130, 0, 0);
      parts.push(prepNonIndexed(lipRing, true));
    } else {
      const lockRing = new THREE.TorusGeometry(0.262, 0.022, 8, 28);
      lockRing.rotateY(Math.PI / 2);
      lockRing.translate(0.134, 0, 0);
      parts.push(prepNonIndexed(lockRing, true));
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const bolt = new THREE.CylinderGeometry(0.011, 0.011, 0.026, 6);
        bolt.rotateZ(Math.PI / 2);
        bolt.translate(0.154, Math.cos(a) * 0.262, Math.sin(a) * 0.262);
        parts.push(prepNonIndexed(bolt, true));
      }
    }

    const hubCap = new THREE.CylinderGeometry(0.05, 0.056, 0.085, 14);
    hubCap.rotateZ(Math.PI / 2);
    hubCap.translate(0.088, 0, 0);
    parts.push(prepNonIndexed(hubCap, true));

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const nut = new THREE.CylinderGeometry(0.012, 0.012, 0.026, 6);
      nut.rotateZ(Math.PI / 2);
      nut.translate(0.082, Math.cos(a) * 0.07, Math.sin(a) * 0.07);
      parts.push(prepNonIndexed(nut, true));
    }

    const rotor = new THREE.CylinderGeometry(0.205, 0.205, 0.024, 22);
    rotor.rotateZ(Math.PI / 2);
    rotor.translate(-0.07, 0, 0);
    parts.push(prepNonIndexed(rotor, true));

    return mergePartsOrThrow(parts);
  };
  const wheelBrightFactoryGeo = buildWheelBrightGeo(false);
  const wheelBrightBeadlockGeo = buildWheelBrightGeo(true);

  const caliperGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.15, 0.095));

  const tiresInstanced = new THREE.InstancedMesh(tireAtGeo, tireTreadAtMat, 4);
  tiresInstanced.castShadow = true;
  tiresInstanced.receiveShadow = true;
  tiresInstanced.frustumCulled = false;
  root.add(tiresInstanced);

  const sidewallsInstanced = new THREE.InstancedMesh(sidewallAtGeo, tireSidewallAtMat, 4);
  sidewallsInstanced.frustumCulled = false;
  root.add(sidewallsInstanced);

  const rimsInstanced = new THREE.InstancedMesh(rimFactoryGeo, rimMat, 4);
  rimsInstanced.frustumCulled = false;
  root.add(rimsInstanced);

  const wheelBrightInstanced = new THREE.InstancedMesh(wheelBrightFactoryGeo, wheelAlloyMat, 4);
  wheelBrightInstanced.frustumCulled = false;
  root.add(wheelBrightInstanced);

  const calipersInstanced = new THREE.InstancedMesh(caliperGeo, redAccentMat, 4);
  calipersInstanced.frustumCulled = false;
  root.add(calipersInstanced);

  const wheelDefs: readonly { x: number; z: number; isLeft: boolean; isFront: boolean }[] = [
    { x: -wheelTrackHalf, z: frontAxleZ, isLeft: true, isFront: true },
    { x: wheelTrackHalf, z: frontAxleZ, isLeft: false, isFront: true },
    { x: -wheelTrackHalf, z: rearAxleZ, isLeft: true, isFront: false },
    { x: wheelTrackHalf, z: rearAxleZ, isLeft: false, isFront: false },
  ];

  // Independent wheel spin angles so Tank Turn (坦克掉头) visibly locks the inner rear wheel
  const wheelSpinAngles = [0, 0, 0, 0];

  const updateWheelInstances = (steer: number) => {
    for (let i = 0; i < 4; i++) {
      const wd = wheelDefs[i];
      const wheelSteer = wd.isFront ? steer : 0;
      const spinAngle = wheelSpinAngles[i];

      // Right side spins -spinAngle around local X; left side is flipped PI around Y so +spinAngle matches world forward roll
      _steerQuat.setFromAxisAngle(_yAxis, wheelSteer);
      _spinQuat.setFromAxisAngle(_xAxis, wd.isLeft ? spinAngle : -spinAngle);

      _wheelQuat.copy(_steerQuat);
      if (wd.isLeft) {
        _wheelQuat.multiply(_flipQuat);
      }
      _wheelQuat.multiply(_spinQuat);

      _wheelPos.set(wd.x, wheelRadiusCurrent, wd.z);
      _wheelMat4.compose(_wheelPos, _wheelQuat, _wheelScale);

      tiresInstanced.setMatrixAt(i, _wheelMat4);
      sidewallsInstanced.setMatrixAt(i, _wheelMat4);
      rimsInstanced.setMatrixAt(i, _wheelMat4);
      wheelBrightInstanced.setMatrixAt(i, _wheelMat4);

      // Stationary brake calipers (front 2 steer with knuckle; rear 2 stay aligned with axle)
      _calOffset.set(wd.isLeft ? 0.07 : -0.07, 0.04, wd.isFront ? 0.155 : -0.155);
      _calOffset.applyQuaternion(_steerQuat);
      _calOffset.x += wd.x;
      _calOffset.y += wheelRadiusCurrent;
      _calOffset.z += wd.z;
      _calMat4.compose(_calOffset, _steerQuat, _wheelScale);
      calipersInstanced.setMatrixAt(i, _calMat4);
    }

    tiresInstanced.instanceMatrix.needsUpdate = true;
    sidewallsInstanced.instanceMatrix.needsUpdate = true;
    rimsInstanced.instanceMatrix.needsUpdate = true;
    wheelBrightInstanced.instanceMatrix.needsUpdate = true;
    calipersInstanced.instanceMatrix.needsUpdate = true;
  };
  updateWheelInstances(0);

  // =========================================================================
  // 11. MERGE STATIC SAME-MATERIAL SUB-MESHES ACROSS CONTAINERS (< 40 DRAW CALLS)
  // =========================================================================
  const excludeMaterials = new Set<THREE.Material>([dashScreenMat]);
  const excludeObjects = new Set<THREE.Object3D>([
    contactShadowMesh,
    bodyGroup,
    unsprungAxleGroup,
    steeringWheelMount,
    snorkelGroup,
    sportRackGroup,
    moboxGroup,
    tailgateGroup,
    drawerGroup,
    cabGlassMesh,
    moboxRearGlass,
    headlightLensMesh,
    beamConesMesh,
    headlightSpotL,
    headlightSpotR,
    auxLightSpot,
    tiresInstanced,
    sidewallsInstanced,
    rimsInstanced,
    wheelBrightInstanced,
    calipersInstanced,
    coilSpringsInstanced,
    shockStrutsInstanced,
  ]);

  mergeStaticMeshesInContainer(root, excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(unsprungAxleGroup, excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(bodyGroup, excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(snorkelGroup, excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(sportRackContent, excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(moboxContent, excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(tailgateGroup, excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(drawerGroup, excludeObjects, excludeMaterials, trackGeo);

  // =========================================================================
  // 12. KINEMATICS, LIGHTING & MOBOX / TAILGATE ANIMATION STATE
  // =========================================================================
  let suspTime = 0;
  let currentSteer = 0;
  let currentRoll = 0;
  let currentPitch = 0;
  let currentHeave = 0;
  let currentDriftYaw = 0;
  let baseTailIntensity = 1.8;
  let brakeGlow = 0;
  let reverseGlow = 0;
  const telemetryOut = { pitchRad: 0, rollRad: 0 };

  // Authentic JMC Dadao factory configuration state (K-Man nitrogen dampers + 涉水喉)
  let damperMode: DadaoDamperModeId = 'overland';
  let rideLiftCurrent = DADAO_DAMPER_MAP[damperMode].liftOffset;
  let targetSnorkelOn = true;
  let snorkelAnim = 1; // 1 = factory snorkel mounted, 0 = removed

  // Authentic JMC Dadao ATS & Off-Road Assist state
  let activeAtsMode: DadaoModeId | null = null;
  let atsCrawlControl = false;
  let atsTankTurn = false;
  let atsTankTurnSteer = 0;

  let targetMoboxOn = false;
  let targetTailgateOpen = false;
  let moboxAnim = 0; // 0 = open bed + sport rack, 1 = Mobox hard-shell mounted
  let tailgateAnim = 0; // 0 = closed upright, 1 = camp balcony folded flat + drawers deployed

  let lastLightsOn = true;
  let lastForestFactor = 0;
  let lastNightFactor = 0;
  let lastWeatherMix = 1;

  const applyPaint = (paint: PaintFinish) => {
    paintMat.color.set(paint.hex);
    paintMat.metalness = paint.metalness;
    paintMat.roughness = paint.roughness;
    paintMat.clearcoat = paint.clearcoat ?? 0.98;
    paintMat.clearcoatRoughness = paint.clearcoatRoughness ?? 0.06;
    paintMat.iridescence = paint.iridescence ?? 0.10;
    paintMat.iridescenceIOR = paint.iridescenceIOR ?? 1.32;
    const thickness = paint.iridescenceThicknessRange ?? [200, 360];
    paintMat.iridescenceThicknessMinimum = thickness[0];
    paintMat.iridescenceThicknessMaximum = thickness[1];
    paintMat.specularIntensity = paint.specularIntensity ?? 1.0;
    paintMat.specularColor.set(paint.specularColor ?? '#ffffff');
    paintMat.envMapIntensity = paint.envMapIntensity ?? 1.10;
    const flakeScale = paint.flakeNormalScale ?? 0.045;
    paintMat.normalScale.set(flakeScale, flakeScale);
    moboxShellMat.color.set(paint.roofHex);
  };

  const resolveDadaoPaint = (paintId: string): PaintFinish => {
    for (let i = 0; i < DADAO_PAINTS.length; i++) {
      if (DADAO_PAINTS[i].id === paintId) return DADAO_PAINTS[i];
    }
    for (let i = 0; i < DADAO_PAINTS.length; i++) {
      if (DADAO_PAINTS[i].id === DEFAULT_DADAO_PAINT_ID) return DADAO_PAINTS[i];
    }
    return DADAO_PAINTS[0];
  };

  // Ensure the default 宇境灰 four-layer paint is fully applied on the very first frame
  applyPaint(resolveDadaoPaint(DEFAULT_DADAO_PAINT_ID));

  const syncMoboxTailgatePose = () => {
    // Strictly exclusive transition: sport rack retracts fully (0..0.48) before Mobox descends (0.50..1.0)
    // so both groups are never visible in the same frame (saves 2 peak draw calls).
    const rackOut = THREE.MathUtils.smoothstep(moboxAnim, 0.0, 0.48);
    sportRackGroup.position.set(0, sportRackPivotY + rackOut * 1.45, sportRackPivotZ - rackOut * 0.12);
    sportRackGroup.scale.setScalar(Math.max(0.01, 1 - rackOut * 0.98));
    sportRackGroup.visible = moboxAnim < 0.48;

    const moboxIn = THREE.MathUtils.smoothstep(moboxAnim, 0.50, 1.0);
    const moboxDrop = 1 - moboxIn;
    moboxGroup.position.set(0, moboxPivotY + moboxDrop * 1.85, moboxPivotZ + moboxDrop * 0.14);
    moboxGroup.scale.setScalar(Math.max(0.01, 0.04 + moboxIn * 0.96));
    moboxGroup.visible = moboxAnim >= 0.50;

    // Smooth fold-down tailgate camp balcony (0 -> +90° around bottom hinge)
    const tailSmooth = tailgateAnim * tailgateAnim * (3 - 2 * tailgateAnim);
    tailgateGroup.rotation.x = tailSmooth * (Math.PI * 0.5);

    // Staggered pull-out drawer/cabinet slide (extends onto open tailgate once clear)
    const drawerSlide = THREE.MathUtils.smoothstep(tailgateAnim, 0.28, 1.0);
    const drawerEase = drawerSlide * drawerSlide * (3 - 2 * drawerSlide);
    drawerGroup.position.set(0, 0.86, drawerBaseZ + drawerEase * 0.58);
    // Hide drawers when completely enclosed inside closed Mobox to save 2 draw calls
    drawerGroup.visible = !(moboxIn > 0.95 && tailgateAnim < 0.04);
  };

  const syncSnorkelPose = () => {
    // Factory 高位涉水喉 scale/visibility transition (shared materials → zero shader recompile)
    const sSmooth = snorkelAnim * snorkelAnim * (3 - 2 * snorkelAnim);
    snorkelGroup.scale.setScalar(Math.max(0.01, sSmooth));
    snorkelGroup.visible = snorkelAnim > 0.015;
  };

  const syncRidePose = () => {
    const wheelLiftOffset = wheelRadiusCurrent - baseWheelRadius;
    bodyGroup.position.y = currentHeave + rideLiftCurrent + wheelLiftOffset;
    updateSuspensionInstances(
      currentHeave + rideLiftCurrent + wheelLiftOffset,
      currentRoll,
      currentPitch,
    );
  };

  const syncWheelRadiusPose = () => {
    const wheelLiftOffset = wheelRadiusCurrent - baseWheelRadius;
    unsprungAxleGroup.position.y = wheelLiftOffset;
    rearLeftMarker.position.y = wheelRadiusCurrent * 0.15;
    rearRightMarker.position.y = wheelRadiusCurrent * 0.15;
    updateWheelInstances(currentSteer);
    bodyGroup.position.y = currentHeave + rideLiftCurrent + wheelLiftOffset;
    updateSuspensionInstances(
      currentHeave + rideLiftCurrent + wheelLiftOffset,
      currentRoll,
      currentPitch,
    );
  };

  const applyWheelStyle = (tireSpec: TireSpecId, rimStyle: RimStyleId, immediate: boolean) => {
    currentTireSpec = tireSpec;
    currentRimStyle = rimStyle;
    const isMt = tireSpec === '35-mt';
    const isBeadlock = rimStyle === 'beadlock';
    tiresInstanced.geometry = isMt ? tireMtGeo : tireAtGeo;
    tiresInstanced.material = isMt ? tireTreadMtMat : tireTreadAtMat;
    sidewallsInstanced.geometry = isMt ? sidewallMtGeo : sidewallAtGeo;
    sidewallsInstanced.material = isMt ? tireSidewallMtMat : tireSidewallAtMat;
    rimsInstanced.geometry = isBeadlock ? rimBeadlockGeo : rimFactoryGeo;
    wheelBrightInstanced.geometry = isBeadlock ? wheelBrightBeadlockGeo : wheelBrightFactoryGeo;
    wheelRadiusTarget = VEHICLE_WHEEL_RADIUS.dadao[tireSpec];
    if (immediate) {
      wheelRadiusCurrent = wheelRadiusTarget;
      syncWheelRadiusPose();
    }
  };

  const applyLights = () => {
    const on = lastLightsOn;
    const forestFactor = lastForestFactor;
    const nightFactor = lastNightFactor;
    const weatherMix = lastWeatherMix;

    const duskBoost = Math.max(forestFactor * 0.55, nightFactor * 1.45);
    drlWhiteMat.emissiveIntensity = on ? 1.55 + duskBoost * 1.15 : 0.14;
    amberDrlMat.emissiveIntensity = on ? 2.1 + nightFactor * 1.15 : 0.12;
    baseTailIntensity = on ? 1.8 + nightFactor * 1.35 : 0.35;
    taillightMat.emissiveIntensity = baseTailIntensity + brakeGlow * 3.4;

    // 220V / 400W bed power panel LED glows brightest when tailgate/Mobox active
    const campActiveMix = Math.max(tailgateAnim, moboxAnim * 0.65);
    powerLedMat.emissiveIntensity =
      (on ? 0.55 : 0.15) + campActiveMix * (2.25 + nightFactor * 1.1);

    const headSpotVal = on ? 2.8 + forestFactor * 7.5 + nightFactor * 44.0 : 0;
    headlightSpotL.intensity = headSpotVal;
    headlightSpotR.intensity = headSpotVal;

    const auxSpotVal = on ? 1.4 + forestFactor * 5.2 + nightFactor * 46.0 : 0;
    auxLightSpot.intensity = auxSpotVal;

    const mistVis = forestFactor * weatherMix * 0.16;
    const nightVis = nightFactor * 0.26;
    const coneOpacity = on
      ? Math.min(0.32, Math.max(mistVis, nightVis) + mistVis * nightFactor * 0.45)
      : 0;
    headlightBeamUniforms.uOpacity.value = coneOpacity;
    beamConesMesh.visible = coneOpacity > 0.004;
  };

  const snapPosesToTargets = () => {
    rideLiftCurrent = DADAO_DAMPER_MAP[damperMode].liftOffset;
    snorkelAnim = targetSnorkelOn ? 1 : 0;
    moboxAnim = targetMoboxOn ? 1 : 0;
    tailgateAnim = targetTailgateOpen ? 1 : 0;
    syncMoboxTailgatePose();
    syncSnorkelPose();
    syncRidePose();
    applyLights();
  };

  const setFactoryConfig = (
    cfg: { damper: DadaoDamperModeId; snorkel: boolean },
    immediate = false,
  ) => {
    damperMode = cfg.damper;
    targetSnorkelOn = cfg.snorkel;
    if (immediate) {
      snapPosesToTargets();
    }
  };

  const setOpenAir = (moboxOn: boolean, tailgateOpen: boolean, immediate = false) => {
    targetMoboxOn = moboxOn;
    targetTailgateOpen = tailgateOpen;
    if (immediate) {
      snapPosesToTargets();
    }
  };

  return {
    meta: DADAO_VEHICLE_META,
    root,
    bodyGroup,
    setAtsState: (
      mode: DadaoModeId,
      crawlControl: boolean,
      tankTurn: boolean,
      tankTurnSteer: number,
    ) => {
      activeAtsMode = mode;
      atsCrawlControl = crawlControl;
      atsTankTurn = tankTurn;
      atsTankTurnSteer = tankTurnSteer;
    },
    setFactoryConfig,
    setPaint: applyPaint,
    setLights: (on: boolean, forestFactor: number, nightFactor = 0, weatherMix = 1) => {
      lastLightsOn = on;
      lastForestFactor = forestFactor;
      lastNightFactor = nightFactor;
      lastWeatherMix = weatherMix;
      applyLights();
    },
    setOpenAir,
    applyConfig: (config: VehicleConfig, options?: VehicleApplyOptions) => {
      const immediate = options?.immediate === true;
      applyPaint(resolveDadaoPaint(config.paintId));
      applyWheelStyle(config.tireSpec, config.rimStyle, immediate);
      setFactoryConfig(
        { damper: config.dadao.damper, snorkel: config.dadao.snorkel },
        immediate,
      );
      setOpenAir(config.dadao.mobox, config.dadao.tailgateOpen, immediate);
    },
    updateOpenAir: (dt: number) => {
      const prevMobox = moboxAnim;
      const prevTail = tailgateAnim;
      moboxAnim = THREE.MathUtils.damp(moboxAnim, targetMoboxOn ? 1 : 0, 6.0, dt);
      tailgateAnim = THREE.MathUtils.damp(tailgateAnim, targetTailgateOpen ? 1 : 0, 6.4, dt);

      syncMoboxTailgatePose();

      if (Math.abs(moboxAnim - prevMobox) > 0.0005 || Math.abs(tailgateAnim - prevTail) > 0.0005) {
        applyLights();
      }

      snorkelAnim = THREE.MathUtils.damp(snorkelAnim, targetSnorkelOn ? 1 : 0, 7.5, dt);
      syncSnorkelPose();

      // Smooth tire radius transition (rate 9.0) across wheels, calipers, axles & sprung body
      const prevRadius = wheelRadiusCurrent;
      if (Math.abs(wheelRadiusCurrent - wheelRadiusTarget) > 0.00002) {
        wheelRadiusCurrent = THREE.MathUtils.damp(wheelRadiusCurrent, wheelRadiusTarget, 9.0, dt);
        if (Math.abs(wheelRadiusCurrent - wheelRadiusTarget) < 0.00004) {
          wheelRadiusCurrent = wheelRadiusTarget;
        }
      }
      if (wheelRadiusCurrent !== prevRadius) {
        syncWheelRadiusPose();
      }
    },
    updateKinematics: (
      dt: number,
      speed: number,
      steerAngle: number,
      roadRoll: number,
      roadPitch: number,
      waveBump: number,
      goatMode: GoatModeId,
      accelPitchOffset: number,
      isBraking: boolean,
      isReversing: boolean,
      driftYawOffset: number,
    ) => {
      const modeCfg = activeAtsMode ? DADAO_MODE_MAP[activeAtsMode] : GOAT_MODE_MAP[goatMode];
      const wheelspinScale = activeAtsMode ? DADAO_MODE_MAP[activeAtsMode].wheelspinScale : 1.0;
      const absSpeed = Math.abs(speed);
      const damper = DADAO_DAMPER_MAP[damperMode];
      const effectiveFreq =
        (atsCrawlControl ? 0.56 : modeCfg.suspensionFreq) * damper.freqScale;
      const effectiveTravel =
        (atsCrawlControl ? 1.85 : modeCfg.suspensionTravel) * damper.travelScale;
      const effectiveArticulation = atsCrawlControl ? 1.72 : modeCfg.articulationScale;
      suspTime += dt * (1.05 + absSpeed * 0.62) * effectiveFreq;

      // Spin all 4 wheels accurately by dynamic wheel radius (with ATS wheelspin scaling and Tank Turn lock)
      const spinRadius = Math.max(0.2, wheelRadiusCurrent);
      const baseSpinDelta =
        (speed * dt * (absSpeed > 0.4 ? (0.85 + 0.15 * wheelspinScale) : 1.0)) / spinRadius;
      const tankPivotActive = atsTankTurn && Math.abs(atsTankTurnSteer) > 0.08 && absSpeed < 6.8;
      for (let i = 0; i < 4; i++) {
        const wd = wheelDefs[i];
        let spinMult = 1.0;
        if (tankPivotActive && !wd.isFront) {
          // Lock inner rear wheel (left rear when steering left > 0; right rear when steering right < 0)
          const isInnerRear =
            (atsTankTurnSteer > 0 && wd.isLeft) || (atsTankTurnSteer < 0 && !wd.isLeft);
          spinMult = isInnerRear ? 0.0 : 1.85;
        }
        wheelSpinAngles[i] += baseSpinDelta * spinMult;
      }

      currentSteer = THREE.MathUtils.damp(currentSteer, steerAngle, 9, dt);
      steeringWheelSpin.rotation.z = currentSteer * 3.8;
      updateWheelInstances(currentSteer);

      // Long-wheelbase 220mm+ Watt's-linkage off-road suspension tuning
      const movingFactor = Math.min(1, absSpeed / 1.4);
      const travelAmp = effectiveTravel * 1.06;
      const driveBounce =
        movingFactor *
        (Math.sin(suspTime * 4.0) * 0.022 + Math.cos(suspTime * 6.8) * 0.011) *
        travelAmp;
      const idleHum = Math.sin(suspTime * 13.8) * 0.0017;
      const targetHeave = driveBounce + idleHum + waveBump * 0.072;

      const rockCrawlFlex =
        (activeAtsMode === 'rock' || atsCrawlControl || (!activeAtsMode && goatMode === 'rock')) &&
        absSpeed > 0.12
          ? Math.sin(suspTime * 2.1) * 0.042
          : 0;
      const targetRoll =
        roadRoll * effectiveArticulation * 0.96 +
        Math.sin(suspTime * 2.3) * (movingFactor * 0.018 * travelAmp + 0.002) +
        rockCrawlFlex -
        currentSteer * (0.06 + Math.min(absSpeed, 18) * 0.0042);

      const targetPitch =
        roadPitch * Math.min(1.32, effectiveArticulation) +
        accelPitchOffset * 0.92 +
        Math.cos(suspTime * 2.9) * (movingFactor * 0.013 * travelAmp + 0.002) -
        waveBump * 0.022;

      currentHeave = THREE.MathUtils.damp(currentHeave, targetHeave, 10, dt);
      currentRoll = THREE.MathUtils.damp(currentRoll, targetRoll, 8.8, dt);
      currentPitch = THREE.MathUtils.damp(currentPitch, targetPitch, 8.8, dt);
      currentDriftYaw = THREE.MathUtils.damp(currentDriftYaw, driftYawOffset, 7.5, dt);

      // K-Man nitrogen damper preset smoothly lifts/lowers the sprung body & extends the coilovers
      rideLiftCurrent = THREE.MathUtils.damp(rideLiftCurrent, damper.liftOffset, 5.5, dt);

      const wheelLiftOffset = wheelRadiusCurrent - baseWheelRadius;
      bodyGroup.position.y = currentHeave + rideLiftCurrent + wheelLiftOffset;
      bodyGroup.rotation.z = currentRoll;
      bodyGroup.rotation.x = currentPitch;
      bodyGroup.rotation.y = currentDriftYaw;

      updateSuspensionInstances(
        currentHeave + rideLiftCurrent + wheelLiftOffset,
        currentRoll,
        currentPitch,
      );

      brakeGlow = THREE.MathUtils.damp(brakeGlow, isBraking ? 1.0 : 0.0, 14, dt);
      reverseGlow = THREE.MathUtils.damp(reverseGlow, isReversing ? 1.0 : 0.0, 12, dt);
      taillightMat.emissiveIntensity = baseTailIntensity + brakeGlow * 3.4;
      reverseLampMat.emissiveIntensity = 0.35 + reverseGlow * 2.6;

      telemetryOut.pitchRad = currentPitch;
      telemetryOut.rollRad = currentRoll;
    },
    getKinematicsState: (out: VehicleKinematicsState) => {
      out.suspTime = suspTime;
      out.steer = currentSteer;
      out.roll = currentRoll;
      out.pitch = currentPitch;
      out.heave = currentHeave;
      out.driftYaw = currentDriftYaw;
      out.wheelSpin = wheelSpinAngles[0];
      out.brakeGlow = brakeGlow;
      out.reverseGlow = reverseGlow;
      return out;
    },
    syncKinematicsState: (state: VehicleKinematicsState) => {
      suspTime = state.suspTime;
      currentSteer = state.steer;
      currentRoll = state.roll;
      currentPitch = state.pitch;
      currentHeave = state.heave;
      currentDriftYaw = state.driftYaw;
      brakeGlow = state.brakeGlow;
      reverseGlow = state.reverseGlow;
      for (let i = 0; i < wheelSpinAngles.length; i++) {
        wheelSpinAngles[i] = state.wheelSpin;
      }
      steeringWheelSpin.rotation.z = currentSteer * 3.8;
      updateWheelInstances(currentSteer);
      const wheelLiftOffset = wheelRadiusCurrent - baseWheelRadius;
      bodyGroup.position.y = currentHeave + rideLiftCurrent + wheelLiftOffset;
      bodyGroup.rotation.z = currentRoll;
      bodyGroup.rotation.x = currentPitch;
      bodyGroup.rotation.y = currentDriftYaw;
      updateSuspensionInstances(
        currentHeave + rideLiftCurrent + wheelLiftOffset,
        currentRoll,
        currentPitch,
      );
    },
    getRearWheelWorldPositions: (leftOut: THREE.Vector3, rightOut: THREE.Vector3) => {
      const contactY = wheelRadiusCurrent * 0.15;
      rearLeftMarker.position.y = contactY;
      rearRightMarker.position.y = contactY;
      rearLeftMarker.getWorldPosition(leftOut);
      rearRightMarker.getWorldPosition(rightOut);
    },
    getDriveReadyProgress: () => 1 - THREE.MathUtils.clamp(tailgateAnim, 0, 1),
    warmupAlternateGeometries: (renderOnce: () => void) => {
      const prevTire = currentTireSpec;
      const prevRim = currentRimStyle;
      const prevRadius = wheelRadiusCurrent;
      const prevTarget = wheelRadiusTarget;
      const altTire: TireSpecId = prevTire === '32-at' ? '35-mt' : '32-at';
      const altRim: RimStyleId = prevRim === 'factory-alloy' ? 'beadlock' : 'factory-alloy';
      applyWheelStyle(altTire, altRim, true);
      renderOnce();
      applyWheelStyle(prevTire, prevRim, false);
      wheelRadiusTarget = prevTarget;
      wheelRadiusCurrent = prevRadius;
      syncWheelRadiusPose();
    },
    getSprungPitchRoll: () => telemetryOut,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of ownedTextures) t.dispose();
    },
  };
}
