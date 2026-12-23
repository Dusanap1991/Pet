import { BEDS, HEADS, KEYBOARDS } from './growth';
import { WORK_MODES, type WorkMode } from './work';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Ambient, BedKind, Coat, CornerThing, CuyCoat, DogStyle, HeadKind, KeyboardKind, PetSize, Species } from '../shared/types';

export interface Settings {
  size: PetSize;
  breakReminders: boolean;
  breakEveryMin: number;
  waterReminders: boolean;
  waterEveryMin: number;
  /** macOS: esconderse solo cuando hay una app en pantalla completa. */
  hideOnFullscreen: boolean;
  /** Nombre del perro ('' = sin nombre). */
  name: string;
  sound: boolean;
  /** Dirección iCal del calendario ('' = sin calendario). */
  calendarUrl: string;
  meetingLeadMin: number;
  /** Carpeta a la que mover archivos soltados sobre el perro ('' = preguntar). */
  dropFolder: string;
  deviceAlerts: boolean;
  taskNudges: boolean;
  /** Durante una reunión del calendario, los avisos esperan a que termine. */
  quietInMeetings: boolean;
  /** Atajos de teclado globales. */
  shortcuts: boolean;
  endOfDay: boolean;
  /** "HH:MM". */
  endOfDayTime: string;
  weeklySummary: boolean;
  lateNight: boolean;
  /** Regla 20-20-20 para la vista. */
  eyeBreaks: boolean;
  weatherCity: string;
  weatherPlace: { name: string; lat: number; lon: number } | null;
  costumes: boolean;
  coat: Coat;
  style: DogStyle;
  /** Vasos de agua al día. */
  waterGoal: number;
  ambient: Ambient;
  /** El sonido ambiente solo suena durante el foco. */
  ambientFocusOnly: boolean;
  dailyQuote: boolean;
  /** Mostrar junto al perro cuánto queda del foco o del Pomodoro. */
  showTimer: boolean;
  /** Leer los avisos en voz alta. */
  speak: boolean;
  postureReminders: boolean;
  /** Cuándo se pone a escribir contigo. */
  workMode: WorkMode;
  /** Lentes al trabajar, audífonos en las reuniones y gorro de dormir. */
  gear: boolean;
  /** De vez en cuando se asoma a verte o te da un besito. */
  surprises: boolean;
  head: HeadKind;
  keyboard: KeyboardKind;
  bed: BedKind;
  /** Sus cosas: ¿siempre a la vista?, o cada una aparece cuando la necesita y después se va. */
  thingsAlways: boolean;
  /** Cuáles tiene (las demás no aparecen nunca). */
  showBed: boolean;
  showBowl: boolean;
  showWater: boolean;
  showToy: boolean;
  /** Dónde va su rincón: 0 = izquierda, 1 = derecha. */
  cornerX: number;
  /** Primer día juntos ("AAAA-MM-DD"), para el aniversario. */
  firstDay: string;
  /** Puntos de entrenamiento (órdenes cumplidas). */
  trainingPoints: number;
  /** Perro o cuy, y el color del cuy. */
  species: Species;
  cuyCoat: CuyCoat;
  /** Compilación con que se abrió la última vez (para contar que se actualizó). */
  lastBuild: number;
  /** Pantalla donde vive el perro; sin valor, la principal. */
  displayId?: number;
}

export const DEFAULT_SETTINGS: Settings = {
  size: 'm',
  breakReminders: true,
  breakEveryMin: 50,
  waterReminders: true,
  waterEveryMin: 45,
  hideOnFullscreen: true,
  name: '',
  sound: false,
  calendarUrl: '',
  meetingLeadMin: 5,
  dropFolder: '',
  deviceAlerts: true,
  taskNudges: true,
  quietInMeetings: true,
  shortcuts: true,
  endOfDay: true,
  endOfDayTime: '18:00',
  weeklySummary: true,
  lateNight: true,
  eyeBreaks: false,
  weatherCity: '',
  weatherPlace: null,
  costumes: true,
  coat: 'red',
  style: 'photo',
  waterGoal: 8,
  ambient: 'off',
  ambientFocusOnly: true,
  dailyQuote: true,
  showTimer: true,
  speak: false,
  postureReminders: false,
  workMode: 'apps',
  gear: true,
  surprises: true,
  head: 'none',
  keyboard: 'pastel',
  bed: 'classic',
  thingsAlways: false,
  showBed: true,
  showBowl: true,
  showWater: true,
  showToy: true,
  cornerX: 1,
  firstDay: '',
  trainingPoints: 0,
  species: 'dog',
  cuyCoat: 'tricolor',
  lastBuild: 0,
};

