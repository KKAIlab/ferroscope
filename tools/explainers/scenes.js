// Scene code for the explainer animations. Every frame is a pure function of time, so a
// render is reproducible. Step times come from data/explainers.json, which keeps the
// pictures and the captions on one clock. Nothing is drawn below CAPTION_TOP: the player's
// captions sit there.

const W = 1280, H = 720;
const C = {
  ink: "#0e1714", soft: "#24332d", paper: "#f3f0e8", paper2: "#e2ddcf", white: "#fffdf8",
  acid: "#d8ff4f", orange: "#ff6f3c", teal: "#1d7464", muted: "#68746e", head: "#b9c4ba", tail: "#8f9c94", red: "#c0341d",
};
const cv = document.querySelector("canvas"), g = cv.getContext("2d");
const TAU = Math.PI * 2;
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const seg = (t, start, length = 1) => ease((t - start) / length);
const lerp = (a, b, k) => a + (b - a) * k;
const mix = (p, q, k) => [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
const alpha = (a, draw) => { if (a <= 0.003) return; g.save(); g.globalAlpha *= clamp(a); draw(); g.restore(); };

function font(size, weight = 500, family = "Noto Sans") { g.font = `${weight} ${size}px "${family}"`; }
function text(s, x, y, { size = 24, color = C.ink, weight = 500, align = "center", family } = {}) {
  font(size, weight, family); g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(s, x, y);
}
function disc(x, y, r, fill, stroke, width = 2) {
  g.beginPath(); g.arc(x, y, r, 0, TAU); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}
function box(x, y, w, h, r, fill, stroke, width = 2) {
  g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}
function pill(s, x, y, { fill = C.white, color = C.ink, stroke = C.ink, size = 22 } = {}) {
  font(size, 700); const w = g.measureText(s).width + 26, h = size + 18;
  box(x - w / 2, y - h / 2, w, h, h / 2, fill, stroke); text(s, x, y + 1, { size, color, weight: 700 });
}
function line(x1, y1, x2, y2, color = C.ink, width = 3) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.strokeStyle = color; g.lineWidth = width; g.lineCap = "round"; g.stroke(); }
function arrow(x1, y1, x2, y2, color = C.ink, width = 3) {
  const a = Math.atan2(y2 - y1, x2 - x1); line(x1, y1, x2 - Math.cos(a) * 9, y2 - Math.sin(a) * 9, color, width);
  g.beginPath(); g.moveTo(x2, y2); for (const s of [2.65, -2.65]) g.lineTo(x2 + Math.cos(a + s) * 17, y2 + Math.sin(a + s) * 17);
  g.closePath(); g.fillStyle = color; g.fill();
}
function glow(x, y, r, color, t) {
  const pulse = 1 + 0.12 * Math.sin(t * 7), grad = g.createRadialGradient(x, y, 0, x, y, r * pulse);
  grad.addColorStop(0, color); grad.addColorStop(1, `${color}00`); g.fillStyle = grad; g.beginPath(); g.arc(x, y, r * pulse, 0, TAU); g.fill();
}
function radical(x, y, t, label = "") {
  glow(x, y, 42, C.orange, t); disc(x, y, 15, C.orange, C.ink); disc(x, y, 4, C.ink); if (label) text(label, x, y - 36, { size: 22, weight: 700 });
}
function oxygen(x, y) { disc(x - 11, y, 14, "#e9543a", C.ink); disc(x + 11, y, 14, "#e9543a", C.ink); text("O₂", x, y - 32, { size: 22, weight: 700 }); }
function hydrogen(x, y) { disc(x, y, 11, C.white, C.ink); text("H", x, y + 1, { size: 14, weight: 700 }); }
function iron(x, y, spent = false) { disc(x, y, 27, spent ? C.muted : C.teal, C.ink); text(spent ? "Fe³⁺" : "Fe²⁺", x, y + 1, { size: 19, color: C.white, weight: 700 }); }
function hexagon(x, y, r, fill) { g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(x + r * Math.cos(i * TAU / 6 + TAU / 12), y + r * Math.sin(i * TAU / 6 + TAU / 12)); g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = C.ink; g.lineWidth = 2; g.stroke(); }
function cross(x, y, r, k = 1, color = C.red) { alpha(k, () => { const s = r * lerp(1.7, 1, k); line(x - s, y - s, x + s, y + s, color, 11); line(x + s, y - s, x - s, y + s, color, 11); }); }

