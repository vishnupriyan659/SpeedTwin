/**
 * Handcrafted Sunlit Tamil Nadu Highway Miniature Diorama Illustrations
 *
 * Modular Canvas 2D drawing routines for OpeningSequence.jsx:
 * - Layered agricultural paddy fields with fine crop furrows & mud bunds
 * - Sunlit roadside irrigation water channel with shimmering current & miniature culvert bridge
 * - Roadside coconut palms with gently swaying fronds + rounded neem/shade trees
 * - Terracotta tiled-roof village houses & roadside tea shop ("Tea Kadai") with rising steam
 * - Recognisable Tamil Nadu government school with arched entrance gate & parked yellow school bus
 * - Authentic highway furniture: NH milestone stones, electricity poles with fine catenary wires,
 *   road reflectors catching warm champagne light
 * - Living road-safety storytelling: shoulder cyclist + schoolchild pedestrian safely crossing
 *   the zebra crossing while the champagne coupe visibly decelerates and waits
 * - Distant gliding birds with depth-based parallax
 */

export const PADDY_FIELDS = [
  { x: -490, y: -250, w: 235, h: 126, r: -0.07, fill: '#D9EAD4', stripes: 8 },
  { x: -205, y: -305, w: 196, h: 138, r: 0.05, fill: '#E6F0DF', stripes: 7 },
  { x: 270, y: -248, w: 256, h: 144, r: -0.04, fill: '#D7E8D2', stripes: 9 },
  { x: -435, y: 215, w: 242, h: 132, r: 0.04, fill: '#E3EEE0', stripes: 8 },
  { x: 235, y: 212, w: 268, h: 146, r: -0.06, fill: '#DAEBD6', stripes: 9 },
  { x: 520, y: -195, w: 185, h: 118, r: 0.08, fill: '#E5EFE1', stripes: 6 },
];

export const VILLAGE_BUILDINGS = [
  { x: -248, y: -158, w: 58, h: 38, roof: '#E7969B', wall: '#FFF6F2', rot: 0.06, tiled: true },
  { x: -170, y: -172, w: 46, h: 34, roof: '#F5D9A6', wall: '#FFF9F2', rot: -0.07, tiled: false },
  { x: -124, y: 158, w: 60, h: 40, roof: '#DF8A91', wall: '#FFF5F4', rot: 0.04, tiled: true },
  { x: -44, y: 178, w: 48, h: 34, roof: '#F5D9A6', wall: '#FFF8F2', rot: -0.05, tiled: false },
  { x: 192, y: 152, w: 64, h: 42, roof: '#E9989E', wall: '#FFF5F4', rot: 0.07, tiled: true },
  { x: 278, y: 128, w: 52, h: 34, roof: '#F5D9A6', wall: '#FFF9F0', rot: -0.06, tiled: false },
  { x: 350, y: -146, w: 64, h: 42, roof: '#E38F96', wall: '#FFF4F4', rot: 0.05, tiled: true },
  { x: 434, y: -126, w: 48, h: 34, roof: '#F5D9A6', wall: '#FFF8F0', rot: -0.04, tiled: false },
];

export const COCONUT_PALMS = [
  { x: -515, y: -88, scale: 1.04, phase: 0.4, lean: 0.22 },
  { x: -378, y: -116, scale: 0.94, phase: 1.3, lean: -0.18 },
  { x: -312, y: 124, scale: 1.0, phase: 2.1, lean: 0.16 },
  { x: -158, y: -108, scale: 0.9, phase: 0.8, lean: -0.14 },
  { x: 128, y: -134, scale: 1.02, phase: 1.7, lean: 0.2 },
  { x: 146, y: 130, scale: 0.96, phase: 2.8, lean: -0.18 },
  { x: 298, y: -112, scale: 1.04, phase: 0.2, lean: 0.14 },
  { x: 416, y: 58, scale: 0.92, phase: 2.4, lean: -0.2 },
  { x: 526, y: -74, scale: 1.06, phase: 1.1, lean: 0.18 },
];

