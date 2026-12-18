import * as THREE from 'three';
import { getTrailCenterX } from './terrain';

export interface ProceduralTexturePack {
  desertColor: THREE.CanvasTexture;
  desertBump: THREE.CanvasTexture;
  forestColor: THREE.CanvasTexture;
  forestBump: THREE.CanvasTexture;
  snowAlbedo: THREE.CanvasTexture;
  snowBump: THREE.CanvasTexture;
  paintFlakeBump: THREE.CanvasTexture;
  paintFlakeNormal: THREE.CanvasTexture;
  tireTreadBump: THREE.CanvasTexture;
  tireTreadAtBump: THREE.CanvasTexture;
  tireSidewallBump: THREE.CanvasTexture;
  tireSidewallAtBump: THREE.CanvasTexture;
  tireSidewallMtMap: THREE.CanvasTexture;
  tireSidewallAtMap: THREE.CanvasTexture;
  grilleBadge: THREE.CanvasTexture;
  dashScreen: THREE.CanvasTexture;
  licensePlate: THREE.CanvasTexture;
  broncoLicensePlate: THREE.CanvasTexture;
  dadaoLicensePlate: THREE.CanvasTexture;
  updateLicensePlate: (text: string) => void;
  updateVehicleLicensePlate: (vehicle: 'bronco' | 'dadao', text: string) => void;
  contactShadow: THREE.CanvasTexture;
  particleSprite: THREE.CanvasTexture;
  updateDashScreen: (
    travelZ: number,
    lateralOffset: number,
    pitchDeg: number,
    rollDeg: number,
    biomeProgress: number,
    goatShortLabel: string,
    speedKmh: number,
    snowFactor?: number,
  ) => void;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTexturePack {
  const aniso = Math.max(1, Math.min(maxAnisotropy, 16));

  // 1. Desert rippled sand albedo + bump (512x512 seamless) via direct ImageData writes
  const [dcCanvas, dcCtx] = makeCanvas(512, 512);
  const [dbCanvas, dbCtx] = makeCanvas(512, 512);
  {
    const rand = seededRand(1042);
    const dcImg = dcCtx.createImageData(512, 512);
    const dbImg = dbCtx.createImageData(512, 512);
    const dcData = dcImg.data;
    const dbData = dbImg.data;

    // Precompute X-axis periodic lookup terms once (256 pairs instead of 131,072 trig evals)
    const twoPiOver512 = (Math.PI * 2) / 512;
    const sinNx2 = new Float32Array(256);
    const cosNx3 = new Float32Array(256);
    const nx6 = new Float32Array(256);
    for (let xi = 0; xi < 256; xi++) {
      const nx = (xi * 2) * twoPiOver512;
      sinNx2[xi] = Math.sin(nx * 2) * 1.4;
      cosNx3[xi] = Math.cos(nx * 3) * 0.8;
      nx6[xi] = nx * 6;
    }

    // Wind-carved sand ripples (periodic in Y and X for seamless tiling)
    for (let y = 0; y < 512; y++) {
      const ny = y * twoPiOver512;
      const ny14 = ny * 14;
      const ny28 = ny * 28;
      const ny4 = ny * 4;
      let idx = y * 512 * 4;

      for (let xi = 0; xi < 256; xi++) {
        const ripple =
          Math.sin(ny14 + sinNx2[xi]) * 0.55 +
          Math.sin(ny28 - cosNx3[xi]) * 0.25 +
          Math.sin(nx6[xi] + ny4) * 0.2;
        const grain = (rand() - 0.5) * 0.18;
        const v = ripple * 0.5 + 0.5 + grain;

        // Uint8ClampedArray clamps to [0, 255] automatically
        const r = Math.round(184 + v * 46);
        const g = Math.round(122 + v * 38);
        const b = Math.round(74 + v * 26);
        const bump = Math.round(80 + v * 125);

        // Write 2x1 horizontal pixel pair (matches original fillRect(x, y, 2, 1))
        dcData[idx] = r;
        dcData[idx + 1] = g;
        dcData[idx + 2] = b;
        dcData[idx + 3] = 255;
        dcData[idx + 4] = r;
        dcData[idx + 5] = g;
        dcData[idx + 6] = b;
        dcData[idx + 7] = 255;

        dbData[idx] = bump;
        dbData[idx + 1] = bump;
        dbData[idx + 2] = bump;
        dbData[idx + 3] = 255;
        dbData[idx + 4] = bump;
        dbData[idx + 5] = bump;
        dbData[idx + 6] = bump;
        dbData[idx + 7] = 255;

        idx += 8;
      }
    }

    dcCtx.putImageData(dcImg, 0, 0);
    dbCtx.putImageData(dbImg, 0, 0);

    // Fine mineral pebbles (batched into 3 single fill calls instead of 1,300)
    const pebbleCount = 650;
    const pebbleCoords = new Float32Array(pebbleCount * 3);
    const pebbleWarm = new Uint8Array(pebbleCount);
    for (let i = 0; i < pebbleCount; i++) {
      const i3 = i * 3;
      pebbleCoords[i3] = rand() * 512;
      pebbleCoords[i3 + 1] = rand() * 512;
      pebbleCoords[i3 + 2] = 0.8 + rand() * 2.2;
      pebbleWarm[i] = rand() > 0.4 ? 1 : 0;
    }

    dcCtx.fillStyle = 'rgba(148, 86, 48, 0.42)';
    dcCtx.beginPath();
    for (let i = 0; i < pebbleCount; i++) {
      if (pebbleWarm[i] === 0) continue;
      const i3 = i * 3;
      const px = pebbleCoords[i3];
      const py = pebbleCoords[i3 + 1];
      const pr = pebbleCoords[i3 + 2];
      dcCtx.moveTo(px + pr, py);
      dcCtx.arc(px, py, pr, 0, Math.PI * 2);
    }
    dcCtx.fill();

    dcCtx.fillStyle = 'rgba(232, 198, 152, 0.35)';
    dcCtx.beginPath();
    for (let i = 0; i < pebbleCount; i++) {
      if (pebbleWarm[i] === 1) continue;
      const i3 = i * 3;
      const px = pebbleCoords[i3];
      const py = pebbleCoords[i3 + 1];
      const pr = pebbleCoords[i3 + 2];
      dcCtx.moveTo(px + pr, py);
      dcCtx.arc(px, py, pr, 0, Math.PI * 2);
    }
    dcCtx.fill();

    dbCtx.fillStyle = 'rgba(235, 235, 235, 0.5)';
    dbCtx.beginPath();
    for (let i = 0; i < pebbleCount; i++) {
      const i3 = i * 3;
      const px = pebbleCoords[i3];
      const py = pebbleCoords[i3 + 1];
      const pr = pebbleCoords[i3 + 2];
      dbCtx.moveTo(px + pr, py);
      dbCtx.arc(px, py, pr, 0, Math.PI * 2);
    }
    dbCtx.fill();
  }

  const desertColor = new THREE.CanvasTexture(dcCanvas);
  desertColor.colorSpace = THREE.SRGBColorSpace;
  desertColor.wrapS = desertColor.wrapT = THREE.RepeatWrapping;
  desertColor.anisotropy = aniso;

  const desertBump = new THREE.CanvasTexture(dbCanvas);
  desertBump.wrapS = desertBump.wrapT = THREE.RepeatWrapping;
  desertBump.anisotropy = aniso;

  // 2. Forest mossy loam & pine needle floor albedo + bump (512x512)
  const [fcCanvas, fcCtx] = makeCanvas(512, 512);
  const [fbCanvas, fbCtx] = makeCanvas(512, 512);
  {
    const rand = seededRand(8821);
    fcCtx.fillStyle = '#364d33';
    fcCtx.fillRect(0, 0, 512, 512);
    fbCtx.fillStyle = '#767676';
    fbCtx.fillRect(0, 0, 512, 512);

    // Pre-rendered radial gradient stamps eliminate 570+ per-patch gradient allocations
    const makeRadialStamp = (inner: string, outer: string): HTMLCanvasElement => {
      const [sc, sctx] = makeCanvas(64, 64);
      const g = sctx.createRadialGradient(32, 32, 2, 32, 32, 32);
      g.addColorStop(0, inner);
      g.addColorStop(1, outer);
      sctx.fillStyle = g;
      sctx.fillRect(0, 0, 64, 64);
      return sc;
    };
    const soilColorStamp = makeRadialStamp('rgba(72, 54, 38, 0.45)', 'rgba(72, 54, 38, 0)');
    const mossBumpStamp = makeRadialStamp('rgba(170,170,170,0.35)', 'rgba(128,128,128,0)');
    const soilBumpStamp = makeRadialStamp('rgba(95,95,95,0.35)', 'rgba(128,128,128,0)');

    // Moss & rich soil patches
    for (let i = 0; i < 420; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const rad = 14 + rand() * 44;
      const dia = rad * 2;
      const isMoss = rand() > 0.36;
      if (isMoss) {
        const gVal = 78 + Math.floor(rand() * 38);
        const grad = fcCtx.createRadialGradient(x, y, 2, x, y, rad);
        grad.addColorStop(0, `rgba(${46 + Math.floor(rand() * 18)}, ${gVal}, ${40 + Math.floor(rand() * 16)}, 0.42)`);
        grad.addColorStop(1, 'rgba(46, 80, 42, 0)');
        fcCtx.fillStyle = grad;
        fcCtx.fillRect(x - rad, y - rad, dia, dia);
      } else {
        fcCtx.drawImage(soilColorStamp, x - rad, y - rad, dia, dia);
      }

      fbCtx.drawImage(isMoss ? mossBumpStamp : soilBumpStamp, x - rad, y - rad, dia, dia);
    }

    // Scattered pine needles & clover flecks (batched into 3 stroke calls instead of 3,200)
    const needleCount = 1600;
    const needleSegs = new Float32Array(needleCount * 4);
    const needleBrown = new Uint8Array(needleCount);
    for (let i = 0; i < needleCount; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const len = 4 + rand() * 10;
      const ang = rand() * Math.PI * 2;
      const i4 = i * 4;
      needleSegs[i4] = x;
      needleSegs[i4 + 1] = y;
      needleSegs[i4 + 2] = x + Math.cos(ang) * len;
      needleSegs[i4 + 3] = y + Math.sin(ang) * len;
      needleBrown[i] = rand() > 0.55 ? 1 : 0;
    }

    fcCtx.lineWidth = 1.2;
    fcCtx.strokeStyle = 'rgba(105, 76, 46, 0.48)';
    fcCtx.beginPath();
    for (let i = 0; i < needleCount; i++) {
      if (needleBrown[i] === 0) continue;
      const i4 = i * 4;
      fcCtx.moveTo(needleSegs[i4], needleSegs[i4 + 1]);
      fcCtx.lineTo(needleSegs[i4 + 2], needleSegs[i4 + 3]);
    }
    fcCtx.stroke();

    fcCtx.strokeStyle = 'rgba(92, 134, 68, 0.42)';
    fcCtx.beginPath();
    for (let i = 0; i < needleCount; i++) {
      if (needleBrown[i] === 1) continue;
      const i4 = i * 4;
      fcCtx.moveTo(needleSegs[i4], needleSegs[i4 + 1]);
      fcCtx.lineTo(needleSegs[i4 + 2], needleSegs[i4 + 3]);
    }
    fcCtx.stroke();

    fbCtx.strokeStyle = 'rgba(215, 215, 215, 0.35)';
    fbCtx.lineWidth = 1.1;
    fbCtx.beginPath();
    for (let i = 0; i < needleCount; i++) {
      const i4 = i * 4;
      fbCtx.moveTo(needleSegs[i4], needleSegs[i4 + 1]);
      fbCtx.lineTo(needleSegs[i4 + 2], needleSegs[i4 + 3]);
    }
    fbCtx.stroke();
  }

  const forestColor = new THREE.CanvasTexture(fcCanvas);
  forestColor.colorSpace = THREE.SRGBColorSpace;
  forestColor.wrapS = forestColor.wrapT = THREE.RepeatWrapping;
  forestColor.anisotropy = aniso;

  const forestBump = new THREE.CanvasTexture(fbCanvas);
  forestBump.wrapS = forestBump.wrapT = THREE.RepeatWrapping;
  forestBump.anisotropy = aniso;

  // 2a. Alpine Wind-Packed Snow Albedo + Crystalline Micro-Sparkle Bump (512x512 seamless)
  const [saCanvas, saCtx] = makeCanvas(512, 512);
  const [sbCanvas, sbCtx] = makeCanvas(512, 512);
  {
    const rand = seededRand(6197);
    const saImg = saCtx.createImageData(512, 512);
    const sbImg = sbCtx.createImageData(512, 512);
    const saData = saImg.data;
    const sbData = sbImg.data;

    const twoPiOver512 = (Math.PI * 2) / 512;
    const sinNx2 = new Float32Array(512);
    const cosNx3 = new Float32Array(512);
    const sinNx5 = new Float32Array(512);
    const nx4 = new Float32Array(512);
    for (let x = 0; x < 512; x++) {
      const nx = x * twoPiOver512;
      sinNx2[x] = Math.sin(nx * 2) * 1.15;
      cosNx3[x] = Math.cos(nx * 3 + 0.6) * 0.72;
      sinNx5[x] = Math.sin(nx * 5 - 0.4) * 0.35;
      nx4[x] = nx * 4;
    }

    for (let y = 0; y < 512; y++) {
      const ny = y * twoPiOver512;
      const ny7 = ny * 7;
      const ny15 = ny * 15;
      const ny3 = ny * 3;
      let idx = y * 512 * 4;

      for (let x = 0; x < 512; x++) {
        // Wind-packed sastrugi snow ripples (seamless periodic in X & Y)
        const drift =
          Math.sin(ny7 + sinNx2[x]) * 0.52 +
          Math.sin(ny15 - cosNx3[x]) * 0.22 +
          Math.cos(nx4[x] + ny3 + sinNx5[x]) * 0.26;
        const fineGrain = (rand() - 0.5) * 0.11;
        const v = Math.max(0, Math.min(1, drift * 0.5 + 0.5 + fineGrain));

        // Subtle cool glacier-blue shadows in drift troughs -> crisp alpine white crests
        const sparkleRoll = rand();
        const isGlint = sparkleRoll > 0.968;
        const isIcePit = sparkleRoll < 0.018;
        const glintLift = isGlint ? 12 : 0;

        saData[idx] = Math.round(202 + v * 42 + glintLift);
        saData[idx + 1] = Math.round(216 + v * 32 + glintLift);
        saData[idx + 2] = Math.round(234 + v * 19 + glintLift * 0.5);
        saData[idx + 3] = 255;

        // Smooth wind-packed snow height + crisp crystalline ice micro-sparkle facets
        let bumpVal = Math.round(94 + v * 102);
        if (isGlint) {
          bumpVal = Math.round(230 + rand() * 25);
        } else if (isIcePit) {
          bumpVal = Math.round(46 + rand() * 26);
        }
        sbData[idx] = bumpVal;
        sbData[idx + 1] = bumpVal;
        sbData[idx + 2] = bumpVal;
        sbData[idx + 3] = 255;

        idx += 4;
      }
    }

    saCtx.putImageData(saImg, 0, 0);
    sbCtx.putImageData(sbImg, 0, 0);
  }

  const snowAlbedo = new THREE.CanvasTexture(saCanvas);
  snowAlbedo.colorSpace = THREE.SRGBColorSpace;
  snowAlbedo.wrapS = snowAlbedo.wrapT = THREE.RepeatWrapping;
  snowAlbedo.anisotropy = aniso;

  const snowBump = new THREE.CanvasTexture(sbCanvas);
  snowBump.wrapS = snowBump.wrapT = THREE.RepeatWrapping;
  snowBump.anisotropy = aniso;

  // 2b. Automotive Metallic Micro-Flake Roughness Map (128x128 seamless)
  // Values in [198..255] modulate base paint roughness for crisp metallic micro-sparkle
  const [pfCanvas, pfCtx] = makeCanvas(128, 128);
  {
    const rand = seededRand(4207);
    const img = pfCtx.createImageData(128, 128);
    const data = img.data;
    for (let i = 0; i < 128 * 128; i++) {
      // Bright metallic flake glints have slightly lower roughness (198..224), base binder 232..255
      const isSparkle = rand() > 0.76;
      const v = isSparkle ? Math.round(198 + rand() * 26) : Math.round(232 + rand() * 23);
      const idx = i * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
    pfCtx.putImageData(img, 0, 0);
  }
  const paintFlakeBump = new THREE.CanvasTexture(pfCanvas);
  paintFlakeBump.wrapS = paintFlakeBump.wrapT = THREE.RepeatWrapping;
  paintFlakeBump.repeat.set(22, 22);
  paintFlakeBump.anisotropy = Math.min(aniso, 4);

  // 2c. Seamless Tileable Metallic Micro-Flake Tangent-Space Normal Map (256x256)
  // Deterministic 1x1 + 2x2 crystal facets wrapped modulo the tile edges; R/G offset <= ±18
  const [pfnCanvas, pfnCtx] = makeCanvas(256, 256);
  {
    const rand = seededRand(9157);
    const size = 256;
    const img = pfnCtx.createImageData(size, size);
    const data = img.data;
    const wrap = (v: number) => ((v % size) + size) % size;

    const writeFacet = (x: number, y: number, dx: number, dy: number) => {
      const cx = Math.max(-18, Math.min(18, Math.round(dx)));
      const cy = Math.max(-18, Math.min(18, Math.round(dy)));
      const nx = cx / 127.5;
      const ny = cy / 127.5;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const idx = (wrap(y) * size + wrap(x)) * 4;
      data[idx] = 128 + cx;
      data[idx + 1] = 128 + cy;
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    };

    // Fine 1x1 base micro-grain with sparse stronger metallic glints
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const isGlint = rand() > 0.93;
        const mag = isGlint ? 8 + rand() * 8 : 1 + rand() * 3.5;
        const ang = rand() * Math.PI * 2;
        writeFacet(x, y, Math.cos(ang) * mag, Math.sin(ang) * mag);
      }
    }

    // Coherent 2x2 micro-crystal facets placed with periodic wrap-around
    const facet2x2Count = 2600;
    for (let i = 0; i < facet2x2Count; i++) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      const strong = rand() > 0.78;
      const mag = strong ? 10 + rand() * 6 : 3.5 + rand() * 5;
      const ang = rand() * Math.PI * 2;
      const dx = Math.cos(ang) * mag;
      const dy = Math.sin(ang) * mag;
      writeFacet(x, y, dx, dy);
      writeFacet(x + 1, y, dx, dy);
      writeFacet(x, y + 1, dx, dy);
      writeFacet(x + 1, y + 1, dx, dy);
    }

