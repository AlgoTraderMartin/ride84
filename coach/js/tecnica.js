// =============================================================================
// tecnica.js - Animaciones de tecnica por ejercicio. Son dibujos animados hechos
// con SVG dentro de la app (no archivos de video): no pesan, se ven nitidos y
// funcionan sin internet en el gimnasio.
//
// Cada ejercicio define su escena (figura + maquina), las fases de una
// repeticion con su respiracion, los musculos que trabajan y las indicaciones.
// En toda escena p va de 0 a 1 segun lo que declaren sus fases, y `esfuerzo`
// (0 a 1) dice cuanto resaltar los musculos.
// Para sumar otro ejercicio: una entrada mas en TECNICAS con su id.
// =============================================================================
const NS = 'http://www.w3.org/2000/svg';
const C = { piel: '#e2e8f0', ropa: '#64748b', maq: '#334155', maq2: '#475569', musc: '#10b981', carga: '#f59e0b', piso: '#1e293b', guia: '#475569', texto: '#94a3b8' };
const BRAZO = 34;      // hombro a codo
const ANTE = 32;       // codo a mano
const MUSLO = 58;
const PIERNA = 56;
const TORSO = 66;

function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k of Object.keys(attrs || {})) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
const lerp = (a, b, t) => a + (b - a) * t;
const suave = (x) => x * x * (3 - 2 * x);
const pt = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
const P = (x, y) => ({ x, y });

// Articulacion del medio (rodilla o codo) entre dos puntos. `hacia` elige de que lado dobla.
function medio(A, B, l1, l2, hacia) {
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const d = Math.max(Math.abs(l1 - l2) + 0.5, Math.min(Math.hypot(dx, dy), l1 + l2 - 0.5));
  const a = Math.atan2(dy, dx);
  const b = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const c1 = P(A.x + l1 * Math.cos(a + b), A.y + l1 * Math.sin(a + b));
  const c2 = P(A.x + l1 * Math.cos(a - b), A.y + l1 * Math.sin(a - b));
  if (hacia === 'abajo') return c1.y > c2.y ? c1 : c2;
  if (hacia === 'arriba') return c1.y < c2.y ? c1 : c2;
  if (hacia === 'atras') return c1.x < c2.x ? c1 : c2;
  return c1.x > c2.x ? c1 : c2;      // 'adelante'
}

// ------------------------------------------------------------------ dibujo
function linea(g, a, b, color, ancho, extra) {
  return el('line', Object.assign({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: color, 'stroke-width': ancho, 'stroke-linecap': 'round' }, extra || {}), g);
}
const piso = (g, y = 240) => linea(g, P(30, y), P(300, y), C.piso, 4);
const cabeza = (g, c) => el('circle', { cx: c.x, cy: c.y, r: 11, fill: C.piel }, g);
const nudo = (g, c) => el('circle', { cx: c.x, cy: c.y, r: 4.5, fill: '#0f172a', stroke: C.piel, 'stroke-width': 2 }, g);
const musculo = (g, x, y, rx, ry, e, giro) => el('ellipse', { cx: x, cy: y, rx, ry, fill: C.musc, opacity: 0.22 + 0.63 * e, transform: giro ? `rotate(${giro} ${x} ${y})` : '' }, g);
const disco = (g, c, r = 15) => {
  el('circle', { cx: c.x, cy: c.y, r, fill: '#0f172a', stroke: C.carga, 'stroke-width': 4 }, g);
  el('circle', { cx: c.x, cy: c.y, r: 3.5, fill: C.carga }, g);
};
const cable = (g, a, b) => linea(g, a, b, '#94a3b8', 1.6);
function nota(g, x, y, texto) {
  const t = el('text', { x, y, fill: C.texto, 'font-size': 11, 'font-family': 'JetBrains Mono, monospace', 'font-weight': 700 }, g);
  t.textContent = texto;
}
// Torre de pesas que sube con p (0 abajo, 1 arriba)
function pesas(g, x, p) {
  linea(g, P(x, 16), P(x, 238), C.maq, 5);
  const y = lerp(190, 142, p);
  el('rect', { x: x - 13, y, width: 26, height: 44, rx: 3, fill: '#0f172a', stroke: C.carga, 'stroke-width': 3 }, g);
  for (const k of [11, 22, 33]) linea(g, P(x - 10, y + k), P(x + 10, y + k), C.carga, 1.5);
}
function torso(g, S, H) { linea(g, S, H, C.ropa, 17); }
function pierna(g, H, K, A, eMuslo, eGluteo) {
  if (eGluteo !== null && eGluteo !== undefined) musculo(g, H.x - 2, H.y + 1, 15, 13, eGluteo);
  linea(g, H, K, C.piel, 16);
  if (eMuslo !== null && eMuslo !== undefined) linea(g, H, K, C.musc, 9, { opacity: 0.3 + 0.7 * eMuslo });
  linea(g, K, A, C.piel, 12);
  nudo(g, K);
}
function brazo(g, S, E, W, eSup, eAnte) {
  linea(g, S, E, C.piel, 10);
  if (eSup !== null && eSup !== undefined) linea(g, S, E, C.musc, 6, { opacity: 0.3 + 0.7 * eSup });
  linea(g, E, W, C.piel, 8);
  if (eAnte !== null && eAnte !== undefined) linea(g, E, W, C.musc, 4.5, { opacity: 0.3 + 0.7 * eAnte });
  nudo(g, E);
}
const pieEnPiso = (g, A) => linea(g, P(A.x - 8, 238), P(A.x + 24, 238), C.piel, 8);

// Figura de pie mirando a la derecha. inclin = inclinacion del torso (+ hacia adelante).
function dePie(inclin) {
  const A = P(160, 234);
  const K = P(162, 179);
  const H = P(160, 123);
  const S = P(H.x + TORSO * Math.sin(inclin), H.y - TORSO * Math.cos(inclin));
  return { A, K, H, S, cab: P(S.x + 4 + 10 * Math.sin(inclin), S.y - 17) };
}
function dibujarDePie(g, f, extra) {
  piso(g);
  pieEnPiso(g, f.A);
  pierna(g, f.H, f.K, f.A, null, null);
  torso(g, f.S, f.H);
  if (extra) extra();
  cabeza(g, f.cab);
}

// ------------------------------------------------------------------ fases
// [segundos, p inicial, p final, texto, respiracion, esfuerzo]
const fases = (lista) => lista.map((f) => ({ seg: f[0], de: f[1], a: f[2], texto: f[3], aire: f[4], esfuerzo: f[5] }));

// Baja primero y despues empuja (prensa, sentadilla, fondos). p = 1 extendido.
const BAJAR_Y_EMPUJAR = (abajo, arriba) => fases([
  [3.0, 1, 0, 'Baja en 3 segundos', 'INHALA', 0.55],
  [0.5, 0, 0, abajo, 'INHALA', 0.8],
  [1.6, 0, 1, 'Empuja', 'EXHALA', 1],
  [0.7, 1, 1, arriba, 'EXHALA', 0.25]
]);
// Hace fuerza primero y vuelve lento (jalones, remo, press, curls). p = 1 contraido.
const FUERZA_Y_VOLVER = (hacer, apretar, volver, descanso) => fases([
  [1.6, 0, 1, hacer, 'EXHALA', 1],
  [0.6, 1, 1, apretar, 'EXHALA', 0.85],
  [3.0, 1, 0, volver, 'INHALA', 0.5],
  [0.5, 0, 0, descanso, 'INHALA', 0.2]
]);
const SOSTENER = fases([
  [3.0, 0, 1, 'Sostén: respiración continua', 'INHALA', 0.9],
  [3.0, 1, 0, 'Cadera alineada, abdomen firme', 'EXHALA', 0.9]
]);