export const SHADE_TREES = [
  { x: -468, y: 138, r: 20, tint: '#86C1A0' },
  { x: -262, y: -102, r: 18, tint: '#74B292' },
  { x: -178, y: 100, r: 21, tint: '#6CA98B' },
  { x: -78, y: -124, r: 21, tint: '#81BC9B' },
  { x: 172, y: -102, r: 17, tint: '#6CA88B' },
  { x: 102, y: 134, r: 22, tint: '#7EB999' },
  { x: 318, y: 92, r: 21, tint: '#84BF9E' },
  { x: 484, y: -62, r: 23, tint: '#77B496' },
  { x: 562, y: 66, r: 20, tint: '#88C2A2' },
];

export const DISTANT_BIRDS = [
  { baseX: -140, baseY: -220, vx: 26, vy: -5, span: 9, phase: 0.3 },
  { baseX: -105, baseY: -195, vx: 24, vy: -4, span: 7.5, phase: 1.6 },
  { baseX: 240, baseY: -180, vx: -20, vy: 4, span: 8.2, phase: 2.5 },
];

export function drawRoundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function drawPaddyField(ctx, f) {
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.rotate(f.r);

  // Mud bund rim + sunlit crop fill
  ctx.fillStyle = f.fill;
  ctx.strokeStyle = 'rgba(182, 152, 134, 0.42)';
  ctx.lineWidth = 2.4;
  drawRoundedRect(ctx, -f.w / 2, -f.h / 2, f.w, f.h, 13);
  ctx.fill();
  ctx.stroke();

  // Subtle crop-row texture clipped cleanly inside field
  ctx.save();
  drawRoundedRect(ctx, -f.w / 2 + 2, -f.h / 2 + 2, f.w - 4, f.h - 4, 11);
  ctx.clip();
  ctx.strokeStyle = 'rgba(116, 168, 136, 0.28)';
  ctx.lineWidth = 1.25;
  const step = f.h / (f.stripes + 1);
  for (let i = 1; i <= f.stripes; i++) {
    const yy = -f.h / 2 + i * step;
    ctx.beginPath();
    ctx.moveTo(-f.w / 2 + 6, yy);
    ctx.lineTo(f.w / 2 - 6, yy);
    ctx.stroke();
  }
  // Subtle sunlit water sheen patch inside paddy
  ctx.fillStyle = 'rgba(255, 250, 236, 0.24)';
  drawRoundedRect(ctx, -f.w * 0.36, -f.h * 0.28, f.w * 0.34, f.h * 0.26, 6);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

/**
 * Sunlit roadside irrigation water channel passing beneath a small culvert bridge at s ≈ 0.26
 */
export function drawIrrigationChannel(ctx, bridgePt, bridgeAngle, sec) {
  ctx.save();
  ctx.translate(bridgePt.x, bridgePt.y);
  ctx.rotate(bridgeAngle + Math.PI * 0.5);

  // Soft grassy channel banks
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(128, 178, 152, 0.42)';
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.moveTo(-210, -18);
  ctx.bezierCurveTo(-90, 12, 85, -14, 215, 22);
  ctx.stroke();

  // Water channel stream (soft sunlit pastel teal-sky harmonised with pastel strawberry palette)
  ctx.strokeStyle = '#B7DCE2';
  ctx.lineWidth = 16;
  ctx.stroke();

  // Animated gentle water current shimmer dashes
  ctx.strokeStyle = 'rgba(255, 252, 245, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([10, 16]);
  ctx.lineDashOffset = -sec * 18;
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.restore();
}

/**
 * Miniature stone culvert bridge parapets flanking the highway where the water channel crosses
 */
export function drawCulvertBridgeParapets(ctx, bridgePt, bridgeAngle) {
  ctx.save();
  ctx.translate(bridgePt.x, bridgePt.y);
  ctx.rotate(bridgeAngle);

  for (const side of [-1, 1]) {
    const py = side * 22;
    ctx.fillStyle = 'rgba(69, 38, 55, 0.18)';
    drawRoundedRect(ctx, -18 + 2, py - 3.2 + 2.5, 36, 6.4, 2);
    ctx.fill();

    ctx.fillStyle = '#FFF5EE';
    ctx.strokeStyle = '#B83F59';
    ctx.lineWidth = 1.1;
    drawRoundedRect(ctx, -18, py - 3.2, 36, 6.4, 2);
    ctx.fill();
    ctx.stroke();

    // Classic red/white safety end-posts on bridge parapet
    ctx.fillStyle = '#B83F59';
    ctx.fillRect(-16, py - 2.4, 5, 4.8);
    ctx.fillRect(11, py - 2.4, 5, 4.8);
  }
  ctx.restore();
}

export function drawTiledVillageHouse(ctx, b, parallaxX = 0, parallaxY = 0) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.rot || 0);

  // Soft sunlit south-east ground shadow
  ctx.fillStyle = 'rgba(69, 38, 55, 0.14)';
  drawRoundedRect(ctx, -b.w / 2 + 5.5, -b.h / 2 + 6.5, b.w, b.h, 5);
  ctx.fill();

  // Cream plastered walls
  ctx.fillStyle = b.wall;
  ctx.strokeStyle = '#C998A0';
  ctx.lineWidth = 1.15;
  drawRoundedRect(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 5);
  ctx.fill();
  ctx.stroke();

  // Elevated roof with subtle depth parallax
  ctx.save();
  ctx.translate(parallaxX * 0.18, parallaxY * 0.18);
  ctx.fillStyle = b.roof;
  drawRoundedRect(ctx, -b.w / 2 + 3, -b.h / 2 + 3, b.w - 6, b.h - 6, 3.5);
  ctx.fill();

  if (b.tiled) {
    // Subtle Mangalore clay tile ribs
    ctx.strokeStyle = 'rgba(69, 38, 55, 0.14)';
    ctx.lineWidth = 0.85;
    for (let tx = -b.w / 2 + 9; tx < b.w / 2 - 6; tx += 7) {
      ctx.beginPath();
      ctx.moveTo(tx, -b.h / 2 + 4);
      ctx.lineTo(tx, b.h / 2 - 4);
      ctx.stroke();
    }
  }

  // Sunlit roof ridge cap
  ctx.strokeStyle = 'rgba(255, 250, 245, 0.78)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-b.w / 2 + 6, 0);
  ctx.lineTo(b.w / 2 - 6, 0);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/**
 * Miniature Roadside Tea Shop ("Tea Kadai") with striped awning & gently rising warm steam
 */
