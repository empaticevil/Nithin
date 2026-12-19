import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { DecisionKey, DecisionKeyInfo, GateState } from '../../shared/types';

export type CameraPreset = 'iso' | 'top' | 'core';

export interface StageState {
  gateState: GateState | 'idle';
  keys: DecisionKeyInfo[];
  selectedKey: DecisionKey | null;
  explode: number; // 0..1
  preset: CameraPreset;
}

interface PillarRig {
  key: DecisionKey;
  label: string;
  baseAngle: number;
  root: THREE.Group;
  column: THREE.Mesh;
  cap: THREE.Mesh;
  halo: THREE.Mesh;
  columnMat: THREE.MeshPhysicalMaterial;
  haloMat: THREE.MeshStandardMaterial;
  targetHeight: number;
  currentHeight: number;
  targetColor: THREE.Color;
  currentColor: THREE.Color;
}

const GATE_KEYS: Array<{ key: DecisionKey; label: string }> = [
  { key: 'deliverable', label: 'Deliverable' },
  { key: 'size', label: 'Size / scope' },
  { key: 'deadline', label: 'Deadline' },
  { key: 'content', label: 'Content & materials' },
  { key: 'done', label: 'Definition of done' },
];

const COLOR_CONFIRMED = new THREE.Color('#16a34a');
const COLOR_UNCLEAR = new THREE.Color('#d97706');
const COLOR_MISSING = new THREE.Color('#475569');
const COLOR_IDLE = new THREE.Color('#3b82f6');
const COLOR_NOT_READY = new THREE.Color('#ea580c');

const PRESET_POS: Record<CameraPreset, THREE.Vector3> = {
  iso: new THREE.Vector3(5.6, 4.1, 6.2),
  top: new THREE.Vector3(0.01, 8.8, 1.4),
  core: new THREE.Vector3(3.1, 2.2, 3.6),
};
const PRESET_TARGET = new THREE.Vector3(0, 0.9, 0);

// Pre-allocated scratch pointer helper (zero GC inside render loop)
const _pointer = new THREE.Vector2();

export function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

function createDialTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0c1220';
    ctx.fillRect(0, 0, 512, 512);

    const cx = 256;
    const cy = 256;

    // Subtle concentric blueprint rings
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1.5;
    [92, 148, 198, 232].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Precision tick marks around perimeter
    for (let i = 0; i < 60; i++) {
      const ang = (i / 60) * Math.PI * 2;
      const major = i % 12 === 0;
      const r0 = major ? 204 : 216;
      const r1 = 230;
      ctx.strokeStyle = major ? 'rgba(226, 232, 240, 0.55)' : 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.stroke();
    }

    // 5 radial gate axes
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * 48, cy + Math.sin(ang) * 48);
      ctx.lineTo(cx + Math.cos(ang) * 204, cy + Math.sin(ang) * 204);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 124);
    grad.addColorStop(0, 'rgba(2, 6, 15, 0.72)');
    grad.addColorStop(0.55, 'rgba(2, 6, 15, 0.32)');
    grad.addColorStop(1, 'rgba(2, 6, 15, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHexPrismGeometry(radius: number, height: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.035,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export interface BriefStageHandle {
  updateState: (next: Partial<StageState>) => void;
  dispose: () => void;
}

