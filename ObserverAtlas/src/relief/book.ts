import * as THREE from 'three';
import type { Astronomy, AtlasState, Planet } from '../contracts.ts';
import { PLANETS } from '../contracts.ts';
import {
  BASE_Y,
  HUB_X,
  HUB_Z,
  LEAF_TOP,
  PAPER,
  PLATES,
  heightFor,
  toRadians,
  wheelPose,
} from './mechanism.ts';
import {
  basePrint,
  discPrint,
  figure,
  foreEdge,
  frontPage,
  leatherPrint,
  surface,
} from './prints.ts';
import type { Art } from './prints.ts';
import {
  HINGE_X,
  LEAF_D,
  LEAF_W,
  datePrint,
  endpaperPrint,
  observationPrint,
  pixelOnLeaf,
} from './leaf-print.ts';
import type { SkySheet } from './leaf-print.ts';
import { annulus, rod, Stock } from './parts.ts';

const LEFT_W = 7.1,
  LEFT_D = 7.6;
function badgePrint(art: Art, name: string) {
  const { canvas, ctx } = surface(256, 256);
  ctx.fillStyle = '#ebd9b0';
  ctx.fillRect(0, 0, 256, 256);
  ctx.beginPath();
  ctx.arc(128, 128, 123, 0, Math.PI * 2);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#897146';
  ctx.stroke();
  figure(ctx, art, name.toLowerCase(), 9, 9, 238, 238);
  return canvas;
}

