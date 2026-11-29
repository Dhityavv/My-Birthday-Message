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
import { buildGiftModel, getGiftSlotTransform } from "./giftModels";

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
  dropProgress: number; // 0..1 entry animation
  hopTimer: number; // >0 playful hop & lid open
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
  material: THREE.Material;
  geometry?: THREE.BufferGeometry;
}

const FLOOR_Y = -1.68;
const INITIAL_VIEW = {
  radius: 11.6,
  theta: 0.14,
  phi: 1.21,
  targetX: 0,
  targetY: 0.35,
};

// Reusable math scratchpad (zero GC inside animation loop)
const _rayDir = new THREE.Vector3();
const _burstPos = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function makeRadialTexture(stops: [number, string][]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(([pos, col]) => g.addColorStop(pos, col));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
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

  // Refs synced from React props without rebuilding WebGL scene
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

  // Scene bridge methods populated once on mount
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

  // Sync wishes array into live 3D gifts
  useEffect(() => {
    sceneApiRef.current?.syncWishes(wishes);
  }, [wishes]);

  // Sync external candlesLit prop changes
  useEffect(() => {
    if (candlesLitRef.current !== candlesLit) {
      candlesLitRef.current = candlesLit;
      sceneApiRef.current?.applyCandles(candlesLit, true);
    }
  }, [candlesLit]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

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

    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xf5f1e6, 0.017);

    // Mandatory studio environment reflections (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      43,
      (container.clientWidth || window.innerWidth) /
        (container.clientHeight || window.innerHeight),
      0.1,
      120
    );

    // 3-Point Warm Pastel Studio Lighting
    const hemiLight = new THREE.HemisphereLight(0xfffdf8, 0xd8dfd4, 0.92);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff3de, 1.05);
    keyLight.position.set(7.5, 13.5, 9);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 32;
      keyLight.shadow.camera.left = -9;
      keyLight.shadow.camera.right = 9;
      keyLight.shadow.camera.top = 9;
      keyLight.shadow.camera.bottom = -9;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe5d0b1, 0.58);
    rimLight.position.set(-8.5, 6.5, -7.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xeaf2e7, 0.42);
    fillLight.position.set(-5, 4, 8);
    scene.add(fillLight);

    const candleLight = new THREE.PointLight(0xffb85c, 1.35, 12);
    candleLight.position.set(0, 3.65, 0);
    scene.add(candleLight);

    // Procedural radial textures
    const shadowTex = makeRadialTexture([
      [0, "rgba(47, 42, 37, 0.24)"],
      [0.52, "rgba(47, 42, 37, 0.09)"],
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
      [0, "rgba(130, 126, 118, 0.45)"],
      [0.6, "rgba(155, 150, 142, 0.14)"],
      [1, "rgba(155, 150, 142, 0)"],
    ]);

    // Ground stage + subtle matcha-brass architectural rings
    const floorShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(14.5, 14.5),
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
      new THREE.RingGeometry(3.05, 3.1, 96),
      new THREE.MeshBasicMaterial({
        color: 0xb7c6b1,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
      })
    );
    stageRingInner.rotation.x = -Math.PI / 2;
    stageRingInner.position.y = FLOOR_Y + 0.01;
    scene.add(stageRingInner);

    const stageRingOuter = new THREE.Mesh(
      new THREE.RingGeometry(4.45, 4.5, 96),
      new THREE.MeshBasicMaterial({
        color: 0xc99c62,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      })
    );
    stageRingOuter.rotation.x = -Math.PI / 2;
    stageRingOuter.position.y = FLOOR_Y + 0.012;
    scene.add(stageRingOuter);

    // ============================================================
    // A. UPGRADED 3-TIER PATISSERIE CAKE (Matcha, Vanilla, Caramel)
    // ============================================================
    const cakeGroup = new THREE.Group();
    scene.add(cakeGroup);

    const staticClickables: THREE.Mesh[] = [];

    const travertineMat = new THREE.MeshStandardMaterial({
      color: 0xf4ede1,
      roughness: 0.48,
      metalness: 0.04,
    });

    const brushedGoldMat = new THREE.MeshPhysicalMaterial({
      color: 0xd9b36c,
      emissive: 0x5c3e10,
      emissiveIntensity: 0.1,
      metalness: 0.85,
      roughness: 0.2,
      clearcoat: 0.3,
    });

    // Travertine pedestal
    const standBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 1.38, 0.22, 44),
      travertineMat
    );
    standBase.position.y = -1.56;
    standBase.receiveShadow = true;
    cakeGroup.add(standBase);

    const standStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.43, 0.44, 32),
      brushedGoldMat
    );
    standStem.position.y = -1.27;
    cakeGroup.add(standStem);

    const standPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(2.68, 2.56, 0.16, 56),
      travertineMat
    );
    standPlate.position.y = -1.03;
    standPlate.receiveShadow = true;
    cakeGroup.add(standPlate);

    const plateTrim = new THREE.Mesh(
      new THREE.TorusGeometry(2.65, 0.032, 12, 80),
      brushedGoldMat
    );
    plateTrim.rotation.x = Math.PI / 2;
    plateTrim.position.y = -1.01;
    cakeGroup.add(plateTrim);

    function addPatisserieTier(
      radius: number,
      height: number,
      yPos: number,
      cakeHex: number,
      glazeHex: number,
      pearls: number
    ) {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius * 1.015, height, 48),
        new THREE.MeshStandardMaterial({
          color: cakeHex,
          roughness: 0.56,
          metalness: 0.02,
        })
      );
      body.position.y = yPos;
      body.castShadow = true;
      body.receiveShadow = true;
      body.userData = { type: "cake" };
      cakeGroup.add(body);
      staticClickables.push(body);

      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 1.01, radius * 1.01, 0.11, 48),
        new THREE.MeshStandardMaterial({
          color: glazeHex,
          roughness: 0.32,
          metalness: 0.06,
        })
      );
      cap.position.y = yPos + height / 2 + 0.02;
      cap.userData = { type: "cake" };
      cakeGroup.add(cap);
      staticClickables.push(cap);

      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 1.022, radius * 1.022, 0.062, 48),
        brushedGoldMat
      );
      band.position.y = yPos - height / 2 + 0.04;
      cakeGroup.add(band);

      const pearlGeo = new THREE.SphereGeometry(0.078, 12, 12);
      const pearlMat = new THREE.MeshStandardMaterial({
        color: 0xfffcf6,
        roughness: 0.38,
      });
      for (let i = 0; i < pearls; i++) {
        const a = (i / pearls) * Math.PI * 2;
        const p = new THREE.Mesh(pearlGeo, pearlMat);
        p.position.set(
          Math.cos(a) * (radius * 1.005),
          yPos + height / 2 + 0.04,
          Math.sin(a) * (radius * 1.005)
        );
        cakeGroup.add(p);
      }

      // Soft caramel glaze drip beads around rim
      const dripGeo = new THREE.CapsuleGeometry(0.042, 0.11, 6, 8);
      const dripMat = new THREE.MeshStandardMaterial({
        color: glazeHex,
        roughness: 0.28,
      });
      const drips = Math.floor(pearls * 0.65);
      for (let i = 0; i < drips; i++) {
        const a = (i / drips) * Math.PI * 2 + 0.18;
        const d = new THREE.Mesh(dripGeo, dripMat);
        const dropLen = 0.08 + ((i * 37) % 10) * 0.015;
        d.scale.set(1, 0.8 + dropLen * 3, 1);
        d.position.set(
          Math.cos(a) * (radius * 1.012),
          yPos + height / 2 - 0.07 - dropLen * 0.4,
          Math.sin(a) * (radius * 1.012)
        );
        cakeGroup.add(d);
      }
    }

    // Matcha cream, vanilla buttercream, and soft caramel patisserie tiers
    addPatisserieTier(2.06, 1.02, -0.44, 0xf8f3e9, 0xd8e2d2, 26);
    addPatisserieTier(1.52, 0.9, 0.53, 0xe7efe2, 0xe7caa8, 20);
    addPatisserieTier(1.06, 0.76, 1.37, 0xfbf7ef, 0xd9e4d3, 14);

    // Delicate dragees & matcha leaf accents on top tier
    const drageeColors = [0xd8b26e, 0x7e9d78, 0xc48b59, 0xfbf6ee];
    const drageeGeo = new THREE.SphereGeometry(0.044, 10, 10);
    for (let i = 0; i < 24; i++) {
      const d = new THREE.Mesh(
        drageeGeo,
        new THREE.MeshStandardMaterial({
          color: drageeColors[i % drageeColors.length],
          metalness: i % 4 === 0 ? 0.8 : 0.1,
          roughness: 0.25,
        })
      );
      const r = 0.24 + (i % 5) * 0.14;
      const a = i * 1.15;
      d.position.set(Math.cos(a) * r, 1.82, Math.sin(a) * r);
      cakeGroup.add(d);
    }

    // Sculptural brushed-gold "18" topper
    const topperGroup = new THREE.Group();
    topperGroup.position.set(0, 2.28, 0);
    cakeGroup.add(topperGroup);

    const oneGroup = new THREE.Group();
    oneGroup.position.x = -0.46;
    const oneStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 1.02, 20),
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
      new THREE.TorusGeometry(0.26, 0.082, 18, 36),
      brushedGoldMat
    );
    eightLow.position.y = 0.31;
    eightGroup.add(eightLow);
    const eightHigh = new THREE.Mesh(
      new THREE.TorusGeometry(0.215, 0.078, 18, 36),
      brushedGoldMat
    );
    eightHigh.position.y = 0.76;
    eightGroup.add(eightHigh);
    topperGroup.add(eightGroup);

    const pinGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.65, 8);
    const pin1 = new THREE.Mesh(pinGeo, brushedGoldMat);
    pin1.position.set(-0.46, -0.28, 0);
    topperGroup.add(pin1);
    const pin2 = new THREE.Mesh(pinGeo, brushedGoldMat);
    pin2.position.set(0.3, -0.28, 0);
    topperGroup.add(pin2);

    // 6 Slender Matcha & Vanilla Taper Candles
    const candleFlames: {
      outer: THREE.Mesh;
      inner: THREE.Mesh;
      halo: THREE.Sprite;
      pos: THREE.Vector3;
      phase: number;
    }[] = [];
    const candleShades = [
      0xfffcf6, 0xd8e4d2, 0xf2dfc8, 0xfffcf6, 0xd8e4d2, 0xf2dfc8,
    ];

    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + 0.32;
      const r = 0.78;
      const cx = Math.cos(angle) * r;
      const cz = Math.sin(angle) * r;

      const cGroup = new THREE.Group();
      cGroup.position.set(cx, 1.79, cz);

      const stick = new THREE.Mesh(
        new THREE.CylinderGeometry(0.048, 0.052, 0.62, 16),
        new THREE.MeshStandardMaterial({
          color: candleShades[i],
          roughness: 0.42,
        })
      );
      stick.position.y = 0.31;
      stick.userData = { type: "cake" };
      cGroup.add(stick);
      staticClickables.push(stick);

      const goldCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.05, 14),
        brushedGoldMat
      );
      goldCollar.position.y = 0.03;
      cGroup.add(goldCollar);

      const wick = new THREE.Mesh(
        new THREE.CylinderGeometry(0.009, 0.009, 0.09, 6),
        new THREE.MeshBasicMaterial({ color: 0x2f2a25 })
      );
      wick.position.y = 0.65;
      cGroup.add(wick);

      const flameOuter = new THREE.Mesh(
        new THREE.ConeGeometry(0.072, 0.24, 12),
        new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.92,
        })
      );
      flameOuter.position.y = 0.79;
      flameOuter.userData = { type: "cake" };
      cGroup.add(flameOuter);
      staticClickables.push(flameOuter);

      const flameCore = new THREE.Mesh(
        new THREE.ConeGeometry(0.036, 0.14, 10),
        new THREE.MeshBasicMaterial({ color: 0xfffbeb })
      );
      flameCore.position.y = 0.76;
      cGroup.add(flameCore);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: flameHaloTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.78,
        })
      );
      halo.scale.set(0.58, 0.58, 0.58);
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
    // B. 6 SATIN PASTEL BALLOONS (Matcha, Vanilla, Caramel Palette)
    // ============================================================
    const balloons: BalloonEntry[] = [];
    const balloonConfigs = [
      { pos: [-4.2, 2.4, -0.8], color: 0xa4bc9c, scale: 1.02 }, // Matcha Sage
      { pos: [-3.35, 3.35, -1.95], color: 0xd4a373, scale: 0.9 }, // Soft Caramel
      { pos: [-4.7, 1.4, 0.55], color: 0xf5efe4, scale: 0.85 }, // Vanilla Pearl
      { pos: [4.25, 2.5, -0.75], color: 0xc99c62, scale: 1.0 }, // Warm Honey Gold
      { pos: [3.45, 3.45, -1.85], color: 0x8ea788, scale: 0.88 }, // Eucalyptus Sage
      { pos: [4.7, 1.48, 0.6], color: 0xead4be, scale: 0.85 }, // Cream Caramel
    ];

    balloonConfigs.forEach((cfg, idx) => {
      const bGroup = new THREE.Group();
      bGroup.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);

      const mat = new THREE.MeshPhysicalMaterial({
        color: cfg.color,
        roughness: 0.28,
        metalness: 0.14,
        clearcoat: 0.45,
        clearcoatRoughness: 0.22,
      });

      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.62 * cfg.scale, 28, 24),
        mat
      );
      sphere.scale.set(0.92, 1.14, 0.92);
      sphere.castShadow = true;
      sphere.userData = { type: "balloon", index: idx };
      bGroup.add(sphere);
      staticClickables.push(sphere);

      const knot = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.13, 10), mat);
      knot.position.y = -0.72 * cfg.scale;
      knot.rotation.x = Math.PI;
      bGroup.add(knot);

      const stringMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.008, 2.7, 6),
        new THREE.MeshBasicMaterial({
          color: 0xc49a62,
          transparent: true,
          opacity: 0.45,
        })
      );
      stringMesh.position.y = -2.05 * cfg.scale;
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
    // C. REAL-TIME DYNAMIC GIFTS GROUP (Starts at 0!)
    // ============================================================
    const giftsRoot = new THREE.Group();
    scene.add(giftsRoot);
    const managedGifts = new Map<string, ManagedGift>();

    // ============================================================
    // D. GOLDEN-MATCHA DUST MOTES & FIREWORKS / CONFETTI
    // ============================================================
    const dustCount = 110;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = (Math.random() - 0.5) * 18;
      dustPositions[i * 3 + 1] = -1.2 + Math.random() * 9.5;
      dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 14;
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
      opacity: 0.5,
      depthWrite: false,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);

    const activeBursts: BurstEntry[] = [];
    const activeParticles: ParticleEntry[] = [];

    function spawnFirework(origin: THREE.Vector3, count = 74, spread = 1.0) {
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const velocities: THREE.Vector3[] = [];

      // Warm Matcha, Caramel, Gold & Blush palette legible on vanilla canvas
      const palette = [0x668561, 0xc48b59, 0xd49b3e, 0x8ea788, 0xc97f66, 0x9c7248];
      const c1 = new THREE.Color(
        palette[Math.floor(Math.random() * palette.length)]
      );
      const c2 = new THREE.Color(
        palette[Math.floor(Math.random() * palette.length)]
      );

      for (let i = 0; i < count; i++) {
        positions[i * 3] = origin.x;
        positions[i * 3 + 1] = origin.y;
        positions[i * 3 + 2] = origin.z;

        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const speed = (0.055 + Math.random() * 0.135) * spread;

        velocities.push(
          new THREE.Vector3(
            Math.sin(phi) * Math.cos(theta) * speed,
            Math.cos(phi) * speed + 0.025,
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
      activeBursts.push({ points, velocities, life: 1.0, decay: 0.015 });
      birthdayAudio.sfxSparkle();
    }

    function spawnConfetti(origin: THREE.Vector3, count = 22) {
      const shades = [0x7b9a74, 0xd4ad6a, 0xc48b59, 0xe5b9ad, 0x4b433b];
      for (let i = 0; i < count; i++) {
        const geo = new THREE.PlaneGeometry(0.15, 0.08);
        const mat = new THREE.MeshStandardMaterial({
          color: shades[i % shades.length],
          metalness: i % 2 === 0 ? 0.55 : 0.08,
          roughness: 0.35,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 1,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(origin);
        scene.add(mesh);

        activeParticles.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 0.18,
            0.07 + Math.random() * 0.14,
            (Math.random() - 0.5) * 0.18
          ),
          rotVel: new THREE.Vector3(
            (Math.random() - 0.5) * 0.22,
            (Math.random() - 0.5) * 0.22,
            (Math.random() - 0.5) * 0.22
          ),
          life: 1.0,
          decay: 0.011,
          gravity: 0.0032,
          material: mat,
          geometry: geo,
        });
      }
    }

    function spawnCandleSmoke() {
      candleFlames.forEach((f) => {
        for (let i = 0; i < 6; i++) {
          const mat = new THREE.SpriteMaterial({
            map: smokeTex,
            transparent: true,
            depthWrite: false,
            opacity: 0.65,
          });
          const sp = new THREE.Sprite(mat);
          sp.scale.set(0.28, 0.28, 0.28);
          sp.position
            .copy(f.pos)
            .add(
              new THREE.Vector3(
                (Math.random() - 0.5) * 0.12,
                Math.random() * 0.22,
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
            decay: 0.012,
            gravity: -0.0003,
            material: mat,
          });
        }
      });
    }

    function launchFireworkShow() {
      const spots = [
        new THREE.Vector3(-2.8, 3.85, -0.5),
        new THREE.Vector3(2.9, 4.15, 0.2),
        new THREE.Vector3(0.0, 4.65, -1.1),
      ];
      spots.forEach((pos, i) => {
        window.setTimeout(() => {
          spawnFirework(pos, 78, 1.05);
          spawnConfetti(pos, 18);
        }, i * 210);
      });
      callbacksRef.current.onFireworkLaunch?.();
    }

    // Sync real-time wishes into 3D gifts
    let hasSyncedOnce = false;

    function syncWishesTo3D(items: BirthdayWish[]) {
      // Chronological order (oldest gets slot 0, newest gets latest slot)
      const ordered = [...items].sort((a, b) => a.createdAtMs - b.createdAtMs);
      const validIds = new Set(ordered.map((w) => w.id));

      // Remove deleted gifts
      managedGifts.forEach((entry, id) => {
        if (!validIds.has(id)) {
          giftsRoot.remove(entry.group);
          entry.group.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.geometry.dispose();
              if (Array.isArray(obj.material)) {
                obj.material.forEach((m) => m.dispose());
              } else {
                obj.material.dispose();
              }
            }
          });
          managedGifts.delete(id);
        }
      });

      ordered.forEach((wish, slotIdx) => {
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

        const built = buildGiftModel(wish.giftModelIndex, wish.id, shadowTex);
        built.group.position.set(
          slot.x,
          hasSyncedOnce ? FLOOR_Y + 2.4 : FLOOR_Y,
          slot.z
        );
        built.group.rotation.y = slot.rotY;
        if (hasSyncedOnce) {
          built.group.scale.setScalar(0.12);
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
          spawnFirework(new THREE.Vector3(slot.x, FLOOR_Y + 1.4, slot.z), 56, 0.85);
          spawnConfetti(new THREE.Vector3(slot.x, FLOOR_Y + 1.3, slot.z), 16);
        }
      });

      hasSyncedOnce = true;
    }

    // Apply candles lit state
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
    // E. SMOOTH DAMPED ORBIT CAMERA + RAYCASTING
    // ============================================================
    const camState = { ...INITIAL_VIEW };
    const targetCam = { ...INITIAL_VIEW };
    let isDragging = false;
    let downPos = { x: 0, y: 0 };
    let prevPos = { x: 0, y: 0 };

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();

    function handleSceneClick(clientX: number, clientY: number) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNDC, camera);

      const allGiftMeshes: THREE.Mesh[] = [];
      managedGifts.forEach((g) => allGiftMeshes.push(...g.hitMeshes));
      const targets = [...allGiftMeshes, ...staticClickables];
      const hits = raycaster.intersectObjects(targets, false);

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
            spawnFirework(burstOrigin, 50, 0.78);
            spawnConfetti(burstOrigin, 16);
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
            spawnFirework(popPos, 44, 0.78);
            spawnConfetti(popPos, 16);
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

      // Empty studio click -> pastel & golden firework
      _rayDir.copy(raycaster.ray.direction);
      _burstPos.copy(camera.position).add(_rayDir.multiplyScalar(10.5));
      spawnFirework(_burstPos.clone(), 70, 0.95);
      spawnConfetti(_burstPos.clone(), 16);
      callbacksRef.current.onFireworkLaunch?.();
    }

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      downPos = { x: e.clientX, y: e.clientY };
      prevPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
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
      if (!isDragging) return;
      isDragging = false;
      const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (moved < 6) {
        handleSceneClick(e.clientX, e.clientY);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetCam.radius = Math.max(
        7.0,
        Math.min(18.5, targetCam.radius + e.deltaY * 0.007)
      );
    };

    const domEl = renderer.domElement;
    domEl.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    domEl.addEventListener("wheel", onWheel, { passive: false });

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    const onContextRestored = () => {
      renderer.render(scene, camera);
    };
    domEl.addEventListener("webglcontextlost", onContextLost);
    domEl.addEventListener("webglcontextrestored", onContextRestored);

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    // Expose imperative bridge
    sceneApiRef.current = {
      syncWishes: syncWishesTo3D,
      applyCandles,
      launchShow: launchFireworkShow,
      resetCam: () => {
        targetCam.radius = INITIAL_VIEW.radius;
        targetCam.theta = INITIAL_VIEW.theta;
        targetCam.phi = INITIAL_VIEW.phi;
        targetCam.targetX = INITIAL_VIEW.targetX;
        targetCam.targetY = INITIAL_VIEW.targetY;
      },
      setCamOffset: (tx: number) => {
        targetCam.targetX = tx;
      },
      focusGiftById: (wishId: string) => {
        const entry = managedGifts.get(wishId);
        if (!entry) return;
        entry.hopTimer = 1.0;
        const angle = Math.atan2(entry.group.position.x, entry.group.position.z);
        targetCam.theta = angle;
        targetCam.radius = 9.5;
      },
    };

    // Initial sync with live wishes & candles state
    syncWishesTo3D(wishesRef.current);
    applyCandles(candlesLitRef.current, false);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ============================================================
    // F. RENDER LOOP (Software-WebGL paced via afterDraw, GPU via rAF)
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

      // Smooth exponential camera damping
      const lambda = 7.5;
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
        6.5,
        dt
      );
      camState.targetY = THREE.MathUtils.damp(
        camState.targetY,
        targetCam.targetY,
        6.5,
        dt
      );

      const sinPhi = Math.sin(camState.phi);
      camera.position.set(
        camState.targetX + camState.radius * sinPhi * Math.sin(camState.theta),
        camState.targetY + camState.radius * Math.cos(camState.phi),
        camState.radius * sinPhi * Math.cos(camState.theta)
      );
      camera.lookAt(camState.targetX, camState.targetY, 0);

      // Gentle candle flame flicker
      if (candlesLitRef.current && !prefersReducedMotion) {
        candleLight.intensity =
          1.22 + Math.sin(t * 12) * 0.12 + Math.cos(t * 17) * 0.07;
        candleFlames.forEach((f) => {
          const fl = 0.93 + Math.sin(t * 11 + f.phase) * 0.11;
          f.outer.scale.set(1, fl, 1);
          f.inner.scale.set(1, fl * 0.96, 1);
          f.outer.rotation.z = Math.sin(t * 6.5 + f.phase) * 0.055;
          f.halo.scale.setScalar(0.55 + Math.sin(t * 9 + f.phase) * 0.05);
        });
      }

      // Balloons gentle bobbing & smooth respawn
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
          b.group.position.y =
            b.baseY + Math.sin(t * 1.1 + b.phase) * 0.17;
          b.group.rotation.z = Math.sin(t * 0.85 + b.phase) * 0.04;
        }
      });

      // Managed gifts entry drop & lid pop spring animation
      managedGifts.forEach((g) => {
        if (g.dropProgress < 1) {
          g.dropProgress = Math.min(1, g.dropProgress + dt * 1.9);
          const p = g.dropProgress;
          // Soft elastic settle
          const bounce =
            p < 0.7
              ? 1 - Math.pow(1 - p / 0.7, 2)
              : 1 + Math.sin(((p - 0.7) / 0.3) * Math.PI) * 0.08;
          g.group.position.y = THREE.MathUtils.lerp(
            g.baseY + 2.3,
            g.baseY,
            Math.min(1, bounce)
          );
          g.group.scale.setScalar(
            THREE.MathUtils.lerp(0.15, 1.0, Math.min(1, bounce))
          );
        }

        if (g.hopTimer > 0) {
          g.hopTimer = Math.max(0, g.hopTimer - dt * 1.35);
          const wave = Math.sin(g.hopTimer * Math.PI);
          g.group.position.y = g.baseY + wave * 0.42;
          g.lidGroup.position.y = g.lidBaseY + wave * 0.44;
          g.lidGroup.rotation.z = wave * 0.26;
        } else if (g.dropProgress >= 1) {
          g.group.position.y = g.baseY;
          g.lidGroup.position.y = g.lidBaseY;
          g.lidGroup.rotation.z = 0;
        }
      });

      // Gentle ambient dust drift
      if (!prefersReducedMotion) {
        const dArr = dustPoints.geometry.attributes.position
          .array as Float32Array;
        for (let i = 0; i < dustCount; i++) {
          dArr[i * 3 + 1] += dt * 0.16;
          if (dArr[i * 3 + 1] > 8.2) dArr[i * 3 + 1] = -1.2;
        }
        dustPoints.geometry.attributes.position.needsUpdate = true;
      }

      // Fireworks update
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

      // Confetti & smoke update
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
        if ("opacity" in p.material) {
          (p.material as THREE.MeshStandardMaterial).opacity = Math.max(
            0,
            p.life
          );
        }
        if (p.life <= 0) {
          scene.remove(p.mesh);
          p.geometry?.dispose();
          p.material.dispose();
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
      domEl.removeEventListener("wheel", onWheel);
      domEl.removeEventListener("webglcontextlost", onContextLost);
      domEl.removeEventListener("webglcontextrestored", onContextRestored);
      window.removeEventListener("resize", onResize);

      envTex.dispose();
      shadowTex.dispose();
      flameHaloTex.dispose();
      sparkTex.dispose();
      smokeTex.dispose();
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
