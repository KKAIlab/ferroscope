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

// ------------------------------------------------- 4 · loading the membrane

// A skeletal formula with the real carbon count and cis double bonds. In a zigzag the chain
// turns left and right alternately, which at a double bond would draw the trans isomer; a cis
// bond turns the same way on both sides. That difference is biology here, not notation: the
// cis MUFAs protect and their trans analogues do not to the same degree.
// `doubles` lists the double bonds by their first carbon, so oleic acid (cis-9) is [9]. The
// CH2 between two of them, where a radical takes its hydrogen, is marked.
function skeletal(cx, cy, { carbons, doubles, color, bond = 25, spin = 0, mark = 0, t = 0 }) {
  const isDouble = (n) => doubles.includes(n), atoms = [[0, 0]]; let angle = 0, turn = 1;
  const headings = [];
  for (let n = 1; n < carbons; n++) {
    if (n > 1) { if (!isDouble(n - 1)) turn = -turn; angle += turn * Math.PI / 3; }
    headings.push(angle); const [x, y] = atoms.at(-1); atoms.push([x + Math.cos(angle) * bond, y + Math.sin(angle) * bond]);
  }
  // Rotate the middle of the double bonds level (plus `spin`), then centre the whole molecule on (cx, cy).
  const level = -(headings[doubles[0] - 1] + headings[doubles.at(-1) - 1]) / 2 + spin;
  const spun = atoms.map(([x, y]) => [x * Math.cos(level) - y * Math.sin(level), x * Math.sin(level) + y * Math.cos(level)]);
  const [xs, ys] = [0, 1].map((axis) => spun.map((atom) => atom[axis])), mid = (list) => (Math.min(...list) + Math.max(...list)) / 2;
  const at = spun.map(([x, y]) => [x - mid(xs) + cx, y - mid(ys) + cy]);
  g.beginPath(); at.forEach((atom) => g.lineTo(...atom)); g.strokeStyle = color; g.lineWidth = 5; g.lineJoin = "round"; g.lineCap = "round"; g.stroke();
  for (const n of doubles) {
    // The second stroke goes on the inside of the cis bend, where the two neighbours sit.
    const [a, b, before] = [at[n - 1], at[n], at[n - 2]], dx = (b[0] - a[0]) / bond, dy = (b[1] - a[1]) / bond;
    const side = Math.sign((before[0] - a[0]) * -dy + (before[1] - a[1]) * dx) * 8;
    line(a[0] - dy * side + dx * 3, a[1] + dx * side + dy * 3, b[0] - dy * side - dx * 3, b[1] + dx * side - dy * 3, color, 4);
    if (mark && isDouble(n + 3)) alpha(mark, () => { const [mx, my] = at[n + 1]; glow(mx, my, 27, C.orange, t); disc(mx, my, 7, C.orange, C.ink, 1.5); });
  }
  // The label sits on the first vertex, because carbon 1 is the carboxyl carbon.
  box(at[0][0] - 54, at[0][1] - 13, 64, 26, 4, C.paper); text("HOOC", at[0][0] + 8, at[0][1] + 1, { size: 19, weight: 700, align: "right" });
}

// A fatty acid in transit: a plain cartoon tail, like the ones in the membrane, that makes no
// statement about individual bonds.
function fattyAcid(x, y, { kinks = 3, color = C.orange, tag = null } = {}) {
  g.beginPath(); g.moveTo(x, y); const w = 84 / Math.max(kinks, 1);
  for (let i = 0; i < Math.max(kinks, 1); i++) g.quadraticCurveTo(x + w * (i + 0.5), y + (i % 2 ? 15 : -15) * (kinks > 1 ? 1 : 1.2), x + w * (i + 1), y);
  g.strokeStyle = color; g.lineWidth = 7; g.lineCap = "round"; g.stroke();
  if (tag) pill(tag, x - 26, y, { fill: C.acid, size: 17 }); else disc(x - 9, y, 11, C.white, C.ink);
}

function enzyme(x, y, label, on = 1, color = C.teal) { box(x - 70, y - 38, 140, 76, 32, on ? color : "#a9b3ac", C.ink, 2.5); text(label, x, y + 1, { size: 25, weight: 700, color: on && color === C.teal ? C.white : C.ink }); }