function momento(t, lista) {
  const ciclo = lista.reduce((s, f) => s + f.seg, 0);
  let resto = t % ciclo;
  for (const f of lista) {
    if (resto <= f.seg) return { p: lerp(f.de, f.a, suave(f.seg ? resto / f.seg : 1)), fase: f, avance: (t % ciclo) / ciclo };
    resto -= f.seg;
  }
  return { p: lista[0].de, fase: lista[0], avance: 0 };
}

// ------------------------------------------------------------------ escenas
function escenaPrensa(g, p, e) {
  const u = P(Math.SQRT1_2, -Math.SQRT1_2);          // el carro corre a 45 grados
  const n = P(Math.SQRT1_2, Math.SQRT1_2);           // direccion de la plataforma
  const H = P(122, 192);
  const d = lerp(80.6, 107, p);
  const A = P(H.x + d * u.x, H.y + d * u.y);
  const K = medio(H, A, MUSLO, PIERNA, 'arriba');
  const S = P(H.x - 70 * Math.cos(0.61), H.y - 70 * Math.sin(0.61));
  const Q = P(A.x + 5 * u.x, A.y + 5 * u.y);
  linea(g, P(132, 236), P(262, 106), C.maq, 5);
  linea(g, P(158, 240), P(288, 110), C.maq, 5);
  piso(g);
  linea(g, P(S.x - 18, S.y - 4), P(H.x - 8, H.y + 14), C.maq2, 11);
  linea(g, P(H.x - 12, H.y + 15), P(H.x + 26, H.y + 15), C.maq2, 9);
  linea(g, P(Q.x - 32 * n.x, Q.y - 32 * n.y), P(Q.x + 32 * n.x, Q.y + 32 * n.y), C.maq2, 8);
  disco(g, P(Q.x + 26 * u.x + 12 * n.x, Q.y + 26 * u.y + 12 * n.y), 19);
  torso(g, S, H);
  pierna(g, H, K, A, e, e);
  linea(g, P(A.x + 7 * n.x, A.y + 7 * n.y), P(A.x - 15 * n.x, A.y - 15 * n.y), C.piel, 8);
  brazo(g, S, P(S.x + 22, S.y + 30), P(H.x - 4, H.y + 6), null, null);
  cabeza(g, P(S.x - 13, S.y - 14));
  const ang = Math.round(Math.acos(Math.max(-1, Math.min(1, ((H.x - K.x) * (A.x - K.x) + (H.y - K.y) * (A.y - K.y)) / (MUSLO * Math.hypot(A.x - K.x, A.y - K.y))))) * 180 / Math.PI);
  nota(g, K.x - 44, K.y - 12, 'rodilla ' + ang + '°');
}

function escenaSentadilla(g, p, e) {
  const A = P(168, 222);
  const H = pt(P(132, 170), P(164, 109), p);
  const K = medio(H, A, MUSLO, PIERNA, 'adelante');
  const inclin = lerp(0.66, 0.1, p);
  const S = P(H.x + TORSO * Math.sin(inclin), H.y - TORSO * Math.cos(inclin));
  const barra = P(S.x - 5, S.y - 1);
  piso(g, 232);
  linea(g, P(A.x - 9, 226), P(A.x + 24, 226), C.piel, 8);
  torso(g, S, H);
  pierna(g, H, K, A, e, e);
  disco(g, barra, 17);
  brazo(g, S, P(S.x + 9, S.y + 17), P(barra.x + 6, barra.y + 5), null, null);
  cabeza(g, P(S.x + 15 * Math.sin(inclin * 0.5) + 3, S.y - 16 * Math.cos(inclin * 0.5)));
  linea(g, P(A.x + 24, 226), P(A.x + 24, 150), C.guia, 1.5, { 'stroke-dasharray': '4 5' });
  nota(g, 46, 56, 'profundidad ' + Math.round((1 - p) * 100) + ' %');
}

function escenaJalon(g, p, e) {                       // Lat pulldown, sentado
  const H = P(150, 192);
  const K = P(200, 190);
  const A = P(202, 236);
  const S = P(H.x - TORSO * Math.sin(0.12), H.y - TORSO * Math.cos(0.12));
  const W = pt(P(152, 64), P(160, 116), p);
  const E = medio(S, W, BRAZO, ANTE, 'abajo');
  piso(g);
  linea(g, P(112, 14), P(250, 14), C.maq, 5);
  pesas(g, 250, p);
  linea(g, P(130, 207), P(174, 207), C.maq2, 9);                       // asiento
  linea(g, P(150, 207), P(150, 238), C.maq, 5);
  linea(g, P(186, 174), P(212, 174), C.maq2, 9);                       // rodillera
  cable(g, W, P(156, 14));
  pieEnPiso(g, A);
  pierna(g, H, K, A, null, null);
  torso(g, S, H);
  musculo(g, (S.x + H.x) / 2 - 10, (S.y + H.y) / 2 - 4, 9, 27, e, -6); // dorsal
  brazo(g, S, E, W, e, null);
  linea(g, P(W.x - 9, W.y), P(W.x + 9, W.y), C.maq2, 5);               // barra
  cabeza(g, P(S.x + 1, S.y - 17));
}

function escenaRemo(g, p, e) {                         // Seated cable row
  const H = P(118, 198);
  const K = P(170, 184);
  const A = P(208, 206);
  const inclin = lerp(0.12, -0.08, p);
  const S = P(H.x + TORSO * Math.sin(inclin), H.y - TORSO * Math.cos(inclin));
  const W = pt(P(186, 150), P(140, 156), p);
  const E = medio(S, W, BRAZO, ANTE, 'atras');
  piso(g);
  pesas(g, 270, p);
  linea(g, P(92, 213), P(190, 213), C.maq2, 9);                        // banco
  linea(g, P(110, 213), P(110, 238), C.maq, 5);
  linea(g, P(220, 186), P(220, 232), C.maq2, 8);                       // apoyapies
  cable(g, W, P(258, 152));
  pierna(g, H, K, A, null, null);
  linea(g, P(A.x + 2, A.y - 14), P(A.x + 6, A.y + 10), C.piel, 8);     // pie contra la placa
  torso(g, S, H);
  musculo(g, (S.x + H.x) / 2 - 9, (S.y + H.y) / 2 - 8, 9, 25, e);      // espalda media
  brazo(g, S, E, W, e, null);
  linea(g, P(W.x, W.y - 8), P(W.x, W.y + 8), C.maq2, 5);               // agarre
  cabeza(g, P(S.x + 3, S.y - 17));
}