export function mountBriefStage(
  container: HTMLElement,
  initial: StageState,
  callbacks: {
    onSelectKey?: (key: DecisionKey) => void;
    onHoverKey?: (key: DecisionKey | null) => void;
    onContextLost?: () => void;
  },
): BriefStageHandle {
  const isSoftwareGl = detectSoftwareWebGL();
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const width = Math.max(container.clientWidth, 320);
  const height = Math.max(container.clientHeight, 280);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.setSize(width, height);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';

  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const bgColor = new THREE.Color('#090e1a');
  scene.background = bgColor;
  scene.fog = new THREE.FogExp2('#090e1a', 0.042);

  // Studio environment reflection via PMREM RoomEnvironment on every device
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
  camera.position.copy(PRESET_POS[initial.preset]);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(PRESET_TARGET);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 4.0;
  controls.maxDistance = 12.5;
  controls.minPolarAngle = 0.22;
  controls.maxPolarAngle = Math.PI / 2 - 0.08;
  controls.update();

  // 3-Point Warm/Cool Lighting Rig
  const hemi = new THREE.HemisphereLight('#bfd9ff', '#0b101d', 0.72);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight('#fff2df', 2.4);
  keyLight.position.set(5.5, 9.0, 4.5);
  keyLight.castShadow = !isSoftwareGl;
  if (keyLight.castShadow) {
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 24;
    keyLight.shadow.camera.left = -5;
    keyLight.shadow.camera.right = 5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight('#7dd3fc', 1.2);
  rimLight.position.set(-6.0, 4.5, -5.5);
  scene.add(rimLight);

  const corePoint = new THREE.PointLight('#60a5fa', 2.2, 8, 1.5);
  corePoint.position.set(0, 1.45, 0);
  scene.add(corePoint);

  // Shared materials
  const disposables: Array<{ dispose: () => void }> = [envTex];
  const titaniumMat = new THREE.MeshPhysicalMaterial({
    color: '#1e293b',
    metalness: 0.88,
    roughness: 0.26,
    clearcoat: 0.4,
    clearcoatRoughness: 0.3,
  });
  const trimSteelMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    metalness: 0.92,
    roughness: 0.18,
  });
  const mattePlinthMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    metalness: 0.22,
    roughness: 0.78,
  });
  disposables.push(titaniumMat, trimSteelMat, mattePlinthMat);

  // Ground contact shadow + machined pedestal base (multi-part lathe + dial)
  const contactTex = createContactShadowTexture();
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  });
  const contactGeo = new THREE.CircleGeometry(4.4, 48);
  const contactMesh = new THREE.Mesh(contactGeo, contactMat);
  contactMesh.rotation.x = -Math.PI / 2;
  contactMesh.position.y = -0.02;
  scene.add(contactMesh);
  disposables.push(contactTex, contactMat, contactGeo);

  const plinthProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(3.3, 0),
    new THREE.Vector2(3.3, 0.12),
    new THREE.Vector2(3.12, 0.24),
    new THREE.Vector2(2.75, 0.24),
    new THREE.Vector2(2.68, 0.3),
    new THREE.Vector2(0, 0.3),
  ];
  const plinthGeo = new THREE.LatheGeometry(plinthProfile, 64);
  const plinthMesh = new THREE.Mesh(plinthGeo, titaniumMat);
  plinthMesh.receiveShadow = true;
  plinthMesh.castShadow = true;
  scene.add(plinthMesh);
  disposables.push(plinthGeo);

  // Dial plate offset on Y >= 0.02 with polygonOffset so zero Z-fighting
  const dialTex = createDialTexture(renderer.capabilities.getMaxAnisotropy());
  const dialMat = new THREE.MeshStandardMaterial({
    map: dialTex,
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.2,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const dialGeo = new THREE.CircleGeometry(2.64, 64);
  const dialMesh = new THREE.Mesh(dialGeo, dialMat);
  dialMesh.rotation.x = -Math.PI / 2;
  dialMesh.position.y = 0.32;
  dialMesh.receiveShadow = true;
  scene.add(dialMesh);
  disposables.push(dialTex, dialMat, dialGeo);

  // Central Evidence Prism Core (composite multi-part assembly)
  const coreGroup = new THREE.Group();
  coreGroup.position.set(0, 1.38, 0);
  scene.add(coreGroup);

  const coreBaseGeo = new THREE.CylinderGeometry(0.62, 0.78, 0.22, 6);
  const coreBase = new THREE.Mesh(coreBaseGeo, mattePlinthMat);
  coreBase.position.y = -0.96;
  coreBase.castShadow = true;
  coreGroup.add(coreBase);
  disposables.push(coreBaseGeo);

  const crystalGeo = createHexPrismGeometry(0.46, 0.92);
  crystalGeo.center();
  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: '#60a5fa',
    emissive: '#1d4ed8',
    emissiveIntensity: 0.42,
    metalness: 0.08,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transmission: isSoftwareGl ? 0 : 0.62,
    transparent: true,
    opacity: isSoftwareGl ? 0.88 : 1.0,
    ior: 1.55,
    thickness: 1.2,
  });
  const crystalMesh = new THREE.Mesh(crystalGeo, crystalMat);
  crystalMesh.castShadow = true;
  coreGroup.add(crystalMesh);
  disposables.push(crystalGeo, crystalMat);

  const gimbalOuterGeo = new THREE.TorusGeometry(0.92, 0.032, 16, 64);
  const gimbalOuter = new THREE.Mesh(gimbalOuterGeo, trimSteelMat);
  gimbalOuter.rotation.x = Math.PI * 0.35;
  coreGroup.add(gimbalOuter);

  const gimbalInnerGeo = new THREE.TorusGeometry(0.74, 0.025, 16, 64);
  const gimbalInner = new THREE.Mesh(gimbalInnerGeo, trimSteelMat);
  gimbalInner.rotation.y = Math.PI * 0.4;
  coreGroup.add(gimbalInner);
  disposables.push(gimbalOuterGeo, gimbalInnerGeo);

  // 5 Spatial Gate Pillars (each is a 3-part composite assembly + raycast proxy)
  const collarGeo = new THREE.CylinderGeometry(0.36, 0.42, 0.18, 24);
  const pillarGeo = createHexPrismGeometry(0.28, 1.0);
  const capGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.08, 6);
  const haloGeo = new THREE.TorusGeometry(0.35, 0.022, 12, 32);
  const proxyGeo = new THREE.CylinderGeometry(0.45, 0.45, 2.2, 12);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  disposables.push(collarGeo, pillarGeo, capGeo, haloGeo, proxyGeo, proxyMat);

  const pillars: PillarRig[] = [];
  const interactables: THREE.Object3D[] = [];

  GATE_KEYS.forEach((gk, idx) => {
    const angle = (idx / GATE_KEYS.length) * Math.PI * 2 - Math.PI / 2;
    const radius = 1.98;
    const root = new THREE.Group();
    root.position.set(Math.cos(angle) * radius, 0.32, Math.sin(angle) * radius);
    scene.add(root);

    const collar = new THREE.Mesh(collarGeo, mattePlinthMat);
    collar.position.y = 0.09;
    collar.castShadow = true;
    collar.receiveShadow = true;
    root.add(collar);

    const columnMat = new THREE.MeshPhysicalMaterial({
      color: COLOR_IDLE.clone(),
      emissive: COLOR_IDLE.clone(),
      emissiveIntensity: 0.28,
      metalness: 0.15,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
    });
    const column = new THREE.Mesh(pillarGeo, columnMat);
    column.position.y = 0.18;
    column.castShadow = true;
    root.add(column);

    const cap = new THREE.Mesh(capGeo, trimSteelMat);
    cap.position.y = 1.24;
    cap.castShadow = true;
    root.add(cap);

    const haloMat = new THREE.MeshStandardMaterial({
      color: COLOR_IDLE.clone(),
      emissive: COLOR_IDLE.clone(),
      emissiveIntensity: 0.6,
      roughness: 0.3,
      metalness: 0.5,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.2;
    root.add(halo);

    // Layer-1 invisible raycast proxy for snappy, zero-overhead hover/click
    const proxy = new THREE.Mesh(proxyGeo, proxyMat);
    proxy.position.y = 1.0;
    proxy.layers.set(1);
    proxy.userData = { decisionKey: gk.key };
    root.add(proxy);
    interactables.push(proxy);

    disposables.push(columnMat, haloMat);

    pillars.push({
      key: gk.key,
      label: gk.label,
      baseAngle: angle,
      root,
      column,
      cap,
      halo,
      columnMat,
      haloMat,
      targetHeight: 1.0,
      currentHeight: 1.0,
      targetColor: COLOR_IDLE.clone(),
      currentColor: COLOR_IDLE.clone(),
    });
  });

  // State tracking & smooth transitions
  let state: StageState = { ...initial };
  let currentExplode = initial.explode;
  let targetCoreColor = COLOR_IDLE.clone();
  const currentCoreColor = COLOR_IDLE.clone();
  let presetTransitionActive = false;
  const desiredCameraPos = PRESET_POS[initial.preset].clone();
  let hoveredKey: DecisionKey | null = null;
  let disposed = false;
  let frameId = 0;
  let renderBusy = false;
  let renderDirty = false;
  let lastPointerMove = 0;

  const raycaster = new THREE.Raycaster();
  raycaster.layers.set(1);

  const applyTargets = (s: StageState) => {
    if (s.gateState === 'ready') targetCoreColor = COLOR_CONFIRMED.clone();
    else if (s.gateState === 'partly_ready') targetCoreColor = COLOR_UNCLEAR.clone();
    else if (s.gateState === 'not_ready') targetCoreColor = COLOR_NOT_READY.clone();
    else targetCoreColor = COLOR_IDLE.clone();

    const keyMap = new Map(s.keys.map((k) => [k.key, k]));
    for (const p of pillars) {
      const info = keyMap.get(p.key);
      if (!info) {
        p.targetHeight = 0.95;
        p.targetColor.copy(COLOR_IDLE);
      } else if (info.status === 'confirmed') {
        p.targetHeight = 1.65;
        p.targetColor.copy(COLOR_CONFIRMED);
      } else if (info.status === 'unclear') {
        p.targetHeight = 1.08;
        p.targetColor.copy(COLOR_UNCLEAR);
      } else {
        p.targetHeight = 0.52;
        p.targetColor.copy(COLOR_MISSING);
      }
    }
  };

  applyTargets(state);

  const startMs = performance.now();
  let lastFrameMs = startMs;

  function afterDraw(cb: () => void) {
    if (disposed) return;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 4);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 16);
        }
      };
      frameId = window.setTimeout(poll, 4);
    } else {
      frameId = window.setTimeout(cb, 16);
    }
  }

  function stepAnimation(dt: number, elapsed: number): boolean {
    let needsMoreFrames = false;
    const clampedDt = Math.min(dt, 0.1);

    // Core color damping
    const coreColorDiff =
      (currentCoreColor.r - targetCoreColor.r) ** 2 +
      (currentCoreColor.g - targetCoreColor.g) ** 2 +
      (currentCoreColor.b - targetCoreColor.b) ** 2;
    if (coreColorDiff > 0.0004) {
      currentCoreColor.lerp(targetCoreColor, 1 - Math.exp(-6 * clampedDt));
      needsMoreFrames = true;
    } else {
      currentCoreColor.copy(targetCoreColor);
    }
    crystalMat.color.copy(currentCoreColor);
    crystalMat.emissive.copy(currentCoreColor);
    corePoint.color.copy(currentCoreColor);

    // Exploded view damping
    if (Math.abs(currentExplode - state.explode) > 0.002) {
      currentExplode = THREE.MathUtils.damp(currentExplode, state.explode, 7.5, clampedDt);
      needsMoreFrames = true;
    } else {
      currentExplode = state.explode;
    }

    coreGroup.position.y = 1.38 + currentExplode * 0.58;
    gimbalOuter.scale.setScalar(1 + currentExplode * 0.25);
    gimbalInner.scale.setScalar(1 + currentExplode * 0.16);

    if (!isSoftwareGl && !prefersReducedMotion) {
      crystalMesh.rotation.y = elapsed * 0.35;
      gimbalOuter.rotation.z = elapsed * 0.28;
      gimbalInner.rotation.x = elapsed * 0.42;
      needsMoreFrames = true;
    }

    // Pillar heights, colors & radial explode separation
    for (const p of pillars) {
      const targetRadius = 1.98 + currentExplode * 0.72;
      p.root.position.x = Math.cos(p.baseAngle) * targetRadius;
      p.root.position.z = Math.sin(p.baseAngle) * targetRadius;

      const isActive = state.selectedKey === p.key || hoveredKey === p.key;
      const activeBoost = isActive ? 0.22 : 0;
      const goalH = p.targetHeight + activeBoost;

      if (Math.abs(p.currentHeight - goalH) > 0.003) {
        p.currentHeight = THREE.MathUtils.damp(p.currentHeight, goalH, 8, clampedDt);
        needsMoreFrames = true;
      } else {
        p.currentHeight = goalH;
      }

      p.column.scale.y = p.currentHeight;
      p.cap.position.y = 0.18 + p.currentHeight + 0.05 + currentExplode * 0.28;
      p.halo.position.y = 0.2 + p.currentHeight * 0.5;

      const colorDiff =
        (p.currentColor.r - p.targetColor.r) ** 2 +
        (p.currentColor.g - p.targetColor.g) ** 2 +
        (p.currentColor.b - p.targetColor.b) ** 2;
      if (colorDiff > 0.0004) {
        p.currentColor.lerp(p.targetColor, 1 - Math.exp(-8 * clampedDt));
        needsMoreFrames = true;
      } else {
        p.currentColor.copy(p.targetColor);
      }

      p.columnMat.color.copy(p.currentColor);
      p.columnMat.emissive.copy(p.currentColor);
      p.columnMat.emissiveIntensity = isActive ? 0.72 : 0.26;
      p.haloMat.color.copy(p.currentColor);
      p.haloMat.emissive.copy(p.currentColor);
      p.haloMat.emissiveIntensity = isActive ? 1.1 : 0.45;
    }

    // Smooth camera preset glide (cancels on user interaction)
    if (presetTransitionActive) {
      camera.position.lerp(desiredCameraPos, 1 - Math.exp(-6.5 * clampedDt));
      controls.target.lerp(PRESET_TARGET, 1 - Math.exp(-6.5 * clampedDt));
      if (camera.position.distanceToSquared(desiredCameraPos) < 0.002) {
        camera.position.copy(desiredCameraPos);
        presetTransitionActive = false;
      } else {
        needsMoreFrames = true;
      }
    }

    controls.update();
    return needsMoreFrames;
  }

  function requestRender() {
    if (disposed) return;
    if (renderBusy) {
      renderDirty = true;
      return;
    }
    renderBusy = true;
    frameId = requestAnimationFrame(() => {
      if (disposed) return;
      renderDirty = false;
      const nowMs = performance.now();
      const dt = (nowMs - lastFrameMs) / 1000;
      lastFrameMs = nowMs;
      const elapsed = (nowMs - startMs) / 1000;
      const keepGoing = stepAnimation(dt, elapsed);
      renderer.render(scene, camera);
      const done = () => {
        renderBusy = false;
        if (!disposed && (renderDirty || keepGoing)) {
          requestRender();
        }
      };
      if (isSoftwareGl) afterDraw(done);
      else done();
    });
  }

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  const onControlsStart = () => {
    presetTransitionActive = false;
  };
  const onControlsChange = () => {
    requestRender();
  };
  controls.addEventListener('start', onControlsStart);
  controls.addEventListener('change', onControlsChange);

  const pickKeyAtEvent = (e: PointerEvent): DecisionKey | null => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(_pointer, camera);
    const hits = raycaster.intersectObjects(interactables, false);
    if (hits.length > 0) {
      return (hits[0].object.userData?.decisionKey as DecisionKey) || null;
    }
    return null;
  };

  let pointerDownPos = { x: 0, y: 0 };
  const onPointerDown = (e: PointerEvent) => {
    pointerDownPos = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: PointerEvent) => {
    const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
    if (dist > 6) return; // ignore orbit drag
    const hitKey = pickKeyAtEvent(e);
    if (hitKey) {
      callbacks.onSelectKey?.(hitKey);
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    const now = performance.now();
    if (now - lastPointerMove < 48) return;
    lastPointerMove = now;
    const hitKey = pickKeyAtEvent(e);
    if (hitKey !== hoveredKey) {
      hoveredKey = hitKey;
      renderer.domElement.style.cursor = hitKey ? 'pointer' : 'grab';
      callbacks.onHoverKey?.(hitKey);
      requestRender();
    }
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    callbacks.onContextLost?.();
  };

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);

  const resizeObserver = new ResizeObserver((entries) => {
    if (disposed) return;
    const entry = entries[0];
    if (!entry) return;
    const w = Math.max(Math.floor(entry.contentRect.width), 280);
    const h = Math.max(Math.floor(entry.contentRect.height), 240);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (!renderBusy) {
      stepAnimation(0.016, (performance.now() - startMs) / 1000);
      renderer.render(scene, camera);
    } else {
      requestRender();
    }
  });
  resizeObserver.observe(container);

  // Synchronous initial draw + animation kick-off so zero blank frames ever appear
  stepAnimation(0.016, 0);
  renderer.render(scene, camera);
  requestRender();

  return {
    updateState(next: Partial<StageState>) {
      if (disposed) return;
      const presetChanged = next.preset && next.preset !== state.preset;
      state = { ...state, ...next };
      if (presetChanged && next.preset) {
        desiredCameraPos.copy(PRESET_POS[next.preset]);
        presetTransitionActive = true;
      }
      applyTargets(state);
      requestRender();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('change', onControlsChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      for (const d of disposables) d.dispose();
      renderer.dispose();
      container.innerHTML = '';
    },
  };
}
