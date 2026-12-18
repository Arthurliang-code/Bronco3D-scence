import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VehicleConfig } from '../types/catalog';
import type { GoatModeId, PaintFinish } from '../types/scene';

export type VehicleRigId = 'bronco' | 'dadao';

export interface VehicleSpecMeta {
  id: VehicleRigId;
  displayName: string;
  wheelbase: number;
  halfTrack: number;
  halfWidth: number;
  halfLength: number;
  cockpitOffset: { x: number; y: number; z: number };
  campAnchorY: number;
  campAnchorZ: number;
  openAirLabels: { primary: string; secondary: string };
}

/**
 * Sprung-body & wheel kinematics snapshot used to hand off pose state across a
 * vehicle swap so the new rig continues from the exact motion phase of the old one.
 */
export interface VehicleKinematicsState {
  suspTime: number;
  steer: number;
  roll: number;
  pitch: number;
  heave: number;
  driftYaw: number;
  wheelSpin: number;
  brakeGlow: number;
  reverseGlow: number;
}

export interface VehicleApplyOptions {
  /** true 时跳过阻尼过渡动画，首帧直接落位（用于 URL 冷启动还原，避免开场闪烁/飞顶） */
  immediate?: boolean;
}

export interface OverlandVehicleHandle {
  readonly meta: VehicleSpecMeta;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  setPaint: (paint: PaintFinish) => void;
  setLights: (on: boolean, forestFactor: number, nightFactor?: number, weatherMix?: number) => void;
  setOpenAir: (primary: boolean, secondary: boolean, immediate?: boolean) => void;
  applyConfig: (config: VehicleConfig, options?: VehicleApplyOptions) => void;
  updateOpenAir: (dt: number) => void;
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
  ) => void;
  getKinematicsState: (out: VehicleKinematicsState) => VehicleKinematicsState;
  syncKinematicsState: (state: VehicleKinematicsState) => void;
  getRearWheelWorldPositions: (leftOut: THREE.Vector3, rightOut: THREE.Vector3) => void;
  getSprungPitchRoll: () => { pitchRad: number; rollRad: number };
  getDriveReadyProgress?: () => number;
  warmupAlternateGeometries?: (renderOnce: () => void) => void;
  dispose: () => void;
}

export const BRONCO_VEHICLE_META: VehicleSpecMeta = {
  id: 'bronco',
  displayName: 'Ford Bronco Sasquatch',
  wheelbase: 2.6,
  halfTrack: 0.99,
  halfWidth: 1.07,
  halfLength: 2.24,
  cockpitOffset: { x: -0.41, y: 1.66, z: 0.24 },
  campAnchorY: 2.38,
  campAnchorZ: 0.64,
  openAirLabels: { primary: 'Roof Off', secondary: 'Doors Off' },
};

export const DADAO_VEHICLE_META: VehicleSpecMeta = {
  id: 'dadao',
  displayName: 'JMC Dadao 敢探者',
  wheelbase: 2.92,
  halfTrack: 1.02,
  halfWidth: 1.09,
  halfLength: 2.47,
  cockpitOffset: { x: -0.43, y: 1.64, z: -0.08 },
  campAnchorY: 2.34,
  campAnchorZ: 1.24,
  openAirLabels: { primary: 'Mobox', secondary: 'Tailgate' },
};

export function prepNonIndexed(geo: THREE.BufferGeometry, keepUv = false): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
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

export function materialNeedsUv(mat: THREE.Material): boolean {
  const m = mat as THREE.MeshPhysicalMaterial;
  return Boolean(
    m.map ||
      m.normalMap ||
      m.bumpMap ||
      m.roughnessMap ||
      m.clearcoatNormalMap ||
      (m.anisotropy && m.anisotropy > 0),
  );
}

/**
 * Safely merges static non-animated meshes sharing the same material & castShadow flag
 * inside a container Group into combined BufferGeometries to slash draw calls across
 * main and shadow passes.
 */
export function mergeStaticMeshesInContainer(
  container: THREE.Object3D,
  excludeObjects: Set<THREE.Object3D>,
  excludeMaterials: Set<THREE.Material>,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): void {
  container.updateMatrixWorld(true);
  const invContainer = container.matrixWorld.clone().invert();
  const relMatrix = new THREE.Matrix4();

  interface Bucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    meshes: THREE.Mesh[];
  }

  const buckets = new Map<string, Bucket>();
  const matIds = new WeakMap<THREE.Material, number>();
  let nextMatId = 1;

  const visit = (node: THREE.Object3D) => {
    if (excludeObjects.has(node)) return;
    if (node instanceof THREE.InstancedMesh) return;
    if (node instanceof THREE.Mesh) {
      const mat = node.material;
      if (
        !Array.isArray(mat) &&
        !excludeMaterials.has(mat) &&
        !mat.transparent &&
        node.renderOrder === 0
      ) {
        let mid = matIds.get(mat);
        if (mid === undefined) {
          mid = nextMatId++;
          matIds.set(mat, mid);
        }
        const key = `${mid}:${node.castShadow ? 1 : 0}`;
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = {
            material: mat,
            castShadow: node.castShadow,
            receiveShadow: node.receiveShadow,
            meshes: [],
          };
          buckets.set(key, bucket);
        } else if (node.receiveShadow) {
          bucket.receiveShadow = true;
        }
        bucket.meshes.push(node);
      }
      return;
    }
    const children = [...node.children];
    for (const child of children) {
      visit(child);
    }
  };

  for (const child of [...container.children]) {
    visit(child);
  }

  const emptyGroupCandidates = new Set<THREE.Object3D>();

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;
    const needsUv = materialNeedsUv(bucket.material);
    const prepped: THREE.BufferGeometry[] = [];

    for (const mesh of bucket.meshes) {
      const src = mesh.geometry;
      const g = src.index ? src.toNonIndexed() : src.clone();
      relMatrix.multiplyMatrices(invContainer, mesh.matrixWorld);
      g.applyMatrix4(relMatrix);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (needsUv && !g.attributes.uv) {
        const count = g.attributes.position.count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal' && !(needsUv && attr === 'uv')) {
          g.deleteAttribute(attr);
        }
      }
      prepped.push(g);
    }

    const merged = mergeGeometries(prepped, false);
    for (const g of prepped) g.dispose();
    if (!merged) continue;

    trackGeo(merged);
    const mergedMesh = new THREE.Mesh(merged, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    container.add(mergedMesh);

    for (const mesh of bucket.meshes) {
      const parent = mesh.parent;
      if (parent) {
        parent.remove(mesh);
        if (parent !== container) emptyGroupCandidates.add(parent);
      }
    }
  }

  for (const grp of emptyGroupCandidates) {
    if (grp.children.length === 0 && grp.parent) {
      grp.parent.remove(grp);
    }
  }
}