function acsl4Loading(t, S, title) {
  backdrop(title, t);
  const xs = Array.from({ length: 13 }, (_, i) => 90 + i * 72), top = 408, bottom = 556, mid = 215;
  const lost = S[4], mufaAt = S[5];
  // Deliveries: one slow, then a run that fills the membrane, then the MUFA run.
  const pufa = [{ slot: 6, load: S[1] + 0.8, insert: S[2] + 3.2 }, ...[2, 9, 4, 11, 7].map((slot, i) => ({ slot, load: S[3] + 0.1 + i * 1.05, insert: S[3] + 2.1 + i * 1.05 }))];
  // The MUFA act starts from a loaded membrane again, and each MUFA takes a PUFA's place.
  const mufa = [4, 9, 2, 11].map((slot, i) => ({ slot, load: mufaAt + 0.4 + i * 1.15, insert: mufaAt + 2.5 + i * 1.15 }));
  const cleared = seg(t, lost + 0.5, 1.6) * (1 - seg(t, mufaAt - 0.5, 0.8)), kept = new Set([6]), stageOn = seg(t, S[1] - 0.5, 0.9);

  // Opening comparison.
  alpha(seg(t, 0.4, 0.8) * (1 - seg(t, S[1] - 0.9, 0.7)), () => {
    text("arachidonic acid (20:4, all-cis) · PUFA", 330, 124, { size: 22, weight: 700 }); skeletal(350, 240, { carbons: 20, doubles: [5, 8, 11, 14], color: C.orange, bond: 27, spin: Math.PI / 2, mark: seg(t, 2.4, 0.8), t });
    text("oleic acid (18:1, cis-9) · MUFA", 880, 124, { size: 22, weight: 700 }); skeletal(880, 238, { carbons: 18, doubles: [9], color: C.teal });
    alpha(seg(t, 3, 0.7), () => { pill("weak C–H bonds between double bonds", 330, 356, { fill: C.white, size: 18 }); pill("no such position", 880, 356, { fill: C.white, size: 18 }); });
  });

  // Membrane. Slot state: empty (lyso), pufa, mufa or saturated.
  xs.forEach((x, i) => {
    lipid(x, bottom, -1, { len: 50, r: 16, t: t + i });
    const p = pufa.find((item) => item.slot === i && t >= item.insert), m = mufa.find((item) => item.slot === i && t >= item.insert);
    // A tail leaves shortly before its replacement arrives, so every insertion is into a
    // lysophospholipid, as LPCAT3 requires.
    const opening = (list) => { const item = list.find((entry) => entry.slot === i); return item ? seg(t, item === pufa[0] ? S[1] - 0.5 : item.insert - 1, 0.4) : 0; };
    const openP = opening(pufa), openM = opening(mufa);
    const wave = Math.sin(t * 1.3 + x * 0.02) * 2.5;
    line(x - 8, top + 13, x - 9 + wave / 2, top + 66, C.tail, 5);
    const right = (color, a) => alpha(a, () => { g.beginPath(); g.moveTo(x + 8, top + 13); g.bezierCurveTo(x + 10, top + 34, x + 26 + wave, top + 36, x + 19 + wave, top + 48); g.quadraticCurveTo(x + 14, top + 56, x + 22 + wave, top + 66); g.strokeStyle = color; g.lineWidth = 7; g.lineCap = "round"; g.stroke(); });
    const straight = (a) => alpha(a, () => line(x + 8, top + 13, x + 9 - wave / 2, top + 66, C.tail, 5));
    const mIn = m ? seg(t, m.insert, 0.5) : 0, pIn = p ? seg(t, p.insert, 0.5) * (1 - (kept.has(i) ? 0 : cleared)) * (1 - openM) : 0;
    straight(Math.max(1 - openP, kept.has(i) ? 0 : cleared) * (1 - openM));
    right(C.orange, pIn); right(C.teal, mIn);
    disc(x, top, 16, C.head, C.ink);
  });
  alpha(seg(t, S[2] + 0.2, 0.6) * (1 - seg(t, pufa[0].insert + 0.6, 0.6)), () => { pill("lysophospholipid", xs[6] - 210, 344, { size: 18 }); arrow(xs[6] - 118, 354, xs[6] - 24, 392, C.ink, 2.5); });

  // Oxidizable share of the membrane.
  const loaded = pufa.filter((item) => t >= item.insert), swapped = mufa.reduce((sum, item) => sum + seg(t, item.insert, 0.5), 0);
  const count = loaded.length - cleared * Math.max(0, loaded.length - kept.size) - swapped;
  alpha(stageOn, () => tank(1108, 150, 76, 330, 0.08 + 0.14 * count, C.orange, "oxidizable"));

  // Enzymes.
  const acsl4On = t < lost + 0.4, useMufa = seg(t, mufaAt - 0.2, 0.7);
  alpha(stageOn * (1 - useMufa), () => { enzyme(330, mid, "ACSL4", acsl4On); badge(276, 184, seg(t, lost + 0.2, 0.4)); });
  alpha(useMufa, () => enzyme(330, mid, "ACSL3", 1, C.acid));
  const current = [...pufa, ...mufa].filter((item) => t > item.insert - 1.6 && t < item.insert + 0.5).at(-1), lpx = current ? xs[current.slot] : 660;
  alpha(seg(t, S[2] - 0.4, 0.8) * (1 - useMufa), () => { const down = t > lost + 2 ? 1 : 0; enzyme(660, mid, "LPCAT3", !down); alpha(seg(t, lost + 1.4, 0.4), () => text("or", 495, mid, { size: 26, weight: 700 })); alpha(seg(t, lost + 0.4, 0.4), () => pill("deleted", 330, 276, { size: 18 })); alpha(seg(t, lost + 1.8, 0.4), () => pill("reduced", 660, 276, { size: 18 })); });
  if (current) alpha(seg(t, current.insert - 0.8, 0.3) * (1 - seg(t, current.insert, 0.5)) * 0.8, () => arrow(lerp(660, lpx, 0.35), 278, lpx, 380, C.ink, 2.5));

  // Cargo in transit.
  const carry = (item, kind) => {
    const isP = kind === "pufa", look = { kinks: isP ? 4 : 1, color: isP ? C.orange : C.teal };
    const reach = item.load + 0.9, slow = item === pufa[0], leave = slow ? S[2] + 0.2 : item.load + 1.05, arrive = slow ? S[2] + 1.8 : item.insert - 0.55;
    if (t < item.load || t > item.insert + 0.15 || (isP && t > lost + 0.3)) return;
    let p; if (t < leave) p = mix([60, mid + 92], [300, mid + 92], seg(t, item.load, slow ? 1.8 : 0.9)); else if (t < arrive) p = mix([300, mid + 92], [622, mid + 92], seg(t, leave, arrive - leave)); else p = mix([622, mid + 92], [xs[item.slot] - 40, top + 18], seg(t, arrive, item.insert - arrive));
    const tagged = t > (slow ? item.load + 2.6 : reach);
    alpha(seg(t, item.load, 0.3) * (1 - seg(t, item.insert - 0.05, 0.2)), () => fattyAcid(p[0], p[1], { ...look, tag: tagged ? "CoA" : null }));
  };
  pufa.forEach((item) => carry(item, "pufa")); mufa.forEach((item) => carry(item, "mufa"));
  // With the enzyme gone, free PUFA waits outside the membrane.
  alpha(seg(t, lost + 0.8, 0.7) * (1 - seg(t, mufaAt - 0.4, 0.6)), () => { for (let i = 0; i < 3; i++) fattyAcid(60 + i * 26, mid - 50 + i * 74 + Math.sin(t + i) * 4, { kinks: 4 }); pill("fewer PUFA tails", 520, 344, { size: 20 }); });
  alpha(seg(t, S[1] + 2.8, 0.5) * (1 - seg(t, S[2] + 1.4, 0.5)), () => pill("PUFA-CoA", 360, 368, { fill: C.white, size: 18 }));
  alpha(seg(t, mufaAt + 6, 0.6), () => pill("MUFA in, PUFA out", 660, 326, { fill: C.white, size: 20 }));
}

