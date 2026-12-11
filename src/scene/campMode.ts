import * as THREE from 'three';
import { getLocalBiomeFactor, getTerrainHeight } from './terrain';
import type { ProceduralTexturePack } from './textures';

export interface CampModeSystem {
  /** Attached to bronco.bodyGroup (rooftop tent + awning + hanging lantern) */
  vehicleGroup: THREE.Group;
  /** Attached to scene root (terrain-grounded stone-ring campfire + embers) */
  worldGroup: THREE.Group;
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
  ) => void;
  dispose: () => void;
}

function easeOutCubic(t: number): number {
  const inv = 1 - THREE.MathUtils.clamp(t, 0, 1);
  return 1 - inv * inv * inv;
}

export function createCampModeSystem(textures: ProceduralTexturePack): CampModeSystem {
  const vehicleGroup = new THREE.Group();
  vehicleGroup.name = 'BroncoCampVehicleRig';
  vehicleGroup.visible = false;

  const worldGroup = new THREE.Group();
  worldGroup.name = 'BroncoCampWorldProps';
  worldGroup.visible = false;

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
    }),
  );

  const awningCanvasMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9b8967,
      metalness: 0.02,
      roughness: 0.9,
      side: THREE.DoubleSide,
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

  // =========================================================================
  // 1. POP-UP HARDSHELL ROOFTOP OVERLAND TENT (Vehicle-Mounted)
  // =========================================================================
  const tentRoot = new THREE.Group();
  tentRoot.position.set(0, 2.38, 0.64);
  vehicleGroup.add(tentRoot);

  // 4 steel mounting clamps down to the expedition roof rack
  const clampGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.22, 0.14));
  for (const sx of [-0.66, 0.66]) {
    for (const sz of [-0.68, 0.68]) {
      const clamp = new THREE.Mesh(clampGeo, darkTrimMat);
      clamp.position.set(sx, -0.09, sz);
      tentRoot.add(clamp);
    }
  }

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
  const sideWallShape = new THREE.Shape();
  sideWallShape.moveTo(0, 0);
  sideWallShape.lineTo(tentLen, 0);
  sideWallShape.lineTo(tentLen, maxRearRise);
  sideWallShape.lineTo(0, 0.06);
  sideWallShape.closePath();

  const sideWallGeo = trackGeo(new THREE.ShapeGeometry(sideWallShape));
  // Shape is in (+X, +Y); rotateY(-PI/2) maps +X -> +Z, +Y -> +Y
  sideWallGeo.rotateY(-Math.PI / 2);

  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(sideWallGeo, canvasKhakiMat);
    wall.position.set(side * 0.63, 0, 0);
    wall.castShadow = true;
    canvasPivot.add(wall);

    // Warm glowing interior window panel + dark zippered fabric border
    const winFrame = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.025, 0.34, 0.62)),
      darkTrimMat,
    );
    winFrame.position.set(side * 0.635, 0.38, 1.24);
    canvasPivot.add(winFrame);

    const winPane = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.54, 0.27)),
      windowGlowMat,
    );
    winPane.position.set(side * 0.65, 0.38, 1.24);
    winPane.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    canvasPivot.add(winPane);
  }

  // Rear canvas wall with cozy arched glowing entrance window
  const rearCanvas = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.26, maxRearRise)),
    canvasKhakiMat,
  );
  rearCanvas.position.set(0, maxRearRise * 0.5, tentLen);
  canvasPivot.add(rearCanvas);

  const rearWinFrame = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.62, 0.56, 0.024)),
    darkTrimMat,
  );
  rearWinFrame.position.set(0, 0.44, tentLen + 0.005);
  canvasPivot.add(rearWinFrame);

  const rearWinPane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.52, 0.46)),
    windowGlowMat,
  );
  rearWinPane.position.set(0, 0.44, tentLen + 0.02);
  canvasPivot.add(rearWinPane);

  // Twin hydraulic gas struts inside the tent wedge
  const strutGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.92, 8));
  const struts: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const st = new THREE.Mesh(strutGeo, aluMat);
    st.position.set(side * 0.60, 0.45, 1.48);
    st.rotation.x = 0.25;
    canvasPivot.add(st);
    struts.push(st);
  }

  // Telescoping Aluminum Ladder angled down to ground on passenger-rear side
  const ladderPivot = new THREE.Group();
  ladderPivot.position.set(0.67, 0.0, 0.72); // Local Z = 0.64 + 0.72 = 1.36 on Bronco
  ladderPivot.rotation.z = 0.34; // Angles outward toward +X as it goes down (-Y)
  tentRoot.add(ladderPivot);

  const ladderExtend = new THREE.Group();
  ladderPivot.add(ladderExtend);

  const ladderLen = 2.52;
  const ladderRailGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.018, ladderLen, 8));
  for (const rz of [-0.18, 0.18]) {
    const rail = new THREE.Mesh(ladderRailGeo, aluMat);
    rail.position.set(0, -ladderLen * 0.5, rz);
    rail.castShadow = true;
    ladderExtend.add(rail);

    const footPad = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.06, 0.035, 0.06)),
      darkTrimMat,
    );
    footPad.position.set(0, -ladderLen, rz);
    ladderExtend.add(footPad);
  }

  const rungGeo = trackGeo(new THREE.BoxGeometry(0.032, 0.022, 0.36));
  for (let i = 1; i <= 8; i++) {
    const rung = new THREE.Mesh(rungGeo, aluMat);
    rung.position.set(0, -i * (ladderLen / 8.8), 0);
    ladderExtend.add(rung);
  }

  // =========================================================================
  // 2. PASSENGER-SIDE OVERLAND AWNING + SUPPORT LEGS + HANGING LANTERN
  // =========================================================================
  const awningRoot = new THREE.Group();
  awningRoot.position.set(0.73, 2.20, 0.60);
  vehicleGroup.add(awningRoot);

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

  // Side rafters & outer aluminum lead beam
  const rafterGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.014, awningSpan, 8));
  rafterGeo.rotateZ(Math.PI / 2);
  for (const rz of [-0.90, 0.90]) {
    const rafter = new THREE.Mesh(rafterGeo, aluMat);
    rafter.position.set(awningSpan * 0.5, -0.025, rz);
    canopyExtend.add(rafter);
  }

  const leadBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.05, 0.055, 1.92)),
    aluMat,
  );
  leadBar.position.set(awningSpan, -0.015, 0);
  canopyExtend.add(leadBar);

  // Outer telescoping aluminum support legs (positioned at outer end of canopy)
  const legOuterGroup = new THREE.Group();
  legOuterGroup.position.set(awningSpan * Math.cos(0.095) + 0.04, -awningSpan * Math.sin(0.095), 0);
  awningRoot.add(legOuterGroup);

  const legLen = 2.02;
  const legGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.014, legLen, 8));
  const legs: THREE.Group[] = [];
  for (const lz of [-0.88, 0.88]) {
    const legPivot = new THREE.Group();
    legPivot.position.set(0, 0, lz);
    const legPole = new THREE.Mesh(legGeo, aluMat);
    legPole.position.set(0, -legLen * 0.5, 0);
    legPole.castShadow = true;
    legPivot.add(legPole);

    const legFoot = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.036, 0.04, 0.025, 8)),
      darkTrimMat,
    );
    legFoot.position.set(0, -legLen, 0);
    legPivot.add(legFoot);

    legOuterGroup.add(legPivot);
    legs.push(legPivot);
  }

  // Hanging Warm Camp Lantern under the awning
  const lanternPivot = new THREE.Group();
  lanternPivot.position.set(1.75, -0.15, -0.06);
  awningRoot.add(lanternPivot);

  const lanternCord = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.30, 6)),
    darkTrimMat,
  );
  lanternCord.position.set(0, -0.15, 0);
  lanternPivot.add(lanternCord);

  const lanternCap = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.085, 0.055, 12)),
    darkTrimMat,
  );
  lanternCap.position.set(0, -0.31, 0);
  lanternPivot.add(lanternCap);

  const lanternGlobe = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.048, 0.044, 0.13, 12)),
    lanternGlassMat,
  );
  lanternGlobe.position.set(0, -0.39, 0);
  lanternPivot.add(lanternGlobe);

  const lanternBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.062, 0.068, 0.04, 12)),
    darkTrimMat,
  );
  lanternBase.position.set(0, -0.47, 0);
  lanternPivot.add(lanternBase);

  const lanternLight = new THREE.PointLight(0xffb866, 0, 11, 1.7);
  lanternLight.position.set(0, -0.42, 0);
  lanternPivot.add(lanternLight);

  // =========================================================================
  // 3. GROUND STONE-RING CAMPFIRE + CUSTOM FLAME SHADER + RISING EMBERS
  // =========================================================================
  const fireGroup = new THREE.Group();
  worldGroup.add(fireGroup);

  // Ash & glowing ember bed disc
  const coalBedGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.52, 0.06, 16));
  const coalBed = new THREE.Mesh(coalBedGeo, emberCoalMat);
  coalBed.position.y = 0.03;
  fireGroup.add(coalBed);

  // Weathered Stone Ring (11 irregular stones)
  const stoneGeo = trackGeo(new THREE.DodecahedronGeometry(0.15, 0));
  const stoneCount = 11;
  for (let i = 0; i < stoneCount; i++) {
    const ang = (i / stoneCount) * Math.PI * 2;
    const rad = 0.56 + Math.sin(i * 3.7) * 0.05;
    const st = new THREE.Mesh(stoneGeo, stoneMat);
    st.position.set(Math.cos(ang) * rad, 0.09, Math.sin(ang) * rad);
    st.scale.set(
      1.0 + Math.sin(i * 2.1) * 0.25,
      0.65 + Math.cos(i * 4.3) * 0.18,
      0.95 + Math.cos(i * 1.9) * 0.22,
    );
    st.rotation.set(i * 0.7, ang + i * 0.4, i * 0.3);
    st.castShadow = true;
    st.receiveShadow = true;
    fireGroup.add(st);
  }

  // Crossed Charred Logs
  const logGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.058, 0.78, 8));
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + 0.3;
    const log = new THREE.Mesh(logGeo, charredLogMat);
    log.position.set(Math.cos(ang) * 0.14, 0.18, Math.sin(ang) * 0.14);
    log.rotation.order = 'YXZ';
    log.rotation.y = ang;
    log.rotation.z = 0.76;
    log.castShadow = true;
    fireGroup.add(log);
  }

  // Animated Custom-Shader Glowing Flame Mesh (3 intersecting flame tongues)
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
          float widthAtY = mix(0.46, 0.04, pow(vUv.y, 0.85));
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

  const flamePlaneGeo = trackGeo(new THREE.PlaneGeometry(0.68, 0.92, 6, 12));
  flamePlaneGeo.translate(0, 0.46, 0);

  const flameGroup = new THREE.Group();
  flameGroup.position.set(0, 0.12, 0);
  for (let i = 0; i < 3; i++) {
    const fMesh = new THREE.Mesh(flamePlaneGeo, flameMat);
    fMesh.rotation.y = (i / 3) * Math.PI;
    fMesh.renderOrder = 5;
    flameGroup.add(fMesh);
  }
  fireGroup.add(flameGroup);

  // Flickering Warm Campfire PointLight
  const fireLight = new THREE.PointLight(0xff7824, 0, 16, 1.55);
  fireLight.position.set(0, 0.75, 0);
  fireGroup.add(fireLight);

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

  return {
    vehicleGroup,
    worldGroup,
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
    ) => {
      const target = campActive ? 1 : 0;
      const rate = campActive ? 0.78 : 1.15;
      if (deployProgress < target) {
        deployProgress = Math.min(target, deployProgress + rate * dt);
      } else if (deployProgress > target) {
        deployProgress = Math.max(target, deployProgress - rate * dt);
      }

      const visible = deployProgress > 0.002;
      vehicleGroup.visible = visible;
      worldGroup.visible = visible;
      if (!visible) {
        lanternLight.intensity = 0;
        fireLight.intensity = 0;
        return;
      }

      const p = easeOutCubic(deployProgress);

      // 1. Rooftop tent opening & glowing windows
      const tentScale = THREE.MathUtils.clamp(deployProgress * 3.5, 0.001, 1);
      tentRoot.scale.set(tentScale, tentScale, tentScale);
      const tentOpen = easeOutCubic(THREE.MathUtils.clamp((deployProgress - 0.1) / 0.85, 0, 1));
      lidPivot.rotation.x = -tentOpen * 0.56;
      canvasPivot.scale.y = Math.max(0.001, tentOpen);
      windowGlowMat.emissiveIntensity = tentOpen * 1.75;

      // Keep struts upright inside opening tent
      const strutTilt = 0.35 - tentOpen * 0.18;
      for (let i = 0; i < struts.length; i++) {
        struts[i].rotation.x = strutTilt;
      }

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
      for (let i = 0; i < legs.length; i++) {
        legs[i].scale.set(1, Math.max(0.02, legT), 1);
      }

      const lanternT = easeOutCubic(THREE.MathUtils.clamp((deployProgress - 0.48) / 0.52, 0, 1));
      lanternPivot.visible = lanternT > 0.02;
      lanternPivot.scale.setScalar(Math.max(0.01, lanternT));
      lanternPivot.rotation.z = Math.sin(time * 1.6) * 0.065;
      lanternPivot.rotation.x = Math.cos(time * 1.25) * 0.045;
      lanternGlassMat.emissiveIntensity = lanternT * 2.6;
      lanternLight.intensity = lanternT * (3.2 + Math.sin(time * 3.1) * 0.15);

      // 3. Ground Stone-Ring Campfire beside Bronco on awning side (+X right vector)
      const cosY = Math.cos(broncoYaw);
      const sinY = Math.sin(broncoYaw);
      // Right vector of Bronco is (+cosY, 0, -sinY); Forward vector is (-sinY, 0, -cosY)
      const fireOffsetRight = 4.25;
      const fireOffsetFwd = 0.45;
      const fireX = broncoPos.x + cosY * fireOffsetRight - sinY * fireOffsetFwd;
      const fireZ = broncoPos.z - sinY * fireOffsetRight - cosY * fireOffsetFwd;

      const localMorph = getLocalBiomeFactor(
        fireX,
        fireZ,
        broncoPos.x,
        biomeProgress,
        waveRadius,
        waveDirection,
      );
      const fireGroundY = getTerrainHeight(fireX, fireZ, travelZ, localMorph);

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
      fireLight.position.x = Math.sin(time * 8.4) * 0.06;
      fireLight.position.z = Math.cos(time * 9.1) * 0.06;
      fireLight.position.y = 0.72 + Math.sin(time * 13.0) * 0.04;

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