function escenaPressHombro(g, p, e) {                  // maquina convergente
  const H = P(140, 198);
  const K = P(190, 196);
  const A = P(192, 236);
  const S = P(140, 132);
  const W = pt(P(160, 126), P(152, 68), p);
  const E = medio(S, W, BRAZO, ANTE, 'abajo');
  piso(g);
  linea(g, P(126, 118), P(126, 204), C.maq2, 10);                      // respaldo
  linea(g, P(122, 212), P(170, 212), C.maq2, 9);                       // asiento
  linea(g, P(126, 212), P(126, 238), C.maq, 5);
  linea(g, P(98, 92), W, C.maq, 5);                                    // brazo de la maquina
  disco(g, P(98, 92), 13);
  pieEnPiso(g, A);
  pierna(g, H, K, A, null, null);
  torso(g, S, H);
  brazo(g, S, E, W, e, null);
  musculo(g, S.x + 2, S.y + 1, 10, 9, e);                              // deltoides
  linea(g, P(W.x - 8, W.y), P(W.x + 8, W.y), C.maq2, 5);
  cabeza(g, P(S.x + 3, S.y - 17));
}

// Press de pecho sentado: de perfil, el codo pasa de atras del torso a adelante
// (visto de costado el brazo se acorta al cruzar el hombro).
function escenaPressPecho(g, p, e) {
  const H = P(140, 198);
  const K = P(190, 196);
  const A = P(192, 236);
  const S = P(140, 132);
  const E = pt(P(112, 144), P(172, 136), p);
  const W = pt(P(146, 140), P(204, 134), p);
  piso(g);
  linea(g, P(126, 112), P(126, 204), C.maq2, 10);                      // respaldo vertical
  linea(g, P(122, 212), P(170, 212), C.maq2, 9);                       // asiento
  linea(g, P(126, 212), P(126, 238), C.maq, 5);
  linea(g, P(96, 66), W, C.maq, 5);                                    // brazo de la maquina
  disco(g, P(96, 66), 13);
  pieEnPiso(g, A);
  pierna(g, H, K, A, null, null);
  torso(g, S, H);
  musculo(g, S.x + 8, S.y + 13, 8, 12, e);                             // pectoral
  brazo(g, S, E, W, e, null);
  musculo(g, S.x + 3, S.y + 1, 7, 7, e * 0.7);                         // deltoides anterior
  linea(g, P(W.x, W.y - 9), P(W.x, W.y + 9), C.maq2, 5);               // agarre vertical
  cabeza(g, P(S.x + 3, S.y - 17));
}

// Press inclinado iso-lateral (Hammer Strength): respaldo reclinado, empuje hacia arriba y adelante.
function escenaPressInclinado(g, p, e) {
  const ang = 0.55;                                                    // reclinado ~32 grados
  const H = P(152, 200);
  const up = P(-Math.sin(ang), -Math.cos(ang));                        // a lo largo del torso, hacia arriba
  const fw = P(0.76, -0.65);                                           // direccion del empuje
  const S = P(H.x + TORSO * up.x, H.y + TORSO * up.y);
  const L = (a, b) => P(S.x + a * fw.x + b * up.x, S.y + a * fw.y + b * up.y);
  const K = P(202, 196);
  const A = P(206, 236);
  const E = pt(L(-28, -10), L(32, -3), p);
  const W = pt(L(6, -9), L(64, -3), p);
  piso(g);
  linea(g, P(H.x - 14 * Math.cos(ang), H.y + 4), P(S.x + 16 * up.x - 12 * Math.cos(ang), S.y + 16 * up.y + 6), C.maq2, 10); // respaldo
  linea(g, P(132, 214), P(182, 214), C.maq2, 9);                       // asiento
  linea(g, P(140, 214), P(140, 238), C.maq, 5);
  const horn = P(W.x + 20, W.y + 22);
  linea(g, W, horn, C.maq, 5);                                         // palanca con la carga
  disco(g, horn, 13);
  pieEnPiso(g, A);
  pierna(g, H, K, A, null, null);
  torso(g, S, H);
  musculo(g, S.x + 9 * fw.x - 8 * up.x, S.y + 9 * fw.y - 8 * up.y, 8, 11, e, -32); // pectoral superior
  brazo(g, S, E, W, e, null);
  musculo(g, S.x + 2, S.y + 1, 7, 7, e * 0.8);                         // deltoides anterior
  linea(g, P(W.x - 7 * up.x, W.y - 7 * up.y), P(W.x + 7 * up.x, W.y + 7 * up.y), C.maq2, 5); // agarre
  cabeza(g, P(S.x + 16 * up.x + 3, S.y + 16 * up.y));
}

// Elevacion de rodillas en paralelas (captain's chair): espalda en el respaldo, antebrazos en los apoyos.
function escenaElevacionRodillas(g, p, e) {
  const S = P(140, 62);
  const H = P(140, 128);
  const E = P(141, 96);
  const W = P(173, 96);
  const th = lerp(88, 2, p) * Math.PI / 180;                           // muslo: colgando -> horizontal
  const K = P(H.x + MUSLO * Math.cos(th), H.y + MUSLO * Math.sin(th));
  const ph = lerp(91, 98, p) * Math.PI / 180;                          // la pierna cuelga de la rodilla
  const A = P(K.x + PIERNA * Math.cos(ph), K.y + PIERNA * Math.sin(ph));
  piso(g, 250);
  linea(g, P(118, 40), P(118, 248), C.maq, 6);                         // poste
  linea(g, P(126, 50), P(126, 150), C.maq2, 10);                       // respaldo
  linea(g, P(124, 103), P(186, 103), C.maq2, 9);                       // apoyo de antebrazos
  linea(g, P(186, 103), P(186, 248), C.maq, 5);
  pierna(g, H, K, A, null, null);
  torso(g, S, H);
  musculo(g, H.x + 7, H.y - 22, 6, 17, e);                             // abdomen
  musculo(g, H.x + 6, H.y + 4, 6, 7, e * 0.8);                         // flexores de cadera
  brazo(g, S, E, W, null, null);
  cabeza(g, P(S.x + 3, S.y - 17));
}

// Pallof press: de pie y de costado a la polea (la torre se ve detras); empuja al frente y aguanta sin girar.
function escenaPallof(g, p, e) {
  const f = dePie(0);
  const E = pt(P(140, 74), P(194, 62), p);
  const W = pt(P(170, 74), P(224, 62), p);
  pesas(g, 52, 0.15);
  cable(g, P(58, 66), W);                                              // la polea tira hacia el costado
  nota(g, 66, 30, 'POLEA AL LADO');
  dibujarDePie(g, f, () => {
    musculo(g, f.H.x + 6, f.H.y - 24, 7, 20, e);                       // abdomen y oblicuos
    brazo(g, f.S, E, W, null, null);
    linea(g, P(W.x, W.y - 7), P(W.x, W.y + 7), C.maq2, 5);             // agarre
  });
}

