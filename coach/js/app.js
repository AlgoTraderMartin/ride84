// =============================================================================
// Ride84 Coach (plantilla)  -  logica de la aplicacion
// Origen: app armada en Gemini (index.html unico). Aqui queda separada de la
// persistencia (storage.js), los datos base (seed.js) y la nube opcional (sync.js).
// =============================================================================
import { Store } from './storage.js';
import { CloudSync } from './sync.js';
import { TECNICAS, hasTechnique, techniqueKey, playTechnique, stopTechnique } from './tecnica.js';
import {
  DEFAULT_EXERCISES,
  DEFAULT_SESSIONS,
  DEFAULT_CARDIO_ACTIVITIES,
  DEFAULT_BIOMETRICS,
  DEFAULT_BODY_MEASUREMENTS,
  DEFAULT_MEDICAL_LABS,
  DEFAULT_PROFILE
} from './seed.js';

// =========================================================================
// 1. UTILIDADES GENERALES (fechas locales, texto seguro, portapapeles)
// =========================================================================
const APP_VERSION = '1.7.7';     // misma que VERSION en sw.js: se muestra en Perfil & Salud
const APP_ID = (window.LAFITNESS_CONFIG && window.LAFITNESS_CONFIG.appId) || 'ride84-coach';
const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MONTH_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

// Fecha de hoy segun el reloj del telefono. (toISOString da la fecha UTC, que
// de noche en Florida ya es el dia siguiente.)
function todayLocalIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Evita que un texto importado (Garmin, CSV, backup) se interprete como HTML.
function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Mas nuevo primero; a igual fecha, el guardado mas tarde primero.
const byDateDesc = (a, b) => (b.date || '').localeCompare(a.date || '') || String(b.id).localeCompare(String(a.id));

function ageFromBirthDate(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y) return '';
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
  return age;
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) { /* cae al metodo clasico */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
  document.body.removeChild(ta);
  return ok;
}

// =========================================================================
// 2. ESTADO GLOBAL
// =========================================================================
let state = {
  activeTab: 'workout',
  activeRoutine: 'upper',
  exercises: JSON.parse(JSON.stringify(DEFAULT_EXERCISES)),
  sessions: JSON.parse(JSON.stringify(DEFAULT_SESSIONS)),
  cardioActivities: JSON.parse(JSON.stringify(DEFAULT_CARDIO_ACTIVITIES)),
  garminIcsUrl: '',
  profile: JSON.parse(JSON.stringify(DEFAULT_PROFILE)),
  biometrics: JSON.parse(JSON.stringify(DEFAULT_BIOMETRICS)),
  bodyMeasurements: JSON.parse(JSON.stringify(DEFAULT_BODY_MEASUREMENTS)),
  medicalLabs: JSON.parse(JSON.stringify(DEFAULT_MEDICAL_LABS)),
  foodLog: [],
  plannedEvents: [],
  garminDaily: [],
  healthFiles: [],
  coachNotes: [],
  coachChat: [],
  liveSets: {},
  showOffDay: {},        // por rutina: true = mostrar tambien los ejercicios que hoy no tocan
  dbReady: false
};

let progressChartInstance = null;

// =========================================================================
// 3. UTILIDADES DE INTERFAZ Y CRONÓMETRO DE DESCANSO
// =========================================================================
function showToast(msg, tone = 'emerald') {
  const banner = document.getElementById('toastBanner');
  const icon = document.getElementById('toastIcon');
  const text = document.getElementById('toastMessage');
  if (!banner || !text) return;

  banner.className = 'fixed top-3 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] sm:max-w-md px-4 py-3 rounded-2xl shadow-2xl border text-xs sm:text-sm font-semibold flex items-center gap-2.5 transition-all';
  if (tone === 'amber') {
    banner.classList.add('bg-amber-950/95', 'border-amber-500/50', 'text-amber-200');
    icon.className = 'fa-solid fa-triangle-exclamation text-amber-400 text-base';
  } else if (tone === 'rose') {
    banner.classList.add('bg-rose-950/95', 'border-rose-500/50', 'text-rose-200');
    icon.className = 'fa-solid fa-circle-xmark text-rose-400 text-base';
  } else {
    banner.classList.add('bg-emerald-950/95', 'border-emerald-500/50', 'text-emerald-200');
    icon.className = 'fa-solid fa-circle-check text-emerald-400 text-base';
  }

  text.textContent = msg;
  banner.classList.remove('hidden');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => {
    banner.classList.add('hidden');
  }, 3600);
}

// Cronómetro de descanso. Cuenta contra la hora real de fin, asi no se atrasa
// cuando el iPhone pausa la app al bloquear la pantalla o cambiar de aplicacion.
let restSecondsDefault = 90;
let restSecondsLeft = 90;
let restInterval = null;
let restEndsAt = 0;

function updateTimerDisplay() {
  const el = document.getElementById('timerDisplay');
  if (!el) return;
  const mins = Math.floor(restSecondsLeft / 60).toString().padStart(2, '0');
  const secs = (restSecondsLeft % 60).toString().padStart(2, '0');
  el.textContent = `${mins}:${secs}`;
}

function tickRestTimer() {
  restSecondsLeft = Math.max(0, Math.round((restEndsAt - Date.now()) / 1000));
  updateTimerDisplay();
  if (restSecondsLeft <= 0) {
    clearInterval(restInterval);
    restInterval = null;
    showToast('⏱️ Descanso completado. ¡Siguiente serie!', 'emerald');
  }
}

window.toggleRestTimer = function() {
  if (restInterval) {
    clearInterval(restInterval);
    restInterval = null;
    return;
  }
  restEndsAt = Date.now() + restSecondsLeft * 1000;
  restInterval = setInterval(tickRestTimer, 500);
};

window.setRestPreset = function(secs) {
  restSecondsDefault = secs;
  restSecondsLeft = secs;
  restEndsAt = Date.now() + secs * 1000;
  updateTimerDisplay();
  if (!restInterval) window.toggleRestTimer();
};

window.resetRestTimer = function() {
  clearInterval(restInterval);
  restInterval = null;
  restSecondsLeft = restSecondsDefault;
  updateTimerDisplay();
};

function startAutoRestTimer() {
  clearInterval(restInterval);
  restInterval = null;
  restSecondsLeft = restSecondsDefault;
  updateTimerDisplay();
  window.toggleRestTimer();
}

// =========================================================================
// 4. NAVEGACIÓN ENTRE PESTAÑAS Y RUTINAS
// =========================================================================
window.switchMainTab = function(tabName) {
  state.activeTab = tabName;
  const views = {
    workout: document.getElementById('viewWorkout'),
    cardio: document.getElementById('viewCardio'),
    history: document.getElementById('viewHistory'),
    health: document.getElementById('viewHealth')
  };
  const navBtns = {
    workout: document.getElementById('navBtnWorkout'),
    cardio: document.getElementById('navBtnCardio'),
    history: document.getElementById('navBtnHistory'),
    health: document.getElementById('navBtnHealth')
  };

  Object.keys(views).forEach((k) => {
    if (views[k]) views[k].classList.toggle('hidden', k !== tabName);
    if (navBtns[k]) {
      if (k === tabName) {
        navBtns[k].className = 'py-2 px-1 rounded-xl flex flex-col sm:flex-row items-center justify-center gap-1 font-extrabold text-[11px] sm:text-xs bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 transition';
      } else {
        navBtns[k].className = 'py-2 px-1 rounded-xl flex flex-col sm:flex-row items-center justify-center gap-1 font-bold text-[11px] sm:text-xs text-slate-400 hover:text-white hover:bg-slate-800/60 transition';
      }
    }
  });

  if (tabName === 'workout') renderWorkoutView();
  if (tabName === 'cardio') renderCardioView();
  if (tabName === 'history') renderHistoryView();
  if (tabName === 'health') renderHealthView();
};

window.selectRoutine = function(routineKey) {
  state.activeRoutine = routineKey;
  const tabs = {
    upper: document.getElementById('tabRoutineUpper'),
    legs_tue_thu: document.getElementById('tabRoutineLegs'),
    custom: document.getElementById('tabRoutineCustom')
  };
  const titles = {
    upper: 'Lunes • Miércoles • Viernes • Tren Superior (Sin Piernas)',
    legs_tue_thu: 'Martes & Jueves Tarde • Piernas (Próxima Fase)',
    custom: 'Rutina Personalizada • Accesorios'
  };

  Object.keys(tabs).forEach((k) => {
    if (!tabs[k]) return;
    if (k === routineKey) {
      tabs[k].className = 'py-2.5 px-2 rounded-xl text-xs sm:text-sm font-extrabold transition flex items-center justify-center gap-1.5 bg-emerald-500 text-slate-950 shadow';
    } else {
      tabs[k].className = 'py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold text-slate-300 hover:bg-slate-800 transition flex items-center justify-center gap-1.5';
    }
  });

  const headingEl = document.getElementById('routineHeading');
  if (headingEl) headingEl.textContent = titles[routineKey] || 'Rutina Activa';

  renderWorkoutView();
};

// =========================================================================
// 5. LÓGICA DE ENTRENAMIENTO DE FUERZA (VISTA 1)
// =========================================================================
function parseInitialReps(targetRepsStr) {
  const match = String(targetRepsStr || '').match(/\d+/);
  const parsed = match ? parseInt(match[0], 10) : 10;
  return (parsed > 0 && parsed <= 120) ? parsed : 10;
}

function getBestWeightForExercise(exId, fallbackWeight) {
  let best = Number(fallbackWeight) || 0;
  for (const sess of state.sessions) {
    if (!sess.exercises) continue;
    for (const item of sess.exercises) {
      if (item.exerciseId === exId && Array.isArray(item.sets)) {
        for (const s of item.sets) {
          if (Number(s.weight) > best) best = Number(s.weight);
        }
      }
    }
  }
  return best;
}

// PR REAL sacado de las sesiones guardadas. Con peso: la serie de mas peso (a igual peso,
// la de mas repeticiones). Con el peso del cuerpo (fondos, barras, plancha: 0 lbs): la de
// mas repeticiones o segundos. null = todavia no hay ninguna serie guardada que sirva.
const isBodyweight = (ex) => !(Number(ex.defaultWeight) > 0);
const unitOf = (ex) => (/plank|plancha|seg/i.test(ex.id + ' ' + ex.targetReps) ? 'seg' : 'reps');

function getPrRecord(exId) {
  const ex = state.exercises.find((e) => e.id === exId) || {};
  const porReps = isBodyweight(ex);
  let pr = null;
  for (const sess of state.sessions) {
    for (const item of (sess.exercises || [])) {
      if (item.exerciseId !== exId || !Array.isArray(item.sets)) continue;
      for (const s of item.sets) {
        const w = Number(s.weight) || 0;
        const r = Number(s.reps) || 0;
        if (porReps) {
          if (r <= 0) continue;
          if (!pr || r > pr.reps || (r === pr.reps && w > pr.weight)) pr = { weight: w, reps: r, date: sess.date || '', porReps };
        } else {
          if (w <= 0) continue;
          if (!pr || w > pr.weight || (w === pr.weight && r > pr.reps)) pr = { weight: w, reps: r, date: sess.date || '', porReps };
        }
      }
    }
  }
  return pr;
}

function prText(ex, pr) {
  if (pr.porReps) return `${pr.reps} ${unitOf(ex)}${pr.weight > 0 ? ' con ' + pr.weight + ' lbs' : ''}`;
  return `${pr.weight} lbs${pr.reps ? ' × ' + pr.reps : ''}`;
}

function prBadge(ex) {
  const pr = getPrRecord(ex.id);
  if (!pr) {
    return `<span class="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-slate-800 text-slate-400 border border-slate-700"><i class="fa-solid fa-trophy"></i> PR: todavía no</span>`;
  }
  const [, m, d] = String(pr.date).split('-');
  const fecha = d ? ` · ${d}/${m}` : '';
  return `<span class="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30"><i class="fa-solid fa-trophy"></i> PR ${prText(ex, pr)}${fecha}</span>`;
}

function ensureLiveSetsForExercise(ex) {
  if (!state.liveSets[ex.id]) {
    const setsArr = [];
    const count = Math.min(Math.max(Number(ex.targetSets) || 3, 1), 10);
    const defaultRepsNum = parseInitialReps(ex.targetReps);
    for (let i = 0; i < count; i++) {
      setsArr.push({
        weight: Number(ex.defaultWeight) || 0,
        reps: defaultRepsNum,
        completed: false,
        isPr: false
      });
    }
    state.liveSets[ex.id] = setsArr;
  }
  return state.liveSets[ex.id];
}

// ---- Orden por grupo muscular y ejercicios con dia fijo (11/12/2026) ----
// El grupo sale del campo "muscle" (lo que esta antes del "•" manda). Se ordena de
// los grupos grandes a los chicos y la zona media al final; dentro del grupo queda
// el orden en que se cargaron.
const DIA_CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const GRUPOS = [   // [clave, titulo, como se reconoce]; el orden del arreglo es el orden en pantalla
  ['pecho', 'Pecho', (m) => /^pecho/.test(m)],
  ['espalda', 'Espalda', (m) => /^espalda/.test(m)],
  ['hombros', 'Hombros', (m) => /^hombro/.test(m)],
  ['triceps', 'Tríceps', (m) => /^brazo.*triceps/.test(m)],
  ['biceps', 'Bíceps y antebrazo', (m) => /^brazo/.test(m)],
  ['pierna_base', 'Básicos de pierna', (m, n) => /squat|sentadilla|leg press|prensa/.test(n)],
  ['cuadriceps', 'Cuádriceps', (m) => /cuadriceps/.test(m)],
  ['femoral', 'Femoral', (m) => /femoral|isquio|cadena posterior/.test(m)],
  ['cadera', 'Cadera', (m) => /aductor|abductor|gluteo medio/.test(m)],
  ['gemelos', 'Gemelos', (m) => /gemelo|pantorrilla|soleo/.test(m)],
  ['cierre', 'Cierre de torso', (m) => /^cierre/.test(m)],
  ['core', 'Zona media', (m) => /^core|abdom|zona media|lumbar/.test(m)],
  ['otros', 'Otros', () => true]
];
// Se reconoce en un orden distinto al de pantalla: primero lo que el texto dice al principio.
const ORDEN_RECONOCER = ['pierna_base', 'cierre', 'core', 'pecho', 'espalda', 'hombros', 'triceps', 'biceps',
  'cuadriceps', 'femoral', 'cadera', 'gemelos', 'otros'];