// A "disabled" badge on a protein's shoulder, clear of its name.
function badge(x, y, k = 1) { alpha(k, () => { const r = lerp(34, 23, k); disc(x, y, r, C.red, C.ink); line(x - 9, y - 9, x + 9, y + 9, C.white, 5); line(x + 9, y - 9, x - 9, y + 9, C.white, 5); }); }

// One phospholipid. dir = 1 for the upper leaflet (tails down), -1 for the lower.
function lipid(x, headY, dir, { pufa = false, len = 118, heat = 0, r = 21, t = 0 } = {}) {
  const wave = Math.sin(t * 1.3 + x * 0.02) * 2.5;
  for (const side of [-1, 1]) {
    const hot = pufa && side === 1;
    g.beginPath(); g.moveTo(x + side * 8, headY + dir * r * 0.8);
    if (hot) {
      const y = headY + dir * r; g.bezierCurveTo(x + 10, y + dir * len * 0.35, x + 30 + wave, y + dir * len * 0.45, x + 22 + wave, y + dir * len * 0.62); g.quadraticCurveTo(x + 16, y + dir * len * 0.8, x + 26 + wave, y + dir * len * 0.92);
    } else g.quadraticCurveTo(x + side * 8 + wave, headY + dir * (r + len / 2), x + side * 9 - wave / 2, headY + dir * (r + len));
    g.strokeStyle = hot ? C.orange : C.tail; g.lineWidth = hot ? 7 : 5; g.lineCap = "round"; g.stroke();
  }
  if (heat > 0) alpha(heat, () => glow(x + 22, headY + dir * (r + len * 0.55), 58, C.orange, t));
  disc(x, headY, r, C.head, C.ink);
}
const tailPoint = (x, headY, dir) => [x + 24, headY + dir * 86];

function backdrop(title, t) {
  g.fillStyle = C.paper; g.fillRect(0, 0, W, H);
  alpha(1, () => { box(40, 32, 8, 34, 0, C.acid, C.ink, 1.5); text(title, 62, 50, { size: 25, weight: 600, align: "left", family: "Playfair Display" }); });
}

// ------------------------------------------------------------ 1 · lipid chain