export function drawRoadsideTeaShop(ctx, x, y, angle, sec) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Ground shadow
  ctx.fillStyle = 'rgba(69, 38, 55, 0.16)';
  drawRoundedRect(ctx, -25 + 4, -15 + 5, 50, 30, 5);
  ctx.fill();

  // Main tea stall roof
  ctx.fillStyle = '#FFF7F2';
  ctx.strokeStyle = '#B83F59';
  ctx.lineWidth = 1.2;
  drawRoundedRect(ctx, -25, -15, 50, 26, 4.5);
  ctx.fill();
  ctx.stroke();

  // Terracotta-champagne striped corrugated awning toward the road
  const stripes = 6;
  const sw = 46 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#F5D9A6' : '#E98D94';
    ctx.fillRect(-23 + i * sw, 5, sw, 9);
  }
  ctx.strokeStyle = '#452637';
  ctx.lineWidth = 0.9;
  ctx.strokeRect(-23, 5, 46, 9);

  // Tiny wooden roadside bench + brass tea samovar glint
  ctx.fillStyle = '#8F5864';
  drawRoundedRect(ctx, -14, 17, 22, 3.6, 1.2);
  ctx.fill();
  ctx.fillStyle = '#F5D9A6';
  ctx.strokeStyle = '#452637';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(14, 16, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Subtle curling wisps of rising tea steam
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 252, 246, 0.82)';
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  for (let k = 0; k < 2; k++) {
    const phase = (sec * 0.75 + k * 0.5) % 1;
    const steamAlpha = Math.sin(phase * Math.PI) * 0.75;
    const sx = 14 + (k === 0 ? -1.5 : 1.8) + Math.sin(sec * 2.8 + k * 2) * 2;
    const sy = 12 - phase * 18;
    ctx.globalAlpha = steamAlpha;
    ctx.beginPath();
    ctx.moveTo(sx, sy + 5);
    ctx.quadraticCurveTo(sx + 2.5, sy + 2.5, sx - 1.2, sy);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
}