const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function muscleGroup(ex) {
  const m = plain(ex.muscle).replace(/^torso \/ fuerza por piernas\s*•\s*/, '');
  const n = plain(ex.name);
  for (const key of ORDEN_RECONOCER) {
    const g = GRUPOS.find((x) => x[0] === key);
    if (g[2](m, n)) return g;
  }
  return GRUPOS[GRUPOS.length - 1];
}

const daysOf = (ex) => (Array.isArray(ex.days) ? ex.days.filter((d) => d >= 0 && d <= 6) : []);
const daysLabel = (days) => [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DIA_CORTO[d]).join(' y ');

// Ejercicios de la rutina para HOY. Un ejercicio con dias fijos (ex.days, 0 = domingo)
// solo aparece esos dias; si hoy no es dia fijo de ningun ejercicio de su grupo, se
// muestran todos los de ese grupo (asi un dia fuera de plan no queda sin pecho).
const groupIndex = (key) => GRUPOS.findIndex((g) => g[0] === key);
const hasOrder = (ex) => Number.isFinite(Number(ex.order)) && ex.order !== null && ex.order !== '';

// Orden completo de una rutina. Sin orden manual: por grupo muscular. Con orden manual
// (ex.order, lo ponen las flechas o la posicion del formulario) manda ese numero; un
// ejercicio nuevo sin numero entra detras del ultimo de su grupo.
function orderedRoutine(routine) {
  const all = state.exercises.filter((e) => e.routine === routine);
  const byGroup = [...all].sort((a, b) => groupIndex(muscleGroup(a)[0]) - groupIndex(muscleGroup(b)[0]));
  if (!all.some(hasOrder)) return byGroup;
  const out = all.filter(hasOrder).sort((a, b) => Number(a.order) - Number(b.order));
  for (const ex of byGroup.filter((e) => !hasOrder(e))) {
    const g = muscleGroup(ex)[0];
    let idx = -1;
    out.forEach((x, i) => { if (muscleGroup(x)[0] === g) idx = i; });
    if (idx >= 0) {
      out.splice(idx + 1, 0, ex);
    } else {
      const later = out.findIndex((x) => groupIndex(muscleGroup(x)[0]) > groupIndex(g));
      out.splice(later < 0 ? out.length : later, 0, ex);
    }
  }
  return out;
}

function routinePlanToday(routine = state.activeRoutine) {
  const dow = new Date().getDay();
  const all = orderedRoutine(routine);
  const groupOf = new Map(all.map((ex) => [ex.id, muscleGroup(ex)[0]]));
  const hoyGrupo = new Set(all.filter((ex) => daysOf(ex).includes(dow)).map((ex) => groupOf.get(ex.id)));
  const toca = (ex) => {
    const d = daysOf(ex);
    return d.length === 0 || d.includes(dow) || !hoyGrupo.has(groupOf.get(ex.id));
  };
  const today = all.filter(toca);
  const offDay = all.filter((ex) => !toca(ex));
  const visible = state.showOffDay[routine] ? all : today;
  return { all, today, offDay, visible, isOff: (ex) => !toca(ex) };
}

// Guarda el orden de la lista completa (de 10 en 10) y solo sube lo que cambio.
async function saveRoutineOrder(list) {
  const changed = [];
  list.forEach((ex, i) => {
    const n = (i + 1) * 10;
    if (Number(ex.order) !== n || !hasOrder(ex)) {
      ex.order = n;
      changed.push(ex);
    }
  });
  for (const ex of changed) await Store.put('exercises', ex);
}

// Flechas de cada tarjeta: cambia de lugar con el vecino que se ve en pantalla.
window.moveExercise = async function(exId, dir) {
  const plan = routinePlanToday();
  const i = plan.visible.findIndex((e) => e.id === exId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= plan.visible.length) return;
  const full = [...plan.all];
  const a = full.findIndex((e) => e.id === exId);
  const b = full.findIndex((e) => e.id === plan.visible[j].id);
  [full[a], full[b]] = [full[b], full[a]];
  await saveRoutineOrder(full);
  renderWorkoutView();
};

window.toggleOffDayExercises = function() {
  state.showOffDay[state.activeRoutine] = !state.showOffDay[state.activeRoutine];
  renderWorkoutView();
};

// Botones de dias del formulario de ejercicio
let formDays = [];
function paintFormDays() {
  document.querySelectorAll('[data-exday]').forEach((b) => {
    const on = formDays.includes(Number(b.dataset.exday));
    b.className = 'py-1.5 rounded-lg text-[11px] font-extrabold border transition ' + (on
      ? 'bg-emerald-500 text-slate-950 border-emerald-400'
      : 'bg-slate-950 text-slate-400 border-slate-700');
  });
}
window.toggleFormDay = function(d) {
  formDays = formDays.includes(d) ? formDays.filter((x) => x !== d) : [...formDays, d];
  paintFormDays();
};

function updateWorkoutTopStats() {
  const filtered = routinePlanToday().visible;
  let totalSets = 0;
  let completedSets = 0;
  let totalVol = 0;
  let prCount = 0;

  for (const ex of filtered) {
    const sets = ensureLiveSetsForExercise(ex);
    totalSets += sets.length;
    for (const s of sets) {
      if (s.completed) {
        completedSets++;
        const w = Number(s.weight) || 0;
        const r = Number(s.reps) || 0;
        if (w > 0 && r > 0) {
          totalVol += w * r;
        }
        if (s.isPr) prCount++;
      }
    }
  }

  const setsEl = document.getElementById('statCompletedSets');
  const volEl = document.getElementById('statTotalVolume');
  const prEl = document.getElementById('statPrCount');
  if (setsEl) setsEl.textContent = `${completedSets}/${totalSets}`;
  if (volEl) volEl.innerHTML = `${totalVol.toLocaleString()} <small class="text-xs font-normal text-slate-400">lbs</small>`;
  if (prEl) prEl.textContent = `${prCount} 🏆`;
  persistDraft();
}

function renderWorkoutView() {
  const container = document.getElementById('exerciseListContainer');
  if (!container) return;

  const plan = routinePlanToday();
  const filtered = plan.visible;
  if (filtered.length === 0 && plan.offDay.length === 0) {
    container.innerHTML = `
      <div class="bg-cardbg border border-slate-800 rounded-2xl p-6 text-center space-y-2">
        <p class="text-sm font-bold text-slate-300">No hay ejercicios en esta rutina todavía.</p>
        <button onclick="openExerciseModal()" class="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-extrabold text-xs">+ Agregar primer ejercicio</button>
      </div>`;
    updateWorkoutTopStats();
    return;
  }

  let lastGroup = '';
  const cards = filtered.map((ex, pos) => {
    const grp = muscleGroup(ex);
    const header = grp[0] !== lastGroup
      ? `<h4 class="pt-2 text-[11px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-2"><span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>${esc(grp[1])}</h4>`
      : '';
    lastGroup = grp[0];
    const exDays = daysOf(ex);
    const dayChip = exDays.length
      ? `<span class="text-[10px] font-extrabold px-2 py-0.5 rounded-md border ${plan.isOff(ex) ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-sky-500/15 text-sky-300 border-sky-500/30'}"><i class="fa-solid fa-rotate mr-1"></i>${plan.isOff(ex) ? 'Toca ' : ''}${esc(daysLabel(exDays))}</span>`
      : '';
    const sets = ensureLiveSetsForExercise(ex);
    const historicBest = getBestWeightForExercise(ex.id, ex.defaultWeight);
    const allDone = sets.every((s) => s.completed);

    const setsHtml = sets.map((s, idx) => `
      <div class="grid grid-cols-12 items-center gap-2 p-2 rounded-xl border ${s.completed ? 'bg-emerald-950/35 border-emerald-500/40' : 'bg-slate-950/70 border-slate-800'}">
        <div class="col-span-2 text-center font-mono text-xs font-extrabold ${s.completed ? 'text-emerald-400' : 'text-slate-400'}">
          S${idx + 1}
        </div>
        <div class="col-span-4">
          <div class="relative">
            <input type="number" step="2.5" value="${s.weight}" onchange="updateSetField('${ex.id}', ${idx}, 'weight', this.value)" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-center font-mono text-xs sm:text-sm font-bold text-white focus:outline-none focus:border-emerald-500" />
            <span class="block text-[9px] text-center text-slate-500">lbs</span>
          </div>
        </div>
        <div class="col-span-4">
          <div class="relative">
            <input type="number" step="1" value="${s.reps}" onchange="updateSetField('${ex.id}', ${idx}, 'reps', this.value)" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-center font-mono text-xs sm:text-sm font-bold text-white focus:outline-none focus:border-emerald-500" />
            <span class="block text-[9px] text-center text-slate-500">${/plank|plancha|seg/i.test(ex.id + ' ' + ex.targetReps) ? 'seg' : 'reps'}</span>
          </div>
        </div>
        <div class="col-span-2 flex justify-center">
          <button onclick="toggleSetCompleted('${ex.id}', ${idx})" class="w-9 h-9 rounded-xl flex items-center justify-center font-black transition ${s.completed ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/30' : 'bg-slate-800 text-slate-400 hover:text-white border border-slate-700'}">
            <i class="fa-solid fa-check"></i>
          </button>
        </div>
      </div>
    `).join('');

    return header + `
      <article class="bg-cardbg border ${allDone ? 'border-emerald-500/50' : 'border-slate-800'} rounded-2xl p-4 space-y-3 shadow-md transition">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-800 text-emerald-300">${esc(ex.muscle)}</span>
              ${dayChip}
              <span class="text-[10px] font-mono text-slate-400">Meta: ${esc(ex.targetSets)}x${esc(ex.targetReps)}</span>
            </div>
            <h3 class="text-sm sm:text-base font-extrabold text-white mt-1">${esc(ex.name)}</h3>
          </div>
          <div class="flex flex-col items-end gap-1.5 shrink-0">
          <div class="flex items-center gap-1">
            <button onclick="moveExercise('${ex.id}', -1)" ${pos === 0 ? 'disabled' : ''} class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center text-xs disabled:opacity-30" title="Subir"><i class="fa-solid fa-arrow-up"></i></button>
            <button onclick="moveExercise('${ex.id}', 1)" ${pos === filtered.length - 1 ? 'disabled' : ''} class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center text-xs disabled:opacity-30" title="Bajar"><i class="fa-solid fa-arrow-down"></i></button>
            <button onclick="openExerciseModal('${ex.id}')" class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center text-xs" title="Editar ejercicio">
              <i class="fa-solid fa-pen"></i>
            </button>
            <button onclick="deleteExercise('${ex.id}')" class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-400 flex items-center justify-center text-xs" title="Eliminar ejercicio">
              <i class="fa-solid fa-trash"></i>
            </button>
          </div>
          ${prBadge(ex)}
          </div>
        </div>

        ${ex.notes ? `<p class="text-[11px] text-slate-400 bg-slate-950/70 border border-slate-800/80 rounded-xl px-3 py-2 leading-relaxed"><i class="fa-solid fa-circle-info text-sky-400 mr-1"></i>${esc(ex.notes)}</p>` : ''}

        ${hasTechnique(ex) ? `<button onclick="openTechnique('${ex.id}')" class="w-full py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-extrabold flex items-center justify-center gap-1.5 transition"><i class="fa-solid fa-circle-play"></i> Ver técnica</button>` : ''}

        <div class="space-y-1.5">
          ${setsHtml}
        </div>

        <div class="flex items-center justify-between pt-1">
          <button onclick="addSetToExercise('${ex.id}')" class="text-xs font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1">
            <i class="fa-solid fa-plus"></i> Añadir serie
          </button>
          ${sets.length > 1 ? `<button onclick="removeLastSetFromExercise('${ex.id}')" class="text-xs font-semibold text-slate-500 hover:text-rose-400">Quitar última</button>` : ''}
        </div>
      </article>
    `;
  }).join('');

  // Lo que hoy no toca (por su dia fijo): un renglon para verlo igual si hace falta.
  const offNames = plan.offDay.map((ex) => `${ex.name.replace(/\s*\(.*\)\s*$/, '')} (${daysLabel(daysOf(ex))})`);
  const offRow = plan.offDay.length
    ? `<div class="bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
        <span><i class="fa-solid fa-rotate text-sky-400 mr-1"></i>${state.showOffDay[state.activeRoutine] ? 'Mostrando también los de otro día' : 'Hoy no toca: ' + esc(offNames.join(', '))}</span>
        <button onclick="toggleOffDayExercises()" class="shrink-0 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 font-bold">${state.showOffDay[state.activeRoutine] ? 'Ocultar' : 'Ver igual'}</button>
      </div>`
    : '';
  container.innerHTML = cards + offRow;

  updateWorkoutTopStats();
  renderCoachCard();
  renderPlanCard();
}

window.updateSetField = function(exId, idx, field, val) {
  const ex = state.exercises.find((e) => e.id === exId);
  if (!ex) return;
  const sets = ensureLiveSetsForExercise(ex);
  if (!sets[idx]) return;
  sets[idx][field] = Number(val) || 0;
  const prevBest = getBestWeightForExercise(exId, ex.defaultWeight);
  sets[idx].isPr = sets[idx].weight > prevBest && sets[idx].weight > 0;
  updateWorkoutTopStats();
};