function escenaLaterales(g, p, e) {                    // de frente
  const fi = lerp(0.14, 1.5, p);
  piso(g);
  for (const lado of [-1, 1]) {
    linea(g, P(165 + lado * 9, 134), P(165 + lado * 11, 234), C.piel, 13);
    linea(g, P(165 + lado * 6, 238), P(165 + lado * 24, 238), C.piel, 8);
  }
  linea(g, P(165, 62), P(165, 132), C.ropa, 34);
  linea(g, P(100, 66), P(230, 66), C.guia, 1.5, { 'stroke-dasharray': '4 5' });
  for (const lado of [-1, 1]) {
    const S = P(165 + lado * 22, 66);
    const E = P(S.x + lado * 33 * Math.sin(fi), S.y + 33 * Math.cos(fi));
    const W = P(E.x + lado * 30 * Math.sin(fi - 0.12), E.y + 30 * Math.cos(fi - 0.12));
    brazo(g, S, E, W, null, null);
    musculo(g, S.x + lado * 2, S.y + 2, 10, 9, e);                     // deltoides lateral
    const n = P(Math.cos(fi), -lado * Math.sin(fi));
    linea(g, P(W.x - 9 * n.x, W.y - 9 * n.y), P(W.x + 9 * n.x, W.y + 9 * n.y), C.carga, 7);
  }
  cabeza(g, P(165, 42));
  nota(g, 236, 62, 'hombro');
}

function escenaTriceps(g, p, e) {                      // pushdown en polea alta
  const f = dePie(0.14);
  const E = P(172, 93);
  const ang = lerp(-0.55, 1.35, p);
  const W = P(E.x + ANTE * Math.cos(ang), E.y + ANTE * Math.sin(ang));
  linea(g, P(200, 14), P(262, 14), C.maq, 5);
  pesas(g, 262, p);
  cable(g, W, P(214, 14));
  dibujarDePie(g, f, () => {
    brazo(g, f.S, E, W, e, null);
    linea(g, P(W.x - 9, W.y), P(W.x + 9, W.y), C.maq2, 5);
  });
  nota(g, 40, 96, 'codo quieto');
  linea(g, P(112, 93), P(160, 93), C.guia, 1.5, { 'stroke-dasharray': '4 5' });
}

function escenaCurl(g, p, e, martillo) {               // curl de pie: barra Z o martillo
  const f = dePie(0.03);
  const E = P(164, 92);
  const ang = lerp(1.4, -1.15, p);
  const W = P(E.x + ANTE * Math.cos(ang), E.y + ANTE * Math.sin(ang));
  dibujarDePie(g, f, () => {
    brazo(g, f.S, E, W, e, martillo ? e : null);
    if (martillo) {
      const n = P(-Math.sin(ang), Math.cos(ang));
      linea(g, P(W.x - 11 * n.x, W.y - 11 * n.y), P(W.x + 11 * n.x, W.y + 11 * n.y), C.carga, 8);
    } else {
      disco(g, W, 13);
    }
  });
  nota(g, 40, 96, 'codo quieto');
  linea(g, P(112, 92), P(152, 92), C.guia, 1.5, { 'stroke-dasharray': '4 5' });
}

function escenaFondos(g, p, e) {                       // dips en paralelas
  const W = P(168, 126);
  const S = pt(P(160, 81), P(166, 62), p);
  const inclin = lerp(0.22, 0.1, p);
  const H = P(S.x - TORSO * Math.sin(inclin), S.y + TORSO * Math.cos(inclin));
  const K = P(H.x + 10, H.y + 50);
  const A = P(K.x - 40, K.y + 16);
  const E = medio(S, W, BRAZO, ANTE, 'atras');
  piso(g);
  linea(g, P(130, 130), P(206, 130), C.maq2, 7);
  linea(g, P(138, 130), P(138, 238), C.maq, 5);
  linea(g, P(198, 130), P(198, 238), C.maq, 5);
  pierna(g, H, K, A, null, null);
  torso(g, S, H);
  musculo(g, S.x + 9, S.y + 17, 9, 14, e, 12);                         // pecho
  brazo(g, S, E, W, e, null);
  cabeza(g, P(S.x + 7, S.y - 16));
  const codo = Math.round(Math.acos(Math.max(-1, Math.min(1, ((S.x - E.x) * (W.x - E.x) + (S.y - E.y) * (W.y - E.y)) / (BRAZO * ANTE)))) * 180 / Math.PI);
  nota(g, 40, 60, 'codo ' + codo + '°');
}

function escenaBarras(g, p, e) {                       // pull-ups parciales
  const W = P(165, 28);
  const S = pt(P(165, 92), P(164, 64), p);
  const H = P(S.x - 3, S.y + TORSO);
  const K = P(H.x + 8, H.y + 54);
  const A = P(K.x - 40, K.y + 20);
  const E = medio(S, W, BRAZO, ANTE, 'adelante');
  linea(g, P(112, 24), P(218, 24), C.maq2, 7);
  linea(g, P(118, 24), P(118, 250), C.maq, 5);
  linea(g, P(212, 24), P(212, 250), C.maq, 5);
  pierna(g, H, K, A, null, null);
  torso(g, S, H);
  musculo(g, (S.x + H.x) / 2 - 9, (S.y + H.y) / 2 - 8, 9, 25, e);      // dorsal
  brazo(g, S, E, W, e, e * 0.7);
  cabeza(g, P(S.x + 3, S.y - 16));
  nota(g, 226, 96, 'tramo ' + Math.round(p * 100) + ' %');
}

function escenaPlancha(g, p, e) {
  const dy = 1.4 * Math.sin(p * Math.PI);              // se nota apenas la respiracion
  const E = P(108, 232);
  const S = P(110, 192 - dy);
  const H = P(178, 200 - dy);
  const K = P(232, 210 - dy * 0.5);
  const A = P(278, 222);
  piso(g);
  linea(g, E, P(146, 232), C.piel, 8);                 // antebrazo apoyado
  linea(g, S, E, C.piel, 10);
  linea(g, A, P(284, 234), C.piel, 8);                 // punta del pie
  pierna(g, H, K, A, null, e * 0.8);
  torso(g, S, H);
  musculo(g, (S.x + H.x) / 2 + 4, (S.y + H.y) / 2 + 7, 24, 8, e, 7);   // zona media
  nudo(g, E);
  cabeza(g, P(94, 184 - dy));
  linea(g, P(96, 176), P(292, 206), C.guia, 1.5, { 'stroke-dasharray': '4 5' });
  nota(g, 150, 150, 'línea recta');
}

function escenaFacePull(g, p, e) {
  const f = dePie(-0.05);
  const W = pt(P(214, 64), P(182, 50), p);
  const E = medio(f.S, W, BRAZO, ANTE, 'arriba');
  pesas(g, 278, p);
  cable(g, W, P(278, 58));
  dibujarDePie(g, f, () => {
    musculo(g, f.S.x - 9, f.S.y + 16, 8, 15, e);       // espalda alta
    brazo(g, f.S, E, W, null, null);
    musculo(g, f.S.x - 1, f.S.y + 1, 10, 9, e);        // deltoides posterior
    linea(g, P(W.x, W.y - 7), P(W.x, W.y + 7), C.maq2, 5);
  });
  nota(g, 40, 40, 'codos altos');
}

