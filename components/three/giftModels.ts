import * as THREE from "three";

export const MAX_STAGE_GIFTS = 20;

export interface BuiltGiftObject {
  group: THREE.Group;
  lidGroup: THREE.Group;
  lidBaseY: number;
  hitMeshes: THREE.Mesh[];
}

// Shared lightweight PBR materials (zero duplicate shaders across 20 gifts)
const SHARED_MATERIALS = {
  gold: new THREE.MeshStandardMaterial({
    color: 0xd8b26e,
    roughness: 0.28,
    metalness: 0.72,
  }),
  caramel: new THREE.MeshStandardMaterial({
    color: 0xc48b59,
    roughness: 0.38,
    metalness: 0.22,
  }),
  cream: new THREE.MeshStandardMaterial({
    color: 0xf7f1e6,
    roughness: 0.58,
    metalness: 0.02,
  }),
  matcha: new THREE.MeshStandardMaterial({
    color: 0x9bb593,
    roughness: 0.62,
    metalness: 0.03,
  }),
  vanilla: new THREE.MeshStandardMaterial({
    color: 0xf4ece0,
    roughness: 0.56,
    metalness: 0.02,
  }),
  blushOat: new THREE.MeshStandardMaterial({
    color: 0xe8cfc2,
    roughness: 0.58,
    metalness: 0.04,
  }),
  sageDeep: new THREE.MeshStandardMaterial({
    color: 0x8aa384,
    roughness: 0.6,
    metalness: 0.03,
  }),
  oat: new THREE.MeshStandardMaterial({
    color: 0xf1e6d6,
    roughness: 0.54,
    metalness: 0.03,
  }),
  blushHeart: new THREE.MeshStandardMaterial({
    color: 0xe5b9ad,
    roughness: 0.52,
    metalness: 0.05,
  }),
  kraft: new THREE.MeshStandardMaterial({
    color: 0xcfa57a,
    roughness: 0.76,
    metalness: 0.02,
  }),
  twine: new THREE.MeshStandardMaterial({
    color: 0xefe7d6,
    roughness: 0.85,
  }),
  waxSage: new THREE.MeshStandardMaterial({
    color: 0x668561,
    roughness: 0.38,
    metalness: 0.1,
  }),
  pistachio: new THREE.MeshStandardMaterial({
    color: 0xb5c9ad,
    roughness: 0.72,
    metalness: 0.03,
  }),
  almond: new THREE.MeshStandardMaterial({
    color: 0xefe4d3,
    roughness: 0.5,
    metalness: 0.04,
  }),
  wood: new THREE.MeshStandardMaterial({
    color: 0xb4835a,
    roughness: 0.64,
    metalness: 0.08,
  }),
  sageBouquet: new THREE.MeshStandardMaterial({
    color: 0x96ae8e,
    roughness: 0.58,
    metalness: 0.03,
  }),
  blooms: [
    new THREE.MeshStandardMaterial({ color: 0xf7e7d8, roughness: 0.55 }),
    new THREE.MeshStandardMaterial({ color: 0xe8c3b3, roughness: 0.55 }),
    new THREE.MeshStandardMaterial({ color: 0xfbf6ec, roughness: 0.55 }),
    new THREE.MeshStandardMaterial({ color: 0xd8b26e, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0xc3d6bc, roughness: 0.55 }),
  ],
};

// Shared bow & shadow geometries
const BOW_LOOP_GEO = new THREE.TorusGeometry(0.13, 0.036, 7, 14);
const BOW_KNOT_GEO = new THREE.SphereGeometry(0.054, 8, 8);
const SHADOW_PLANE_GEO = new THREE.PlaneGeometry(1.65, 1.65);

function makeBow(ribbonMat: THREE.Material, scale = 1): THREE.Group {
  const bow = new THREE.Group();
  bow.scale.setScalar(scale);

  const loopL = new THREE.Mesh(BOW_LOOP_GEO, ribbonMat);
  loopL.position.set(-0.11, 0.09, 0);
  loopL.rotation.z = 0.52;
  bow.add(loopL);

  const loopR = new THREE.Mesh(BOW_LOOP_GEO, ribbonMat);
  loopR.position.set(0.11, 0.09, 0);
  loopR.rotation.z = -0.52;
  bow.add(loopR);

  const knot = new THREE.Mesh(BOW_KNOT_GEO, ribbonMat);
  knot.position.y = 0.05;
  bow.add(knot);
  return bow;
}