window.toggleSetCompleted = function(exId, idx) {
  const ex = state.exercises.find((e) => e.id === exId);
  if (!ex) return;
  const sets = ensureLiveSetsForExercise(ex);
  if (!sets[idx]) return;
  sets[idx].completed = !sets[idx].completed;
  const prevBest = getBestWeightForExercise(exId, ex.defaultWeight);
  sets[idx].isPr = sets[idx].completed && sets[idx].weight > prevBest && sets[idx].weight > 0;

  if (sets[idx].completed) {
    startAutoRestTimer();
    if (sets[idx].isPr) {
      showToast(`🏆 ¡Nuevo PR en ${ex.name}: ${sets[idx].weight} lbs!`, 'amber');
    }
  }
  renderWorkoutView();
};

window.addSetToExercise = function(exId) {
  const ex = state.exercises.find((e) => e.id === exId);
  if (!ex) return;
  const sets = ensureLiveSetsForExercise(ex);
  const last = sets[sets.length - 1] || { weight: ex.defaultWeight, reps: 10 };
  sets.push({ weight: last.weight, reps: last.reps, completed: false, isPr: false });
  renderWorkoutView();
};

window.removeLastSetFromExercise = function(exId) {
  const ex = state.exercises.find((e) => e.id === exId);
  if (!ex) return;
  const sets = ensureLiveSetsForExercise(ex);
  if (sets.length > 1) {
    sets.pop();
    renderWorkoutView();
  }
};

window.openExerciseModal = function(exId = null) {
  const modal = document.getElementById('exerciseModal');
  const titleEl = document.getElementById('modalTitle');
  document.getElementById('editExerciseId').value = exId || '';

  if (exId) {
    const ex = state.exercises.find((e) => e.id === exId);
    if (ex) {
      titleEl.textContent = 'Editar Ejercicio';
      document.getElementById('inputExName').value = ex.name;
      document.getElementById('inputExRoutine').value = ex.routine;
      document.getElementById('inputExMuscle').value = ex.muscle;
      document.getElementById('inputExSets').value = ex.targetSets;
      document.getElementById('inputExReps').value = ex.targetReps;
      document.getElementById('inputExWeight').value = ex.defaultWeight;
      document.getElementById('inputExNotes').value = ex.notes || '';
      formDays = daysOf(ex);
      document.getElementById('inputExPos').value = orderedRoutine(ex.routine).findIndex((e) => e.id === ex.id) + 1 || '';
    }
  } else {
    formDays = [];
    document.getElementById('inputExPos').value = '';
    titleEl.textContent = 'Agregar Nuevo Ejercicio';
    document.getElementById('inputExName').value = '';
    document.getElementById('inputExRoutine').value = state.activeRoutine;
    document.getElementById('inputExMuscle').value = 'Torso / Fuerza';
    document.getElementById('inputExSets').value = 3;
    document.getElementById('inputExReps').value = '10–12';
    document.getElementById('inputExWeight').value = 40;
    document.getElementById('inputExNotes').value = '';
  }
  paintFormDays();

  modal.classList.remove('hidden');
};

window.closeExerciseModal = function() {
  document.getElementById('exerciseModal').classList.add('hidden');
};

// Chat con el coach. El telefono no puede hablar con la IA: la pregunta se guarda, viaja al servicio propio (no incluido en la plantilla)
// (servidor/servicio.py la atiende con coach.py) y la respuesta vuelve por la misma sincronizacion.
let coachPollTimer = null;

// MODO EJEMPLO (plantilla): sin nube configurada, el coach muestra una nota y una charla de ejemplo
// para que se vea como funcionaria. No se conecta a ningun lado.
function coachDemo() { return !CloudSync.isConfigured(); }
const DEMO_COACH_NOTE = {
  demo: true,
  date: '',
  state: 'verde',
  headline: 'Dormiste bien y tus piernas estan frescas: hoy toca intervalos.',
  training: '45 min con 4 x 5 min fuertes. El sabado es la salida A & B de 45 millas: el viernes, suave.',
  food: 'Antes de salir, avena y banana. Despues, proteina con arroz.'
};
const DEMO_COACH_CHAT = [
  { question: 'Mañana salgo con el grupo A & B, 45 millas. ¿Hoy entreno fuerte o suave?',
    answer: 'Suave. Una hora facil en zona 2 y piernas arriba. Guarda las fuerzas para la paceline de mañana: lleva 2 bidones y algo para comer cada 45 minutos.' },
  { question: 'Quiero hacer mi primer century (100 millas) en marzo. ¿Por donde empiezo?',
    answer: 'Con 12 semanas alcanza. Sube la salida larga del sabado unas 5 a 10 millas por semana, suma 2 dias de intervalos cortos entre semana y haz una semana mas liviana cada cuatro. Te lo dejo cargado en tu plan.' }
];

function renderCoachChat() {
  const list = document.getElementById('coachChatList');
  if (!list) return;
  const items = state.coachChat.slice(-25);
  if (items.length === 0 && coachDemo()) {
    list.innerHTML = '<p class="text-[11px] text-amber-300 text-center font-bold">EJEMPLO de como responde el coach</p>' + DEMO_COACH_CHAT.map((c) => `
    <div class="flex justify-end"><div class="max-w-[85%] bg-emerald-500/15 border border-emerald-500/30 rounded-2xl rounded-br-md px-3 py-2 text-xs text-emerald-100 whitespace-pre-wrap">${esc(c.question)}</div></div>
    <div class="flex justify-start"><div class="max-w-[92%] bg-slate-950 border border-slate-800 rounded-2xl rounded-bl-md px-3 py-2 text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">${esc(c.answer)}</div></div>`).join('');
    return;
  }
  if (items.length === 0) {
    list.innerHTML = '<p class="text-xs text-slate-400 text-center mt-6 leading-relaxed">Escribile lo que quieras saber de tu entrenamiento, tu comida o tu descanso.<br>Ejemplos: «¿Salgo fuerte hoy o suave?», «Plan para un 5K», «¿Qué como después de piernas?»</p>';
    return;
  }
  list.innerHTML = items.map((c) => `
    <div class="flex justify-end"><div class="max-w-[85%] bg-emerald-500/15 border border-emerald-500/30 rounded-2xl rounded-br-md px-3 py-2 text-xs text-emerald-100 whitespace-pre-wrap">${esc(c.question)}</div></div>
    <div class="flex justify-start"><div class="max-w-[92%] bg-slate-950 border ${c.status === 'error' ? 'border-rose-500/40' : 'border-slate-800'} rounded-2xl rounded-bl-md px-3 py-2 text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">${c.status === 'pendiente'
      ? '<span class="animate-pulse text-slate-400"><i class="fa-solid fa-ellipsis mr-1"></i>Pensando… llega en alrededor de un minuto</span>'
      : esc(c.answer || '')}</div></div>`).join('');
  list.scrollTop = list.scrollHeight;
}

function pollCoachChat() {
  clearInterval(coachPollTimer);
  let tries = 0;
  coachPollTimer = setInterval(async () => {
    tries++;
    await CloudSync.syncNow();
    loadStateFromStore();
    renderCoachChat();
    const waiting = state.coachChat.some((c) => c.status === 'pendiente');
    if (!waiting || tries >= 40) clearInterval(coachPollTimer);
  }, 5000);
}