function escenaGemelos(g, p, e) {                      // calf raise de pie, punta del pie en un escalon
  const sube = 15 * p;
  const punta = P(176, 226);
  const talon = P(150, lerp(232, 214, p));
  const A = P(talon.x + 4, talon.y - 8);
  const K = P(A.x + 3, A.y - 50);
  const H = P(K.x - 2, K.y - 52);
  const S = P(H.x + 2, H.y - 58);
  piso(g);
  el('rect', { x: 158, y: 228, width: 44, height: 12, rx: 2, fill: C.maq2 }, g);        // escalon
  linea(g, talon, punta, C.piel, 8);
  pierna(g, H, K, A, null, null);
  linea(g, K, A, C.musc, 7, { opacity: 0.3 + 0.7 * e });                               // gemelos
  torso(g, S, H);
  linea(g, P(S.x - 14, S.y - 6), P(S.x + 16, S.y - 6), C.maq2, 8);                     // almohadilla de hombros
  linea(g, P(S.x + 16, S.y - 6), P(246, S.y - 26), C.maq, 5);
  pesas(g, 262, p);
  brazo(g, S, P(S.x + 12, S.y + 26), P(S.x + 18, S.y - 2), null, null);
  cabeza(g, P(S.x + 5, S.y - 20));
  linea(g, P(96, 232), P(150, 232), C.guia, 1.5, { 'stroke-dasharray': '4 5' });
  nota(g, 40, 220 - sube * 0, 'talón ' + (p > 0.5 ? 'arriba' : 'abajo'));
}

function sentadoDePerfil(g, inclin) {                 // asiento con respaldo, mirando a la derecha
  const H = P(132, 172);
  const K = P(190, 172);
  const S = P(H.x - TORSO * Math.sin(inclin), H.y - TORSO * Math.cos(inclin));
  piso(g);
  linea(g, P(S.x - 14, S.y + 2), P(H.x - 12, H.y + 12), C.maq2, 10);                    // respaldo
  linea(g, P(118, 188), P(186, 188), C.maq2, 9);                                        // asiento
  linea(g, P(150, 188), P(150, 238), C.maq, 5);
  return { H, K, S };
}

function escenaExtension(g, p, e) {                    // leg extension
  const f = sentadoDePerfil(g, 0.2);
  const ang = lerp(1.72, 0.12, p);                     // de pierna colgando a casi recta
  const A = P(f.K.x + PIERNA * Math.cos(ang), f.K.y + PIERNA * Math.sin(ang));
  pesas(g, 276, p);
  linea(g, f.K, P(A.x + 3, A.y - 3), C.maq, 4);                                         // brazo de la maquina
  pierna(g, f.H, f.K, A, e, null);
  el('circle', { cx: A.x + 7 * Math.cos(ang - 1.57), cy: A.y + 7 * Math.sin(ang - 1.57), r: 7, fill: C.maq2 }, g);   // rodillo en el empeine
  linea(g, A, P(A.x + 14 * Math.cos(ang - 1.2), A.y + 14 * Math.sin(ang - 1.2)), C.piel, 7);
  torso(g, f.S, f.H);
  brazo(g, f.S, P(f.S.x + 10, f.S.y + 30), P(f.H.x + 4, f.H.y + 10), null, null);
  cabeza(g, P(f.S.x + 2, f.S.y - 17));
  nota(g, 196, 150, 'sin trabar');
}

function escenaCurlFemoral(g, p, e) {                  // seated leg curl
  const f = sentadoDePerfil(g, 0.2);
  const ang = lerp(-0.1, 1.9, p);                      // de pierna estirada a flexionada bajo el asiento
  const A = P(f.K.x + PIERNA * Math.cos(ang), f.K.y + PIERNA * Math.sin(ang));
  pesas(g, 276, p);
  linea(g, f.K, P(A.x, A.y), C.maq, 4);
  linea(g, P(150, 158), P(184, 158), C.maq2, 9);                                        // cojin sobre los muslos
  pierna(g, f.H, f.K, A, null, null);
  linea(g, P(f.H.x + 6, f.H.y + 6), P(f.K.x - 6, f.K.y + 6), C.musc, 7, { opacity: 0.3 + 0.7 * e });   // isquiotibiales (cara de atras)
  el('circle', { cx: A.x + 7 * Math.cos(ang + 1.57), cy: A.y + 7 * Math.sin(ang + 1.57), r: 7, fill: C.maq2 }, g);   // rodillo detras del tobillo
  linea(g, A, P(A.x + 14 * Math.cos(ang - 1.2), A.y + 14 * Math.sin(ang - 1.2)), C.piel, 7);
  torso(g, f.S, f.H);
  brazo(g, f.S, P(f.S.x + 10, f.S.y + 30), P(f.H.x + 4, f.H.y + 10), null, null);
  cabeza(g, P(f.S.x + 2, f.S.y - 17));
}

function escenaCadera(g, p, e, abrir) {                // aductores / abductores, sentado y de frente
  const a = abrir ? lerp(0.14, 0.72, p) : lerp(0.72, 0.14, p);       // apertura de cada pierna
  piso(g);
  linea(g, P(126, 96), P(204, 96), C.maq2, 0);
  el('rect', { x: 134, y: 84, width: 62, height: 78, rx: 8, fill: C.maq2 }, g);        // respaldo
  linea(g, P(165, 92), P(165, 150), C.ropa, 34);                                        // torso
  for (const lado of [-1, 1]) {
    const cad = P(165 + lado * 10, 152);
    const rod = P(cad.x + lado * 52 * Math.sin(a), cad.y + 30 * Math.cos(a) + 6);
    const tob = P(rod.x + lado * 3, rod.y + 52);
    linea(g, cad, rod, C.piel, 16);
    if (abrir) musculo(g, cad.x + lado * 12, cad.y - 2, 9, 11, e);                      // gluteo medio
    else linea(g, P(cad.x - lado * 3, cad.y + 4), P(rod.x - lado * 5, rod.y), C.musc, 6, { opacity: 0.3 + 0.7 * e });   // aductores
    linea(g, rod, tob, C.piel, 12);
    linea(g, P(tob.x - 8, tob.y + 4), P(tob.x + 8, tob.y + 4), C.piel, 8);
    const pad = abrir ? P(rod.x + lado * 12, rod.y) : P(rod.x - lado * 12, rod.y);
    el('rect', { x: pad.x - 5, y: pad.y - 16, width: 10, height: 32, rx: 4, fill: C.carga, opacity: 0.9 }, g);   // almohadilla
    nudo(g, rod);
    brazo(g, P(165 + lado * 21, 98), P(165 + lado * 30, 128), P(165 + lado * 26, 156), null, null);
  }
  cabeza(g, P(165, 70));
  nota(g, 40, 40, abrir ? 'abre controlado' : 'cierra controlado');
}

// ------------------------------------------------------------------ catalogo
const SIN_AIRE = 'Nunca aguantes el aire (sin Valsalva).';