function makeHeartShape(scale = 0.44): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 0.28 * scale);
  s.bezierCurveTo(
    0.05 * scale,
    0.72 * scale,
    0.92 * scale,
    0.75 * scale,
    0.92 * scale,
    0.16 * scale
  );
  s.bezierCurveTo(
    0.92 * scale,
    -0.32 * scale,
    0.34 * scale,
    -0.66 * scale,
    0,
    -0.95 * scale
  );
  s.bezierCurveTo(
    -0.34 * scale,
    -0.66 * scale,
    -0.92 * scale,
    -0.32 * scale,
    -0.92 * scale,
    0.16 * scale
  );
  s.bezierCurveTo(
    -0.92 * scale,
    0.75 * scale,
    -0.05 * scale,
    0.72 * scale,
    0,
    0.28 * scale
  );
  return s;
}

function makeStarShape(outerR = 0.22, innerR = 0.095, points = 5): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

const HEART_BODY_GEO = (() => {
  const g = new THREE.ExtrudeGeometry(makeHeartShape(0.49), {
    depth: 0.54,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.025,
    bevelSegments: 2,
    curveSegments: 10,
  });
  g.rotateX(-Math.PI / 2);
  return g;
})();

const HEART_LID_GEO = (() => {
  const g = new THREE.ExtrudeGeometry(makeHeartShape(0.52), {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 10,
  });
  g.rotateX(-Math.PI / 2);
  return g;
})();

const STAR_GEO = (() => {
  const g = new THREE.ExtrudeGeometry(makeStarShape(0.24, 0.1, 5), {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 1,
  });
  g.center();
  return g;
})();

/**
 * Builds 1 of 10 distinct composite 3D gift models using shared PBR materials
 * and lightweight segment counts for smooth 60 FPS performance on mobile.
 */