window.openCoachChat = function() {
  const modal = document.getElementById('coachChatModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  renderCoachChat();
  if (state.coachChat.some((c) => c.status === 'pendiente')) pollCoachChat();
};

window.closeCoachChat = function() {
  const modal = document.getElementById('coachChatModal');
  if (modal) modal.classList.add('hidden');
};

window.sendCoachQuestion = async function(event) {
  event.preventDefault();
  const input = document.getElementById('coachChatInput');
  const text = (input.value || '').trim();
  if (!text) return;
  if (coachDemo()) {
    input.value = '';
    state.coachChat.push({ id: 'demo_' + Date.now(), question: text, status: 'respondida',
      answer: 'Esto es una demostracion. En la version Ride84, el coach lee tus entrenamientos, tu Garmin y tu proximo evento, y te contesta en alrededor de un minuto.' });
    renderCoachChat();
    return;
  }
  if (navigator.onLine === false) {
    showToast('Sin internet: la pregunta no puede llegar al coach.', 'amber');
    return;
  }
  const now = new Date();
  const q = {
    id: 'q_' + now.getTime(),
    date: todayLocalIso(),
    time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
    question: text,
    status: 'pendiente',
    askedAt: now.toISOString()
  };
  input.value = '';
  state.coachChat.push(q);
  renderCoachChat();
  await Store.put('coach_chat', q);
  await CloudSync.syncNow();
  pollCoachChat();
};

// Tecnica animada del ejercicio (js/tecnica.js)
window.openTechnique = function(exId) {
  const key = techniqueKey(state.exercises.find((x) => x.id === exId));
  const tec = key ? TECNICAS[key] : null;
  const modal = document.getElementById('techniqueModal');
  if (!tec || !modal) return;
  document.getElementById('techniqueTitle').textContent = tec.titulo;
  document.getElementById('techniqueMuscles').innerHTML = tec.musculos.map((m) => `<span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">${esc(m)}</span>`).join('');
  document.getElementById('techniqueCues').innerHTML = tec.claves.map((c) => `<li class="flex gap-2"><i class="fa-solid fa-check text-emerald-400 mt-0.5"></i><span>${esc(c)}</span></li>`).join('');
  const phaseEl = document.getElementById('techniquePhase');
  const breathEl = document.getElementById('techniqueBreath');
  modal.classList.remove('hidden');
  playTechnique(key, document.getElementById('techniqueStage'), (fase) => {
    phaseEl.textContent = fase.texto;
    breathEl.textContent = fase.aire;
    breathEl.className = 'px-3 py-1 rounded-full text-[11px] font-black border ' + (fase.aire === 'EXHALA'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
      : 'bg-sky-500/15 text-sky-300 border-sky-500/40');
  });
};

window.closeTechnique = function() {
  stopTechnique();
  const modal = document.getElementById('techniqueModal');
  if (modal) modal.classList.add('hidden');
};

window.openShortcutGuideModal = function() {
  const m = document.getElementById('shortcutGuideModal');
  if (m) m.classList.remove('hidden');
};

window.closeShortcutGuideModal = function() {
  const m = document.getElementById('shortcutGuideModal');
  if (m) m.classList.add('hidden');
};

// RECONSTRUIDA: en el archivo de Gemini faltaba el comienzo de esta funcion
// (el codigo pasaba de downloadStandaloneHtml directo a "const idx = ..."),
// lo que rompia todo el script.
window.saveExerciseForm = async function(event) {
  event.preventDefault();
  const id = document.getElementById('editExerciseId').value || ('ex_' + Date.now());
  const exerciseObj = {
    id,
    routine: document.getElementById('inputExRoutine').value,
    name: document.getElementById('inputExName').value.trim(),
    muscle: document.getElementById('inputExMuscle').value.trim() || 'General',
    targetSets: Math.min(Math.max(parseInt(document.getElementById('inputExSets').value, 10) || 3, 1), 8),
    targetReps: document.getElementById('inputExReps').value.trim() || '10–12',
    defaultWeight: parseFloat(document.getElementById('inputExWeight').value) || 0,
    notes: document.getElementById('inputExNotes').value.trim(),
    days: [...formDays].sort((a, b) => a - b)
  };

  const idx = state.exercises.findIndex((e) => e.id === id);
  const before = idx >= 0 ? state.exercises[idx] : null;
  // Lo que el formulario no muestra (orden manual u otros campos) se conserva.
  if (before) {
    for (const k of Object.keys(before)) if (!(k in exerciseObj)) exerciseObj[k] = before[k];
    if (before.routine !== exerciseObj.routine) delete exerciseObj.order;   // cambio de rutina: entra con su grupo
  }
  if (idx >= 0) {
    state.exercises[idx] = exerciseObj;
  } else {
    state.exercises.push(exerciseObj);
  }
  delete state.liveSets[id];

  // Posicion pedida en el formulario (1 = primero). Vacia = la de siempre, o con su grupo si es nuevo.
  const posWanted = parseInt(document.getElementById('inputExPos').value, 10);
  const list = orderedRoutine(exerciseObj.routine);
  const curPos = list.findIndex((e) => e.id === id) + 1;
  if (posWanted > 0 && posWanted !== curPos) {
    const rest = list.filter((e) => e.id !== id);
    rest.splice(Math.min(posWanted, rest.length + 1) - 1, 0, exerciseObj);
    await saveRoutineOrder(rest);
  }

  await Store.put('exercises', exerciseObj);

  closeExerciseModal();
  renderWorkoutView();
  showToast('✅ Ejercicio guardado correctamente.');
};

window.deleteExercise = async function(exId) {
  state.exercises = state.exercises.filter((e) => e.id !== exId);
  delete state.liveSets[exId];
  await Store.remove('exercises', exId);
  renderWorkoutView();
  showToast('🗑️ Ejercicio eliminado.', 'amber');
};

window.saveCompletedWorkout = async function() {
  const filtered = routinePlanToday().visible;
  const completedExercises = [];
  let totalVolume = 0;

  for (const ex of filtered) {
    const sets = ensureLiveSetsForExercise(ex).filter((s) => s.completed);
    if (sets.length > 0) {
      completedExercises.push({
        exerciseId: ex.id,
        name: ex.name,
        sets: sets.map((s) => ({ weight: s.weight, reps: s.reps, isPr: s.isPr }))
      });
      for (const s of sets) {
        const w = Number(s.weight) || 0;
        const r = Number(s.reps) || 0;
        if (w > 0 && r > 0) {
          totalVolume += w * r;
        }
      }
    }
  }

  if (completedExercises.length === 0) {
    showToast('⚠️ Marca al menos una serie completada antes de guardar.', 'amber');
    return;
  }

  const dateVal = document.getElementById('workoutDateInput').value || todayLocalIso();
  const notesVal = document.getElementById('workoutNotesInput').value.trim();
  const routineLabel = state.activeRoutine === 'upper'
    ? 'L-X-V: Tren Superior (Sin Piernas)'
    : (state.activeRoutine === 'legs_tue_thu' ? 'Mar/Jue PM: Piernas' : 'Personalizada');

  const sessionObj = {
    id: 'sess_' + Date.now(),
    date: dateVal,
    routine: state.activeRoutine,
    routineLabel,
    totalVolume,
    notes: notesVal,
    exercises: completedExercises
  };

  state.sessions.unshift(sessionObj);

  state.sessions.sort(byDateDesc);

  await Store.put('sessions', sessionObj);

  // Reiniciar marcas de completado para la próxima sesión
  for (const ex of filtered) {
    const sets = ensureLiveSetsForExercise(ex);
    sets.forEach((s) => { s.completed = false; s.isPr = false; });
  }
  document.getElementById('workoutNotesInput').value = '';
  renderWorkoutView();
  showToast(`💪 Entrenamiento (${routineLabel}) guardado: ${totalVolume.toLocaleString()} lbs.`);
};

// =========================================================================
// 6. VISTA CARDIO & GARMIN CONNECT (.ICS, .CSV, .FIT Y REGISTRO RÁPIDO)
// =========================================================================
window.toggleGarminGuide = function() {
  const box = document.getElementById('garminGuideBox');
  if (box) box.classList.toggle('hidden');
};

window.toggleBrickFields = function() {
  const typeVal = document.getElementById('inputCardioType').value;
  const row = document.getElementById('brickExtraRow');
  if (!row) return;
  if (typeVal === 'brick') {
    row.classList.remove('hidden');
    row.classList.add('grid');
  } else {
    row.classList.add('hidden');
    row.classList.remove('grid');
  }
};

window.applyQuickCardioPreset = function(preset) {
  if (preset === 'sabado45') {
    document.getElementById('inputCardioType').value = 'cycling';
    document.getElementById('inputCardioDate').value = '2026-12-05';
    document.getElementById('inputCardioTitle').value = 'Ride84 Sábado • A & B (45 mi)';
    document.getElementById('inputCardioDistance').value = '45.35';
    document.getElementById('inputCardioDuration').value = '121';
    document.getElementById('inputCardioWatts').value = '181';
    document.getElementById('inputCardioHr').value = '151';
    document.getElementById('inputCardioNotes').value = '22.5 mph media • 29.7 mph máx • 638 W máx • Stamina 100% -> 50%.';
  } else {
    document.getElementById('inputCardioType').value = 'cycling';
    document.getElementById('inputCardioDate').value = todayLocalIso();
    document.getElementById('inputCardioTitle').value = 'Ride84 Sábado • Ruta grupal';
    document.getElementById('inputCardioDistance').value = '35.0';
    document.getElementById('inputCardioDuration').value = '90';
    document.getElementById('inputCardioWatts').value = '205';
    document.getElementById('inputCardioHr').value = '154';
    document.getElementById('inputCardioNotes').value = 'Rotación en punta y 2 sprints.';
  }
  toggleBrickFields();
  showToast('⚡ Datos cargados en el formulario. Pulsa Guardar.');
};

function renderCardioView() {
  const listEl = document.getElementById('cardioActivitiesList');
  const badgeEl = document.getElementById('totalCardioBadge');
  const urlInput = document.getElementById('inputGarminIcsUrl');
  if (urlInput && state.garminIcsUrl && !urlInput.value) {
    urlInput.value = state.garminIcsUrl;
  }

  let totalMiles = 0;
  let totalRunMins = 0;
  let wattsSum = 0;
  let wattsCount = 0;

  for (const act of state.cardioActivities) {
    totalMiles += Number(act.bikeMiles) || 0;
    if (act.type === 'running') {
      totalRunMins += Number(act.durationMinutes) || 0;
    } else if (act.runMinutes) {
      totalRunMins += Number(act.runMinutes) || 0;
    }
    if (Number(act.avgWatts) > 0) {
      wattsSum += Number(act.avgWatts);
      wattsCount++;
    }
  }

  document.getElementById('statCardioBikeMiles').textContent = totalMiles.toFixed(1);
  document.getElementById('statCardioRunMins').textContent = Math.round(totalRunMins);
  document.getElementById('statCardioAvgWatts').textContent = wattsCount > 0 ? Math.round(wattsSum / wattsCount) : '--';
  if (badgeEl) badgeEl.textContent = `${state.cardioActivities.length} actividades`;

  if (!listEl) return;
  if (state.cardioActivities.length === 0) {
    listEl.innerHTML = `
      <div class="bg-cardbg border border-slate-800 rounded-2xl p-6 text-center space-y-1.5">
        <i class="fa-solid fa-person-biking text-2xl text-sky-400"></i>
        <p class="text-sm font-extrabold text-white">Sin actividades cardio cargadas aún</p>
        <p class="text-xs text-slate-400">Pega tu enlace privado <span class="font-mono text-sky-300">.ics</span> arriba, sube un archivo <span class="font-mono text-emerald-300">.FIT</span> / <span class="font-mono text-sky-300">.CSV</span> o usa el registro rápido.</p>
      </div>`;
    return;
  }

  listEl.innerHTML = state.cardioActivities.map((act) => {
    const typeBadge = act.type === 'brick'
      ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">BRICK</span>'
      : act.type === 'running'
      ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">CARRERA</span>'
      : '<span class="px-2 py-0.5 rounded-md text-[10px] font-black bg-sky-500/20 text-sky-300 border border-sky-500/30">CICLISMO</span>';

    return `
      <article class="bg-cardbg border border-slate-800 rounded-2xl p-4 space-y-2.5 shadow-md">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="flex flex-wrap items-center gap-1.5">
              ${typeBadge}
              <span class="text-[11px] font-mono text-slate-400">${esc(act.date)}</span>
              <span class="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">${esc(act.source || 'Garmin')}</span>
            </div>
            <h4 class="text-sm sm:text-base font-extrabold text-white mt-1">${esc(act.title)}</h4>
          </div>
          <button onclick="deleteCardioActivity('${act.id}')" class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-400 flex items-center justify-center text-xs shrink-0" title="Eliminar actividad">
            <i class="fa-solid fa-trash"></i>
          </button>
        </div>

        <div class="grid grid-cols-4 gap-2 bg-slate-950/75 border border-slate-800/80 rounded-xl p-2.5 text-center">
          <div>
            <span class="block text-[9px] uppercase text-slate-500 font-bold">Distancia</span>
            <span class="font-mono text-xs sm:text-sm font-extrabold text-sky-400">${(act.bikeMiles || act.distanceMiles) ? esc((act.bikeMiles || act.distanceMiles) + ' mi') : '--'}</span>
          </div>
          <div>
            <span class="block text-[9px] uppercase text-slate-500 font-bold">Tiempo</span>
            <span class="font-mono text-xs sm:text-sm font-extrabold text-white">${act.durationMinutes ? esc(act.durationMinutes + ' min') : '--'}</span>
          </div>
          <div>
            <span class="block text-[9px] uppercase text-slate-500 font-bold">Potencia</span>
            <span class="font-mono text-xs sm:text-sm font-extrabold text-amber-400">${act.avgWatts ? esc(act.avgWatts + ' W') : '--'}</span>
          </div>
          <div>
            <span class="block text-[9px] uppercase text-slate-500 font-bold">FC Media</span>
            <span class="font-mono text-xs sm:text-sm font-extrabold text-rose-400">${act.avgHr ? esc(act.avgHr + ' bpm') : '--'}</span>
          </div>
        </div>

        ${act.notes ? `<p class="text-xs text-slate-400 leading-relaxed">${esc(act.notes)}</p>` : ''}
      </article>
    `;
  }).join('');
}

window.saveQuickCardioForm = async function(event) {
  event.preventDefault();
  const type = document.getElementById('inputCardioType').value;
  const date = document.getElementById('inputCardioDate').value || todayLocalIso();
  const title = document.getElementById('inputCardioTitle').value.trim();
  const bikeMiles = parseFloat(document.getElementById('inputCardioDistance').value) || 0;
  const durationMinutes = parseInt(document.getElementById('inputCardioDuration').value, 10) || 0;
  const avgWatts = parseInt(document.getElementById('inputCardioWatts').value, 10) || null;
  const avgHr = parseInt(document.getElementById('inputCardioHr').value, 10) || null;
  const runMinutes = type === 'brick' ? (parseInt(document.getElementById('inputBrickRunMins').value, 10) || 0) : 0;
  const avgSpeedMph = parseFloat(document.getElementById('inputCardioSpeed').value) || null;
  const notes = document.getElementById('inputCardioNotes').value.trim();

  const newAct = {
    id: 'cardio_' + Date.now(),
    date,
    type,
    title,
    bikeMiles,
    runMinutes,
    durationMinutes,
    avgWatts,
    avgHr,
    avgSpeedMph,
    source: 'Registro Manual',
    notes
  };

  state.cardioActivities.unshift(newAct);

  state.cardioActivities.sort(byDateDesc);
  await Store.put('cardio_activities', newAct);

  event.target.reset();
  document.getElementById('inputCardioDate').value = todayLocalIso();
  renderCardioView();
  showToast('🚴 Actividad cardio guardada.');
};

window.deleteCardioActivity = async function(id) {
  state.cardioActivities = state.cardioActivities.filter((a) => a.id !== id);
  await Store.remove('cardio_activities', id);
  renderCardioView();
  showToast('🗑️ Actividad eliminada.', 'amber');
};

// Parser ICS para calendario Garmin Connect
async function parseAndImportIcsText(icsText, sourceLabel = 'Garmin Calendar (.ics)') {
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const events = unfolded.split('BEGIN:VEVENT').slice(1);
  let importedCount = 0;

  for (const rawEv of events) {
    const block = rawEv.split('END:VEVENT')[0] || '';
    const summaryMatch = block.match(/SUMMARY(?:;[^:]*)?:([^\r\n]+)/i);
    const dtStartMatch = block.match(/DTSTART(?:;[^:]*)?:(\d{8})/i);
    const descMatch = block.match(/DESCRIPTION(?:;[^:]*)?:([^\r\n]+)/i);

    const title = summaryMatch ? summaryMatch[1].trim() : 'Actividad Garmin';
    const rawDate = dtStartMatch ? dtStartMatch[1] : '';
    const dateStr = rawDate.length === 8
      ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
      : todayLocalIso();
    const desc = descMatch ? descMatch[1].replace(/\\n/g, ' • ').trim() : '';

    const distMatch = `${title} ${desc}`.match(/(\d+(?:\.\d+)?)\s*(mi|miles|km)/i);
    let bikeMiles = 0;
    if (distMatch) {
      const num = parseFloat(distMatch[1]);
      bikeMiles = distMatch[2].toLowerCase() === 'km' ? +(num * 0.621371).toFixed(2) : num;
    }

    const isRun = /run|carrera|correr/i.test(title);
    const actId = 'ics_' + dateStr + '_' + title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18);
    if (state.cardioActivities.some((a) => a.id === actId)) continue;

    const newAct = {
      id: actId,
      date: dateStr,
      type: isRun ? 'running' : 'cycling',
      title,
      bikeMiles,
      runMinutes: 0,
      durationMinutes: 0,
      avgWatts: null,
      avgHr: null,
      source: sourceLabel,
      notes: desc
    };

    state.cardioActivities.unshift(newAct);

    state.cardioActivities.sort(byDateDesc);
    importedCount++;
    await Store.put('cardio_activities', newAct);
  }

  state.cardioActivities.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return importedCount;
}