export const TECNICAS = {
  ex_lat_pulldown: {
    titulo: 'Lat Pulldowns (Jalón al Pecho)',
    escena: escenaJalon,
    fases: FUERZA_Y_VOLVER('Jala la barra al pecho', 'Aprieta la espalda', 'Sube en 3 segundos', 'Brazos largos, hombros abajo'),
    musculos: ['Dorsal ancho', 'Bíceps', 'Espalda media'],
    claves: [
      'Muslos trabados bajo la rodillera y pecho alto, con el torso apenas inclinado hacia atrás.',
      'Empezá el tirón bajando los hombros; después doblá los codos llevándolos hacia el piso.',
      'La barra llega a la parte alta del pecho, nunca detrás de la nuca.',
      'Subí en 3 segundos sin que el peso te levante del asiento.',
      'Exhalá mientras jalás. ' + SIN_AIRE
    ]
  },
  ex_seated_row: {
    titulo: 'Seated Cable Rows (Remo Sentado)',
    escena: escenaRemo,
    fases: FUERZA_Y_VOLVER('Lleva el agarre al abdomen', 'Junta las escápulas', 'Suelta en 3 segundos', 'Brazos largos, espalda firme'),
    musculos: ['Espalda media', 'Dorsal ancho', 'Bíceps'],
    claves: [
      'Pies firmes en la placa, rodillas apenas flexionadas y espalda recta.',
      'Tirá con los codos pegados al cuerpo hasta que el agarre toque el abdomen.',
      'Al final juntá las escápulas un segundo.',
      'No te balancees: el torso casi no se mueve, trabajan los brazos y la espalda.',
      'Exhalá mientras tirás. ' + SIN_AIRE
    ]
  },
  ex_shoulder_press: {
    titulo: 'Converging Shoulder Press (Máquina)',
    escena: escenaPressHombro,
    fases: FUERZA_Y_VOLVER('Empuja hacia arriba', 'Arriba, sin trabar codos', 'Baja en 3 segundos', 'Manos a la altura del hombro'),
    musculos: ['Deltoides', 'Tríceps'],
    claves: [
      'Toda la espalda apoyada en el respaldo, sin arquear la zona baja.',
      'Ajustá el asiento para que las manos arranquen a la altura de los hombros.',
      'Empujá hacia arriba sin trabar los codos al final.',
      'Bajá en 3 segundos hasta la altura de los hombros, no más abajo.',
      'Exhalá mientras empujás. ' + SIN_AIRE
    ]
  },
  ex_lateral_raises: {
    titulo: 'Lateral Raises (Elevaciones Laterales)',
    escena: escenaLaterales,
    fases: FUERZA_Y_VOLVER('Sube hasta el hombro', 'Sostén un segundo', 'Baja en 3 segundos', 'Brazos al costado'),
    musculos: ['Deltoides lateral'],
    claves: [
      'Codos apenas flexionados y fijos; las mancuernas suben por los costados.',
      'Subí solo hasta la altura de los hombros.',
      'Sin impulso de cintura ni de piernas: si hace falta, bajá el peso.',
      'Bajá en 3 segundos, sin dejar caer las mancuernas.',
      'Exhalá mientras subís. ' + SIN_AIRE
    ]
  },
  ex_triceps_pushdown: {
    titulo: 'Triceps Pushdowns (Polea Alta)',
    escena: escenaTriceps,
    fases: FUERZA_Y_VOLVER('Empuja hacia abajo', 'Brazos extendidos', 'Sube en 3 segundos', 'Antebrazo arriba, codo quieto'),
    musculos: ['Tríceps'],
    claves: [
      'Codos pegados al costado y quietos todo el recorrido.',
      'Solo se mueve el antebrazo: empujá hasta estirar el brazo.',
      'Torso apenas inclinado, sin cargar el peso con el cuerpo.',
      'Subí en 3 segundos hasta que el antebrazo pase la horizontal.',
      'Exhalá mientras empujás. ' + SIN_AIRE
    ]
  },
  ex_ez_bar_curl: {
    titulo: 'EZ-Bar Curls (Curl con Barra Z)',
    escena: (g, p, e) => escenaCurl(g, p, e, false),
    fases: FUERZA_Y_VOLVER('Sube la barra', 'Aprieta el bíceps', 'Baja en 3 segundos', 'Brazos casi estirados'),
    musculos: ['Bíceps', 'Antebrazo'],
    claves: [
      'Muñecas neutras en la barra Z y codos pegados al costado.',
      'Subí la barra sin echar los hombros ni el torso hacia atrás.',
      'El codo no viaja hacia adelante: solo se dobla.',
      'Bajá en 3 segundos hasta casi estirar el brazo.',
      'Exhalá mientras subís. ' + SIN_AIRE
    ]
  },
  ex_hammer_curls: {
    titulo: 'Hammer Curls (Curl Martillo)',
    escena: (g, p, e) => escenaCurl(g, p, e, true),
    fases: FUERZA_Y_VOLVER('Sube la mancuerna', 'Aprieta arriba', 'Baja en 3 segundos', 'Brazo casi estirado'),
    musculos: ['Braquial', 'Antebrazo', 'Bíceps'],
    claves: [
      'Agarre neutro: el pulgar mira hacia arriba todo el recorrido.',
      'Codos pegados al costado, sin balanceo.',
      'Subí hasta que la mancuerna llegue cerca del hombro.',
      'Bajá en 3 segundos, sin dejarla caer.',
      'Exhalá mientras subís. ' + SIN_AIRE
    ]
  },
  ex_dips: {
    titulo: 'Dips (Fondos en Paralelas)',
    escena: escenaFondos,
    fases: BAJAR_Y_EMPUJAR('Codo a 90°, sin rebotar', 'Arriba, sin trabar codos'),
    musculos: ['Pecho', 'Tríceps', 'Deltoides anterior'],
    claves: [
      'Hombros abajo y lejos de las orejas, pecho abierto.',
      'Bajá en 3 segundos hasta que el codo llegue a unos 90°; no más hondo, para cuidar el hombro.',
      'El torso se inclina apenas hacia adelante.',
      'Subí sin trabar los codos al final.',
      'Exhalá al subir. ' + SIN_AIRE
    ]
  },
  ex_pullups_parciales: {
    titulo: 'Barras / Pull-ups Parciales',
    escena: escenaBarras,
    fases: FUERZA_Y_VOLVER('Sube el tramo que domines', 'Sostén arriba', 'Baja en 3 segundos', 'Colgado firme, escápulas activas'),
    musculos: ['Dorsal ancho', 'Bíceps', 'Agarre'],
    claves: [
      'Colgate firme y primero bajá los hombros (activá las escápulas) antes de doblar los codos.',
      'Subí solo el tramo que controles, sin balanceo ni patada.',
      'Bajá en 3 segundos hasta quedar colgado con los hombros activos.',
      'Cada semana buscá unos centímetros más de recorrido.',
      'Exhalá mientras subís. ' + SIN_AIRE
    ]
  },
  ex_planks: {
    titulo: 'Planks (Plancha Isométrica)',
    escena: escenaPlancha,
    fases: SOSTENER,
    musculos: ['Zona media', 'Glúteos', 'Hombros'],
    claves: [
      'Codos debajo de los hombros y cuerpo en una sola línea, de la cabeza a los talones.',
      'Apretá glúteos y abdomen; la cadera ni cae ni se levanta.',
      'Sostené 40 a 45 segundos.',
      'Respirá de forma continua y tranquila todo el tiempo.',
      'Si la zona baja de la espalda molesta, cortá la serie.'
    ]
  },
  ex_legs_press_planned: {
    titulo: 'Leg Press 45°',
    escena: escenaPrensa,
    fases: BAJAR_Y_EMPUJAR('Pausa abajo, sin rebotar', 'Arriba, sin trabar rodillas'),
    musculos: ['Cuádriceps', 'Glúteos', 'Isquiotibiales'],
    claves: [
      'Espalda baja y glúteos pegados al respaldo todo el recorrido: si la cadera se despega abajo, bajaste de más.',
      'Bajá hasta unos 90° de rodilla, en 3 segundos y sin rebotar.',
      'Empujá con toda la planta del pie; las rodillas siguen la línea de los pies, sin juntarse.',
      'Arriba no trabes las rodillas: quedate con una flexión mínima.',
      'Exhalá mientras empujás. ' + SIN_AIRE
    ]
  },
  ex_legs_squats_planned: {
    titulo: 'Squats controladas',
    escena: escenaSentadilla,
    fases: BAJAR_Y_EMPUJAR('Pausa abajo, sin rebotar', 'Arriba, sin trabar rodillas'),
    musculos: ['Cuádriceps', 'Glúteos', 'Isquiotibiales', 'Zona media'],
    claves: [
      'Pies al ancho de los hombros, puntas apenas hacia afuera, talones siempre apoyados.',
      'Bajá en 3 segundos llevando la cadera hacia atrás, como si te sentaras.',
      'Las rodillas siguen la línea de los pies; el pecho arriba y la espalda neutra.',
      'Bajá solo hasta donde mantengas la espalda neutra; no hace falta ir más hondo.',
      'Exhalá al subir. ' + SIN_AIRE
    ]
  },
  ex_custom_facepull: {
    titulo: 'Face Pulls en Polea Alta',
    escena: escenaFacePull,
    fases: FUERZA_Y_VOLVER('Tira hacia la cara', 'Abre los hombros', 'Vuelve en 3 segundos', 'Brazos largos'),
    musculos: ['Deltoides posterior', 'Espalda alta', 'Manguito rotador'],
    claves: [
      'Polea a la altura de la cara, agarre de cuerda con los pulgares hacia vos.',
      'Tirá hacia la cara con los codos altos y abiertos.',
      'Al final separá las manos y llevá los hombros hacia atrás.',
      'Peso liviano: es un ejercicio de postura, no de fuerza máxima.',
      'Exhalá mientras tirás. ' + SIN_AIRE
    ]
  }
};