function lipidChain(t, S, title) {
  backdrop(title, t);
  const xs = Array.from({ length: 10 }, (_, i) => 118 + i * 116), top = 232, bottom = 530;
  const upperPufa = new Set([3, 4, 5, 8]), lowerPufa = new Set([1, 4, 7]);
  const up = (i) => tailPoint(xs[i], top, 1), low = (i) => tailPoint(xs[i], bottom, -1);

  // Chemical state of each tail over time: [from, label]. Later entries replace earlier.
  const chain = S[3], fe = S[4], trap = S[5];
  const states = {
    u3: [[S[1] + 3.2, "L•"], [S[2] + 2.4, "LOO•"], [chain + 1.6, "PLOOH"], [fe + 2.2, "LO•"], [fe + 4, "PLOH"]],
    u4: [[chain + 1.6, "L•"], [chain + 3.4, "LOO•"], [chain + 5.6, "PLOOH"], [fe + 5.2, "LO•"], [fe + 7, "PLOH"]],
    u5: [[chain + 5.6, "L•"], [chain + 7.2, "LOO•"], [trap + 2.6, "PLOOH"]],
    l1: [[fe + 4, "L•"], [fe + 4.6, "LOO•"], [trap + 3.2, "PLOOH"]],
    l4: [[fe + 7, "L•"], [fe + 7.6, "LOO•"], [trap + 3.8, "PLOOH"]],
  };
  const stateOf = (key) => { let current = null; for (const [from, label] of states[key] || []) if (t >= from) current = { label, age: t - from }; return current; };
  const hot = (key) => { const s = stateOf(key); return s && s.label.includes("•") ? clamp(s.age * 3) : 0; };

  xs.forEach((x, i) => {
    const k = seg(t, 0.15 + i * 0.1, 0.7), pulse = upperPufa.has(i) ? hot(`u${i}`) : 0, pulse2 = lowerPufa.has(i) ? hot(`l${i}`) : 0;
    const intro = seg(t, 3, 0.8) * (1 - seg(t, S[1] - 0.8, 0.8)) * 0.55;
    alpha(k, () => {
      lipid(x, lerp(top - 40, top, k), 1, { pufa: upperPufa.has(i), heat: Math.max(pulse, upperPufa.has(i) ? intro : 0), t });
      lipid(x, lerp(bottom + 40, bottom, k), -1, { pufa: lowerPufa.has(i), heat: Math.max(pulse2, lowerPufa.has(i) ? intro : 0), t });
    });
  });

  alpha(seg(t, 3, 0.7) * (1 - seg(t, S[1] - 0.6, 0.5)), () => { pill("PUFA tail", xs[4], 165, { fill: C.orange }); arrow(xs[4], 188, up(4)[0], up(4)[1] - 22, C.ink); });

  // First radical arrives, takes H, leaves.
  const a1 = S[1] + 0.3, hit = S[1] + 3;
  if (t > a1 && t < S[2] + 0.6) {
    const p = t < hit ? mix([90, 130], [up(3)[0] - 44, up(3)[1] - 4], seg(t, a1, 2.6)) : mix([up(3)[0] - 44, up(3)[1] - 4], [170, 128], seg(t, hit + 0.5, 2.2));
    alpha(1 - seg(t, S[2] - 0.6, 0.8), () => {
      if (t < hit + 0.2) radical(...p, t, "R•");
      else { disc(...p, 15, C.head, C.ink); hydrogen(p[0] + 23, p[1]); text("R–H", p[0], p[1] - 34, { size: 22, weight: 700 }); }
    });
  }
  // Oxygen adding to a tail radical.
  const addOxygen = (from, target, at, dur = 1.8) => { if (t > at && t < at + dur + 0.4) alpha(seg(t, at, 0.4) * (1 - seg(t, at + dur, 0.35)), () => oxygen(...mix(from, target, seg(t, at, dur)))); };
  addOxygen([640, 130], up(3), S[2] + 0.4, 2);
  addOxygen([760, 130], up(4), chain + 2, 1.3);
  addOxygen([880, 130], up(5), chain + 6, 1.2);
  // Hydrogen handed from the next tail to the peroxyl radical.
  const passH = (from, to, at) => { if (t > at && t < at + 1.5) alpha(1 - seg(t, at + 1.2, 0.3), () => { const k = seg(t, at + 0.2, 1), [x, y] = mix(from, to, k); hydrogen(x, y - Math.sin(k * Math.PI) * 26); }); };
  passH(up(4), up(3), chain + 0.3); passH(up(5), up(4), chain + 4.3);

  // One Fe²⁺ splits one hydroperoxide into one alkoxyl radical and is spent as Fe³⁺. The
  // alkoxyl radical attacks a tail in the other leaflet and is left as a lipid alcohol.
  for (const [from, to, at] of [[3, 1, fe + 0.2], [4, 4, fe + 3.2]]) {
    const site = [up(from)[0] - 50, up(from)[1] - 26], away = [site[0] - 20, 128], split = at + 2;
    if (t > at) alpha(seg(t, at, 0.5) * (1 - seg(t, split + 1.4, 0.8)), () => { const spent = t > split; iron(...(spent ? mix(site, away, seg(t, split + 0.4, 1.8)) : mix([250 + from * 20, 128], site, seg(t, at, 1.8))), spent); });
    if (t > split + 0.1 && t < split + 1.9) alpha(1 - seg(t, split + 1.65, 0.2), () => radical(...mix(up(from), low(to), seg(t, split + 0.2, 1.6)), t));
  }
  // Radical-trapping antioxidants quench the three live chains.
  [["u5", [1130, 128], 0], ["l1", [60, 380], 0.6], ["l4", [1190, 380], 1.2]].forEach(([key, from, delay]) => {
    if (t < trap + 0.2) return;
    const target = key[0] === "u" ? up(Number(key[1])) : low(Number(key[1])), k = seg(t, trap + 0.3 + delay, 2);
    const [x, y] = mix(from, [target[0] + 46, target[1]], k), spent = t > trap + 2.6 + delay;
    alpha(seg(t, trap + 0.2, 0.5), () => { hexagon(x, y, 25, spent ? C.paper2 : C.acid); text("RTA", x, y + 1, { size: 15, weight: 700 }); if (!spent) hydrogen(x - 27, y + 16); });
  });

  for (const key of Object.keys(states)) {
    const s = stateOf(key); if (!s) continue;
    const upper = key[0] === "u", x = xs[Number(key[1])], live = s.label.includes("•");
    alpha(seg(s.age, 0, 0.25), () => pill(s.label, x + 6, upper ? top - 48 : bottom + 44, { fill: live ? C.orange : s.label === "PLOOH" ? C.white : C.paper2 }));
  }
}

