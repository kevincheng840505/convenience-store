// 介面字型、離線快取、選位置用的幾何
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildingIndex, rayCity, streetSamples } from '../src/geo.js';

const root = new URL('../', import.meta.url); const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('介面字型收了程式裡用到的每一個字', () => {
  const have = new Set(read('vendor/fonts/chars.txt')); const files = ['index.html', ...readdirSync(new URL('src/', root)).map(f => 'src/' + f)];
  const miss = new Set(); files.forEach(f => [...read(f)].forEach(c => { if (/\p{Script=Han}/u.test(c) && !have.has(c)) miss.add(c); }));
  assert.equal([...miss].join(''), '', '有新字：重跑 tools/subset_fonts.py');
});

test('樣式表用到的字型都有進離線快取', () => {
  const sw = read('sw.js'); const fonts = [...read('src/style.css').matchAll(/url\("\.\.\/(vendor\/fonts\/[^"]+)"\)/g)].map(m => m[1]);
  assert.equal(fonts.length, 2); fonts.forEach(f => assert.ok(sw.includes(`'${f}'`), f));
});

const house = { outer: [0, 0, 2, 0, 2, 2, 0, 2, 0, 0], holes: [], h: 3, base: 0 };
const tile = { index: buildingIndex([house]) };
test('點選：打到樓就停在樓上，沒打到就落在地面', () => {
  const roof = rayCity([tile], { x: 1, y: 20, z: 1 }, { x: 0, y: -1, z: 0 }); assert.ok(roof.y > 2.5 && roof.y <= 3);
  const ground = rayCity([tile], { x: 6, y: 20, z: 1 }, { x: 0, y: -1, z: 0 }); assert.deepEqual([ground.x, ground.y, ground.z], [6, 0, 1]);
  const k = Math.SQRT1_2; const wall = rayCity([tile], { x: 11, y: 10, z: 1 }, { x: -k, y: -k, z: 0 }); // 斜著看會先碰到牆
  assert.ok(wall.x > 1.6 && wall.x < 2.1 && wall.y > 0.6, JSON.stringify(wall));
  assert.equal(rayCity([tile], { x: 1, y: 20, z: 1 }, { x: 1, y: 0, z: 0 }), null);
});

test('人潮取樣：只取能開店的路，照距離排，不重複', () => {
  const road = (cls, pts, extra) => ({ cls, pts, ...extra }); const m = { roads: [road('minor', [-30, 0, 30, 0]), road('motorway', [-30, 5, 30, 5]), road('minor', [0, -20, 0, 20], { bridge: true })] };
  const P = streetSamples([m, m], 0, 0, 20, 4); assert.ok(P.length >= 8 && P.length <= 11);
  assert.ok(P.every(p => Math.abs(p.z) < 1 && p.d <= 20)); assert.equal(new Set(P.map(p => p.key)).size, P.length);
  P.slice(1).forEach((p, i) => assert.ok(p.d >= P[i].d));
});