// Ejercicios que el usuario agrega desde la app (su id es un numero): se reconocen por el nombre.
Object.assign(TECNICAS, {
  nombre_gemelos: {
    titulo: 'Calf Raise (Elevación de Gemelos)',
    escena: escenaGemelos,
    fases: FUERZA_Y_VOLVER('Sube a la punta del pie', 'Pausa 1 segundo arriba', 'Baja en 3 segundos', 'Pausa 1 segundo abajo'),
    musculos: ['Gemelos', 'Sóleo'],
    claves: [
      'Punta del pie apoyada en el borde y talón libre para bajar.',
      'Subí todo lo que puedas y hacé una pausa de 1 segundo arriba.',
      'Rodillas casi estiradas y quietas: no rebotes ni las dobles para ayudarte.',
      'Bajá en 3 segundos hasta sentir el estiramiento, con otra pausa abajo.',
      'Exhalá mientras subís. ' + SIN_AIRE
    ]
  },
  nombre_extension: {
    titulo: 'Leg Extension (Extensión de Cuádriceps)',
    escena: escenaExtension,
    fases: FUERZA_Y_VOLVER('Extiende las piernas', 'Aprieta el cuádriceps', 'Baja en 3 segundos', 'Rodilla a 90°'),
    musculos: ['Cuádriceps'],
    claves: [
      'Espalda bien apoyada en el respaldo y manos en los agarres.',
      'La rodilla alineada con el eje de giro de la máquina; el rodillo sobre el empeine.',
      'Extendé sin patear y sin trabar la rodilla arriba.',
      'Bajá en 3 segundos, sin dejar caer el peso.',
      'Exhalá mientras extendés. ' + SIN_AIRE
    ]
  },
  nombre_curl_femoral: {
    titulo: 'Seated Leg Curl (Curl Femoral Sentado)',
    escena: escenaCurlFemoral,
    fases: FUERZA_Y_VOLVER('Flexiona las rodillas', 'Aprieta atrás', 'Vuelve en 3 segundos', 'Piernas casi estiradas'),
    musculos: ['Isquiotibiales', 'Gemelos'],
    claves: [
      'Cojín sobre los muslos, firme pero sin apretar el abdomen.',
      'Rodilla alineada con el eje de la máquina; el rodillo detrás del tobillo.',
      'Flexioná llevando los talones hacia abajo y atrás, sin despegar la cadera.',
      'Volvé en 3 segundos hasta casi estirar, sin soltar el peso.',
      'Exhalá mientras flexionás. ' + SIN_AIRE
    ]
  },
  nombre_elevacion_rodillas: {
    titulo: 'Elevación de Rodillas en Paralelas',
    escena: escenaElevacionRodillas,
    fases: FUERZA_Y_VOLVER('Sube las rodillas', 'Pausa arriba, exhalando', 'Baja en 3 segundos', 'Piernas colgando, sin balanceo'),
    musculos: ['Abdomen', 'Flexores de cadera'],
    claves: [
      'Espalda pegada al respaldo y antebrazos firmes en los apoyos, con los hombros abajo.',
      'Subí las rodillas dobladas hasta la altura de la cadera; no hace falta subir más.',
      'Sin balanceo ni impulso: bajá en 3 segundos y frená antes de llegar abajo.',
      'Si sentís presión en el estómago o molestia en la zona baja, cortá la serie.',
      'Exhalá mientras subís. ' + SIN_AIRE
    ]
  },
  nombre_pallof: {
    titulo: 'Pallof Press en Polea (Antirrotación)',
    escena: escenaPallof,
    fases: fases([
      [1.4, 0, 1, 'Empuja al frente', 'EXHALA', 0.8],
      [2.0, 1, 1, 'Sostén 2 segundos sin girar', 'EXHALA', 1],
      [1.6, 1, 0, 'Vuelve al pecho', 'INHALA', 0.6],
      [0.6, 0, 0, 'Pecho alto, cadera quieta', 'INHALA', 0.5]
    ]),
    musculos: ['Oblicuos', 'Abdomen profundo', 'Glúteos'],
    claves: [
      'De costado a la polea, con el agarre a la altura del pecho y los pies al ancho de los hombros.',
      'Empujá las manos al frente y sostené 2 segundos sin dejar que la polea te haga girar.',
      'La cadera y los hombros miran siempre al frente; las rodillas apenas flexionadas.',
      'Peso liviano: si el cuerpo gira o tenés que aguantar el aire, bajá el peso. Hacé los dos lados.',
      'Respirá todo el tiempo: exhalá al empujar y mientras sostenés. ' + SIN_AIRE
    ]
  },
  nombre_press_pecho: {
    titulo: 'Chest Press (Press de Pecho en Máquina)',
    escena: escenaPressPecho,
    fases: FUERZA_Y_VOLVER('Empuja hacia adelante', 'Brazos largos, sin trabar', 'Vuelve en 3 segundos', 'Manos a la altura del pecho'),
    musculos: ['Pectoral', 'Tríceps', 'Deltoides anterior'],
    claves: [
      'Ajustá el asiento para que los agarres queden a la altura de la mitad del pecho.',
      'Espalda y cabeza apoyadas; omóplatos juntos y hacia abajo todo el recorrido.',
      'Empujá hacia adelante con los codos a unos 45° del cuerpo, no abiertos en cruz, y sin trabarlos al final.',
      'Volvé en 3 segundos hasta que las manos queden a la altura del pecho, sin que el peso apoye.',
      'Exhalá mientras empujás. ' + SIN_AIRE
    ]
  },
  nombre_press_inclinado: {
    titulo: 'Iso-Lateral Incline Press (Hammer Strength)',
    escena: escenaPressInclinado,
    fases: FUERZA_Y_VOLVER('Empuja arriba y adelante', 'Arriba, sin trabar codos', 'Baja en 3 segundos', 'Agarres a la altura del pecho alto'),
    musculos: ['Pectoral superior', 'Deltoides anterior', 'Tríceps'],
    claves: [
      'Ajustá el asiento para que los agarres arranquen a la altura de la parte alta del pecho.',
      'Espalda apoyada en el respaldo inclinado, sin arquear la zona baja; pies firmes en el piso.',
      'Cada brazo empuja por separado: llevá los dos parejos, sin que uno se adelante ni compense al otro.',
      'Empujá hacia arriba y adelante sin trabar los codos; bajá en 3 segundos sin que los discos apoyen.',
      'Exhalá mientras empujás. ' + SIN_AIRE
    ]
  },
  nombre_aduccion: {
    titulo: 'Hip Adduction (Aductores)',
    escena: (g, p, e) => escenaCadera(g, p, e, false),
    fases: FUERZA_Y_VOLVER('Cierra las piernas', 'Aprieta un segundo', 'Abre en 3 segundos', 'Piernas abiertas, sin soltar'),
    musculos: ['Aductores'],
    claves: [
      'Espalda apoyada en el respaldo, sin inclinar el torso hacia adelante.',
      'Cerrá las piernas empujando con la cara interna de las rodillas.',
      'Apretá un segundo cuando las almohadillas se juntan.',
      'Abrí en 3 segundos y frená antes de que el peso apoye.',
      'Exhalá mientras cerrás. ' + SIN_AIRE
    ]
  },
  nombre_abduccion: {
    titulo: 'Hip Abduction (Abductores)',
    escena: (g, p, e) => escenaCadera(g, p, e, true),
    fases: FUERZA_Y_VOLVER('Abre las piernas', 'Sostén un segundo', 'Cierra en 3 segundos', 'Piernas juntas, sin soltar'),
    musculos: ['Glúteo medio', 'Abductores'],
    claves: [
      'Espalda pegada al respaldo; no te inclines hacia adelante para ayudarte.',
      'Abrí empujando con la cara externa de las rodillas, controlado.',
      'Sostené un segundo en la apertura máxima.',
      'Cerrá en 3 segundos, sin dejar que el peso apoye.',
      'Exhalá mientras abrís. ' + SIN_AIRE
    ]
  }
});