// -------------------------------------------------- 2 · erastin against RSL3

function tank(x, y, w, h, level, color, label) {
  box(x, y, w, h, 8, C.white, C.ink); g.save(); g.beginPath(); g.roundRect(x + 3, y + 3, w - 6, h - 6, 6); g.clip(); const fill = (h - 6) * clamp(level); g.fillStyle = color; g.fillRect(x, y + h - 3 - fill, w, fill); g.restore();
  text(label, x + w / 2, y + h + 24, { size: 22, weight: 700 });
}
function gpx4(x, y, { active = 1, label = "GPX4", scale = 1 } = {}) {
  g.save(); g.translate(x, y); g.scale(scale, scale);
  g.beginPath(); g.arc(0, 0, 66, 0.42, TAU - 0.42); g.lineTo(20, 0); g.closePath(); g.fillStyle = active > 0.5 ? C.teal : "#a9b3ac"; g.fill(); g.strokeStyle = C.ink; g.lineWidth = 2.5; g.stroke();
  text(label, -14, 1, { size: 24, color: active > 0.5 ? C.white : C.soft, weight: 700 }); g.restore();
}
function transporter(x, y, blocked) {
  box(x - 40, y - 58, 80, 116, 20, blocked ? "#a9b3ac" : C.teal, C.ink, 2.5); box(x - 40, y - 11, 80, 22, 0, C.paper, null);
  box(x - 66, y - 99, 132, 32, 8, C.paper); text("system xᴄ⁻", x, y - 82, { size: 22, weight: 700 });
}
function drug(x, y, label) { box(x - 52, y - 22, 104, 44, 10, C.red, C.ink); text(label, x, y + 1, { size: 21, color: C.white, weight: 700 }); }

