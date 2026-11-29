import * as THREE from "three";

export interface BuiltGiftObject {
  group: THREE.Group;
  lidGroup: THREE.Group;
  lidBaseY: number;
  hitMeshes: THREE.Mesh[];
}

function makeBow(
  ribbonMat: THREE.Material,
  scale = 1
): THREE.Group {
  const bow = new THREE.Group();
  const loopGeo = new THREE.TorusGeometry(0.13 * scale, 0.036 * scale, 10, 22);
  const loopL = new THREE.Mesh(loopGeo, ribbonMat);
  loopL.position.set(-0.11 * scale, 0.09 * scale, 0);
  loopL.rotation.z = 0.52;
  bow.add(loopL);

  const loopR = new THREE.Mesh(loopGeo, ribbonMat);
  loopR.position.set(0.11 * scale, 0.09 * scale, 0);
  loopR.rotation.z = -0.52;
  bow.add(loopR);

  const knot = new THREE.Mesh(
    new THREE.SphereGeometry(0.055 * scale, 12, 12),
    ribbonMat
  );
  knot.position.y = 0.05 * scale;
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

/**
 * Creates one of 10 distinct composite 3D gift models (3–12 parts each),
 * pivoted cleanly at bottom-center (y = 0) with grounded contact shadow.
 */
export function buildGiftModel(
  modelIndex: number,
  wishId: string,
  shadowTex: THREE.Texture
): BuiltGiftObject {
  const idx = ((modelIndex % 10) + 10) % 10;
  const group = new THREE.Group();
  const lidGroup = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];

  const registerHit = (mesh: THREE.Mesh) => {
    mesh.userData = { type: "gift", wishId };
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    hitMeshes.push(mesh);
  };

  // Ground contact shadow plane
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 1.75),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.008;
  group.add(shadowPlane);

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd8b26e,
    roughness: 0.24,
    metalness: 0.76,
  });

  const caramelMat = new THREE.MeshStandardMaterial({
    color: 0xc48b59,
    roughness: 0.34,
    metalness: 0.28,
  });

  const creamMat = new THREE.MeshStandardMaterial({
    color: 0xf7f1e6,
    roughness: 0.56,
    metalness: 0.03,
  });

  let lidBaseY = 0.74;

  switch (idx) {
    // 0: Kotak Pita Satin Matcha (Classic square matcha box + gold cross ribbon + tag)
    case 0: {
      const boxMat = new THREE.MeshStandardMaterial({
        color: 0x9bb593,
        roughness: 0.62,
        metalness: 0.04,
      });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.72, 0.86), boxMat);
      body.position.y = 0.36;
      registerHit(body);
      group.add(body);

      const rib1 = new THREE.Mesh(new THREE.BoxGeometry(0.89, 0.73, 0.12), goldMat);
      rib1.position.y = 0.36;
      group.add(rib1);
      const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.73, 0.89), goldMat);
      rib2.position.y = 0.36;
      group.add(rib2);

      // Little cream gift tag hanging on front
      const tag = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.02), creamMat);
      tag.position.set(0.16, 0.56, 0.46);
      tag.rotation.z = -0.22;
      group.add(tag);

      lidBaseY = 0.76;
      lidGroup.position.y = lidBaseY;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.93, 0.14, 0.93), boxMat);
      registerHit(lid);
      lidGroup.add(lid);
      lidGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.155, 0.12), goldMat));
      lidGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.155, 0.95), goldMat));
      const bow = makeBow(goldMat, 1.05);
      bow.position.y = 0.07;
      lidGroup.add(bow);
      break;
    }

    // 1: Kotak Topi Silinder Vanilla (Parisian cylindrical hatbox + caramel band + pearl)
    case 1: {
      const boxMat = new THREE.MeshStandardMaterial({
        color: 0xf4ece0,
        roughness: 0.54,
        metalness: 0.03,
      });
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.46, 0.74, 32),
        boxMat
      );
      body.position.y = 0.37;
      registerHit(body);
      group.add(body);

      const baseTrim = new THREE.Mesh(
        new THREE.TorusGeometry(0.465, 0.024, 10, 36),
        caramelMat
      );
      baseTrim.rotation.x = Math.PI / 2;
      baseTrim.position.y = 0.05;
      group.add(baseTrim);

      const midBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.47, 0.47, 0.11, 32),
        caramelMat
      );
      midBand.position.y = 0.38;
      group.add(midBand);

      lidBaseY = 0.78;
      lidGroup.position.y = lidBaseY;
      const lid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.5, 0.15, 32),
        boxMat
      );
      registerHit(lid);
      lidGroup.add(lid);

      const lidTrim = new THREE.Mesh(
        new THREE.TorusGeometry(0.502, 0.022, 10, 36),
        goldMat
      );
      lidTrim.rotation.x = Math.PI / 2;
      lidTrim.position.y = -0.05;
      lidGroup.add(lidTrim);

      const bow = makeBow(caramelMat, 1.0);
      bow.position.y = 0.08;
      lidGroup.add(bow);
      break;
    }

    // 2: Kotak Heksagonal Butik (Six-sided blush-oat box + gold trim + 4-loop rosette)
    case 2: {
      const boxMat = new THREE.MeshStandardMaterial({
        color: 0xe8cfc2,
        roughness: 0.58,
        metalness: 0.05,
      });
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.5, 0.66, 6),
        boxMat
      );
      body.position.y = 0.33;
      registerHit(body);
      group.add(body);

      const waist = new THREE.Mesh(
        new THREE.CylinderGeometry(0.512, 0.512, 0.09, 6),
        goldMat
      );
      waist.position.y = 0.33;
      group.add(waist);

      lidBaseY = 0.7;
      lidGroup.position.y = lidBaseY;
      const lid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.54, 0.54, 0.14, 6),
        boxMat
      );
      registerHit(lid);
      lidGroup.add(lid);

      const bow1 = makeBow(goldMat, 0.95);
      bow1.position.y = 0.07;
      lidGroup.add(bow1);
      const bow2 = makeBow(goldMat, 0.85);
      bow2.position.y = 0.07;
      bow2.rotation.y = Math.PI / 2;
      lidGroup.add(bow2);
      break;
    }

    // 3: Kado Susun Dua Tingkat (Stacked 2-tier sage & oat gift tower)
    case 3: {
      const sageMat = new THREE.MeshStandardMaterial({
        color: 0x8aa384,
        roughness: 0.6,
        metalness: 0.04,
      });
      const oatMat = new THREE.MeshStandardMaterial({
        color: 0xf1e6d6,
        roughness: 0.54,
        metalness: 0.04,
      });

      const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.48, 0.92), sageMat);
      bottom.position.y = 0.24;
      registerHit(bottom);
      group.add(bottom);
      group.add(
        Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.49, 0.11), caramelMat), {
          position: new THREE.Vector3(0, 0.24, 0),
        })
      );
      group.add(
        Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.49, 0.95), caramelMat), {
          position: new THREE.Vector3(0, 0.24, 0),
        })
      );

      const topBody = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.38, 0.6), oatMat);
      topBody.position.y = 0.67;
      topBody.rotation.y = 0.35;
      registerHit(topBody);
      group.add(topBody);

      lidBaseY = 0.9;
      lidGroup.position.y = lidBaseY;
      lidGroup.rotation.y = 0.35;
      const topLid = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.11, 0.66), oatMat);
      registerHit(topLid);
      lidGroup.add(topLid);
      lidGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.125, 0.09), caramelMat));
      lidGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.125, 0.68), caramelMat));
      const bow = makeBow(caramelMat, 0.85);
      bow.position.y = 0.06;
      lidGroup.add(bow);
      break;
    }

    // 4: Kotak Kenangan Hati (Extruded beveled heart keepsake box)
    case 4: {
      const blushMat = new THREE.MeshStandardMaterial({
        color: 0xe5b9ad,
        roughness: 0.5,
        metalness: 0.06,
      });
      const heartShape = makeHeartShape(0.5);
      const bodyGeo = new THREE.ExtrudeGeometry(heartShape, {
        depth: 0.56,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.03,
        bevelSegments: 4,
      });
      bodyGeo.rotateX(-Math.PI / 2);
      const body = new THREE.Mesh(bodyGeo, blushMat);
      body.position.y = 0.04;
      registerHit(body);
      group.add(body);

      lidBaseY = 0.63;
      lidGroup.position.y = lidBaseY;
      const lidGeo = new THREE.ExtrudeGeometry(makeHeartShape(0.53), {
        depth: 0.1,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.025,
        bevelSegments: 4,
      });
      lidGeo.rotateX(-Math.PI / 2);
      const lid = new THREE.Mesh(lidGeo, blushMat);
      registerHit(lid);
      lidGroup.add(lid);

      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 16), goldMat);
      pearl.position.set(0, 0.14, 0.04);
      lidGroup.add(pearl);
      break;
    }

    // 5: Parsel Kertas Kraft & Segel Lilin (Artisan kraft parcel + twine + sage wax seal)
    case 5: {
      const kraftMat = new THREE.MeshStandardMaterial({
        color: 0xcfa57a,
        roughness: 0.78,
        metalness: 0.02,
      });
      const twineMat = new THREE.MeshStandardMaterial({
        color: 0xefe7d6,
        roughness: 0.85,
      });
      const waxMat = new THREE.MeshStandardMaterial({
        color: 0x668561,
        roughness: 0.35,
        metalness: 0.12,
      });

      const body = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.56, 0.76), kraftMat);
      body.position.y = 0.28;
      registerHit(body);
      group.add(body);

      const twine1 = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.58, 0.035), twineMat);
      twine1.position.y = 0.28;
      group.add(twine1);
      const twine2 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.58, 0.78), twineMat);
      twine2.position.y = 0.28;
      group.add(twine2);

      lidBaseY = 0.59;
      lidGroup.position.y = lidBaseY;
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.06, 0.78), kraftMat);
      registerHit(flap);
      lidGroup.add(flap);

      const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.045, 20), waxMat);
      wax.position.y = 0.045;
      lidGroup.add(wax);

      // Tiny dried eucalyptus sprig tucked under twine
      for (let i = 0; i < 3; i++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), waxMat);
        leaf.scale.set(1.2, 0.35, 0.8);
        leaf.position.set(0.14 + i * 0.08, 0.06, -0.06 + i * 0.04);
        leaf.rotation.y = 0.4 * i;
        lidGroup.add(leaf);
      }
      break;
    }

    // 6: Kotak Perhiasan Bintang (Pistachio velvet jewel box + gold star finial)
    case 6: {
      const velvetMat = new THREE.MeshStandardMaterial({
        color: 0xb5c9ad,
        roughness: 0.75,
        metalness: 0.04,
      });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.62, 0.78), velvetMat);
      body.position.y = 0.31;
      registerHit(body);
      group.add(body);

      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.81, 0.07, 0.81), goldMat);
      frame.position.y = 0.08;
      group.add(frame);

      lidBaseY = 0.66;
      lidGroup.position.y = lidBaseY;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.12, 0.84), velvetMat);
      registerHit(lid);
      lidGroup.add(lid);

      const starGeo = new THREE.ExtrudeGeometry(makeStarShape(0.24, 0.1, 5), {
        depth: 0.06,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.015,
        bevelSegments: 2,
      });
      starGeo.center();
      const star = new THREE.Mesh(starGeo, goldMat);
      star.position.y = 0.22;
      lidGroup.add(star);

      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8), goldMat);
      stem.position.y = 0.1;
      lidGroup.add(stem);
      break;
    }

    // 7: Kotak Bantal Pita Emas (Curved almond pillow box cinched with gold ribbon)
    case 7: {
      const almondMat = new THREE.MeshStandardMaterial({
        color: 0xefe4d3,
        roughness: 0.48,
        metalness: 0.06,
      });
      const pillow = new THREE.Mesh(new THREE.SphereGeometry(0.56, 28, 22), almondMat);
      pillow.scale.set(1.08, 0.56, 0.76);
      pillow.position.y = 0.32;
      registerHit(pillow);
      group.add(pillow);

      const sash = new THREE.Mesh(
        new THREE.TorusGeometry(0.37, 0.055, 12, 32),
        goldMat
      );
      sash.scale.set(0.85, 1.18, 1);
      sash.rotation.y = Math.PI / 2;
      sash.position.y = 0.32;
      group.add(sash);

      lidBaseY = 0.62;
      lidGroup.position.y = lidBaseY;
      const bow = makeBow(goldMat, 1.15);
      const capHit = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.06, 16),
        goldMat
      );
      registerHit(capHit);
      lidGroup.add(capHit);
      lidGroup.add(bow);
      break;
    }

    // 8: Peti Kenangan Kayu & Kuningan (Mini keepsake trunk with domed lid & brass straps)
    case 8: {
      const woodMat = new THREE.MeshStandardMaterial({
        color: 0xb4835a,
        roughness: 0.64,
        metalness: 0.08,
      });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.52, 0.66), woodMat);
      body.position.y = 0.26;
      registerHit(body);
      group.add(body);

      const strap1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.54, 0.69), goldMat);
      strap1.position.set(-0.28, 0.26, 0);
      group.add(strap1);
      const strap2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.54, 0.69), goldMat);
      strap2.position.set(0.28, 0.26, 0);
      group.add(strap2);

      const lockPlate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.05), goldMat);
      lockPlate.position.set(0, 0.44, 0.34);
      group.add(lockPlate);

      lidBaseY = 0.52;
      lidGroup.position.y = lidBaseY;
      const dome = new THREE.Mesh(
        new THREE.CylinderGeometry(0.33, 0.33, 0.92, 20, 1, false, 0, Math.PI),
        woodMat
      );
      dome.rotation.z = Math.PI / 2;
      registerHit(dome);
      lidGroup.add(dome);

      const lidStrap1 = new THREE.Mesh(
        new THREE.CylinderGeometry(0.345, 0.345, 0.08, 20, 1, false, 0, Math.PI),
        goldMat
      );
      lidStrap1.rotation.z = Math.PI / 2;
      lidStrap1.position.x = -0.28;
      lidGroup.add(lidStrap1);

      const lidStrap2 = lidStrap1.clone();
      lidStrap2.position.x = 0.28;
      lidGroup.add(lidStrap2);
      break;
    }

    // 9: Kotak Buket Bunga Pastel (Sage round box crowned with pastel flower blooms)
    case 9:
    default: {
      const sageBoxMat = new THREE.MeshStandardMaterial({
        color: 0x96ae8e,
        roughness: 0.58,
        metalness: 0.04,
      });
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.41, 0.66, 28),
        sageBoxMat
      );
      body.position.y = 0.33;
      registerHit(body);
      group.add(body);

      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.458, 0.458, 0.09, 28),
        creamMat
      );
      band.position.y = 0.34;
      group.add(band);

      lidBaseY = 0.68;
      lidGroup.position.y = lidBaseY;
      const flowerBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.43, 0.43, 0.08, 24),
        sageBoxMat
      );
      registerHit(flowerBase);
      lidGroup.add(flowerBase);

      const bloomColors = [0xf7e7d8, 0xe8c3b3, 0xfbf6ec, 0xd8b26e, 0xc3d6bc];
      const bloomPositions: [number, number, number, number][] = [
        [0, 0.14, 0, 0.16],
        [-0.22, 0.11, 0.12, 0.13],
        [0.22, 0.11, 0.1, 0.13],
        [0.05, 0.11, -0.22, 0.13],
        [-0.18, 0.1, -0.16, 0.12],
        [0.2, 0.1, -0.15, 0.11],
      ];
      bloomPositions.forEach(([bx, by, bz, br], bi) => {
        const bloom = new THREE.Mesh(
          new THREE.DodecahedronGeometry(br, 1),
          new THREE.MeshStandardMaterial({
            color: bloomColors[bi % bloomColors.length],
            roughness: 0.55,
          })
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
 * Deterministic concentric slot positioning around the cake pedestal
 * so 0, 1, 10, or 50+ real-time gifts never overlap or float.
 */
export function getGiftSlotTransform(slotIndex: number): {
  x: number;
  z: number;
  rotY: number;
} {
  let remaining = slotIndex;
  let ring = 0;
  let ringCap = 10;
  while (remaining >= ringCap) {
    remaining -= ringCap;
    ring++;
    ringCap = 10 + ring * 6;
  }

  const radius = 3.55 + ring * 1.32;
  const angleOffset = ring % 2 === 0 ? 0.32 : 0.65;
  const angle = (remaining / ringCap) * Math.PI * 2 + angleOffset;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  // Face softly outward from the cake
  const rotY = Math.atan2(x, z) + ((slotIndex % 3) - 1) * 0.18;
  return { x, z, rotY };
}