/**
 * Recognisable Tamil Nadu Government School with arched entrance gate & parked yellow school bus
 */
export function drawVillageSchool(ctx, x, y, sec, parallaxX = 0, parallaxY = 0) {
  ctx.save();
  ctx.translate(x, y);

  // Sandy school courtyard compound
  ctx.fillStyle = '#F7E7DA';
  ctx.strokeStyle = '#D9A8A8';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, -78, -54, 156, 102, 10);
  ctx.fill();
  ctx.stroke();

  // Recognisable Arched Entrance Gate along bottom courtyard wall facing highway
  ctx.fillStyle = '#F7E7DA';
  ctx.fillRect(-20, 44, 40, 8);
  ctx.fillStyle = '#FFF7F2';
  ctx.strokeStyle = '#B83F59';
  ctx.lineWidth = 1.2;
  drawRoundedRect(ctx, -23, 40, 8, 12, 2);
  ctx.fill();
  ctx.stroke();
  drawRoundedRect(ctx, 15, 40, 8, 12, 2);
  ctx.fill();
  ctx.stroke();
  // Gate header arch beam
  ctx.fillStyle = '#B83F59';
  drawRoundedRect(ctx, -24, 37, 48, 5.5, 2.5);
  ctx.fill();
  ctx.fillStyle = '#F5D9A6';
  ctx.fillRect(-14, 39, 28, 1.5);

  // School main building shadow
  ctx.fillStyle = 'rgba(69, 38, 55, 0.16)';
  drawRoundedRect(ctx, -56 + 6, -40 + 7, 112, 46, 6);
  ctx.fill();

  // Classroom block walls & verandah
  ctx.fillStyle = '#FFF7F2';
  ctx.strokeStyle = '#B83F59';
  ctx.lineWidth = 1.35;
  drawRoundedRect(ctx, -56, -40, 112, 46, 6);
  ctx.fill();
  ctx.stroke();

  // Tiled terracotta roof with subtle parallax elevation
  ctx.save();
  ctx.translate(parallaxX * 0.22, parallaxY * 0.22);
  ctx.fillStyle = '#E88B92';
  drawRoundedRect(ctx, -51, -35, 102, 34, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(69, 38, 55, 0.14)';
  ctx.lineWidth = 0.85;
  for (let rx = -44; rx <= 44; rx += 8) {
    ctx.beginPath();
    ctx.moveTo(rx, -34);
    ctx.lineTo(rx, -2);
    ctx.stroke();
  }
  ctx.strokeStyle = '#FFF5F2';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-45, -18);
  ctx.lineTo(45, -18);
  ctx.stroke();
  ctx.restore();

  // Front entrance porch canopy
  ctx.fillStyle = '#F5D9A6';
  ctx.strokeStyle = '#452637';
  ctx.lineWidth = 1.1;
  drawRoundedRect(ctx, -15, 2, 30, 12, 3);
  ctx.fill();
  ctx.stroke();

  // Courtyard flagpole with gently fluttering pennant
  const wave = Math.sin(sec * 3.8) * 2.2;
  ctx.fillStyle = '#452637';
  ctx.beginPath();
  ctx.arc(46, 25, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#F5D9A6';
  ctx.beginPath();
  ctx.moveTo(46, 25);
  ctx.lineTo(60, 21 + wave);
  ctx.lineTo(57, 28 + wave * 0.7);
  ctx.closePath();
  ctx.fill();

  // Small Yellow School Bus neatly parked in the school bay
  ctx.save();
  ctx.translate(-48, 26);
  ctx.rotate(-0.08);
  ctx.fillStyle = 'rgba(69, 38, 55, 0.18)';
  drawRoundedRect(ctx, -16 + 2.5, -7 + 3, 32, 14, 3.5);
  ctx.fill();
  ctx.fillStyle = '#F6C958';
  ctx.strokeStyle = '#452637';
  ctx.lineWidth = 1.15;
  drawRoundedRect(ctx, -16, -7, 32, 14, 3.5);
  ctx.fill();
  ctx.stroke();
  // Windshield & rear window
  ctx.fillStyle = '#452637';
  drawRoundedRect(ctx, 10, -5.2, 4.2, 10.4, 1.2);
  ctx.fill();
  drawRoundedRect(ctx, -14.5, -4.6, 2.8, 9.2, 1);
  ctx.fill();
  // Roof stripe & safety hatches
  ctx.fillStyle = '#FFF8E2';
  drawRoundedRect(ctx, -9, -3.5, 16, 7, 1.5);
  ctx.fill();
  ctx.fillStyle = '#B83F59';
  ctx.fillRect(-13, -6.4, 25, 1.2);
  ctx.fillRect(-13, 5.2, 25, 1.2);
  ctx.restore();

  ctx.restore();
}