function gpx4TwoHits(t, S, title) {
  backdrop(title, t);
  const er = S[3], rs = S[4], end = S[5], fade = 1 - seg(t, end - 0.1, 0.7);
  const reset = seg(t, rs - 0.2, 0.9);
  // Pools. In the erastin act GSH drains and PLOOH climbs; the RSL3 act restarts from rest.
  const eract = t >= er && t < rs + 0.5 ? seg(t, er + 1.8, 5.5) * (1 - reset) : 0, rsact = seg(t, rs + 2.6, 4.2);
  const gsh = 0.82 * seg(t, S[1] + 2.5, 3.5) * (1 - 0.9 * eract), plooh = 0.16 + 0.7 * Math.max(eract, rsact);
  const blockedT = t > er + 1.7 && t < rs + 0.2, blockedG = t > rs + 2.4, supply = blockedT ? 0 : 1;
  const working = blockedG || gsh < 0.3 ? 0 : 1;

  alpha(fade, () => {
    for (let y = 104; y < 570; y += 31) { if (Math.abs(y - 305) < 74) continue; disc(168, y, 12, C.head, C.ink, 1.5); disc(236, y, 12, C.head, C.ink, 1.5); line(182, y - 4, 200, y - 4, C.tail, 4); line(204, y + 4, 222, y + 4, C.tail, 4); }
    text("outside", 82, 118, { size: 19, color: C.muted }); text("inside the cell", 330, 118, { size: 19, color: C.muted });
    transporter(202, 305, blockedT);
    // Cystine in, glutamate out.
    for (let i = 0; i < 4; i++) {
      const k = ((t * 0.32 + i / 4) % 1), stop = supply ? 1 : 0.3, kk = Math.min(k, stop), x = lerp(40, 372, kk);
      alpha(seg(t, 0.8, 0.6) * (k > 0.92 ? (1 - k) / 0.08 : Math.min(1, k * 8)) * (supply ? 1 : 0.55), () => { disc(x - 7, 294, 9, C.acid, C.ink, 1.5); disc(x + 8, 294, 9, C.acid, C.ink, 1.5); });
      if (supply) alpha(seg(t, 1.2, 0.6) * (k > 0.9 ? (1 - k) / 0.1 : Math.min(1, k * 8)), () => disc(lerp(372, 40, k), 320, 8, C.muted, C.ink, 1.5));
    }
    alpha(seg(t, 1, 0.6), () => { text("cystine", 84, 262, { size: 20, weight: 700 }); text("glutamate", 84, 352, { size: 20, weight: 700, color: C.muted }); });

    // The rest of the pathway is ghosted in from the start, so the supply line has somewhere to go.
    const ghost = 0.13 * seg(t, 0.4, 0.8);
    alpha(Math.max(ghost, seg(t, S[1], 0.8)), () => {
      alpha(1 - 0.75 * (blockedT ? seg(t, er + 1.8, 1.4) : 0), () => { arrow(392, 305, 446, 305); pill("cysteine", 512, 305, { fill: C.acid, size: 20 }); arrow(578, 305, 622, 305); });
      tank(636, 215, 86, 180, gsh, C.acid, "GSH");
    });
    alpha(Math.max(ghost, seg(t, S[2], 0.8)), () => {
      arrow(738, 305, 796, 305, working ? C.ink : C.paper2);
      gpx4(880, 305, { active: working });
      tank(1120, 215, 86, 180, plooh, C.orange, "PLOOH");
      // One hydroperoxide at a time goes in as PLOOH and leaves as PLOH.
      const cycle = ((t - S[2]) * 0.42) % 1;
      if (working && t > S[2] + 0.8) {
        if (cycle < 0.5) { const k = ease(cycle * 2); pill("PLOOH", lerp(1090, 940, k), 305, { fill: C.orange, size: 19 }); }
        else { const k = ease(cycle * 2 - 1); alpha(1 - Math.max(0, k - 0.75) * 4, () => pill("PLOH", lerp(935, 950, k), lerp(330, 480, k), { fill: C.paper2, size: 19 })); }
      }
    });
    const inE = seg(t, er + 0.2, 1.5) * (1 - reset);
    if (t > er && t < rs + 1) alpha(inE, () => { drug(202, lerp(560, 430, inE), "erastin"); arrow(202, 404, 202, 368, C.red, 4); cross(202, 305, 26, seg(t, er + 1.6, 0.4) * (1 - reset)); });
    if (t > rs) { const k = seg(t, rs + 0.6, 1.6); alpha(k, () => { drug(lerp(880, 880, k), lerp(560, 450, k), "RSL3"); arrow(880, 424, 880, 378, C.red, 4); badge(842, 252, seg(t, rs + 2.3, 0.4)); }); }
    alpha(seg(t, er + 4, 0.6) * (1 - reset), () => pill("GSH runs low", 679, 170, { fill: C.white, size: 20 }));
    alpha(seg(t, rs + 3.4, 0.6), () => pill("supply intact", 679, 170, { fill: C.white, size: 20 }));
  });

  // Side-by-side summary.
  alpha(seg(t, end + 0.3, 0.8), () => {
    [["erastin", 60, 0.08, "supply cut"], ["RSL3", 660, 0.82, "enzyme disabled"]].forEach(([name, x, level, why], i) => {
      box(x, 106, 560, 452, 14, C.white, C.ink); drug(x + 78, 148, name); text(why, x + 150, 149, { size: 23, weight: 700, align: "left" });
      tank(x + 60, 232, 80, 220, level, C.acid, "GSH"); gpx4(x + 286, 342, { active: 0, scale: 0.95 }); if (i) badge(x + 250, 292); else { arrow(x + 158, 342, x + 212, 342, C.paper2, 4); }
      tank(x + 420, 232, 80, 220, lerp(0.16, 0.86, seg(t, end + 1, 3)), C.orange, "PLOOH");
    });
  });
}