const POR_NOMBRE = [
  [/pallof|antirrotaci/i, 'nombre_pallof'],
  [/knee raise|leg raise|captain|elevaci[oó]n de (rodillas|piernas)/i, 'nombre_elevacion_rodillas'],
  [/incline|inclinad/i, 'nombre_press_inclinado'],
  [/chest press|press de pecho|pec(ho)? press/i, 'nombre_press_pecho'],
  [/calf|gemelo|pantorrill/i, 'nombre_gemelos'],
  [/leg extension|extensi[oó]n de cu[aá]d/i, 'nombre_extension'],
  [/leg curl|femoral/i, 'nombre_curl_femoral'],
  [/adduc|aduc/i, 'nombre_aduccion'],
  [/abduc/i, 'nombre_abduccion'],
  [/leg press|prensa/i, 'ex_legs_press_planned'],
  [/squat|sentadilla/i, 'ex_legs_squats_planned'],
  [/pulldown|jal[oó]n al pecho/i, 'ex_lat_pulldown'],
  [/cable row|remo sentado/i, 'ex_seated_row'],
  [/shoulder press|press de hombro/i, 'ex_shoulder_press'],
  [/lateral raise|elevaciones laterales/i, 'ex_lateral_raises'],
  [/pushdown/i, 'ex_triceps_pushdown'],
  [/hammer|martillo/i, 'ex_hammer_curls'],
  [/curl/i, 'ex_ez_bar_curl'],
  [/dips|fondos/i, 'ex_dips'],
  [/pull-?up|barras/i, 'ex_pullups_parciales'],
  [/plank|plancha/i, 'ex_planks'],
  [/face pull/i, 'ex_custom_facepull']
];

// Clave de la tecnica para un ejercicio: por su id si es de los de fabrica, si no por su nombre. null = sin animacion.
export function techniqueKey(ex) {
  if (!ex) return null;
  if (Object.prototype.hasOwnProperty.call(TECNICAS, ex.id)) return ex.id;
  const hit = POR_NOMBRE.find(([re]) => re.test(ex.name || ''));
  return hit ? hit[1] : null;
}
export const hasTechnique = (ex) => techniqueKey(ex) !== null;

let cuadro = 0;

export function stopTechnique() {
  cancelAnimationFrame(cuadro);
  cuadro = 0;
}

// Dibuja y anima la tecnica dentro de `stage`. `onFase(fase)` avisa para actualizar los textos.
export function playTechnique(id, stage, onFase) {
  stopTechnique();
  const tec = TECNICAS[id];
  if (!tec || !stage) return false;
  stage.innerHTML = '';
  const svg = el('svg', { viewBox: '0 0 330 260', width: '100%', role: 'img', 'aria-label': 'Animación de ' + tec.titulo }, stage);
  const capa = el('g', {}, svg);
  el('rect', { x: 20, y: 250, width: 290, height: 4, rx: 2, fill: '#1e293b' }, svg);
  const barra = el('rect', { x: 20, y: 250, width: 0, height: 4, rx: 2, fill: C.musc }, svg);
  const inicio = performance.now();
  let ultima = null;
  const paso = (ahora) => {
    const m = momento((ahora - inicio) / 1000, tec.fases);
    while (capa.firstChild) capa.removeChild(capa.firstChild);
    tec.escena(capa, m.p, m.fase.esfuerzo);
    barra.setAttribute('width', String(290 * m.avance));
    if (m.fase !== ultima && typeof onFase === 'function') {
      ultima = m.fase;
      onFase(m.fase);
    }
    cuadro = requestAnimationFrame(paso);
  };
  cuadro = requestAnimationFrame(paso);
  return true;
}