export function makeBook(stock: Stock, scene: THREE.Scene, art: Art, astro: Astronomy) {
  const paper = stock.material({ color: 0xe4d5af, roughness: 0.91 });
  const edge = stock.material({ color: 0xb6a17c, roughness: 0.97 });
  const back = stock.material({ color: 0xc8bb99, roughness: 0.96 });
  const brass = stock.material({ color: 0xbb9055, metalness: 0.76, roughness: 0.28 });
  const bright = stock.material({ color: 0xe4bf77, metalness: 0.67, roughness: 0.25 });
  const patina = stock.material({ color: 0x695c43, metalness: 0.63, roughness: 0.53 });
  const crimson = stock.material({ color: 0x7c2b26, roughness: 0.92 });
  const leather = stock.material({ color: 0x30423e, roughness: 0.76 });
  const leatherFace = stock.material({ map: stock.texture(leatherPrint()), roughness: 0.72 });
  const edges = stock.material({ map: stock.texture(foreEdge()), roughness: 0.96 });
  const book = new THREE.Group();
  scene.add(book);
  const wood = stock.texture(art.get('walnut')!);
  wood.wrapS = wood.wrapT = THREE.MirroredRepeatWrapping;
  wood.repeat.set(22, 22);
  const desk = stock.plate(
    scene,
    340,
    300,
    stock.material({ map: wood, roughness: 0.77, color: 0xd4c5ab }),
    0,
    -0.115,
    0,
  );
  desk.name = 'Walnut worktable';
  const mat = stock.rounded(
    book,
    15.3,
    0.06,
    10.5,
    0.028,
    stock.material({ color: '#1e3530', roughness: 0.89 }),
    -0.13,
    -0.071,
    0.12,
  );
  mat.name = 'Leather desk pad';
  stock.plate(book, 15.22, 10.43, leatherFace, -0.13, -0.039, 0.12);

  function board(cx: number, w: number, d: number) {
    stock.rounded(book, w + 0.16, 0.145, d + 0.18, 0.052, leather, cx, 0.012, 0);
    stock.plate(book, w + 0.09, d + 0.1, leatherFace, cx, 0.089, 0);
    const goldEdge = stock.material({ color: 0xa68a51, metalness: 0.42, roughness: 0.46 });
    for (const x of [cx - w / 2 - 0.015, cx + w / 2 + 0.015])
      for (const z of [-d / 2 - 0.02, d / 2 + 0.02]) {
        const sx = x > cx ? -1 : 1,
          sz = z > 0 ? -1 : 1;
        stock.rounded(book, 0.32, 0.035, 0.065, 0.012, goldEdge, x + sx * 0.116, 0.098, z);
        stock.rounded(book, 0.065, 0.036, 0.32, 0.012, goldEdge, x, 0.098, z + sz * 0.11);
      }
  }
  board(HUB_X, LEFT_W, LEFT_D);
  board(HINGE_X + LEAF_W / 2 + 0.05, LEAF_W + 0.09, LEAF_D + 0.08);
  function signatures(cx: number, w: number, d: number, top: number, count: number) {
    const height = (top - 0.11) / count;
    for (let i = 0; i < count; i++) {
      const jitter = Math.sin(i * 2.7) * 0.012;
      stock.box(
        book,
        w - 0.09 + jitter,
        height - 0.004,
        d - 0.11 - jitter,
        [edges, edges, paper, paper, edges, edges],
        cx + jitter * 0.4,
        0.11 + height * (i + 0.5),
        jitter,
      );
    }
  }
  signatures(HUB_X, LEFT_W, LEFT_D, LEAF_TOP, 6);
  signatures(HINGE_X + LEAF_W / 2, LEAF_W, LEAF_D, 0.31, 4);
  stock.plate(
    book,
    LEFT_W - 0.08,
    LEFT_D - 0.1,
    stock.material({ map: stock.texture(frontPage(art)), roughness: 0.96 }),
    HUB_X,
    LEAF_TOP + 0.002,
    0,
  );
  stock.plate(
    book,
    LEAF_W - 0.06,
    LEAF_D - 0.07,
    stock.material({ map: stock.texture(endpaperPrint()), roughness: 0.93 }),
    HINGE_X + LEAF_W / 2,
    0.312,
    0,
  );

  // The binding, headbands and ribbon remain visible between the two piles of stock.
  stock.rounded(book, 0.25, 0.28, LEFT_D + 0.1, 0.095, leather, HINGE_X - 0.02, 0.129, 0);
  for (const z of [-3.36, -1.68, 0, 1.68, 3.36])
    stock.rounded(book, 0.29, 0.06, 0.11, 0.022, brass, HINGE_X - 0.03, 0.277, z);
  const ribbon = stock.box(book, 0.21, 0.017, 1.18, crimson, HINGE_X - 0.17, 0.095, 3.63);
  ribbon.rotation.y = -0.19;
  const ribbonEnd = stock.box(book, 0.21, 0.018, 0.29, crimson, HINGE_X - 0.02, 0.012, 4.21);
  ribbonEnd.rotation.x = -0.42;
  ribbonEnd.rotation.y = -0.16;
  for (let i = -2; i <= 2; i++)
    rod(
      new THREE.Vector3(HINGE_X - 0.1 + i * 0.03, 0.006, 4.33),
      new THREE.Vector3(HINGE_X - 0.11 + i * 0.036, -0.056, 4.42 + Math.abs(i) * 0.017),
      0.007,
      crimson,
      stock,
      book,
    );

  // The fixed engraved zodiac is fastened to the underlying page, independent of the moving stack.
  const bezel = stock.mesh(
    annulus(3.23, 2.88, 0.047),
    [stock.material({ map: stock.texture(basePrint()), roughness: 0.8 }), brass, back],
    book,
    HUB_X,
    0.511,
    HUB_Z,
  );
  bezel.name = 'Fixed zodiac and graduated brass rim';
  const gutter = stock.cylinder(book, 2.94, 2.97, 0.07, back, HUB_X, 0.535, HUB_Z, 96);
  gutter.name = 'Backing beneath the pierced card wheels';
  for (let i = 0; i < 4; i++) {
    const a = toRadians(45 + 90 * i),
      x = HUB_X + 3.12 * Math.cos(a),
      z = HUB_Z - 3.12 * Math.sin(a);
    stock.cylinder(book, 0.045, 0.054, 0.024, brass, x, 0.575, z, 24);
    const slot = stock.box(book, 0.052, 0.005, 0.009, patina, x, 0.589, z);
    slot.rotation.y = a + 0.5;
  }

  const wheels = PLATES.map((layer) => {
    const holder = new THREE.Group();
    holder.name = layer.body + ' paper disc';
    holder.userData.planet = layer.body;
    book.add(holder);
    const face = stock.material({ map: stock.texture(discPrint(layer)), roughness: 0.92 });
    const rim = stock.material({
      color: new THREE.Color(layer.ink).lerp(new THREE.Color('#9c784c'), 0.28),
      roughness: 0.94,
    });
    const disc = stock.mesh(
      annulus(layer.rim, 0.095, PAPER, layer.index < 1 ? 0 : 3),
      [face, rim, back],
      holder,
    );
    disc.userData.planet = layer.body;
    // Each openwork card still carries an uncut radial arm from its hub to the stamped medallion.
    const arm = stock.box(
      holder,
      layer.radius - 0.25,
      0.012,
      0.068,
      stock.material({ color: layer.ink, roughness: 0.82 }),
      layer.radius * 0.5 + 0.066,
      PAPER + 0.008,
      0,
    );
    const armLine = stock.box(
      holder,
      layer.radius - 0.29,
      0.008,
      0.014,
      bright,
      layer.radius * 0.5 + 0.067,
      PAPER + 0.017,
      0,
    );
    arm.castShadow = false;
    armLine.castShadow = false;
    const hub = stock.mesh(
      annulus(0.195, 0.094, 0.025),
      [bright, brass, patina],
      holder,
      0,
      PAPER + 0.006,
      0,
    );
    hub.name = 'Stamped brass eyelet';
    const sleeve = stock.mesh(
      annulus(0.132, 0.094, 0.075),
      [brass, patina, patina],
      holder,
      0,
      -0.064,
      0,
    );
    sleeve.name = 'Brass spacing sleeve';
    const r = layer.medal;
    const pedestal = stock.cylinder(
      holder,
      0.057,
      0.067,
      0.068 + layer.index * 0.012,
      brass,
      layer.radius,
      PAPER + 0.034 + layer.index * 0.006,
      0,
      20,
    );
    const lifted = PAPER + 0.07 + layer.index * 0.012;
    const medalTop = stock.material({
      map: stock.texture(badgePrint(art, layer.body)),
      roughness: 0.81,
    });
    const medal = stock.mesh(
      annulus(r, 0, 0.037),
      [medalTop, bright, back],
      holder,
      layer.radius,
      lifted,
      0,
    );
    medal.userData.planet = layer.body;
    pedestal.userData.planet = layer.body;
    const selection = stock.mesh(
      annulus(r + 0.045, r + 0.021, 0.01),
      [bright, brass, brass],
      holder,
      layer.radius,
      lifted + 0.004,
      0,
    );
    selection.visible = false;
    // Three eyelets retain the thin stock around the openwork.
    for (let k = 0; k < 3; k++) {
      const a = toRadians(k * 120 + 120),
        rr = layer.rim - 0.13;
      stock.cylinder(
        holder,
        0.025,
        0.032,
        0.019,
        brass,
        rr * Math.cos(a),
        PAPER + 0.011,
        -rr * Math.sin(a),
        12,
      );
    }
    return { holder, selection, body: layer.body, radius: layer.radius };
  });

  const cap = new THREE.Group();
  book.add(cap);
  const sunLeaf = stock.material({ map: stock.texture(badgePrint(art, 'Sun')), roughness: 0.76 });
  stock.mesh(annulus(0.325, 0, 0.043), [sunLeaf, bright, brass], cap);
  for (const x of [-0.27, 0.27]) stock.cylinder(cap, 0.016, 0.019, 0.009, bright, x, 0.052, 0, 12);
  // A split paper fastener opens into two tapered prongs under its domed head.
  for (const dx of [-1, 1])
    rod(
      new THREE.Vector3(dx * 0.021, -0.015, 0),
      new THREE.Vector3(dx * 0.081, -0.195, 0),
      0.015,
      brass,
      stock,
      cap,
    );
  const shaft = stock.cylinder(book, 0.08, 0.082, 0.76, patina, HUB_X, BASE_Y + 0.26, HUB_Z, 32);

  const leaf = new THREE.Group();
  leaf.position.set(HINGE_X, 0.46, 0);
  book.add(leaf);
  stock.rounded(leaf, LEAF_W, 0.052, LEAF_D, 0.02, edge, LEAF_W / 2, 0, 0);
  const leafBack = stock.material({ map: stock.texture(endpaperPrint()), roughness: 0.94 });
  const under = stock.plate(leaf, LEAF_W - 0.014, LEAF_D - 0.016, leafBack, LEAF_W / 2, -0.03, 0);
  under.rotation.z = Math.PI;
  const initial = observationPrint(astro, art, 'Mars', Date.UTC(2022, 11, 8));
  const skyMap = stock.texture(initial.canvas),
    skyMat = stock.material({ map: skyMap, roughness: 0.92 });
  const face = stock.plate(leaf, LEAF_W, LEAF_D, skyMat, LEAF_W / 2, 0.031, 0);
  face.name = 'Hinged equatorial plate';
  const date = datePrint(),
    dateMap = stock.texture(date.canvas);
  const dp = pixelOnLeaf(432, 1035);
  stock.plate(
    leaf,
    3.19,
    0.397,
    stock.material({ map: dateMap, transparent: true, depthWrite: false, roughness: 0.9 }),
    dp.x,
    0.034,
    dp.z,
  );
  const pin = stock.cylinder(leaf, 0.026, 0.046, 0.037, bright, 0, 0.06, 0, 24);
  const core = stock.cylinder(leaf, 0.021, 0.02, 0.012, crimson, 0, 0.082, 0, 20);
  let currentLeaf: SkySheet = initial,
    printedPlanet: Planet = 'Mars',
    printedDay = NaN;
  // Knuckle hinges run along the stationary gutter; moving leaves have their own rivet plates.
  for (const z of [-2.17, 2.17]) {
    stock.rounded(book, 0.257, 0.028, 0.38, 0.025, brass, HINGE_X - 0.13, 0.477, z);
    stock.rounded(leaf, 0.301, 0.022, 0.38, 0.019, brass, 0.16, 0.046, z);
    for (let j = 0; j < 5; j++) {
      const barrel = stock.cylinder(
        book,
        0.071,
        0.071,
        0.103,
        j % 2 === 0 ? bright : brass,
        HINGE_X,
        0.49,
        z + (j - 2) * 0.106,
        24,
      );
      barrel.rotation.x = Math.PI / 2;
    }
    for (const zz of [z - 0.105, z + 0.105]) {
      stock.cylinder(book, 0.027, 0.029, 0.015, bright, HINGE_X - 0.205, 0.496, zz, 16);
      stock.cylinder(leaf, 0.029, 0.031, 0.014, bright, 0.225, 0.065, zz, 16);
    }
  }

  // A pair of real brass dividers lies beside the folio.
  const divider = new THREE.Group();
  divider.position.set(5.53, -0.012, 4.26);
  divider.rotation.y = -0.22;
  book.add(divider);
  const steel = stock.material({ color: '#939491', metalness: 0.76, roughness: 0.34 });
  const joint = new THREE.Vector3(0, 0.025, 0);
  for (const k of [-1, 1]) {
    const shoulder = new THREE.Vector3(k * 0.14, 0.065, 0.41),
      knee = new THREE.Vector3(k * 0.44, 0.033, 1.22),
      tip = new THREE.Vector3(k * 0.61, -0.053, 1.65);
    rod(joint, shoulder, 0.074, brass, stock, divider);
    rod(shoulder, knee, 0.047, brass, stock, divider);
    rod(knee, tip, 0.02, steel, stock, divider);
  }
  stock.cylinder(divider, 0.14, 0.13, 0.073, bright, 0, 0.062, 0, 32);
  stock.cylinder(divider, 0.055, 0.057, 0.026, patina, 0, 0.11, 0, 22);

  return {
    book,
    update(s: Readonly<AtlasState>, lift: number, angle: number) {
      for (const w of wheels) {
        const pose = wheelPose(w.body, astro.orbit(w.body, s.time).lon, lift);
        w.holder.position.set(HUB_X, pose.height, HUB_Z);
        w.holder.rotation.y = pose.rotation;
        w.selection.visible = w.body === s.planet;
      }
      cap.position.set(HUB_X, heightFor(0, lift) + PAPER + 0.1 + 0.24 * lift, HUB_Z);
      shaft.scale.y = 1 + 0.16 * lift;
      leaf.rotation.z = toRadians(angle);
      if (
        printedPlanet !== s.planet ||
        s.time < currentLeaf.frame.start ||
        s.time > currentLeaf.frame.end
      ) {
        currentLeaf = observationPrint(astro, art, s.planet, s.time, currentLeaf.frame);
        skyMap.image = currentLeaf.canvas;
        skyMap.needsUpdate = true;
        printedPlanet = s.planet;
      }
      if (printedDay !== Math.floor(s.time / 86400000)) {
        date.set(s.time);
        dateMap.needsUpdate = true;
        printedDay = Math.floor(s.time / 86400000);
      }
      const sight = astro.sight(s.planet, s.time);
      pin.visible = core.visible = Boolean(sight && currentLeaf.project);
      if (sight && currentLeaf.project) {
        const p = currentLeaf.project.project(sight.ra, sight.dec),
          q = pixelOnLeaf(p.x, p.y);
        pin.position.set(q.x, 0.065, q.z);
        core.position.set(q.x, 0.087, q.z);
      }
    },
    worldPosition(body: Planet) {
      const i = PLANETS.indexOf(body),
        w = wheels[i];
      w.holder.updateMatrixWorld(true);
      return w.holder.localToWorld(new THREE.Vector3(w.radius, PAPER + 0.12 + i * 0.012, 0));
    },
  };
}