export const WATER_GOALS = [6, 8, 10, 12] as const;

export const COATS: [Coat, string][] = [
  ['red', 'Colorado'],
  ['blacktan', 'Negro y fuego'],
  ['chocolate', 'Chocolate'],
  ['cream', 'Crema'],
  ['dapple', 'Arlequín'],
];

export const BREAK_CHOICES = [30, 50, 90] as const;
export const WATER_CHOICES = [30, 45, 60, 90] as const;
export const MEETING_LEAD_CHOICES = [1, 5, 10, 15] as const;
export const SPECIES: [Species, string][] = [['dog', 'Perro salchicha'], ['cuy', 'Cuy']];
export const CUY_COATS: [CuyCoat, string][] = [
  ['tricolor', 'Tricolor'],
  ['canela', 'Canela'],
  ['dorado', 'Dorado'],
  ['negro', 'Negro y blanco'],
  ['gris', 'Gris'],
  ['blanco', 'Blanco (ilustrado)'],
];
export const STYLES: [DogStyle, string][] = [['photo', 'Realista'], ['2d', 'Dibujo'], ['3d', '3D']];
export const MAX_NAME = 24;

/** Sus cosas, con el ajuste que las muestra o las quita. */
export const THINGS: { id: CornerThing; key: 'showBed' | 'showBowl' | 'showWater' | 'showToy'; label: string }[] = [
  { id: 'bed', key: 'showBed', label: 'Cama y sofá' },
  { id: 'bowl', key: 'showBowl', label: 'Plato de comida' },
  { id: 'water', key: 'showWater', label: 'Agua (plato o bebedero)' },
  { id: 'toy', key: 'showToy', label: 'Juguete' },
];

export const thingsShown = (s: Settings): CornerThing[] => THINGS.filter((t) => s[t.key]).map((t) => t.id);