// ----------------------------------------------------------- 3 · FSP1 backup

function fsp1Backup(t, S, title) {
  backdrop(title, t);
  const end = S[5], xs = Array.from({ length: 22 }, (_, i) => 62 + i * 55), top = 372, bottom = 528;
  const gLost = seg(t, 4.4, 0.6) * (1 - seg(t, S[4] - 0.2, 0.7)), gBack = t > S[4] && t < end + 1.2, burst = seg(t, end + 3, 3.4);
  const pufaAt = new Set([2, 5, 9, 12, 16, 19]);
  xs.forEach((x, i) => {
    const gap = burst * Math.sin(i * 2.4) * 26, drift = burst * ((i - 10.5) * 5);
    g.save(); g.translate(x + drift, 0); lipid(0, top - gap, 1, { pufa: pufaAt.has(i), len: 50, r: 16, t: t + i }); lipid(0, bottom + gap, -1, { pufa: pufaAt.has(i + 3), len: 50, r: 16, t: t + i * 2 }); g.restore();
  });

  // GPX4 at the left of the membrane.
  const gx = 300, gy = 262, gOn = (t < 4.4 || gBack) && t < end + 1.2;
  gpx4(gx, gy, { active: gOn ? 1 : 0, scale: 0.98 }); badge(gx - 40, gy - 50, Math.max(gLost, seg(t, end + 1.1, 0.4)));
  if (gOn) {
    const c = (t * 0.45) % 1, k = ease(c < 0.5 ? c * 2 : c * 2 - 1);
    if (c < 0.5) pill("PLOOH", lerp(470, 366, k), lerp(330, 264, k), { fill: C.orange, size: 18 }); else alpha(1 - Math.max(0, k - 0.7) * 3.3, () => pill("PLOH", lerp(366, 480, k), lerp(264, 206, k), { fill: C.paper2, size: 18 }));
  }
  // Verdict in the corner.
  const dead = burst > 0.75;
  alpha(seg(t, 5.4, 0.6) * (t > S[1] && t < end ? 1 - seg(t, S[1], 0.6) : 1) * (t >= end && !dead ? 0 : 1), () => pill(dead ? "ferroptosis" : "cell survives", 1130, 50, { fill: dead ? C.orange : C.acid, size: 22 }));

  // FSP1 at the right, held to the membrane by its lipid anchor.
  const fk = seg(t, S[1] + 0.3, 1.8), fx = 860, fy = lerp(120, 270, fk), fOn = t < end + 2;
  alpha(fk, () => {
    g.beginPath(); g.moveTo(fx - 40, fy + 44); g.bezierCurveTo(fx - 60, fy + 80, fx - 22, fy + 100, fx - 40, fy + 156); g.strokeStyle = C.soft; g.lineWidth = 6; g.stroke();
    box(fx - 78, fy - 50, 156, 100, 40, fOn ? C.acid : "#a9b3ac", C.ink, 2.5); text("FSP1", fx, fy + 1, { size: 27, weight: 700 });
  });
  badge(fx - 66, fy - 46, seg(t, end + 1.9, 0.4));
  alpha(seg(t, S[1] + 2.6, 0.6) * (1 - seg(t, S[2], 0.6)), () => { pill("no GSH needed", fx, 180, { size: 20 }); pill("membrane anchor", fx - 210, 318, { size: 19 }); });

  // NAD(P)H pays for each recharge.
  const cyc = 3.6, c0 = S[2] + 0.4, running = t > c0 && t < end + 1.6;
  const phase = ((t - c0) % cyc) / cyc, coq = [fx + 40, 450];
  alpha(seg(t, S[2], 0.6) * (1 - seg(t, end + 1.6, 0.6)), () => {
    if (running) { if (phase < 0.45) pill("NAD(P)H", lerp(1150, 1004, ease(phase / 0.4)), 206, { fill: C.white, size: 20 }); else alpha(1 - seg(phase, 0.8, 0.2), () => pill("NAD(P)⁺", lerp(1004, 1150, ease((phase - 0.45) / 0.5)), 262, { fill: C.paper2, size: 20 })); }
  });

  // Radicals travelling in the membrane, and the ubiquinol that meets them.
  // The first trapping run starts mid-cycle, when the molecule is charged and at FSP1.
  const trapOn = t > c0 + (Math.ceil((S[3] - c0) / cyc - 0.5) + 0.5) * cyc;
  const spark = (x, y, k) => alpha(k, () => { glow(x, y, 40, C.orange, t); disc(x, y, 12, C.orange, C.ink); text("LOO•", x, y - 26, { size: 17, weight: 700 }); });
  const charged = phase > 0.45;
  if (t > S[2] && t < end + 2) {
    let p = coq;
    if (trapOn) { const target = [600, 450]; p = phase < 0.45 ? mix([600, 450], coq, ease(phase / 0.35)) : mix(coq, target, ease((phase - 0.5) / 0.4)); }
    alpha(seg(t, S[2], 0.6) * (1 - seg(t, end + 1.2, 0.8)), () => { hexagon(p[0], p[1], 38, charged ? C.acid : C.paper2); text(charged ? "CoQH₂" : "CoQ", p[0], p[1] + 1, { size: 17, weight: 700 }); });
    if (trapOn) { const near = phase > 0.45 ? (phase - 0.45) / 0.45 : 0; spark(lerp(330, 556, clamp(near + 0.02)), 450, phase > 0.45 ? 1 - seg(phase, 0.92, 0.07) : 0); }
  } else if (t > 5 && t < S[1] + 0.4) spark(lerp(420, 700, seg(t, 5, 4)), 450, seg(t, 5, 0.5) * (1 - seg(t, S[1] - 0.2, 0.5)));

  // Division of labour.
  alpha(seg(t, S[4] + 0.5, 0.6) * (1 - seg(t, end + 0.2, 0.6)), () => { pill("removes PLOOH", gx, 164, { fill: C.white, size: 20 }); pill("stops LOO•", fx, 180, { fill: C.white, size: 20 }); });

  if (t > end + 2) for (let i = 0; i < 9; i++) { const at = end + 2.2 + i * 0.32; spark(120 + ((i * 397) % 1060), 450 + ((i * 53) % 44) - 22, seg(t, at, 0.4)); }
}

const SCENES = { "lipid-chain": lipidChain, "gpx4-two-hits": gpx4TwoHits, "fsp1-backup": fsp1Backup };
window.renderFrame = (entry, t) => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; SCENES[entry.id](t, entry.steps.map((step) => step.start), entry.title.en); };
window.captureFrame = (entry, t, quality = 0.93) => { window.renderFrame(entry, t); return cv.toDataURL("image/jpeg", quality).slice(23); };
