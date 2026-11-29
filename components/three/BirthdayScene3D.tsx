"use client";

import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { BirthdayWish } from "@/lib/types";
import { birthdayAudio } from "@/lib/audio";
import {
  MAX_STAGE_GIFTS,
  buildGiftModel,
  getGiftSlotTransform,
} from "./giftModels";

export interface BirthdaySceneHandle {
  launchFireworks: () => void;
  toggleCandles: () => void;
  resetCamera: () => void;
  setCameraOffset: (targetX: number) => void;
  focusGift: (wishId: string) => void;
}

interface BirthdayScene3DProps {
  wishes: BirthdayWish[];
  candlesLit: boolean;
  onCandlesChange: (lit: boolean) => void;
  onSelectGift: (wish: BirthdayWish) => void;
  onBalloonPop?: () => void;
  onFireworkLaunch?: () => void;
}

interface ManagedGift {
  wish: BirthdayWish;
  slotIndex: number;
  group: THREE.Group;
  lidGroup: THREE.Group;
  lidBaseY: number;
  hitMeshes: THREE.Mesh[];
  dropProgress: number;
  hopTimer: number;
  baseY: number;
}

interface BalloonEntry {
  group: THREE.Group;
  baseY: number;
  phase: number;
  popped: boolean;
  respawnAt: number;
  respawnScale: number;
}

interface BurstEntry {
  points: THREE.Points;
  velocities: THREE.Vector3[];
  life: number;
  decay: number;
}

interface ParticleEntry {
  mesh: THREE.Object3D;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3 | null;
  life: number;
  decay: number;
  gravity: number;
  shared?: boolean;
  material: THREE.Material;
}

const FLOOR_Y = -1.68;

// Reusable scratchpad (zero GC per frame)
const _rayDir = new THREE.Vector3();
const _burstPos = new THREE.Vector3();
const _dummy = new THREE.Object3D();

function computeResponsiveView(width: number, height: number) {
  const aspect = Math.max(0.38, width / Math.max(1, height));
  const isPortrait = aspect < 0.92;
  // Pull camera back proportionally on portrait phones so cake + all 6 balloons + gifts fit cleanly!
  const radius = isPortrait
    ? THREE.MathUtils.clamp(9.4 / Math.pow(aspect, 0.86), 13.5, 20.4)
    : THREE.MathUtils.clamp(11.4 / Math.min(1, aspect * 0.92), 11.2, 13.6);
  const fov = isPortrait ? 47 : 42;
  const targetY = isPortrait ? 0.65 : 0.42;
  return {
    radius,
    theta: 0.14,
    phi: isPortrait ? 1.26 : 1.21,
    targetX: 0,
    targetY,
    fov,
  };
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe/i.test(gpu);
  } catch {
    return true;
  }
}

function makeRadialTexture(stops: [number, string][]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    stops.forEach(([pos, col]) => g.addColorStop(pos, col));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 96, 96);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const BirthdayScene3D = forwardRef<
  BirthdaySceneHandle,
  BirthdayScene3DProps