window.saveAndSyncGarminIcs = async function() {
  const urlInput = document.getElementById('inputGarminIcsUrl');
  const statusEl = document.getElementById('garminIcsStatusText');
  const btnEl = document.getElementById('btnSyncGarminIcs');
  const rawUrl = (urlInput.value || '').trim();

  if (!rawUrl) {
    showToast('⚠️ Pega primero el enlace .ics de Garmin Connect.', 'amber');
    return;
  }

  const normalizedUrl = rawUrl.replace(/^webcal:\/\//i, 'https://');
  urlInput.value = normalizedUrl;
  state.garminIcsUrl = normalizedUrl;

  await Store.setSetting('garmin_config', { icsUrl: normalizedUrl, updatedAt: new Date().toISOString() });

  if (btnEl) btnEl.disabled = true;
  statusEl.innerHTML = '<span class="text-sky-300 font-semibold">⏳ Conectando con Garmin Connect (directo + respaldo multi-proxy CORS)...</span>';

  const urlsToTry = [
    { label: 'Directo', target: normalizedUrl },
    { label: 'Proxy CORS 1', target: `https://api.allorigins.win/raw?url=${encodeURIComponent(normalizedUrl)}` },
    { label: 'Proxy CORS 2', target: `https://corsproxy.io/?url=${encodeURIComponent(normalizedUrl)}` },
    { label: 'Proxy CORS 3', target: `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(normalizedUrl)}` }
  ];

  let icsContent = null;
  let usedChannel = '';

  for (const candidate of urlsToTry) {
    try {
      const resp = await fetch(candidate.target, { cache: 'no-store' });
      if (resp.ok) {
        const text = await resp.text();
        if (text && text.includes('BEGIN:VCALENDAR')) {
          icsContent = text;
          usedChannel = candidate.label;
          break;
        }
      }
    } catch (err) {}
  }

  if (btnEl) btnEl.disabled = false;

  if (icsContent) {
    const addedCount = await parseAndImportIcsText(icsContent, 'Garmin Calendar (.ics)');
    statusEl.innerHTML = `<span class="text-emerald-400 font-semibold">✅ Sincronizado vía ${usedChannel}: ${addedCount} actividad(es) nueva(s) importada(s).</span>`;
    renderCardioView();
    showToast(`✅ Garmin Sync: ${addedCount} actividad(es) importada(s).`, 'emerald');
  } else {
    statusEl.innerHTML = '⚠️ Enlace guardado, pero los canales CORS no pudieron leer el feed privado. <b>Solución inmediata:</b> sube el archivo <span class="font-mono text-emerald-300">.FIT</span>, <span class="font-mono text-sky-300">.CSV</span> o <span class="font-mono text-amber-300">.ICS</span> en la <b>Sección B</b> abajo.';
    showToast('⚠️ Feed bloqueado; usa el importador de archivos en Sección B.', 'amber');
  }
};

window.handleGarminFileUpload = async function(event) {
  const files = Array.from(event.target.files || []);
  if (files.length === 0) return;

  let totalAdded = 0;

  for (const file of files) {
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.ics')) {
      const text = await file.text();
      totalAdded += await parseAndImportIcsText(text, `Archivo ${file.name}`);
    } else if (lowerName.endsWith('.csv')) {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      if (lines.length > 1) {
        const headers = lines[0].split(',').map((h) => h.replace(/"/g, '').trim().toLowerCase());
        const idxTitle = headers.findIndex((h) => h.includes('title') || h.includes('título') || h.includes('activity name'));
        const idxDate = headers.findIndex((h) => h.includes('date') || h.includes('fecha'));
        const idxDist = headers.findIndex((h) => h.includes('distance') || h.includes('distancia'));
        const idxWatts = headers.findIndex((h) => h.includes('avg power') || h.includes('potencia media'));
        const idxHr = headers.findIndex((h) => h.includes('avg hr') || h.includes('frecuencia cardiaca media'));

        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(',').map((c) => c.replace(/"/g, '').trim());
          const title = (idxTitle >= 0 && cols[idxTitle]) ? cols[idxTitle] : `Garmin CSV #${i}`;
          const dateRaw = (idxDate >= 0 && cols[idxDate]) ? cols[idxDate].slice(0, 10) : todayLocalIso();
          const dist = idxDist >= 0 ? (parseFloat(cols[idxDist]) || 0) : 0;
          const watts = idxWatts >= 0 ? (parseInt(cols[idxWatts], 10) || null) : null;
          const hr = idxHr >= 0 ? (parseInt(cols[idxHr], 10) || null) : null;

          const actObj = {
            id: 'csv_' + Date.now() + '_' + i,
            date: dateRaw,
            type: /run|carrera/i.test(title) ? 'running' : 'cycling',
            title,
            bikeMiles: dist,
            runMinutes: 0,
            durationMinutes: 0,
            avgWatts: watts,
            avgHr: hr,
            source: file.name,
            notes: 'Importado desde Garmin Activities.csv'
          };
          state.cardioActivities.unshift(actObj);
          state.cardioActivities.sort(byDateDesc);
          totalAdded++;
          await Store.put('cardio_activities', actObj);
        }
      }
    } else if (lowerName.endsWith('.fit')) {
      const actObj = {
        id: 'fit_' + Date.now(),
        date: todayLocalIso(),
        type: 'cycling',
        title: file.name.replace(/\.fit$/i, ''),
        bikeMiles: 0,
        runMinutes: 0,
        durationMinutes: 0,
        avgWatts: null,
        avgHr: null,
        source: 'Garmin .FIT',
        notes: `Archivo binario ${file.name} (${Math.round(file.size / 1024)} KB) registrado.`
      };
      state.cardioActivities.unshift(actObj);
      state.cardioActivities.sort(byDateDesc);
      totalAdded++;
      await Store.put('cardio_activities', actObj);
    }
  }

  event.target.value = '';
  renderCardioView();
  showToast(`✅ ${totalAdded} actividad(es) importada(s) desde archivo.`);
};

window.copyCardioSummaryToClipboard = function() {
  const lines = ['Resumen Cardio & Garmin'];
  for (const a of state.cardioActivities.slice(0, 10)) {
    lines.push(`• ${a.date} | ${a.title}: ${a.bikeMiles || 0} mi, ${a.avgWatts || '--'} W, ${a.avgHr || '--'} bpm`);
  }
  copyText(lines.join('\n')).then((ok) => {
    showToast(ok ? '📋 Resumen cardio copiado al portapapeles.' : '⚠️ No se pudo copiar el resumen.', ok ? 'emerald' : 'amber');
  });
};

// =========================================================================
// 7. HISTORIAL Y GRÁFICOS DE PROGRESO (VISTA 3)
// =========================================================================
function renderHistoryView() {
  const selectEl = document.getElementById('chartExerciseSelect');
  if (selectEl) {
    const currentVal = selectEl.value;
    selectEl.innerHTML = state.exercises.map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('');
    if (currentVal && state.exercises.some((e) => e.id === currentVal)) {
      selectEl.value = currentVal;
    }
  }

  renderProgressChart();

  // Renderizar PRs
  const prGrid = document.getElementById('prGridContainer');
  if (prGrid) {
    prGrid.innerHTML = state.exercises.map((ex) => {
      const pr = getPrRecord(ex.id);
      const best = pr ? prText(ex, pr) : '—';
      return `
        <div class="bg-slate-950/75 border border-slate-800 rounded-xl p-3 flex items-center justify-between">
          <div class="min-w-0 pr-2">
            <span class="block text-xs font-extrabold text-white truncate">${esc(ex.name)}</span>
            <span class="block text-[10px] text-slate-400">${esc(ex.muscle)}</span>
          </div>
          <span class="font-mono text-sm font-black ${pr ? 'text-amber-400' : 'text-slate-500'} shrink-0">${best}</span>
        </div>
      `;
    }).join('');
  }

  // Renderizar lista de sesiones
  const listEl = document.getElementById('sessionHistoryList');
  const badgeEl = document.getElementById('totalSessionsBadge');
  if (badgeEl) badgeEl.textContent = `${state.sessions.length} sesiones`;

  if (!listEl) return;
  if (state.sessions.length === 0) {
    listEl.innerHTML = `
      <div class="bg-cardbg border border-slate-800 rounded-2xl p-6 text-center space-y-1">
        <p class="text-sm font-bold text-slate-300">Aún no has guardado sesiones en esta bitácora.</p>
        <p class="text-xs text-slate-400">Completa tu rutina en "Entrenar Hoy" y pulsa Guardar Entrenamiento.</p>
      </div>`;
    return;
  }

  listEl.innerHTML = state.sessions.map((sess) => {
    const exSummary = (sess.exercises || []).map((e) => {
      const sets = Array.isArray(e.sets) ? e.sets : [];
      const maxW = Math.max(0, ...sets.map((s) => Number(s.weight) || 0));
      const load = maxW > 0
        ? `máx ${maxW} lbs`
        : (/plank|plancha/i.test(`${e.exerciseId} ${e.name}`) ? 'isométrico' : 'peso corporal');
      return `${esc(e.name)} (${sets.length}x • ${load})`;
    }).join(' • ');

    const open = state.openSession === sess.id;
    // Detalle serie por serie (se abre tocando la sesion): se puede corregir peso y repeticiones.
    const detail = open ? `
        <div class="space-y-2 pt-1">
          ${(sess.exercises || []).map((e, ei) => `
            <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 space-y-1.5">
              <p class="text-xs font-extrabold text-white">${esc(e.name)}</p>
              ${(Array.isArray(e.sets) ? e.sets : []).map((s, si) => `
                <div class="grid grid-cols-12 items-center gap-2 text-[11px]">
                  <span class="col-span-2 font-mono font-extrabold text-slate-400 text-center">S${si + 1}</span>
                  <input type="number" step="2.5" data-sedit="${ei}-${si}-weight" value="${s.weight ?? ''}" placeholder="—" class="col-span-4 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-center font-mono font-bold text-white" />
                  <span class="col-span-1 text-slate-500">lbs</span>
                  <input type="number" step="1" data-sedit="${ei}-${si}-reps" value="${s.reps ?? ''}" placeholder="—" class="col-span-3 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-center font-mono font-bold text-white" />
                  <span class="col-span-2 text-slate-500">reps</span>
                </div>`).join('')}
            </div>`).join('')}
          <div class="flex gap-2">
            <button onclick="toggleSessionDetail('${esc(sess.id)}')" class="flex-1 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold text-xs">Cerrar</button>
            <button onclick="saveSessionEdits('${esc(sess.id)}')" class="flex-1 py-2 rounded-xl bg-emerald-500 text-slate-950 font-extrabold text-xs">Guardar cambios</button>
          </div>
        </div>` : '';

    return `
      <article class="bg-cardbg border ${open ? 'border-emerald-500/40' : 'border-slate-800'} rounded-2xl p-4 space-y-2 shadow-md">
        <button onclick="toggleSessionDetail('${esc(sess.id)}')" class="w-full text-left space-y-2">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">${esc(sess.routineLabel || 'Fuerza')}</span>
              <span class="font-mono text-xs text-slate-400">${esc(sess.date)}</span>
            </div>
            <span class="font-mono text-xs font-extrabold text-sky-400">${(Number(sess.totalVolume) || 0).toLocaleString()} lbs</span>
          </div>
          ${open ? '' : `<p class="text-xs text-slate-300 leading-relaxed">${exSummary}</p>
          <p class="text-[10px] font-bold text-emerald-400"><i class="fa-solid fa-chevron-down mr-1"></i>Tocá para ver y corregir cada serie</p>`}
        </button>
        ${detail}
        ${sess.notes ? `<p class="text-[11px] text-slate-400 italic">"${esc(sess.notes)}"</p>` : ''}
      </article>
    `;
  }).join('');
}

window.toggleSessionDetail = function(id) {
  state.openSession = state.openSession === id ? null : id;
  renderHistoryView();
};

window.saveSessionEdits = async function(id) {
  const sess = state.sessions.find((s) => s.id === id);
  if (!sess) return;
  document.querySelectorAll('[data-sedit]').forEach((inp) => {
    const [ei, si, field] = inp.dataset.sedit.split('-');
    const set = sess.exercises?.[Number(ei)]?.sets?.[Number(si)];
    if (!set) return;
    const v = String(inp.value).trim();
    set[field] = v === '' ? null : Number(v);
  });
  let vol = 0;
  let completo = true;
  for (const e of (sess.exercises || [])) {
    for (const s of (e.sets || [])) {
      const w = Number(s.weight) || 0;
      const r = Number(s.reps) || 0;
      if (w > 0 && r > 0) vol += w * r;
      if (w > 0 && r <= 0) completo = false;
    }
  }
  // La Sesion #1 se cargo sin repeticiones: mientras falten reps se conserva el total original.
  if (completo && vol > 0) sess.totalVolume = vol;
  await Store.put('sessions', sess);
  state.openSession = null;
  renderHistoryView();
  showToast('✅ Sesión corregida.');
};

window.renderProgressChart = function() {
  const canvas = document.getElementById('progressChartCanvas');
  const selectEl = document.getElementById('chartExerciseSelect');
  if (!canvas || !selectEl || typeof Chart === 'undefined') return;

  const exId = selectEl.value;
  const ex = state.exercises.find((e) => e.id === exId);
  const points = [];

  const orderedSessions = [...state.sessions].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  for (const sess of orderedSessions) {
    const match = (sess.exercises || []).find((e) => e.exerciseId === exId);
    if (match && match.sets && match.sets.length > 0) {
      const maxW = Math.max(...match.sets.map((s) => Number(s.weight) || 0));
      points.push({ label: sess.date, value: maxW });
    }
  }

  if (points.length === 0 && ex) {
    points.push({ label: 'Base Actual', value: Number(ex.defaultWeight) || 0 });
  }

  if (progressChartInstance) {
    progressChartInstance.destroy();
  }

  progressChartInstance = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: {
      labels: points.map((p) => p.label),
      datasets: [{
        label: ex ? `${ex.name} (lbs)` : 'Peso (lbs)',
        data: points.map((p) => p.value),
        borderColor: '#10b981',
        backgroundColor: 'rgba(16, 185, 129, 0.15)',
        borderWidth: 2.5,
        pointBackgroundColor: '#34d399',
        pointRadius: 4,
        fill: true,
        tension: 0.3
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: '#cbd5e1', font: { size: 11, weight: 'bold' } } }
      },
      scales: {
        x: { ticks: { color: '#94a3b8', font: { size: 10 } }, grid: { color: 'rgba(30,41,59,0.5)' } },
        y: { ticks: { color: '#94a3b8', font: { size: 10 } }, grid: { color: 'rgba(30,41,59,0.5)' } }
      }
    }
  });
};

window.copySummaryToClipboard = function() {
  const lines = ['Ride84 Coach • Bitácora'];
  for (const ex of state.exercises) {
    lines.push(`• ${ex.name}: PR ${getBestWeightForExercise(ex.id, ex.defaultWeight)} lbs`);
  }
  copyText(lines.join('\n')).then((ok) => {
    showToast(ok ? '📋 Resumen de récords copiado.' : '⚠️ No se pudo copiar el resumen.', ok ? 'emerald' : 'amber');
  });
};