export function buildGiftModel(
  modelIndex: number,
  wishId: string,
  shadowMat: THREE.MeshBasicMaterial
): BuiltGiftObject {
  const idx = ((modelIndex % 10) + 10) % 10;
  const group = new THREE.Group();
  const lidGroup = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];

  const registerHit = (mesh: THREE.Mesh) => {
    mesh.userData = { type: "gift", wishId };
    hitMeshes.push(mesh);
  };

  // Zero-cost soft ground contact shadow
  const shadowPlane = new THREE.Mesh(SHADOW_PLANE_GEO, shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.008;
  group.add(shadowPlane);

  const M = SHARED_MATERIALS;
  let lidBaseY = 0.74;

  switch (idx) {
    case 0: {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.7, 0.84), M.matcha);
      body.position.y = 0.35;
      registerHit(body);
      group.add(body);

      const rib1 = new THREE.Mesh(new THREE.BoxGeometry(0.87, 0.71, 0.11), M.gold);
      rib1.position.y = 0.35;
      group.add(rib1);
      const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.71, 0.87), M.gold);
      rib2.position.y = 0.35;
      group.add(rib2);

      const tag = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.21, 0.02), M.cream);
      tag.position.set(0.16, 0.55, 0.45);
      tag.rotation.z = -0.22;
      group.add(tag);

      lidBaseY = 0.74;
      lidGroup.position.y = lidBaseY;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.91, 0.13, 0.91), M.matcha);
      registerHit(lid);
      lidGroup.add(lid);
      lidGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.93, 0.145, 0.11), M.gold));
      lidGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.145, 0.93), M.gold));
      const bow = makeBow(M.gold, 1.0);
      bow.position.y = 0.07;
      lidGroup.add(bow);
      break;
    }

    case 1: {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 0.72, 18),
        M.vanilla
      );
      body.position.y = 0.36;
      registerHit(body);
      group.add(body);

      const midBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.46, 0.11, 18),
        M.caramel
      );
      midBand.position.y = 0.37;
      group.add(midBand);

      lidBaseY = 0.76;
      lidGroup.position.y = lidBaseY;
      const lid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.49, 0.49, 0.14, 18),
        M.vanilla
      );
      registerHit(lid);
      lidGroup.add(lid);

      const bow = makeBow(M.caramel, 0.98);
      bow.position.y = 0.07;
      lidGroup.add(bow);
      break;
    }

    case 2: {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.48, 0.48, 0.64, 6),
        M.blushOat
      );
      body.position.y = 0.32;
      registerHit(body);
      group.add(body);

      const waist = new THREE.Mesh(
        new THREE.CylinderGeometry(0.495, 0.495, 0.09, 6),
        M.gold
      );
      waist.position.y = 0.32;
      group.add(waist);

      lidBaseY = 0.68;
      lidGroup.position.y = lidBaseY;
      const lid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.52, 0.52, 0.13, 6),
        M.blushOat
      );
      registerHit(lid);
      lidGroup.add(lid);

      const bow1 = makeBow(M.gold, 0.92);
      bow1.position.y = 0.07;
      lidGroup.add(bow1);
      const bow2 = makeBow(M.gold, 0.82);
      bow2.position.y = 0.07;
      bow2.rotation.y = Math.PI / 2;
      lidGroup.add(bow2);
      break;
    }

    case 3: {
      const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.46, 0.9), M.sageDeep);
      bottom.position.y = 0.23;
      registerHit(bottom);
      group.add(bottom);

      const bRib1 = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.47, 0.1), M.caramel);
      bRib1.position.y = 0.23;
      group.add(bRib1);
      const bRib2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.47, 0.92), M.caramel);
      bRib2.position.y = 0.23;
      group.add(bRib2);

      const topBody = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.36, 0.58), M.oat);
      topBody.position.y = 0.64;
      topBody.rotation.y = 0.35;
      registerHit(topBody);
      group.add(topBody);

      lidBaseY = 0.86;
      lidGroup.position.y = lidBaseY;
      lidGroup.rotation.y = 0.35;
      const topLid = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.11, 0.64), M.oat);
      registerHit(topLid);
      lidGroup.add(topLid);
      lidGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.125, 0.09), M.caramel));
      lidGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.125, 0.66), M.caramel));
      const bow = makeBow(M.caramel, 0.84);
      bow.position.y = 0.06;
      lidGroup.add(bow);
      break;
    }

    case 4: {
      const body = new THREE.Mesh(HEART_BODY_GEO, M.blushHeart);
      body.position.y = 0.04;
      registerHit(body);
      group.add(body);

      lidBaseY = 0.6;
      lidGroup.position.y = lidBaseY;
      const lid = new THREE.Mesh(HEART_LID_GEO, M.blushHeart);
      registerHit(lid);
      lidGroup.add(lid);

      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), M.gold);
      pearl.position.set(0, 0.13, 0.04);
      lidGroup.add(pearl);
      break;
    }

    case 5: {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.54, 0.74), M.kraft);
      body.position.y = 0.27;
      registerHit(body);
      group.add(body);

      const twine1 = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.56, 0.035), M.twine);
      twine1.position.y = 0.27;
      group.add(twine1);
      const twine2 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.56, 0.76), M.twine);
      twine2.position.y = 0.27;
      group.add(twine2);

      lidBaseY = 0.57;
      lidGroup.position.y = lidBaseY;
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.06, 0.76), M.kraft);
      registerHit(flap);
      lidGroup.add(flap);

      const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.045, 14), M.waxSage);
      wax.position.y = 0.045;
      lidGroup.add(wax);
      break;
    }

    case 6: {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.6, 0.76), M.pistachio);
      body.position.y = 0.3;
      registerHit(body);
      group.add(body);

      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.79, 0.07, 0.79), M.gold);
      frame.position.y = 0.08;
      group.add(frame);

      lidBaseY = 0.64;
      lidGroup.position.y = lidBaseY;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.12, 0.82), M.pistachio);
      registerHit(lid);
      lidGroup.add(lid);

      const star = new THREE.Mesh(STAR_GEO, M.gold);
      star.position.y = 0.21;
      lidGroup.add(star);

      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.11, 6), M.gold);
      stem.position.y = 0.09;
      lidGroup.add(stem);
      break;
    }

    case 7: {
      const pillow = new THREE.Mesh(new THREE.SphereGeometry(0.54, 16, 12), M.almond);
      pillow.scale.set(1.08, 0.56, 0.76);
      pillow.position.y = 0.31;
      registerHit(pillow);
      group.add(pillow);

      const sash = new THREE.Mesh(
        new THREE.TorusGeometry(0.36, 0.052, 8, 20),
        M.gold
      );
      sash.scale.set(0.85, 1.18, 1);
      sash.rotation.y = Math.PI / 2;
      sash.position.y = 0.31;
      group.add(sash);

      lidBaseY = 0.6;
      lidGroup.position.y = lidBaseY;
      const capHit = new THREE.Mesh(
        new THREE.CylinderGeometry(0.17, 0.17, 0.06, 12),
        M.gold
      );
      registerHit(capHit);
      lidGroup.add(capHit);
      lidGroup.add(makeBow(M.gold, 1.1));
      break;
    }

    case 8: {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.64), M.wood);
      body.position.y = 0.25;
      registerHit(body);
      group.add(body);

      const strap1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.52, 0.67), M.gold);
      strap1.position.set(-0.27, 0.25, 0);
      group.add(strap1);
      const strap2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.52, 0.67), M.gold);
      strap2.position.set(0.27, 0.25, 0);
      group.add(strap2);

      const lockPlate = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.17, 0.05), M.gold);
      lockPlate.position.set(0, 0.42, 0.33);
      group.add(lockPlate);

      lidBaseY = 0.5;
      lidGroup.position.y = lidBaseY;
      const dome = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.9, 12, 1, false, 0, Math.PI),
        M.wood
      );
      dome.rotation.z = Math.PI / 2;
      registerHit(dome);
      lidGroup.add(dome);

      const lidStrap1 = new THREE.Mesh(
        new THREE.CylinderGeometry(0.335, 0.335, 0.08, 12, 1, false, 0, Math.PI),
        M.gold
      );
      lidStrap1.rotation.z = Math.PI / 2;
      lidStrap1.position.x = -0.27;
      lidGroup.add(lidStrap1);

      const lidStrap2 = lidStrap1.clone();
      lidStrap2.position.x = 0.27;
      lidGroup.add(lidStrap2);
      break;
    }

    case 9:
    default: {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.44, 0.4, 0.64, 18),
        M.sageBouquet
      );
      body.position.y = 0.32;
      registerHit(body);
      group.add(body);

      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 0.09, 18),
        M.cream
      );
      band.position.y = 0.33;
      group.add(band);

      lidBaseY = 0.66;
      lidGroup.position.y = lidBaseY;
      const flowerBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 0.08, 16),
        M.sageBouquet
      );
      registerHit(flowerBase);
      lidGroup.add(flowerBase);

      const bloomPositions: [number, number, number, number][] = [
        [0, 0.13, 0, 0.15],
        [-0.21, 0.1, 0.11, 0.125],
        [0.21, 0.1, 0.1, 0.125],
        [0.04, 0.1, -0.21, 0.125],
        [-0.17, 0.09, -0.15, 0.115],
      ];
      bloomPositions.forEach(([bx, by, bz, br], bi) => {
        const bloom = new THREE.Mesh(
          new THREE.DodecahedronGeometry(br, 0),
          M.blooms[bi % M.blooms.length]
        );
        bloom.position.set(bx, by, bz);
        registerHit(bloom);
        lidGroup.add(bloom);
      });
      break;
    }
  }

  group.add(lidGroup);
  return { group, lidGroup, lidBaseY, hitMeshes };
}

/**
 * Clean 2-ring arrangement for up to 20 3D gifts around the cake pedestal:
 * Inner ring: 8 gifts at radius 3.45
 * Outer ring: 12 gifts at radius 4.75
 */
export function getGiftSlotTransform(slotIndex: number): {
  x: number;
  z: number;
  rotY: number;
} {
  const capped = Math.max(0, Math.min(MAX_STAGE_GIFTS - 1, slotIndex));
  const isInner = capped < 8;
  const ringIdx = isInner ? capped : capped - 8;
  const ringCap = isInner ? 8 : 12;
  const radius = isInner ? 3.45 : 4.75;
  const angleOffset = isInner ? 0.35 : 0.62;
  const angle = (ringIdx / ringCap) * Math.PI * 2 + angleOffset;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  const rotY = Math.atan2(x, z) + ((capped % 3) - 1) * 0.16;
  return { x, z, rotY };
}