>(function BirthdayScene3D(
  {
    wishes,
    candlesLit,
    onCandlesChange,
    onSelectGift,
    onBalloonPop,
    onFireworkLaunch,
  },
  ref
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  const wishesRef = useRef<BirthdayWish[]>(wishes);
  const candlesLitRef = useRef<boolean>(candlesLit);
  const callbacksRef = useRef({
    onCandlesChange,
    onSelectGift,
    onBalloonPop,
    onFireworkLaunch,
  });

  wishesRef.current = wishes;
  callbacksRef.current = {
    onCandlesChange,
    onSelectGift,
    onBalloonPop,
    onFireworkLaunch,
  };

  const sceneApiRef = useRef<{
    syncWishes: (items: BirthdayWish[]) => void;
    applyCandles: (lit: boolean, withEffects: boolean) => void;
    launchShow: () => void;
    resetCam: () => void;
    setCamOffset: (tx: number) => void;
    focusGiftById: (wishId: string) => void;
  } | null>(null);

  useImperativeHandle(ref, () => ({
    launchFireworks: () => sceneApiRef.current?.launchShow(),
    toggleCandles: () => {
      const next = !candlesLitRef.current;
      candlesLitRef.current = next;
      callbacksRef.current.onCandlesChange(next);
      sceneApiRef.current?.applyCandles(next, true);
    },
    resetCamera: () => sceneApiRef.current?.resetCam(),
    setCameraOffset: (targetX: number) =>
      sceneApiRef.current?.setCamOffset(targetX),
    focusGift: (wishId: string) => sceneApiRef.current?.focusGiftById(wishId),
  }));

  useEffect(() => {
    sceneApiRef.current?.syncWishes(wishes);
  }, [wishes]);

  useEffect(() => {
    if (candlesLitRef.current !== candlesLit) {
      candlesLitRef.current = candlesLit;
      sceneApiRef.current?.applyCandles(candlesLit, true);
    }
  }, [candlesLit]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;
    const isMobileViewport = Math.min(initW, initH) < 768;
    const isSoftwareGl = detectSoftwareWebGL();
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglError(true);
      return;
    }

    // Smart pixel ratio cap for crisp & buttery-smooth 60 FPS on phones
    const maxDpr = isSoftwareGl ? 1 : isMobileViewport ? 1.25 : 1.5;
    renderer.setSize(initW, initH);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    // Grounding comes from lightweight radial contact shadow planes (zero expensive shadow pass!)
    renderer.shadowMap.enabled = false;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xf5f1e6, 0.015);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const initialView = computeResponsiveView(initW, initH);
    const camera = new THREE.PerspectiveCamera(
      initialView.fov,
      initW / Math.max(1, initH),
      0.1,
      120
    );

    // Lightweight 3-Point Warm Pastel Studio Lighting
    const hemiLight = new THREE.HemisphereLight(0xfffdf8, 0xd8dfd4, 0.96);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff3de, 1.05);
    keyLight.position.set(7.5, 13.5, 9);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe5d0b1, 0.56);
    rimLight.position.set(-8.5, 6.5, -7.5);
    scene.add(rimLight);

    const candleLight = new THREE.PointLight(0xffb85c, 1.3, 11);
    candleLight.position.set(0, 3.65, 0);
    scene.add(candleLight);

    // Procedural radial textures
    const shadowTex = makeRadialTexture([
      [0, "rgba(47, 42, 37, 0.23)"],
      [0.52, "rgba(47, 42, 37, 0.08)"],
      [1, "rgba(47, 42, 37, 0)"],
    ]);
    const flameHaloTex = makeRadialTexture([
      [0, "rgba(255, 232, 168, 0.92)"],
      [0.4, "rgba(240, 168, 72, 0.36)"],
      [1, "rgba(240, 168, 72, 0)"],
    ]);
    const sparkTex = makeRadialTexture([
      [0, "rgba(255, 250, 234, 1)"],
      [0.35, "rgba(206, 152, 74, 0.88)"],
      [1, "rgba(196, 139, 89, 0)"],
    ]);
    const smokeTex = makeRadialTexture([
      [0, "rgba(130, 126, 118, 0.42)"],
      [0.6, "rgba(155, 150, 142, 0.12)"],
      [1, "rgba(155, 150, 142, 0)"],
    ]);

    const giftShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });

    // Stage floor shadow & dual brass-matcha architectural rings (matching 20-gift 2-ring radii)
    const floorShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(14.0, 14.0),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      })
    );
    floorShadow.rotation.x = -Math.PI / 2;
    floorShadow.position.y = FLOOR_Y;
    scene.add(floorShadow);

    const stageRingInner = new THREE.Mesh(
      new THREE.RingGeometry(3.0, 3.05, 64),
      new THREE.MeshBasicMaterial({
        color: 0xb7c6b1,
        transparent: true,
        opacity: 0.46,
        side: THREE.DoubleSide,
      })
    );
    stageRingInner.rotation.x = -Math.PI / 2;
    stageRingInner.position.y = FLOOR_Y + 0.01;
    scene.add(stageRingInner);

    const stageRingOuter = new THREE.Mesh(
      new THREE.RingGeometry(4.35, 4.4, 64),
      new THREE.MeshBasicMaterial({
        color: 0xc99c62,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
      })
    );
    stageRingOuter.rotation.x = -Math.PI / 2;
    stageRingOuter.position.y = FLOOR_Y + 0.012;
    scene.add(stageRingOuter);

    // ============================================================
    // A. OPTIMIZED 3-TIER PATISSERIE CAKE (Instanced Decorations!)
    // ============================================================
    const cakeGroup = new THREE.Group();
    scene.add(cakeGroup);

    const staticClickables: THREE.Mesh[] = [];

    const travertineMat = new THREE.MeshStandardMaterial({
      color: 0xf4ede1,
      roughness: 0.5,
      metalness: 0.04,
    });

    const brushedGoldMat = new THREE.MeshStandardMaterial({
      color: 0xd9b36c,
      emissive: 0x5c3e10,
      emissiveIntensity: 0.1,
      metalness: 0.82,
      roughness: 0.24,
    });

    const standBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 1.38, 0.22, 28),
      travertineMat
    );
    standBase.position.y = -1.56;
    cakeGroup.add(standBase);

    const standStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.43, 0.44, 20),
      brushedGoldMat
    );
    standStem.position.y = -1.27;
    cakeGroup.add(standStem);

    const standPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(2.68, 2.56, 0.16, 36),
      travertineMat
    );
    standPlate.position.y = -1.03;
    cakeGroup.add(standPlate);

    const plateTrim = new THREE.Mesh(
      new THREE.TorusGeometry(2.65, 0.032, 8, 48),
      brushedGoldMat
    );
    plateTrim.rotation.x = Math.PI / 2;
    plateTrim.position.y = -1.01;
    cakeGroup.add(plateTrim);

    // Collect pearl & drip transforms into InstancedMeshes (cuts 120+ draw calls -> 3!)
    const pearlPositions: THREE.Vector3[] = [];
    const dripTransforms: { pos: THREE.Vector3; scaleY: number; color: number }[] = [];

    function addPatisserieTier(
      radius: number,
      height: number,
      yPos: number,
      cakeHex: number,
      glazeHex: number,
      pearls: number
    ) {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius * 1.015, height, 32),
        new THREE.MeshStandardMaterial({
          color: cakeHex,
          roughness: 0.56,
          metalness: 0.02,
        })
      );
      body.position.y = yPos;
      body.userData = { type: "cake" };
      cakeGroup.add(body);
      staticClickables.push(body);

      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 1.01, radius * 1.01, 0.11, 32),
        new THREE.MeshStandardMaterial({
          color: glazeHex,
          roughness: 0.34,
          metalness: 0.05,
        })
      );
      cap.position.y = yPos + height / 2 + 0.02;
      cap.userData = { type: "cake" };
      cakeGroup.add(cap);
      staticClickables.push(cap);

      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 1.022, radius * 1.022, 0.062, 32),
        brushedGoldMat
      );
      band.position.y = yPos - height / 2 + 0.04;
      cakeGroup.add(band);

      for (let i = 0; i < pearls; i++) {
        const a = (i / pearls) * Math.PI * 2;
        pearlPositions.push(
          new THREE.Vector3(
            Math.cos(a) * (radius * 1.005),
            yPos + height / 2 + 0.04,
            Math.sin(a) * (radius * 1.005)
          )
        );
      }

      const drips = Math.floor(pearls * 0.6);
      for (let i = 0; i < drips; i++) {
        const a = (i / drips) * Math.PI * 2 + 0.18;
        const dropLen = 0.08 + ((i * 37) % 10) * 0.015;
        dripTransforms.push({
          pos: new THREE.Vector3(
            Math.cos(a) * (radius * 1.012),
            yPos + height / 2 - 0.07 - dropLen * 0.4,
            Math.sin(a) * (radius * 1.012)
          ),
          scaleY: 0.8 + dropLen * 3,
          color: glazeHex,
        });
      }
    }

    addPatisserieTier(2.06, 1.02, -0.44, 0xf8f3e9, 0xd8e2d2, 24);
    addPatisserieTier(1.52, 0.9, 0.53, 0xe7efe2, 0xe7caa8, 18);
    addPatisserieTier(1.06, 0.76, 1.37, 0xfbf7ef, 0xd9e4d3, 14);

    // 1. Instanced Buttercream Pearls (1 draw call)
    const pearlGeo = new THREE.SphereGeometry(0.078, 8, 8);
    const pearlMat = new THREE.MeshStandardMaterial({
      color: 0xfffcf6,
      roughness: 0.4,
    });
    const pearlInstanced = new THREE.InstancedMesh(
      pearlGeo,
      pearlMat,
      pearlPositions.length
    );
    pearlPositions.forEach((p, idx) => {
      _dummy.position.copy(p);
      _dummy.scale.set(1, 1, 1);
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      pearlInstanced.setMatrixAt(idx, _dummy.matrix);
    });
    pearlInstanced.instanceMatrix.needsUpdate = true;
    pearlInstanced.computeBoundingSphere();
    cakeGroup.add(pearlInstanced);

    // 2. Instanced Glaze Drips (1 draw call)
    const dripGeo = new THREE.CapsuleGeometry(0.042, 0.1, 4, 6);
    const dripMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.3,
    });
    const dripInstanced = new THREE.InstancedMesh(
      dripGeo,
      dripMat,
      dripTransforms.length
    );
    const tmpCol = new THREE.Color();
    dripTransforms.forEach((d, idx) => {
      _dummy.position.copy(d.pos);
      _dummy.scale.set(1, d.scaleY, 1);
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      dripInstanced.setMatrixAt(idx, _dummy.matrix);
      dripInstanced.setColorAt(idx, tmpCol.setHex(d.color));
    });
    dripInstanced.instanceMatrix.needsUpdate = true;
    if (dripInstanced.instanceColor) dripInstanced.instanceColor.needsUpdate = true;
    dripInstanced.computeBoundingSphere();
    cakeGroup.add(dripInstanced);

    // 3. Instanced Top-Tier Dragees (1 draw call)
    const drageeColors = [0xd8b26e, 0x7e9d78, 0xc48b59, 0xfbf6ee];
    const drageeGeo = new THREE.SphereGeometry(0.044, 7, 7);
    const drageeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.32,
      metalness: 0.25,
    });
    const drageeInstanced = new THREE.InstancedMesh(drageeGeo, drageeMat, 22);
    for (let i = 0; i < 22; i++) {
      const r = 0.24 + (i % 5) * 0.14;
      const a = i * 1.15;
      _dummy.position.set(Math.cos(a) * r, 1.82, Math.sin(a) * r);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      drageeInstanced.setMatrixAt(i, _dummy.matrix);
      drageeInstanced.setColorAt(i, tmpCol.setHex(drageeColors[i % drageeColors.length]));
    }
    drageeInstanced.instanceMatrix.needsUpdate = true;
    if (drageeInstanced.instanceColor) drageeInstanced.instanceColor.needsUpdate = true;
    drageeInstanced.computeBoundingSphere();
    cakeGroup.add(drageeInstanced);

    // Sculptural brushed-gold "18" topper
    const topperGroup = new THREE.Group();
    topperGroup.position.set(0, 2.28, 0);
    cakeGroup.add(topperGroup);

    const oneGroup = new THREE.Group();
    oneGroup.position.x = -0.46;
    const oneStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 1.02, 14),
      brushedGoldMat
    );
    oneStem.position.y = 0.52;
    oneGroup.add(oneStem);
    const oneSerifTop = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.12, 0.14),
      brushedGoldMat
    );
    oneSerifTop.position.set(-0.11, 0.9, 0);
    oneSerifTop.rotation.z = 0.52;
    oneGroup.add(oneSerifTop);
    const oneSerifBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.11, 0.16),
      brushedGoldMat
    );
    oneSerifBase.position.y = 0.04;
    oneGroup.add(oneSerifBase);
    topperGroup.add(oneGroup);

    const eightGroup = new THREE.Group();
    eightGroup.position.x = 0.3;
    const eightLow = new THREE.Mesh(
      new THREE.TorusGeometry(0.26, 0.082, 12, 24),
      brushedGoldMat
    );
    eightLow.position.y = 0.31;
    eightGroup.add(eightLow);
    const eightHigh = new THREE.Mesh(
      new THREE.TorusGeometry(0.215, 0.078, 12, 24),
      brushedGoldMat
    );
    eightHigh.position.y = 0.76;
    eightGroup.add(eightHigh);
    topperGroup.add(eightGroup);

    const pinGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.65, 6);
    const pin1 = new THREE.Mesh(pinGeo, brushedGoldMat);
    pin1.position.set(-0.46, -0.28, 0);
    topperGroup.add(pin1);
    const pin2 = new THREE.Mesh(pinGeo, brushedGoldMat);
    pin2.position.set(0.3, -0.28, 0);
    topperGroup.add(pin2);

    // 6 Slender Matcha & Vanilla Taper Candles (shared geometries/materials)
    const candleFlames: {
      outer: THREE.Mesh;
      inner: THREE.Mesh;
      halo: THREE.Sprite;
      pos: THREE.Vector3;
      phase: number;
    }[] = [];
    const candleMats = [
      new THREE.MeshStandardMaterial({ color: 0xfffcf6, roughness: 0.42 }),
      new THREE.MeshStandardMaterial({ color: 0xd8e4d2, roughness: 0.42 }),
      new THREE.MeshStandardMaterial({ color: 0xf2dfc8, roughness: 0.42 }),
    ];
    const stickGeo = new THREE.CylinderGeometry(0.048, 0.052, 0.62, 10);
    const collarGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.05, 10);
    const wickGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.09, 5);
    const wickMat = new THREE.MeshBasicMaterial({ color: 0x2f2a25 });
    const flameOuterGeo = new THREE.ConeGeometry(0.072, 0.24, 8);
    const flameOuterMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.92,
    });
    const flameCoreGeo = new THREE.ConeGeometry(0.036, 0.14, 7);
    const flameCoreMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
    const haloMat = new THREE.SpriteMaterial({
      map: flameHaloTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
    });

    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + 0.32;
      const r = 0.78;
      const cx = Math.cos(angle) * r;
      const cz = Math.sin(angle) * r;

      const cGroup = new THREE.Group();
      cGroup.position.set(cx, 1.79, cz);

      const stick = new THREE.Mesh(stickGeo, candleMats[i % candleMats.length]);
      stick.position.y = 0.31;
      stick.userData = { type: "cake" };
      cGroup.add(stick);
      staticClickables.push(stick);

      const goldCollar = new THREE.Mesh(collarGeo, brushedGoldMat);
      goldCollar.position.y = 0.03;
      cGroup.add(goldCollar);

      const wick = new THREE.Mesh(wickGeo, wickMat);
      wick.position.y = 0.65;
      cGroup.add(wick);

      const flameOuter = new THREE.Mesh(flameOuterGeo, flameOuterMat);
      flameOuter.position.y = 0.79;
      flameOuter.userData = { type: "cake" };
      cGroup.add(flameOuter);
      staticClickables.push(flameOuter);

      const flameCore = new THREE.Mesh(flameCoreGeo, flameCoreMat);
      flameCore.position.y = 0.76;
      cGroup.add(flameCore);

      const halo = new THREE.Sprite(haloMat);
      halo.scale.set(0.56, 0.56, 0.56);
      halo.position.y = 0.79;
      cGroup.add(halo);

      candleFlames.push({
        outer: flameOuter,
        inner: flameCore,
        halo,
        pos: new THREE.Vector3(cx, 2.58, cz),
        phase: i * 1.35,
      });

      cakeGroup.add(cGroup);
    }

    // ============================================================
    // B. 6 COHESIVE SATIN BALLOONS (Balanced for both Phone & Desktop!)
    // ============================================================
    const balloons: BalloonEntry[] = [];
    const balloonConfigs = [
      { pos: [-3.05, 2.55, -0.7], color: 0xa4bc9c, scale: 0.96 },
      { pos: [-2.45, 3.65, -1.6], color: 0xd4a373, scale: 0.86 },
      { pos: [-3.45, 1.55, 0.35], color: 0xf5efe4, scale: 0.8 },
      { pos: [3.1, 2.65, -0.65], color: 0xc99c62, scale: 0.95 },
      { pos: [2.5, 3.7, -1.55], color: 0x8ea788, scale: 0.85 },
      { pos: [3.45, 1.6, 0.4], color: 0xead4be, scale: 0.8 },
    ];

    const balloonSphereGeo = new THREE.SphereGeometry(0.6, 18, 14);
    const balloonKnotGeo = new THREE.ConeGeometry(0.08, 0.12, 8);
    const balloonStringGeo = new THREE.CylinderGeometry(0.008, 0.008, 2.5, 5);
    const balloonStringMat = new THREE.MeshBasicMaterial({
      color: 0xc49a62,
      transparent: true,
      opacity: 0.45,
    });

    balloonConfigs.forEach((cfg, idx) => {
      const bGroup = new THREE.Group();
      bGroup.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);

      const mat = new THREE.MeshStandardMaterial({
        color: cfg.color,
        roughness: 0.3,
        metalness: 0.16,
      });

      const sphere = new THREE.Mesh(balloonSphereGeo, mat);
      sphere.scale.set(0.92 * cfg.scale, 1.14 * cfg.scale, 0.92 * cfg.scale);
      sphere.userData = { type: "balloon", index: idx };
      bGroup.add(sphere);
      staticClickables.push(sphere);

      const knot = new THREE.Mesh(balloonKnotGeo, mat);
      knot.position.y = -0.68 * cfg.scale;
      knot.rotation.x = Math.PI;
      bGroup.add(knot);

      const stringMesh = new THREE.Mesh(balloonStringGeo, balloonStringMat);
      stringMesh.position.y = -1.92 * cfg.scale;
      bGroup.add(stringMesh);

      scene.add(bGroup);
      balloons.push({
        group: bGroup,
        baseY: cfg.pos[1],
        phase: idx * 1.15,
        popped: false,
        respawnAt: 0,
        respawnScale: 1,
      });
    });

    // ============================================================
    // C. REAL-TIME DYNAMIC GIFTS GROUP (Max 20 latest gifts on stage!)
    // ============================================================
    const giftsRoot = new THREE.Group();
    scene.add(giftsRoot);
    const managedGifts = new Map<string, ManagedGift>();

    // ============================================================
    // D. ZERO-ALLOCATION DUST, FIREWORKS & POOLED CONFETTI
    // ============================================================
    const dustCount = 72;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = (Math.random() - 0.5) * 16;
      dustPositions[i * 3 + 1] = -1.0 + Math.random() * 8.5;
      dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 12;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(dustPositions, 3)
    );
    const dustMat = new THREE.PointsMaterial({
      size: 0.14,
      map: sparkTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);

    // Pooled confetti geometry & materials (zero per-click GPU shader compile!)
    const sharedConfettiGeo = new THREE.PlaneGeometry(0.15, 0.08);
    const sharedConfettiMats = [
      0x7b9a74, 0xd4ad6a, 0xc48b59, 0xe5b9ad, 0x4b433b,
    ].map(
      (hex) =>
        new THREE.MeshBasicMaterial({
          color: hex,
          side: THREE.DoubleSide,
        })
    );

    const activeBursts: BurstEntry[] = [];
    const activeParticles: ParticleEntry[] = [];

    function spawnFirework(origin: THREE.Vector3, count = 48, spread = 1.0) {
      const actualCount = isMobileViewport ? Math.min(count, 36) : count;
      const positions = new Float32Array(actualCount * 3);
      const colors = new Float32Array(actualCount * 3);
      const velocities: THREE.Vector3[] = [];

      const palette = [0x668561, 0xc48b59, 0xd49b3e, 0x8ea788, 0xc97f66, 0x9c7248];
      const c1 = new THREE.Color(
        palette[Math.floor(Math.random() * palette.length)]
      );
      const c2 = new THREE.Color(
        palette[Math.floor(Math.random() * palette.length)]
      );

      for (let i = 0; i < actualCount; i++) {
        positions[i * 3] = origin.x;
        positions[i * 3 + 1] = origin.y;
        positions[i * 3 + 2] = origin.z;

        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const speed = (0.055 + Math.random() * 0.13) * spread;

        velocities.push(
          new THREE.Vector3(
            Math.sin(phi) * Math.cos(theta) * speed,
            Math.cos(phi) * speed + 0.024,
            Math.sin(phi) * Math.sin(theta) * speed
          )
        );

        const c = i % 2 === 0 ? c1 : c2;
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

      const mat = new THREE.PointsMaterial({
        size: 0.25,
        map: sparkTex,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        opacity: 0.95,
      });

      const points = new THREE.Points(geo, mat);
      scene.add(points);
      activeBursts.push({ points, velocities, life: 1.0, decay: 0.017 });
      birthdayAudio.sfxSparkle();
    }

    function spawnConfetti(origin: THREE.Vector3, count = 14) {
      const actualCount = isMobileViewport ? Math.min(count, 10) : count;
      for (let i = 0; i < actualCount; i++) {
        const mat = sharedConfettiMats[i % sharedConfettiMats.length];
        const mesh = new THREE.Mesh(sharedConfettiGeo, mat);
        mesh.position.copy(origin);
        scene.add(mesh);

        activeParticles.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 0.17,
            0.07 + Math.random() * 0.13,
            (Math.random() - 0.5) * 0.17
          ),
          rotVel: new THREE.Vector3(
            (Math.random() - 0.5) * 0.22,
            (Math.random() - 0.5) * 0.22,
            (Math.random() - 0.5) * 0.22
          ),
          life: 1.0,
          decay: 0.013,
          gravity: 0.0033,
          shared: true,
          material: mat,
        });
      }
    }

    function spawnCandleSmoke() {
      candleFlames.forEach((f) => {
        for (let i = 0; i < 4; i++) {
          const mat = new THREE.SpriteMaterial({
            map: smokeTex,
            transparent: true,
            depthWrite: false,
            opacity: 0.6,
          });
          const sp = new THREE.Sprite(mat);
          sp.scale.set(0.28, 0.28, 0.28);
          sp.position
            .copy(f.pos)
            .add(
              new THREE.Vector3(
                (Math.random() - 0.5) * 0.12,
                Math.random() * 0.2,
                (Math.random() - 0.5) * 0.12
              )
            );
          scene.add(sp);
          activeParticles.push({
            mesh: sp,
            vel: new THREE.Vector3(
              (Math.random() - 0.5) * 0.01,
              0.025 + Math.random() * 0.014,
              (Math.random() - 0.5) * 0.01
            ),
            rotVel: null,
            life: 1.0,
            decay: 0.014,
            gravity: -0.0003,
            shared: false,
            material: mat,
          });
        }
      });
    }

    function launchFireworkShow() {
      const spots = [
        new THREE.Vector3(-2.3, 3.85, -0.4),
        new THREE.Vector3(2.4, 4.1, 0.2),
        new THREE.Vector3(0.0, 4.55, -0.9),
      ];
      spots.forEach((pos, i) => {
        window.setTimeout(() => {
          spawnFirework(pos, 52, 1.0);
          spawnConfetti(pos, 12);
        }, i * 210);
      });
      callbacksRef.current.onFireworkLaunch?.();
    }

    // Sync up to MAX_STAGE_GIFTS (20) latest real-time wishes into 3D gifts
    let hasSyncedOnce = false;

    function syncWishesTo3D(items: BirthdayWish[]) {
      // Pick up to 20 newest wishes, then sort chronologically for stable slot positions
      const newest20 = [...items]
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, MAX_STAGE_GIFTS)
        .sort((a, b) => a.createdAtMs - b.createdAtMs);

      const validIds = new Set(newest20.map((w) => w.id));

      // Remove gifts that were deleted or rotated beyond the 20-gift stage cap
      managedGifts.forEach((entry, id) => {
        if (!validIds.has(id)) {
          giftsRoot.remove(entry.group);
          managedGifts.delete(id);
        }
      });

      newest20.forEach((wish, slotIdx) => {
        const existing = managedGifts.get(wish.id);
        const slot = getGiftSlotTransform(slotIdx);

        if (existing) {
          existing.wish = wish;
          existing.slotIndex = slotIdx;
          existing.group.position.x = slot.x;
          existing.group.position.z = slot.z;
          existing.group.rotation.y = slot.rotY;
          return;
        }

        const built = buildGiftModel(
          wish.giftModelIndex,
          wish.id,
          giftShadowMat
        );
        built.group.position.set(
          slot.x,
          hasSyncedOnce ? FLOOR_Y + 2.2 : FLOOR_Y,
          slot.z
        );
        built.group.rotation.y = slot.rotY;
        if (hasSyncedOnce) {
          built.group.scale.setScalar(0.15);
        }
        giftsRoot.add(built.group);

        managedGifts.set(wish.id, {
          wish,
          slotIndex: slotIdx,
          group: built.group,
          lidGroup: built.lidGroup,
          lidBaseY: built.lidBaseY,
          hitMeshes: built.hitMeshes,
          dropProgress: hasSyncedOnce ? 0 : 1,
          hopTimer: 0,
          baseY: FLOOR_Y,
        });

        if (hasSyncedOnce) {
          spawnFirework(
            new THREE.Vector3(slot.x, FLOOR_Y + 1.35, slot.z),
            42,
            0.82
          );
          spawnConfetti(new THREE.Vector3(slot.x, FLOOR_Y + 1.25, slot.z), 10);
        }
      });

      hasSyncedOnce = true;
    }

    function applyCandles(lit: boolean, withEffects: boolean) {
      candleFlames.forEach((f) => {
        f.outer.visible = lit;
        f.inner.visible = lit;
        f.halo.visible = lit;
      });
      if (!lit) {
        candleLight.intensity = 0;
        if (withEffects) {
          spawnCandleSmoke();
          birthdayAudio.sfxBlowWish();
          launchFireworkShow();
        }
      } else {
        candleLight.intensity = 1.3;
        if (withEffects) {
          birthdayAudio.sfxSparkle();
        }
      }
    }

    // ============================================================
    // E. RESPONSIVE CAMERA ORBIT + PINCH ZOOM + RAYCASTING
    // ============================================================
    let baseView = { ...initialView };
    const camState = {
      radius: baseView.radius,
      theta: baseView.theta,
      phi: baseView.phi,
      targetX: baseView.targetX,
      targetY: baseView.targetY,
    };
    const targetCam = { ...camState };

    let isDragging = false;
    let downPos = { x: 0, y: 0 };
    let prevPos = { x: 0, y: 0 };
    const activePointers = new Map<number, { x: number; y: number }>();
    let lastPinchDist = 0;

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();

    function handleSceneClick(clientX: number, clientY: number) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNDC, camera);

      const allGiftMeshes: THREE.Mesh[] = [];
      managedGifts.forEach((g) => allGiftMeshes.push(...g.hitMeshes));
      const hits = raycaster.intersectObjects(
        [...allGiftMeshes, ...staticClickables],
        false
      );

      if (hits.length > 0) {
        const data = hits[0].object.userData as {
          type?: string;
          index?: number;
          wishId?: string;
        };

        if (data.type === "gift" && data.wishId) {
          const entry = managedGifts.get(data.wishId);
          if (entry) {
            entry.hopTimer = 1.0;
            const burstOrigin = entry.group.position
              .clone()
              .add(new THREE.Vector3(0, 0.9, 0));
            spawnFirework(burstOrigin, 38, 0.75);
            spawnConfetti(burstOrigin, 10);
            callbacksRef.current.onSelectGift(entry.wish);
          }
          return;
        }

        if (data.type === "balloon" && typeof data.index === "number") {
          const b = balloons[data.index];
          if (b && !b.popped) {
            b.popped = true;
            b.group.visible = false;
            b.respawnAt = performance.now() + 4500;
            b.respawnScale = 0.05;
            const popPos = b.group.position.clone();
            spawnFirework(popPos, 36, 0.75);
            spawnConfetti(popPos, 10);
            birthdayAudio.sfxSoftPop();
            callbacksRef.current.onBalloonPop?.();
          }
          return;
        }

        if (data.type === "cake") {
          const next = !candlesLitRef.current;
          candlesLitRef.current = next;
          callbacksRef.current.onCandlesChange(next);
          applyCandles(next, true);
          return;
        }
      }

      _rayDir.copy(raycaster.ray.direction);
      _burstPos.copy(camera.position).add(_rayDir.multiplyScalar(10.5));
      spawnFirework(_burstPos.clone(), 46, 0.9);
      spawnConfetti(_burstPos.clone(), 10);
      callbacksRef.current.onFireworkLaunch?.();
    }

    const onPointerDown = (e: PointerEvent) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        isDragging = true;
        downPos = { x: e.clientX, y: e.clientY };
        prevPos = { x: e.clientX, y: e.clientY };
      } else if (activePointers.size === 2) {
        isDragging = false;
        const pts = Array.from(activePointers.values());
        lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (lastPinchDist > 0) {
          const delta = (lastPinchDist - dist) * 0.03;
          targetCam.radius = Math.max(
            7.2,
            Math.min(23.0, targetCam.radius + delta)
          );
        }
        lastPinchDist = dist;
        return;
      }
      if (!isDragging) return;
      const dx = e.clientX - prevPos.x;
      const dy = e.clientY - prevPos.y;
      prevPos = { x: e.clientX, y: e.clientY };
      targetCam.theta -= dx * 0.007;
      targetCam.phi = Math.max(
        0.52,
        Math.min(1.52, targetCam.phi - dy * 0.006)
      );
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasSingle = activePointers.size === 1 && isDragging;
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) lastPinchDist = 0;
      if (!wasSingle) return;
      isDragging = false;
      const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (moved < 7) {
        handleSceneClick(e.clientX, e.clientY);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetCam.radius = Math.max(
        7.2,
        Math.min(23.0, targetCam.radius + e.deltaY * 0.007)
      );
    };

    const domEl = renderer.domElement;
    domEl.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    domEl.addEventListener("wheel", onWheel, { passive: false });

    const onContextLost = (e: Event) => e.preventDefault();
    const onContextRestored = () => renderer.render(scene, camera);
    domEl.addEventListener("webglcontextlost", onContextLost);
    domEl.addEventListener("webglcontextrestored", onContextRestored);

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      baseView = computeResponsiveView(w, h);
      camera.fov = baseView.fov;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      targetCam.radius = baseView.radius;
      targetCam.targetY = baseView.targetY;
      targetCam.phi = baseView.phi;
    };
    window.addEventListener("resize", onResize);

    sceneApiRef.current = {
      syncWishes: syncWishesTo3D,
      applyCandles,
      launchShow: launchFireworkShow,
      resetCam: () => {
        targetCam.radius = baseView.radius;
        targetCam.theta = baseView.theta;
        targetCam.phi = baseView.phi;
        targetCam.targetX = baseView.targetX;
        targetCam.targetY = baseView.targetY;
      },
      setCamOffset: (tx: number) => {
        targetCam.targetX = tx;
      },
      focusGiftById: (wishId: string) => {
        const entry = managedGifts.get(wishId);
        if (!entry) return;
        entry.hopTimer = 1.0;
        const angle = Math.atan2(
          entry.group.position.x,
          entry.group.position.z
        );
        targetCam.theta = angle;
        targetCam.radius = Math.max(9.2, baseView.radius * 0.78);
      },
    };

    syncWishesTo3D(wishesRef.current);
    applyCandles(candlesLitRef.current, false);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ============================================================
    // F. SMOOTH HIGH-FPS RENDER LOOP
    // ============================================================
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.08);
      const t = clock.getElapsedTime();
      const nowMs = performance.now();

      const lambda = 8.0;
      camState.theta = THREE.MathUtils.damp(
        camState.theta,
        targetCam.theta,
        lambda,
        dt
      );
      camState.phi = THREE.MathUtils.damp(
        camState.phi,
        targetCam.phi,
        lambda,
        dt
      );
      camState.radius = THREE.MathUtils.damp(
        camState.radius,
        targetCam.radius,
        lambda,
        dt
      );
      camState.targetX = THREE.MathUtils.damp(
        camState.targetX,
        targetCam.targetX,
        7.0,
        dt
      );
      camState.targetY = THREE.MathUtils.damp(
        camState.targetY,
        targetCam.targetY,
        7.0,
        dt
      );

      const sinPhi = Math.sin(camState.phi);
      camera.position.set(
        camState.targetX + camState.radius * sinPhi * Math.sin(camState.theta),
        camState.targetY + camState.radius * Math.cos(camState.phi),
        camState.radius * sinPhi * Math.cos(camState.theta)
      );
      camera.lookAt(camState.targetX, camState.targetY, 0);

      if (candlesLitRef.current && !prefersReducedMotion) {
        candleLight.intensity = 1.24 + Math.sin(t * 11) * 0.11;
        candleFlames.forEach((f) => {
          const fl = 0.93 + Math.sin(t * 10 + f.phase) * 0.1;
          f.outer.scale.set(1, fl, 1);
          f.inner.scale.set(1, fl * 0.96, 1);
          f.outer.rotation.z = Math.sin(t * 6 + f.phase) * 0.05;
        });
      }

      balloons.forEach((b) => {
        if (b.popped) {
          if (nowMs >= b.respawnAt) {
            b.popped = false;
            b.group.visible = true;
            b.respawnScale = 0.08;
            b.group.scale.setScalar(0.08);
          }
          return;
        }
        if (b.respawnScale < 1) {
          b.respawnScale = Math.min(1, b.respawnScale + dt * 2.6);
          const easeOut = 1 - Math.pow(1 - b.respawnScale, 3);
          b.group.scale.setScalar(easeOut);
        }
        if (!prefersReducedMotion) {
          b.group.position.y = b.baseY + Math.sin(t * 1.1 + b.phase) * 0.16;
          b.group.rotation.z = Math.sin(t * 0.85 + b.phase) * 0.038;
        }
      });

      managedGifts.forEach((g) => {
        if (g.dropProgress < 1) {
          g.dropProgress = Math.min(1, g.dropProgress + dt * 2.0);
          const p = g.dropProgress;
          const bounce =
            p < 0.7
              ? 1 - Math.pow(1 - p / 0.7, 2)
              : 1 + Math.sin(((p - 0.7) / 0.3) * Math.PI) * 0.08;
          g.group.position.y = THREE.MathUtils.lerp(
            g.baseY + 2.1,
            g.baseY,
            Math.min(1, bounce)
          );
          g.group.scale.setScalar(
            THREE.MathUtils.lerp(0.15, 1.0, Math.min(1, bounce))
          );
        }

        if (g.hopTimer > 0) {
          g.hopTimer = Math.max(0, g.hopTimer - dt * 1.4);
          const wave = Math.sin(g.hopTimer * Math.PI);
          g.group.position.y = g.baseY + wave * 0.4;
          g.lidGroup.position.y = g.lidBaseY + wave * 0.42;
          g.lidGroup.rotation.z = wave * 0.25;
        } else if (g.dropProgress >= 1) {
          g.group.position.y = g.baseY;
          g.lidGroup.position.y = g.lidBaseY;
          g.lidGroup.rotation.z = 0;
        }
      });

      // Zero-cost dust drift (single matrix rotate, no vertex buffer upload!)
      if (!prefersReducedMotion) {
        dustPoints.rotation.y += dt * 0.04;
      }

      const stepScale = dt * 60;
      for (let i = activeBursts.length - 1; i >= 0; i--) {
        const b = activeBursts[i];
        const pos = b.points.geometry.attributes.position.array as Float32Array;
        for (let j = 0; j < b.velocities.length; j++) {
          const v = b.velocities[j];
          v.y -= 0.0019 * stepScale;
          v.multiplyScalar(Math.pow(0.982, stepScale));
          pos[j * 3] += v.x * stepScale;
          pos[j * 3 + 1] += v.y * stepScale;
          pos[j * 3 + 2] += v.z * stepScale;
        }
        b.points.geometry.attributes.position.needsUpdate = true;
        b.life -= b.decay * stepScale;
        (b.points.material as THREE.PointsMaterial).opacity = Math.max(
          0,
          b.life
        );
        if (b.life <= 0) {
          scene.remove(b.points);
          b.points.geometry.dispose();
          (b.points.material as THREE.Material).dispose();
          activeBursts.splice(i, 1);
        }
      }

      for (let i = activeParticles.length - 1; i >= 0; i--) {
        const p = activeParticles[i];
        p.vel.y -= p.gravity * stepScale;
        p.mesh.position.addScaledVector(p.vel, stepScale);
        if (p.rotVel) {
          p.mesh.rotation.x += p.rotVel.x * stepScale;
          p.mesh.rotation.y += p.rotVel.y * stepScale;
          p.mesh.rotation.z += p.rotVel.z * stepScale;
        }
        p.life -= p.decay * stepScale;
        if (p.shared) {
          const s = Math.max(0.01, p.life);
          p.mesh.scale.setScalar(s);
        } else if ("opacity" in p.material) {
          (p.material as THREE.SpriteMaterial).opacity = Math.max(0, p.life);
        }
        if (p.life <= 0) {
          scene.remove(p.mesh);
          if (!p.shared) p.material.dispose();
          activeParticles.splice(i, 1);
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      sceneApiRef.current = null;

      domEl.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      domEl.removeEventListener("wheel", onWheel);
      domEl.removeEventListener("webglcontextlost", onContextLost);
      domEl.removeEventListener("webglcontextrestored", onContextRestored);
      window.removeEventListener("resize", onResize);

      envTex.dispose();
      shadowTex.dispose();
      flameHaloTex.dispose();
      sparkTex.dispose();
      smokeTex.dispose();
      giftShadowMat.dispose();
      sharedConfettiGeo.dispose();
      sharedConfettiMats.forEach((m) => m.dispose());
      renderer.dispose();
      if (domEl.parentNode === container) {
        container.removeChild(domEl);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="fixed inset-0 z-0 flex items-center justify-center bg-[#FAF7F0] p-6 text-center">
        <div className="pastel-panel max-w-md rounded-3xl p-8">
          <h2 className="font-editorial text-3xl font-semibold text-[#2F2A25]">
            Panggung 3D Sedang Beristirahat
          </h2>
          <p className="mt-2 text-sm text-[#6C655D]">
            Perangkat ini tidak mendukung WebGL saat ini, namun kamu tetap bisa
            membaca dan mengirim ucapan ulang tahun ke-18 untuk Dhitya.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      aria-label="Panggung 3D Perayaan Ulang Tahun ke-18 Dhitya"
      className="fixed inset-0 z-0 h-full w-full cursor-grab touch-none active:cursor-grabbing"
    />
  );
});
