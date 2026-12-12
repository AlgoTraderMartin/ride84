// =============================================================================
// seed.js - Datos con los que nace la app en un telefono nuevo.
// PLANTILLA VACIA: solo trae el catalogo de ejercicios de ejemplo.
// Perfil, medidas, controles medicos y sesiones empiezan vacios: cada persona
// carga lo suyo y queda guardado SOLO en su telefono.
// =============================================================================

export const DEFAULT_EXERCISES = [
  {
    id: 'ex_lat_pulldown',
    routine: 'upper',
    name: 'Lat Pulldowns (Jalón al Pecho)',
    muscle: 'Espalda • Dorsal Ancho',
    targetSets: 3,
    targetReps: '10–12',
    defaultWeight: 120,
    notes: 'Agarre prono ancho, pecho alto y espalda neutra; exhala al bajar la barra sin arquear el abdomen.'
  },
  {
    id: 'ex_seated_row',
    routine: 'upper',
    name: 'Seated Cable Rows (Remo Sentado)',
    muscle: 'Espalda Media • Postura',
    targetSets: 3,
    targetReps: '10–12',
    defaultWeight: 115,
    notes: 'Apoya bien los pies, retrae escápulas sin balancear el torso; clave para sostener postura aerodinámica en bici.'
  },
  {
    id: 'ex_shoulder_press',
    routine: 'upper',
    name: 'Converging Shoulder Press (Máquina)',
    muscle: 'Hombros • Deltoide Anterior',
    targetSets: 3,
    targetReps: '10–12',
    defaultWeight: 70,
    notes: 'Espalda apoyada completa en el respaldo; exhala al empujar arriba para evitar presión intraabdominal.'
  },
  {
    id: 'ex_lateral_raises',
    routine: 'upper',
    name: 'Lateral Raises (Elevaciones Laterales)',
    muscle: 'Hombros • Deltoide Lateral',
    targetSets: 3,
    targetReps: '12–15',
    defaultWeight: 15,
    notes: 'Mancuernas controladas hasta altura de hombro, codos ligeramente flexionados, sin impulso de cintura.'
  },
  {
    id: 'ex_triceps_pushdown',
    routine: 'upper',
    name: 'Triceps Pushdowns (Polea Alta)',
    muscle: 'Brazos • Tríceps',
    targetSets: 3,
    targetReps: '12',
    defaultWeight: 55,
    notes: 'Codos pegados al costado; excelente transferencia para aguantar apoyado sobre manillar y drops en ruta.'
  },
  {
    id: 'ex_ez_bar_curl',
    routine: 'upper',
    name: 'EZ-Bar Curls (Curl con Barra Z)',
    muscle: 'Brazos • Bíceps',
    targetSets: 3,
    targetReps: '10–12',
    defaultWeight: 50,
    notes: 'Muñecas neutras en barra Z, recorrido limpio sin echar los hombros hacia atrás.'
  },
  {
    id: 'ex_hammer_curls',
    routine: 'upper',
    name: 'Hammer Curls (Curl Martillo)',
    muscle: 'Brazos • Braquial y Antebrazo',
    targetSets: 3,
    targetReps: '10–12',
    defaultWeight: 25,
    notes: 'Agarre neutro con mancuernas; fortalece agarre y antebrazos para los relevos y sprints.'
  },
  {
    id: 'ex_dips',
    routine: 'upper',
    name: 'Dips (Fondos en Paralelas / Máquina)',
    muscle: 'Cierre Torso • Pecho y Tríceps',
    targetSets: 3,
    targetReps: '10–12',
    defaultWeight: 0,
    notes: 'Al final de pesas (hombros ya calientes) y justo antes de Barras y Core; exhala al subir.'
  },
  {
    id: 'ex_pullups_parciales',
    routine: 'upper',
    name: 'Barras / Pull-ups Parciales (Progresión desde Colgado)',
    muscle: 'Cierre Torso • Espalda y Agarre',
    targetSets: 3,
    targetReps: '6–10',
    defaultWeight: 0,
    notes: 'Justo después de Dips y antes de Planks: cuélgate firme, activa escápulas y sube controlado el tramo que domines sin balanceo.'
  },
  {
    id: 'ex_planks',
    routine: 'upper',
    name: 'Planks (Plancha Isométrica Segura)',
    muscle: 'Core Final • Estabilidad Lumbar',
    targetSets: 3,
    targetReps: '40–45 seg',
    defaultWeight: 0,
    notes: 'Cierre de sesión tras Dips y Barras: apoyo en antebrazos, respiración continua (cero crunches).'
  },
  {
    id: 'ex_legs_press_planned',
    routine: 'legs_tue_thu',
    name: 'Leg Press 45° (Planificado Mar/Jue PM)',
    muscle: 'Piernas • Cuádriceps y Glúteo (Próxima Fase)',
    targetSets: 3,
    targetReps: '10–12',
    defaultWeight: 220,
    notes: 'Reservado para Martes y Jueves por la tarde cuando iniciemos la fase de piernas.'
  },
  {
    id: 'ex_legs_squats_planned',
    routine: 'legs_tue_thu',
    name: 'Squats Controladas (Planificado Mar/Jue PM)',
    muscle: 'Piernas • Cadena Posterior (Próxima Fase)',
    targetSets: 3,
    targetReps: '10',
    defaultWeight: 115,
    notes: 'Reservado para Martes y Jueves por la tarde; exhalar al subir sin comprimir abdomen.'
  },
  {
    id: 'ex_custom_facepull',
    routine: 'custom',
    name: 'Face Pulls en Polea Alta',
    muscle: 'Espalda Alta • Manguito Rotador',
    targetSets: 3,
    targetReps: '15',
    defaultWeight: 40,
    notes: 'Abre hombros y corrige postura tras horas acoplado en la bicicleta.'
  }
];

export const DEFAULT_CARDIO_ACTIVITIES = [];

export const DEFAULT_BIOMETRICS = [];

export const DEFAULT_BODY_MEASUREMENTS = [];

export const DEFAULT_MEDICAL_LABS = [];

export const DEFAULT_PROFILE = {
  name: '',
  birthDate: '',
  heightFeet: null,
  heightInches: null,
  heightCm: null,
  dietType: '',
  conditions: ''
};

export const DEFAULT_SESSIONS = [];
