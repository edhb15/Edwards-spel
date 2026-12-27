// Fort Palmera, the air force base west of the highway: a long runway, a taxiway, an apron with a
// row of fighter jets (planes.js), hardened shelters, two hangars, a control tower, the HQ with its
// flag, barracks, fuel tanks, a radar dome, a fence with guard towers all the way round and a gate
// on the road from the highway. Every building can be bombed (city.tagged: destroy.js).
import * as THREE from '../lib/three.min.js';
import * as T from './textures.js';
import { GB, col, lean } from './geo.js';
import { BASE } from './city.js';
import { local } from './places.js';

export const RW = { x: -1990, hw: 24, z0: -610, z1: 610 };
export const TW = { x: -1890, hw: 10, z0: -570, z1: 570 };
export const APRON = { x0: -1880, x1: -1680, z0: -300, z1: 300 };
const EAST = Math.PI / 2;

export class Base {
  constructor(city) {
    this.city = city;
    // the fighters stand in a row on the apron, noses to the taxiway
    this.fighterSpots = [];
    for (let k = 0; k < 8; k++) this.fighterSpots.push([-1782, -238 + k * 68, -EAST]);
    this.center = { x: -1780, z: 0 };
    city.builders.push((r) => this.build(r));
    city.mapPainters.push((g, rect, k, layer) => this.drawMap(g, rect, k, layer));
  }

  build(r) {
    const C = this.city, M = C.mats;
    const tar = new GB(false), slab = new GB(false), mark = new GB(true);
    const flat = (gb, x0, z0, x1, z1, y, us = 0.1) => gb.flat(x0, z0, x1, z1, y, us);
    const line = (x0, z0, x1, z1, c, y = 0.045) => mark.flat(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), y, 0.1, c);
    const white = col('#ecebe6'), yellow = col('#e2b33c');
    // the runway, the taxiway and the links between them
    flat(tar, RW.x - RW.hw, RW.z0, RW.x + RW.hw, RW.z1, 0.025);
    flat(tar, TW.x - TW.hw, TW.z0, TW.x + TW.hw, TW.z1, 0.025);
    for (const z of [-560, 0, 560]) flat(tar, RW.x + RW.hw, z - 10, TW.x - TW.hw, z + 10, 0.025);
    // aprons and the road in
    flat(slab, APRON.x0, APRON.z0, APRON.x1, APRON.z1, 0.03, 0.25);
    flat(slab, -1860, 300, -1720, 334, 0.03, 0.25);
    flat(slab, -1860, -334, -1720, -300, 0.03, 0.25);
    flat(slab, APRON.x1, -160, -1648, 160, 0.03, 0.25);
    flat(tar, -1648, -6, BASE.x1 + 2, 6, 0.025);
    flat(slab, -1600, -60, -1520, -14, 0.03, 0.25); // car park by the HQ
    // markings: runway centre line, edges and the stripes at each end, taxi lines in yellow
    for (let z = RW.z0 + 60; z < RW.z1 - 60; z += 50) line(RW.x - 0.45, z, RW.x + 0.45, z + 30, white);
    line(RW.x - RW.hw + 0.8, RW.z0 + 5, RW.x - RW.hw + 1.7, RW.z1 - 5, white);
    line(RW.x + RW.hw - 1.7, RW.z0 + 5, RW.x + RW.hw - 0.8, RW.z1 - 5, white);
    for (const [z0, z1] of [[RW.z0 + 8, RW.z0 + 40], [RW.z1 - 40, RW.z1 - 8]])
      for (let k = 0; k < 8; k++) {
        const x = RW.x - RW.hw + 3 + k * 2.6 + (k >= 4 ? 8 : 0);
        line(x, z0, x + 1.6, z1, white);
      }
    line(TW.x - 0.2, TW.z0, TW.x + 0.2, TW.z1, yellow);
    for (const z of [-560, 0, 560]) line(RW.x + RW.hw, z - 0.2, TW.x, z + 0.2, yellow);
    for (const [x, z] of this.fighterSpots) {
      line(TW.x, z - 0.2, x + 10, z + 0.2, yellow);
      line(x - 9, z - 6, x - 8.6, z + 6, yellow);
    }
    const add = (gb, mat, shadow = false) => {
      if (!gb.count) return;
      const m = new THREE.Mesh(lean(gb.geometry()), mat);
      m.receiveShadow = true;
      m.castShadow = shadow;
      C.scene.add(m);
    };
    add(tar, M.asphalt);
    add(slab, M.sidewalk);
    add(mark, M.marking);
    // runway and taxiway lights (they glow at night)
    for (let z = RW.z0; z <= RW.z1; z += 30) {
      C.at(RW.x, z);
      for (const s of [-1, 1]) C.neonTubes.box(RW.x + s * (RW.hw + 1) - 0.12, 0.02, z - 0.12, RW.x + s * (RW.hw + 1) + 0.12, 0.3, z + 0.12, col('#fff4d6'));
      for (const s of [-1, 1]) C.neonTubes.box(TW.x + s * (TW.hw + 0.8) - 0.1, 0.02, z - 0.1, TW.x + s * (TW.hw + 0.8) + 0.1, 0.25, z + 0.1, col('#3d7bff'));
    }
    for (const z of [RW.z0 - 2, RW.z1 + 2])
      for (let x = RW.x - RW.hw; x <= RW.x + RW.hw; x += 4) {
        C.at(x, z);
        C.neonTubes.box(x - 0.15, 0.02, z - 0.15, x + 0.15, 0.3, z + 0.15, col(z < 0 ? '#ff3030' : '#30ff60'));
      }
    // floodlights round the apron and along the road
    for (let z = APRON.z0; z <= APRON.z1; z += 60) {
      C.at(APRON.x1, z);
      C.lamp(APRON.x1 + 1.5, 0.03, z, Math.PI);
    }
    for (let x = -1640; x < BASE.x1 - 10; x += 32) {
      C.at(x, -8);
      C.lamp(x, 0.03, -7.5, -Math.PI / 2);
    }

