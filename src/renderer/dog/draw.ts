import type { Pose } from './pose';

type Ctx = CanvasRenderingContext2D;

export interface Palette {
  fur: string;
  furDark: string;
  furLight: string;
  outline: string;
  nose: string;
  collar: string;
  tag: string;
  tongue: string;
  mouth: string;
  eye: string;
  /** Color del hocico y las patas (negro y fuego); si falta, el del pelaje. */
  points?: string;
  pointsDark?: string;
  /** Manchas (arlequín). */
  spots?: string;
}

/** Salchicha colorado clásico. */
export const DACHSHUND: Palette = {
  fur: '#C4733B',
  furDark: '#96521F',
  furLight: '#E0A66F',
  outline: '#3A2212',
  nose: '#2A1810',
  collar: '#2F7FE0',
  tag: '#F7C948',
  tongue: '#F27C96',
  mouth: '#5A1E22',
  eye: '#1E130C',
};

/** Pelajes. */
export const COATS: Record<string, Palette> = {
  red: DACHSHUND,
  blacktan: {
    ...DACHSHUND, fur: '#2E2622', furDark: '#1C1714', furLight: '#C9894D', points: '#B8743C', pointsDark: '#8E5528',
    outline: '#120D0A', nose: '#0D0A08', eye: '#0D0A08',
  },
  chocolate: { ...DACHSHUND, fur: '#6B3F26', furDark: '#4E2C1A', furLight: '#B07A52', points: '#9A6440', pointsDark: '#77492C', outline: '#2A170C', nose: '#3A2216' },
  cream: { ...DACHSHUND, fur: '#E9C79A', furDark: '#C9A273', furLight: '#F6E4C8', outline: '#5A3D22' },
  dapple: { ...DACHSHUND, fur: '#8A8580', furDark: '#605B57', furLight: '#C8C2BB', spots: '#3B3633', points: '#B57A47', pointsDark: '#8C5A32', outline: '#24201D', nose: '#1A1715' },
};

export type OutfitKind = 'santa' | 'witch' | 'scarf' | null;

/** Valores que oscilan rápido y no pasan por el suavizado de la pose. */
export interface DrawExtras {
  /** -1..1, respiración. */
  breath: number;
  /** Radianes extra en la base de la cola. */
  wag: number;
  /** Igual que `wag` pero con retardo, para que la punta llegue después. */
  wagLag: number;
  outfit?: OutfitKind;
  /** Dibuja lo que lleva puesto. De lado, el origen es donde va el gorro; de frente, entre los ojos. */
  wear?: (ctx: CanvasRenderingContext2D, front: boolean) => void;
}

interface Part {
  path(ctx: Ctx): void;
  fill: string;
}

const OUTLINE_W = 2.2;
const TAU = Math.PI * 2;

/** Agrega al path la envolvente convexa de dos círculos (una "cápsula" que puede afinarse). */
export function capsule(ctx: Ctx, x1: number, y1: number, r1: number, x2: number, y2: number, r2: number): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const d = Math.hypot(dx, dy);
  if (d < 1e-3 || d <= Math.abs(r1 - r2)) {
    const big = r1 >= r2;
    const cx = big ? x1 : x2;
    const cy = big ? y1 : y2;
    const r = Math.max(r1, r2);
    ctx.moveTo(cx + r, cy);
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.closePath();
    return;
  }
  const a = Math.atan2(dy, dx);
  const b = Math.acos((r1 - r2) / d);
  ctx.moveTo(x1 + r1 * Math.cos(a + b), y1 + r1 * Math.sin(a + b));
  ctx.arc(x1, y1, r1, a + b, a - b + TAU);
  ctx.arc(x2, y2, r2, a - b, a + b);
  ctx.closePath();
}

/**
 * Dibuja varias piezas como una sola silueta: primero todos los contornos y
 * después todos los rellenos, de modo que las uniones internas no se ven.
 */
function group(ctx: Ctx, parts: Part[], outline: string): void {
  ctx.lineJoin = 'round';
  ctx.lineWidth = OUTLINE_W * 2;
  ctx.strokeStyle = outline;
  for (const p of parts) {
    ctx.beginPath();
    p.path(ctx);
    ctx.stroke();
  }
  for (const p of parts) {
    ctx.beginPath();
    p.path(ctx);
    ctx.fillStyle = p.fill;
    ctx.fill();
  }
}