// =========================================================================
// 8. VISTA PERFIL & SALUD (VISTA 4)
// =========================================================================
function renderHealthView() {
  const latestBio = state.biometrics[0] || { weightLbs: null, bodyFatPct: null };
  const hasWeight = Number(latestBio.weightLbs) > 0;
  document.getElementById('profileLatestWeight').textContent = hasWeight ? `${Number(latestBio.weightLbs).toFixed(1)} lbs` : '—';
  document.getElementById('profileLatestFat').textContent = latestBio.bodyFatPct ? `${latestBio.bodyFatPct}%` : '—';

  // IMC solo si hay peso y estatura cargados en el perfil
  const p = state.profile;
  const heightIn = (Number(p.heightFeet) * 12 + Number(p.heightInches)) || 0;
  const bmi = hasWeight && heightIn > 0 ? ((Number(latestBio.weightLbs) / (heightIn * heightIn)) * 703).toFixed(1) : '—';

  const metaEl = document.getElementById('profileDisplayMeta');
  if (metaEl && p.birthDate) {
    const [by, bm, bd] = p.birthDate.split('-').map(Number);
    metaEl.textContent = `${ageFromBirthDate(p.birthDate)} años (${bd} ${MONTH_SHORT[bm - 1]} ${by}) • ${p.heightFeet}'${p.heightInches}" (${p.heightCm} cm)`;
  }
  document.getElementById('profileBmi').textContent = bmi;

  const bioListEl = document.getElementById('biometricHistoryList');
  if (bioListEl) {
    bioListEl.innerHTML = state.biometrics.map((b) => `
      <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 flex items-center justify-between text-xs">
        <div>
          <span class="font-mono font-bold text-slate-300">${esc(b.date)}</span>
          ${b.notes ? `<span class="text-slate-400 ml-2">${esc(b.notes)}</span>` : ''}
        </div>
        <div class="font-mono font-extrabold text-emerald-400 shrink-0">
          ${esc(b.weightLbs)} lbs ${b.bodyFatPct ? `• ${esc(b.bodyFatPct)}%` : ''}
        </div>
      </div>
    `).join('');
  }

  // Renderizar bioimpedancia (último registro con datos de composición)
  const bioImpRec = state.biometrics.find((b) => b.waterPct || b.musclePct) || state.biometrics[1] || {};
  const bioImpGrid = document.getElementById('bioimpedanceSummaryGrid');
  if (bioImpGrid) {
    const items = [
      { label: 'Grasa %', val: (bioImpRec.bodyFatPct || 14.8) + '%', sub: 'Obj 11-13%', color: 'text-emerald-400' },
      { label: 'Músculo %', val: (bioImpRec.musclePct || 44.3) + '%', sub: 'Consolidada', color: 'text-sky-400' },
      { label: 'Agua %', val: (bioImpRec.waterPct || 62.3) + '%', sub: 'Óptima', color: 'text-cyan-300' },
      { label: 'Masa Ósea', val: (bioImpRec.bonePct || 4.8) + '%', sub: 'Adecuada', color: 'text-slate-200' },
      { label: 'TMB Base', val: (bioImpRec.bmrKcal || 3476), sub: 'kcal/día', color: 'text-amber-400' },
      { label: 'FTP Bici', val: '245 W', sub: 'Ref. Plan', color: 'text-rose-400' }
    ];
    bioImpGrid.innerHTML = items.map((it) => `
      <div class="bg-slate-950/80 border border-slate-800 rounded-xl p-2">
        <span class="block text-[9px] uppercase text-slate-400 font-bold">${it.label}</span>
        <span class="font-mono text-xs sm:text-sm font-extrabold ${it.color}">${esc(it.val)}</span>
        <span class="block text-[9px] text-slate-500">${it.sub}</span>
      </div>
    `).join('');
  }

  // Renderizar medidas corporales actuales vs inicio
  const latestMeas = state.bodyMeasurements[0] || DEFAULT_BODY_MEASUREMENTS[0];
  const baseMeas = state.bodyMeasurements[state.bodyMeasurements.length - 1] || DEFAULT_BODY_MEASUREMENTS[1];
  const measGrid = document.getElementById('bodyMeasurementsGrid');
  if (measGrid) {
    const zones = [
      { name: 'Pecho / Torso', cur: latestMeas.chestCm, base: baseMeas.chestCm, goal: 'Desarrollo' },
      { name: 'Cintura (Ombligo)', cur: latestMeas.waistCm, base: baseMeas.waistCm, goal: 'Obj: 91–92 cm' },
      { name: 'Muslo / Cuádriceps', cur: latestMeas.thighCm, base: baseMeas.thighCm, goal: 'Potencia bici' },
      { name: 'Bíceps', cur: latestMeas.bicepsCm, base: baseMeas.bicepsCm, goal: 'Agarre/Torso' },
      { name: 'Cadera / Glúteos', cur: latestMeas.hipsCm, base: baseMeas.hipsCm, goal: 'Cad. posterior' },
      { name: 'Cuello', cur: latestMeas.neckCm, base: baseMeas.neckCm, goal: 'Trapecio' }
    ];
    measGrid.innerHTML = zones.map((z) => {
      const diff = (Number(z.cur) || 0) - (Number(z.base) || 0);
      const diffStr = diff === 0 ? 'Base' : (diff > 0 ? `+${diff} cm` : `${diff} cm`);
      return `
        <div class="bg-slate-950/75 border border-slate-800 rounded-xl p-2.5 flex items-center justify-between">
          <div>
            <span class="block text-[11px] font-extrabold text-white">${z.name}</span>
            <span class="block text-[10px] text-slate-400">${z.goal}</span>
          </div>
          <div class="text-right font-mono">
            <span class="block text-sm font-black text-emerald-400">${esc(z.cur || '--')} cm</span>
            <span class="block text-[10px] text-sky-300">${diffStr}</span>
          </div>
        </div>
      `;
    }).join('');
  }

  const measHistEl = document.getElementById('measurementsHistoryList');
  if (measHistEl) {
    measHistEl.innerHTML = state.bodyMeasurements.map((m) => `
      <div class="bg-slate-950/60 border border-slate-800/80 rounded-xl p-2.5 text-[11px] text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
        <div>
          <span class="font-mono font-bold text-emerald-300">${esc(m.date)}</span>
          <span class="text-slate-400 ml-1.5">Pecho ${esc(m.chestCm)} • Cintura ${esc(m.waistCm)} • Muslo ${esc(m.thighCm)} • Bíceps ${esc(m.bicepsCm)} • Cadera ${esc(m.hipsCm)} • Cuello ${esc(m.neckCm)} cm</span>
        </div>
      </div>
    `).join('');
  }

  const labsListEl = document.getElementById('medicalLabsList');
  if (labsListEl) {
    labsListEl.innerHTML = state.medicalLabs.map((l) => `
      <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1 text-xs">
        <div class="flex items-center justify-between">
          <span class="font-extrabold text-sky-300">${esc(l.title)}</span>
          <span class="font-mono text-[11px] text-slate-400">${esc(l.date)}</span>
        </div>
        <p class="text-slate-300 leading-relaxed">${esc(l.summary)}</p>
      </div>
    `).join('');
  }

  renderFoodCard();
  renderGarminDailyCard();
  renderHealthFiles();
  renderBackupStatus();
}

// =========================================================================
// 8b. PLAN, ALIMENTACIÓN, SALUD DIARIA DE GARMIN Y ARCHIVO DE SALUD
// =========================================================================
function shortDay(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y) return esc(iso);
  const dt = new Date(y, m - 1, d);
  return `${DAY_NAMES[dt.getDay()].slice(0, 3)} ${d} ${MONTH_SHORT[m - 1]}`;
}

function renderCoachCard() {
  const el = document.getElementById('coachCard');
  if (!el) return;
  const n = state.coachNotes[0] || (coachDemo() ? DEMO_COACH_NOTE : null);
  if (!n) {
    el.innerHTML = '';
    return;
  }
  const tone = n.state === 'rojo'
    ? { border: 'border-rose-500/40', dot: 'bg-rose-400', text: 'text-rose-300', label: 'Hoy: cuidarse' }
    : (n.state === 'amarillo'
      ? { border: 'border-amber-500/40', dot: 'bg-amber-400', text: 'text-amber-300', label: 'Hoy: con cuidado' }
      : { border: 'border-emerald-500/40', dot: 'bg-emerald-400', text: 'text-emerald-300', label: 'Hoy: bien' });
  const line = (icon, label, value) => (value ? `<p class="text-xs text-slate-300 leading-relaxed"><i class="fa-solid ${icon} text-slate-500 mr-1.5"></i><b class="text-slate-200">${label}</b> ${esc(value)}</p>` : '');
  el.innerHTML = `
    <div class="bg-cardbg border ${tone.border} rounded-2xl p-3.5 sm:p-4 space-y-2 shadow-md">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-xs sm:text-sm font-extrabold text-white flex items-center gap-2"><i class="fa-solid fa-user-doctor ${tone.text}"></i> Coach • ${n.demo ? 'Nota de ejemplo' : (n.date === todayLocalIso() ? 'Nota de hoy' : 'Nota del ' + shortDay(n.date))}</h3>
        <span class="inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 ${tone.text}"><span class="w-1.5 h-1.5 rounded-full ${tone.dot}"></span>${tone.label}</span>
      </div>
      <p class="text-xs sm:text-sm font-bold text-white leading-snug">${esc(n.headline)}</p>
      ${line('fa-dumbbell', 'Entrenamiento:', n.training)}
      ${line('fa-utensils', 'Comida:', n.food)}
      ${line('fa-stethoscope', 'Para tu médico:', n.forDoctor)}
    </div>`;
}

function renderPlanCard() {
  const el = document.getElementById('planCard');
  if (!el) return;
  const today = todayLocalIso();
  const next = state.plannedEvents.filter((e) => (e.date || '') >= today).slice(0, 6);
  if (next.length === 0) {
    el.innerHTML = '';
    return;
  }
  el.innerHTML = `
    <div class="bg-cardbg border border-amber-500/30 rounded-2xl p-3.5 space-y-2 shadow-md">
      <h3 class="text-xs sm:text-sm font-extrabold text-amber-300 flex items-center gap-2"><i class="fa-solid fa-flag-checkered"></i> Plan • Próximos eventos</h3>
      ${next.map((e) => `
        <div class="bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <span class="block text-xs font-extrabold text-white truncate">${esc(e.title)}${e.place ? ` <span class="font-semibold text-slate-400">• ${esc(e.place)}</span>` : ''}</span>
            <span class="block text-[10px] text-slate-400">${e.date === today ? 'Hoy' : shortDay(e.date)}${e.notes ? ' • ' + esc(e.notes) : ''}</span>
          </div>
          <button onclick="deletePlannedEvent('${esc(e.id)}')" class="w-7 h-7 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-400 flex items-center justify-center text-xs shrink-0" title="Quitar del plan"><i class="fa-solid fa-xmark"></i></button>
        </div>`).join('')}
    </div>`;
}

window.deletePlannedEvent = async function(id) {
  state.plannedEvents = state.plannedEvents.filter((e) => e.id !== id);
  await Store.remove('planned_events', id);
  renderPlanCard();
  showToast('🗑️ Evento quitado del plan.', 'amber');
};

// Balance del dia: lo consumido (comidas anotadas, estimadas) menos lo gastado (Garmin; el gimnasio que Garmin
// no registro se estima por series), y la proteina contra la meta por peso. Misma cuenta que servidor/vida.py.
const PROTEIN_PER_KG = [1.6, 2.0];
const KCAL_PER_SET = 12;
const GARMIN_ACTIVE_MIN = 150;

function dayBalance(dayIso) {
  const today = todayLocalIso();
  const meals = state.foodLog.filter((f) => f.date === dayIso);
  const sum = (k) => Math.round(meals.reduce((a, f) => a + (Number(f[k]) || 0), 0));
  const bio = state.biometrics[0];
  const kg = bio && bio.weightLbs ? Number(bio.weightLbs) * 0.4536 : null;
  const g = state.garminDaily.find((x) => x.date === dayIso) || {};
  const closed = state.garminDaily.filter((x) => x.date < today && x.totalKcal)
    .map((x) => x.totalKcal - (x.activeKcal || 0)).sort((a, b) => a - b);
  const rest = closed.length ? closed[Math.floor(closed.length / 2)] : null;
  const active = Math.round(Number(g.activeKcal) || 0);
  const sets = state.sessions.filter((s) => s.date === dayIso)
    .reduce((a, s) => a + (s.exercises || []).reduce((b, e) => b + (e.sets || []).length, 0), 0);
  const gym = sets && active < GARMIN_ACTIVE_MIN ? sets * KCAL_PER_SET : 0;
  let spent = null;
  if (dayIso < today && g.totalKcal) spent = Math.round(g.totalKcal) + gym;
  else if (rest !== null) spent = Math.round(rest) + active + gym;
  return {
    meals: meals.length, kcal: sum('kcal'), protein: sum('proteinG'), spent, gym, sets,
    goal: kg ? [Math.round(kg * PROTEIN_PER_KG[0]), Math.round(kg * PROTEIN_PER_KG[1])] : null
  };
}

