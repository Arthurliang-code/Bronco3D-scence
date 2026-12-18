import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  VEHICLE_WHEEL_RADIUS,
  type RimStyleId,
  type TireSpecId,
  type VehicleConfig,
} from '../types/catalog';
import { BRONCO_PAINTS, GOAT_MODE_MAP, type GoatModeId, type PaintFinish } from '../types/scene';
import type { ProceduralTexturePack } from './textures';
import {
  BRONCO_VEHICLE_META,
  mergeStaticMeshesInContainer,
  prepNonIndexed,
  type OverlandVehicleHandle,
  type VehicleApplyOptions,
  type VehicleKinematicsState,
} from './vehicleRig';

export interface BroncoModelHandle extends OverlandVehicleHandle {
  setFactoryConfig: (
    cfg: { winch: boolean; roofGear: boolean },
    immediate?: boolean,
  ) => void;
}

// Zero-allocation scratch math for per-frame InstancedMesh matrix composition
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

/**
 * Builds an automotive-grade procedural 2-Door Ford Bronco Sasquatch Overland 4x4.
 * Features real arched wheel-well cutouts, helical coilover shocks & control arms,
 * 3D knobby tire lugs & forged beadlock rims with stationary calipers & perforated rotors,
 * recessed multi-element halo LED headlights, front recovery winch, interior roll cage &
 * glowing overland infotainment screen, tailgate hinges, and expedition roof gear.
 * Oriented facing -Z (forward along trail), tires resting flush at Y = 0.
 */
