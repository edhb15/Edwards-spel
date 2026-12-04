// Every piece of furniture and every object you can knock over.
// Local frame: origin at the bottom centre, -z is the "front" (where you sit facing / the doors of a cupboard).
// knock: { size, stars, mass, label } → the object falls over when you run into it.
import { Shape } from './geo.js';

const METAL = '#9aa3aa';
const DARK = '#4b5258';
const WOOD = '#d4ae7c';
const DWOOD = '#8b5e3c';
const WHITE = '#f4f4f1';

function legs(s, w, d, h, t, color) {
  const x = w / 2 - t;
  const z = d / 2 - t;
  for (const [a, b] of [[-x, -z], [x, -z], [-x, z], [x, z]]) s.box(t, h, t, color || METAL, a, 0, b);
}

export const CATALOG = {
  // ------------------------------------------------------------------ static furniture
  desk: { w: 0.9, d: 0.6, h: 0.75, build(s) {
    legs(s, 0.86, 0.56, 0.71, 0.04);
    s.box(0.9, 0.04, 0.6, '#e2c79b', 0, 0.71, 0);
    s.box(0.8, 0.12, 0.45, '#c9ced2', 0, 0.56, 0.02);
  } },
  teacherDesk: { w: 1.5, d: 0.75, h: 0.76, build(s) {
    s.box(1.5, 0.05, 0.75, WOOD, 0, 0.71, 0);
    s.box(0.45, 0.71, 0.7, DWOOD, -0.5, 0, 0);
    s.box(0.04, 0.71, 0.7, DWOOD, 0.72, 0, 0);
    s.box(1.0, 0.45, 0.03, DWOOD, 0.2, 0.26, -0.34);
    s.box(0.36, 0.02, 0.26, '#2d2d2d', 0.25, 0.76, 0.1); // laptop
    s.box(0.36, 0.24, 0.02, '#2d2d2d', 0.25, 0.77, 0.23, -0.3);
  } },
  labBench: { w: 2.2, d: 0.8, h: 0.92, build(s) {
    s.box(2.2, 0.86, 0.8, '#eef1f3', 0, 0, 0);
    s.box(2.24, 0.06, 0.84, '#2f3a40', 0, 0.86, 0);
    s.box(0.06, 0.35, 0.06, METAL, 0.8, 0.92, 0.28);
    s.box(0.2, 0.05, 0.05, METAL, 0.8, 1.22, 0.2);
  } },
  workbench: { w: 1.9, d: 0.9, h: 0.9, build(s) {
    legs(s, 1.84, 0.84, 0.82, 0.08, DWOOD);
    s.box(1.9, 0.08, 0.9, '#c49a63', 0, 0.82, 0);
    s.box(1.7, 0.04, 0.7, '#a37b4b', 0, 0.2, 0);
    s.box(0.18, 0.12, 0.1, DARK, 0.8, 0.9, -0.38);
  } },
  table: { w: 1.4, d: 0.9, h: 0.74, build(s) {
    legs(s, 1.34, 0.84, 0.7, 0.05);
    s.box(1.4, 0.04, 0.9, '#e9dcc2', 0, 0.7, 0);
  } },
  lowTable: { w: 1.3, d: 0.8, h: 0.52, build(s) {
    legs(s, 1.24, 0.74, 0.48, 0.06, '#f2c14e');
    s.box(1.3, 0.04, 0.8, '#fff7e0', 0, 0.48, 0);
  } },
  roundTable: { w: 1.1, d: 1.1, h: 0.74, build(s) {
    s.cyl(0.06, 0.06, 0.7, METAL, 0, 0, 0);
    s.cyl(0.35, 0.35, 0.03, DARK, 0, 0, 0, 14);
    s.cyl(0.55, 0.55, 0.04, '#f1e6cf', 0, 0.7, 0, 18);
  } },
  longTable: { w: 1.1, d: 5.2, h: 0.74, build(s) {
    for (const z of [-2.3, 0, 2.3]) for (const x of [-0.45, 0.45]) s.box(0.06, 0.7, 0.06, METAL, x, 0, z);
    s.box(1.1, 0.05, 5.2, '#dcc7a1', 0, 0.7, 0);
  } },
  canteenTable: { w: 2.6, d: 0.9, h: 0.74, build(s) {
    for (const x of [-1.15, 1.15]) for (const z of [-0.35, 0.35]) s.box(0.05, 0.7, 0.05, METAL, x, 0, z);
    s.box(2.6, 0.04, 0.9, '#f3efe6', 0, 0.7, 0);
  } },
  shelf: { w: 1.4, d: 0.38, h: 1.9, tall: true, build(s) {
    s.box(1.4, 1.9, 0.04, DWOOD, 0, 0, 0.17);
    s.box(0.04, 1.9, 0.38, DWOOD, -0.68, 0, 0);
    s.box(0.04, 1.9, 0.38, DWOOD, 0.68, 0, 0);
    const cols = ['#c0392b', '#2980b9', '#27ae60', '#f39c12', '#8e44ad', '#16a085', '#d35400', '#2c3e50'];
    for (let r = 0; r < 4; r++) {
      s.box(1.36, 0.03, 0.36, WOOD, 0, 0.05 + r * 0.46, 0);
      let x = -0.62;
      let n = r * 3;
      while (x < 0.55) {
        const bw = 0.05 + ((n * 37) % 5) * 0.012;
        const bh = 0.26 + ((n * 13) % 4) * 0.03;
        s.box(bw, bh, 0.25, cols[n % cols.length], x + bw / 2, 0.08 + r * 0.46, 0.02);
        x += bw + 0.008;
        n++;
      }
    }
    s.box(1.4, 0.03, 0.38, DWOOD, 0, 1.87, 0);
  } },
  toyShelf: { w: 1.2, d: 0.38, h: 0.9, build(s) {
    s.box(1.2, 0.9, 0.36, '#ffffff', 0, 0, 0);
    const cols = ['#ff6b6b', '#ffd93d', '#6bcB77', '#4d96ff'];
    for (let i = 0; i < 4; i++) s.box(0.24, 0.26, 0.3, cols[i], -0.42 + i * 0.28, 0.08 + (i % 2) * 0.4, -0.04);
  } },
  lockers: { w: 1.5, d: 0.5, h: 1.85, tall: true, build(s) {
    s.box(1.5, 1.85, 0.48, '#3f7fbf', 0, 0, 0.01);
    for (let i = 0; i < 3; i++) {
      const x = -0.5 + i * 0.5;
      s.box(0.46, 1.75, 0.02, '#4f92d6', x, 0.05, -0.24);
      for (let k = 0; k < 4; k++) s.box(0.3, 0.015, 0.01, '#2c5d8f', x, 1.4 + k * 0.05, -0.255);
      s.box(0.03, 0.12, 0.03, '#ddd', x + 0.17, 0.9, -0.26);
    }
  } },
  closet: { w: 1.0, d: 0.6, h: 2.0, tall: true, build(s) {
    s.box(1.0, 2.0, 0.58, '#e9e3d6', 0, 0, 0.01);
    s.box(0.47, 1.9, 0.02, '#f4efe4', -0.245, 0.05, -0.28);
    s.box(0.47, 1.9, 0.02, '#f4efe4', 0.245, 0.05, -0.28);
    s.box(0.03, 0.2, 0.03, DARK, -0.05, 1.0, -0.3);
    s.box(0.03, 0.2, 0.03, DARK, 0.05, 1.0, -0.3);
  } },
  cabinet: { w: 0.5, d: 0.6, h: 1.3, build(s) {
    s.box(0.5, 1.3, 0.6, '#8a949b', 0, 0, 0);
    for (let i = 0; i < 4; i++) s.box(0.12, 0.03, 0.03, '#ddd', 0, 0.2 + i * 0.32, -0.31);
  } },
  sofa: { w: 1.9, d: 0.85, h: 0.85, build(s) {
    s.box(1.9, 0.42, 0.85, '#3e6e8e', 0, 0, 0);
    s.box(1.9, 0.45, 0.22, '#3e6e8e', 0, 0.4, 0.32);
    s.box(0.2, 0.25, 0.85, '#335d78', -0.85, 0.42, 0);
    s.box(0.2, 0.25, 0.85, '#335d78', 0.85, 0.42, 0);
    s.box(0.7, 0.12, 0.6, '#4b80a3', -0.38, 0.42, -0.05);
    s.box(0.7, 0.12, 0.6, '#4b80a3', 0.38, 0.42, -0.05);
  } },
  counter: { w: 2.0, d: 0.62, h: 0.92, build(s) {
    s.box(2.0, 0.86, 0.6, '#f3f0e8', 0, 0, 0);
    s.box(2.02, 0.05, 0.62, '#6e6259', 0, 0.86, 0);
    for (let i = 0; i < 3; i++) s.box(0.1, 0.02, 0.02, DARK, -0.66 + i * 0.66, 0.7, -0.31);
  } },
  coffeeCounter: { w: 2.0, d: 0.62, h: 0.92, build(s) {
    CATALOG.counter.build(s);
    s.box(0.35, 0.45, 0.38, '#2b2b2b', 0.4, 0.91, 0.05);
    s.box(0.2, 0.08, 0.1, '#c0392b', 0.4, 1.2, -0.15);
    s.cyl(0.05, 0.05, 0.1, '#ffffff', 0.4, 0.95, -0.12);
    s.box(0.3, 0.3, 0.3, '#d9d9d9', -0.5, 0.91, 0.1);
  } },
  stove: { w: 0.7, d: 0.62, h: 0.92, build(s) {
    s.box(0.7, 0.9, 0.6, '#f7f7f7', 0, 0, 0);
    s.box(0.5, 0.35, 0.02, '#333', 0, 0.25, -0.3);
    for (const [x, z] of [[-0.17, -0.13], [0.17, -0.13], [-0.17, 0.15], [0.17, 0.15]]) s.cyl(0.09, 0.09, 0.02, '#222', x, 0.9, z, 12);
  } },
  fridge: { w: 0.7, d: 0.68, h: 1.85, tall: true, build(s) {
    s.box(0.7, 1.85, 0.66, '#f5f6f7', 0, 0, 0);
    s.box(0.68, 0.02, 0.02, '#bbb', 0, 1.2, -0.34);
    s.box(0.03, 0.4, 0.04, '#999', 0.28, 1.3, -0.35);
    s.box(0.03, 0.3, 0.04, '#999', 0.28, 0.8, -0.35);
    s.box(0.12, 0.1, 0.01, '#f39c12', -0.15, 1.5, -0.335);
  } },
  bench: { w: 1.8, d: 0.4, h: 0.46, build(s) {
    s.box(1.8, 0.05, 0.4, '#c89a62', 0, 0.41, 0);
    s.box(0.06, 0.41, 0.36, METAL, -0.8, 0, 0);
    s.box(0.06, 0.41, 0.36, METAL, 0.8, 0, 0);
  } },
  toilet: { w: 0.42, d: 0.65, h: 0.8, build(s) {
    s.cyl(0.18, 0.15, 0.4, WHITE, 0, 0, -0.05, 12);
    s.box(0.42, 0.04, 0.5, WHITE, 0, 0.4, -0.05);
    s.box(0.4, 0.4, 0.17, WHITE, 0, 0.4, 0.23);
  } },
  sink: { w: 0.55, d: 0.42, h: 0.9, build(s) {
    s.box(0.08, 0.8, 0.08, WHITE, 0, 0, 0.12);
    s.box(0.55, 0.14, 0.42, WHITE, 0, 0.78, 0);
    s.box(0.04, 0.16, 0.04, METAL, 0, 0.92, 0.12);
    s.box(0.5, 0.6, 0.02, '#cfe9f5', 0, 1.15, 0.2);
  } },
  machine: { w: 1.3, d: 1.0, h: 1.35, build(s) {
    s.box(1.3, 0.9, 1.0, '#4f7d5c', 0, 0, 0);
    s.box(0.6, 0.45, 0.6, '#3c6147', -0.2, 0.9, 0.1);
    s.cyl(0.12, 0.12, 0.3, METAL, 0.4, 0.9, -0.2, 10);
    s.box(0.2, 0.2, 0.05, '#f1c40f', 0.4, 0.5, -0.52);
  } },
  foodCounter: { w: 4.0, d: 0.8, h: 1.0, build(s) {
    s.box(4.0, 0.9, 0.8, '#b8bec4', 0, 0, 0);
    s.box(4.0, 0.06, 0.82, '#7d8790', 0, 0.9, 0);
    for (let i = 0; i < 4; i++) s.box(0.7, 0.12, 0.45, ['#e67e22', '#f1c40f', '#27ae60', '#c0392b'][i], -1.4 + i * 0.95, 0.9, 0.05);
    s.box(4.0, 0.04, 0.4, '#ddd', 0, 1.35, 0.1);
    for (const x of [-1.9, 1.9]) s.box(0.04, 0.45, 0.04, METAL, x, 0.92, 0.25);
  } },
  milkMachine: { w: 0.7, d: 0.6, h: 1.6, tall: true, build(s) {
    s.box(0.7, 1.6, 0.6, '#e8eef2', 0, 0, 0);
    s.box(0.5, 0.35, 0.02, '#2980b9', 0, 1.05, -0.31);
    s.box(0.1, 0.1, 0.1, METAL, 0, 0.75, -0.32);
  } },
  receptionDesk: { w: 2.4, d: 0.8, h: 1.1, build(s) {
    s.box(2.4, 1.05, 0.8, '#b06b3a', 0, 0, 0);
    s.box(2.5, 0.06, 0.4, '#e9dcc8', 0, 1.05, -0.25);
    s.box(0.5, 0.35, 0.05, '#222', 0.4, 1.05, 0.1, -0.2);
  } },
  mats: { w: 2.0, d: 1.0, h: 0.4, build(s) {
    for (let i = 0; i < 4; i++) s.box(2.0, 0.1, 1.0, i % 2 ? '#2e86de' : '#1f6fbd', 0, i * 0.1, 0);
  } },
  wallBars: { w: 2.4, d: 0.2, h: 2.6, decor: true, build(s) {
    s.box(0.08, 2.6, 0.08, DWOOD, -1.16, 0, 0);
    s.box(0.08, 2.6, 0.08, DWOOD, 1.16, 0, 0);
    for (let i = 0; i < 13; i++) s.cbox(2.3, 0.04, 0.04, WOOD, 0, 0.15 + i * 0.19, 0);
  } },
  hoop: { w: 1.6, d: 1.0, h: 3.4, decor: true, build(s) {
    s.box(1.6, 1.0, 0.05, '#ffffff', 0, 2.4, 0.45);
    s.box(0.5, 0.4, 0.06, '#e74c3c', 0, 2.55, 0.42);
    s.ccyl(0.24, 0.24, 0.03, '#e67e22', 0, 2.6, 0.12, 16);
    s.box(0.06, 0.06, 0.4, '#555', 0, 2.55, 0.25);
  } },
  rug: { w: 3.0, d: 2.2, h: 0.02, decor: true, build(s) {
    s.box(3.0, 0.015, 2.2, '#5dade2', 0, 0, 0);
    s.box(2.4, 0.02, 1.6, '#f7dc6f', 0, 0, 0);
    s.box(1.2, 0.025, 0.8, '#ec7063', 0, 0, 0);
  } },
  beanBag: { w: 0.8, d: 0.8, h: 0.5, build(s) {
    s.sphere(0.42, '#e67e22', 0, 0.25, 0, 10, 0.6);
  } },
  noticeBoard: { w: 1.6, d: 0.06, h: 2.0, decor: true, build(s) {
    s.box(1.6, 1.0, 0.04, '#b5825a', 0, 1.0, 0);
    const c = ['#ffffff', '#fff59d', '#80deea', '#f48fb1', '#c5e1a5'];
    for (let i = 0; i < 7; i++) s.box(0.3, 0.36, 0.01, c[i % c.length], -0.55 + (i % 4) * 0.37, 1.12 + Math.floor(i / 4) * 0.42, -0.025, 0, 0, (i % 3 - 1) * 0.08);
  } },
  clock: { w: 0.4, d: 0.05, h: 2.9, decor: true, build(s) {
    s.ccyl(0.2, 0.2, 0.04, '#ffffff', 0, 2.65, 0, 18, Math.PI / 2);
    s.cbox(0.02, 0.14, 0.02, '#111', 0, 2.7, -0.03);
    s.cbox(0.1, 0.02, 0.02, '#111', 0.04, 2.65, -0.03);
  } },
  fountain: { w: 0.5, d: 0.4, h: 1.0, build(s) {
    s.box(0.45, 0.9, 0.35, '#b9c3c9', 0, 0, 0);
    s.box(0.5, 0.1, 0.42, '#d7dde1', 0, 0.9, -0.02);
  } },
  pingpong: { w: 1.5, d: 2.7, h: 0.76, build(s) {
    legs(s, 1.3, 2.4, 0.72, 0.06, DARK);
    s.box(1.5, 0.04, 2.7, '#1e7b4f', 0, 0.72, 0);
    s.box(1.5, 0.004, 0.02, '#fff', 0, 0.761, 0);
    s.box(1.7, 0.15, 0.02, '#eee', 0, 0.76, 0);
  } },
  bigPlant: { w: 0.9, d: 0.9, h: 1.9, build(s) {
    s.cyl(0.38, 0.3, 0.55, '#c0643d', 0, 0, 0, 12);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      s.sphere(0.32, i % 2 ? '#2e8b57' : '#3cb371', Math.cos(a) * 0.2, 1.1 + (i % 3) * 0.25, Math.sin(a) * 0.2, 8);
    }
  } },
  piano: { w: 1.5, d: 0.6, h: 1.25, build(s) {
    s.box(1.5, 1.25, 0.6, '#2b1d16', 0, 0, 0.05);
    s.box(1.4, 0.05, 0.25, '#f8f8f8', 0, 0.72, -0.3);
    for (let i = 0; i < 14; i++) s.box(0.04, 0.02, 0.15, '#111', -0.62 + i * 0.095, 0.77, -0.33);
  } },

  // ------------------------------------------------------------------ things you can knock over
  chair: { w: 0.44, d: 0.44, h: 0.86, knock: { size: 'medium', stars: 0.3, mass: 4, label: 'en stol' }, tint: true, build(s) {
    legs(s, 0.4, 0.4, 0.44, 0.03, '#d0d4d8');
    s.box(0.44, 0.04, 0.42, '#ffffff', 0, 0.44, 0);
    s.box(0.44, 0.3, 0.04, '#ffffff', 0, 0.56, 0.2);
    s.box(0.03, 0.14, 0.03, '#d0d4d8', -0.18, 0.46, 0.2);
    s.box(0.03, 0.14, 0.03, '#d0d4d8', 0.18, 0.46, 0.2);
  } },
  stool: { w: 0.36, d: 0.36, h: 0.7, knock: { size: 'medium', stars: 0.3, mass: 3, label: 'en pall' }, build(s) {
    s.cyl(0.02, 0.02, 0.66, METAL, -0.12, 0, -0.12, 6);
    s.cyl(0.02, 0.02, 0.66, METAL, 0.12, 0, -0.12, 6);
    s.cyl(0.02, 0.02, 0.66, METAL, -0.12, 0, 0.12, 6);
    s.cyl(0.02, 0.02, 0.66, METAL, 0.12, 0, 0.12, 6);
    s.cyl(0.18, 0.18, 0.05, '#2f3a40', 0, 0.66, 0, 12);
  } },
  kidChair: { w: 0.34, d: 0.34, h: 0.62, knock: { size: 'small', stars: 0.1, mass: 2, label: 'en barnstol' }, tint: true, build(s) {
    legs(s, 0.3, 0.3, 0.3, 0.035, '#ffffff');
    s.box(0.34, 0.04, 0.32, '#ffffff', 0, 0.3, 0);
    s.box(0.34, 0.26, 0.04, '#ffffff', 0, 0.36, 0.15);
  } },
  officeChair: { w: 0.6, d: 0.6, h: 1.05, knock: { size: 'medium', stars: 0.4, mass: 7, label: 'en kontorsstol' }, build(s) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      s.box(0.05, 0.05, 0.28, DARK, Math.sin(a) * 0.13, 0.03, Math.cos(a) * 0.13, 0, a, 0);
    }
    s.cyl(0.03, 0.03, 0.4, METAL, 0, 0.05, 0, 8);
    s.box(0.5, 0.08, 0.48, '#26323a', 0, 0.45, 0);
    s.box(0.48, 0.5, 0.07, '#26323a', 0, 0.55, 0.24);
  } },
  trashCan: { w: 0.38, d: 0.38, h: 0.6, knock: { size: 'medium', stars: 0.3, mass: 3, label: 'en papperskorg' }, build(s) {
    s.cyl(0.19, 0.16, 0.58, '#5f6b73', 0, 0, 0, 12);
    s.cyl(0.2, 0.2, 0.04, '#3c444a', 0, 0.56, 0, 12);
    s.box(0.12, 0.1, 0.12, '#ffffff', 0.03, 0.55, 0.02, 0.3, 0.5, 0);
  } },
  plant: { w: 0.5, d: 0.5, h: 1.25, knock: { size: 'medium', stars: 0.4, mass: 6, label: 'en krukväxt' }, build(s) {
    s.cyl(0.2, 0.15, 0.38, '#c0643d', 0, 0, 0, 12);
    s.cyl(0.02, 0.02, 0.4, '#4e7a3a', 0, 0.38, 0, 5);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      s.sphere(0.2, i % 2 ? '#2e8b57' : '#45b36b', Math.cos(a) * 0.12, 0.8 + (i % 2) * 0.18, Math.sin(a) * 0.12, 8);
    }
  } },
  smallPlant: { w: 0.22, d: 0.22, h: 0.4, knock: { size: 'small', stars: 0.1, mass: 1, label: 'en liten blomma' }, build(s) {
    s.cyl(0.1, 0.08, 0.16, '#d9774b', 0, 0, 0, 10);
    s.sphere(0.12, '#e84393', 0, 0.28, 0, 8);
    s.sphere(0.09, '#45b36b', 0.06, 0.22, 0.03, 6);
  } },
  books: { w: 0.3, d: 0.22, h: 0.18, knock: { size: 'small', stars: 0.1, mass: 1, label: 'en bokhög' }, build(s) {
    s.box(0.28, 0.05, 0.21, '#c0392b', 0, 0, 0);
    s.box(0.26, 0.05, 0.2, '#2980b9', 0.01, 0.05, 0, 0, 0.15, 0);
    s.box(0.27, 0.06, 0.2, '#f1c40f', -0.01, 0.1, 0, 0, -0.1, 0);
  } },
  globe: { w: 0.32, d: 0.32, h: 0.5, knock: { size: 'small', stars: 0.1, mass: 1, label: 'en jordglob' }, build(s) {
    s.cyl(0.1, 0.12, 0.03, DWOOD, 0, 0, 0, 10);
    s.cyl(0.015, 0.015, 0.14, '#c9a227', 0, 0.03, 0, 6);
    s.sphere(0.15, '#2e86de', 0, 0.32, 0, 12);
    s.sphere(0.09, '#27ae60', 0.07, 0.36, -0.06, 8);
  } },
  mug: { w: 0.12, d: 0.12, h: 0.12, knock: { size: 'small', stars: 0.1, mass: 0.4, label: 'en kaffekopp' }, build(s) {
    s.cyl(0.05, 0.045, 0.1, '#ffffff', 0, 0, 0, 10);
    s.box(0.02, 0.06, 0.04, '#ffffff', 0.06, 0.02, 0);
  } },
  box: { w: 0.55, d: 0.42, h: 0.45, knock: { size: 'medium', stars: 0.3, mass: 4, label: 'en kartong' }, build(s) {
    s.box(0.55, 0.45, 0.42, '#c8a06a', 0, 0, 0);
    s.box(0.56, 0.04, 0.06, '#d9c08d', 0, 0.42, 0);
  } },
  boxStack: { w: 0.6, d: 0.45, h: 0.95, knock: { size: 'medium', stars: 0.5, mass: 8, label: 'en kartongstapel' }, build(s) {
    s.box(0.6, 0.48, 0.45, '#c8a06a', 0, 0, 0);
    s.box(0.5, 0.45, 0.4, '#b88d58', 0.03, 0.48, 0, 0, 0.12, 0);
    s.box(0.3, 0.02, 0.2, '#ffffff', 0, 0.3, -0.23);
  } },
  cone: { w: 0.3, d: 0.3, h: 0.45, knock: { size: 'small', stars: 0.1, mass: 0.6, label: 'en kon' }, build(s) {
    s.box(0.3, 0.03, 0.3, '#e8590c', 0, 0, 0);
    s.cyl(0.02, 0.12, 0.42, '#ff7a1a', 0, 0.03, 0, 10);
    s.cyl(0.07, 0.09, 0.08, '#ffffff', 0, 0.2, 0, 10);
  } },
  blocks: { w: 0.3, d: 0.3, h: 0.6, knock: { size: 'small', stars: 0.1, mass: 1, label: 'ett klosstorn' }, build(s) {
    const c = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#9b59b6'];
    for (let i = 0; i < 5; i++) s.box(0.24, 0.12, 0.24, c[i], ((i % 2) - 0.5) * 0.03, i * 0.12, 0, 0, i * 0.3, 0);
  } },
  teddy: { w: 0.3, d: 0.25, h: 0.38, knock: { size: 'small', stars: 0.1, mass: 0.5, label: 'en nalle' }, build(s) {
    s.sphere(0.13, '#a0522d', 0, 0.13, 0, 10);
    s.sphere(0.1, '#a0522d', 0, 0.3, 0, 10);
    s.sphere(0.04, '#8b4513', -0.08, 0.38, 0, 6);
    s.sphere(0.04, '#8b4513', 0.08, 0.38, 0, 6);
  } },
  easel: { w: 0.75, d: 0.55, h: 1.5, knock: { size: 'medium', stars: 0.4, mass: 4, label: 'ett målarstaffli' }, build(s) {
    s.box(0.05, 1.5, 0.05, DWOOD, -0.3, 0, 0.12, -0.12, 0, 0.12);
    s.box(0.05, 1.5, 0.05, DWOOD, 0.3, 0, 0.12, -0.12, 0, -0.12);
    s.box(0.05, 1.4, 0.05, DWOOD, 0, 0, 0.22, 0.3, 0, 0);
    s.box(0.7, 0.6, 0.02, '#ffffff', 0, 0.7, 0.05, -0.12, 0, 0);
    s.box(0.25, 0.2, 0.025, '#ff6b6b', -0.1, 0.9, 0.04, -0.12, 0, 0);
    s.box(0.2, 0.25, 0.025, '#4d96ff', 0.15, 0.8, 0.04, -0.12, 0, 0);
  } },
  lamp: { w: 0.4, d: 0.4, h: 1.6, knock: { size: 'medium', stars: 0.4, mass: 3, label: 'en golvlampa' }, build(s) {
    s.cyl(0.17, 0.17, 0.03, DARK, 0, 0, 0, 12);
    s.cyl(0.02, 0.02, 1.3, METAL, 0, 0.03, 0, 6);
    s.cyl(0.12, 0.2, 0.26, '#fff3c4', 0, 1.32, 0, 12);
  } },
  coatRack: { w: 0.5, d: 0.5, h: 1.8, knock: { size: 'medium', stars: 0.5, mass: 4, label: 'en klädhängare' }, build(s) {
    s.cyl(0.2, 0.22, 0.04, DWOOD, 0, 0, 0, 10);
    s.cyl(0.025, 0.025, 1.75, DWOOD, 0, 0.04, 0, 6);
    s.box(0.36, 0.55, 0.12, '#c0392b', 0.12, 1.05, 0, 0, 0, 0.15);
    s.box(0.3, 0.45, 0.1, '#2c3e50', -0.1, 1.15, 0.05, 0, 0.5, -0.12);
  } },
  skeleton: { w: 0.6, d: 0.45, h: 1.75, knock: { size: 'large', stars: 1.0, mass: 8, label: 'skelettet i NO-salen' }, build(s) {
    const B = '#f3efe0';
    s.cyl(0.25, 0.25, 0.04, DARK, 0, 0, 0, 10);
    s.cyl(0.02, 0.02, 0.6, METAL, 0, 0.04, 0.1, 6);
    s.box(0.07, 0.62, 0.07, B, -0.09, 0.1, 0);
    s.box(0.07, 0.62, 0.07, B, 0.09, 0.1, 0);
    s.box(0.3, 0.12, 0.14, B, 0, 0.72, 0);
    s.box(0.05, 0.42, 0.05, B, 0, 0.84, 0.02);
    for (let i = 0; i < 4; i++) s.box(0.34 - i * 0.03, 0.03, 0.18, B, 0, 0.95 + i * 0.08, 0.02);
    s.box(0.42, 0.05, 0.08, B, 0, 1.3, 0.02);
    s.box(0.05, 0.6, 0.05, B, -0.23, 0.72, 0.02, 0, 0, 0.12);
    s.box(0.05, 0.6, 0.05, B, 0.23, 0.72, 0.02, 0, 0, -0.12);
    s.sphere(0.12, B, 0, 1.5, 0.01, 10);
    s.box(0.1, 0.06, 0.1, B, 0, 1.39, -0.02);
    s.sphere(0.03, '#222', -0.045, 1.52, -0.1, 6);
    s.sphere(0.03, '#222', 0.045, 1.52, -0.1, 6);
  } },
  boardStand: { w: 1.5, d: 0.6, h: 1.9, knock: { size: 'large', stars: 0.8, mass: 12, label: 'en whiteboardtavla' }, build(s) {
    for (const x of [-0.65, 0.65]) {
      s.box(0.05, 1.85, 0.05, METAL, x, 0.05, 0);
      s.box(0.06, 0.05, 0.55, METAL, x, 0.02, 0);
    }
    s.box(1.4, 0.9, 0.04, '#ffffff', 0, 0.85, 0);
    s.box(0.5, 0.05, 0.01, '#1d4fb8', -0.2, 1.5, -0.025);
    s.box(0.35, 0.05, 0.01, '#c0262d', 0.1, 1.3, -0.025, 0, 0, 0.2);
    s.box(0.45, 0.04, 0.01, '#178a3a', -0.1, 1.1, -0.025);
  } },
  trophyCase: { w: 1.1, d: 0.45, h: 1.8, tall: true, knock: { size: 'large', stars: 1.0, mass: 25, label: 'pokalskåpet' }, build(s) {
    s.box(1.1, 1.8, 0.45, '#5b3a22', 0, 0, 0);
    s.box(1.0, 1.6, 0.02, '#c9e8f5', 0, 0.12, -0.22);
    for (let r = 0; r < 3; r++)
      for (let i = 0; i < 3; i++) {
        s.cyl(0.04, 0.08, 0.06, '#d4a017', -0.32 + i * 0.32, 0.2 + r * 0.52, 0, 8);
        s.cyl(0.08, 0.04, 0.18, '#f1c40f', -0.32 + i * 0.32, 0.27 + r * 0.52, 0, 8);
      }
  } },
  vaultBox: { w: 1.3, d: 0.6, h: 1.05, knock: { size: 'large', stars: 0.9, mass: 30, label: 'plinten' }, build(s) {
    for (let i = 0; i < 4; i++) s.box(1.3 - i * 0.06, 0.24, 0.6 - i * 0.03, i % 2 ? '#b07a45' : '#c48b52', 0, i * 0.24, 0);
    s.box(1.12, 0.1, 0.5, '#f2ead8', 0, 0.96, 0);
  } },
  aquarium: { w: 1.2, d: 0.5, h: 1.45, knock: { size: 'large', stars: 1.0, mass: 30, label: 'akvariet' }, build(s) {
    s.box(1.2, 0.8, 0.5, '#3a3a3a', 0, 0, 0);
    s.box(1.2, 0.6, 0.5, '#5ec5f2', 0, 0.8, 0);
    s.box(1.22, 0.05, 0.52, '#222', 0, 1.4, 0);
    s.box(0.12, 0.06, 0.02, '#ff8c00', -0.2, 1.05, -0.26);
    s.box(0.1, 0.05, 0.02, '#ffd700', 0.25, 0.95, -0.26);
    s.box(0.04, 0.3, 0.04, '#2e8b57', 0.4, 0.8, 0.1);
  } },
  ballCart: { w: 0.9, d: 0.6, h: 1.0, knock: { size: 'medium', stars: 0.5, mass: 10, label: 'bollvagnen' }, build(s) {
    s.box(0.9, 0.05, 0.6, DARK, 0, 0.1, 0);
    for (const [x, z] of [[-0.42, -0.27], [0.42, -0.27], [-0.42, 0.27], [0.42, 0.27]]) s.box(0.03, 0.85, 0.03, METAL, x, 0.12, z);
    const c = ['#e67e22', '#e74c3c', '#f1c40f', '#3498db'];
    for (let i = 0; i < 8; i++) s.sphere(0.13, c[i % 4], -0.3 + (i % 4) * 0.2, 0.3 + Math.floor(i / 4) * 0.25, ((i % 2) - 0.5) * 0.2, 8);
  } },
  sawhorse: { w: 1.0, d: 0.45, h: 0.75, knock: { size: 'medium', stars: 0.4, mass: 5, label: 'en sågbock' }, build(s) {
    s.box(1.0, 0.08, 0.1, '#c49a63', 0, 0.67, 0);
    for (const x of [-0.4, 0.4]) {
      s.box(0.06, 0.72, 0.06, '#a37b4b', x, 0, -0.12, 0.3, 0, 0);
      s.box(0.06, 0.72, 0.06, '#a37b4b', x, 0, 0.12, -0.3, 0, 0);
    }
  } },
  planks: { w: 0.5, d: 0.5, h: 1.6, knock: { size: 'medium', stars: 0.5, mass: 8, label: 'en bunt plankor' }, build(s) {
    for (let i = 0; i < 5; i++) s.box(0.12, 1.6, 0.04, '#d8b07a', -0.2 + i * 0.1, 0, 0.1 - (i % 2) * 0.05, 0.15, 0, (i - 2) * 0.03);
  } },
  toolbox: { w: 0.45, d: 0.22, h: 0.25, knock: { size: 'small', stars: 0.1, mass: 3, label: 'en verktygslåda' }, build(s) {
    s.box(0.45, 0.2, 0.22, '#c0392b', 0, 0, 0);
    s.box(0.25, 0.05, 0.04, DARK, 0, 0.2, 0);
  } },
  drum: { w: 0.6, d: 0.6, h: 0.9, knock: { size: 'medium', stars: 0.5, mass: 15, label: 'en oljetunna' }, build(s) {
    s.cyl(0.29, 0.29, 0.88, '#1f5fa6', 0, 0, 0, 14);
    s.cyl(0.3, 0.3, 0.03, '#174a82', 0, 0.3, 0, 14);
    s.cyl(0.3, 0.3, 0.03, '#174a82', 0, 0.6, 0, 14);
  } },
  flasks: { w: 0.36, d: 0.2, h: 0.28, knock: { size: 'small', stars: 0.1, mass: 1, label: 'några provrör' }, build(s) {
    s.box(0.36, 0.04, 0.18, '#ddd', 0, 0, 0);
    const c = ['#e74c3c', '#2ecc71', '#3498db', '#f1c40f'];
    for (let i = 0; i < 4; i++) s.cyl(0.025, 0.025, 0.22, c[i], -0.12 + i * 0.08, 0.04, 0, 8);
  } },
  microscope: { w: 0.22, d: 0.25, h: 0.38, knock: { size: 'small', stars: 0.1, mass: 2, label: 'ett mikroskop' }, build(s) {
    s.box(0.2, 0.04, 0.24, '#2c3e50', 0, 0, 0);
    s.box(0.05, 0.25, 0.05, '#2c3e50', 0, 0.04, 0.08, 0.2, 0, 0);
    s.cyl(0.03, 0.03, 0.16, '#ecf0f1', 0, 0.2, 0, 8, 0.4, 0, 0);
  } },
  pot: { w: 0.32, d: 0.26, h: 0.18, knock: { size: 'small', stars: 0.1, mass: 1, label: 'en kastrull' }, build(s) {
    s.cyl(0.12, 0.11, 0.15, '#b8c2c9', 0, 0, 0, 12);
    s.box(0.12, 0.02, 0.03, DARK, 0.17, 0.12, 0);
  } },
  plates: { w: 0.26, d: 0.26, h: 0.14, knock: { size: 'small', stars: 0.1, mass: 1, label: 'en tallrikstrave' }, build(s) {
    for (let i = 0; i < 6; i++) s.cyl(0.12, 0.1, 0.02, '#ffffff', 0, i * 0.022, 0, 14);
  } },
  trays: { w: 0.48, d: 0.36, h: 0.3, knock: { size: 'small', stars: 0.1, mass: 2, label: 'en brickstapel' }, build(s) {
    for (let i = 0; i < 8; i++) s.box(0.46, 0.03, 0.34, i % 2 ? '#e67e22' : '#d35400', 0, i * 0.035, 0);
  } },
  recycling: { w: 1.1, d: 0.45, h: 1.0, knock: { size: 'medium', stars: 0.5, mass: 9, label: 'sopsorteringen' }, build(s) {
    const c = ['#27ae60', '#2980b9', '#f1c40f'];
    for (let i = 0; i < 3; i++) {
      s.box(0.34, 0.9, 0.42, c[i], -0.37 + i * 0.37, 0, 0);
      s.box(0.3, 0.05, 0.38, '#333', -0.37 + i * 0.37, 0.9, 0);
    }
  } },
  thermos: { w: 0.14, d: 0.14, h: 0.32, knock: { size: 'small', stars: 0.1, mass: 1, label: 'en kaffetermos' }, build(s) {
    s.cyl(0.07, 0.07, 0.26, '#7f8c8d', 0, 0, 0, 10);
    s.cyl(0.05, 0.06, 0.06, '#2c3e50', 0, 0.26, 0, 10);
  } },
  trophy: { w: 0.16, d: 0.16, h: 0.3, knock: { size: 'small', stars: 0.1, mass: 1, label: 'en pokal' }, build(s) {
    s.box(0.14, 0.06, 0.14, '#2c3e50', 0, 0, 0);
    s.cyl(0.03, 0.05, 0.08, '#d4a017', 0, 0.06, 0, 8);
    s.cyl(0.09, 0.04, 0.14, '#f1c40f', 0, 0.14, 0, 10);
  } },
  rolls: { w: 0.24, d: 0.24, h: 0.36, knock: { size: 'small', stars: 0.1, mass: 1, label: 'en hög toapapper' }, build(s) {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) s.cyl(0.055, 0.055, 0.11, '#ffffff', -0.055 + j * 0.11, i * 0.12, ((i + j) % 2) * 0.02, 10);
  } },
  bag: { w: 0.4, d: 0.25, h: 0.42, knock: { size: 'small', stars: 0.1, mass: 1.5, label: 'en gympapåse' }, build(s) {
    s.box(0.38, 0.36, 0.22, '#8e44ad', 0, 0, 0);
    s.box(0.04, 0.12, 0.04, '#5b2c6f', 0, 0.36, 0);
  } },
  basketball: { w: 0.26, d: 0.26, h: 0.26, knock: { size: 'small', stars: 0.1, mass: 0.6, label: 'en basketboll' }, build(s) {
    s.sphere(0.12, '#e67e22', 0, 0.12, 0, 10);
  } },
  // ------------------------------------------------------------------ the schoolyard
  tree: { w: 0.6, d: 0.6, h: 6.5, tall: true, build(s) {
    s.cyl(0.2, 0.28, 3.0, '#6b4a33', 0, 0, 0, 9);
    s.cyl(0.08, 0.12, 1.2, '#6b4a33', 0.35, 2.4, 0.1, 6, 0, 0, -0.6);
    s.cyl(0.08, 0.12, 1.2, '#6b4a33', -0.3, 2.5, -0.15, 6, 0.3, 0, 0.6);
    const greens = ['#3f8a3a', '#4f9d45', '#367a33', '#5aa84c'];
    const blobs = [[0, 4.4, 0, 1.6], [1.0, 3.9, 0.4, 1.15], [-0.9, 4.0, -0.3, 1.2], [0.3, 3.8, -1.0, 1.1], [-0.4, 3.9, 0.95, 1.1], [0.2, 5.3, 0.1, 1.15]];
    blobs.forEach(([x, y, z, r], i) => s.sphere(r, greens[i % greens.length], x, y, z, 7, 0.85));
  } },
  bush: { w: 1.3, d: 0.9, h: 0.9, build(s) {
    s.sphere(0.5, '#3f8a3a', -0.3, 0.42, 0, 7, 0.8);
    s.sphere(0.55, '#4f9d45', 0.25, 0.46, 0.05, 7, 0.8);
    s.sphere(0.38, '#5aa84c', 0, 0.62, -0.1, 7, 0.8);
  } },
  swingSet: { w: 3.8, d: 1.9, h: 2.4, build(s) {
    const blue = '#2f6fb3';
    for (const x of [-1.8, 1.8]) {
      s.box(0.09, 2.55, 0.09, blue, x, 0, -0.42, 0.33, 0, 0);
      s.box(0.09, 2.55, 0.09, blue, x, 0, 0.42, -0.33, 0, 0);
    }
    s.cbox(3.8, 0.1, 0.1, blue, 0, 2.38, 0);
    for (const x of [-0.8, 0.8]) {
      for (const dx of [-0.22, 0.22]) s.box(0.02, 1.85, 0.02, '#8d8d8d', x + dx, 0.5, 0);
      s.box(0.5, 0.05, 0.22, x < 0 ? '#e74c3c' : '#f1c40f', x, 0.47, 0);
    }
  } },
  slide: { w: 1.0, d: 3.8, h: 2.1, build(s) {
    // ladder at the back (+z), platform, and the chute coming down towards the front (-z)
    for (const x of [-0.42, 0.42]) s.box(0.07, 2.1, 0.07, '#2f6fb3', x, 0, 1.6);
    for (const x of [-0.42, 0.42]) s.box(0.07, 1.55, 0.07, '#2f6fb3', x, 0, 0.95);
    for (let i = 0; i < 5; i++) s.box(0.8, 0.04, 0.05, '#bdc3c7', 0, 0.3 + i * 0.3, 1.62);
    s.box(0.9, 0.08, 0.75, '#f39c12', 0, 1.5, 1.28);
    for (const x of [-0.42, 0.42]) s.box(0.05, 0.5, 0.75, '#2f6fb3', x, 1.58, 1.28);
    s.cbox(0.7, 0.06, 2.4, '#e74c3c', 0, 0.85, -0.05, -0.62, 0, 0);
    for (const x of [-0.37, 0.37]) s.cbox(0.05, 0.18, 2.4, '#c0392b', x, 0.93, -0.05, -0.62, 0, 0);
  } },
  climbFrame: { w: 3.0, d: 3.0, h: 2.4, build(s) {
    const c = ['#27ae60', '#e67e22', '#2f6fb3'];
    for (const x of [-1.45, 0, 1.45]) for (const z of [-1.45, 0, 1.45]) s.box(0.07, 2.4, 0.07, c[0], x, 0, z);
    for (let lvl = 0; lvl < 4; lvl++) {
      const y = 0.4 + lvl * 0.62;
      for (const z of [-1.45, 0, 1.45]) s.cbox(2.97, 0.05, 0.05, c[1 + (lvl % 2)], 0, y, z);
      for (const x of [-1.45, 0, 1.45]) s.cbox(0.05, 0.05, 2.97, c[1 + ((lvl + 1) % 2)], x, y, 0);
    }
    s.box(1.4, 0.06, 1.4, '#a0522d', 0.72, 1.62, 0.72);
  } },
  seesaw: { w: 3.2, d: 0.5, h: 0.9, build(s) {
    s.box(0.25, 0.45, 0.4, '#7f8c8d', 0, 0, 0);
    s.cbox(3.2, 0.07, 0.3, '#e67e22', 0, 0.5, 0, 0, 0, 0.18);
    for (const x of [-1.4, 1.4]) s.box(0.06, 0.25, 0.3, '#2f6fb3', x, 0.48 + x * 0.13, 0);
  } },
  springRider: { w: 0.5, d: 0.8, h: 1.0, build(s) {
    s.cyl(0.04, 0.04, 0.45, '#7f8c8d', 0, 0, 0, 6);
    s.sphere(0.3, '#e74c3c', 0, 0.62, 0, 7, 0.55);
    s.sphere(0.15, '#e74c3c', 0, 0.85, -0.3, 7);
    s.box(0.36, 0.03, 0.05, '#f1c40f', 0, 0.85, -0.18);
  } },
  picnicTable: { w: 1.9, d: 1.7, h: 0.78, build(s) {
    const w = '#a9764a';
    s.box(1.9, 0.05, 0.75, w, 0, 0.72, 0);
    for (const z of [-0.65, 0.65]) s.box(1.9, 0.045, 0.28, w, 0, 0.44, z);
    for (const x of [-0.75, 0.75]) {
      s.box(0.07, 0.75, 0.07, '#6b4a33', x, 0, -0.2, 0.45, 0, 0);
      s.box(0.07, 0.75, 0.07, '#6b4a33', x, 0, 0.2, -0.45, 0, 0);
      s.cbox(0.07, 0.06, 1.6, '#6b4a33', x, 0.42, 0);
    }
  } },
  parkBench: { w: 1.8, d: 0.62, h: 0.85, build(s) {
    const w = '#b07a4a';
    for (let i = 0; i < 3; i++) s.box(1.8, 0.04, 0.12, w, 0, 0.44, -0.18 + i * 0.14);
    for (let i = 0; i < 2; i++) s.box(1.8, 0.11, 0.035, w, 0, 0.56 + i * 0.15, 0.25, -0.12, 0, 0);
    for (const x of [-0.75, 0.75]) {
      s.box(0.06, 0.44, 0.5, '#2c3e50', x, 0, 0);
      s.box(0.06, 0.4, 0.06, '#2c3e50', x, 0.44, 0.25);
    }
  } },
  footballGoal: { w: 3.2, d: 1.3, h: 2.1, build(s) {
    // posts and crossbar at the front (-z), the net slopes back
    const wht = '#f7f7f7';
    for (const x of [-1.55, 1.55]) s.box(0.08, 2.05, 0.08, wht, x, 0, -0.6);
    s.cbox(3.18, 0.08, 0.08, wht, 0, 2.05, -0.6);
    for (const x of [-1.55, 1.55]) s.cbox(0.04, 0.04, 1.2, '#cfd8dc', x, 0.02, 0);
    s.cbox(3.1, 0.04, 0.04, '#cfd8dc', 0, 0.02, 0.6);
    // net: thin strings
    for (let i = 0; i <= 10; i++) {
      const x = -1.55 + i * 0.31;
      s.cbox(0.012, 0.012, 2.3, '#e8eef0', x, 1.03, 0.0, 1.06, 0, 0);
    }
    for (let j = 0; j <= 6; j++) {
      const t = j / 6;
      s.cbox(3.1, 0.012, 0.012, '#e8eef0', 0, 2.05 - t * 2.03, -0.6 + t * 1.2);
    }
    for (const x of [-1.55, 1.55]) for (let j = 0; j <= 4; j++) s.cbox(0.012, 0.012 + 2.0 * (1 - j / 4), 0.012, '#e8eef0', x, (2.05 * (1 - j / 4)) / 2, -0.6 + (j / 4) * 1.2);
  } },
  basketHoop: { w: 0.4, d: 0.4, h: 3.6, build(s) {
    // a pole with the board leaning out to the front (-z)
    s.cyl(0.08, 0.09, 3.0, '#34495e', 0, 0, 0.1, 9);
    s.cbox(0.08, 0.08, 1.0, '#34495e', 0, 2.95, -0.35);
    s.box(1.8, 1.05, 0.05, '#ffffff', 0, 2.5, -0.85);
    s.box(0.6, 0.45, 0.06, '#e74c3c', 0, 2.65, -0.86);
    s.box(0.5, 0.37, 0.07, '#ffffff', 0, 2.69, -0.86);
    s.ccyl(0.23, 0.23, 0.03, '#e67e22', 0, 3.05, -1.12, 10);
    s.cyl(0.21, 0.15, 0.38, '#f5f5f5', 0, 2.67, -1.12, 8);
  } },
  bikeRack: { w: 2.6, d: 0.5, h: 0.75, build(s) {
    for (let i = 0; i < 6; i++) s.box(0.04, 0.7, 0.04, '#7f8c8d', -1.1 + i * 0.44, 0, 0);
    s.cbox(2.6, 0.05, 0.05, '#7f8c8d', 0, 0.7, 0);
    s.cbox(2.6, 0.05, 0.05, '#7f8c8d', 0, 0.05, 0);
  } },
  lampPost: { w: 0.25, d: 0.25, h: 4.2, build(s) {
    s.cyl(0.06, 0.08, 4.0, '#2d3436', 0, 0, 0, 8);
    s.cbox(0.06, 0.06, 0.6, '#2d3436', 0, 4.0, -0.28);
    s.box(0.32, 0.12, 0.32, '#2d3436', 0, 3.86, -0.55);
    s.box(0.26, 0.03, 0.26, '#fff8d6', 0, 3.84, -0.55);
  } },
  flagPole: { w: 0.3, d: 0.3, h: 9.0, build(s) {
    s.cyl(0.05, 0.07, 9.0, '#ecf0f1', 0, 0, 0, 8);
    s.sphere(0.09, '#f1c40f', 0, 9.05, 0, 7);
    // the Swedish flag
    s.box(0.02, 1.1, 1.75, '#006aa7', 0, 7.6, -0.9);
    s.box(0.03, 0.2, 1.75, '#fecc00', 0, 8.05, -0.9);
    s.box(0.03, 1.1, 0.22, '#fecc00', 0, 7.6, -0.6);
  } },
  planter: { w: 1.6, d: 0.7, h: 0.7, build(s) {
    s.box(1.6, 0.5, 0.7, '#8d6e63', 0, 0, 0);
    s.box(1.5, 0.05, 0.6, '#5d4037', 0, 0.5, 0);
    for (let i = 0; i < 5; i++) s.sphere(0.17, ['#e84393', '#f1c40f', '#ffffff', '#e74c3c', '#9b59b6'][i], -0.6 + i * 0.3, 0.62, (i % 2) * 0.15 - 0.07, 6);
  } },
  shed: { w: 2.6, d: 2.0, h: 2.6, tall: true, build(s) {
    // a red tool shed; the door is at the front (-z)
    s.box(2.6, 2.2, 2.0, '#b03a2e', 0, 0, 0);
    for (let i = 0; i < 9; i++) s.box(0.03, 2.2, 0.02, '#8e2c22', -1.2 + i * 0.3, 0, -1.005);
    s.box(1.0, 1.9, 0.04, '#f5f0e6', 0, 0, -1.01);
    s.box(0.9, 1.8, 0.05, '#b03a2e', 0, 0.05, -1.02);
    s.box(0.08, 0.08, 0.06, '#2d3436', 0.32, 0.95, -1.05);
    s.cbox(2.9, 0.1, 1.25, '#3d3d3d', 0, 2.5, -0.5, -0.35, 0, 0);
    s.cbox(2.9, 0.1, 1.25, '#3d3d3d', 0, 2.5, 0.5, 0.35, 0, 0);
    for (const x of [-1.3, 1.3]) s.box(0.02, 0.4, 2.0, '#f5f0e6', x, 2.2, 0);
  } },
  bike: { w: 0.5, d: 1.7, h: 1.05, knock: { size: 'medium', stars: 0.4, mass: 14, label: 'en cykel' }, tint: true, build(s) {
    for (const z of [-0.55, 0.55]) {
      s.ccyl(0.33, 0.33, 0.05, '#222222', 0, 0.34, z, 10, 0, 0, Math.PI / 2);
      s.ccyl(0.27, 0.27, 0.06, '#bdc3c7', 0, 0.34, z, 10, 0, 0, Math.PI / 2);
    }
    s.cbox(0.05, 0.05, 1.0, '#ffffff', 0, 0.62, 0, -0.15, 0, 0);
    s.cbox(0.05, 0.6, 0.05, '#ffffff', 0, 0.55, 0.2, 0.3, 0, 0);
    s.cbox(0.05, 0.6, 0.05, '#ffffff', 0, 0.55, -0.45, -0.25, 0, 0);
    s.box(0.12, 0.05, 0.24, '#222222', 0, 0.88, 0.28);
    s.cbox(0.55, 0.04, 0.04, '#222222', 0, 0.98, -0.52);
  } },
  football: { w: 0.24, d: 0.24, h: 0.24, knock: { size: 'small', stars: 0.1, mass: 0.45, label: 'en fotboll' }, build(s) {
    s.sphere(0.11, '#ffffff', 0, 0.11, 0, 7);
    s.sphere(0.045, '#222222', 0, 0.2, -0.04, 5);
    s.sphere(0.045, '#222222', 0.08, 0.1, -0.06, 5);
    s.sphere(0.045, '#222222', -0.08, 0.1, 0.06, 5);
  } },
  brochures: { w: 0.4, d: 0.3, h: 1.2, knock: { size: 'medium', stars: 0.3, mass: 3, label: 'broschyrstället' }, build(s) {
    s.box(0.06, 1.2, 0.06, METAL, 0, 0, 0.08);
    s.box(0.36, 0.03, 0.26, METAL, 0, 0, 0);
    for (let i = 0; i < 3; i++) s.box(0.34, 0.24, 0.04, ['#3498db', '#e74c3c', '#2ecc71'][i], 0, 0.45 + i * 0.25, -0.02, -0.2, 0, 0);
  } },
};

const cache = {};
export function geometryOf(type) {
  if (!cache[type]) {
    const s = new Shape();
    CATALOG[type].build(s);
    cache[type] = s.geometry();
  }
  return cache[type];
}