function balanceHtml() {
  const b = dayBalance(todayLocalIso());
  const diff = b.spent !== null && b.meals ? b.kcal - b.spent : null;
  const pct = b.goal ? Math.min(100, Math.round((b.protein / b.goal[0]) * 100)) : 0;
  const missing = b.goal ? b.goal[0] - b.protein : 0;
  const tile = (label, val, color) => `
    <div class="bg-slate-900/80 border border-slate-800 rounded-xl p-2">
      <span class="block text-[9px] uppercase text-slate-400 font-bold">${label}</span>
      <span class="font-mono text-xs sm:text-sm font-extrabold ${color}">${esc(val)}</span>
    </div>`;
  return `
    <div class="bg-slate-950/70 border border-emerald-500/25 rounded-xl p-3 space-y-2.5">
      <div class="flex items-center justify-between">
        <span class="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">Balance de hoy</span>
        <span class="text-[10px] text-slate-500">valores estimados</span>
      </div>
      <div class="grid grid-cols-3 gap-2 text-center">
        ${tile('Consumido', b.meals ? '~' + b.kcal + ' kcal' : '--', 'text-amber-400')}
        ${tile('Gastado', b.spent !== null ? '~' + b.spent + ' kcal' : '--', 'text-sky-400')}
        ${tile('Diferencia', diff !== null ? (diff > 0 ? '+' : '') + diff + ' kcal' : '--', 'text-white')}
      </div>
      ${b.goal ? `
      <div>
        <div class="flex items-center justify-between text-[11px]">
          <span class="font-bold text-slate-200">Proteína ${b.protein} g</span>
          <span class="text-slate-400">meta ${b.goal[0]}–${b.goal[1]} g</span>
        </div>
        <div class="h-2 rounded-full bg-slate-800 overflow-hidden mt-1"><div class="h-full bg-emerald-500 rounded-full" style="width:${pct}%"></div></div>
        <p class="text-[10px] text-slate-400 mt-1">${missing > 0 ? `Te faltan ${missing} g para llegar al piso de tu meta.` : 'Ya llegaste al piso de tu meta de proteína.'}</p>
      </div>` : ''}
      ${b.gym ? `<p class="text-[10px] text-slate-500">Gimnasio estimado en ${b.gym} kcal por ${b.sets} series: Garmin no lo registró.</p>` : ''}
    </div>`;
}

function renderFoodCard() {
  const el = document.getElementById('foodCard');
  if (!el) return;
  const today = todayLocalIso();
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  const week = state.foodLog.filter((f) => days.includes(f.date));
  const withData = days.filter((d) => week.some((f) => f.date === d));
  const sum = (list, key) => list.reduce((acc, f) => acc + (Number(f[key]) || 0), 0);
  const avg = (key) => (withData.length ? Math.round(sum(week, key) / withData.length) : 0);
  const junk = week.filter((f) => f.junk).length;
  const alcohol = week.filter((f) => f.alcohol).length;
  const recent = state.foodLog.filter((f) => days.slice(0, 3).includes(f.date));

  el.innerHTML = `
    <div class="bg-cardbg border border-slate-800 rounded-2xl p-4 space-y-3 shadow-md">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-sm sm:text-base font-extrabold text-white flex items-center gap-2"><i class="fa-solid fa-utensils text-emerald-400"></i> Alimentación</h3>
        <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">Próximamente</span>
      </div>
      ${balanceHtml()}
      <div class="grid grid-cols-3 sm:grid-cols-5 gap-2 text-center">
        ${[
          { label: 'Kcal / día', val: withData.length ? '~' + avg('kcal') : '--', color: 'text-amber-400' },
          { label: 'Proteína', val: withData.length ? avg('proteinG') + ' g' : '--', color: 'text-emerald-400' },
          { label: 'Carbohid.', val: withData.length ? avg('carbsG') + ' g' : '--', color: 'text-sky-400' },
          { label: 'Chatarra', val: junk, color: junk ? 'text-rose-400' : 'text-slate-200' },
          { label: 'Alcohol', val: alcohol, color: alcohol ? 'text-rose-400' : 'text-slate-200' }
        ].map((it) => `
          <div class="bg-slate-950/80 border border-slate-800 rounded-xl p-2">
            <span class="block text-[9px] uppercase text-slate-400 font-bold">${it.label}</span>
            <span class="font-mono text-xs sm:text-sm font-extrabold ${it.color}">${esc(it.val)}</span>
          </div>`).join('')}
      </div>
      <p class="text-[10px] text-slate-500">Promedio de los ${withData.length} día(s) con anotaciones de la última semana. Calorías y gramos son estimaciones.</p>
      <div class="space-y-1.5">
        ${recent.length === 0 ? '<p class="text-xs text-slate-400">Sin comidas anotadas en los últimos 3 días. Muy pronto vas a poder anotar tus comidas.</p>' : recent.map((f) => `
          <div class="bg-slate-950/70 border ${f.junk || f.alcohol || f.offProtocol ? 'border-rose-500/30' : 'border-slate-800'} rounded-xl px-3 py-2 flex items-start justify-between gap-2 text-xs">
            <div class="min-w-0">
              <span class="font-mono text-[10px] text-slate-400">${f.date === today ? 'Hoy' : shortDay(f.date)} • ${esc(f.meal || '')}</span>
              <span class="block text-slate-200 leading-snug">${esc(f.text)}</span>
              ${f.offProtocol ? `<span class="block text-[10px] text-rose-300">Fuera del protocolo: ${esc(f.offProtocol)}</span>` : ''}
            </div>
            <div class="text-right shrink-0">
              <span class="block font-mono text-[11px] font-extrabold text-amber-300">${f.kcal ? '~' + esc(f.kcal) + ' kcal' : ''}</span>
              <button onclick="deleteFoodEntry('${esc(f.id)}')" class="text-[10px] text-slate-500 hover:text-rose-400">quitar</button>
            </div>
          </div>`).join('')}
      </div>
    </div>`;
}

window.deleteFoodEntry = async function(id) {
  state.foodLog = state.foodLog.filter((f) => f.id !== id);
  await Store.remove('food_log', id);
  renderFoodCard();
  showToast('🗑️ Comida quitada.', 'amber');
};

function renderGarminDailyCard() {
  const el = document.getElementById('garminDailyCard');
  if (!el) return;
  const days = state.garminDaily.slice(0, 7);
  if (days.length === 0) {
    el.innerHTML = '';
    return;
  }
  const v = (x, suffix = '') => (x === null || x === undefined ? '--' : esc(x) + suffix);
  el.innerHTML = `
    <div class="bg-cardbg border border-slate-800 rounded-2xl p-4 space-y-3 shadow-md">
      <h3 class="text-sm sm:text-base font-extrabold text-white flex items-center gap-2"><i class="fa-solid fa-bed text-sky-400"></i> Salud diaria (Garmin)</h3>
      <div class="space-y-1.5">
        ${days.map((g) => `
          <div class="bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 grid grid-cols-5 gap-1 items-center text-center">
            <span class="font-mono text-[10px] font-bold text-slate-300 text-left">${shortDay(g.date)}</span>
            <span class="font-mono text-[11px] font-extrabold text-sky-300">${v(g.sleepHours, ' h')}<span class="block text-[8px] font-normal text-slate-500 uppercase">sueño</span></span>
            <span class="font-mono text-[11px] font-extrabold text-rose-300">${v(g.restingHr)}<span class="block text-[8px] font-normal text-slate-500 uppercase">pulso rep.</span></span>
            <span class="font-mono text-[11px] font-extrabold text-emerald-300">${v(g.bodyBatteryLow)}-${v(g.bodyBatteryHigh)}<span class="block text-[8px] font-normal text-slate-500 uppercase">body batt.</span></span>
            <span class="font-mono text-[11px] font-extrabold text-amber-300">${v(g.stressAvg)}<span class="block text-[8px] font-normal text-slate-500 uppercase">estrés</span></span>
          </div>`).join('')}
      </div>
    </div>`;
}

function healthFileEndpoint() {
  const cloud = (window.LAFITNESS_CONFIG && window.LAFITNESS_CONFIG.cloud) || {};
  return (cloud.servidor && cloud.servidor.fileUrl) || '';
}

function renderHealthFiles() {
  const el = document.getElementById('healthFilesList');
  if (!el) return;
  const badge = (f) => (f.status === 'leido'
    ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">LEÍDO</span>'
    : (f.status === 'error'
      ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-black bg-rose-500/20 text-rose-300 border border-rose-500/30">NO SE PUDO LEER</span>'
      : '<span class="px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">ESPERANDO A TU PC</span>'));
  el.innerHTML = state.healthFiles.map((f) => `
    <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2 text-xs">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-1.5">${badge(f)}<span class="font-mono text-[10px] text-slate-400">${esc(String(f.examDate || f.uploadedAt || '').slice(0, 10))}</span></div>
        <span class="block font-extrabold text-white truncate mt-0.5">${esc(f.title || f.name)}</span>
        ${f.status === 'error' && f.message ? `<span class="block text-[10px] text-rose-300">${esc(f.message)}</span>` : ''}
      </div>
      <div class="flex flex-col gap-1 shrink-0">
        <button onclick="openHealthFile('${esc(f.id)}')" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold text-[11px]">Ver original</button>
        <button onclick="deleteHealthFile('${esc(f.id)}', this)" class="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 hover:border-rose-500/50 text-slate-400 hover:text-rose-300 font-bold text-[10px]">Borrar</button>
      </div>
    </div>`).join('');
}