    // ------- the buildings
    const sand = C.fac.shed[2], grey = C.fac.shed[0], blue = C.fac.shed[1];
    // hardened aircraft shelters: concrete vaults with steel doors toward the apron
    for (const x of [-1840, -1790, -1740]) {
      this.shelter(x, 334, 370, -1, r);
      this.shelter(x, -370, -334, 1, r);
    }
    // two hangars with curved roofs, open toward the apron
    for (const [z0, z1] of [[-150, -60], [60, 150]])
      C.tagged({ x0: -1648, z0, x1: -1588, z1 }, () => {
        C.at(-1618, (z0 + z1) / 2);
        C.prism(-1648, z0, -1588, z1, 0.03, 11, grey, { r });
        this.vault(C.trim, -1618, (z0 + z1) / 2, 60, z1 - z0, 11, 6, 'z', col('#8e959b'));
        // the big doors
        C.trim.box(-1648.4, 0.03, z0 + 3, -1648, 10.2, z1 - 3, col('#6f777e'));
        for (let z = z0 + 6; z < z1 - 3; z += 6) C.trim.box(-1648.6, 0.03, z - 0.1, -1648.3, 10.2, z + 0.1, col('#4d545a'));
        C.addBox(-1648, z0, -1588, z1, 17);
        C.footprints.push([-1648, z0, -1588, z1, 17]);
      });
    // the control tower
    C.tagged({ x0: -1650, z0: -46, x1: -1642, z1: -38 }, () => {
      const x0 = -1650, z0 = -46, x1 = -1642, z1 = -38;
      C.at(x0, z0);
      C.prism(x0, z0, x1, z1, 0.03, 24, C.fac.office[2], { r });
      C.prism(x0 - 1.5, z0 - 1.5, x1 + 1.5, z1 + 1.5, 24, 28.5, C.fac.glass[3], { r });
      C.trim.box(x0 - 2.2, 28.5, z0 - 2.2, x1 + 2.2, 29.1, z1 + 2.2, col('#e8e8e4'));
      C.trim.box(x0 - 1.8, 23.6, z0 - 1.8, x1 + 1.8, 24.1, z1 + 1.8, col('#e8e8e4'));
      C.trim.cyl((x0 + x1) / 2, 29.1, (z0 + z1) / 2, 0.12, 0.05, 8, col('#c9ced2'), 6);
      C.beacons.push([(x0 + x1) / 2, 37.4, (z0 + z1) / 2]);
      C.addBox(x0 - 1.5, z0 - 1.5, x1 + 1.5, z1 + 1.5, 29);
      C.footprints.push([x0 - 1.5, z0 - 1.5, x1 + 1.5, z1 + 1.5, 29]);
    });
    // the headquarters
    C.tagged({ x0: -1585, z0: 22, x1: -1520, z1: 52 }, () => {
      C.at(-1550, 40);
      const top = 0.03 + 3 * 3.4;
      C.prism(-1585, 22, -1520, 52, 0.03, top, C.fac.office[1], { r });
      C.roofTop(-1585, 22, -1520, 52, top, '#d9d4ca', r);
      C.trim.box(-1560, 0.03, 20.2, -1545, 3.6, 22, col('#3a4f60'));
      C.trim.box(-1562, 3.6, 19.4, -1543, 4.0, 22, col('#f1efe9'));
      C.addBox(-1585, 22, -1520, 52, top + 1);
      C.footprints.push([-1585, 22, -1520, 52, top]);
    });
    this.flag(-1552, 14);
    // barracks
    for (const z of [200, 240, 280])
      C.tagged({ x0: -1600, z0: z, x1: -1510, z1: z + 20 }, () => {
        C.at(-1555, z + 10);
        const top = 0.03 + 2 * 3.2;
        C.prism(-1600, z, -1510, z + 20, 0.03, top, sand, { r });
        C.roofTop(-1600, z, -1510, z + 20, top, '#c9c0a6', r);
        C.addBox(-1600, z, -1510, z + 20, top + 1);
        C.footprints.push([-1600, z, -1510, z + 20, top]);
      });
    // a workshop by the hangars
    C.tagged({ x0: -1580, z0: -150, x1: -1530, z1: -110 }, () => {
      C.at(-1555, -130);
      C.prism(-1580, -150, -1530, -110, 0.03, 8, blue, { r });
      C.roofTop(-1580, -150, -1530, -110, 8, '#a3a8ac', r);
      C.addBox(-1580, -150, -1530, -110, 9);
      C.footprints.push([-1580, -150, -1530, -110, 8]);
    });
    // fuel tanks
    for (const x of [-1575, -1545, -1515])
      C.tagged({ x0: x - 10, z0: -440, x1: x + 10, z1: -420 }, () => {
        C.at(x, -430);
        C.trim.cyl(x, 0.03, -430, 9.5, 9.5, 11, col('#d9dad6'), 20);
        C.trim.cyl(x, 11, -430, 9.5, 2, 1.6, col('#c9cac6'), 20);
        C.trim.box(x - 0.2, 0.03, -439.8, x + 0.2, 11.3, -439.4, col('#8d9196'));
        C.addBox(x - 8, -438, x + 8, -422, 12.6);
        C.footprints.push([x - 9.5, -439.5, x + 9.5, -420.5, 12.6]);
      }, { color: '#d9dad6' });
    // the radar: a white dome on a lattice tower
    C.tagged({ x0: -2125, z0: 470, x1: -2105, z1: 490 }, () => {
      C.at(-2115, 480);
      const m = C.metal;
      for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) m.box(-2115 + dx - 0.2, 0, 480 + dz - 0.2, -2115 + dx + 0.2, 16, 480 + dz + 0.2, col('#9aa0a6'));
      for (let y = 2; y < 16; y += 3.5) m.box(-2118.2, y, 476.8, -2111.8, y + 0.3, 483.2, col('#9aa0a6'));
      C.trim.box(-2119, 16, 476, -2111, 16.6, 484, col('#d9d4ca'));
      C.trim.ball(-2115, 21.5, 480, 6, 6, 6, col('#f4f4f0'), 14);
      C.addBox(-2119, 476, -2111, 484, 27);
      C.footprints.push([-2121, 474, -2109, 486, 27]);
    }, { color: '#f4f4f0' });
    // the fence with a gate on the road in, and guard towers in the corners
    this.fence(r);
    add(this.fenceGB, M.metal, true);
  }

  // a hardened shelter: a concrete vault 26 m wide (x), door toward the apron (dir = -1: north)
  shelter(cx, z0, z1, dir, r) {
    const C = this.city;
    C.tagged({ x0: cx - 13, z0, x1: cx + 13, z1 }, () => {
      C.at(cx, (z0 + z1) / 2);
      const conc = col('#a19f93');
      this.vault(C.trim, cx, (z0 + z1) / 2, 26, z1 - z0, 0.03, 9.5, 'z', conc, false);
      // the doors (and the back wall is part of the vault)
      const zd = dir < 0 ? z0 : z1;
      C.trim.box(cx - 11, 0.03, zd - 0.35, cx + 11, 8.4, zd + 0.35, col('#5f666c'));
      C.trim.box(cx - 0.15, 0.03, zd - 0.45, cx + 0.15, 8.4, zd + 0.45, col('#3f454a'));
      C.trim.box(cx - 13.5, 0.03, zd - 1.2, cx - 11, 9.6, zd + 1.2, conc);
      C.trim.box(cx + 11, 0.03, zd - 1.2, cx + 13.5, 9.6, zd + 1.2, conc);
      C.addBox(cx - 13, z0, cx + 13, z1, 9.5);
      C.footprints.push([cx - 13, z0, cx + 13, z1, 9.5]);
    }, { color: '#a19f93' });
    void r;
  }

  // a barrel vault: width w across (x when along = 'z'), length len along, rising h above y0
  vault(gb, cx, cz, w, len, y0, h, along, c, open = false) {
    const n = 14;
    const P = (k, s) => {
      const a = (k / n) * Math.PI, u = Math.cos(a) * (w / 2), y = y0 + Math.sin(a) * h;
      return along === 'z' ? [cx + u, y, cz + s * (len / 2)] : [cx + s * (len / 2), y, cz + u];
    };
    for (let k = 0; k < n; k++) {
      const am = ((k + 0.5) / n) * Math.PI;
      const nu = Math.cos(am) / (w / 2), ny = Math.sin(am) / h, L = Math.hypot(nu, ny);
      const N = along === 'z' ? [nu / L, ny / L, 0] : [0, ny / L, nu / L];
      gb.face(P(k, -1), P(k + 1, -1), P(k + 1, 1), P(k, 1), N, c);
    }
    if (open) return;
    // the end walls
    for (const s of [-1, 1]) {
      const C0 = along === 'z' ? [cx, y0, cz + s * (len / 2)] : [cx + s * (len / 2), y0, cz];
      const N = along === 'z' ? [0, 0, s] : [s, 0, 0];
      for (let k = 0; k < n; k++) gb.face(C0, P(k, s), P(k + 1, s), C0, N, c);
    }
  }

  // the flag of Palmera Bay on a pole in front of the HQ
  flag(x, z) {
    const C = this.city;
    C.at(x, z);
    C.metal.cyl(x, 0.03, z, 0.09, 0.06, 12, col('#d5dade'), 8);
    const cv = T.canvas(256, 160);
    const g = cv.getContext('2d');
    g.fillStyle = '#12a39a';
    g.fillRect(0, 0, 256, 160);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 54, 256, 52);
    g.fillStyle = '#ff4f8b';
    g.beginPath();
    g.arc(78, 80, 34, 0, 7);
    g.fill();
    g.fillStyle = '#1d5f3a';
    g.font = 'bold 54px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('🌴', 78, 82);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2), new THREE.MeshStandardMaterial({ map: T.tex(cv, { repeat: false }), side: THREE.DoubleSide, roughness: 0.9 }));
    m.position.set(x, 11, z + 1.65);
    m.rotation.y = Math.PI / 2;
    C.scene.add(m);
  }

  fence(r) {
    const C = this.city, gb = (this.fenceGB = new GB(true));
    const post = col('#8a9096'), wire = col('#a9afb4');
    const { x0, z0, x1, z1 } = BASE;
    const run = (ax, az, bx, bz, skip) => {
      const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 4);
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n;
        const px = ax + (bx - ax) * t0, pz = az + (bz - az) * t0, qx = ax + (bx - ax) * t1, qz = az + (bz - az) * t1;
        if (skip && skip((px + qx) / 2, (pz + qz) / 2)) continue;
        gb.box(px - 0.05, 0, pz - 0.05, px + 0.05, 3.1, pz + 0.05, post);
        for (const y of [0.4, 1.3, 2.2, 2.9]) {
          const lo = Math.min(px, qx) - 0.02, hi = Math.max(px, qx) + 0.02, lz = Math.min(pz, qz) - 0.02, hz = Math.max(pz, qz) + 0.02;
          gb.box(lo, y, lz, hi, y + 0.04, hz, wire);
        }
        const b = C.addBox(Math.min(px, qx) - 0.15, Math.min(pz, qz) - 0.15, Math.max(px, qx) + 0.15, Math.max(pz, qz) + 0.15, 3.2);
        b.noCam = true;
      }
    };
    const gate = (x, z) => Math.abs(x - x1) < 1 && Math.abs(z) < 9;
    for (let x = x0; x < x1; x += 200) {
      C.at(x, z0);
      run(x, z0, Math.min(x + 200, x1), z0);
      C.at(x, z1);
      run(x, z1, Math.min(x + 200, x1), z1);
    }
    for (let z = z0; z < z1; z += 200) {
      C.at(x0, z);
      run(x0, z, x0, Math.min(z + 200, z1));
      C.at(x1, z);
      run(x1, z, x1, Math.min(z + 200, z1), gate);
    }
    // the guard post and the barrier at the gate
    C.tagged({ x0: x1 - 14, z0: -17, x1: x1 - 6, z1: -11 }, () => {
      C.at(x1 - 10, -14);
      C.prism(x1 - 14, -17, x1 - 6, -11, 0.03, 3.2, C.fac.shed[2], { r });
      C.roofTop(x1 - 14.4, -17.4, x1 - 5.6, -10.6, 3.2, '#e8e2d6', r, false);
      C.addBox(x1 - 14, -17, x1 - 6, -11, 4);
      C.footprints.push([x1 - 14, -17, x1 - 6, -11, 3.2]);
    });
    gb.box(x1 - 3, 0, -9, x1 - 2.6, 1.1, -8.6, post);
    for (let k = 0; k < 8; k++) gb.box(x1 - 2.9, 1.0, -8.6 + k * 2, x1 - 2.7, 1.12, -7.6 + k * 2, col(k % 2 ? '#d62828' : '#ffffff'));
    // a sign at the gate
    const cv = T.canvas(512, 160);
    const g = cv.getContext('2d');
    g.fillStyle = '#2f3b2a';
    g.fillRect(0, 0, 512, 160);
    g.strokeStyle = '#e2b33c';
    g.lineWidth = 6;
    g.strokeRect(6, 6, 500, 148);
    g.fillStyle = '#f4f4ee';
    g.textAlign = 'center';
    g.font = 'bold 46px Arial, sans-serif';
    g.fillText(local('FORT PALMERA'), 256, 62);
    g.font = 'bold 26px Arial, sans-serif';
    g.fillText('AIR FORCE BASE', 256, 100);
    g.fillStyle = '#e2b33c';
    g.font = 'bold 20px Arial, sans-serif';
    g.fillText('RESTRICTED AREA · NO ENTRY', 256, 134);
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.9), new THREE.MeshStandardMaterial({ map: T.tex(cv, { repeat: false }), roughness: 0.7 }));
    sm.position.set(x1 + 6, 2.6, 16);
    sm.rotation.y = EAST;
    C.scene.add(sm);
    gb.box(x1 + 5.9, 0, 13.4, x1 + 6.05, 1.7, 13.6, post);
    gb.box(x1 + 5.9, 0, 18.4, x1 + 6.05, 1.7, 18.6, post);
    // guard towers in the corners
    for (const [x, z] of [[x0 + 6, z0 + 6], [x1 - 6, z0 + 6], [x0 + 6, z1 - 6], [x1 - 6, z1 - 6]]) {
      C.at(x, z);
      for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) gb.box(x + dx - 0.12, 0, z + dz - 0.12, x + dx + 0.12, 7, z + dz + 0.12, post);
      C.trim.box(x - 2.2, 7, z - 2.2, x + 2.2, 7.25, z + 2.2, col('#6b6f58'));
      C.trim.box(x - 2.2, 7.25, z - 2.2, x + 2.2, 8.3, z - 2.0, col('#6b6f58'));
      C.trim.box(x - 2.2, 7.25, z + 2.0, x + 2.2, 8.3, z + 2.2, col('#6b6f58'));
      C.trim.box(x - 2.4, 9.8, z - 2.4, x + 2.4, 10.1, z + 2.4, col('#585c49'));
      for (const [dx, dz] of [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]]) gb.box(x + dx - 0.06, 8.3, z + dz - 0.06, x + dx + 0.06, 9.8, z + dz + 0.06, post);
      C.addBox(x - 2, z - 2, x + 2, z + 2, 10);
    }
  }

  drawMap(g, rect, k, layer) {
    if (layer !== 'under') return;
    g.fillStyle = '#8f9a6c';
    rect(BASE.x0, BASE.z0, BASE.x1, BASE.z1);
    g.fillStyle = '#3a3e46';
    rect(RW.x - RW.hw, RW.z0, RW.x + RW.hw, RW.z1);
    rect(TW.x - TW.hw, TW.z0, TW.x + TW.hw, TW.z1);
    for (const z of [-560, 0, 560]) rect(RW.x + RW.hw, z - 10, TW.x - TW.hw, z + 10);
    rect(-1648, -6, BASE.x1, 6);
    g.fillStyle = '#b9b6ad';
    rect(APRON.x0, APRON.z0, APRON.x1, APRON.z1);
    rect(APRON.x1, -160, -1648, 160);
    g.fillStyle = '#ffffff';
    rect(RW.x - 0.8, RW.z0 + 40, RW.x + 0.8, RW.z1 - 40);
  }
}