// ------------------------------------------------------- 5 · ferritinophagy

function ferritin(x, y, { r = 62, broken = 0, irons = 1 } = {}) {
  const n = 12;
  for (let i = 0; i < n; i++) { const a = i * TAU / n + 0.13, d = r + broken * 46; alpha(1 - broken * 0.85, () => disc(x + Math.cos(a) * d, y + Math.sin(a) * d + broken * 14, 17, "#8fb0c9", C.ink)); }
  alpha(irons, () => { for (let i = 0; i < 9; i++) { const a = i * 2.4, d = 8 + 11 * Math.sqrt(i); disc(x + Math.cos(a) * d * 0.95, y + Math.sin(a) * d * 0.95, 8, C.muted, C.ink, 1.5); } });
}
function ncoa4(x, y) { box(x - 46, y - 19, 92, 38, 19, C.acid, C.ink); text("NCOA4", x, y + 1, { size: 19, weight: 700 }); }

function ferritinophagyScene(t, S, title) {
  backdrop(title, t);
  const home = [300, 300], lyso = [840, 300], end = S[5], fade = 1 - seg(t, end - 0.2, 0.7);
  const wrap = seg(t, S[2] + 0.3, 3), travel = seg(t, S[2] + 3.6, 3.2), pos = mix(home, lyso, travel), fused = seg(t, S[2] + 6.6, 1.4);
  const broken = seg(t, S[3] + 1.6, 2.6), out = S[4] + 0.6;
  alpha(fade, () => {
    // Lysosome.
    alpha(Math.max(0.16 * seg(t, 0.5, 0.8), seg(t, S[2] - 0.6, 0.9)), () => {
      disc(lyso[0], lyso[1], 172, "#f7d9c9", C.ink, 3); disc(lyso[0], lyso[1], 160, null, "#d99b80", 2);
      text("lysosome", lyso[0], 104, { size: 23, weight: 700 });
      for (let i = 0; i < 7; i++) { const a = i * 0.9 + t * 0.12; text("H⁺", lyso[0] + Math.cos(a) * 130, lyso[1] + Math.sin(a) * 130, { size: 18, color: C.orange, weight: 700 }); }
    });
    // Iron going into the cage at the start.
    for (let i = 0; i < 6; i++) { const at = 0.9 + i * 0.75, k = seg(t, at, 1.5), a = i * 1.05; if (t > at && k < 1) disc(...mix([home[0] + Math.cos(a) * 210, home[1] + Math.sin(a) * 170], home, k), 9, C.teal, C.ink, 1.5); }
    ferritin(pos[0], pos[1], { broken, irons: seg(t, 1.6, 4) * (1 - seg(t, S[3] + 1.8, 1.4)) });
    alpha(seg(t, 0.4, 0.7) * (1 - seg(t, S[2], 0.6)), () => text("ferritin", home[0], home[1] + 108, { size: 24, weight: 700 }));
    alpha(seg(t, 4.6, 0.6) * (1 - seg(t, S[1] - 0.3, 0.6)), () => pill("iron stored as Fe³⁺", home[0] + 270, home[1], { size: 20 }));
    // NCOA4 docks and rides along.
    if (t > S[1] + 0.2) alpha(seg(t, S[1] + 0.2, 0.6) * (1 - broken), () => ncoa4(...mix([620, 170], [pos[0] + 78, pos[1] - 58], seg(t, S[1] + 0.8, 2.2))));
    alpha(seg(t, S[1] + 3.4, 0.6) * (1 - seg(t, S[2] - 0.2, 0.5)), () => pill("tagged for autophagy", home[0] + 330, home[1] - 58, { size: 20 }));
    // Double membrane closing, moving and fusing.
    if (wrap > 0) alpha(1 - fused, () => { for (const r of [122, 134]) { g.beginPath(); g.arc(pos[0] + 14, pos[1] - 8, r, Math.PI * 0.75, Math.PI * 0.75 + TAU * wrap); g.strokeStyle = C.soft; g.lineWidth = 5; g.stroke(); } });
    alpha(seg(t, S[2] + 2.2, 0.6) * (1 - fused), () => text("autophagosome", pos[0] + 14, pos[1] + 166, { size: 23, weight: 700 }));
    // Freed iron, first in the lysosome and then at the membrane.
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6 + 0.4, inside = [lyso[0] + Math.cos(a) * 84, lyso[1] + Math.sin(a) * 78], k = seg(t, S[3] + 2.2 + i * 0.22, 1.6);
      if (k <= 0) continue;
      const leaves = i % 2 === 0, target = [220 + i * 62, 404], e = leaves ? seg(t, out + i * 0.35, 2.2) : 0;
      const p = mix(mix(lyso, inside, k), target, e); const spent = leaves && t > out + 3 + i * 0.25;
      alpha(k, () => iron(p[0], p[1] + Math.sin(t * 1.5 + i) * 3, spent));
    }
    alpha(seg(t, S[3] + 3, 0.6) * (1 - seg(t, S[4] + 0.2, 0.6)), () => pill("Fe³⁺ is reduced to Fe²⁺", lyso[0], 514, { size: 20 }));
    // A strip of membrane where the labile iron meets PLOOH.
    alpha(seg(t, S[4] - 0.4, 0.8), () => {
      for (let i = 0; i < 9; i++) { const x = 150 + i * 62; lipid(x, 466, 1, { pufa: i % 2 === 1, len: 48, r: 15, t: t + i, heat: i % 2 === 1 ? seg(t, out + 3 + i * 0.25, 0.5) * 0.9 : 0 }); }
      text("labile iron pool", 344, 350, { size: 22, weight: 700 });
      [1, 3, 5].forEach((i, n) => pill(t > out + 3 + n * 0.5 ? "LO•" : "PLOOH", 150 + i * 62 + 8, 560, { fill: t > out + 3 + n * 0.5 ? C.orange : C.white, size: 17 }));
    });
  });
  // Summary: the same cell with and without NCOA4.
  alpha(seg(t, end + 0.3, 0.8), () => {
    [["inducer added · NCOA4 present", 60, 0.8, 0.78, false], ["inducer added · NCOA4 reduced", 660, 0.22, 0.2, true]].forEach(([name, x, ironLevel, oxLevel, blocked]) => {
      box(x, 106, 560, 452, 14, C.white, C.ink); text(name, x + 30, 148, { size: 25, weight: 700, align: "left" });
      ferritin(x + 122, 320, { r: 56, broken: blocked ? 0 : 0.75, irons: blocked ? 1 : 0 }); if (!blocked) for (const [dx, dy] of [[-16, -26], [22, 4], [-14, 32]]) disc(x + 122 + dx, 320 + dy, 11, C.teal, C.ink, 1.5);
      const k = seg(t, end + 1.2, 2.6); tank(x + 262, 222, 76, 230, lerp(0.2, ironLevel, k), C.teal, "labile iron"); tank(x + 430, 222, 76, 230, lerp(0.15, oxLevel, k), C.orange, "ferroptosis");
    });
  });
}