// Borrar pide dos toques: el primero cambia el boton a "¿Seguro?" por 4 segundos.
window.deleteHealthFile = async function(id, btn) {
  if (btn && btn.dataset.armed !== '1') {
    btn.dataset.armed = '1';
    btn.textContent = '¿Seguro? Tocá de nuevo';
    btn.classList.add('text-rose-300', 'border-rose-500/50');
    setTimeout(() => { if (btn.isConnected) { btn.dataset.armed = ''; btn.textContent = 'Borrar'; btn.classList.remove('text-rose-300', 'border-rose-500/50'); } }, 4000);
    return;
  }
  const base = healthFileEndpoint();
  if (!base || navigator.onLine === false) {
    showToast('⚠️ Para borrar el archivo hace falta conexión con la nube (no incluida en la plantilla).', 'amber');
    return;
  }
  try {
    const resp = await fetch(`${base}?id=${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'x-vqbit-app': '1' } });
    if (!resp.ok) throw new Error(String(resp.status));
  } catch (err) {
    showToast('⚠️ No se pudo borrar el archivo.', 'rose');
    return;
  }
  await Store.remove('health_files', id);
  if (state.medicalLabs.some((l) => l.id === 'lab_' + id)) await Store.remove('medical_labs', 'lab_' + id);
  loadStateFromStore();
  renderHealthView();
  showToast('🗑️ Archivo borrado, junto con el control que salió de él.', 'amber');
};

window.openHealthFile = function(id) {
  const base = healthFileEndpoint();
  if (!base) {
    showToast('El original se abre desde la versión con nube (no incluida en la plantilla).', 'amber');
    return;
  }
  window.open(`${base}?id=${encodeURIComponent(id)}`, '_blank');
};

window.handleHealthFileSelected = async function(event) {
  const files = Array.from(event.target.files || []);
  event.target.value = '';
  const statusEl = document.getElementById('healthFilesStatus');
  const base = healthFileEndpoint();
  if (files.length === 0) return;
  if (!base) {
    showToast('⚠️ Para subir archivos hace falta la versión con nube (no incluida en la plantilla).', 'amber');
    return;
  }
  if (navigator.onLine === false) {
    showToast('Sin internet: subí el archivo cuando vuelva la conexión.', 'amber');
    return;
  }
  let ok = 0;
  for (const file of files) {
    if (file.size > 15 * 1024 * 1024) {
      showToast(`⚠️ ${file.name} pesa más de 15 MB.`, 'amber');
      continue;
    }
    if (statusEl) statusEl.textContent = `⏳ Subiendo ${file.name}…`;
    try {
      const resp = await fetch(base, {
        method: 'POST',
        headers: { 'x-vqbit-app': '1', 'Content-Type': file.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name) },
        body: file
      });
      if (resp.ok) ok++;
      else showToast(`⚠️ No se pudo subir ${file.name} (${resp.status}).`, 'rose');
    } catch (err) {
      showToast(`⚠️ No se pudo subir ${file.name}.`, 'rose');
    }
  }
  await CloudSync.syncNow();
  loadStateFromStore();
  renderHealthFiles();
  if (statusEl) statusEl.textContent = ok ? `✅ ${ok} archivo(s) subido(s). Tu PC los lee en un par de minutos y aparecen arriba, en Controles Médicos.` : 'No se subió ningún archivo.';
  if (ok) showToast('📄 Archivo subido. Tu PC lo va a leer.');
};

window.addBiometricEntry = async function(event) {
  event.preventDefault();
  const date = document.getElementById('bioDateInput').value;
  const weightLbs = parseFloat(document.getElementById('bioWeightInput').value);
  const bodyFatVal = document.getElementById('bioFatInput').value;
  const bodyFatPct = bodyFatVal ? parseFloat(bodyFatVal) : null;
  if (!date || !weightLbs) return;

  const entry = {
    id: 'bio_' + Date.now(),
    date,
    weightLbs,
    bodyFatPct,
    notes: 'Control registrado en bitácora'
  };
  state.biometrics.unshift(entry);
  state.biometrics.sort(byDateDesc);
  await Store.put('biometrics', entry);
  event.target.reset();
  document.getElementById('bioDateInput').value = todayLocalIso();
  renderHealthView();
  showToast('⚖️ Peso y % de grasa registrados.');
};

window.addBodyMeasurementsEntry = async function(event) {
  event.preventDefault();
  const date = document.getElementById('measDateInput').value;
  const latest = state.bodyMeasurements[0] || DEFAULT_BODY_MEASUREMENTS[0];
  const entry = {
    id: 'meas_' + Date.now(),
    date,
    label: `Control ${date}`,
    waistCm: parseFloat(document.getElementById('measWaistInput').value) || latest.waistCm,
    chestCm: parseFloat(document.getElementById('measChestInput').value) || latest.chestCm,
    thighCm: parseFloat(document.getElementById('measThighInput').value) || latest.thighCm,
    bicepsCm: parseFloat(document.getElementById('measBicepsInput').value) || latest.bicepsCm,
    hipsCm: parseFloat(document.getElementById('measHipsInput').value) || latest.hipsCm,
    neckCm: parseFloat(document.getElementById('measNeckInput').value) || latest.neckCm,
    notes: 'Control registrado en bitácora'
  };
  state.bodyMeasurements.unshift(entry);
  state.bodyMeasurements.sort(byDateDesc);
  await Store.put('body_measurements', entry);
  event.target.reset();
  document.getElementById('measDateInput').value = todayLocalIso();
  renderHealthView();
  showToast('📏 Medidas corporales guardadas.');
};

window.addMedicalLabEntry = async function(event) {
  event.preventDefault();
  const date = document.getElementById('labDateInput').value;
  const title = document.getElementById('labTitleInput').value.trim();
  const summary = document.getElementById('labNotesInput').value.trim();
  if (!date || !title) return;

  const entry = { id: 'lab_' + Date.now(), date, title, summary };
  state.medicalLabs.unshift(entry);
  state.medicalLabs.sort(byDateDesc);
  await Store.put('medical_labs', entry);
  event.target.reset();
  document.getElementById('labDateInput').value = todayLocalIso();
  renderHealthView();
  showToast('🩺 Registro médico guardado.');
};

// =========================================================================
// 9. RESPALDO COMPLETO EN JSON (EXPORTAR / IMPORTAR)
// =========================================================================
let pendingBackup = null;

function renderBackupStatus() {
  const el = document.getElementById('backupStatusText');
  const badge = document.getElementById('storageModeBadge');
  if (!el || !state.dbReady) return;
  const last = Store.getSetting('last_backup');
  const lastTxt = last && last.date ? `Último backup exportado: ${last.date}` : 'Todavía no exportaste ningún backup';
  const cloudTxt = CloudSync.isConfigured() ? `Nube: ${CloudSync.provider}` : 'Nube: sin configurar (modo local)';
  el.textContent = `${state.sessions.length} sesiones • ${state.cardioActivities.length} actividades cardio • ${state.biometrics.length} controles de peso • ${lastTxt} • ${cloudTxt} • Pantalla siempre encendida: ${window.screenAwakeStatus()} • Versión ${APP_VERSION}`;
  if (badge) badge.textContent = Store.info.persisted ? 'Guardado protegido en este dispositivo' : 'Guardado en este dispositivo';
}

// Toque en el indicador de arriba: si esta en "Cloud" sincroniza ya; si quedo en
// "Local" con internet, vuelve a pasar por el inicio de sesion del sitio.
window.reconnectCloud = function() {
  if (!CloudSync.isConfigured()) return;
  const label = document.getElementById('syncText').textContent;
  if (label === 'Cloud') {
    CloudSync.syncNow();
    showToast('🔄 Sincronizando…');
    return;
  }
  if (navigator.onLine === false) {
    showToast('Sin internet: lo que cargues queda guardado acá y se copia al volver la conexión.', 'amber');
    return;
  }
  const cloud = (window.LAFITNESS_CONFIG && window.LAFITNESS_CONFIG.cloud) || {};
  const loginUrl = cloud.servidor && cloud.servidor.loginUrl;
  if (loginUrl) window.location.href = loginUrl;
  else CloudSync.syncNow();
};

// Boton "Actualizar Garmin": el telefono no llega a Garmin, asi que deja un pedido
// que atiende un servicio propio (servidor/servicio.py) y espera su respuesta.
let garminRefreshTimer = null;

window.requestGarminRefresh = async function() {
  const statusEl = document.getElementById('garminRefreshStatus');
  const btn = document.getElementById('btnGarminRefresh');
  if (!CloudSync.isConfigured()) {
    showToast('⚠️ La conexión automática con Garmin llega en la versión Ride84.', 'amber');
    return;
  }
  if (navigator.onLine === false) {
    showToast('Sin internet: no se puede actualizar Garmin.', 'amber');
    return;
  }
  const requestedAt = Date.now();
  await Store.setSetting('garmin_refresh', { requestedAt });
  await CloudSync.syncNow();
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.textContent = '⏳ Pedido enviado a tu PC. Suele tardar alrededor de un minuto…';

  let tries = 0;
  clearInterval(garminRefreshTimer);
  garminRefreshTimer = setInterval(async () => {
    tries++;
    await CloudSync.syncNow();
    const done = Store.getSetting('garmin_refresh_done');
    if (done && Number(done.requestedAt) >= requestedAt) {
      clearInterval(garminRefreshTimer);
      if (btn) btn.disabled = false;
      loadStateFromStore();
      renderCardioView();
      if (statusEl) statusEl.textContent = (done.ok ? '✅ ' : '⚠️ ') + (done.message || 'Listo.');
      showToast(done.ok ? '✅ Garmin actualizado.' : '⚠️ Tu PC no pudo traer Garmin.', done.ok ? 'emerald' : 'amber');
    } else if (tries >= 18) {
      clearInterval(garminRefreshTimer);
      if (btn) btn.disabled = false;
      if (statusEl) statusEl.textContent = '⚠️ Tu PC no respondió en 3 minutos. Puede estar apagada: el pedido queda guardado y se atiende cuando vuelva.';
    }
  }, 10000);
};

window.exportBackup = async function() {
  const fileName = `lafitness-backup-${todayLocalIso()}.json`;
  const json = JSON.stringify(Store.exportBackup(), null, 2);
  const isAppleTouch = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let shared = false;

  // En iPhone la hoja de compartir permite Guardar en Archivos, AirDrop o correo.
  if (isAppleTouch && typeof File !== 'undefined' && navigator.canShare) {
    try {
      const file = new File([json], fileName, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Backup Bitácora Gym' });
        shared = true;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  if (!shared) {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  await Store.setLocalSetting('last_backup', { date: todayLocalIso() });
  renderBackupStatus();
  showToast(`📦 Backup exportado: ${fileName}`);
};

window.handleBackupFileSelected = async function(event) {
  const file = (event.target.files || [])[0];
  event.target.value = '';
  if (!file) return;

  let parsed = null;
  try {
    parsed = JSON.parse(await file.text());
  } catch (err) {
    showToast('⚠️ El archivo no es un JSON válido.', 'rose');
    return;
  }

  try {
    const summary = Store.inspectBackup(parsed);
    const c = summary.counts;
    const when = summary.exportedAt ? ` del ${String(summary.exportedAt).slice(0, 10)}` : '';
    pendingBackup = parsed;
    document.getElementById('backupImportSummary').textContent =
      `El archivo "${file.name}"${when} trae ${c.sessions} sesiones, ${c.exercises} ejercicios, ${c.cardio_activities} actividades cardio, `
      + `${c.biometrics} controles de peso, ${c.body_measurements} de medidas y ${c.medical_labs} médicos. `
      + 'Al importar se REEMPLAZA todo lo que hay ahora en este dispositivo.';
    document.getElementById('backupImportConfirm').classList.remove('hidden');
  } catch (err) {
    pendingBackup = null;
    showToast(`⚠️ ${err && err.message ? err.message : 'No se pudo leer el backup.'}`, 'rose');
  }
};

window.cancelImportBackup = function() {
  pendingBackup = null;
  document.getElementById('backupImportConfirm').classList.add('hidden');
};

window.confirmImportBackup = async function() {
  if (!pendingBackup) return;
  try {
    await Store.importBackup(pendingBackup);
  } catch (err) {
    showToast('⚠️ No se pudo importar el backup.', 'rose');
    return;
  }
  pendingBackup = null;
  state.liveSets = {};
  Store.clearDraft();
  loadStateFromStore();
  document.getElementById('backupImportConfirm').classList.add('hidden');
  renderActiveTab();
  showToast('✅ Backup importado. La bitácora quedó como en el archivo.');
};

// =========================================================================
// 10. DATOS LOCALES, BORRADOR EN CURSO Y ARRANQUE DE LA APP
// =========================================================================
function seedDatabase(fresh) {
  const copy = (list) => JSON.parse(JSON.stringify(list));
  fresh.collections.exercises = copy(DEFAULT_EXERCISES);
  fresh.collections.sessions = copy(DEFAULT_SESSIONS);
  fresh.collections.cardio_activities = copy(DEFAULT_CARDIO_ACTIVITIES);
  fresh.collections.biometrics = copy(DEFAULT_BIOMETRICS);
  fresh.collections.body_measurements = copy(DEFAULT_BODY_MEASUREMENTS);
  fresh.collections.medical_labs = copy(DEFAULT_MEDICAL_LABS);
}

function loadStateFromStore() {
  state.exercises = Store.all('exercises');
  state.sessions = Store.all('sessions').sort(byDateDesc);
  state.cardioActivities = Store.all('cardio_activities').sort(byDateDesc);
  state.biometrics = Store.all('biometrics').sort(byDateDesc);
  state.bodyMeasurements = Store.all('body_measurements').sort(byDateDesc);
  state.medicalLabs = Store.all('medical_labs').sort(byDateDesc);
  state.foodLog = Store.all('food_log').sort(byDateDesc);
  state.plannedEvents = Store.all('planned_events').sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  state.garminDaily = Store.all('garmin_daily').sort(byDateDesc);
  state.coachNotes = Store.all('coach_notes').sort(byDateDesc);
  state.coachChat = Store.all('coach_chat').sort((a, b) => String(a.id).localeCompare(String(b.id)));
  state.healthFiles = Store.all('health_files').sort((a, b) => String(b.uploadedAt || '').localeCompare(String(a.uploadedAt || '')));
  const garminCfg = Store.getSetting('garmin_config');
  state.garminIcsUrl = (garminCfg && garminCfg.icsUrl) || '';
}

function renderActiveTab() {
  if (state.activeTab === 'workout') renderWorkoutView();
  if (state.activeTab === 'cardio') renderCardioView();
  if (state.activeTab === 'history') renderHistoryView();
  if (state.activeTab === 'health') renderHealthView();
}

// El entrenamiento en curso (pesos, reps y series marcadas) se guarda en cada
// toque: si el iPhone cierra la app a mitad de rutina, al volver sigue igual.
function persistDraft() {
  if (!state.dbReady) return;
  const notesEl = document.getElementById('workoutNotesInput');
  Store.saveDraft({ date: todayLocalIso(), liveSets: state.liveSets, notes: notesEl ? notesEl.value : '' });
}

function restoreDraft() {
  const draft = Store.loadDraft();
  if (!draft || draft.date !== todayLocalIso() || !draft.liveSets) {
    Store.clearDraft();
    return;
  }
  for (const ex of state.exercises) {
    const saved = draft.liveSets[ex.id];
    if (Array.isArray(saved) && saved.length > 0) {
      state.liveSets[ex.id] = saved.map((s) => ({
        weight: Number(s.weight) || 0,
        reps: Number(s.reps) || 0,
        completed: !!s.completed,
        isPr: !!s.isPr
      }));
    }
  }
  const notesEl = document.getElementById('workoutNotesInput');
  if (notesEl && draft.notes) notesEl.value = draft.notes;
}

// Encabezado, banner y fechas por defecto segun el dia real (en el original
// estaban fijos al miercoles 9 de diciembre).
let lastDayApplied = '';

function applyTodayContext() {
  const now = new Date();
  const dow = now.getDay();
  const todayIso = todayLocalIso();
  const isUpperDay = dow === 1 || dow === 3 || dow === 5;
  const plan = isUpperDay
    ? 'Tren Superior (L-X-V)'
    : ((dow === 2 || dow === 4) ? 'Piernas PM (Próx. Fase)' : 'Ciclismo / Descanso');

  const headerDateEl = document.getElementById('headerDateText');
  if (headerDateEl) headerDateEl.textContent = `${DAY_NAMES[dow]} ${now.getDate()} ${MONTH_SHORT[now.getMonth()]} • ${plan}`;

  const bannerEl = document.getElementById('bannerTodayText');
  if (bannerEl) bannerEl.textContent = isUpperDay ? `Hoy ${DAY_NAMES[dow].toLowerCase()} toca` : 'Lunes, miércoles y viernes toca';

  ['workoutDateInput', 'inputCardioDate', 'bioDateInput', 'measDateInput', 'labDateInput'].forEach((id) => {
    const el = document.getElementById(id);
    if (el && (!el.value || el.value === lastDayApplied)) el.value = todayIso;
  });
  lastDayApplied = todayIso;
}

// Pantalla siempre encendida mientras la app esta abierta (Screen Wake Lock). iOS la suelta
// sola al salir de la app o bloquear el telefono: se vuelve a pedir al volver y al tocar.
let wakeLock = null;
async function keepScreenOn() {
  if (wakeLock || document.hidden || !('wakeLock' in navigator)) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch (err) {
    wakeLock = null;
  }
}
window.screenAwakeStatus = () => (!('wakeLock' in navigator) ? 'no disponible en este equipo' : (wakeLock ? 'activa' : 'inactiva'));

async function bootApp() {
  const syncTextEl = document.getElementById('syncText');
  if (window.navigator.standalone === true) document.documentElement.classList.add('instalada');
  applyTodayContext();
  updateTimerDisplay();

  await Store.init({ appId: APP_ID, seed: seedDatabase });
  loadStateFromStore();
  state.dbReady = true;
  restoreDraft();

  switchMainTab('workout');
  const dowBoot = new Date().getDay();
  selectRoutine(dowBoot === 2 || dowBoot === 4 ? 'legs_tue_thu' : 'upper');   // martes y jueves abre en piernas
  if (syncTextEl) syncTextEl.textContent = 'Local';

  const notesEl = document.getElementById('workoutNotesInput');
  if (notesEl) notesEl.addEventListener('input', persistDraft);

  keepScreenOn();
  document.addEventListener('pointerdown', keepScreenOn, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (restInterval) tickRestTimer();
    keepScreenOn();
    const dayBefore = lastDayApplied;
    applyTodayContext();
    // Cambio de dia con la app abierta: los ejercicios con dia fijo se acomodan solos.
    if (dayBefore && dayBefore !== lastDayApplied && state.activeTab === 'workout') renderWorkoutView();
  });

  // Nube opcional: si no esta configurada (o falla) la app sigue en modo local.
  CloudSync.start({
    onStatus: (label) => {
      if (syncTextEl) syncTextEl.textContent = label;
      renderBackupStatus();
    },
    onRemoteChange: () => {
      loadStateFromStore();
      renderActiveTab();
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootApp);
} else {
  bootApp();
}

