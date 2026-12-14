# AGENTS.md — JMC Offroad Experience (Bronco & Dadao 3D)

Project instructions and Standard Operating Procedure (SOP) for all coding agents working in this repository.

## Project Stack & Map

- **Core**: Vanilla Three.js (`three ^0.187.0`), React 19 HUD (`react ^19.0.1`), TypeScript, Tailwind CSS v4, Vite 8.
- **3D Engine & Procedural Scene** (`src/scene/`):
  - `BroncoSceneEngine.ts`: Main renderer, PMREM outdoor IBL, `OrbitControls`, 4× MSAA `HalfFloatType` `EffectComposer` + half-res `UnrealBloomPass` + `OutputPass`, vehicle physics/OBB obstacle collision solver, seamless vehicle switching (`setVehicle`), 3-biome radial morphing, virtual drive input (`setVirtualDriveInput`), camera presets.
  - `vehicleRig.ts`, `broncoModel.ts`, `dadaoModel.ts`: Shared `OverlandVehicleHandle` rig contract, procedural Ford Bronco (default) & JMC Dadao 敢探者 (with factory snorkel, Watt's linkage stance, and animated 大道魔盒 Mobox / tailgate balcony / 220V power).
  - `terrain.ts`: 3-biome radial morphing terrain (`desert` / `forest` / `snow`) (`onBeforeCompile` / `ShaderMaterial`).
  - `atmosphere.ts`: Sky dome (including winter alpine sky), sun/moon curves, instanced fog banks & god-rays, lens flare.
  - `biomeProps.ts`: `InstancedMesh` desert/forest/snow props, count compaction, and zero-alloc `queryNearbyColliders` spatial registry.
  - `particles.ts`: Tire dust/mud/snow plumes, rain/snowfall/embers, collision burst/shockwave pools.
  - `textures.ts`: Procedural micro-flake, desert/forest/snow terrain, and surface textures.
  - `campMode.ts`, `audio.ts`: Vehicle-adapted Camp Mode (Bronco rooftop vs Dadao Mobox bed-top tent & 220V floodlight) and procedural Web Audio synthesizer (engine, horn, collision SFX, visibility suspend).
- **UI & Controls** (`src/components/`, `src/utils/`, `src/types/`):
  - `App.tsx`, `ControlDock.tsx`, `TouchDriveControls.tsx`, `GuideModal.tsx`, `deviceInput.ts`, `scene.ts`.
- **Deployment**: Pushing to `main` triggers `.github/workflows/deploy-pages.yml` (`GITHUB_PAGES=true npm run build`) to publish GitHub Pages.

### Common Commands

```bash
bun run dev                          # Start Vite dev server (--port=3000 --host=0.0.0.0)
bun run lint                         # TypeScript typecheck (tsc --noEmit)
bun run build                        # Production Vite build (dist/)
GITHUB_PAGES=true bun run build      # Production build with GitHub Pages relative base (./)
bun run preview                      # Preview production build locally
```

---

## Project-Shared Skills (`.agents/skills/`)

This repository stores a **minimal, shared set of Three.js skills** under `.agents/skills/` (tracked with `skills-lock.json`) so Antigravity, Codex, Cursor, Gemini CLI, and other agents share identical workflows.

| Skill | Source | Scope / Responsibility |
| --- | --- | --- |
| `threejs-shaders` | `CloudAI-X/threejs-skills` | Custom GLSL (`ShaderMaterial`, `onBeforeCompile`), uniforms/varyings, instanced attributes, TSL/WebGPU portability |
| `threejs-performance` | `CloudAI-X/threejs-skills` | Draw-call reduction (`mergeGeometries`, `InstancedMesh`, LOD), shadow frustum/map tuning, fill-rate & memory budgets |
| `threejs-postprocessing` | `CloudAI-X/threejs-skills` | `EffectComposer` pass order, `UnrealBloomPass`, `OutputPass`, tone mapping, screen-space effects |
| `threejs-aaa-vfx-builder` | `majidmanzarpour/threejs-game-skills` | Soft particles (`DepthTexture`), zero-alloc dynamic ribbons/sparks, NaN-safe GLSL guards, VFX choreography |
| `threejs-debug-profiler` | `majidmanzarpour/threejs-game-skills` | Root-cause debugging (blank canvas, HDR bloom NaN blackouts, resize/DPR, touch/audio) & frame-time profiling |
| `threejs-qa-release` | `majidmanzarpour/threejs-game-skills` | Automated canvas pixel inspection, desktop/iPad viewport QA, input/audio checks, release verification |

To restore or inspect skills in a fresh checkout:

```bash
npx skills list                      # List project skills in .agents/skills/
npx skills install                   # Restore skills pinned in skills-lock.json
```

---

## Skills Usage SOP

### 0. Mandatory Progressive Disclosure (Before Coding or Testing)

1. Match the task against the skill table above.
2. **Read `.agents/skills/<skill-name>/SKILL.md` first** before writing code, shaders, or test scripts.
3. Load files inside `.agents/skills/<skill-name>/references/` **only when entering that specific sub-task** (e.g., `debug-playbook.md`, `release-checks.md`, `visual-test-harness.md`) to avoid unnecessary context bloat.

---

### SOP 1: 3D Rendering, Shader, Post-Processing & VFX Changes

1. **Shaders & Terrain/Material Extensions** → Read `threejs-shaders/SKILL.md`:
   - Prefer `onBeforeCompile` on standard/physical materials when keeping PBR lighting/shadows (`terrain.ts`), or `ShaderMaterial` for self-contained atmospheric/particle effects.
   - Keep biome/weather uniforms deterministic and avoid unnecessary fragment texture fetches in pure-biome regions.
2. **Post-Processing & Bloom** → Read `threejs-postprocessing/SKILL.md`:
   - Preserve the pass chain order: `RenderPass` → linear-space passes (`UnrealBloomPass` at half-res) → `OutputPass` last (tone mapping & sRGB applied once).
   - Calibrate bloom `threshold`, `strength`, and `radius` alongside sun/exposure curves so bright desert clearcoat/sand never blows out.
3. **Particles & Dynamic VFX** → Read `threejs-aaa-vfx-builder/SKILL.md`:
   - **Zero-allocation loop**: Pre-allocate `BufferGeometry`, `InstancedMesh` matrices, and scratch `Vector3`/`Quaternion`/`Matrix4` objects at init; never allocate per-frame inside `animate()`.
   - **NaN-safe GLSL (Critical for HDR Bloom)**: Guard every fractional `pow()` and `normalize()` (`pow(max(0.0001, x), p)`, `normalize(v + vec3(1e-5))`). A single `NaN` fragment can black out the entire `HalfFloatType` bloom buffer.
4. **Geometry, Instancing & Budgets** → Read `threejs-performance/SKILL.md`:
   - Merge static same-material meshes and batch repeated meshes into `InstancedMesh` with vectorized matrix updates.
   - Measure `renderer.info.render` (`calls`, `triangles`) and `renderer.info.memory` (`geometries`, `textures`, `programs`) after changes.

---

### SOP 2: Debugging & Performance Profiling

Trigger when encountering blank/black canvas, bloom blackouts, shader compile errors, DPR/resize glitches, mobile touch/audio failures, or FPS regressions:

1. Load `.agents/skills/threejs-debug-profiler/SKILL.md` (and `references/debug-playbook.md` for non-obvious triage).
2. **Reproduce first** on the exact dev/preview URL and capture browser console, pageerror, and WebGL warnings.
3. **Profile production preview** (`bun run build && bun run preview`) rather than dev mode when benchmarking performance.
4. **Baseline → Single Change → Re-measure**:
   - Record baseline on a fixed scenario (e.g., 50% mid-transfer Desert↔Forest, Baja mode, Weather+Lights ON): draw calls, triangles, avg CPU frame time, P95, and memory counters.
   - Change one thing at a time, re-measure the same scenario, and confirm visual parity before keeping the change.

---

### SOP 3: Pre-Merge / Release QA Verification

Run before claiming work is done, merging branches, or pushing to `main`:

1. Load `.agents/skills/threejs-qa-release/SKILL.md` (and `references/release-checks.md` when verifying mobile/Pages builds).
2. **Static & Build Gates**:
   - Run `bun run lint` (`tsc --noEmit`) → must exit 0.
   - Run `bun run build` (and `GITHUB_PAGES=true bun run build` if `vite.config.ts`, `index.html`, or asset paths changed) → must exit 0 with clean bundle sizes.
3. **Live Browser & Canvas Verification** (on `vite preview` or `vite dev` over real headless Chromium / Playwright):
   - You can use `.agents/skills/threejs-qa-release/scripts/inspect-threejs-canvas.mjs` (or a targeted headless browser script) to verify:
     - **Zero** console errors, page errors, or WebGL context loss/warnings.
     - **Non-blank, visually varied canvas pixels** across key states (Desert, 50% Transfer, Forest, Night/Lights, Camp).
   - **Active Interaction & Multi-Viewport**:
     - Desktop + iPad/mobile viewports (landscape & portrait).
     - Exercise `Keys / Pad` virtual joystick (`TouchDriveControls.tsx`: throttle, steer, brake/reverse, drift, horn), `Autopilot` ↔ `Manual` handoff, G.O.A.T. mode switches, Camera presets, and HUD dock non-overlap / safe areas.
     - If `audio.ts` changed: verify Web Audio user-gesture unlock, horn/engine triggers, and mute cleanup.
4. **Report Format**:
   - Lead with pass/fail result and any unresolved defects or untested paths (e.g., simulator vs physical iPad hardware).
   - State exact commands run, observed metrics, viewports tested, and residual risks.

---

### SOP 4: Updating Project Skills

- Keep `.agents/skills/` minimal—only add skills that directly match the project's active tech stack.
- Install new shared skills to project scope without hiding them from Git:
  ```bash
  npx skills add <owner/repo> -s <skill-name> -p -y --no-gitignore
  ```
- Update the skill inventory table in this `AGENTS.md` whenever skills are added or removed.

---

### SOP 5: Multi-Agent Routing Policy (Orca Orchestration)

When dispatching tasks via Orca orchestration (`/orchestration`), route workers by task complexity:

| Task Complexity | Assigned Agent (`--agent`) | Typical Scope |
| --- | --- | --- |
| **Complex (复杂任务)** | `antigravity` (preferred when quota available), else `codex` | Cross-module architecture, 3D engine / GLSL shader / post-processing / VFX work, deep performance profiling, complex root-cause debugging |
| **Medium (中等任务)** | `cursor` | Single-module feature work, HUD / touch-control component updates, moderate bug fixes, scripted browser QA |
| **Simple / Well-Defined & Repetitive (简单 / 目标明确且重复的任务)** | `trae` | Well-defined repetitive tasks, documentation/copy updates (`USER_GUIDE.md`, comments), minor CSS/config tweaks, small isolated fixes, routine checks |