// ------------------------------------------------------------ 6 · BODIPY-C11

const RED = "#d8322a", GREEN = "#2fa84f";
function blend(k) { const a = [216, 50, 42], b = [47, 168, 79]; return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], k))).join(",")})`; }
function probe(x, y, k, t) { const color = blend(k), hex = k > 0.5 ? GREEN : RED; glow(x, y + 64, 40, hex, t); line(x, y, x, y + 52, C.soft, 5); box(x - 13, y + 44, 26, 44, 9, color, C.ink); }
function spectrum(x, y, w, h, k) {
  box(x, y, w, h, 8, C.white, C.ink); const px = (nm) => x + 18 + (nm - 470) / 180 * (w - 36), base = y + h - 34;
  for (const [peak, color, level] of [[510, GREEN, k], [590, RED, 1 - k * 0.85]]) { g.beginPath(); for (let nm = 470; nm <= 650; nm += 2) g.lineTo(px(nm), base - level * (h - 74) * Math.exp(-(((nm - peak) / 17) ** 2))); g.strokeStyle = color; g.lineWidth = 5; g.lineJoin = "round"; g.stroke(); }
  line(x + 14, base, x + w - 14, base, C.ink, 2); text("~510", px(510), base + 17, { size: 17, weight: 700 }); text("~590 nm", px(590), base + 17, { size: 17, weight: 700 });
}

function bodipyC11(t, S, title) {
  backdrop(title, t);
  const xs = Array.from({ length: 11 }, (_, i) => 92 + i * 68), top = 196, bottom = 470, probes = [1, 3, 5, 7, 9];
  const order = [3, 1, 5, 9, 7], hitAt = (n) => S[1] + 1.4 + n * 1.25, oxid = (i) => seg(t, hitAt(order.indexOf(i)), 0.9);
  const share = probes.reduce((sum, i) => sum + oxid(i), 0) / probes.length, main = 1 - seg(t, S[4] - 0.2, 0.7);
  alpha(main, () => {
    xs.forEach((x, i) => {
      if (!probes.includes(i)) lipid(x, top, 1, { pufa: i % 4 === 0, len: 104, t: t + i });
      lipid(x, bottom, -1, { pufa: i % 3 === 1, len: 104, t: t + i * 2 });
    });
    probes.forEach((i, n) => { const k = seg(t, 1 + n * 0.55, 1.5); alpha(k, () => probe(xs[i], lerp(90, top - 12, k), oxid(i), t)); });
    alpha(seg(t, 4.4, 0.6) * (1 - seg(t, S[1] - 0.2, 0.5)), () => { pill("BODIPY-C11 probe", xs[5], 128, { size: 20 }); });
    // Radicals reach each probe in turn.
    order.forEach((i, n) => { const at = hitAt(n) - 1.2; if (t > at && t < at + 1.5) alpha(1 - seg(t, at + 1.2, 0.3), () => radical(...mix([xs[i] + (n % 2 ? 90 : -90), 372], [xs[i], top + 78], seg(t, at, 1.2)), t)); });
    alpha(seg(t, 5, 0.8), () => spectrum(886, 118, 330, 230, share));
    // The one number the assay gives.
    alpha(seg(t, S[2] + 0.2, 0.7), () => { text("green / red", 1051, 384, { size: 22, weight: 700 }); box(906, 408, 290, 34, 8, C.white, C.ink); const w = 284 * lerp(0.08, 0.9, seg(t, S[2] + 0.8, 2.6)); box(909, 411, w, 28, 6, GREEN); pill("oxidation near the probe rose", 1051, 484, { fill: C.acid, size: 19 }); });
    // The cell's own lipids stay unnamed.
    alpha(seg(t, S[3] + 0.4, 0.7), () => [0, 2, 4, 6, 8, 10].forEach((i, n) => alpha(seg(t, S[3] + 0.5 + n * 0.2, 0.5), () => { disc(xs[i], top - 46, 19, C.white, C.ink); text("?", xs[i], top - 45, { size: 24, weight: 700 }); })));
    alpha(seg(t, S[3] + 2.4, 0.6), () => pill("which lipid? not answered", xs[5], 540, { fill: C.white, size: 20 }));
  });
  // Two causes, one signal.
  alpha(seg(t, S[4] + 0.2, 0.7) * (1 - seg(t, S[5] - 0.2, 0.6)), () => {
    const cause = (label, y, delay) => alpha(seg(t, S[4] + delay, 0.6), () => { box(110, y - 44, 380, 88, 14, C.white, C.ink); text(label, 300, y + 1, { size: 25, weight: 700 }); arrow(500, y, 742, lerp(y, 320, 0.72), C.ink, 4); });
    cause("ferroptosis", 215, 0.5); cause("other oxidative stress", 425, 2);
    disc(880, 320, 122, "#dff0e2", C.ink, 3); probe(880, 266, 1, t); text("same green signal", 880, 478, { size: 24, weight: 700 });
  });
  // The rest of the argument.
  alpha(seg(t, S[5] + 0.2, 0.7), () => {
    ["BODIPY-C11 turns green", "a radical trap rescues the cells", "an iron chelator rescues them too", "genetics: GPX4, ACSL4 or FSP1", "redox lipidomics names the oxidized lipid"].forEach((label, i) => alpha(seg(t, S[5] + 0.1 + i * 1.05, 0.5), () => {
      const y = 134 + i * 87; box(270, y - 34, 740, 68, 12, i ? C.white : "#dff0e2", C.ink); disc(316, y, 19, i ? C.teal : GREEN, C.ink); g.beginPath(); g.moveTo(307, y); g.lineTo(314, y + 8); g.lineTo(326, y - 8); g.strokeStyle = C.white; g.lineWidth = 4.5; g.stroke(); text(label, 356, y + 1, { size: 25, weight: 700, align: "left" });
    }));
  });
}

const SCENES = { "lipid-chain": lipidChain, "gpx4-two-hits": gpx4TwoHits, "fsp1-backup": fsp1Backup, "acsl4-loading": acsl4Loading, "ferritinophagy": ferritinophagyScene, "bodipy-c11": bodipyC11 };
window.renderFrame = (entry, t) => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; SCENES[entry.id](t, entry.steps.map((step) => step.start), entry.title.en); };
window.captureFrame = (entry, t, quality = 0.93) => { window.renderFrame(entry, t); return cv.toDataURL("image/jpeg", quality).slice(23); };