/**
 * Roadside Coconut Palm with gently swaying radiating fronds & ground shadow
 */
export function drawCoconutPalm(ctx, palm, sec, parallaxX = 0, parallaxY = 0) {
  ctx.save();
  ctx.translate(palm.x, palm.y);
  ctx.scale(palm.scale, palm.scale);

  const sway = Math.sin(sec * 1.9 + palm.phase) * 0.085;
  const crownX = palm.lean * 18 + parallaxX * 0.25 + sway * 16;
  const crownY = -10 + parallaxY * 0.25;

  // Ground shadow of palm crown
  ctx.save();
  ctx.translate(crownX + 8, crownY + 11);
  ctx.fillStyle = 'rgba(69, 38, 55, 0.13)';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + sway;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * 10, Math.sin(a) * 10, 10, 3.4, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Gently curving trunk
  ctx.strokeStyle = '#9C7376';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.quadraticCurveTo(crownX * 0.45, 0, crownX, crownY);
  ctx.stroke();

  // 7 layered swaying coconut fronds
  ctx.save();
  ctx.translate(crownX, crownY);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + palm.phase + sway;
    const len = i % 2 === 0 ? 18.5 : 15.5;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = i % 2 === 0 ? '#69A886' : '#7EC09C';
    ctx.strokeStyle = 'rgba(69, 38, 55, 0.24)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.48, -4.6, len, -0.5);
    ctx.quadraticCurveTo(len * 0.52, 4.0, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Central frond midrib
    ctx.strokeStyle = 'rgba(255, 250, 234, 0.45)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(1, 0);
    ctx.lineTo(len * 0.88, -0.3);
    ctx.stroke();
    ctx.restore();
  }

  // Tiny cluster of coconuts at crown heart
  ctx.fillStyle = '#A86E58';
  ctx.beginPath();
  ctx.arc(-1.8, 1.2, 2.1, 0, Math.PI * 2);
  ctx.arc(1.9, 1.0, 2.0, 0, Math.PI * 2);
  ctx.arc(0, -1.6, 2.0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

export function drawShadeTree(ctx, t, parallaxX = 0, parallaxY = 0) {
  ctx.save();
  ctx.translate(t.x, t.y);
  ctx.fillStyle = 'rgba(69, 38, 55, 0.14)';
  ctx.beginPath();
  ctx.arc(5, 6, t.r * 0.96, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(parallaxX * 0.18, parallaxY * 0.18);
  ctx.fillStyle = t.tint;
  ctx.beginPath();
  ctx.arc(0, 0, t.r, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 250, 232, 0.34)';
  ctx.beginPath();
  ctx.arc(-t.r * 0.28, -t.r * 0.28, t.r * 0.56, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(69, 38, 55, 0.2)';
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.arc(0, 0, t.r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Authentic Indian NH Milestone Stone (yellow cap + crisp white body with km number)
 */
export function drawMilestoneStone(ctx, x, y, kmText) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(69, 38, 55, 0.18)';
  drawRoundedRect(ctx, -6 + 2, -8 + 2.5, 12, 15, 3);
  ctx.fill();

  ctx.fillStyle = '#FFFDF9';
  ctx.strokeStyle = '#452637';
  ctx.lineWidth = 0.95;
  drawRoundedRect(ctx, -6, -8, 12, 15, 3);
  ctx.fill();
  ctx.stroke();

  // Iconic NH Yellow Crown
  ctx.fillStyle = '#F6C958';
  ctx.beginPath();
  ctx.moveTo(-5.4, -3);
  ctx.lineTo(-5.4, -5.2);
  ctx.quadraticCurveTo(-5.4, -7.4, -3, -7.4);
  ctx.lineTo(3, -7.4);
  ctx.quadraticCurveTo(5.4, -7.4, 5.4, -5.2);
  ctx.lineTo(5.4, -3);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#452637';
  ctx.font = '700 6.2px "Barlow Condensed", "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(kmText, 0, 2.2);
  ctx.restore();
}

/**
 * Roadside Electricity Poles with fine catenary wires along the outer shoulder
 */
export function drawElectricityLine(ctx, polePts, parallaxX = 0, parallaxY = 0) {
  if (!polePts || polePts.length < 2) return;
  ctx.save();

  // Fine twin catenary overhead wires
  ctx.strokeStyle = 'rgba(69, 38, 55, 0.24)';
  ctx.lineWidth = 0.75;
  for (const wireOffset of [-2.4, 2.4]) {
    ctx.beginPath();
    for (let i = 0; i < polePts.length - 1; i++) {
      const a = polePts[i];
      const b = polePts[i + 1];
      const ax = a.x + parallaxX * 0.26;
      const ay = a.y - 6 + parallaxY * 0.26;
      const bx = b.x + parallaxX * 0.26;
      const by = b.y - 6 + parallaxY * 0.26;
      const mx = (ax + bx) * 0.5;
      const my = (ay + by) * 0.5 + 4.5;
      ctx.moveTo(ax, ay + wireOffset);
      ctx.quadraticCurveTo(mx, my + wireOffset, bx, by + wireOffset);
    }
    ctx.stroke();
  }

  // Individual concrete poles + crossbars
  for (const p of polePts) {
    const topX = p.x + parallaxX * 0.26;
    const topY = p.y - 6 + parallaxY * 0.26;
    ctx.strokeStyle = 'rgba(69, 38, 55, 0.16)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 8, p.y + 8);
    ctx.stroke();

    ctx.strokeStyle = '#6E4458';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(topX, topY);
    ctx.stroke();

    // Cross-arm
    ctx.strokeStyle = '#452637';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(topX - 4.5, topY);
    ctx.lineTo(topX + 4.5, topY);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Shoulder Cyclist riding calmly along the highway edge
 */
export function drawShoulderCyclist(ctx, x, y, angle, sec) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Soft cast shadow
  ctx.fillStyle = 'rgba(69, 38, 55, 0.18)';
  ctx.beginPath();
  ctx.ellipse(1.5, 2.5, 8.5, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bicycle wheels & slim frame
  ctx.strokeStyle = '#452637';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-6.5, 0);
  ctx.lineTo(-2.5, 0);
  ctx.moveTo(2.5, 0);
  ctx.lineTo(6.5, 0);
  ctx.stroke();

  ctx.strokeStyle = '#B83F59';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.lineTo(4, 0);
  ctx.stroke();

  // Handlebars
  ctx.strokeStyle = '#452637';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(3.5, -3.5);
  ctx.lineTo(3.5, 3.5);
  ctx.stroke();

  // Rider shoulders + gentle pedalling sway + head
  const pedal = Math.sin(sec * 9.5) * 0.7;
  ctx.fillStyle = '#F58B91';
  ctx.strokeStyle = '#452637';
  ctx.lineWidth = 0.85;
  drawRoundedRect(ctx, -3.4, -3.6 + pedal * 0.4, 5.4, 7.2, 2.4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#452637';
  ctx.beginPath();
  ctx.arc(0.4, pedal * 0.35, 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Tiny Schoolchild Pedestrian waiting at the zebra crossing, then safely walking across
 * as the coupe decelerates and yields.
 */
export function drawCrossingPedestrian(ctx, crossingPt, crossingAngle, sec) {
  // Choreography:
  // 0.0 -> 2.8s: waiting calmly on school-side curb (offset = -24px perpendicular to road)
  // 2.95 -> 4.45s: walks safely across zebra stripes to opposite shoulder (offset -24 -> +24)
  // 4.45s+: safely on opposite curb
  const crossU = Math.max(0, Math.min(1, (sec - 2.95) / 1.5));
  const easedU = crossU * crossU * (3 - 2 * crossU);
  const lateralOffset = -23 + easedU * 46;
  const walking = crossU > 0.01 && crossU < 0.99;
  const strideBob = walking ? Math.sin(sec * 14) * 1.1 : 0;

  ctx.save();
  ctx.translate(crossingPt.x, crossingPt.y);
  ctx.rotate(crossingAngle);
  ctx.translate(strideBob * 0.5, lateralOffset);

  // Soft sunlit ground shadow
  ctx.fillStyle = 'rgba(69, 38, 55, 0.22)';
  ctx.beginPath();
  ctx.ellipse(2, 2.6, 4.4, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tiny school backpack (champagne gold)
  ctx.fillStyle = '#F5D9A6';
  ctx.strokeStyle = '#452637';
  ctx.lineWidth = 0.75;
  drawRoundedRect(ctx, -2.6, -4.4, 5.2, 2.8, 1);
  ctx.fill();
  ctx.stroke();

  // Uniform shoulders (crisp cream/sky-blush)
  ctx.fillStyle = '#FFF9F5';
  ctx.strokeStyle = '#B83F59';
  ctx.lineWidth = 0.9;
  drawRoundedRect(ctx, -3.6, -2.2, 7.2, 4.4, 2);
  ctx.fill();
  ctx.stroke();

  // Head
  ctx.fillStyle = '#452637';
  ctx.beginPath();
  ctx.arc(0, 0.4, 2.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Distant birds gliding gracefully across upper sky plane with parallax depth
 */
export function drawDistantBirds(ctx, W, H, camX, camY, sec, alpha) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha * 0.55;
  ctx.strokeStyle = '#6E4458';
  ctx.lineWidth = 1.35;
  ctx.lineCap = 'round';

  for (const b of DISTANT_BIRDS) {
    // 0.35x parallax relative to ground camera
    const sx = W * 0.5 + b.baseX + b.vx * sec - camX * 0.35;
    const sy = H * 0.42 + b.baseY + b.vy * sec - camY * 0.35;
    const flap = Math.sin(sec * 5.4 + b.phase) * 3.4;

    ctx.beginPath();
    ctx.moveTo(sx - b.span, sy + flap);
    ctx.quadraticCurveTo(sx - b.span * 0.45, sy - 3.2 - flap * 0.3, sx, sy);
    ctx.quadraticCurveTo(sx + b.span * 0.45, sy - 3.2 - flap * 0.3, sx + b.span, sy + flap);
    ctx.stroke();
  }
  ctx.restore();
}
