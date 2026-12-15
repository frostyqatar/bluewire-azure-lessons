/* Assembles the 20 module files into one course. */

import { m01 } from './m01.js';
import { m02 } from './m02.js';
import { m03 } from './m03.js';
import { m04 } from './m04.js';
import { m05 } from './m05.js';
import { m06 } from './m06.js';
import { m07 } from './m07.js';
import { m08 } from './m08.js';
import { m09 } from './m09.js';
import { m10 } from './m10.js';
import { m11 } from './m11.js';
import { m12 } from './m12.js';
import { m13 } from './m13.js';
import { m14 } from './m14.js';
import { m15 } from './m15.js';
import { m16 } from './m16.js';
import { m17 } from './m17.js';
import { m18 } from './m18.js';
import { m19 } from './m19.js';
import { m20 } from './m20.js';

const raw = [m01, m02, m03, m04, m05, m06, m07, m08, m09, m10, m11, m12, m13, m14, m15, m16, m17, m18, m19, m20];

export const modules = raw.map((m, i) => ({
  i, n: i + 1, id: m.id, title: m.title, blurb: m.blurb, tone: m.tone,
  topics: m.topics.map((t, k) => ({ ...t, id: `${m.id}-${k + 1}`, engine: t.engine || 'flow' })),
}));

export const stats = {
  modules: modules.length,
  topics: modules.reduce((a, m) => a + m.topics.length, 0),
};

export const flatLessons = modules.flatMap((m) => m.topics.map((lesson, ti) => ({ mi: m.i, ti, lesson, m })));

export function findLesson(mi, ti) {
  const m = modules[mi];
  return { mi, ti, m, lesson: m.topics[ti] };
}

export function neighbors(mi, ti) {
  const idx = flatLessons.findIndex((x) => x.mi === mi && x.ti === ti);
  const p = idx > 0 ? flatLessons[idx - 1] : null;
  const n = idx >= 0 && idx < flatLessons.length - 1 ? flatLessons[idx + 1] : null;
  return { prev: p ? { mi: p.mi, ti: p.ti } : null, next: n ? { mi: n.mi, ti: n.ti } : null };
}