function leg(jx: number, jy: number, fx: number, fy: number, fill: string): Part[] {
  return [
    { path: (c) => capsule(c, jx, jy, 6.6, fx, fy, 5), fill },
    { path: (c) => capsule(c, fx, fy, 4.6, fx + 6.5, fy + 0.4, 4.3), fill },
  ];
}

export function drawDog(ctx: Ctx, p: Pose, ex: DrawExtras, pal: Palette = DACHSHUND): void {
  const O = pal.outline;
  ctx.lineCap = 'round';

  // --- Cola (detrás del cuerpo)
  {
    const lens = [12, 11, 9];
    const radii = [4.8, 3.8, 2.8, 1.7];
    const parts: Part[] = [];
    let x = p.rumpX - 11;
    let y = p.rumpY - 5;
    let a = p.tailAng + ex.wag;
    for (let i = 0; i < 3; i++) {
      const nx = x + Math.cos(a) * lens[i];
      const ny = y + Math.sin(a) * lens[i];
      const x0 = x, y0 = y, r0 = radii[i], r1 = radii[i + 1];
      parts.push({ path: (c) => capsule(c, x0, y0, r0, nx, ny, r1), fill: pal.fur });
      x = nx;
      y = ny;
      a += p.tailCurl + ex.wagLag * 0.7;
    }
    group(ctx, parts, O);
  }

  // --- Patas del lado lejano (más oscuras)
  group(
    ctx,
    [
      ...leg(p.rumpX - 7, p.rumpY + 8, p.rfx2, p.rfy2, pal.pointsDark ?? pal.furDark),
      ...leg(p.chestX - 10, p.chestY + 8, p.ffx2, p.ffy2, pal.pointsDark ?? pal.furDark),
    ],
    O,
  );

  // --- Hocico: geometría compartida por mandíbula, nariz y boca
  const sa = p.snoutAng;
  const dirX = Math.cos(sa), dirY = Math.sin(sa);
  const perpX = -dirY, perpY = dirX; // "abajo" del hocico
  const sbX = p.headX + 9, sbY = p.headY + 3.5;
  const tipX = sbX + dirX * 28, tipY = sbY + dirY * 28;
  const sn = (u: number, v: number): [number, number] => [tipX + dirX * u + perpX * v, tipY + dirY * u + perpY * v];

  // --- Mandíbula, interior de la boca y lengua (solo con la boca abierta)
  if (p.mouthOpen > 0.03) {
    const ja = sa + 0.05 + p.mouthOpen * 0.6;
    const jdX = Math.cos(ja), jdY = Math.sin(ja);
    const jpX = -jdY, jpY = jdX;
    const hX = sbX - dirX * 2 + perpX * 2, hY = sbY - dirY * 2 + perpY * 2;
    const jtX = hX + jdX * 23, jtY = hY + jdY * 23;
    group(
      ctx,
      [{
        path: (c) => {
          c.moveTo(hX, hY);
          c.lineTo(tipX - dirX * 2 + perpX * 3, tipY - dirY * 2 + perpY * 3);
          c.lineTo(jtX, jtY);
          c.closePath();
        },
        fill: pal.mouth,
      }],
      O,
    );
    group(ctx, [{ path: (c) => capsule(c, hX, hY, 5.5, jtX, jtY, 3.2), fill: pal.points ?? pal.fur }], O);
    if (p.tongue > 0.05) {
      const t = p.tongue;
      const t0x = hX + jdX * 12 - jpX * 2.5, t0y = hY + jdY * 12 - jpY * 2.5;
      const t1x = hX + jdX * (22 + 4 * t) + jpX * (4 * t - 1.5), t1y = hY + jdY * (22 + 4 * t) + jpY * (4 * t - 1.5);
      group(ctx, [{ path: (c) => capsule(c, t0x, t0y, 3.2, t1x, t1y, 3.4), fill: pal.tongue }], O);
    }
  }

  // --- Silueta principal: cuerpo, patas cercanas, cuello, cabeza y hocico
  const chestR = 17.5 + ex.breath * 0.7;
  const neckAx = p.chestX + 4, neckAy = p.chestY - 7;
  const neckBx = p.headX - 3, neckBy = p.headY + 5;
  const main: Part[] = [
    { path: (c) => capsule(c, p.rumpX, p.rumpY, 15, p.chestX, p.chestY, chestR), fill: pal.fur },
  ];
  if (p.haunch > 0.01) {
    const hr = 8 + 6.5 * p.haunch;
    main.push({ path: (c) => capsule(c, p.rumpX + 6, p.rumpY + 2, hr, p.rumpX + 6, p.rumpY + 2, hr), fill: pal.fur });
  }
  if (p.scruff > 0.02) {
    // Pellejo de la nuca estirado hacia la mano que lo sostiene.
    const bx = p.chestX - 12, by = p.chestY - 11;
    main.push({ path: (c) => capsule(c, bx, by, 9, bx + 3 * p.scruff, by - 12 * p.scruff, 3.6), fill: pal.fur });
  }
  main.push(
    ...leg(p.rumpX + 2, p.rumpY + 9, p.rfx, p.rfy, pal.points ?? pal.fur),
    ...leg(p.chestX - 2, p.chestY + 9, p.ffx, p.ffy, pal.points ?? pal.fur),
    { path: (c) => capsule(c, neckAx, neckAy, 12.5, neckBx, neckBy, 11), fill: pal.fur },
    { path: (c) => capsule(c, p.headX, p.headY, 16.5, p.headX, p.headY, 16.5), fill: pal.fur },
    { path: (c) => capsule(c, sbX, sbY, 10, tipX, tipY, 6.3), fill: pal.points ?? pal.fur },
  );
  group(ctx, main, O);

  // --- Manchas (arlequín), solo dentro del cuerpo
  if (pal.spots) {
    ctx.save();
    ctx.beginPath();
    capsule(ctx, p.rumpX, p.rumpY, 15, p.chestX, p.chestY, chestR);
    ctx.clip();
    ctx.fillStyle = pal.spots;
    const spots: [number, number, number][] = [[0.12, -6, 5], [0.3, 4, 6.5], [0.52, -9, 4], [0.66, 6, 5], [0.84, -3, 4.5]];
    for (const [t, off, r] of spots) {
      ctx.beginPath();
      ctx.ellipse(p.rumpX + (p.chestX - p.rumpX) * t, p.rumpY + (p.chestY - p.rumpY) * t + off, r * 1.3, r, 0.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // --- Líneas interiores: hombro y muslo, para que las patas no se pierdan en el cuerpo
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = O;
  ctx.beginPath();
  ctx.arc(p.chestX - 2, p.chestY + 9, 6.6, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  ctx.beginPath();
  if (p.haunch > 0.3) {
    ctx.arc(p.rumpX + 6, p.rumpY + 2, 8 + 6.5 * p.haunch - 1, Math.PI * 1.2, Math.PI * 2.15);
  } else {
    ctx.arc(p.rumpX + 2, p.rumpY + 9, 6.6, Math.PI * 1.05, Math.PI * 1.95);
  }
  ctx.stroke();
  ctx.restore();

  // --- Collar con chapita
  {
    const nx = neckBx - neckAx, ny = neckBy - neckAy;
    const nl = Math.hypot(nx, ny) || 1;
    const ux = nx / nl, uy = ny / nl;
    const mx = -uy, my = ux;
    const t = 0.3;
    const cx = neckAx + nx * t, cy = neckAy + ny * t;
    const hw = 12.5 + (11 - 12.5) * t + 0.6;
    // El extremo "de abajo/adelante" es el que tiene y mayor.
    const s = my >= 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(cx - mx * hw, cy - my * hw);
    ctx.lineTo(cx + mx * hw, cy + my * hw);
    ctx.lineWidth = 5.4 + OUTLINE_W * 1.6;
    ctx.strokeStyle = O;
    ctx.stroke();
    ctx.lineWidth = 5.4;
    ctx.strokeStyle = pal.collar;
    ctx.stroke();
    const tx = cx + mx * hw * s * 0.72 - ux * 0.5, ty = cy + my * hw * s * 0.72 + 4.5;
    ctx.beginPath();
    ctx.arc(tx, ty, 3.3, 0, TAU);
    ctx.lineWidth = OUTLINE_W * 1.5;
    ctx.strokeStyle = O;
    ctx.stroke();
    ctx.fillStyle = pal.tag;
    ctx.fill();
  }

  // --- Bufanda (invierno): tapa el collar y le cuelga una punta
  if (ex.outfit === 'scarf') {
    const t = 0.3;
    const cx = neckAx + (neckBx - neckAx) * t, cy = neckAy + (neckBy - neckAy) * t;
    drawScarfSide(ctx, cx, cy, O);
  }

  // --- Oreja
  {
    const rx = p.headX - 9, ry = p.headY - 8;
    const ea = Math.PI / 2 + p.earAng;
    const ex2 = rx + Math.cos(ea) * 23, ey2 = ry + Math.sin(ea) * 23;
    group(ctx, [{ path: (c) => capsule(c, rx, ry, 5.5, ex2, ey2, 9), fill: pal.furDark }], O);
  }

  // --- Ojo
  {
    const ex0 = p.headX + 7.5, ey0 = p.headY - 5;
    ctx.lineWidth = 2;
    ctx.strokeStyle = pal.eye;
    if (p.eyeHappy > 0.5) {
      ctx.beginPath();
      ctx.arc(ex0, ey0 + 2.5, 4, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    } else if (p.eyeOpen < 0.22) {
      ctx.beginPath();
      ctx.arc(ex0, ey0 - 2.5, 4, Math.PI * 0.14, Math.PI * 0.86);
      ctx.stroke();
    } else {
      const open = Math.min(p.eyeOpen, 1.3);
      ctx.beginPath();
      ctx.ellipse(ex0, ey0, 3.4, 3.9 * open, 0, 0, TAU);
      ctx.fillStyle = pal.eye;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex0 + 1.1, ey0 - 1.4 * open, 1.25, 0, TAU);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
  }

  // --- "Cejas" de color (negro y fuego)
  if (pal.points) {
    ctx.beginPath();
    ctx.ellipse(p.headX + 6, p.headY - 13, 3.4, 2.3, -0.2, 0, TAU);
    ctx.fillStyle = pal.points;
    ctx.fill();
  }

  // --- Nariz
  {
    const [nx, ny] = sn(4.2, -1.6);
    ctx.beginPath();
    ctx.ellipse(nx, ny, 4.6, 3.9, sa, 0, TAU);
    ctx.fillStyle = pal.nose;
    ctx.fill();
  }

  // --- Boca cerrada: una sonrisa suave
  if (p.mouthOpen <= 0.03) {
    const [m0x, m0y] = sn(1.5, 3.2);
    const [m1x, m1y] = sn(-8, 5.4);
    const [m2x, m2y] = sn(-16, 2.6);
    ctx.beginPath();
    ctx.moveTo(m0x, m0y);
    ctx.quadraticCurveTo(m1x, m1y, m2x, m2y);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = O;
    ctx.stroke();
  }

  // --- Gorro (Navidad o Halloween)
  if (ex.outfit === 'santa' || ex.outfit === 'witch') {
    drawHat(ctx, ex.outfit, p.headX - 1, p.headY - 13.5, -0.28, O);
  }
  if (ex.wear) {
    ctx.save();
    ctx.translate(p.headX - 1, p.headY - 13.5);
    ctx.rotate(-0.28);
    ex.wear(ctx, false);
    ctx.restore();
  }
}

export interface FrontView {
  outfit?: OutfitKind;
  wear?: DrawExtras['wear'];
  /** Tiempo en segundos: mueve patas y cola. */
  t: number;
  eyeOpen: number;
  /** 0 = estirado (colgando o cayendo), 1 = sentado en el suelo. */
  sit: number;
  /** 0..1: pellejo de la nuca estirado hacia la mano. */
  scruff: number;
  /** 0..1: orejas levantadas por el aire al caer. */
  earLift: number;
}

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Distancia desde la nuca hasta el punto más bajo del perro de frente, según cuán sentado está. */
export function frontHeight(sit: number): number {
  return mix(143, 107, sit);
}

/**
 * El perro visto de frente: colgando del pellejo, cayendo o sentado.
 * El origen es la nuca; el cuerpo va hacia abajo (+y).
 */
export function drawDogFront(ctx: Ctx, v: FrontView, pal: Palette = DACHSHUND): void {
  const O = pal.outline;
  const k = v.sit;
  ctx.lineCap = 'round';
  const loose = 1 - k;
  const kick = Math.sin(v.t * 7) * 2.5 * loose;
  const tailWag = Math.sin(v.t * (5 + 7 * k)) * (9 - 3 * k);
  const bodyEnd = mix(114, 84, k);
  const bodyR = mix(17.5, 22, k);

  // Cola: cuelga entre las patas o asoma hacia un lado al sentarse.
  group(
    ctx,
    [{
      path: (c) => capsule(c, mix(0, 16, k), mix(122, 96, k), 4.2, mix(tailWag, 37, k), mix(146, 88 + tailWag * 0.6, k), 2),
      fill: pal.fur,
    }],
    O,
  );

  // Patas traseras: colgando, o abiertas hacia adelante al sentarse.
  const hind = (side: number, d: number): Part[] => {
    const fx = side * mix(13, 27, k) + d, fy = mix(134, 99, k);
    return [
      { path: (c) => capsule(c, side * mix(10, 15, k), mix(112, 90, k), mix(7.5, 10, k), fx, fy, mix(5.6, 6.5, k)), fill: pal.furDark },
      { path: (c) => capsule(c, fx, fy + 2, mix(6, 6.8, k), fx, fy + 3, mix(6, 6.8, k)), fill: pal.furDark },
    ];
  };
  group(ctx, [...hind(-1, kick), ...hind(1, -kick)], O);

  // Pellejo, cuerpo y cabeza como una sola silueta.
  const main: Part[] = [
    { path: (c) => capsule(c, 0, 62, 16.5, 0, bodyEnd, bodyR), fill: pal.fur },
    { path: (c) => capsule(c, 0, 31, 22.5, 0, 31, 22.5), fill: pal.fur },
  ];
  if (v.scruff > 0.02) {
    main.unshift({ path: (c) => capsule(c, 0, 14 - 12 * v.scruff, 3.8, 0, 14, 9), fill: pal.fur });
  }
  group(ctx, main, O);

  // Panza más clara.
  ctx.beginPath();
  capsule(ctx, 0, 74, 8.5, 0, mix(112, 90, k), mix(10.5, 13, k));
  ctx.fillStyle = pal.furLight;
  ctx.fill();

  // Patas delanteras: flojas sobre el pecho, o apoyadas al medio al sentarse.
  const front = (side: number, d: number): Part[] => {
    const fx = side * mix(15, 8, k) + d, fy = mix(88, 97, k);
    return [
      { path: (c) => capsule(c, side * mix(13, 9, k), 66, 6.5, fx, fy, 5.4), fill: pal.points ?? pal.fur },
      { path: (c) => capsule(c, fx, fy + 2, 5.8, fx, fy + 3, 5.8), fill: pal.points ?? pal.fur },
    ];
  };
  group(ctx, front(-1, -kick), O);
  group(ctx, front(1, kick), O);

  // Collar con chapita.
  ctx.beginPath();
  ctx.moveTo(-14, 53);
  ctx.quadraticCurveTo(0, 58, 14, 53);
  ctx.lineWidth = 5.4 + OUTLINE_W * 1.6;
  ctx.strokeStyle = O;
  ctx.stroke();
  ctx.lineWidth = 5.4;
  ctx.strokeStyle = pal.collar;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 60.5, 3.4, 0, TAU);
  ctx.lineWidth = OUTLINE_W * 1.5;
  ctx.strokeStyle = O;
  ctx.stroke();
  ctx.fillStyle = pal.tag;
  ctx.fill();
  if (v.outfit === 'scarf') drawScarfFront(ctx, O);

  // Orejas largas a los lados; al caer se levantan con el aire.
  for (const side of [-1, 1]) {
    const tx = side * mix(29, 40, v.earLift), ty = mix(49, 6, v.earLift);
    group(ctx, [{ path: (c) => capsule(c, side * 20, 19, 5.5, tx, ty, 9.5), fill: pal.furDark }], O);
  }
  if (v.outfit === 'santa' || v.outfit === 'witch') drawHat(ctx, v.outfit, 0, 12, -0.12, O, 0.95);

  // Hocico, nariz y boca.
  ctx.beginPath();
  ctx.ellipse(0, 39, 12, 9, 0, 0, TAU);
  ctx.fillStyle = pal.furLight;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = O;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 35, 5.4, 4, 0, 0, TAU);
  ctx.fillStyle = pal.nose;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-5, 42.5);
  ctx.quadraticCurveTo(-2.2, 45.5, 0, 42);
  ctx.quadraticCurveTo(2.2, 45.5, 5, 42.5);
  ctx.stroke();

  // Ojos.
  for (const side of [-1, 1]) {
    const ex = side * 9.5, ey = 26;
    if (v.eyeOpen < 0.22) {
      ctx.beginPath();
      ctx.arc(ex, ey - 2.5, 4, Math.PI * 0.14, Math.PI * 0.86);
      ctx.lineWidth = 2;
      ctx.strokeStyle = pal.eye;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(ex, ey, 3.6, 4.2, 0, 0, TAU);
      ctx.fillStyle = pal.eye;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + 1.1, ey - 1.5, 1.3, 0, TAU);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
  }
  if (v.wear) {
    ctx.save();
    ctx.translate(0, 26);
    v.wear(ctx, true);
    ctx.restore();
  }
}

// ------------------------------------------------------------- disfraces

/**
 * Gorro con el ala centrada en (x, y), inclinado `tilt` radianes.
 * Navidad: rojo con borde blanco y pompón. Halloween: sombrero de bruja.
 */
export function drawHat(ctx: Ctx, kind: 'santa' | 'witch', x: number, y: number, tilt: number, O: string, size = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(size, size);
  ctx.lineJoin = 'round';
  ctx.lineWidth = OUTLINE_W * 1.6;
  ctx.strokeStyle = O;
  if (kind === 'santa') {
    // Cono que cae hacia atrás.
    ctx.beginPath();
    ctx.moveTo(-15, 0);
    ctx.quadraticCurveTo(-12, -22, -2, -30);
    ctx.quadraticCurveTo(-18, -30, -30, -18);
    ctx.quadraticCurveTo(-4, -26, 15, 0);
    ctx.closePath();
    ctx.moveTo(-15, 0);
    ctx.bezierCurveTo(-14, -20, 2, -34, 10, -30);
    ctx.quadraticCurveTo(14, -14, 15, 0);
    ctx.closePath();
    ctx.fillStyle = '#D6322C';
    ctx.stroke();
    ctx.fill();
    // Punta caída con pompón.
    ctx.beginPath();
    ctx.moveTo(4, -31);
    ctx.quadraticCurveTo(-14, -36, -24, -22);
    ctx.lineWidth = 9 + OUTLINE_W * 1.6;
    ctx.stroke();
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#D6322C';
    ctx.stroke();
    ctx.lineWidth = OUTLINE_W * 1.6;
    ctx.strokeStyle = O;
    ctx.beginPath();
    ctx.arc(-25, -20, 5.5, 0, TAU);
    ctx.fillStyle = '#FFFFFF';
    ctx.stroke();
    ctx.fill();
    // Borde de piel.
    ctx.beginPath();
    capsule(ctx, -17, 0, 5, 17, 0, 5);
    ctx.stroke();
    ctx.fill();
  } else {
    // Ala.
    ctx.beginPath();
    ctx.ellipse(0, 1, 25, 5.5, 0, 0, TAU);
    ctx.fillStyle = '#3B2A55';
    ctx.stroke();
    ctx.fill();
    // Copa con la punta doblada.
    ctx.beginPath();
    ctx.moveTo(-12, 0);
    ctx.lineTo(-5, -26);
    ctx.quadraticCurveTo(-4, -36, -14, -40);
    ctx.quadraticCurveTo(0, -38, 2, -27);
    ctx.lineTo(12, 0);
    ctx.closePath();
    ctx.fillStyle = '#4B3670';
    ctx.stroke();
    ctx.fill();
    // Cinta.
    ctx.beginPath();
    ctx.moveTo(-11, -4);
    ctx.lineTo(11, -4);
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#F28C28';
    ctx.stroke();
  }
  ctx.restore();
}

const SCARF = '#D93A3A';
const SCARF_STRIPE = '#FFF4DC';

function scarfStroke(ctx: Ctx, O: string, path: () => void, width: number): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  path();
  ctx.lineWidth = width + OUTLINE_W * 1.6;
  ctx.strokeStyle = O;
  ctx.stroke();
  ctx.lineWidth = width;
  ctx.strokeStyle = SCARF;
  ctx.stroke();
  ctx.setLineDash([3, 5]);
  ctx.lineWidth = width * 0.75;
  ctx.strokeStyle = SCARF_STRIPE;
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Bufanda de lado: vuelta al cuello y una punta que cuelga por el pecho. */
function drawScarfSide(ctx: Ctx, cx: number, cy: number, O: string): void {
  scarfStroke(ctx, O, () => {
    ctx.moveTo(cx + 8, cy + 6);
    ctx.quadraticCurveTo(cx + 12, cy + 18, cx + 9, cy + 27);
  }, 6.5);
  scarfStroke(ctx, O, () => {
    ctx.moveTo(cx - 11, cy - 9);
    ctx.quadraticCurveTo(cx, cy + 2, cx + 12, cy + 9);
  }, 9);
}

/** Bufanda de frente. */
function drawScarfFront(ctx: Ctx, O: string): void {
  scarfStroke(ctx, O, () => {
    ctx.moveTo(8, 56);
    ctx.quadraticCurveTo(13, 68, 10, 80);
  }, 7);
  scarfStroke(ctx, O, () => {
    ctx.moveTo(-15, 52);
    ctx.quadraticCurveTo(0, 60, 15, 52);
  }, 9);
}