/** Acepta cualquier cosa leída del disco y devuelve una configuración válida. */
export function sanitizeSettings(raw: unknown): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS };
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Record<string, unknown>;
  if (r.size === 's' || r.size === 'm' || r.size === 'l') out.size = r.size;
  if (typeof r.breakReminders === 'boolean') out.breakReminders = r.breakReminders;
  if (typeof r.breakEveryMin === 'number' && r.breakEveryMin >= 5 && r.breakEveryMin <= 240) {
    out.breakEveryMin = Math.round(r.breakEveryMin);
  }
  if (typeof r.waterReminders === 'boolean') out.waterReminders = r.waterReminders;
  if (typeof r.waterEveryMin === 'number' && r.waterEveryMin >= 5 && r.waterEveryMin <= 240) {
    out.waterEveryMin = Math.round(r.waterEveryMin);
  }
  if (typeof r.hideOnFullscreen === 'boolean') out.hideOnFullscreen = r.hideOnFullscreen;
  if (typeof r.name === 'string') out.name = r.name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  if (typeof r.sound === 'boolean') out.sound = r.sound;
  if (typeof r.calendarUrl === 'string' && r.calendarUrl.length <= 2000) out.calendarUrl = r.calendarUrl.trim();
  if (typeof r.meetingLeadMin === 'number' && (MEETING_LEAD_CHOICES as readonly number[]).includes(r.meetingLeadMin)) {
    out.meetingLeadMin = r.meetingLeadMin;
  }
  if (typeof r.dropFolder === 'string' && (r.dropFolder === '' || path.isAbsolute(r.dropFolder))) out.dropFolder = r.dropFolder;
  if (typeof r.deviceAlerts === 'boolean') out.deviceAlerts = r.deviceAlerts;
  if (typeof r.taskNudges === 'boolean') out.taskNudges = r.taskNudges;
  for (const key of ['quietInMeetings', 'shortcuts', 'endOfDay', 'weeklySummary', 'lateNight', 'eyeBreaks', 'costumes'] as const) {
    if (typeof r[key] === 'boolean') out[key] = r[key] as boolean;
  }
  if (typeof r.endOfDayTime === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(r.endOfDayTime.trim())) out.endOfDayTime = r.endOfDayTime.trim();
  if (typeof r.weatherCity === 'string') out.weatherCity = r.weatherCity.replace(/\s+/g, ' ').trim().slice(0, 80);
  const place = r.weatherPlace as Record<string, unknown> | null | undefined;
  if (place && typeof place.name === 'string' && typeof place.lat === 'number' && typeof place.lon === 'number') {
    out.weatherPlace = { name: place.name.slice(0, 120), lat: place.lat, lon: place.lon };
  }
  if (COATS.some(([id]) => id === r.coat)) out.coat = r.coat as Coat;
  if (r.style === '2d' || r.style === '3d' || r.style === 'photo') out.style = r.style;
  if (typeof r.waterGoal === 'number' && (WATER_GOALS as readonly number[]).includes(r.waterGoal)) out.waterGoal = r.waterGoal;
  if (r.ambient === 'off' || r.ambient === 'rain' || r.ambient === 'waves' || r.ambient === 'brown') out.ambient = r.ambient;
  if (typeof r.ambientFocusOnly === 'boolean') out.ambientFocusOnly = r.ambientFocusOnly;
  if (typeof r.dailyQuote === 'boolean') out.dailyQuote = r.dailyQuote;
  if (typeof r.showTimer === 'boolean') out.showTimer = r.showTimer;
  if (typeof r.speak === 'boolean') out.speak = r.speak;
  if (WORK_MODES.some(([id]) => id === r.workMode)) out.workMode = r.workMode as WorkMode;
  if (HEADS.some(({ id }) => id === r.head)) out.head = r.head as HeadKind;
  if (KEYBOARDS.some(({ id }) => id === r.keyboard)) out.keyboard = r.keyboard as KeyboardKind;
  if (BEDS.some(({ id }) => id === r.bed)) out.bed = r.bed as BedKind;
  if (typeof r.gear === 'boolean') out.gear = r.gear;
  if (typeof r.surprises === 'boolean') out.surprises = r.surprises;
  // Antes se escondía todo el rincón junto: quien lo tenía escondido sigue sin cama ni juguete.
  if (r.corner === false) out.showBed = out.showToy = false;
  for (const key of ['thingsAlways', 'showBed', 'showBowl', 'showWater', 'showToy'] as const) {
    if (typeof r[key] === 'boolean') out[key] = r[key] as boolean;
  }
  if (typeof r.cornerX === 'number' && r.cornerX >= 0 && r.cornerX <= 1) out.cornerX = r.cornerX;
  if (typeof r.postureReminders === 'boolean') out.postureReminders = r.postureReminders;
  if (typeof r.firstDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.firstDay)) out.firstDay = r.firstDay;
  if (typeof r.trainingPoints === 'number' && r.trainingPoints >= 0) out.trainingPoints = Math.min(1000, Math.round(r.trainingPoints));
  if (SPECIES.some(([id]) => id === r.species)) out.species = r.species as Species;
  if (CUY_COATS.some(([id]) => id === r.cuyCoat)) out.cuyCoat = r.cuyCoat as CuyCoat;
  if (typeof r.lastBuild === 'number' && Number.isInteger(r.lastBuild) && r.lastBuild >= 0) out.lastBuild = r.lastBuild;
  if (typeof r.displayId === 'number' && Number.isFinite(r.displayId)) out.displayId = r.displayId;
  return out;
}

export function loadSettings(file: string): Settings {
  try {
    return sanitizeSettings(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(file: string, settings: Settings): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(settings, null, 2));
  } catch (err) {
    console.error('No se pudo guardar la configuración:', err);
  }
}