export function createBroncoModel(
  textures: ProceduralTexturePack,
  initialPaint: PaintFinish,
  _isSoftwareGl: boolean,
): BroncoModelHandle {
  const root = new THREE.Group();
  root.name = 'BroncoRoot';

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
  // 1. CALIBRATED AUTOMOTIVE PBR MATERIALS (Clearcoat, Powdercoat, Rubber, Glass)
  // =========================================================================
  const paintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initialPaint.hex),
      metalness: initialPaint.metalness,
      roughness: initialPaint.roughness,
      roughnessMap: textures.paintFlakeBump,
      clearcoat: 0.86,
      clearcoatRoughness: 0.15,
      ior: 1.5,
      specularIntensity: 0.74,
      envMapIntensity: 0.86,
    }),
  );

  const roofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialPaint.roofHex),
      metalness: 0.04,
      roughness: 0.84,
      envMapIntensity: 0.16,
    }),
  );

  const mattePlasticMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x191c20,
      metalness: 0.04,
      roughness: 0.91,
      envMapIntensity: 0.12,
    }),
  );

  const rubberSealMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x121417,
      metalness: 0.01,
      roughness: 0.95,
      envMapIntensity: 0.08,
    }),
  );

  const powdercoatSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x22262d,
      metalness: 0.48,
      roughness: 0.56,
      envMapIntensity: 0.34,
    }),
  );

  const brushedAluMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd0d6dc,
      metalness: 0.94,
      roughness: 0.24,
      anisotropy: 0.65,
      envMapIntensity: 0.95,
    }),
  );

  const chromeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xedf1f5,
      metalness: 0.98,
      roughness: 0.12,
      envMapIntensity: 1.15,
    }),
  );

  const brakeRotorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9aa2aa,
      metalness: 0.88,
      roughness: 0.34,
    }),
  );

  // 35" M/T and 32" A/T tire material pairs share identical MeshStandardMaterial
  // channel setup (both bumpMap-driven) so SKU swaps never trigger shader recompiles.
  const tireTreadMatMt = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x17191c,
      metalness: 0.01,
      roughness: 0.94,
      envMapIntensity: 0.09,
      bumpMap: textures.tireTreadBump,
      bumpScale: 0.06,
    }),
  );

  const tireSidewallMatMt = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.tireSidewallMtMap,
      metalness: 0.02,
      roughness: 0.91,
      envMapIntensity: 0.11,
      bumpMap: textures.tireSidewallBump,
      bumpScale: 0.055,
    }),
  );

  const tireTreadMatAt = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a1c20,
      metalness: 0.01,
      roughness: 0.92,
      envMapIntensity: 0.09,
      bumpMap: textures.tireTreadAtBump,
      bumpScale: 0.045,
    }),
  );

  const tireSidewallMatAt = trackMat(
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

  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2e333a,
      metalness: 0.74,
      roughness: 0.36,
      envMapIntensity: 0.45,
    }),
  );

  const alloyRimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc4cbd3,
      metalness: 0.88,
      roughness: 0.27,
      envMapIntensity: 0.58,
    }),
  );

  const beadlockRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xaeb6bf,
      metalness: 0.80,
      roughness: 0.36,
      envMapIntensity: 0.46,
    }),
  );

  const caliperRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc8261e,
      metalness: 0.42,
      roughness: 0.3,
    }),
  );

  const bilsteinBlueMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e6bb8,
      metalness: 0.68,
      roughness: 0.32,
    }),
  );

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
      opacity: 0.62,
      ior: 1.52,
      depthWrite: false,
    }),
  );

  const clearLensMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.05,
      roughness: 0.06,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
  );

  const interiorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x23211e,
      metalness: 0.02,
      roughness: 0.91,
      envMapIntensity: 0.11,
    }),
  );

  const saddleLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x764b2c,
      metalness: 0.02,
      roughness: 0.82,
      envMapIntensity: 0.14,
    }),
  );

  const headlightHaloMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      emissive: new THREE.Color(0xfff1cf),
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
      emissiveIntensity: 1.65,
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

  const lightbarEmissiveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff5db,
      emissive: new THREE.Color(0xffe1a4),
      emissiveIntensity: 2.2,
      roughness: 0.14,
      metalness: 0.1,
    }),
  );

  const grilleFaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.grilleBadge,
      roughness: 0.56,
      metalness: 0.3,
    }),
  );

  const dashScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.dashScreen,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: textures.dashScreen,
      emissiveIntensity: 0.95,
      roughness: 0.18,
      metalness: 0.08,
    }),
  );

  const plateMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.broncoLicensePlate,
      roughness: 0.42,
      metalness: 0.22,
    }),
  );

  const tractionBoardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc59352,
      roughness: 0.90,
      metalness: 0.02,
      envMapIntensity: 0.12,
    }),
  );

  const cargoCaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2e342f,
      roughness: 0.86,
      metalness: 0.05,
      envMapIntensity: 0.15,
    }),
  );

  const mirrorGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdde5ea,
      metalness: 0.96,
      roughness: 0.08,
      envMapIntensity: 1.15,
    }),
  );

  // =========================================================================
  // 2. SOFT RADIAL CONTACT SHADOW PLANE
  // =========================================================================
  const shadowPlaneGeo = trackGeo(new THREE.PlaneGeometry(3.6, 5.6));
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
  contactShadowMesh.position.set(0, 0.03, 0.06);
  root.add(contactShadowMesh);

  // =========================================================================
  // 3. CHASSIS LADDER FRAME, AXLES, CONTROL ARMS & HELICAL COILOVER SHOCKS
  // =========================================================================
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'BroncoSprungBody';
  bodyGroup.rotation.order = 'YXZ';
  root.add(bodyGroup);

  // Unsprung axle/diff/control-arm assembly lifts with dynamic wheel radius so tire
  // contact stays flush at local Y = 0 for both 35" M/T and 32" A/T SKUs.
  const unsprungAxleGroup = new THREE.Group();
  unsprungAxleGroup.name = 'BroncoUnsprungAxles';
  root.add(unsprungAxleGroup);

  const baseWheelRadius = VEHICLE_WHEEL_RADIUS.bronco['35-mt'];
  const atWheelRadius = VEHICLE_WHEEL_RADIUS.bronco['32-at'];
  let activeTireSpec: TireSpecId = '35-mt';
  let activeRimStyle: RimStyleId = 'beadlock';
  let targetWheelRadius = baseWheelRadius;
  let wheelRadiusCurrent = baseWheelRadius;

  const wheelTrackHalf = 0.99;
  const frontAxleZ = -1.36;
  const rearAxleZ = 1.24;

  // Boxed dual steel frame rails & crossmembers
  const frameRailGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.14, 3.85));
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(frameRailGeo, powdercoatSteelMat);
    rail.position.set(side * 0.46, 0.54, -0.05);
    rail.castShadow = true;
    bodyGroup.add(rail);
  }
  const crossMemberGeo = trackGeo(new THREE.BoxGeometry(1.02, 0.1, 0.14));
  for (const cz of [-1.68, -0.58, 0.48, 1.56]) {
    const cm = new THREE.Mesh(crossMemberGeo, powdercoatSteelMat);
    cm.position.set(0, 0.54, cz);
    bodyGroup.add(cm);
  }

  // Underbody floor pan & transfer case skid
  const floorPanGeo = trackGeo(new THREE.BoxGeometry(1.48, 0.08, 2.7));
  const floorPan = new THREE.Mesh(floorPanGeo, mattePlasticMat);
  floorPan.position.set(0, 0.64, 0.1);
  bodyGroup.add(floorPan);

  // Solid rear Dana 44 axle + differential pumpkin + front IFS CV half-shafts & A-arms
  const rearAxleGeo = trackGeo(new THREE.CylinderGeometry(0.062, 0.062, 1.88, 14));
  rearAxleGeo.rotateZ(Math.PI / 2);
  const rearAxle = new THREE.Mesh(rearAxleGeo, powdercoatSteelMat);
  rearAxle.position.set(0, baseWheelRadius, rearAxleZ);
  unsprungAxleGroup.add(rearAxle);

  const diffGeo = trackGeo(new THREE.SphereGeometry(0.15, 16, 12));
  const rearDiff = new THREE.Mesh(diffGeo, powdercoatSteelMat);
  rearDiff.position.set(0.12, baseWheelRadius, rearAxleZ);
  unsprungAxleGroup.add(rearDiff);

  // Driveshaft connecting center transfer case to rear differential
  const driveShaftGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 1.38, 10));
  driveShaftGeo.rotateX(Math.PI / 2 - 0.12);
  const driveShaft = new THREE.Mesh(driveShaftGeo, powdercoatSteelMat);
  driveShaft.position.set(0.06, 0.56, 0.58);
  unsprungAxleGroup.add(driveShaft);

  // Front IFS lower control arms + CV shafts
  const armGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.055, 0.18));
  const cvGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.62, 10));
  cvGeo.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const lca = new THREE.Mesh(armGeo, powdercoatSteelMat);
    lca.position.set(side * 0.64, baseWheelRadius - 0.05, frontAxleZ);
    lca.rotation.z = side * -0.1;
    unsprungAxleGroup.add(lca);

    const cv = new THREE.Mesh(cvGeo, rubberSealMat);
    cv.position.set(side * 0.64, baseWheelRadius + 0.02, frontAxleZ);
    unsprungAxleGroup.add(cv);
  }
  const frontDiff = new THREE.Mesh(diffGeo, powdercoatSteelMat);
  frontDiff.scale.setScalar(0.85);
  frontDiff.position.set(-0.12, baseWheelRadius + 0.02, frontAxleZ);
  unsprungAxleGroup.add(frontDiff);

  // Authentic Helical Bilstein-style Coilover Shock Absorbers (TubeGeometry spring helix!)
  const coilPts: THREE.Vector3[] = [];
  const coilTurns = 6;
  const coilSteps = 42;
  for (let i = 0; i <= coilSteps; i++) {
    const t = i / coilSteps;
    const ang = t * Math.PI * 2 * coilTurns;
    coilPts.push(new THREE.Vector3(Math.cos(ang) * 0.062, t * 0.36, Math.sin(ang) * 0.062));
  }
  const coilSpringGeo = trackGeo(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 42, 0.014, 6, false),
  );
  const shockBodyGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.44, 10));
  const shockCoords: [number, number][] = [
    [-0.72, frontAxleZ],
    [0.72, frontAxleZ],
    [-0.72, rearAxleZ],
    [0.72, rearAxleZ],
  ];

  // All 4 corners share 2 InstancedMesh draw calls (coil spring + damper barrel)
  const coilSpringsInstanced = new THREE.InstancedMesh(coilSpringGeo, caliperRedMat, 4);
  coilSpringsInstanced.frustumCulled = false;
  bodyGroup.add(coilSpringsInstanced);

  const shockStrutsInstanced = new THREE.InstancedMesh(shockBodyGeo, bilsteinBlueMat, 4);
  shockStrutsInstanced.frustumCulled = false;
  bodyGroup.add(shockStrutsInstanced);

  const updateSuspensionInstances = (heave: number, roll: number, pitch: number) => {
    for (let i = 0; i < 4; i++) {
      const [sx, sz] = shockCoords[i];
      const isLeft = i % 2 === 0;
      const isFront = i < 2;
      const cornerDelta =
        heave +
        (isLeft ? -roll * 0.72 : roll * 0.72) +
        (isFront ? pitch * 1.15 : -pitch * 1.15);
      const compScale = THREE.MathUtils.clamp(1.0 + cornerDelta * 2.4, 0.65, 1.38);

      _shockPos.set(sx, 0.52 - cornerDelta * 0.45, sz);
      _shockScale.set(1, compScale, 1);
      _shockMat4.compose(_shockPos, _identityQuat, _shockScale);
      coilSpringsInstanced.setMatrixAt(i, _shockMat4);

      _shockPos.set(sx, 0.72 - cornerDelta * 0.25, sz);
      _shockScale.set(1, 1, 1);
      _shockMat4.compose(_shockPos, _identityQuat, _shockScale);
      shockStrutsInstanced.setMatrixAt(i, _shockMat4);
    }
    coilSpringsInstanced.instanceMatrix.needsUpdate = true;
    shockStrutsInstanced.instanceMatrix.needsUpdate = true;
  };
  updateSuspensionInstances(0, 0, 0);

  // =========================================================================
  // 4. SCULPTED LOWER BODY TUB WITH REAL ARCHED WHEEL-WELL & OPEN-DOOR CUTOUTS
  // =========================================================================
  // Side silhouette in (profileX -> worldZ, profileY -> worldY) with arched wheel openings
  // and a real recessed front-door sill cutout (-0.68..+0.50) for authentic doors-off open-air mode!
  const wheelArchR = 0.57;
  const archCenterY = 0.52;
  const bodyProfile = new THREE.Shape();
  // Start just in front of front bumper overhang
  bodyProfile.moveTo(-2.06, 0.74);
  bodyProfile.lineTo(-2.08, 1.24); // Upright Bronco nose
  bodyProfile.quadraticCurveTo(-2.07, 1.32, -1.97, 1.34); // Crisp top nose bevel
  bodyProfile.lineTo(-0.74, 1.35); // Sculpted horizontal hood shoulder
  bodyProfile.lineTo(-0.71, 1.31); // Leading edge of front door opening (bevel-compensated)
  // Recessed open-door sill cutout (exposes saddle-leather seats & floorwell when doors are off)
  bodyProfile.lineTo(-0.71, 0.73);
  bodyProfile.lineTo(0.53, 0.73);
  bodyProfile.lineTo(0.53, 1.31); // Trailing edge of front door opening (B-pillar jamb)
  bodyProfile.lineTo(1.88, 1.31); // Iconic crisp rear quarter beltline
  bodyProfile.quadraticCurveTo(1.96, 1.30, 1.97, 1.21); // Tailgate upper corner
  bodyProfile.lineTo(1.97, 0.74); // Upright tailgate
  bodyProfile.lineTo(1.82, 0.67); // Departure taper
  // Rear wheel arch cutout around rearAxleZ = +1.24
  bodyProfile.lineTo(rearAxleZ + wheelArchR * 0.94, 0.67);
  bodyProfile.absarc(rearAxleZ, archCenterY, wheelArchR, 0.28, Math.PI - 0.28, false);
  // Rocker sill between rear and front wheels
  bodyProfile.lineTo(frontAxleZ + wheelArchR * 0.94, 0.64);
  // Front wheel arch cutout around frontAxleZ = -1.36
  bodyProfile.absarc(frontAxleZ, archCenterY, wheelArchR, 0.28, Math.PI - 0.28, false);
  bodyProfile.lineTo(-1.96, 0.68);
  bodyProfile.closePath();

  const bodyExtrude = trackGeo(
    new THREE.ExtrudeGeometry(bodyProfile, {
      depth: 1.66,
      bevelEnabled: true,
      bevelThickness: 0.085,
      bevelSize: 0.048,
      bevelSegments: 4,
      steps: 1,
    }),
  );
  bodyExtrude.translate(0, 0, -0.83);
  bodyExtrude.rotateY(-Math.PI / 2);
  bodyExtrude.computeVertexNormals();

  const lowerBodyMesh = new THREE.Mesh(bodyExtrude, paintMat);
  lowerBodyMesh.castShadow = true;
  lowerBodyMesh.receiveShadow = true;
  bodyGroup.add(lowerBodyMesh);

  // Dark rubberized interior cabin tub & open-door sill scuff plates (visible when doors are off)
  const cabinFloorTub = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.62, 0.09, 1.24)),
    interiorMat,
  );
  cabinFloorTub.position.set(0, 0.74, -0.09);
  cabinFloorTub.receiveShadow = true;
  bodyGroup.add(cabinFloorTub);

  const sillScuffGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.025, 1.14));
  const doorJambGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.56, 0.04));
  for (const side of [-1, 1]) {
    const scuff = new THREE.Mesh(sillScuffGeo, rubberSealMat);
    scuff.position.set(side * 0.83, 0.785, -0.09);
    bodyGroup.add(scuff);

    // Front & rear dark doorway weatherstrip jambs
    const frontJamb = new THREE.Mesh(doorJambGeo, rubberSealMat);
    frontJamb.position.set(side * 0.81, 1.06, -0.665);
    bodyGroup.add(frontJamb);

    const rearJamb = new THREE.Mesh(doorJambGeo, rubberSealMat);
    rearJamb.position.set(side * 0.81, 1.06, 0.485);
    bodyGroup.add(rearJamb);
  }

  // Dark recessed inner wheel-well liners inside all 4 arches (top semicircular shells)
  const linerGeo = trackGeo(
    new THREE.CylinderGeometry(0.555, 0.555, 0.44, 22, 1, true, 0, Math.PI),
  );
  linerGeo.rotateZ(Math.PI / 2);
  const linerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x101215,
      metalness: 0.02,
      roughness: 0.95,
      side: THREE.DoubleSide,
    }),
  );
  const linerCoords: [number, number][] = [
    [-0.78, frontAxleZ],
    [0.78, frontAxleZ],
    [-0.78, rearAxleZ],
    [0.78, rearAxleZ],
  ];
  for (const [lx, lz] of linerCoords) {
    const liner = new THREE.Mesh(linerGeo, linerMat);
    liner.position.set(lx, archCenterY, lz);
    bodyGroup.add(liner);
  }

  // Sculpted upper side beltline shoulder creases (front fender & rear quarter stay on body)
  const frontCreaseGeo = trackGeo(new THREE.BoxGeometry(0.035, 0.05, 1.28));
  const rearCreaseGeo = trackGeo(new THREE.BoxGeometry(0.035, 0.05, 1.36));
  const badgeGeo = trackGeo(new THREE.BoxGeometry(0.02, 0.065, 0.14));

  for (const side of [-1, 1]) {
    const sx = side * 0.918;
    const frontCrease = new THREE.Mesh(frontCreaseGeo, paintMat);
    frontCrease.position.set(side * 0.905, 1.24, -1.32);
    bodyGroup.add(frontCrease);

    const rearCrease = new THREE.Mesh(rearCreaseGeo, paintMat);
    rearCrease.position.set(side * 0.905, 1.24, 1.18);
    bodyGroup.add(rearCrease);

    // Chrome/brushed Sasquatch heritage fender badge
    const fenderBadge = new THREE.Mesh(badgeGeo, brushedAluMat);
    fenderBadge.position.set(sx + side * 0.004, 1.13, -0.86);
    bodyGroup.add(fenderBadge);
  }

  // Removable Left & Right Front Doors (painted outer skin, interior card, belt crease, handle, sill & glass)
  const doorSkinShape = new THREE.Shape();
  doorSkinShape.moveTo(-0.56, -0.27);
  doorSkinShape.lineTo(0.56, -0.27);
  doorSkinShape.lineTo(0.56, 0.27);
  doorSkinShape.lineTo(-0.56, 0.27);
  doorSkinShape.closePath();

  const doorSkinGeo = trackGeo(
    new THREE.ExtrudeGeometry(doorSkinShape, {
      depth: 0.07,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
    }),
  );
  doorSkinGeo.translate(0, 0, -0.035);
  doorSkinGeo.rotateY(-Math.PI / 2);
  doorSkinGeo.computeVertexNormals();

  const doorInnerCardGeo = trackGeo(new THREE.BoxGeometry(0.035, 0.50, 1.08));
  const doorArmrestGeo = trackGeo(new THREE.BoxGeometry(0.07, 0.055, 0.44));
  const doorBeltCreaseGeo = trackGeo(new THREE.BoxGeometry(0.035, 0.05, 1.15));
  const doorSeamVertGeo = trackGeo(new THREE.BoxGeometry(0.015, 0.58, 0.014));
  const doorSeamBotGeo = trackGeo(new THREE.BoxGeometry(0.015, 0.014, 1.16));
  const doorHandlePocketGeo = trackGeo(new THREE.BoxGeometry(0.025, 0.065, 0.22));
  const doorHandleBarGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.038, 0.19));
  const doorWindowSillGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.04, 1.16));
  const frontDoorGlassGeo = trackGeo(new THREE.PlaneGeometry(0.96, 0.56));

  function buildRemovableDoor(side: -1 | 1): THREE.Group {
    const pivotX = side * 0.855;
    const pivotY = 1.06;
    const pivotZ = -0.09;

    const doorGroup = new THREE.Group();
    doorGroup.name = side < 0 ? 'BroncoDoorLeft' : 'BroncoDoorRight';
    doorGroup.position.set(pivotX, pivotY, pivotZ);

    const content = new THREE.Group();
    content.position.set(-pivotX, -pivotY, -pivotZ);
    doorGroup.add(content);

    const sx = side * 0.918;

    // Outer painted door panel flush with front fenders & rear quarters
    const skin = new THREE.Mesh(doorSkinGeo, paintMat);
    skin.position.set(side * 0.855, 1.065, -0.09);
    skin.castShadow = true;
    skin.receiveShadow = true;
    content.add(skin);

    // Interior door trim card & armrest (visible when doors slide off)
    const innerCard = new THREE.Mesh(doorInnerCardGeo, interiorMat);
    innerCard.position.set(side * 0.785, 1.06, -0.09);
    content.add(innerCard);

    const armrest = new THREE.Mesh(doorArmrestGeo, saddleLeatherMat);
    armrest.position.set(side * 0.745, 1.11, -0.04);
    content.add(armrest);

    // Door upper beltline crease
    const crease = new THREE.Mesh(doorBeltCreaseGeo, paintMat);
    crease.position.set(side * 0.905, 1.24, -0.09);
    content.add(crease);

    // Crisp door perimeter seams
    const seamFront = new THREE.Mesh(doorSeamVertGeo, rubberSealMat);
    seamFront.position.set(sx, 1.06, -0.67);
    content.add(seamFront);

    const seamRear = new THREE.Mesh(doorSeamVertGeo, rubberSealMat);
    seamRear.position.set(sx, 1.06, 0.49);
    content.add(seamRear);

    const seamBot = new THREE.Mesh(doorSeamBotGeo, rubberSealMat);
    seamBot.position.set(sx, 0.77, -0.09);
    content.add(seamBot);

    // Sculpted door pull handle with recessed handle pocket
    const handlePocket = new THREE.Mesh(doorHandlePocketGeo, rubberSealMat);
    handlePocket.position.set(sx, 1.15, 0.26);
    content.add(handlePocket);

    const handleBar = new THREE.Mesh(doorHandleBarGeo, mattePlasticMat);
    handleBar.position.set(sx + side * 0.02, 1.15, 0.26);
    content.add(handleBar);

    // Door upper rubber window sill
    const doorSill = new THREE.Mesh(doorWindowSillGeo, rubberSealMat);
    doorSill.position.set(side * 0.82, 1.34, -0.09);
    content.add(doorSill);

    // Frameless front door glass
    const fdg = new THREE.Mesh(frontDoorGlassGeo, glassMat);
    fdg.position.set(side * 0.805, 1.63, -0.06);
    fdg.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    fdg.renderOrder = 3;
    content.add(fdg);

    return doorGroup;
  }

  const doorLeftGroup = buildRemovableDoor(-1);
  const doorRightGroup = buildRemovableDoor(1);
  bodyGroup.add(doorLeftGroup);
  bodyGroup.add(doorRightGroup);

  // Fuel filler door recess on left rear quarter panel
  const fuelDoor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.018, 0.17, 0.20)),
    rubberSealMat,
  );
  fuelDoor.position.set(-0.916, 1.07, 1.62);
  bodyGroup.add(fuelDoor);

  // --- Sculpted Hood Power-Dome, Fender Crests, Cowl Vent, Wipers & Trail Sights ---
  const hoodDomeShape = new THREE.Shape();
  hoodDomeShape.moveTo(-0.56, 0);
  hoodDomeShape.lineTo(0.56, 0);
  hoodDomeShape.lineTo(0.46, 0.075);
  hoodDomeShape.lineTo(-0.46, 0.075);
  hoodDomeShape.closePath();

  const hoodDomeGeo = trackGeo(
    new THREE.ExtrudeGeometry(hoodDomeShape, {
      depth: 1.24,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 3,
    }),
  );
  hoodDomeGeo.translate(0, 1.36, -1.96);
  const hoodDome = new THREE.Mesh(hoodDomeGeo, paintMat);
  hoodDome.castShadow = true;
  hoodDome.receiveShadow = true;
  bodyGroup.add(hoodDome);

  // Dark slatted wiper cowl air-intake grille at base of windshield
  const cowlVent = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.52, 0.055, 0.18)),
    mattePlasticMat,
  );
  cowlVent.position.set(0, 1.36, -0.68);
  bodyGroup.add(cowlVent);

  // Articulated twin windshield wipers resting cleanly against windshield glass
  const wiperArmGeo = trackGeo(new THREE.BoxGeometry(0.48, 0.018, 0.02));
  for (const wx of [-0.32, 0.34]) {
    const wiper = new THREE.Mesh(wiperArmGeo, rubberSealMat);
    wiper.position.set(wx, 1.40, -0.69);
    wiper.rotation.z = 0.09;
    bodyGroup.add(wiper);
  }

  // Iconic Bronco Hood Trail Sights (sculpted angled tie-down fins with loop cutout feel)
  const sightShape = new THREE.Shape();
  sightShape.moveTo(0, 0);
  sightShape.lineTo(0.28, 0);
  sightShape.lineTo(0.22, 0.095);
  sightShape.lineTo(0.05, 0.085);
  sightShape.closePath();
  const sightGeo = trackGeo(
    new THREE.ExtrudeGeometry(sightShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.008,
      bevelSegments: 2,
    }),
  );
  sightGeo.translate(-0.14, 0, -0.022);
  sightGeo.rotateY(Math.PI / 2);

  for (const side of [-1, 1]) {
    const sight = new THREE.Mesh(sightGeo, mattePlasticMat);
    sight.position.set(side * 0.80, 1.37, -1.86);
    sight.castShadow = true;
    bodyGroup.add(sight);

    // Amber front fender side marker light
    const marker = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.025, 0.042, 0.10)),
      amberDrlMat,
    );
    marker.position.set(side * 0.916, 1.07, -1.96);
    bodyGroup.add(marker);
  }

  // =========================================================================
  // 5. DETAILED INTERIOR CABIN (ROLL CAGE, BOLSTERED SEATS, GLOWING DASH)
  // =========================================================================
  // Sculpted dashboard + Bronco grab handles + glowing 12" overland screen
  const dash = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.56, 0.32, 0.44)),
    interiorMat,
  );
  dash.position.set(0, 1.28, -0.50);
  bodyGroup.add(dash);

  // Center console & 12" illuminated overland SYNC 4 nav screen with sleek bezel
  const screenBezel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.36, 0.20, 0.024)),
    mattePlasticMat,
  );
  screenBezel.position.set(0, 1.375, -0.275);
  screenBezel.rotation.x = -0.14;
  bodyGroup.add(screenBezel);

  const screenMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.33, 0.175)),
    dashScreenMat,
  );
  screenMesh.position.set(0, 1.375, -0.261);
  screenMesh.rotation.x = -0.14;
  bodyGroup.add(screenMesh);

  const consoleBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 0.36, 1.12)),
    interiorMat,
  );
  consoleBox.position.set(0, 0.98, 0.06);
  bodyGroup.add(consoleBox);

  // Gear shifter stalk + knob
  const shifter = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.016, 0.22, 8)),
    brushedAluMat,
  );
  shifter.position.set(-0.04, 1.22, -0.14);
  shifter.rotation.x = -0.16;
  bodyGroup.add(shifter);

  // Animated three-spoke Bronco steering wheel + column + 12-o'clock rally marker
  const steeringColumn = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.036, 0.042, 0.26, 12)),
    interiorMat,
  );
  steeringColumn.position.set(-0.42, 1.33, -0.37);
  steeringColumn.rotation.x = Math.PI / 2 + 0.36;
  bodyGroup.add(steeringColumn);

  const steeringWheelMount = new THREE.Group();
  steeringWheelMount.position.set(-0.42, 1.37, -0.25);
  steeringWheelMount.rotation.x = 0.36;
  bodyGroup.add(steeringWheelMount);

  const steeringWheelSpin = new THREE.Group();
  steeringWheelMount.add(steeringWheelSpin);

  const steeringRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.165, 0.021, 10, 26)),
    rubberSealMat,
  );
  steeringWheelSpin.add(steeringRing);

  // High-contrast 12-o'clock rally centering stripe (super clear in Cockpit POV!)
  const rallyStripe = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.165, 0.0235, 8, 8, 0.22)),
    caliperRedMat,
  );
  rallyStripe.rotation.z = Math.PI / 2 - 0.11;
  steeringWheelSpin.add(rallyStripe);

  const steeringHub = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.056, 0.058, 0.055, 14)),
    interiorMat,
  );
  steeringHub.rotation.x = Math.PI / 2;
  steeringWheelSpin.add(steeringHub);

  const hubAccent = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.06, 12)),
    brushedAluMat,
  );
  hubAccent.rotation.x = Math.PI / 2;
  steeringWheelSpin.add(hubAccent);

  // 3 sculpted spokes (left, right, lower-center split)
  const sideSpokeGeo = trackGeo(new THREE.BoxGeometry(0.115, 0.034, 0.022));
  for (const sgn of [-1, 1]) {
    const sp = new THREE.Mesh(sideSpokeGeo, brushedAluMat);
    sp.position.set(sgn * 0.098, -0.015, -0.004);
    sp.rotation.z = sgn * -0.14;
    steeringWheelSpin.add(sp);
  }
  const bottomSpoke = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.044, 0.115, 0.022)),
    brushedAluMat,
  );
  bottomSpoke.position.set(0, -0.102, -0.004);
  steeringWheelSpin.add(bottomSpoke);

  // Sculpted Saddle-Leather Bolstered Front Bucket Seats + Rear Folding Bench
  const seatCushionGeo = trackGeo(new THREE.BoxGeometry(0.50, 0.14, 0.50));
  const seatBolsterGeo = trackGeo(new THREE.BoxGeometry(0.10, 0.54, 0.18));
  const seatBackGeo = trackGeo(new THREE.BoxGeometry(0.40, 0.56, 0.13));
  const headrestGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.16, 0.11));

  for (const sx of [-0.43, 0.43]) {
    const seatGrp = new THREE.Group();
    seatGrp.position.set(sx, 1.02, 0.14);

    const cush = new THREE.Mesh(seatCushionGeo, saddleLeatherMat);
    seatGrp.add(cush);

    const back = new THREE.Mesh(seatBackGeo, saddleLeatherMat);
    back.position.set(0, 0.31, 0.20);
    back.rotation.x = -0.18;
    seatGrp.add(back);

    for (const bx of [-0.21, 0.21]) {
      const bolster = new THREE.Mesh(seatBolsterGeo, saddleLeatherMat);
      bolster.position.set(bx, 0.30, 0.17);
      bolster.rotation.x = -0.18;
      seatGrp.add(bolster);
    }

    const head = new THREE.Mesh(headrestGeo, saddleLeatherMat);
    head.position.set(0, 0.67, 0.27);
    seatGrp.add(head);

    bodyGroup.add(seatGrp);
  }

  // Rear bench seat
  const rearBench = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.36, 0.48, 0.42)),
    saddleLeatherMat,
  );
  rearBench.position.set(0, 1.24, 1.18);
  bodyGroup.add(rearBench);

  // Painted Internal Tubular Roll Cage (iconic Bronco open-air sport bar visible through glass!)
  for (const side of [-1, 1]) {
    const cageCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.72, 1.32, -0.56),
      new THREE.Vector3(side * 0.70, 1.88, -0.44),
      new THREE.Vector3(side * 0.70, 1.90, 0.48),
      new THREE.Vector3(side * 0.70, 1.86, 1.62),
      new THREE.Vector3(side * 0.72, 1.30, 1.78),
    ]);
    const cageBar = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(cageCurve, 22, 0.036, 8, false)),
      paintMat,
    );
    bodyGroup.add(cageBar);
  }
  const cageCross = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 1.4, 8)),
    paintMat,
  );
  cageCross.rotation.z = Math.PI / 2;
  cageCross.position.set(0, 1.89, 0.48);
  bodyGroup.add(cageCross);

  // Interior rear-view mirror hanging from windshield header
  const rvMirror = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.22, 0.065, 0.04)),
    mattePlasticMat,
  );
  rvMirror.position.set(0, 1.83, -0.46);
  bodyGroup.add(rvMirror);

  // =========================================================================
  // 6. MODULAR HARDTOP ROOF, PILLARS & RECESSED WINDOW FRAMES
  // =========================================================================
  // Removable Modular Hardtop Assembly (pivoted around roof center for clean open-air lift)
  const roofPivotY = 1.92;
  const roofPivotZ = 0.65;
  const removableRoofGroup = new THREE.Group();
  removableRoofGroup.name = 'BroncoRemovableRoof';
  removableRoofGroup.position.set(0, roofPivotY, roofPivotZ);
  bodyGroup.add(removableRoofGroup);

  const removableRoofContent = new THREE.Group();
  removableRoofContent.position.set(0, -roofPivotY, -roofPivotZ);
  removableRoofGroup.add(removableRoofContent);

  // Structural A and B pillars stay intact on bodyGroup; C-pillars lift off with the hardtop!
  const aPillarGeo = trackGeo(new THREE.BoxGeometry(0.095, 0.74, 0.11));
  const bPillarGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.66, 0.18));
  const cPillarGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.66, 0.34));
  const rearSillTrimGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.04, 1.28));

  for (const side of [-1, 1]) {
    const aPillar = new THREE.Mesh(aPillarGeo, paintMat);
    aPillar.position.set(side * 0.77, 1.63, -0.60);
    aPillar.rotation.x = 0.24;
    aPillar.castShadow = true;
    bodyGroup.add(aPillar);

    const bPillar = new THREE.Mesh(bPillarGeo, mattePlasticMat);
    bPillar.position.set(side * 0.78, 1.64, 0.46);
    bPillar.castShadow = true;
    bodyGroup.add(bPillar);

    const cPillar = new THREE.Mesh(cPillarGeo, roofMat);
    cPillar.position.set(side * 0.78, 1.64, 1.72);
    cPillar.castShadow = true;
    removableRoofContent.add(cPillar);

    // Lower rubber rear-quarter window weatherstrip sill (front door sill lives on door groups)
    const rearSill = new THREE.Mesh(rearSillTrimGeo, rubberSealMat);
    rearSill.position.set(side * 0.82, 1.34, 1.13);
    bodyGroup.add(rearSill);
  }

  // Windshield upper header bar (remains intact for open-air driving)
  const wsHeader = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.64, 0.10, 0.13)),
    paintMat,
  );
  wsHeader.position.set(0, 1.96, -0.52);
  wsHeader.castShadow = true;
  bodyGroup.add(wsHeader);

  // Modular Hardtop Roof Cap with sculpted drip rails & removable Freedom-panel seam
  const roofProfile = new THREE.Shape();
  roofProfile.moveTo(-0.56, 1.92);
  roofProfile.lineTo(1.86, 1.92);
  roofProfile.lineTo(1.92, 1.98);
  roofProfile.quadraticCurveTo(1.91, 2.05, 1.82, 2.05);
  roofProfile.lineTo(-0.46, 2.04);
  roofProfile.quadraticCurveTo(-0.54, 2.03, -0.56, 1.92);
  roofProfile.closePath();

  const roofGeo = trackGeo(
    new THREE.ExtrudeGeometry(roofProfile, {
      depth: 1.56,
      bevelEnabled: true,
      bevelThickness: 0.065,
      bevelSize: 0.042,
      bevelSegments: 3,
    }),
  );
  roofGeo.translate(0, 0, -0.78);
  roofGeo.rotateY(-Math.PI / 2);
  const roofCap = new THREE.Mesh(roofGeo, roofMat);
  roofCap.castShadow = true;
  roofCap.receiveShadow = true;
  removableRoofContent.add(roofCap);

  // Subtle Freedom-panel roof seam line
  const roofSeam = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.62, 0.015, 0.018)),
    rubberSealMat,
  );
  roofSeam.position.set(0, 2.092, 0.42);
  removableRoofContent.add(roofSeam);

  // Smoked Clearcoat Glazing: Windshield stays on body; Rear Quarter & Rear Glass lift with hardtop
  const windshield = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.48, 0.65)),
    glassMat,
  );
  windshield.position.set(0, 1.64, -0.61);
  windshield.rotation.x = -0.24;
  windshield.rotation.y = Math.PI;
  windshield.renderOrder = 3;
  bodyGroup.add(windshield);

  const rearQuarterGlassGeo = trackGeo(new THREE.PlaneGeometry(1.06, 0.56));
  for (const side of [-1, 1]) {
    const rqg = new THREE.Mesh(rearQuarterGlassGeo, glassMat);
    rqg.position.set(side * 0.805, 1.63, 1.08);
    rqg.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    rqg.renderOrder = 3;
    removableRoofContent.add(rqg);
  }

  const rearWin = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.44, 0.54)),
    glassMat,
  );
  rearWin.position.set(0, 1.63, 1.88);
  rearWin.renderOrder = 3;
  removableRoofContent.add(rearWin);

  // =========================================================================
  // 7. ICONIC BRONCO FRONT GRILLE, MULTI-ELEMENT HALO HEADLIGHTS & WINCH BUMPER
  // =========================================================================
  // Sculpted outer grille bezel housing
  const grilleBezel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.74, 0.44, 0.11)),
    mattePlasticMat,
  );
  grilleBezel.position.set(0, 1.07, -2.11);
  grilleBezel.castShadow = true;
  bodyGroup.add(grilleBezel);

  // Textured BRONCO center grille panel
  const grilleCenter = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.10, 0.34)),
    grilleFaceMat,
  );
  grilleCenter.position.set(0, 1.07, -2.168);
  grilleCenter.rotation.y = Math.PI;
  bodyGroup.add(grilleCenter);

  // Multi-element Signature Circular Halo LED Headlights
  const housingRingGeo = trackGeo(new THREE.CylinderGeometry(0.145, 0.15, 0.05, 24));
  housingRingGeo.rotateX(Math.PI / 2);
  const haloRingGeo = trackGeo(new THREE.TorusGeometry(0.122, 0.017, 10, 28));
  const projectorGeo = trackGeo(new THREE.SphereGeometry(0.052, 16, 12));
  const drlBarGeo = trackGeo(new THREE.BoxGeometry(0.20, 0.026, 0.025));
  const outerLensGeo = trackGeo(new THREE.CircleGeometry(0.14, 24));

  for (const side of [-1, 1]) {
    const hx = side * 0.67;
    const hy = 1.07;
    const hz = -2.165;

    // Dark recessed projector bucket
    const bucket = new THREE.Mesh(housingRingGeo, rubberSealMat);
    bucket.position.set(hx, hy, hz + 0.012);
    bodyGroup.add(bucket);

    // Central Bi-LED chrome/glass projector optic
    const proj = new THREE.Mesh(projectorGeo, chromeMat);
    proj.position.set(hx, hy, hz + 0.015);
    proj.scale.set(1, 1, 0.55);
    bodyGroup.add(proj);

    // Signature circular LED halo
    const halo = new THREE.Mesh(haloRingGeo, headlightHaloMat);
    halo.position.set(hx, hy, hz - 0.005);
    bodyGroup.add(halo);

    // Iconic horizontal amber/white DRL bar bisecting outer edge
    const drl = new THREE.Mesh(drlBarGeo, amberDrlMat);
    drl.position.set(hx - side * 0.13, hy, hz - 0.004);
    bodyGroup.add(drl);

    // Clear polycarbonate outer headlamp cover
    const cover = new THREE.Mesh(outerLensGeo, clearLensMat);
    cover.position.set(hx, hy, hz - 0.02);
    cover.rotation.y = Math.PI;
    cover.renderOrder = 4;
    bodyGroup.add(cover);
  }

  // Forward headlight ground beam spotlights (dramatically boosted at dusk/night)
  const headlightSpotL = new THREE.SpotLight(0xfff1cf, 0, 48, Math.PI / 4.4, 0.58, 1.15);
  headlightSpotL.position.set(-0.67, 1.05, -2.22);
  headlightSpotL.target.position.set(-0.85, 0.05, -18);
  bodyGroup.add(headlightSpotL);
  bodyGroup.add(headlightSpotL.target);

  const headlightSpotR = new THREE.SpotLight(0xfff1cf, 0, 48, Math.PI / 4.4, 0.58, 1.15);
  headlightSpotR.position.set(0.67, 1.05, -2.22);
  headlightSpotR.target.position.set(0.85, 0.05, -18);
  bodyGroup.add(headlightSpotR);
  bodyGroup.add(headlightSpotR.target);

  // Wide roof-mounted LED lightbar SpotLight (active when roof is on and lights are enabled)
  const roofLightbarSpot = new THREE.SpotLight(0xfff7e2, 0, 62, Math.PI / 2.9, 0.68, 1.05);
  roofLightbarSpot.position.set(0, 2.12, -0.62);
  roofLightbarSpot.target.position.set(0, 0.25, -24);
  bodyGroup.add(roofLightbarSpot);
  bodyGroup.add(roofLightbarSpot.target);

  // Subtle volumetric additive headlight light-cone meshes (visible at dusk/night & forest mist)
  const beamConeLength = 10.8;
  const beamConeGeo = trackGeo(new THREE.CylinderGeometry(0.11, 1.38, beamConeLength, 20, 1, true));
  beamConeGeo.translate(0, -beamConeLength * 0.5, 0);
  beamConeGeo.rotateX(Math.PI / 2);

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
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal + vec3(1e-6));
          vViewDir = normalize(-mvPos.xyz + vec3(1e-6));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          // vUv.y = 1 at lamp origin, 0 at far cone end
          float edgeSoft = pow(max(1e-4, abs(dot(vNormalView, vViewDir))), 1.65);
          float nearSoft = smoothstep(1.0, 0.90, vUv.y);
          float farFade = pow(max(1e-4, clamp(vUv.y, 0.0, 1.0)), 1.75);
          float alpha = edgeSoft * nearSoft * farFade * uOpacity;
          if (alpha < 0.002) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    }),
  );

  const beamConeL = new THREE.Mesh(beamConeGeo, headlightBeamMat);
  beamConeL.position.set(-0.67, 1.06, -2.20);
  beamConeL.rotation.x = -0.075;
  beamConeL.rotation.y = 0.025;
  beamConeL.renderOrder = 7;
  bodyGroup.add(beamConeL);

  const beamConeR = new THREE.Mesh(beamConeGeo, headlightBeamMat);
  beamConeR.position.set(0.67, 1.06, -2.20);
  beamConeR.rotation.x = -0.075;
  beamConeR.rotation.y = -0.025;
  beamConeR.renderOrder = 7;
  bodyGroup.add(beamConeR);

  // Heavy-Duty Faceted Modular Steel Front Bumper + Recessed Fog Lamps + Winch
  const bumperCenter = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.36, 0.24, 0.30)),
    powdercoatSteelMat,
  );
  bumperCenter.position.set(0, 0.72, -2.22);
  bumperCenter.castShadow = true;
  bodyGroup.add(bumperCenter);

  // Angled high-clearance bumper wing end-caps + integrated amber pocket fog lights
  const wingGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.21, 0.26));
  const fogPodGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.065, 0.03));
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, powdercoatSteelMat);
    wing.position.set(side * 0.82, 0.73, -2.14);
    wing.rotation.y = side * -0.32;
    wing.castShadow = true;
    bodyGroup.add(wing);

    const fogPod = new THREE.Mesh(fogPodGeo, amberDrlMat);
    fogPod.position.set(side * 0.83, 0.73, -2.27);
    fogPod.rotation.y = side * -0.32;
    bodyGroup.add(fogPod);

    // Forged red D-ring recovery shackles + mounting clevis
    const clevis = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.06, 0.10, 0.10)),
      powdercoatSteelMat,
    );
    clevis.position.set(side * 0.52, 0.71, -2.38);
    bodyGroup.add(clevis);

    const shackle = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.056, 0.018, 8, 16)),
      caliperRedMat,
    );
    shackle.position.set(side * 0.52, 0.67, -2.42);
    shackle.rotation.y = Math.PI / 2;
    bodyGroup.add(shackle);
  }

  // Front Recovery Winch Assembly (spooled steel cable drum + aluminum fairlead + red hook)
  // Grouped into an existing-mesh container so Tier-B winch toggling adds no geometry/materials
  // and collapses to ≤ 3 draw calls (0 when hidden).
  const winchPivotY = 0.8;
  const winchPivotZ = -2.3;
  const winchGroup = new THREE.Group();
  winchGroup.name = 'BroncoFrontWinch';
  winchGroup.position.set(0, winchPivotY, winchPivotZ);
  bodyGroup.add(winchGroup);

  const winchDrum = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.28, 16)),
    brushedAluMat,
  );
  winchDrum.rotation.z = Math.PI / 2;
  winchDrum.position.set(0, 0.86 - winchPivotY, -2.28 - winchPivotZ);
  winchGroup.add(winchDrum);

  const winchMotor = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.095, 0.095, 0.16, 14)),
    powdercoatSteelMat,
  );
  winchMotor.rotation.z = Math.PI / 2;
  winchMotor.position.set(-0.22, 0.86 - winchPivotY, -2.28 - winchPivotZ);
  winchGroup.add(winchMotor);

  const fairlead = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 0.075, 0.04)),
    brushedAluMat,
  );
  fairlead.position.set(0, 0.73 - winchPivotY, -2.38 - winchPivotZ);
  winchGroup.add(fairlead);

  const winchHook = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.042, 0.015, 8, 14)),
    caliperRedMat,
  );
  winchHook.position.set(0, 0.73 - winchPivotY, -2.41 - winchPivotZ);
  winchGroup.add(winchHook);

  // Curved TubeGeometry Safari Bull Bar with reinforcement crossbar
  const bullCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.56, 0.82, -2.28),
    new THREE.Vector3(-0.46, 1.20, -2.35),
    new THREE.Vector3(0, 1.24, -2.38),
    new THREE.Vector3(0.46, 1.20, -2.35),
    new THREE.Vector3(0.56, 0.82, -2.28),
  ]);
  const bullBar = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(bullCurve, 28, 0.036, 10, false)),
    powdercoatSteelMat,
  );
  bullBar.castShadow = true;
  bodyGroup.add(bullBar);

  // Ribbed Brushed-Aluminum Front Bash / Skid Plate
  const skidPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.22, 0.055, 0.62)),
    brushedAluMat,
  );
  skidPlate.position.set(0, 0.54, -2.02);
  skidPlate.rotation.x = 0.46;
  skidPlate.castShadow = true;
  bodyGroup.add(skidPlate);

  // =========================================================================
  // 8. REAR BUMPER, 3D TAIL LIGHTS, TAILGATE HINGES, HITCH & 3RD BRAKE LIGHT
  // =========================================================================
  const rearBumper = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.96, 0.23, 0.26)),
    powdercoatSteelMat,
  );
  rearBumper.position.set(0, 0.72, 2.05);
  rearBumper.castShadow = true;
  bodyGroup.add(rearBumper);

  // Trailer hitch receiver + rear red tow hooks
  const hitchBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.11, 0.11, 0.14)),
    powdercoatSteelMat,
  );
  hitchBox.position.set(0, 0.59, 2.12);
  bodyGroup.add(hitchBox);

  // 3D Sculpted Vertical LED Tail Lights (dark housing + crimson LED core + white reverse lamp)
  for (const side of [-1, 1]) {
    const tHousing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.13, 0.38, 0.09)),
      mattePlasticMat,
    );
    tHousing.position.set(side * 0.83, 1.07, 1.98);
    bodyGroup.add(tHousing);

    const tGlow = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.095, 0.25, 0.04)),
      taillightMat,
    );
    tGlow.position.set(side * 0.83, 1.11, 2.015);
    bodyGroup.add(tGlow);

    const revGlow = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.085, 0.075, 0.04)),
      reverseLampMat,
    );
    revGlow.position.set(side * 0.83, 0.94, 2.015);
    bodyGroup.add(revGlow);

    const rHook = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.048, 0.016, 8, 12)),
      caliperRedMat,
    );
    rHook.position.set(side * 0.56, 0.62, 2.18);
    rHook.rotation.y = Math.PI / 2;
    bodyGroup.add(rHook);
  }

  // Heavy external cast-iron swing-gate hinges on right side of tailgate (authentic Bronco detail!)
  const hingeGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.08, 0.06));
  for (const hy of [0.92, 1.19]) {
    const hinge = new THREE.Mesh(hingeGeo, powdercoatSteelMat);
    hinge.position.set(0.68, hy, 2.02);
    bodyGroup.add(hinge);
  }

  // High-mounted 3rd brake light stalk rising above the rear spare tire
  const thirdStalk = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.07, 0.32, 0.05)),
    powdercoatSteelMat,
  );
  thirdStalk.position.set(0.14, 1.72, 2.15);
  bodyGroup.add(thirdStalk);

  const thirdLamp = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.26, 0.055, 0.055)),
    taillightMat,
  );
  thirdLamp.position.set(0.14, 1.88, 2.16);
  bodyGroup.add(thirdLamp);

  // License plate & dual-wall brushed exhaust tip
  const plateMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.36, 0.18)), plateMat);
  plateMesh.position.set(-0.54, 0.88, 2.028);
  bodyGroup.add(plateMesh);

  const exhaustPipe = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 0.34, 14)),
    chromeMat,
  );
  exhaustPipe.rotation.x = Math.PI / 2;
  exhaustPipe.position.set(-0.62, 0.52, 2.02);
  bodyGroup.add(exhaustPipe);

  // =========================================================================
  // 9. SASQUATCH FENDER FLARES, ROCK SLIDERS, COWL MIRRORS & ROOF EXPEDITION GEAR
  // =========================================================================
  const flareShape = new THREE.Shape();
  flareShape.absarc(0, 0, 0.65, 0.10, Math.PI - 0.10, false);
  flareShape.absarc(0, 0, 0.54, Math.PI - 0.10, 0.10, true);
  flareShape.closePath();

  const flareGeo = trackGeo(
    new THREE.ExtrudeGeometry(flareShape, {
      depth: 0.25,
      bevelEnabled: true,
      bevelThickness: 0.026,
      bevelSize: 0.022,
      bevelSegments: 3,
    }),
  );
  flareGeo.rotateY(Math.PI / 2);

  const flareCoords: [number, number][] = [
    [-1.07, frontAxleZ],
    [0.82, frontAxleZ],
    [-1.07, rearAxleZ],
    [0.82, rearAxleZ],
  ];
  for (const [fx, fz] of flareCoords) {
    const flare = new THREE.Mesh(flareGeo, mattePlasticMat);
    flare.position.set(fx, archCenterY + 0.04, fz);
    flare.castShadow = true;
    flare.receiveShadow = true;
    bodyGroup.add(flare);
  }

  // Tubular Rock Sliders with integrated step plates
  const sliderTubeGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 1.56, 12));
  sliderTubeGeo.rotateX(Math.PI / 2);
  const stepPlateGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.022, 1.38));
  for (const side of [-1, 1]) {
    const slider = new THREE.Mesh(sliderTubeGeo, powdercoatSteelMat);
    slider.position.set(side * 0.99, 0.57, -0.06);
    slider.castShadow = true;
    bodyGroup.add(slider);

    const stepPlate = new THREE.Mesh(stepPlateGeo, mattePlasticMat);
    stepPlate.position.set(side * 0.93, 0.59, -0.06);
    bodyGroup.add(stepPlate);
  }

  // Detailed Cowl-Mounted Side Mirrors (housing + reflective glass + amber signal strip)
  for (const side of [-1, 1]) {
    const mArm = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.20, 0.042, 0.065)),
      mattePlasticMat,
    );
    mArm.position.set(side * 0.93, 1.38, -0.66);
    bodyGroup.add(mArm);

    const mHead = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.17, 0.16, 0.095)),
      mattePlasticMat,
    );
    mHead.position.set(side * 1.05, 1.42, -0.65);
    mHead.castShadow = true;
    bodyGroup.add(mHead);

    const mGlass = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.14, 0.13)),
      mirrorGlassMat,
    );
    mGlass.position.set(side * 1.05, 1.42, -0.598);
    bodyGroup.add(mGlass);

    const mSignal = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.11, 0.02, 0.015)),
      amberDrlMat,
    );
    mSignal.position.set(side * 1.06, 1.41, -0.702);
    bodyGroup.add(mSignal);
  }

  // Expedition Roof Rack + Recovery Traction Boards + Hard-Shell Overland Cargo Case + Multi-Optic LED Bar
  // Nested inside removableRoofContent so everything lifts off with the hardtop, and grouped into
  // roofGearGroup for Tier-B toggling with zero new geometry/materials or shader recompiles.
  const roofGearPivotY = 2.18;
  const roofGearPivotZ = 0.7;
  const roofGearGroup = new THREE.Group();
  roofGearGroup.name = 'BroncoRoofExpeditionGear';
  roofGearGroup.position.set(0, roofGearPivotY, roofGearPivotZ);
  removableRoofContent.add(roofGearGroup);

  const rackRailGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 2.26, 10));
  rackRailGeo.rotateX(Math.PI / 2);
  const rackCrossGeo = trackGeo(new THREE.BoxGeometry(1.40, 0.032, 0.058));
  const rackFootGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.11, 0.09));

  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(rackRailGeo, powdercoatSteelMat);
    rail.position.set(side * 0.69, 2.16 - roofGearPivotY, 0.64 - roofGearPivotZ);
    rail.castShadow = true;
    roofGearGroup.add(rail);

    for (const fz of [-0.30, 0.62, 1.56]) {
      const foot = new THREE.Mesh(rackFootGeo, powdercoatSteelMat);
      foot.position.set(side * 0.69, 2.10 - roofGearPivotY, fz - roofGearPivotZ);
      roofGearGroup.add(foot);
    }
  }
  for (const cz of [-0.26, 0.24, 0.74, 1.24, 1.62]) {
    const bar = new THREE.Mesh(rackCrossGeo, powdercoatSteelMat);
    bar.position.set(0, 2.16 - roofGearPivotY, cz - roofGearPivotZ);
    roofGearGroup.add(bar);
  }

  // Right side: stacked recovery traction boards with tread teeth ridges
  const boardMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.36, 0.065, 1.12)),
    tractionBoardMat,
  );
  boardMesh.position.set(0.38, 2.205 - roofGearPivotY, 0.88 - roofGearPivotZ);
  boardMesh.castShadow = true;
  roofGearGroup.add(boardMesh);

  // Left side: low-profile hard-shell overland Pelican-style gear case with latches
  const gearCase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.54, 0.16, 1.24)),
    cargoCaseMat,
  );
  gearCase.position.set(-0.26, 2.25 - roofGearPivotY, 0.86 - roofGearPivotZ);
  gearCase.castShadow = true;
  roofGearGroup.add(gearCase);

  for (const lz of [0.46, 1.26]) {
    const latch = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.035, 0.075, 0.06)),
      brushedAluMat,
    );
    latch.position.set(-0.54, 2.25 - roofGearPivotY, lz - roofGearPivotZ);
    roofGearGroup.add(latch);
  }

  // Multi-Optic Roof-Mounted LED Light Bar with side mounting brackets
  const lbHousing = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.30, 0.088, 0.10)),
    powdercoatSteelMat,
  );
  lbHousing.position.set(0, 2.12 - roofGearPivotY, -0.52 - roofGearPivotZ);
  lbHousing.castShadow = true;
  roofGearGroup.add(lbHousing);

  const lbLens = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.22, 0.052, 0.025)),
    lightbarEmissiveMat,
  );
  lbLens.position.set(0, 2.12 - roofGearPivotY, -0.575 - roofGearPivotZ);
  roofGearGroup.add(lbLens);

  // =========================================================================
  // 10. AUTOMOTIVE 35" SASQUATCH WHEELS (3D KNOBBY LUGS + FORGED BEADLOCK + BRAKES)
  // =========================================================================
  const tireHalfW = 0.185;
  const atTireHalfW = tireHalfW * 0.90;

  const buildTireGeometry = (
    radius: number,
    halfW: number,
    isAt: boolean,
  ): THREE.BufferGeometry => {
    // Lathe tire carcass (17" bead seat unchanged; outer shoulder scales with SKU radius)
    const tirePoints = isAt
      ? [
          new THREE.Vector2(0.285, -halfW * 0.86),
          new THREE.Vector2(0.408, -halfW),
          new THREE.Vector2(radius - 0.028, -halfW * 0.90),
          new THREE.Vector2(radius - 0.012, -halfW * 0.72),
          new THREE.Vector2(radius - 0.012, halfW * 0.72),
          new THREE.Vector2(radius - 0.028, halfW * 0.90),
          new THREE.Vector2(0.408, halfW),
          new THREE.Vector2(0.285, halfW * 0.86),
        ]
      : [
          new THREE.Vector2(0.285, -halfW * 0.86),
          new THREE.Vector2(0.415, -halfW),
          new THREE.Vector2(0.472, -halfW * 0.90),
          new THREE.Vector2(radius - 0.012, -halfW * 0.72),
          new THREE.Vector2(radius - 0.012, halfW * 0.72),
          new THREE.Vector2(0.472, halfW * 0.90),
          new THREE.Vector2(0.415, halfW),
          new THREE.Vector2(0.285, halfW * 0.86),
        ];
    const tireCarcassGeo = new THREE.LatheGeometry(tirePoints, 32);
    tireCarcassGeo.rotateZ(Math.PI / 2);

    const tireCompleteParts: THREE.BufferGeometry[] = [prepNonIndexed(tireCarcassGeo, true)];

    if (isAt) {
      // 32" A/T: tighter, smoother all-terrain shoulder & center blocks
      const lugCount = 32;
      for (let i = 0; i < lugCount; i++) {
        const ang = (i / lugCount) * Math.PI * 2;
        const altAng = ang + Math.PI / lugCount;
        for (const side of [-1, 1]) {
          const a = side < 0 ? ang : altAng;
          const lug = new THREE.BoxGeometry(0.082, 0.022, 0.052);
          lug.translate(side * 0.115, radius - 0.011, 0);
          lug.rotateX(a);
          tireCompleteParts.push(prepNonIndexed(lug, true));
        }
        const cLug = new THREE.BoxGeometry(0.078, 0.020, 0.056);
        cLug.translate((i % 2 === 0 ? 1 : -1) * 0.014, radius - 0.010, 0);
        cLug.rotateX(ang + 0.05);
        tireCompleteParts.push(prepNonIndexed(cLug, true));
      }
    } else {
      // 35" M/T: wide, aggressive 3D mud-terrain shoulder & center blocks
      const lugCount = 24;
      for (let i = 0; i < lugCount; i++) {
        const ang = (i / lugCount) * Math.PI * 2;
        const altAng = ang + Math.PI / lugCount;
        for (const side of [-1, 1]) {
          const a = side < 0 ? ang : altAng;
          const lug = new THREE.BoxGeometry(0.115, 0.032, 0.068);
          lug.translate(side * 0.105, radius - 0.01, 0);
          lug.rotateX(a);
          tireCompleteParts.push(prepNonIndexed(lug, true));
        }
        const cLug = new THREE.BoxGeometry(0.095, 0.028, 0.072);
        cLug.translate((i % 2 === 0 ? 1 : -1) * 0.018, radius - 0.008, 0);
        cLug.rotateX(ang + 0.06);
        tireCompleteParts.push(prepNonIndexed(cLug, true));
      }
    }

    const merged = trackGeo(mergeGeometries(tireCompleteParts, false));
    for (const p of tireCompleteParts) p.dispose();
    return merged;
  };

  const tireCompleteGeoMt = buildTireGeometry(baseWheelRadius, tireHalfW, false);
  const tireCompleteGeoAt = buildTireGeometry(atWheelRadius, atTireHalfW, true);

  // Textured sidewall discs (carry the radial sidewall bump maps; outer radius tracks each SKU)
  // All wheel part geometries are authored in RIGHT-side wheel space (outer face toward +X) with
  // their offsets baked in, so left-side instances only need a PI flip about Y.
  const buildSidewallRingGeo = (outerRadius: number, halfW: number): THREE.BufferGeometry => {
    const g = trackGeo(new THREE.RingGeometry(0.29, outerRadius, 32));
    g.rotateY(Math.PI / 2);
    g.translate(halfW - 0.004, 0, 0);
    return g;
  };

  const sidewallRingGeoMt = buildSidewallRingGeo(0.465, tireHalfW);
  const sidewallRingGeoAt = buildSidewallRingGeo(atWheelRadius - 0.025, atTireHalfW);

  // Shared watertight deep-dish 17" hollow rim barrel (same inner diameter for both SKUs)
  const rimBarrelProfile = [
    new THREE.Vector2(0.04, 0.108),
    new THREE.Vector2(0.256, 0.108),
    new THREE.Vector2(0.256, -0.132),
    new THREE.Vector2(0.29, -0.132),
    new THREE.Vector2(0.29, 0.130),
    new THREE.Vector2(0.04, 0.130),
  ];
  const rimBarrelGeo = trackGeo(new THREE.LatheGeometry(rimBarrelProfile, 24));
  rimBarrelGeo.rotateZ(Math.PI / 2);

  const beadlockRingGeo = trackGeo(new THREE.TorusGeometry(0.285, 0.022, 10, 28));
  beadlockRingGeo.rotateY(Math.PI / 2);
  beadlockRingGeo.translate(0.138, 0, 0);

  // Beadlock: 16 3D hex beadlock bolts + 6 lug nuts; factory-alloy: 6 center lug nuts only
  const buildWheelBoltsGeo = (includeBeadlockBolts: boolean): THREE.BufferGeometry => {
    const boltParts: THREE.BufferGeometry[] = [];
    if (includeBeadlockBolts) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const b = new THREE.CylinderGeometry(0.009, 0.009, 0.018, 6);
        b.rotateZ(Math.PI / 2);
        b.translate(0.152, Math.cos(a) * 0.285, Math.sin(a) * 0.285);
        boltParts.push(prepNonIndexed(b));
      }
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const nut = new THREE.CylinderGeometry(0.013, 0.013, 0.028, 6);
      nut.rotateZ(Math.PI / 2);
      nut.translate(0.085, Math.cos(a) * 0.072, Math.sin(a) * 0.072);
      boltParts.push(prepNonIndexed(nut));
    }
    const merged = trackGeo(mergeGeometries(boltParts, false));
    for (const p of boltParts) p.dispose();
    return merged;
  };

  const wheelBoltsGeoBeadlock = buildWheelBoltsGeo(true);
  const wheelBoltsGeoAlloy = buildWheelBoltsGeo(false);

  // Beadlock rim: forged 6 split-V spokes merged with the rim barrel
  const spokeParts: THREE.BufferGeometry[] = [prepNonIndexed(rimBarrelGeo.clone())];
  for (let i = 0; i < 6; i++) {
    const baseA = (i / 6) * Math.PI * 2;
    for (const sgn of [-1, 1]) {
      const sp = new THREE.BoxGeometry(0.042, 0.205, 0.026);
      sp.translate(0.085, 0.17, sgn * 0.028);
      sp.rotateX(baseA + sgn * 0.13);
      spokeParts.push(prepNonIndexed(sp));
    }
  }
  const spokesGeoBeadlock = trackGeo(mergeGeometries(spokeParts, false));
  for (const p of spokeParts) p.dispose();

  // Factory-alloy rim: modern machined dual-5-spoke (5 twin-spoke pairs) + stepped machined lip
  const alloyParts: THREE.BufferGeometry[] = [prepNonIndexed(rimBarrelGeo.clone())];
  const alloyLip = new THREE.TorusGeometry(0.282, 0.013, 8, 28);
  alloyLip.rotateY(Math.PI / 2);
  alloyLip.translate(0.132, 0, 0);
  alloyParts.push(prepNonIndexed(alloyLip));
  for (let i = 0; i < 5; i++) {
    const baseA = (i / 5) * Math.PI * 2;
    for (const sgn of [-1, 1]) {
      const sp = new THREE.BoxGeometry(0.036, 0.226, 0.030);
      sp.translate(0.09, 0.166, sgn * 0.034);
      sp.rotateX(baseA + sgn * 0.085);
      alloyParts.push(prepNonIndexed(sp));
    }
  }
  const spokesGeoAlloy = trackGeo(mergeGeometries(alloyParts, false));
  for (const p of alloyParts) p.dispose();

  const hubCapGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.058, 0.09, 16));
  hubCapGeo.rotateZ(Math.PI / 2);
  hubCapGeo.translate(0.092, 0, 0);

  const rotorGeo = trackGeo(new THREE.CylinderGeometry(0.21, 0.21, 0.024, 24));
  rotorGeo.rotateZ(Math.PI / 2);
  rotorGeo.translate(-0.07, 0, 0);

  const caliperGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.15, 0.095));

  // Full-size Rear Tailgate Mounted Spare Tire & Backup Camera Hub!
  // Excluded from static body merging so its meshes stay SKU-syncable with the 4 road wheels.
  const spareWheel = new THREE.Group();
  spareWheel.name = 'BroncoSpareWheel';

  const spareTireMesh = new THREE.Mesh(tireCompleteGeoMt, tireTreadMatMt);
  spareTireMesh.castShadow = true;
  spareTireMesh.receiveShadow = true;
  spareWheel.add(spareTireMesh);

  const spareSidewallMesh = new THREE.Mesh(sidewallRingGeoMt, tireSidewallMatMt);
  spareWheel.add(spareSidewallMesh);
  spareWheel.add(new THREE.Mesh(rotorGeo, brakeRotorMat));

  const spareBeadlockMesh = new THREE.Mesh(beadlockRingGeo, beadlockRingMat);
  spareWheel.add(spareBeadlockMesh);

  const spareSpokesMesh = new THREE.Mesh(spokesGeoBeadlock, rimMat);
  spareWheel.add(spareSpokesMesh);

  const spareBoltsMesh = new THREE.Mesh(wheelBoltsGeoBeadlock, chromeMat);
  spareWheel.add(spareBoltsMesh);

  spareWheel.add(new THREE.Mesh(hubCapGeo, brushedAluMat));

  spareWheel.rotation.y = -Math.PI / 2;
  spareWheel.position.set(0.14, 1.24, 2.22);
  spareWheel.scale.setScalar(0.95);
  bodyGroup.add(spareWheel);

  const camStalk = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.036, 0.08, 12)),
    mattePlasticMat,
  );
  camStalk.rotation.x = Math.PI / 2;
  camStalk.position.set(0.14, 1.24, 2.38);
  bodyGroup.add(camStalk);

  // 4 Road Wheels + Stationary Red Brake Calipers via InstancedMesh
  // (7 wheel parts + calipers = 8 draw calls for all 4 corners instead of 32)
  const tiresInstanced = new THREE.InstancedMesh(tireCompleteGeoMt, tireTreadMatMt, 4);
  tiresInstanced.castShadow = true;
  tiresInstanced.receiveShadow = true;
  tiresInstanced.frustumCulled = false;
  root.add(tiresInstanced);

  const sidewallsInstanced = new THREE.InstancedMesh(sidewallRingGeoMt, tireSidewallMatMt, 4);
  sidewallsInstanced.frustumCulled = false;
  root.add(sidewallsInstanced);

  const rotorsInstanced = new THREE.InstancedMesh(rotorGeo, brakeRotorMat, 4);
  rotorsInstanced.frustumCulled = false;
  root.add(rotorsInstanced);

  const beadlocksInstanced = new THREE.InstancedMesh(beadlockRingGeo, beadlockRingMat, 4);
  beadlocksInstanced.frustumCulled = false;
  root.add(beadlocksInstanced);

  const spokesInstanced = new THREE.InstancedMesh(spokesGeoBeadlock, rimMat, 4);
  spokesInstanced.frustumCulled = false;
  root.add(spokesInstanced);

  const wheelBoltsInstanced = new THREE.InstancedMesh(wheelBoltsGeoBeadlock, chromeMat, 4);
  wheelBoltsInstanced.frustumCulled = false;
  root.add(wheelBoltsInstanced);

  const hubCapsInstanced = new THREE.InstancedMesh(hubCapGeo, brushedAluMat, 4);
  hubCapsInstanced.frustumCulled = false;
  root.add(hubCapsInstanced);

  const calipersInstanced = new THREE.InstancedMesh(caliperGeo, caliperRedMat, 4);
  calipersInstanced.frustumCulled = false;
  root.add(calipersInstanced);

  const wheelDefs: readonly { x: number; z: number; isLeft: boolean; isFront: boolean }[] = [
    { x: -wheelTrackHalf, z: frontAxleZ, isLeft: true, isFront: true },
    { x: wheelTrackHalf, z: frontAxleZ, isLeft: false, isFront: true },
    { x: -wheelTrackHalf, z: rearAxleZ, isLeft: true, isFront: false },
    { x: wheelTrackHalf, z: rearAxleZ, isLeft: false, isFront: false },
  ];

  let wheelSpin = 0;

  const updateWheelInstances = (steer: number) => {
    const deltaR = wheelRadiusCurrent - baseWheelRadius;
    for (let i = 0; i < 4; i++) {
      const wd = wheelDefs[i];
      const wheelSteer = wd.isFront ? steer : 0;

      // Right side spins -spin about local X; the left side is flipped PI about Y so +spin matches
      _steerQuat.setFromAxisAngle(_yAxis, wheelSteer);
      _spinQuat.setFromAxisAngle(_xAxis, wd.isLeft ? wheelSpin : -wheelSpin);

      _wheelQuat.copy(_steerQuat);
      if (wd.isLeft) {
        _wheelQuat.multiply(_flipQuat);
      }
      _wheelQuat.multiply(_spinQuat);

      _wheelPos.set(wd.x, wheelRadiusCurrent, wd.z);
      _wheelMat4.compose(_wheelPos, _wheelQuat, _wheelScale);

      tiresInstanced.setMatrixAt(i, _wheelMat4);
      sidewallsInstanced.setMatrixAt(i, _wheelMat4);
      rotorsInstanced.setMatrixAt(i, _wheelMat4);
      beadlocksInstanced.setMatrixAt(i, _wheelMat4);
      spokesInstanced.setMatrixAt(i, _wheelMat4);
      wheelBoltsInstanced.setMatrixAt(i, _wheelMat4);
      hubCapsInstanced.setMatrixAt(i, _wheelMat4);

      // Stationary brake calipers (front 2 steer with the knuckle; rear 2 stay aligned with the axle)
      _calOffset.set(wd.isLeft ? 0.07 : -0.07, 0.04 + deltaR, wd.isFront ? 0.155 : -0.155);
      _calOffset.applyQuaternion(_steerQuat);
      _calOffset.x += wd.x;
      _calOffset.y += baseWheelRadius;
      _calOffset.z += wd.z;
      _calMat4.compose(_calOffset, _steerQuat, _wheelScale);
      calipersInstanced.setMatrixAt(i, _calMat4);
    }

    tiresInstanced.instanceMatrix.needsUpdate = true;
    sidewallsInstanced.instanceMatrix.needsUpdate = true;
    rotorsInstanced.instanceMatrix.needsUpdate = true;
    beadlocksInstanced.instanceMatrix.needsUpdate = true;
    spokesInstanced.instanceMatrix.needsUpdate = true;
    wheelBoltsInstanced.instanceMatrix.needsUpdate = true;
    hubCapsInstanced.instanceMatrix.needsUpdate = true;
    calipersInstanced.instanceMatrix.needsUpdate = true;
  };
  updateWheelInstances(0);

  const applyWheelSkuVisuals = (tireSpec: TireSpecId, rimStyle: RimStyleId) => {
    activeTireSpec = tireSpec;
    activeRimStyle = rimStyle;

    const isAt = tireSpec === '32-at';
    const tireGeo = isAt ? tireCompleteGeoAt : tireCompleteGeoMt;
    const sidewallGeo = isAt ? sidewallRingGeoAt : sidewallRingGeoMt;
    const treadMat = isAt ? tireTreadMatAt : tireTreadMatMt;
    const sidewallMat = isAt ? tireSidewallMatAt : tireSidewallMatMt;

    tiresInstanced.geometry = tireGeo;
    tiresInstanced.material = treadMat;
    sidewallsInstanced.geometry = sidewallGeo;
    sidewallsInstanced.material = sidewallMat;

    const isAlloy = rimStyle === 'factory-alloy';
    const spokesGeo = isAlloy ? spokesGeoAlloy : spokesGeoBeadlock;
    const spokesMat = isAlloy ? alloyRimMat : rimMat;
    const boltsGeo = isAlloy ? wheelBoltsGeoAlloy : wheelBoltsGeoBeadlock;

    spokesInstanced.geometry = spokesGeo;
    spokesInstanced.material = spokesMat;
    wheelBoltsInstanced.geometry = boltsGeo;
    beadlocksInstanced.visible = !isAlloy;

    // Keep tailgate spare wheel in lockstep with the 4 road wheels
    spareTireMesh.geometry = tireGeo;
    spareTireMesh.material = treadMat;
    spareSidewallMesh.geometry = sidewallGeo;
    spareSidewallMesh.material = sidewallMat;
    spareSpokesMesh.geometry = spokesGeo;
    spareSpokesMesh.material = spokesMat;
    spareBoltsMesh.geometry = boltsGeo;
    spareBeadlockMesh.visible = !isAlloy;

    targetWheelRadius = isAt ? atWheelRadius : baseWheelRadius;
  };

  // =========================================================================
  // 11. MERGE STATIC SAME-MATERIAL SUB-MESHES TO CUT MAIN & SHADOW DRAW CALLS
  // =========================================================================
  // Emissive lamps share material-level emissiveIntensity updates, so matching static lamp
  // meshes (halos, amber DRLs/markers/fog pods, taillights, reverse lamps) merge cleanly!
  // spareWheel is excluded so its SKU-swappable parts are never baked into body buckets;
  // unsprungAxleGroup is merged separately so it can lift with dynamic wheelRadius.
  const excludeMaterials = new Set<THREE.Material>([dashScreenMat]);

  const excludeObjects = new Set<THREE.Object3D>([
    contactShadowMesh,
    bodyGroup,
    unsprungAxleGroup,
    spareWheel,
    removableRoofGroup,
    doorLeftGroup,
    doorRightGroup,
    winchGroup,
    roofGearGroup,
    steeringWheelMount,
    beamConeL,
    beamConeR,
    headlightSpotL,
    headlightSpotR,
    roofLightbarSpot,
    tiresInstanced,
    sidewallsInstanced,
    rotorsInstanced,
    beadlocksInstanced,
    spokesInstanced,
    wheelBoltsInstanced,
    hubCapsInstanced,
    calipersInstanced,
    coilSpringsInstanced,
    shockStrutsInstanced,
  ]);

  mergeStaticMeshesInContainer(root, excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(bodyGroup, excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(unsprungAxleGroup, excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(removableRoofContent, excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(doorLeftGroup.children[0], excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(doorRightGroup.children[0], excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(steeringWheelSpin, excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(winchGroup, excludeObjects, excludeMaterials, trackGeo);
  mergeStaticMeshesInContainer(roofGearGroup, excludeObjects, excludeMaterials, trackGeo);

  // Dynamic suspension, lighting & open-air animation state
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

  let targetRoofOff = false;
  let targetDoorsOff = false;
  let roofAnim = 0; // 0 = mounted, 1 = removed
  let doorsAnim = 0; // 0 = mounted, 1 = removed
  let winchEnabled = true;
  let roofGearEnabled = true;
  let winchAnim = 1; // 1 = mounted, 0 = removed
  let roofGearAnim = 1; // 1 = mounted, 0 = removed

  let lastLightsOn = true;
  let lastForestFactor = 0;
  let lastNightFactor = 0;
  let lastWeatherMix = 1;

  const applyPaint = (paint: PaintFinish) => {
    paintMat.color.set(paint.hex);
    paintMat.metalness = paint.metalness;
    paintMat.roughness = paint.roughness;
    roofMat.color.set(paint.roofHex);
  };

  const syncOpenAirPose = () => {
    // Animate hardtop roof lifting upward and scaling away cleanly
    const rSmooth = roofAnim * roofAnim * (3 - 2 * roofAnim);
    removableRoofGroup.position.set(0, roofPivotY + rSmooth * 2.4, roofPivotZ + rSmooth * 0.25);
    removableRoofGroup.rotation.x = rSmooth * 0.06;
    const rScale = 1 - THREE.MathUtils.smoothstep(roofAnim, 0.28, 0.98) * 0.98;
    removableRoofGroup.scale.setScalar(Math.max(0.01, rScale));
    removableRoofGroup.visible = roofAnim < 0.985;

    // Animate left & right doors sliding outward, lifting slightly, and scaling away
    const dSmooth = doorsAnim * doorsAnim * (3 - 2 * doorsAnim);
    const dScale = Math.max(0.01, 1 - THREE.MathUtils.smoothstep(doorsAnim, 0.30, 0.98) * 0.98);
    const doorsVis = doorsAnim < 0.985;

    doorLeftGroup.position.set(-0.855 - dSmooth * 1.35, 1.06 + dSmooth * 0.68, -0.09);
    doorLeftGroup.rotation.y = dSmooth * 0.24;
    doorLeftGroup.scale.setScalar(dScale);
    doorLeftGroup.visible = doorsVis;

    doorRightGroup.position.set(0.855 + dSmooth * 1.35, 1.06 + dSmooth * 0.68, -0.09);
    doorRightGroup.rotation.y = -dSmooth * 0.24;
    doorRightGroup.scale.setScalar(dScale);
    doorRightGroup.visible = doorsVis;
  };

  const syncWinchPose = () => {
    const wSmooth = winchAnim * winchAnim * (3 - 2 * winchAnim);
    winchGroup.scale.setScalar(Math.max(0.01, wSmooth));
    winchGroup.visible = winchAnim > 0.015;
  };

  const syncRoofGearPose = () => {
    const gSmooth = roofGearAnim * roofGearAnim * (3 - 2 * roofGearAnim);
    roofGearGroup.scale.setScalar(Math.max(0.01, gSmooth));
    roofGearGroup.visible = roofGearAnim > 0.015;
  };

  const applyLights = () => {
    const on = lastLightsOn;
    const forestFactor = lastForestFactor;
    const nightFactor = lastNightFactor;
    const weatherMix = lastWeatherMix;
    const roofPresence = THREE.MathUtils.clamp(1 - roofAnim * 1.6, 0, 1);
    const roofGearPresence = THREE.MathUtils.clamp(roofGearAnim, 0, 1);

    const duskBoost = Math.max(forestFactor * 0.55, nightFactor * 1.45);
    headlightHaloMat.emissiveIntensity = on ? 2.6 + duskBoost * 1.85 : 0.15;
    amberDrlMat.emissiveIntensity = on ? 2.1 + nightFactor * 1.15 : 0.12;
    lightbarEmissiveMat.emissiveIntensity = on ? 2.7 + duskBoost * 2.1 : 0.08;
    baseTailIntensity = on ? 1.8 + nightFactor * 1.35 : 0.35;
    taillightMat.emissiveIntensity = baseTailIntensity + brakeGlow * 3.4;

    // Dramatic night off-roading spotlights illuminating dunes, cacti, pines & mist
    const headSpotVal = on
      ? (2.8 + forestFactor * 7.5 + nightFactor * 44.0)
      : 0;
    headlightSpotL.intensity = headSpotVal;
    headlightSpotR.intensity = headSpotVal;

    // Wide roof LED lightbar beam (only active when hardtop + roof gear are mounted and lights are on)
    const barSpotVal = on
      ? (1.5 + forestFactor * 6.0 + nightFactor * 52.0) * roofPresence * roofGearPresence
      : 0;
    roofLightbarSpot.intensity = barSpotVal;

    // Volumetric additive headlight cones visible at dusk/night and in forest mist
    const mistVis = forestFactor * weatherMix * 0.16;
    const nightVis = nightFactor * 0.26;
    const coneOpacity = on ? Math.min(0.32, Math.max(mistVis, nightVis) + mistVis * nightFactor * 0.45) : 0;
    headlightBeamUniforms.uOpacity.value = coneOpacity;
    const showCones = coneOpacity > 0.004;
    beamConeL.visible = showCones;
    beamConeR.visible = showCones;
  };

  const snapPosesToTargets = () => {
    roofAnim = targetRoofOff ? 1 : 0;
    doorsAnim = targetDoorsOff ? 1 : 0;
    winchAnim = winchEnabled ? 1 : 0;
    roofGearAnim = roofGearEnabled ? 1 : 0;
    syncOpenAirPose();
    syncWinchPose();
    syncRoofGearPose();
    applyLights();
  };

  const syncWheelRadiusPose = () => {
    const wheelLiftOffset = wheelRadiusCurrent - baseWheelRadius;
    unsprungAxleGroup.position.y = wheelLiftOffset;
    bodyGroup.position.y = currentHeave + wheelLiftOffset;
    updateWheelInstances(currentSteer);
  };

  const applyTireAndRim = (tireSpec: TireSpecId, rimStyle: RimStyleId, immediate: boolean) => {
    applyWheelSkuVisuals(tireSpec, rimStyle);
    if (immediate) {
      wheelRadiusCurrent = targetWheelRadius;
      syncWheelRadiusPose();
    }
  };

  const setFactoryConfig = (
    cfg: { winch: boolean; roofGear: boolean },
    immediate = false,
  ) => {
    winchEnabled = cfg.winch;
    roofGearEnabled = cfg.roofGear;
    if (immediate) {
      snapPosesToTargets();
    }
  };

  const setOpenAir = (roofOff: boolean, doorsOff: boolean, immediate = false) => {
    targetRoofOff = roofOff;
    targetDoorsOff = doorsOff;
    if (immediate) {
      snapPosesToTargets();
    }
  };

  return {
    meta: BRONCO_VEHICLE_META,
    root,
    bodyGroup,
    setPaint: applyPaint,
    setFactoryConfig,
    setLights: (on: boolean, forestFactor: number, nightFactor = 0, weatherMix = 1) => {
      lastLightsOn = on;
      lastForestFactor = forestFactor;
      lastNightFactor = nightFactor;
      lastWeatherMix = weatherMix;
      applyLights();
    },
    setOpenAir,
    applyConfig: (config: VehicleConfig, options?: VehicleApplyOptions) => {
      let paint = BRONCO_PAINTS[0];
      for (let i = 0; i < BRONCO_PAINTS.length; i++) {
        if (BRONCO_PAINTS[i].id === config.paintId) {
          paint = BRONCO_PAINTS[i];
          break;
        }
      }
      const immediate = options?.immediate === true;
      const tireSpec: TireSpecId = config.tireSpec === '32-at' ? '32-at' : '35-mt';
      const rimStyle: RimStyleId =
        config.rimStyle === 'factory-alloy' ? 'factory-alloy' : 'beadlock';
      applyPaint(paint);
      setFactoryConfig(
        { winch: config.bronco.winch, roofGear: config.bronco.roofGear },
        immediate,
      );
      setOpenAir(config.bronco.roofOff, config.bronco.doorsOff, immediate);
      applyTireAndRim(tireSpec, rimStyle, immediate);
    },
    updateOpenAir: (dt: number) => {
      const prevRoof = roofAnim;
      const prevRoofGear = roofGearAnim;
      roofAnim = THREE.MathUtils.damp(roofAnim, targetRoofOff ? 1 : 0, 6.2, dt);
      doorsAnim = THREE.MathUtils.damp(doorsAnim, targetDoorsOff ? 1 : 0, 6.8, dt);
      winchAnim = THREE.MathUtils.damp(winchAnim, winchEnabled ? 1 : 0, 8.5, dt);
      roofGearAnim = THREE.MathUtils.damp(roofGearAnim, roofGearEnabled ? 1 : 0, 7.5, dt);

      syncOpenAirPose();
      syncWinchPose();
      syncRoofGearPose();

      if (
        Math.abs(roofAnim - prevRoof) > 0.0005 ||
        Math.abs(roofGearAnim - prevRoofGear) > 0.0005
      ) {
        applyLights();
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
      const goat = GOAT_MODE_MAP[goatMode];
      const absSpeed = Math.abs(speed);
      suspTime += dt * (1.1 + absSpeed * 0.65) * goat.suspensionFreq;

      // Smoothly converge dynamic wheel radius (35" M/T 0.490m <-> 32" A/T 0.455m)
      if (Math.abs(wheelRadiusCurrent - targetWheelRadius) > 0.0001) {
        wheelRadiusCurrent = THREE.MathUtils.damp(wheelRadiusCurrent, targetWheelRadius, 9.0, dt);
      } else {
        wheelRadiusCurrent = targetWheelRadius;
      }
      const wheelLiftOffset = wheelRadiusCurrent - baseWheelRadius;
      unsprungAxleGroup.position.y = wheelLiftOffset;

      // Spin all 4 tires + rotors accurately by linear travel / dynamic wheelRadius
      wheelSpin += (speed * dt) / Math.max(0.2, wheelRadiusCurrent);

      // Smooth front wheel steering & proportional cockpit steering wheel rotation
      currentSteer = THREE.MathUtils.damp(currentSteer, steerAngle, 9, dt);
      updateWheelInstances(currentSteer);
      steeringWheelSpin.rotation.z = currentSteer * 3.8;

      // G.O.A.T.-tuned trail suspension heave, pitch, roll & articulation
      const movingFactor = Math.min(1, absSpeed / 1.4);
      const travelAmp = goat.suspensionTravel;
      const driveBounce =
        movingFactor *
        (Math.sin(suspTime * 4.2) * 0.024 + Math.cos(suspTime * 7.1) * 0.012) *
        travelAmp;
      const idleHum = Math.sin(suspTime * 14.5) * 0.0018;
      const targetHeave = driveBounce + idleHum + waveBump * 0.075;

      // Rock crawl & mud exaggerate slow terrain articulation; Baja adds lively pre-runner body motion
      const rockCrawlFlex =
        goatMode === 'rock' && absSpeed > 0.12
          ? Math.sin(suspTime * 2.2) * 0.042
          : 0;
      const targetRoll =
        roadRoll * goat.articulationScale +
        Math.sin(suspTime * 2.4) * (movingFactor * 0.02 * travelAmp + 0.002) +
        rockCrawlFlex -
        currentSteer * (0.065 + Math.min(absSpeed, 18) * 0.0045);

      const targetPitch =
        roadPitch * Math.min(1.35, goat.articulationScale) +
        accelPitchOffset +
        Math.cos(suspTime * 3.1) * (movingFactor * 0.015 * travelAmp + 0.002) -
        waveBump * 0.025;

      currentHeave = THREE.MathUtils.damp(currentHeave, targetHeave, 10, dt);
      currentRoll = THREE.MathUtils.damp(currentRoll, targetRoll, 8.5, dt);
      currentPitch = THREE.MathUtils.damp(currentPitch, targetPitch, 8.5, dt);
      currentDriftYaw = THREE.MathUtils.damp(currentDriftYaw, driftYawOffset, 7.5, dt);

      bodyGroup.position.y = currentHeave + wheelLiftOffset;
      bodyGroup.rotation.z = currentRoll;
      bodyGroup.rotation.x = currentPitch;
      bodyGroup.rotation.y = currentDriftYaw;

      // Animate Bilstein helical coilover compression & rebound (clearly visible in Wheel Cam!)
      updateSuspensionInstances(currentHeave, currentRoll, currentPitch);

      // Dynamic brake light + 3rd brake light boost & reverse lamp glow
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
      out.wheelSpin = wheelSpin;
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
      wheelSpin = state.wheelSpin;
      brakeGlow = state.brakeGlow;
      reverseGlow = state.reverseGlow;
      updateWheelInstances(currentSteer);
      steeringWheelSpin.rotation.z = currentSteer * 3.8;
      const wheelLiftOffset = wheelRadiusCurrent - baseWheelRadius;
      unsprungAxleGroup.position.y = wheelLiftOffset;
      bodyGroup.position.y = currentHeave + wheelLiftOffset;
      bodyGroup.rotation.z = currentRoll;
      bodyGroup.rotation.x = currentPitch;
      bodyGroup.rotation.y = currentDriftYaw;
      updateSuspensionInstances(currentHeave, currentRoll, currentPitch);
    },
    getRearWheelWorldPositions: (leftOut: THREE.Vector3, rightOut: THREE.Vector3) => {
      root.updateWorldMatrix(true, false);
      leftOut.set(-wheelTrackHalf, wheelRadiusCurrent, rearAxleZ).applyMatrix4(root.matrixWorld);
      rightOut.set(wheelTrackHalf, wheelRadiusCurrent, rearAxleZ).applyMatrix4(root.matrixWorld);
      leftOut.y -= wheelRadiusCurrent * 0.85;
      rightOut.y -= wheelRadiusCurrent * 0.85;
    },
    getSprungPitchRoll: () => telemetryOut,
    getDriveReadyProgress: () => 1,
    warmupAlternateGeometries: (renderOnce: () => void) => {
      const savedTireSpec = activeTireSpec;
      const savedRimStyle = activeRimStyle;
      const savedWheelRadius = wheelRadiusCurrent;
      const altTireSpec: TireSpecId = savedTireSpec === '35-mt' ? '32-at' : '35-mt';
      const altRimStyle: RimStyleId =
        savedRimStyle === 'beadlock' ? 'factory-alloy' : 'beadlock';

      // 1) Pre-upload alternate tire geometry + bump-map materials
      applyWheelSkuVisuals(altTireSpec, savedRimStyle);
      renderOnce();

      // 2) Pre-upload alternate rim geometry/materials (beadlock ring visible during beadlock pass)
      applyWheelSkuVisuals(altTireSpec, altRimStyle);
      if (altRimStyle === 'beadlock') {
        beadlocksInstanced.visible = true;
        spareBeadlockMesh.visible = true;
      }
      renderOnce();

      // 3) Restore exact active SKU visuals without disturbing radius transition state
      applyWheelSkuVisuals(savedTireSpec, savedRimStyle);
      wheelRadiusCurrent = savedWheelRadius;
    },
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