    pfnCtx.putImageData(img, 0, 0);
  }
  const paintFlakeNormal = new THREE.CanvasTexture(pfnCanvas);
  paintFlakeNormal.colorSpace = THREE.NoColorSpace;
  paintFlakeNormal.wrapS = paintFlakeNormal.wrapT = THREE.RepeatWrapping;
  paintFlakeNormal.repeat.set(18, 18);
  paintFlakeNormal.anisotropy = Math.min(aniso, 4);

  // 3. Aggressive Mud-Terrain Tire Tread Bump Map (256x512)
  const [ttCanvas, ttCtx] = makeCanvas(256, 512);
  {
    ttCtx.fillStyle = '#242424';
    ttCtx.fillRect(0, 0, 256, 512);

    const rows = 16;
    const rowH = 512 / rows;
    ttCtx.fillStyle = '#e6e6e6';
    for (let i = 0; i < rows; i++) {
      const y = i * rowH;
      // Left outer chunky lug
      ttCtx.beginPath();
      ttCtx.roundRect(14, y + 4, 64, rowH * 0.62, 5);
      ttCtx.fill();

      // Center staggered lugs
      const offset = (i % 2) * 10;
      ttCtx.beginPath();
      ttCtx.roundRect(92, y + 3 + offset * 0.4, 72, rowH * 0.58, 5);
      ttCtx.fill();

      // Right outer chunky lug (staggered half-step)
      ttCtx.beginPath();
      ttCtx.roundRect(178, ((y + rowH * 0.5) % 512) + 4, 64, rowH * 0.62, 5);
      ttCtx.fill();
    }

    // Subtle siping grooves inside lugs
    ttCtx.strokeStyle = '#606060';
    ttCtx.lineWidth = 2;
    for (let i = 0; i < rows; i++) {
      const y = i * rowH + rowH * 0.35;
      ttCtx.beginPath();
      ttCtx.moveTo(22, y);
      ttCtx.lineTo(70, y + 4);
      ttCtx.moveTo(100, y + 2);
      ttCtx.lineTo(156, y - 2);
      ttCtx.stroke();
    }
  }
  const tireTreadBump = new THREE.CanvasTexture(ttCanvas);
  tireTreadBump.wrapS = tireTreadBump.wrapT = THREE.RepeatWrapping;
  tireTreadBump.repeat.set(1, 2);
  tireTreadBump.anisotropy = aniso;

  // 3a. All-Terrain A/T Tire Tread Bump Map (256x512, seamless in Y)
  // 5 staggered ribs: dense zigzag intermediate blocks, chevron-cut center rib, half-step shoulders
  const [ttaCanvas, ttaCtx] = makeCanvas(256, 512);
  {
    const blockColor = '#dcdcdc';
    const sipeColor = '#565656';
    ttaCtx.fillStyle = '#222222';
    ttaCtx.fillRect(0, 0, 256, 512);

    const forWrappedY = (y: number, span: number, fn: (yy: number) => void) => {
      fn(y);
      if (y + span > 512) fn(y - 512);
      if (y < 0) fn(y + 512);
    };

    // Outer shoulder ribs: staggered blocks with fine angled drainage sipes
    const shoulderRibs = [
      { x: 8, phase: 4 },
      { x: 206, phase: 20 },
    ];
    for (const rib of shoulderRibs) {
      for (let i = 0; i < 16; i++) {
        const y = i * 32 + rib.phase;
        forWrappedY(y, 24, (yy) => {
          ttaCtx.fillStyle = blockColor;
          ttaCtx.beginPath();
          ttaCtx.roundRect(rib.x, yy, 42, 24, 3);
          ttaCtx.fill();

          ttaCtx.strokeStyle = sipeColor;
          ttaCtx.lineWidth = 2;
          ttaCtx.beginPath();
          for (const sx of [11, 21, 31]) {
            ttaCtx.moveTo(rib.x + sx + 2, yy + 4);
            ttaCtx.lineTo(rib.x + sx - 2, yy + 20);
          }
          ttaCtx.stroke();
        });
      }
    }

    // Intermediate ribs: dense zigzag parallelogram blocks, staggered half-step left/right
    const midRibs = [
      { x: 55, phase: 2 },
      { x: 157, phase: 10 },
    ];
    for (const rib of midRibs) {
      for (let i = 0; i < 32; i++) {
        const y = i * 16 + rib.phase;
        const slant = i % 2 === 0 ? 2 : -2;
        forWrappedY(y, 12, (yy) => {
          ttaCtx.fillStyle = blockColor;
          ttaCtx.beginPath();
          ttaCtx.moveTo(rib.x + slant + 4, yy);
          ttaCtx.lineTo(rib.x + 44 + slant - 4, yy);
          ttaCtx.lineTo(rib.x + 44 - slant - 4, yy + 12);
          ttaCtx.lineTo(rib.x - slant + 4, yy + 12);
          ttaCtx.closePath();
          ttaCtx.fill();

          ttaCtx.strokeStyle = sipeColor;
          ttaCtx.lineWidth = 1.5;
          ttaCtx.beginPath();
          ttaCtx.moveTo(rib.x + 15, yy + 1.5);
          ttaCtx.lineTo(rib.x + 15, yy + 10.5);
          ttaCtx.moveTo(rib.x + 29, yy + 1.5);
          ttaCtx.lineTo(rib.x + 29, yy + 10.5);
          ttaCtx.stroke();
        });
      }
    }

    // Center rib: continuous chevron-cut blocks with dense circumferential sipes
    ttaCtx.fillStyle = '#e0e0e0';
    ttaCtx.fillRect(104, 0, 48, 512);
    ttaCtx.strokeStyle = '#484848';
    ttaCtx.lineWidth = 2.5;
    for (let i = 0; i < 32; i++) {
      const y = 8 + i * 16;
      ttaCtx.beginPath();
      ttaCtx.moveTo(105, y);
      ttaCtx.lineTo(128, y + 5);
      ttaCtx.lineTo(151, y);
      ttaCtx.stroke();
    }
    ttaCtx.strokeStyle = '#646464';
    ttaCtx.lineWidth = 1.5;
    for (let i = 0; i < 32; i++) {
      const y = i * 16 + 15;
      forWrappedY(y, 8, (yy) => {
        ttaCtx.beginPath();
        ttaCtx.moveTo(116, yy);
        ttaCtx.lineTo(116, yy + 8);
        ttaCtx.moveTo(128, yy);
        ttaCtx.lineTo(128, yy + 8);
        ttaCtx.moveTo(140, yy);
        ttaCtx.lineTo(140, yy + 8);
        ttaCtx.stroke();
      });
    }
  }
  const tireTreadAtBump = new THREE.CanvasTexture(ttaCanvas);
  tireTreadAtBump.wrapS = tireTreadAtBump.wrapT = THREE.RepeatWrapping;
  tireTreadAtBump.repeat.set(1, 2);
  tireTreadAtBump.anisotropy = aniso;

  // 3b. Off-Road Tire Sidewall Armor & Lettering Bump Map (512x512)
  const [swCanvas, swCtx] = makeCanvas(512, 512);
  {
    swCtx.fillStyle = '#404040';
    swCtx.fillRect(0, 0, 512, 512);
    swCtx.save();
    swCtx.translate(256, 256);

    // Concentric molded sidewall bead ribs
    swCtx.strokeStyle = '#787878';
    swCtx.lineWidth = 4;
    swCtx.beginPath();
    swCtx.arc(0, 0, 162, 0, Math.PI * 2);
    swCtx.stroke();
    swCtx.beginPath();
    swCtx.arc(0, 0, 198, 0, Math.PI * 2);
    swCtx.stroke();

    // Aggressive radial sidewall armor blocks around outer rim shoulder
    const blockCount = 24;
    for (let i = 0; i < blockCount; i++) {
      swCtx.save();
      swCtx.rotate((i / blockCount) * Math.PI * 2);
      swCtx.fillStyle = '#c8c8c8';
      swCtx.beginPath();
      swCtx.roundRect(-11, -244, 22, 34, 4);
      swCtx.fill();
      swCtx.fillStyle = '#909090';
      swCtx.fillRect(-5, -206, 10, 12);
      swCtx.restore();
    }

    // Subtle radial tire lettering marks (mid-sidewall band, fully visible on both RingGeometries)
    swCtx.fillStyle = '#b4b4b4';
    swCtx.font = '700 20px "Barlow Condensed", "Arial Narrow", sans-serif';
    swCtx.textAlign = 'center';
    swCtx.textBaseline = 'middle';
    const label = 'OUTLAND M/T  35X12.50R17  ';
    for (let rep = 0; rep < 2; rep++) {
      for (let c = 0; c < label.length; c++) {
        const ang = rep * Math.PI + (c / label.length) * Math.PI * 0.85 - Math.PI * 0.42;
        swCtx.save();
        swCtx.rotate(ang);
        swCtx.fillText(label[c], 0, -205);
        swCtx.restore();
      }
    }
    swCtx.restore();
  }
  const tireSidewallBump = new THREE.CanvasTexture(swCanvas);
  tireSidewallBump.anisotropy = aniso;

  // 3c. All-Terrain A/T Tire Sidewall Lettering & Refined Shoulder Scuff Ribs Bump Map (512x512)
  const [swaCanvas, swaCtx] = makeCanvas(512, 512);
  {
    swaCtx.fillStyle = '#404040';
    swaCtx.fillRect(0, 0, 512, 512);
    swaCtx.save();
    swaCtx.translate(256, 256);

    // Concentric molded sidewall bead ribs (same radial UV layout as the M/T sidewall)
    swaCtx.strokeStyle = '#787878';
    swaCtx.lineWidth = 4;
    swaCtx.beginPath();
    swaCtx.arc(0, 0, 162, 0, Math.PI * 2);
    swaCtx.stroke();
    swaCtx.beginPath();
    swaCtx.arc(0, 0, 198, 0, Math.PI * 2);
    swaCtx.stroke();

    // Refined outer shoulder scuff ribs: 48 fine ribs with alternating lengths
    const scuffCount = 48;
    for (let i = 0; i < scuffCount; i++) {
      swaCtx.save();
      swaCtx.rotate((i / scuffCount) * Math.PI * 2);
      const isLong = i % 2 === 0;
      swaCtx.fillStyle = isLong ? '#bcbcbc' : '#9e9e9e';
      swaCtx.beginPath();
      swaCtx.roundRect(-4, -246, 8, isLong ? 24 : 17, 2.5);
      swaCtx.fill();
      swaCtx.restore();
    }

    // Subtle shoulder guard ring separating lettering from outer scuff ribs
    swaCtx.strokeStyle = '#6c6c6c';
    swaCtx.lineWidth = 2;
    swaCtx.beginPath();
    swaCtx.arc(0, 0, 224, 0, Math.PI * 2);
    swaCtx.stroke();

    // Crisp raised all-terrain sidewall lettering (mid-sidewall band, fully visible on both RingGeometries)
    swaCtx.fillStyle = '#d0d0d0';
    swaCtx.font = '700 22px "Barlow Condensed", "Arial Narrow", sans-serif';
    swaCtx.textAlign = 'center';
    swaCtx.textBaseline = 'middle';
    const atLabel = 'ALL-TERRAIN A/T  285/70R17  ';
    for (let rep = 0; rep < 2; rep++) {
      for (let c = 0; c < atLabel.length; c++) {
        const ang = rep * Math.PI + (c / atLabel.length) * Math.PI * 0.85 - Math.PI * 0.42;
        swaCtx.save();
        swaCtx.rotate(ang);
        swaCtx.fillText(atLabel[c], 0, -205);
        swaCtx.restore();
      }
    }
    swaCtx.restore();
  }
  const tireSidewallAtBump = new THREE.CanvasTexture(swaCanvas);
  tireSidewallAtBump.anisotropy = aniso;

  // 3d. Off-road tire sidewall albedo maps (512x512, OWL/RWL muted off-white lettering
  // on deep charcoal rubber). Lettering sits at canvas radius 205px, inside the shared
  // visible RingGeometry UV annulus of both Bronco and Dadao A/T and M/T sidewalls.
  const buildSidewallColorCanvas = (label: string): HTMLCanvasElement => {
    const [canvas, ctx] = makeCanvas(512, 512);
    const baseGrad = ctx.createRadialGradient(256, 256, 150, 256, 256, 256);
    baseGrad.addColorStop(0, '#1a1c20');
    baseGrad.addColorStop(0.55, '#1c1e22');
    baseGrad.addColorStop(1, '#17191d');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, 512, 512);
    ctx.save();
    ctx.translate(256, 256);

    // Subtle concentric molded rubber ribs
    for (let i = 0; i < 10; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 168 + i * 9, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 176, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.38)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 236, 0, Math.PI * 2);
    ctx.stroke();

    // Restrained OWL/RWL off-white raised lettering with a thin dark outline for crispness
    ctx.font = '700 24px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let rep = 0; rep < 2; rep++) {
      for (let c = 0; c < label.length; c++) {
        const ang = rep * Math.PI + (c / label.length) * Math.PI * 0.85 - Math.PI * 0.42;
        ctx.save();
        ctx.rotate(ang);
        ctx.strokeStyle = 'rgba(9, 11, 14, 0.62)';
        ctx.lineWidth = 3;
        ctx.strokeText(label[c], 0, -205);
        ctx.fillStyle = '#bfc5cc';
        ctx.fillText(label[c], 0, -205);
        ctx.restore();
      }
    }
    ctx.restore();
    return canvas;
  };
  const tireSidewallMtMap = new THREE.CanvasTexture(
    buildSidewallColorCanvas('OUTLAND M/T  35X12.50R17  '),
  );
  tireSidewallMtMap.colorSpace = THREE.SRGBColorSpace;
  tireSidewallMtMap.anisotropy = aniso;
  const tireSidewallAtMap = new THREE.CanvasTexture(
    buildSidewallColorCanvas('ALL-TERRAIN A/T  285/70R17  '),
  );
  tireSidewallAtMap.colorSpace = THREE.SRGBColorSpace;
  tireSidewallAtMap.anisotropy = aniso;

  // 4. Bronco Front Grille Textured Badge (512x128) with crisp honeycomb cells & raised white lettering
  const [gbCanvas, gbCtx] = makeCanvas(512, 128);
  {
    gbCtx.fillStyle = '#141619';
    gbCtx.fillRect(0, 0, 512, 128);

    // Sculpted perforated dark metallic grille cells with top-edge highlight (2 batched style passes)
    gbCtx.fillStyle = '#25292e';
    for (let gy = 8; gy < 120; gy += 12) {
      const ox = ((gy / 12) % 2) * 8;
      for (let gx = 6; gx < 506; gx += 16) {
        gbCtx.fillRect(gx + ox, gy, 11, 8);
      }
    }
    gbCtx.fillStyle = '#090a0c';
    for (let gy = 8; gy < 120; gy += 12) {
      const ox = ((gy / 12) % 2) * 8;
      for (let gx = 6; gx < 506; gx += 16) {
        gbCtx.fillRect(gx + ox + 1, gy + 1, 9, 6);
      }
    }

    // Horizontal dark trim ribs behind lettering
    gbCtx.fillStyle = 'rgba(30, 34, 39, 0.88)';
    gbCtx.fillRect(28, 36, 456, 56);

    // Bold clean "BRONCO" lettering with subtle drop shadow for 3D relief
    gbCtx.font = '700 54px "Barlow Condensed", "Arial Narrow", sans-serif';
    gbCtx.textAlign = 'center';
    gbCtx.textBaseline = 'middle';
    const word = 'BRONCO';
    const startX = 110;
    const stepX = 58;
    for (let i = 0; i < word.length; i++) {
      gbCtx.fillStyle = '#070809';
      gbCtx.fillText(word[i], startX + i * stepX + 2, 68);
      gbCtx.fillStyle = '#f4f2ec';
      gbCtx.fillText(word[i], startX + i * stepX, 65);
    }
  }
  const grilleBadge = new THREE.CanvasTexture(gbCanvas);
  grilleBadge.colorSpace = THREE.SRGBColorSpace;
  grilleBadge.anisotropy = aniso;

  // 4b. Live 12" Bronco Overland Infotainment Screen (512x256)
  const [dsCanvas, dsCtx] = makeCanvas(512, 256);
  const dashScreen = new THREE.CanvasTexture(dsCanvas);
  dashScreen.colorSpace = THREE.SRGBColorSpace;
  dashScreen.anisotropy = aniso;

  const updateDashScreen = (
    travelZ: number,
    lateralOffset: number,
    pitchDeg: number,
    rollDeg: number,
    biomeProgress: number,
    goatShortLabel: string,
    speedKmh: number,
    snowFactor = 0,
  ) => {
    const w = 512;
    const h = 256;
    const splitX = 212;

    // Base dark SYNC 4 cockpit panel
    dsCtx.fillStyle = '#0a0f14';
    dsCtx.fillRect(0, 0, w, h);

    // --- RIGHT PANEL: Live Scrolling Topo Map & Trail Line ---
    const mapX = splitX + 8;
    const mapY = 12;
    const mapW = w - mapX - 12;
    const mapH = h - 24;

    dsCtx.save();
    dsCtx.beginPath();
    dsCtx.roundRect(mapX, mapY, mapW, mapH, 10);
    dsCtx.clip();

    // Biome-reactive topo map background (desert umber <-> alpine forest slate <-> glacial snow indigo)
    const isSnowDash = snowFactor > 0.5;
    const baseBgR = 25 + (13 - 25) * biomeProgress;
    const baseBgG = 20 + (29 - 20) * biomeProgress;
    const baseBgB = 16 + (25 - 16) * biomeProgress;
    const bgR = Math.round(baseBgR + (14 - baseBgR) * snowFactor);
    const bgG = Math.round(baseBgG + (26 - baseBgG) * snowFactor);
    const bgB = Math.round(baseBgB + (40 - baseBgB) * snowFactor);
    dsCtx.fillStyle = `rgb(${bgR},${bgG},${bgB})`;
    dsCtx.fillRect(mapX, mapY, mapW, mapH);

    // Subtle map grid lines scrolling with travelZ
    const pxPerMeter = 5.4;
    const gridSpacingM = 10;
    const gridStepPx = gridSpacingM * pxPerMeter;
    const scrollOffsetPx = ((travelZ % gridSpacingM) + gridSpacingM) % gridSpacingM * pxPerMeter;

    dsCtx.strokeStyle = isSnowDash
      ? 'rgba(135, 206, 250, 0.13)'
      : biomeProgress < 0.5
        ? 'rgba(218, 162, 98, 0.10)'
        : 'rgba(110, 206, 162, 0.11)';
    dsCtx.lineWidth = 1;
    dsCtx.beginPath();
    for (let gx = mapX + 24; gx < mapX + mapW; gx += gridStepPx) {
      dsCtx.moveTo(gx, mapY);
      dsCtx.lineTo(gx, mapY + mapH);
    }
    for (let gy = mapY - gridStepPx + scrollOffsetPx; gy < mapY + mapH + gridStepPx; gy += gridStepPx) {
      dsCtx.moveTo(mapX, gy);
      dsCtx.lineTo(mapX + mapW, gy);
    }
    dsCtx.stroke();

    // Scrolling topographic contour bands anchored to worldZ
    const contourColor = isSnowDash
      ? 'rgba(148, 212, 248, 0.30)'
      : biomeProgress < 0.5
        ? 'rgba(226, 158, 86, 0.28)'
        : 'rgba(84, 194, 146, 0.30)';
    dsCtx.strokeStyle = contourColor;
    dsCtx.lineWidth = 1.4;
    const centerMapX = mapX + mapW * 0.5;
    const vehicleScreenY = mapY + mapH * 0.64;
    const baseWz = -travelZ;
    const baseTrailX = getTrailCenterX(baseWz);

    dsCtx.beginPath();
    for (let band = -2; band <= 2; band++) {
      if (band === 0) continue;
      for (let sy = mapY - 6; sy <= mapY + mapH + 6; sy += 10) {
        const dzMeters = (sy - vehicleScreenY) / pxPerMeter;
        const wzSample = baseWz + dzMeters;
        const ridgeX =
          band * 48 +
          Math.sin(wzSample * 0.055 + band * 1.7) * 26 +
          Math.cos(wzSample * 0.028 - band) * 16;
        const sx = centerMapX + ridgeX - lateralOffset * pxPerMeter * 0.35;
        if (sy === mapY - 6) dsCtx.moveTo(sx, sy);
        else dsCtx.lineTo(sx, sy);
      }
    }
    dsCtx.stroke();

    // Curving overland trail centerline (plotted relative to Bronco current X)
    dsCtx.strokeStyle = 'rgba(244, 162, 68, 0.24)';
    dsCtx.lineWidth = 10;
    dsCtx.lineCap = 'round';
    dsCtx.beginPath();
    for (let sy = mapY - 4; sy <= mapY + mapH + 4; sy += 6) {
      const dzMeters = (sy - vehicleScreenY) / pxPerMeter;
      const wzSample = baseWz + dzMeters;
      const tx = getTrailCenterX(wzSample) - baseTrailX;
      const sx = centerMapX + tx * pxPerMeter;
      if (sy === mapY - 4) dsCtx.moveTo(sx, sy);
      else dsCtx.lineTo(sx, sy);
    }
    dsCtx.stroke();

    dsCtx.strokeStyle = isSnowDash ? '#7dd3fc' : biomeProgress < 0.5 ? '#f0943c' : '#65d6a4';
    dsCtx.lineWidth = 3;
    dsCtx.stroke();

    // GPS Vehicle Chevron (reflects live lateral off-trail excursion!)
    const clampedLatPx = Math.max(-mapW * 0.42, Math.min(mapW * 0.42, lateralOffset * pxPerMeter));
    const chevX = centerMapX + clampedLatPx;
    const chevY = vehicleScreenY;

    // Soft GPS halo
    dsCtx.fillStyle = 'rgba(245, 158, 11, 0.26)';
    dsCtx.beginPath();
    dsCtx.arc(chevX, chevY, 13, 0, Math.PI * 2);
    dsCtx.fill();

    // Crisp upward GPS arrow
    dsCtx.fillStyle = '#fff5e0';
    dsCtx.strokeStyle = '#e88a3a';
    dsCtx.lineWidth = 2;
    dsCtx.beginPath();
    dsCtx.moveTo(chevX, chevY - 11);
    dsCtx.lineTo(chevX + 8.5, chevY + 8);
    dsCtx.lineTo(chevX, chevY + 3.5);
    dsCtx.lineTo(chevX - 8.5, chevY + 8);
    dsCtx.closePath();
    dsCtx.fill();
    dsCtx.stroke();

    // Top-right mini map label
    dsCtx.fillStyle = 'rgba(10, 15, 20, 0.78)';
    dsCtx.fillRect(mapX + 8, mapY + 8, 92, 22);
    dsCtx.fillStyle = '#cfd8dc';
    dsCtx.font = '700 12px "JetBrains Mono", monospace';
    dsCtx.textAlign = 'left';
    dsCtx.textBaseline = 'middle';
    dsCtx.fillText(
      isSnowDash ? 'TOPO · GLACIER' : biomeProgress < 0.5 ? 'TOPO · MOJAVE' : 'TOPO · ALPINE',
      mapX + 14,
      mapY + 19,
    );

    dsCtx.restore();

    // Map frame border
    dsCtx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    dsCtx.lineWidth = 1.5;
    dsCtx.beginPath();
    dsCtx.roundRect(mapX, mapY, mapW, mapH, 10);
    dsCtx.stroke();

    // --- LEFT PANEL: Artificial Horizon Inclinometer + G.O.A.T. Badge + Speed ---
    const leftX = 12;
    const leftY = 12;
    const leftW = splitX - 18;
    const leftH = h - 24;

    dsCtx.fillStyle = '#111920';
    dsCtx.beginPath();
    dsCtx.roundRect(leftX, leftY, leftW, leftH, 10);
    dsCtx.fill();
    dsCtx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    dsCtx.lineWidth = 1.5;
    dsCtx.stroke();

    // Top-left active G.O.A.T. Mode badge
    const badgeColor =
      goatShortLabel === 'BAJA'
        ? '#f59e0b'
        : goatShortLabel === 'MUD'
          ? '#b8834d'
          : goatShortLabel === 'ROCK'
            ? '#5eb89b'
            : '#e88a3a';
    dsCtx.fillStyle = 'rgba(255,255,255,0.06)';
    dsCtx.beginPath();
    dsCtx.roundRect(leftX + 10, leftY + 10, leftW - 20, 26, 6);
    dsCtx.fill();

    dsCtx.fillStyle = '#8fa0ab';
    dsCtx.font = '700 11px "Plus Jakarta Sans", sans-serif';
    dsCtx.textAlign = 'left';
    dsCtx.textBaseline = 'middle';
    dsCtx.fillText('G.O.A.T.', leftX + 18, leftY + 23);

    dsCtx.fillStyle = badgeColor;
    dsCtx.font = '700 14px "JetBrains Mono", monospace';
    dsCtx.textAlign = 'right';
    dsCtx.fillText(goatShortLabel, leftX + leftW - 18, leftY + 23);

    // Circular Pitch & Roll Artificial Horizon Inclinometer
    const cx = leftX + leftW * 0.5;
    const cy = leftY + 96;
    const rad = 46;

    dsCtx.save();
    dsCtx.beginPath();
    dsCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    dsCtx.clip();

    // Sky half
    dsCtx.fillStyle = '#1b3142';
    dsCtx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);

    // Rotated & pitch-shifted ground half
    dsCtx.translate(cx, cy);
    dsCtx.rotate((-rollDeg * Math.PI) / 180);
    const pitchPx = Math.max(-rad * 0.8, Math.min(rad * 0.8, pitchDeg * 1.9));
    dsCtx.fillStyle = isSnowDash ? '#476885' : biomeProgress < 0.5 ? '#754723' : '#264f38';
    dsCtx.fillRect(-rad * 1.6, pitchPx, rad * 3.2, rad * 2);

    // Crisp horizon line
    dsCtx.strokeStyle = '#f8e3b8';
    dsCtx.lineWidth = 2;
    dsCtx.beginPath();
    dsCtx.moveTo(-rad * 1.4, pitchPx);
    dsCtx.lineTo(rad * 1.4, pitchPx);
    dsCtx.stroke();

    // Pitch ladder ticks (batched into single stroke)
    dsCtx.strokeStyle = 'rgba(248, 227, 184, 0.45)';
    dsCtx.lineWidth = 1.2;
    dsCtx.beginPath();
    for (const tick of [-20, -10, 10, 20]) {
      const ty = pitchPx + tick * 1.3;
      dsCtx.moveTo(-14, ty);
      dsCtx.lineTo(14, ty);
    }
    dsCtx.stroke();
    dsCtx.restore();

    // Inclinometer bezel & fixed center vehicle crosshair
    dsCtx.strokeStyle = 'rgba(216, 232, 240, 0.65)';
    dsCtx.lineWidth = 2;
    dsCtx.beginPath();
    dsCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    dsCtx.stroke();

    dsCtx.strokeStyle = badgeColor;
    dsCtx.lineWidth = 2.5;
    dsCtx.beginPath();
    dsCtx.moveTo(cx - 16, cy);
    dsCtx.lineTo(cx - 5, cy);
    dsCtx.moveTo(cx + 5, cy);
    dsCtx.lineTo(cx + 16, cy);
    dsCtx.stroke();
    dsCtx.fillStyle = badgeColor;
    dsCtx.beginPath();
    dsCtx.arc(cx, cy, 2.5, 0, Math.PI * 2);
    dsCtx.fill();

    // Numeric Pitch & Roll readouts below inclinometer
    const pSign = pitchDeg >= 0 ? '+' : '';
    const rSign = rollDeg >= 0 ? '+' : '';
    dsCtx.font = '600 12px "JetBrains Mono", monospace';
    dsCtx.fillStyle = '#c4d2d9';
    dsCtx.textAlign = 'left';
    dsCtx.fillText(`P ${pSign}${Math.round(pitchDeg)}°`, leftX + 14, leftY + 160);
    dsCtx.textAlign = 'right';
    dsCtx.fillText(`R ${rSign}${Math.round(rollDeg)}°`, leftX + leftW - 14, leftY + 160);

    // Speed readout bar at bottom-left
    dsCtx.fillStyle = 'rgba(255,255,255,0.06)';
    dsCtx.beginPath();
    dsCtx.roundRect(leftX + 10, leftY + 178, leftW - 20, 42, 7);
    dsCtx.fill();

    dsCtx.fillStyle = '#f7f4ee';
    dsCtx.font = '700 28px "JetBrains Mono", monospace';
    dsCtx.textAlign = 'left';
    dsCtx.textBaseline = 'middle';
    dsCtx.fillText(String(Math.round(Math.abs(speedKmh))).padStart(2, '0'), leftX + 20, leftY + 200);

    dsCtx.fillStyle = '#8fa0ab';
    dsCtx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    dsCtx.textAlign = 'right';
    dsCtx.fillText('KM/H', leftX + leftW - 18, leftY + 202);

    dashScreen.needsUpdate = true;
  };

  // Draw initial frame immediately
  updateDashScreen(0, 0, 0, 0, 0, 'NORM', 23);

  // 5. Rear License Plates — one pre-baked CanvasTexture per vehicle so a vehicle swap never
  //    redraws a 2D canvas and never triggers a gl.texImage2D + mipmap upload mid-cruise.
  const makeLicensePlate = (initialText: string) => {
    const [plateCanvas, plateCtx] = makeCanvas(256, 128);
    const texture = new THREE.CanvasTexture(plateCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = aniso;

    const draw = (text: string) => {
      const clean = text.toUpperCase().slice(0, 8);
      plateCtx.fillStyle = '#ece6d8';
      plateCtx.fillRect(0, 0, 256, 128);
      plateCtx.strokeStyle = '#2c3d35';
      plateCtx.lineWidth = 8;
      plateCtx.strokeRect(8, 8, 240, 112);

      plateCtx.fillStyle = '#c45b28';
      plateCtx.font = '600 18px "Plus Jakarta Sans", sans-serif';
      plateCtx.textAlign = 'center';
      plateCtx.textBaseline = 'alphabetic';
      plateCtx.fillText('OUTLAND 4X4', 128, 34);

      plateCtx.fillStyle = '#1d2724';
      const fontSize = clean.length >= 8 ? 40 : clean.length === 7 ? 43 : 46;
      plateCtx.font = `700 ${fontSize}px "Barlow Condensed", sans-serif`;
      plateCtx.fillText(clean, 128, 88);
      texture.needsUpdate = true;
    };
    draw(initialText);
    return { texture, draw };
  };

  const broncoPlate = makeLicensePlate('BRN 066');
  const dadaoPlate = makeLicensePlate('JMC DAO');
  const licensePlate = broncoPlate.texture;

  const updateVehicleLicensePlate = (vehicle: 'bronco' | 'dadao', text: string) => {
    (vehicle === 'dadao' ? dadaoPlate : broncoPlate).draw(text);
  };
  const updateLicensePlate = (text: string) => updateVehicleLicensePlate('bronco', text);

  // 6. Soft Radial Contact Shadow Plane (256x256)
  const [csCanvas, csCtx] = makeCanvas(256, 256);
  {
    csCtx.clearRect(0, 0, 256, 256);
    const grad = csCtx.createRadialGradient(128, 128, 28, 128, 128, 122);
    grad.addColorStop(0, 'rgba(8, 10, 12, 0.85)');
    grad.addColorStop(0.58, 'rgba(8, 10, 12, 0.48)');
    grad.addColorStop(0.82, 'rgba(8, 10, 12, 0.14)');
    grad.addColorStop(1, 'rgba(8, 10, 12, 0)');
    csCtx.fillStyle = grad;
    csCtx.fillRect(0, 0, 256, 256);
  }
  const contactShadow = new THREE.CanvasTexture(csCanvas);

  // 7. Soft Radial Particle Sprite (64x64)
  const [psCanvas, psCtx] = makeCanvas(64, 64);
  {
    const grad = psCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.65)');
    grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.16)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    psCtx.fillStyle = grad;
    psCtx.fillRect(0, 0, 64, 64);
  }
  const particleSprite = new THREE.CanvasTexture(psCanvas);

  return {
    desertColor,
    desertBump,
    forestColor,
    forestBump,
    snowAlbedo,
    snowBump,
    paintFlakeBump,
    paintFlakeNormal,
    tireTreadBump,
    tireTreadAtBump,
    tireSidewallBump,
    tireSidewallAtBump,
    tireSidewallMtMap,
    tireSidewallAtMap,
    grilleBadge,
    dashScreen,
    licensePlate,
    broncoLicensePlate: broncoPlate.texture,
    dadaoLicensePlate: dadaoPlate.texture,
    updateLicensePlate,
    updateVehicleLicensePlate,
    contactShadow,
    particleSprite,
    updateDashScreen,
    dispose: () => {
      desertColor.dispose();
      desertBump.dispose();
      forestColor.dispose();
      forestBump.dispose();
      snowAlbedo.dispose();
      snowBump.dispose();
      paintFlakeBump.dispose();
      paintFlakeNormal.dispose();
      tireTreadBump.dispose();
      tireTreadAtBump.dispose();
      tireSidewallBump.dispose();
      tireSidewallAtBump.dispose();
      tireSidewallMtMap.dispose();
      tireSidewallAtMap.dispose();
      grilleBadge.dispose();
      dashScreen.dispose();
      licensePlate.dispose();
      dadaoPlate.texture.dispose();
      contactShadow.dispose();
      particleSprite.dispose();
    },
  };
}
