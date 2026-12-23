import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  net,
  powerMonitor,
  screen,
  shell,
  Tray,
  type IpcMainEvent,
  type MenuItemConstructorOptions,
  type Display,
  type Rectangle,
} from 'electron';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { Ambient, DogCommand, PetEvent, PetReport, PetSize, RestKind, Species } from '../shared/types';
import { ActivityTracker } from './activity';
import { FocusSession } from './focus';
import { Achievements, type Achievement, type Counter } from './achievements';
import { MeetingAlerts, currentMeeting, normalizeCalendarUrl, parseCalendar, type Meeting } from './calendar';
import { DeviceMonitor, type DeviceAlert } from './device';
import { cleanPaths, moveFiles } from './files';
import { BEDS, Growth, HEADS, KEYBOARDS, hasPrize, type Prize } from './growth';
import { HabitStore } from './habits';
import { WORK_MODES, WorkTracker, watchWork } from './work';
import { isFullscreen, watchWindows, type WindowRect } from './fullscreen';
import { Mood, foodLabel, joyLabel } from './mood';
import { Pomodoro, POMODORO } from './pomodoro';
import { quoteOfDay } from './quotes';
import { formatNumber } from './calc';
import { CountdownStore, daysUntil, together } from './countdowns';
import { findMove, movesFor, nextRest } from './moves';
import { VIDEO_FILTER } from '../shared/coats';
import { commandMenu, levelUp, obeyChance, trainingLevel } from './training';
import { SNOOZE_CHOICES, Snooze } from './snooze';
import { refreshShortcutIcons, shortcutPaths } from './shortcuts';
import { parseQuick } from './quick';
import { ReminderStore, parseRequest, repeatLabel } from './reminders';
import { DailyTrigger, FRIDAY, WEEKDAYS, parseHHMM } from './schedule';
import { StatsStore } from './stats';
import { forecastUrl, geocodeUrl, parseForecast, parsePlace, weatherMessage, type Place } from './weather';
import { isSouthern, outfitFor } from '../shared/season';
import { TaskNudger, TaskStore } from './tasks';
import { canAutoRestart, checkForUpdate } from './updater';
import { WaterReminder } from './water';
import { BREAK_CHOICES, COATS, CUY_COATS, SPECIES, STYLES, WATER_CHOICES, WATER_GOALS, loadSettings, sanitizeSettings, saveSettings, type Settings, THINGS, thingsShown } from './settings';
import { dayKey } from './store';

declare const __PET_BUILD__: number;
declare const __PET_VERSION__: string;

const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';

const FOCUS_CHOICES = [15, 25, 45];
const TIMER_CHOICES = [5, 10, 15, 20, 30, 45, 60];
const HIDE_CHOICES: [number, string][] = [[30, '30 minutos'], [60, '1 hora'], [120, '2 horas']];
const SIZES: [PetSize, string][] = [['s', 'Chico'], ['m', 'Mediano'], ['l', 'Grande']];
/** Cada cuánto se mira dónde está el cursor para saber si está sobre el perro. */
const CURSOR_POLL_MS = 33;
const UPDATE_CHECK_MS = 6 * 60 * 60 * 1000;
const CALENDAR_REFRESH_MS = 10 * 60 * 1000;
const HUNGER_NUDGE_MS = 90 * 60 * 1000;

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let settings: Settings;
let settingsFile = '';
let rendererReady = false;
let bounds: Rectangle = { x: 0, y: 0, width: 0, height: 0 };
let lastCursorX = NaN;
let lastCursorY = NaN;
let lastFocusMin = -1;
let dragging = false;
/** Compilación ya descargada que se aplicará al reiniciar. */
let updateReady: number | null = null;
let checkingUpdate = false;
let cursorTimer: NodeJS.Timeout | undefined;
let activityTimer: NodeJS.Timeout | undefined;

const tracker = new ActivityTracker();
const focus = new FocusSession();
let water: WaterReminder;
let reminders: ReminderStore;
let reminderWin: BrowserWindow | null = null;

/** Lo escondiste tú desde el menú; `hideUntil` es cuándo vuelve solo (null = hasta que lo llames). */
let userHidden = false;
let hideUntil: number | null = null;
/** Hay una app en pantalla completa sobre la pantalla del perro (solo se detecta en macOS). */
/** Trabaja contigo: cuándo escribe, y hasta cuándo si se lo pediste desde el menú. */
const work = new WorkTracker();
let stopWork: (() => void) | null = null;
let soloUntil = 0;
/** Descansa contigo: cómo, hasta cuándo y si empezó sola con el fin de un foco (escribir la termina). */
let resting: { kind: RestKind; until: number; soft: boolean } | null = null;
let lastRest: RestKind | null = null;
let workSent = '';
let fullscreenNow = false;
let fullscreenClear: NodeJS.Timeout | undefined;
let lastWindows: WindowRect[] = [];
/** Avisos que llegaron mientras estaba escondido por pantalla completa; se entregan al volver. */
let held: PetEvent[] = [];

let stats: StatsStore;
let tasks: TaskStore;
let mood: Mood;
const nudger = new TaskNudger();
const device = new DeviceMonitor();
const meetingAlerts = new MeetingAlerts();
let meetings: Meeting[] = [];
let calendarFetchedAt = 0;
let battery: { level: number; charging: boolean } | null = null;
let lastWaterAt = 0;
let lastHungerNudge = 0;
let lastPlayReport = 0;
let lastMoodSent = '';
let currentDay = '';
let ballOut = false;
const panels: Partial<Record<PanelKind, BrowserWindow>> = {};
type PanelKind = 'day' | 'settings' | 'quick' | 'notes' | 'moves';

const pomodoro = new Pomodoro();
let achievements: Achievements;
let growth: Growth;
let eyes: WaterReminder;
const endOfDay = new DailyTrigger(180, WEEKDAYS);
const weekly = new DailyTrigger(300, FRIDAY);
const lateNight = new DailyTrigger(240);
const morningWeather = new DailyTrigger(360);
/** Avisos que llegaron durante una reunión; se entregan juntos al terminar. */
let meetingHeld: string[] = [];
let wasInMeeting = false;
let callSent = false;
let earlyCountedDay = '';
let shortcutsOk = true;
let habits: HabitStore;
let ambientNow: Ambient = 'off';
/** "No molestar" activo hasta esta hora (ms), o null. */
let dndUntil: number | null = null;
let lastTimerKey = '';
const morningQuote = new DailyTrigger(360);
/** Cola de mensajes: si llegan dos casi juntos, el segundo espera a que se alcance a leer el primero. */
const noticeQueue: string[] = [];
let lastNoticeAt = 0;
let noticeTimer: NodeJS.Timeout | undefined;
const NOTICE_GAP_MS = 7000;
const NOTES_MAX = 100_000;
let countdowns: CountdownStore;
let posture: WaterReminder;
const dailyEvents = new DailyTrigger(600);
/** Cuándo obedeció la última orden: un premio poco después le enseña el doble. */
let lastObeyAt = 0;
/** El último recordatorio que sonó (para posponerlo). */
const snooze = new Snooze();
/** Desde cuándo no hay nadie en el equipo (ms), o null. */
let awayFrom: number | null = null;

const SHORTCUTS = { note: 'Control+Alt+N', focus: 'Control+Alt+F', pet: 'Control+Alt+P', come: 'Control+Alt+V' } as const;
const AMBIENTS: [Ambient, string][] = [['off', 'Apagado'], ['rain', 'Lluvia'], ['waves', 'Olas'], ['brown', 'Ruido marrón']];
const MOOD_EMOJI = ['', '😞', '😕', '😐', '🙂', '😄'];

// ------------------------------------------------------------- ventana

function send(event: PetEvent): void {
  if (win && !win.isDestroyed() && rendererReady) win.webContents.send('pet:event', event);
}

function isFromPet(event: IpcMainEvent): boolean {
  return win !== null && !win.isDestroyed() && event.sender === win.webContents;
}

/**
 * Una ventana transparente del tamaño del área de trabajo de la pantalla
 * principal. Deja pasar todos los clics salvo cuando el cursor está sobre el
 * perro (lo decide la ventana y avisa con `pet:set-interactive`).
 */
/** La pantalla donde vive el perro; si ya no está conectada, la principal. */
function currentDisplay(): Display {
  const saved = screen.getAllDisplays().find((d) => d.id === settings.displayId);
  return saved ?? screen.getPrimaryDisplay();
}

function moveToDisplay(display: Display): void {
  if (!win || win.isDestroyed()) return;
  settings = { ...settings, displayId: display.id };
  saveSettings(settingsFile, settings);
  bounds = display.workArea;
  // Dos veces: entre pantallas con distinta escala la primera puede quedar con el tamaño equivocado.
  win.setBounds(bounds);
  win.setBounds(bounds);
  lastCursorX = NaN;
  updateFullscreen();
  refreshTray();
}

function createWindow(): void {
  bounds = currentDisplay().workArea;
  rendererReady = false;

  win = new BrowserWindow({
    ...bounds,
    show: false,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    // No roba el foco de la app en la que estás trabajando.
    focusable: false,
    acceptFirstMouse: true,
    alwaysOnTop: true,
    ...(isMac ? { type: 'panel' } : {}),
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      // Los ladridos suenan sin que tengas que hacer clic antes.
      autoplayPolicy: 'no-user-gesture-required',
      devTools: !app.isPackaged,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true);

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());

  win.once('ready-to-show', () => {
    applyVisibility();
    // El perro llegó a mostrarse: la actualización en uso queda confirmada como sana.
    fs.rmSync(path.join(updateRoot(), 'pending'), { force: true });
  });
  win.on('closed', () => {
    win = null;
    rendererReady = false;
  });

  void win.loadFile(path.join(__dirname, '../renderer/index.html'));
}

function fitToDisplay(): void {
  if (!win || win.isDestroyed()) return;
  bounds = currentDisplay().workArea;
  win.setBounds(bounds);
  refreshTray();
}

function hiddenByFullscreen(): boolean {
  return settings.hideOnFullscreen && fullscreenNow;
}

/** Muestra u oculta la ventana según lo que pediste y si hay algo en pantalla completa. */
function applyVisibility(): void {
  if (!win || win.isDestroyed()) return;
  const want = !userHidden && !hiddenByFullscreen();
  if (want && !win.isVisible()) {
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver');
  } else if (!want && win.isVisible()) {
    if (huntTimer) stopHunt();
    win.hide();
  }
  if (want && held.length > 0) {
    const pending = held;
    held = [];
    setTimeout(() => pending.forEach(send), 800);
  }
  refreshTray();
}

function showPet(): void {
  userHidden = false;
  hideUntil = null;
  applyVisibility();
}

/** `minutes` null = hasta que lo llames. */
function hidePet(minutes: number | null): void {
  userHidden = true;
  hideUntil = minutes === null ? null : Date.now() + minutes * 60_000;
  applyVisibility();
}

/** Un aviso que pediste: el perro aparece para darlo, salvo que haya algo en pantalla completa (espera a que termine). */
function notify(event: PetEvent): void {
  if (hiddenByFullscreen()) {
    if (held.length < 10) held.push(event);
    return;
  }
  showPet();
  send(event);
}

function updateFullscreen(): void {
  const display = currentDisplay();
  const now = isFullscreen(lastWindows, display.bounds, display.workArea);
  if (now) {
    clearTimeout(fullscreenClear);
    fullscreenClear = undefined;
    if (!fullscreenNow) {
      fullscreenNow = true;
      applyVisibility();
    }
  } else if (fullscreenNow && !fullscreenClear) {
    // Espera un poco antes de volver: en pantalla completa la barra de menú aparece un instante al acercar el cursor.
    fullscreenClear = setTimeout(() => {
      fullscreenClear = undefined;
      fullscreenNow = false;
      applyVisibility();
    }, 3000);
  }
}

// -------------------------------------------------------- recordatorios

/** Ícono de las ventanas en Windows (en Mac lo pone el sistema). Así también cambia al actualizarse. */
function windowIcon(): { icon?: string } {
  return isMac ? {} : { icon: path.join(__dirname, '../assets/icon.png') };
}

/** Windows, app ya instalada: los accesos directos pasan a usar el ícono de esta versión. */
function refreshIcons(): void {
  if (!isWin || !app.isPackaged) return;
  try {
    // En la carpeta de datos: la de la actualización cambia de nombre con cada versión.
    const bytes = fs.readFileSync(path.join(__dirname, '../assets/icon.ico'));
    const mark = createHash('sha256').update(bytes).digest('hex').slice(0, 8);
    const icon = path.join(app.getPath('userData'), `icon-${mark}.ico`);
    if (!fs.existsSync(icon)) fs.writeFileSync(icon, bytes);
    refreshShortcutIcons(shortcutPaths(app.getPath('appData'), app.getPath('desktop')), process.execPath, icon, {
      exists: (f) => fs.existsSync(f),
      read: (f) => shell.readShortcutLink(f),
      setIcon: (f, i) => shell.writeShortcutLink(f, 'update', { target: process.execPath, icon: i, iconIndex: 0 }),
    });
  } catch (err) {
    console.error('No se pudo cambiar el ícono de los accesos directos:', err);
  }
}

function openReminderForm(): void {
  if (reminderWin && !reminderWin.isDestroyed()) {
    reminderWin.show();
    reminderWin.focus();
    return;
  }
  reminderWin = new BrowserWindow({
    width: 450,
    height: 420,
    useContentSize: true,
    ...windowIcon(),
    title: 'Nuevo recordatorio',
    show: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/reminder.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
    },
  });
  reminderWin.setMenuBarVisibility(false);
  reminderWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  reminderWin.webContents.on('will-navigate', (event) => event.preventDefault());
  reminderWin.once('ready-to-show', () => {
    reminderWin?.show();
    if (isMac) app.focus({ steal: true });
    reminderWin?.focus();
  });
  reminderWin.on('closed', () => {
    reminderWin = null;
  });
  void reminderWin.loadFile(path.join(__dirname, '../reminder/index.html'));
}

function isFromReminderForm(event: IpcMainEvent): boolean {
  return reminderWin !== null && !reminderWin.isDestroyed() && event.sender === reminderWin.webContents;
}

function snoozeLast(minutes: number): void {
  const r = snooze.take(minutes, Date.now());
  if (r && reminders.add(r)) send({ type: 'notice', text: `Listo, te lo recuerdo de nuevo a las ${clock(r.at).replace('mañana ', '')}.` });
  refreshTray();
}

/** Si acaba de sonar un recordatorio, lo primero del menú es posponerlo. */
function snoozeMenu(): MenuItemConstructorOptions[] {
  const text = snooze.current(Date.now());
  if (!text) return [];
  return [
    { label: `⏰ Posponer "${text.length > 30 ? `${text.slice(0, 29)}…` : text}"`, submenu: SNOOZE_CHOICES.map(([m, label]) => ({ label, click: () => snoozeLast(m) })) },
    { type: 'separator' },
  ];
}

function startTimer(minutes: number): void {
  reminders.add({ text: `¡Pasaron ${minutes} min!`, at: Date.now() + minutes * 60_000 });
  send({ type: 'notice', text: `Listo, te aviso en ${minutes} min.` });
  refreshTray();
}

function clock(at: number): string {
  const d = new Date(at);
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (d.toDateString() === new Date().toDateString()) return hhmm;
  if (d.toDateString() === new Date(Date.now() + 86_400_000).toDateString()) return `mañana ${hhmm}`;
  return `${d.toLocaleDateString('es', { day: 'numeric', month: 'short' })} ${hhmm}`;
}

function remindersMenu(): MenuItemConstructorOptions {
  const pending = reminders.list;
  const submenu: MenuItemConstructorOptions[] = [
    { label: 'Nuevo recordatorio…', click: openReminderForm },
    { label: 'Temporizador', submenu: TIMER_CHOICES.map((m) => ({ label: `${m} minutos`, click: () => startTimer(m) })) },
  ];
  if (pending.length > 0) {
    submenu.push({ type: 'separator' }, { label: 'Pendientes (clic para borrar)', enabled: false });
    for (const r of pending) {
      const text = r.text.length > 40 ? `${r.text.slice(0, 39)}…` : r.text;
      submenu.push({
        label: `${clock(r.at)} · ${text}${repeatLabel(r) ? ` (${repeatLabel(r)})` : ''}`,
        click: () => {
          reminders.remove(r.id);
          refreshTray();
        },
      });
    }
  }
  return { label: pending.length > 0 ? `Recordatorios (${pending.length})` : 'Recordatorios', submenu };
}

// ------------------------------------------------------ actualizaciones

function updateRoot(): string {
  return path.join(app.getPath('userData'), 'update');
}

/** Busca una versión nueva en GitHub y la deja lista para el próximo arranque. */
async function lookForUpdate(manual: boolean): Promise<void> {
  if (!app.isPackaged || checkingUpdate) return;
  checkingUpdate = true;
  try {
    // Lo que ya está en el equipo (el código que corre ahora y el instalado) no se vuelve a bajar.
    const localDirs = [...new Set([path.join(__dirname, '..'), path.join(app.getAppPath(), 'dist')])];
    const build = await checkForUpdate(updateRoot(), updateReady ?? __PET_BUILD__, (url) => net.fetch(url, { cache: 'no-store' }), localDirs);
    if (build !== null) {
      updateReady = build;
      send({ type: 'notice', text: '¡Hay una versión nueva! La estreno cuando te levantes un rato, o reinicia desde mi menú.' });
    } else if (manual) {
      send({ type: 'notice', text: updateReady ? 'La versión nueva ya está lista: reinicia desde mi menú.' : 'Ya tienes la última versión.' });
    }
  } catch (err) {
    console.error('No se pudo buscar actualizaciones:', err);
    if (manual) send({ type: 'notice', text: 'No pude buscar actualizaciones. ¿Hay internet?' });
  } finally {
    checkingUpdate = false;
    refreshTray();
  }
}

function restartToUpdate(): void {
  app.relaunch();
  app.quit();
}

function updateMenu(): MenuItemConstructorOptions[] {
  const items: MenuItemConstructorOptions[] = [
    { label: `Versión ${__PET_VERSION__}`, enabled: false },
  ];
  if (updateReady) items.push({ label: `Reiniciar para actualizar (compilación ${updateReady})`, click: restartToUpdate });
  else if (app.isPackaged) items.push({ label: 'Buscar actualizaciones', click: () => void lookForUpdate(true) });
  return items;
}

// ------------------------------------------------------------ paneles

function openPanel(kind: PanelKind): void {
  const existing = panels[kind];
  if (existing && !existing.isDestroyed()) {
    existing.show();
    existing.focus();
    return;
  }
  const size = { day: [460, 820], settings: [500, 760], quick: [460, 150], notes: [440, 520], moves: [770, 780] }[kind];
  const w = new BrowserWindow({
    width: size[0],
    height: size[1],
    useContentSize: kind === 'quick',
    minWidth: kind === 'quick' ? 360 : 380,
    minHeight: kind === 'quick' ? 150 : 420,
    resizable: kind !== 'quick',
    minimizable: kind !== 'quick',
    maximizable: kind !== 'quick',
    alwaysOnTop: kind === 'quick',
    ...windowIcon(),
    title: { day: 'Mi día', settings: 'Ajustes', quick: 'Nota rápida', notes: 'Notas', moves: 'Movimientos' }[kind],
    show: false,
    autoHideMenuBar: true,
    fullscreenable: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/panel.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
    },
  });
  panels[kind] = w;
  w.setMenuBarVisibility(false);
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (event) => event.preventDefault());
  w.once('ready-to-show', () => {
    w.show();
    if (isMac) app.focus({ steal: true });
    w.focus();
  });
  w.on('closed', () => {
    if (panels[kind] === w) delete panels[kind];
  });
  void w.loadFile(path.join(__dirname, `../panel/${kind}.html`));
}

function panelOf(event: Electron.IpcMainInvokeEvent | IpcMainEvent): PanelKind | null {
  for (const kind of ['day', 'settings', 'quick', 'notes', 'moves'] as const) {
    const w = panels[kind];
    if (w && !w.isDestroyed() && event.sender === w.webContents) return kind;
  }
  return null;
}

function dayView(): unknown {
  const now = Date.now();
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return {
    name: settings.name,
    tasks: tasks.list,
    today: stats.today(now),
    week: stats.history(now, 7).map((d) => ({ day: d.day, activeSec: d.stats.activeSec })),
    streak: stats.streak(now),
    mood: { ...mood.state, joyLabel: joyLabel(mood.state.joy), foodLabel: foodLabel(mood.state.food) },
    meetings: settings.calendarUrl
      ? meetings.filter((m) => m.end > now - 30 * 60_000 && m.start <= end.getTime()).map((m) => ({ title: m.title, start: m.start }))
      : null,
    taskNudges: settings.taskNudges,
    achievements: achievements.list(),
    countdowns: countdowns.list(now).map((c) => ({ id: c.id, name: c.name, date: c.date, days: daysUntil(c.date, now) })),
    together: settings.firstDay ? together(settings.firstDay, now).days : 0,
    growth: growth.view(),
    training: { points: settings.trainingPoints, ...trainingLevel(settings.trainingPoints) },
    waterGoal: settings.waterGoal,
    moodScore: stats.today(now).moodScore,
    weekMood: stats.history(now, 7).map((d) => d.stats.moodScore),
    habits: habits.list.map((h) => ({
      id: h.id,
      name: h.name,
      today: habits.doneOn(h, dayKey(now)),
      streak: habits.streak(h, now),
      week: stats.history(now, 7).map((d) => habits.doneOn(h, d.day)),
    })),
  };
}

function registerPanelHandlers(): void {
  const handle = (channel: string, kinds: PanelKind[], fn: (payload: unknown) => unknown): void => {
    ipcMain.handle(channel, (event, payload: unknown) => {
      const kind = panelOf(event);
      if (!kind || !kinds.includes(kind)) throw new Error('No permitido');
      return fn(payload);
    });
  };

  handle('moves:get', ['moves'], () => {
    const { species, style, coat, cuyCoat } = settings;
    const photo = style === 'photo' && !(species === 'cuy' && cuyCoat === 'blanco');
    return {
      name: settings.name,
      species,
      videos: !photo ? '' : species === 'cuy' && cuyCoat !== 'tricolor' ? `../assets/cuy/${cuyCoat}/` : `../assets/${species}/`,
      filter: species === 'dog' ? VIDEO_FILTER[coat] : '',
      keyboard: settings.keyboard,
      groups: movesFor(settings),
    };
  });
  handle('moves:do', ['moves'], (id) => doMove(id));
  handle('day:get', ['day'], () => dayView());
  handle('task:add', ['day'], (text) => {
    if (typeof text !== 'string') return null;
    const task = tasks.add(text, Date.now());
    if (task) nudger.markGreeted(Date.now());
    refreshTray();
    return task;
  });
  handle('task:toggle', ['day'], (id) => {
    if (typeof id !== 'string') return null;
    const done = tasks.toggle(id, Date.now());
    if (done === true) {
      stats.add(Date.now(), 'tasksDone');
      mood.apply('task');
      bump('tasks');
      nudger.postpone(Date.now());
      const left = tasks.pending.length;
      send({ type: 'notice', text: left === 0 ? '¡Terminaste todo! 🎉' : `¡Una menos! Quedan ${left}.` });
    } else if (done === false) {
      stats.add(Date.now(), 'tasksDone', -1);
    }
    refreshTray();
    return done;
  });
  handle('water:add', ['day'], () => {
    addWater();
    return true;
  });
  handle('habit:add', ['day'], (name) => (typeof name === 'string' ? habits.add(name, Date.now()) : null));
  handle('habit:remove', ['day'], (id) => {
    if (typeof id === 'string') habits.remove(id);
    return true;
  });
  handle('habit:toggle', ['day'], (id) => {
    if (typeof id !== 'string') return null;
    const done = habits.toggle(id, Date.now());
    if (done) {
      bump('habits');
      const h = habits.list.find((x) => x.id === id);
      const streak = h ? habits.streak(h, Date.now()) : 0;
      send({ type: 'notice', text: streak > 1 ? `¡${h?.name}: ${streak} días seguidos! 🌱` : `¡Bien! ${h?.name} ✔️` });
    }
    return done;
  });
  handle('mood:set', ['day'], (score) => {
    if (typeof score !== 'number' || score < 1 || score > 5) return false;
    stats.setMood(Date.now(), score);
    stats.save();
    send({ type: 'notice', text: score >= 4 ? `¡Qué bueno! ${MOOD_EMOJI[score]}` : score === 3 ? 'Gracias por contarme.' : `Mañana será mejor. Aquí estoy ${MOOD_EMOJI[score]}` });
    return true;
  });
  const notesFile = (): string => path.join(app.getPath('userData'), 'notes.txt');
  handle('countdown:add', ['day'], (raw) => {
    const r = raw as { name?: unknown; date?: unknown } | null;
    if (!r || typeof r.name !== 'string' || typeof r.date !== 'string') return null;
    const c = countdowns.add(r.name, r.date, Date.now());
    if (c) {
      const d = daysUntil(c.date, Date.now());
      send({ type: 'notice', text: d === 0 ? `¡${c.name} es hoy! 🎉` : `Anotado: faltan ${d} día${d === 1 ? '' : 's'} para ${c.name}.` });
    }
    return c;
  });
  handle('countdown:remove', ['day'], (id) => {
    if (typeof id === 'string') countdowns.remove(id);
    return true;
  });
  handle('notes:get', ['notes'], () => {
    try {
      return fs.readFileSync(notesFile(), 'utf8');
    } catch {
      return '';
    }
  });
  handle('notes:set', ['notes'], (text) => {
    if (typeof text !== 'string') return false;
    try {
      fs.writeFileSync(notesFile(), text.slice(0, NOTES_MAX));
      return true;
    } catch {
      return false;
    }
  });
  handle('task:remove', ['day'], (id) => {
    if (typeof id === 'string') tasks.remove(id);
    refreshTray();
    return true;
  });

  handle('settings:get', ['settings'], () => ({
    name: settings.name,
    sound: settings.sound,
    calendarUrl: settings.calendarUrl,
    meetingLeadMin: settings.meetingLeadMin,
    dropFolder: settings.dropFolder,
    deviceAlerts: settings.deviceAlerts,
    taskNudges: settings.taskNudges,
    quietInMeetings: settings.quietInMeetings,
    shortcuts: settings.shortcuts,
    shortcutsOk,
    endOfDay: settings.endOfDay,
    endOfDayTime: settings.endOfDayTime,
    weeklySummary: settings.weeklySummary,
    lateNight: settings.lateNight,
    eyeBreaks: settings.eyeBreaks,
    weatherCity: settings.weatherCity,
    weatherPlace: settings.weatherPlace?.name ?? '',
    costumes: settings.costumes,
    coat: settings.coat,
    coats: COATS,
    style: settings.style,
    waterGoal: settings.waterGoal,
    waterGoals: WATER_GOALS,
    dailyQuote: settings.dailyQuote,
    showTimer: settings.showTimer,
    speak: settings.speak,
    postureReminders: settings.postureReminders,
    workMode: settings.workMode,
    gear: settings.gear,
    surprises: settings.surprises,
    thingsAlways: settings.thingsAlways,
    ...Object.fromEntries(THINGS.map((t) => [t.key, settings[t.key]])),
    canMove: canMoveThings(),
    level: growth.level,
    things: { head: HEADS, keyboard: KEYBOARDS, bed: BEDS },
    head: settings.head,
    keyboard: settings.keyboard,
    bed: settings.bed,
    workModes: WORK_MODES,
    species: settings.species,
    speciesList: SPECIES,
    cuyCoat: settings.cuyCoat,
    cuyCoats: CUY_COATS,
  }));
  handle('settings:set', ['settings'], (patch) => {
    if (typeof patch !== 'object' || patch === null) return false;
    const allowed = [
      'name', 'sound', 'calendarUrl', 'meetingLeadMin', 'dropFolder', 'deviceAlerts', 'taskNudges', 'quietInMeetings',
      'shortcuts', 'endOfDay', 'endOfDayTime', 'weeklySummary', 'lateNight', 'eyeBreaks', 'weatherCity', 'costumes', 'coat', 'style', 'waterGoal', 'dailyQuote', 'showTimer', 'speak', 'postureReminders', 'workMode',
      'species', 'cuyCoat', 'gear', 'surprises', 'thingsAlways', 'showBed', 'showBowl', 'showWater', 'showToy', 'head', 'keyboard', 'bed',
    ];
    const picked = Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k)));
    // Lo que todavía no se desbloquea no se puede poner.
    for (const [key, list] of [['head', HEADS], ['keyboard', KEYBOARDS], ['bed', BEDS]] as const) {
      if (key in picked && !hasPrize(list, String(picked[key]), growth.level)) delete picked[key];
    }
    const next = sanitizeSettings({ ...settings, ...picked });
    const renamed = next.name !== settings.name;
    const calendarChanged = next.calendarUrl !== settings.calendarUrl;
    const cityChanged = next.weatherCity !== settings.weatherCity;
    const shortcutsChanged = next.shortcuts !== settings.shortcuts;
    if (cityChanged) next.weatherPlace = null;
    updateSettings(next);
    watchTyping();
    if (shortcutsChanged) registerShortcuts();
    if (cityChanged && next.weatherCity) void locate(next.weatherCity).catch(() => {});
    if (renamed && next.name) send({ type: 'notice', text: `¡Me encanta! Ahora me llamo ${next.name}.` });
    if (calendarChanged) {
      meetings = [];
      calendarFetchedAt = 0;
      void refreshCalendar();
    }
    return true;
  });
  handle('corner:move', ['settings'], () => {
    if (!canMoveThings()) return false;
    showPet();
    send({ type: 'move-corner' });
    return true;
  });
  handle('calendar:test', ['settings'], async (raw) => {
    const url = normalizeCalendarUrl(typeof raw === 'string' ? raw : '');
    if (!url) return { ok: false, message: 'La dirección tiene que empezar con https:// o webcal://.' };
    try {
      const now = Date.now();
      const found = parseCalendar(await fetchCalendar(url), now, now + 7 * 86_400_000);
      const today = found.filter((m) => dayKey(m.start) === dayKey(now)).length;
      return { ok: true, message: `Funciona: ${found.length} reunion${found.length === 1 ? '' : 'es'} en los próximos 7 días (${today} hoy).` };
    } catch (err) {
      return { ok: false, message: `No pude leer el calendario: ${(err as Error).message}` };
    }
  });
  handle('weather:test', ['settings'], async (raw) => {
    const city = typeof raw === 'string' ? raw.trim() : '';
    if (!city) return { ok: false, message: 'Escribe tu ciudad.' };
    try {
      const place = await locate(city);
      if (!place) return { ok: false, message: `No encontré "${city}". Prueba con otro nombre.` };
      const forecast = await fetchForecast(place);
      return { ok: true, message: `${weatherMessage(place.name, forecast)} (${place.name})` };
    } catch (err) {
      return { ok: false, message: `No pude consultar el clima: ${(err as Error).message}` };
    }
  });
  handle('quick:add', ['quick'], (raw) => {
    const note = parseQuick(typeof raw === 'string' ? raw : '', Date.now());
    panels.quick?.close();
    if (!note) return false;
    if (note.kind === 'calc') {
      send({ type: 'notice', text: `🧮 ${note.text} = ${formatNumber(note.result)}` });
      return true;
    }
    if (note.kind === 'task') {
      if (tasks.add(note.text, Date.now())) {
        nudger.markGreeted(Date.now());
        send({ type: 'notice', text: `Anotado en tus tareas: ${note.text}` });
      }
    } else if (reminders.add({ text: note.text, at: note.at })) {
      send({ type: 'notice', text: `Listo, te aviso a las ${clock(note.at).replace('mañana ', '')}: ${note.text}` });
    }
    dayChanged();
    refreshTray();
    return true;
  });
  handle('folder:choose', ['settings'], async () => {
    const owner = panels.settings;
    const options: Electron.OpenDialogOptions = { title: 'Carpeta para los archivos que sueltes sobre el perro', properties: ['openDirectory', 'createDirectory'] };
    const r = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    if (!r.canceled && r.filePaths[0]) updateSettings({ dropFolder: r.filePaths[0] });
    return settings.dropFolder;
  });

  ipcMain.on('panel:close', (event) => {
    const kind = panelOf(event);
    if (kind) panels[kind]?.close();
  });
}

// ------------------------------------------------------------ calendario

async function fetchCalendar(url: string): Promise<string> {
  const res = await net.fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(res.status === 404 ? 'la dirección no existe (404)' : `respuesta ${res.status}`);
  const text = await res.text();
  if (text.length > 10_000_000) throw new Error('el calendario es demasiado grande');
  if (!text.includes('BEGIN:VCALENDAR')) throw new Error('eso no parece un calendario iCal');
  return text;
}

async function refreshCalendar(): Promise<void> {
  const url = normalizeCalendarUrl(settings.calendarUrl);
  if (!url) {
    meetings = [];
    return;
  }
  calendarFetchedAt = Date.now();
  try {
    const now = Date.now();
    meetings = parseCalendar(await fetchCalendar(url), now - 3600_000, now + 36 * 3600_000);
    dayChanged();
  } catch (err) {
    // Sin conexión o calendario caído: se conservan las reuniones que ya tenía.
    console.error('No se pudo leer el calendario:', err);
  }
}

function meetingText(m: Meeting): string {
  const mins = Math.round((m.start - Date.now()) / 60_000);
  return mins <= 0 ? `📅 Empieza ahora: ${m.title}` : `📅 En ${mins} min: ${m.title}`;
}

// -------------------------------------------------------------- archivos

function moveDropped(paths: string[], dir: string): void {
  try {
    const r = moveFiles(paths, dir);
    if (r.moved) bump('files', r.moved);
    const where = path.basename(dir) || dir;
    const skipped = r.skipped.length ? ` (no pude mover ${r.skipped.length})` : '';
    send({ type: 'notice', text: r.moved ? `Listo, dejé ${r.moved} en "${where}"${skipped}.` : `No moví nada${skipped}.` });
  } catch (err) {
    send({ type: 'notice', text: `No pude mover los archivos: ${(err as Error).message}` });
  }
}

async function trashDropped(paths: string[]): Promise<void> {
  let n = 0;
  for (const p of paths) {
    try {
      await shell.trashItem(p);
      n++;
    } catch (err) {
      console.error('No se pudo mandar a la papelera:', p, err);
    }
  }
  if (n) bump('files', n);
  const failed = paths.length - n;
  send({ type: 'notice', text: `¡Ñam! ${n} a la papelera.${failed ? ` No pude con ${failed}.` : ''}` });
}

async function chooseAndMove(paths: string[]): Promise<void> {
  const options: Electron.OpenDialogOptions = { title: '¿Adónde los llevo?', buttonLabel: 'Mover aquí', properties: ['openDirectory', 'createDirectory'] };
  if (isMac) app.focus({ steal: true });
  const r = await dialog.showOpenDialog(options);
  if (r.canceled || !r.filePaths[0]) return;
  // La próxima vez aparece como opción rápida.
  updateSettings({ dropFolder: r.filePaths[0] });
  moveDropped(paths, r.filePaths[0]);
}

function onDrop(raw: unknown): void {
  const paths = cleanPaths(raw);
  if (paths.length === 0 || !win) return;
  const what = paths.length === 1 ? `"${path.basename(paths[0])}"` : `${paths.length} archivos`;
  const items: MenuItemConstructorOptions[] = [{ label: what, enabled: false }, { type: 'separator' }];
  if (settings.dropFolder && fs.existsSync(settings.dropFolder)) {
    items.push({ label: `Mover a "${path.basename(settings.dropFolder)}"`, click: () => moveDropped(paths, settings.dropFolder) });
  }
  items.push(
    { label: 'Mover a otra carpeta…', click: () => void chooseAndMove(paths) },
    { label: 'Mandar a la papelera', click: () => void trashDropped(paths) },
    { type: 'separator' },
    { label: 'Cancelar' },
  );
  Menu.buildFromTemplate(items).popup({ window: win });
}

// ---------------------------------------------------------- lo que cuenta el perro

function onReport(kind_: PetReport): void {
  const kind = kind_;
  const now = Date.now();
  switch (kind) {
    case 'pet':
      stats.add(now, 'pets');
      mood.apply('pet');
      bump('pets');
      break;
    case 'treat':
    case 'treat-cookie':
    case 'treat-bone':
    case 'treat-sausage': {
      stats.add(now, 'treats');
      const kind = kind_ === 'treat' ? 'bone' : (kind_.slice(6) as 'cookie' | 'bone' | 'sausage');
      mood.apply(kind);
      bump('treats');
      // Premio justo después de obedecer: aprende el doble.
      if (now - lastObeyAt < 20_000) {
        lastObeyAt = 0;
        addTraining();
        queueNotice('¡Gracias! Con premio aprendo más rápido 🎓');
      }
      break;
    }
    case 'meal':
      stats.add(now, 'treats');
      mood.apply('meal');
      bump('meals');
      break;
    case 'tired':
      mood.apply('play');
      break;
    case 'obeyed':
      lastObeyAt = now;
      addTraining();
      bump('obeyed');
      break;
    case 'play':
      if (now - lastPlayReport < 15_000) return;
      lastPlayReport = now;
      mood.apply('play');
      bump('play');
      break;
    case 'drank': {
      // Solo cuenta si hubo un aviso de agua hace poco.
      if (now - lastWaterAt > 3 * 60_000) return;
      addWater();
      return;
    }
    case 'stretched':
      stats.add(now, 'stretches');
      stats.add(now, 'breaks');
      mood.apply('play');
      bump('stretches');
      tracker.snooze(now);
      break;
  }
  sendMood();
  dayChanged();
}

function deviceText(a: DeviceAlert): string {
  switch (a.kind) {
    case 'battery':
      return `🔋 Me queda poca batería: ${a.percent}%. ¿Me enchufas?`;
    case 'offline':
      return '🔌 Se cayó internet.';
    case 'online':
      return '¡Volvió internet!';
    case 'restart':
      return `El equipo lleva ${a.days} días sin reiniciarse. Cuando puedas, reinícialo: anda más rápido.`;
  }
}

/** Deja caer un premio donde está el cursor (si está en la pantalla del perro). */
function dropAtCursor(kind?: 'cookie' | 'bone' | 'sausage'): void {
  const p = screen.getCursorScreenPoint();
  const inside = p.x >= bounds.x && p.x < bounds.x + bounds.width && p.y >= bounds.y && p.y < bounds.y + bounds.height;
  send({ type: 'treat', kind, x: inside ? p.x - bounds.x : undefined });
}

/** Anota un vaso de agua, lo haya recordado el perro o no, y corre el próximo aviso. */
function addWater(): void {
  const now = Date.now();
  lastWaterAt = 0;
  stats.add(now, 'water');
  mood.apply('water');
  water.postpone(now, settings.waterEveryMin * 60_000);
  const n = stats.today(now).water;
  const left = settings.waterGoal - n;
  // Primero cuántos van; si hay un logro, viene después.
  queueNotice(n === settings.waterGoal
    ? `🎉 ¡Meta de agua cumplida! ${n} vasos hoy.`
    : `¡Bien! ${n === 1 ? 'Primer vaso' : `Van ${n} vasos`} de hoy 💧${left > 0 ? ` (faltan ${left})` : ''}`);
  send({ type: 'glass', goal: n === settings.waterGoal });
  bump('water');
  if (n === settings.waterGoal) bump('waterGoals');
  sendMood();
  dayChanged();
  refreshTray();
}

function addTraining(): void {
  const before = settings.trainingPoints;
  updateSettings({ trainingPoints: before + 1 });
  const up = levelUp(before, settings.trainingPoints);
  if (up) gentle(up);
}

function setBall(out: boolean): void {
  ballOut = out;
  if (out) showPet();
  send({ type: 'ball', out });
  refreshTray();
}

// ------------------------------------------------------------- bandeja

function trayImage(): Electron.NativeImage {
  const file = path.join(__dirname, '../assets', isMac ? 'trayTemplate.png' : 'tray.png');
  const image = nativeImage.createFromPath(file);
  if (isMac) image.setTemplateImage(true);
  return image;
}

function updateSettings(patch: Partial<Settings>): void {
  settings = { ...settings, ...patch };
  saveSettings(settingsFile, settings);
  if (['size', 'sound', 'name', 'coat', 'costumes', 'weatherPlace', 'style', 'speak', 'species', 'cuyCoat', 'head', 'keyboard', 'gear', 'surprises', 'bed', 'cornerX', 'thingsAlways', 'showBed', 'showBowl', 'showWater', 'showToy'].some((k) => k in patch)) sendSettings();
  for (const w of Object.values(panels)) if (w && !w.isDestroyed()) w.webContents.send('settings:changed');
  refreshTray();
}

function sendSettings(): void {
  const south = isSouthern(Intl.DateTimeFormat().resolvedOptions().timeZone, settings.weatherPlace?.lat);
  const outfit = settings.costumes ? outfitFor(new Date(), south) : null;
  send({
    type: 'settings', size: settings.size, sound: settings.sound, name: settings.name, coat: settings.coat, outfit, style: settings.style, speak: settings.speak,
    species: settings.species, cuyCoat: settings.cuyCoat,
    head: settings.head, keyboard: settings.keyboard, gear: settings.gear, surprises: settings.surprises, corner: { bed: settings.bed, x: settings.cornerX, always: settings.thingsAlways, has: thingsShown(settings) },
  });
}

function sendMood(force = false): void {
  const s = mood.state;
  const key = `${Math.round(s.joy)}/${Math.round(s.food)}`;
  if (!force && key === lastMoodSent) return;
  lastMoodSent = key;
  send({ type: 'mood', joy: s.joy, food: s.food });
}

/** Avisa a "Mi día" (si está abierta) que algo cambió. */
function dayChanged(): void {
  const w = panels.day;
  if (w && !w.isDestroyed()) w.webContents.send('day:changed');
}

function focusing(): boolean {
  return focus.active || pomodoro.inFocus;
}

function inMeeting(now: number): boolean {
  return settings.quietInMeetings && !!settings.calendarUrl && currentMeeting(meetings, now) !== null;
}

function inDnd(now: number): boolean {
  return dndUntil !== null && now < dndUntil;
}

/** Un aviso que no es urgente: durante una reunión o con "No molestar" espera a que termine. */
function gentle(text: string): void {
  const now = Date.now();
  if (inMeeting(now) || inDnd(now)) {
    if (!meetingHeld.includes(text) && meetingHeld.length < 6) meetingHeld.push(text);
    return;
  }
  queueNotice(text);
}

/** Muestra un mensaje; si hace poco se mostró otro, espera unos segundos para no taparlo. */
function queueNotice(text: string): void {
  if (noticeQueue.includes(text)) return;
  noticeQueue.push(text);
  flushNotices();
}

function flushNotices(): void {
  if (noticeTimer || noticeQueue.length === 0) return;
  const wait = Math.max(0, lastNoticeAt + NOTICE_GAP_MS - Date.now());
  noticeTimer = setTimeout(() => {
    noticeTimer = undefined;
    const text = noticeQueue.shift();
    if (text) {
      lastNoticeAt = Date.now();
      send({ type: 'notice', text });
    }
    flushNotices();
  }, wait);
}

function setDnd(minutes: number | 'tomorrow' | null): void {
  if (minutes === null) {
    dndUntil = null;
  } else if (minutes === 'tomorrow') {
    const t = new Date();
    t.setDate(t.getDate() + 1);
    t.setHours(8, 0, 0, 0);
    dndUntil = t.getTime();
  } else {
    dndUntil = Date.now() + minutes * 60_000;
  }
  send({ type: 'dnd', on: dndUntil !== null });
  if (dndUntil) send({ type: 'notice', text: `🤫 No molesto hasta las ${clock(dndUntil).replace('mañana ', 'mañana a las ')}.` });
  else send({ type: 'notice', text: '¡Volví a avisarte!' });
  refreshTray();
}

function dndMenu(): MenuItemConstructorOptions {
  if (inDnd(Date.now())) return { label: `Quitar "No molestar" (hasta ${clock(dndUntil!)})`, click: () => setDnd(null) };
  return {
    label: 'No molestar',
    submenu: [
      { label: '30 minutos', click: () => setDnd(30) },
      { label: '1 hora', click: () => setDnd(60) },
      { label: '2 horas', click: () => setDnd(120) },
      { label: 'Hasta mañana', click: () => setDnd('tomorrow') },
    ],
  };
}

/** Lo que queda del foco o del Pomodoro, para la etiqueta junto al perro. */
function syncTimer(): void {
  let endsAt: number | null = null;
  let icon = '';
  let label = '';
  const now = Date.now();
  if (settings.showTimer && pomodoro.active) {
    const step = pomodoro.current!;
    endsAt = now + pomodoro.remainingMs(now);
    icon = step.phase === 'focus' ? '🍅' : '☕';
    label = step.phase === 'focus' ? `foco ${step.round}/${POMODORO.rounds}` : 'descanso';
  } else if (settings.showTimer && focus.active) {
    endsAt = now + focus.remainingMs(now);
    icon = '🎯';
    label = 'foco';
  }
  const key = endsAt === null ? 'none' : `${Math.round(endsAt / 1000)}|${label}`;
  if (key === lastTimerKey) return;
  lastTimerKey = key;
  send({ type: 'timer', endsAt, icon, label });
}

function bump(counter: Counter, n = 1): void {
  celebrate(achievements.bump(counter, n));
  const up = growth.add(counter, n, Date.now());
  if (!up) return;
  const prizes = up.prizes.length ? `\nDesbloqueaste: ${up.prizes.join(', ')} (menú → Sus cosas)` : '';
  gentle(`🎉 ¡Subimos al nivel ${up.level}!${prizes}`);
  dayChanged();
  if (panels.settings && !panels.settings.isDestroyed()) panels.settings.webContents.send('settings:changed');
  refreshTray();
}

/** ¿Hay algo con un lugar fijo? Todo si está siempre a la vista; si no, la cama. */
function canMoveThings(): boolean {
  return settings.thingsAlways ? thingsShown(settings).length > 0 : settings.showBed;
}

/** Lo que tiene: cama, teclado y adorno. Lo que falta desbloquear se ve con candado. */
function thingsMenu(): MenuItemConstructorOptions {
  const { level, into, need } = growth.view();
  const pick = <T extends string>(label: string, list: Prize<T>[], current: T, patch: (id: T) => Partial<Settings>): MenuItemConstructorOptions => ({
    label,
    submenu: list.map((p) => ({
      label: p.level > level ? `🔒 ${p.label} (nivel ${p.level})` : p.label,
      type: 'radio' as const,
      checked: current === p.id,
      enabled: p.level <= level,
      click: () => updateSettings(patch(p.id)),
    })),
  });
  return {
    label: `🎁 Sus cosas (nivel ${level})`,
    submenu: [
      { label: `Nivel ${level}: ${into} de ${need} puntos`, enabled: false },
      { type: 'separator' },
      pick('Adorno', HEADS, settings.head, (head) => ({ head })),
      pick('Teclado', KEYBOARDS, settings.keyboard, (keyboard) => ({ keyboard })),
      pick('Cama', BEDS, settings.bed, (bed) => ({ bed })),
      { type: 'separator' },
      {
        label: 'Qué aparece en la pantalla',
        submenu: [
          { label: 'Cada cosa cuando la necesita', type: 'radio', checked: !settings.thingsAlways, click: () => updateSettings({ thingsAlways: false }) },
          { label: 'Siempre a la vista', type: 'radio', checked: settings.thingsAlways, click: () => updateSettings({ thingsAlways: true }) },
          { type: 'separator' },
          ...THINGS.map(({ key, label }) => ({ label, type: 'checkbox' as const, checked: settings[key], click: (item: Electron.MenuItem) => updateSettings({ [key]: item.checked }) })),
        ],
      },
      { label: settings.thingsAlways ? 'Mover su rincón…' : 'Mover su cama…', enabled: canMoveThings() && !!win?.isVisible(), click: () => send({ type: 'move-corner' }) },
      { type: 'separator' },
      { label: 'Lentes, audífonos y gorro de dormir', type: 'checkbox', checked: settings.gear, click: (item) => updateSettings({ gear: item.checked }) },
    ],
  };
}

function celebrate(fresh: Achievement[]): void {
  for (const a of fresh) gentle(`🏅 ¡Logro desbloqueado! ${a.icon} ${a.title}`);
  if (fresh.length) dayChanged();
}

function startPomodoro(): void {
  endRest();
  if (focus.active) focus.cancel();
  pomodoro.start(Date.now());
  showPet();
  send({ type: 'focus-start', minutes: POMODORO.focus });
  refreshTray();
}

function stopPomodoro(): void {
  if (pomodoro.current && !pomodoro.inFocus) endRest();
  if (pomodoro.stop()) send({ type: 'focus-end', completed: false, minutes: 0 });
  refreshTray();
}

/** Atajo de foco: si hay algo en curso lo detiene; si no, empieza 25 minutos. */
function toggleFocus(): void {
  if (pomodoro.active) stopPomodoro();
  else if (focus.active) cancelFocus();
  else startFocus(25);
}

function focusMenu(): MenuItemConstructorOptions {
  const now = Date.now();
  if (pomodoro.active) {
    const step = pomodoro.current!;
    const what = step.phase === 'focus' ? `foco ${step.round} de ${POMODORO.rounds}` : step.phase === 'break' ? 'descanso' : 'descanso largo';
    return { label: `Detener Pomodoro (${what}, quedan ${pomodoro.remainingMin(now)} min)`, click: stopPomodoro };
  }
  if (focus.active) return { label: `Cancelar foco (quedan ${focus.remainingMin(now)} min)`, click: cancelFocus };
  return {
    label: 'Sesión de foco',
    submenu: [
      ...FOCUS_CHOICES.map((m) => ({ label: `${m} minutos`, click: () => startFocus(m) })),
      { type: 'separator' as const },
      { label: `Pomodoro (${POMODORO.focus} + ${POMODORO.break}, ${POMODORO.rounds} vueltas)`, click: startPomodoro },
    ],
  };
}

function startFocus(minutes: number): void {
  endRest();
  pomodoro.stop();
  focus.start(Date.now(), minutes);
  lastFocusMin = -1;
  showPet();
  send({ type: 'focus-start', minutes });
  refreshTray();
}

function cancelFocus(): void {
  if (focus.cancel()) send({ type: 'focus-end', completed: false, minutes: focus.minutes });
  refreshTray();
}

/** Con más de una pantalla, permite elegir en cuál vive (también se lo puede arrastrar de una a otra). */
function displayMenu(): MenuItemConstructorOptions[] {
  const displays = screen.getAllDisplays();
  if (displays.length < 2) return [];
  const current = currentDisplay().id;
  const primary = screen.getPrimaryDisplay().id;
  return [{
    label: 'Pantalla',
    submenu: displays.map((d, i) => ({
      label: `Pantalla ${i + 1}${d.id === primary ? ' (principal)' : ''}, ${d.size.width}×${d.size.height}`,
      type: 'radio' as const,
      checked: d.id === current,
      click: () => moveToDisplay(d),
    })),
  }];
}

/** Cómo se nombra a tu mascota y su comida en los menús. */
function words(): { pet: string; icon: string; cookie: string; bone: string; sausage: string } {
  return settings.species === 'cuy'
    ? { pet: 'cuy', icon: '🐹', cookie: '🥕 Zanahoria', bone: '🥬 Lechuga', sausage: '🫑 Pimentón (su favorito)' }
    : { pet: 'perro', icon: '🐶', cookie: '🍪 Galleta', bone: '🦴 Hueso', sausage: '🌭 Salchicha (su favorita)' };
}

/** Cambiar de mascota: cada una con sus colores, a un clic. */
function petMenu(): MenuItemConstructorOptions {
  const colors = <T extends string>(species: Species, list: [T, string][], current: T, patch: (c: T) => Partial<Settings>): MenuItemConstructorOptions[] =>
    list.map(([id, label]) => ({
      label,
      type: 'checkbox' as const,
      checked: settings.species === species && current === id,
      click: () => updateSettings({ ...patch(id), species }),
    }));
  const mark = (species: Species): string => (settings.species === species ? '✓ ' : '');
  const other: Species = settings.species === 'cuy' ? 'dog' : 'cuy';
  return {
    label: '🐾 Cambiar de mascota',
    submenu: [
      { label: other === 'cuy' ? 'Cambiar al cuy' : 'Cambiar al perro salchicha', click: () => updateSettings({ species: other }) },
      { type: 'separator' },
      { label: `${mark('dog')}🐶 Perro salchicha`, submenu: colors('dog', COATS, settings.coat, (coat) => ({ coat })) },
      { label: `${mark('cuy')}🐹 Cuy`, submenu: colors('cuy', CUY_COATS, settings.cuyCoat, (cuyCoat) => ({ cuyCoat })) },
      { type: 'separator' },
      { label: 'Estilo', submenu: STYLES.map(([id, label]) => ({ label, type: 'radio' as const, checked: settings.style === id, click: () => updateSettings({ style: id }) })) },
      { type: 'separator' },
      { label: 'Nombre y más…', click: () => openPanel('settings') },
    ],
  };
}

function visibilityMenu(): MenuItemConstructorOptions[] {
  if (userHidden) {
    const left = hideUntil === null ? '' : ` (vuelve en ${Math.max(1, Math.ceil((hideUntil - Date.now()) / 60_000))} min)`;
    return [{ label: `Mostrar al ${words().pet}${left}`, click: showPet }];
  }
  const items: MenuItemConstructorOptions[] = [{
    label: `Ocultar al ${words().pet}`,
    submenu: [
      { label: 'Hasta que lo llame', click: () => hidePet(null) },
      ...HIDE_CHOICES.map(([m, label]) => ({ label: `Por ${label}`, click: () => hidePet(m) })),
    ],
  }];
  if (hiddenByFullscreen()) items.push({ label: 'Escondido: hay algo en pantalla completa', enabled: false });
  return items;
}

function buildMenu(): Menu {
  const shown = win !== null && !win.isDestroyed() && win.isVisible();
  const glasses = stats.today(Date.now()).water;
  const template: MenuItemConstructorOptions[] = [
    ...snoozeMenu(),
    ...(settings.name ? [{ label: `${words().icon} ${settings.name}`, enabled: false }] : []),
    ...(inMeeting(Date.now()) ? [{ label: '📅 En reunión: avisos en pausa', enabled: false }] : []),
    ...(inDnd(Date.now()) ? [{ label: `🤫 No molestar hasta ${clock(dndUntil!)}`, enabled: false }] : []),
    petMenu(),
    thingsMenu(),
    ...visibilityMenu(),
    { type: 'separator' },
    {
      label: 'Comida',
      enabled: shown,
      submenu: [
        { label: '🍽️ Servir comida', click: () => send({ type: 'meal' }) },
        { type: 'separator' },
        { label: 'Premio sorpresa', click: () => dropAtCursor() },
        { label: words().cookie, click: () => dropAtCursor('cookie') },
        { label: words().bone, click: () => dropAtCursor('bone') },
        { label: words().sausage, click: () => dropAtCursor('sausage') },
        { type: 'separator' },
        { label: '👃 Esconder un premio', click: () => send({ type: 'hide' }) },
      ],
    },
    {
      label: `Órdenes (${trainingLevel(settings.trainingPoints).label.toLowerCase()})`,
      enabled: shown,
      submenu: commandMenu(settings.trainingPoints, settings.species).map(({ cmd, label, known }) => ({
        label,
        enabled: known,
        click: () => send({ type: 'command', cmd, chance: obeyChance(settings.trainingPoints) }),
      })),
    },
    { label: soloUntil > Date.now() ? '⌨️ Dejar de trabajar' : '⌨️ Ponte a trabajar (10 min)', enabled: shown, click: toggleSolo },
    { label: resting ? '🛋️ Dejar de descansar' : '🛋️ Descansa un rato (5 min)', enabled: shown, click: () => (resting ? endRest() : startRest(5)) },
    { label: '🎬 Movimientos…', click: () => openPanel('moves') },
    {
      label: 'Jugar',
      enabled: shown,
      submenu: [
        ballOut
          ? { label: 'Guardar la pelota', click: () => setBall(false) }
          : { label: '🎾 Pelota', click: () => setBall(true) },
        { label: '🔴 Puntero láser (30 s)', click: () => send({ type: 'laser', seconds: 30 }) },
        { label: settings.species === 'cuy' ? '🫑 Caza de pimentones (1 min)' : '🦆 Caza de patos (1 min)', click: () => send({ type: 'hunt', on: true }) },
        { label: '🌧️ Lluvia de premios (20 s)', click: () => send({ type: 'treatRain', seconds: 20 }) },
      ],
    },
    { label: tasks.pending.length ? `Mi día (${tasks.pending.length} pendientes)…` : 'Mi día…', click: () => openPanel('day') },
    { label: `💧 Tomé un vaso de agua (${glasses} de ${settings.waterGoal})`, click: addWater },
    {
      label: 'Ven aquí',
      enabled: shown || userHidden,
      accelerator: settings.shortcuts && shortcutsOk ? SHORTCUTS.come : undefined,
      registerAccelerator: false,
      click: comeHere,
    },
    { label: 'Rutina de estiramiento (2 min)', click: startStretch },
    { label: 'Respiración guiada (1 min)', click: () => {
      showPet();
      send({ type: 'breathe' });
    } },
    { label: 'Notas…', click: () => openPanel('notes') },
    dndMenu(),
    {
      label: 'Sonido ambiente',
      submenu: [
        ...AMBIENTS.map(([id, label]) => ({
          label,
          type: 'radio' as const,
          checked: settings.ambient === id,
          click: () => {
            updateSettings({ ambient: id });
            syncAmbient();
          },
        })),
        { type: 'separator' as const },
        {
          label: 'Solo durante el foco',
          type: 'checkbox' as const,
          checked: settings.ambientFocusOnly,
          click: (item: Electron.MenuItem) => {
            updateSettings({ ambientFocusOnly: item.checked });
            syncAmbient();
          },
        },
      ],
    },
    remindersMenu(),
    {
      label: 'Nota rápida…',
      accelerator: settings.shortcuts && shortcutsOk ? SHORTCUTS.note : undefined,
      registerAccelerator: false,
      click: () => openPanel('quick'),
    },
    focusMenu(),
    { type: 'separator' },
    {
      label: 'Avisos',
      submenu: [
      {
        label: 'Avisarme de descansos',
        type: 'checkbox',
        checked: settings.breakReminders,
        click: (item) => updateSettings({ breakReminders: item.checked }),
      },
      {
        label: 'Avisar cada',
        enabled: settings.breakReminders,
        submenu: BREAK_CHOICES.map((m) => ({
          label: `${m} minutos`,
          type: 'radio' as const,
          checked: settings.breakEveryMin === m,
          click: () => updateSettings({ breakEveryMin: m }),
        })),
      },
      {
        label: 'Avisarme de tomar agua',
        type: 'checkbox',
        checked: settings.waterReminders,
        click: (item) => updateSettings({ waterReminders: item.checked }),
      },
      {
        label: 'Agua cada',
        enabled: settings.waterReminders,
        submenu: WATER_CHOICES.map((m) => ({
          label: `${m} minutos`,
          type: 'radio' as const,
          checked: settings.waterEveryMin === m,
          click: () => updateSettings({ waterEveryMin: m }),
        })),
      },
      ],
    },
    {
      label: 'Tamaño',
      submenu: SIZES.map(([id, label]) => ({
        label,
        type: 'radio' as const,
        checked: settings.size === id,
        click: () => updateSettings({ size: id }),
      })),
    },
    ...displayMenu(),
    ...(isMac
      ? [{
          label: 'Esconderse con pantalla completa',
          type: 'checkbox' as const,
          checked: settings.hideOnFullscreen,
          click: (item: Electron.MenuItem) => {
            updateSettings({ hideOnFullscreen: item.checked });
            applyVisibility();
          },
        }]
      : []),
    {
      label: 'Abrir al iniciar sesión',
      type: 'checkbox',
      // Solo tiene sentido con la app instalada, no en desarrollo.
      enabled: app.isPackaged,
      checked: app.isPackaged && app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    },
    { label: 'Ajustes…', click: () => openPanel('settings') },
    { type: 'separator' },
    ...updateMenu(),
    { type: 'separator' },
    { label: 'Salir', click: () => app.quit() },
  ];
  return Menu.buildFromTemplate(template);
}

function refreshTray(): void {
  if (!tray) return;
  tray.setContextMenu(buildMenu());
  const title = (settings.name || 'Pet') + (inDnd(Date.now()) ? ' · No molestar' : '');
  const now = Date.now();
  tray.setToolTip(
    pomodoro.active ? `${title}: Pomodoro, quedan ${pomodoro.remainingMin(now)} min`
      : focus.active ? `${title}: foco, quedan ${focus.remainingMin(now)} min` : title,
  );
}

function createTray(): void {
  tray = new Tray(trayImage());
  if (isWin) tray.on('click', () => tray?.popUpContextMenu());
  refreshTray();
}

// ------------------------------------------------------------ relojes

function pollCursor(): void {
  if (!win || win.isDestroyed() || !rendererReady || !win.isVisible()) return;
  const point = screen.getCursorScreenPoint();
  if (dragging) {
    // Lo llevan agarrado hacia otra pantalla: la ventana se muda con él.
    const under = screen.getDisplayNearestPoint(point);
    if (under.id !== currentDisplay().id) moveToDisplay(under);
  }
  const x = point.x - bounds.x;
  const y = point.y - bounds.y;
  if (x === lastCursorX && y === lastCursorY) return;
  lastCursorX = x;
  lastCursorY = y;
  send({ type: 'cursor', x, y });
}

/** Prende o apaga el contador de teclas según lo que elegiste en Ajustes. */
function watchTyping(): void {
  if (settings.workMode === 'off') {
    stopWork?.();
    stopWork = null;
  } else {
    stopWork ??= watchWork(
      (name) => work.setApp(name, Date.now()),
      (n) => {
        const typing = work.keys(n, Date.now(), settings.workMode);
        if (typing && resting?.soft) endRest();
        if (typing || soloUntil > Date.now()) {
          tickWork();
          send({ type: 'keys', n: Math.min(n, 5) });
        }
      },
    );
  }
  tickWork();
}

function tickWork(): void {
  const now = Date.now();
  const typing = work.tick(now, settings.workMode, tracker.isAway);
  if (tracker.isAway) soloUntil = 0;
  const solo = soloUntil > now;
  const state = `${typing || solo} ${solo}`;
  if (state === workSent) return;
  workSent = state;
  send({ type: 'work', on: typing || solo, solo });
}

function toggleSolo(): void {
  soloUntil = soloUntil > Date.now() ? 0 : Date.now() + 10 * 60_000;
  if (soloUntil) endRest();
  tickWork();
  refreshTray();
}

/** Descansa contigo un rato: con su manta, en su sofá o mirando el celular (va cambiando). */
function startRest(minutes: number, kind = nextRest(lastRest, settings.showBed), soft = false): void {
  lastRest = kind;
  resting = { kind, until: Date.now() + minutes * 60_000, soft };
  soloUntil = 0;
  tickWork();
  send({ type: 'rest', kind });
  refreshTray();
}

function endRest(): void {
  if (!resting) return;
  resting = null;
  send({ type: 'rest', kind: null });
  refreshTray();
}

/** Lo que elegiste en la galería. */
function doMove(id: unknown): boolean {
  const move = findMove(id, settings);
  if (!move) return false;
  if (move.id === 'come') {
    comeHere();
    return true;
  }
  showPet();
  if (!win?.isVisible()) return false;
  if (move.id.startsWith('cmd:')) {
    send({ type: 'command', cmd: move.id.slice(4) as DogCommand, chance: obeyChance(settings.trainingPoints) });
    return true;
  }
  if (move.id.startsWith('rest:')) {
    startRest(5, move.id.slice(5) as RestKind);
    return true;
  }
  switch (move.id) {
    case 'toy': send({ type: 'toy' }); break;
    case 'peek':
    case 'kiss': send({ type: 'visit', how: move.id }); break;
    case 'work': if (soloUntil <= Date.now()) toggleSolo(); break;
    case 'drink': send({ type: 'drink' }); break;
    case 'meal': send({ type: 'meal' }); break;
    case 'hide': send({ type: 'hide' }); break;
    case 'ball': setBall(true); break;
    case 'laser': send({ type: 'laser', seconds: 30 }); break;
    case 'hunt': send({ type: 'hunt', on: true }); break;
    case 'rain': send({ type: 'treatRain', seconds: 20 }); break;
  }
  return true;
}

function tickActivity(): void {
  tickWork();
  const now = Date.now();
  let idleSec = 0;
  try {
    idleSec = powerMonitor.getSystemIdleTime();
  } catch {
    // Sin dato de inactividad: se asume que hay alguien.
  }

  const events = tracker.tick({
    now,
    idleSec,
    breaksEnabled: settings.breakReminders && !focusing() && !inMeeting(now) && !inDnd(now),
    breakEveryMin: settings.breakEveryMin,
  });
  for (const event of events) send(event);
  if (!tracker.isAway) stats.addActive(now, 1);
  for (const e of events) if (e.type === 'back' && e.awaySec >= 300) stats.add(now, 'breaks');
  // Que el aviso de agua no pise el saludo de bienvenida ni el aviso de descanso.
  if (events.some((e) => e.type === 'back' || e.type === 'break-due')) water.postpone(now, 60_000);

  if (focus.tick(now)) {
    water.postpone(now, 60_000);
    // Si estaba oculto, aparece: pediste que te avisara.
    notify({ type: 'focus-end', completed: true, minutes: focus.minutes });
    stats.add(now, 'focusSessions');
    stats.add(now, 'focusMin', focus.minutes);
    bump('focus');
    tracker.snooze(now);
    startRest(5, undefined, true);
  } else if (focus.active) {
    const left = focus.remainingMin(now);
    if (left !== lastFocusMin) {
      lastFocusMin = left;
      refreshTray();
    }
  }

  tickPomodoro(now);
  if (resting && now >= resting.until) endRest();

  if (hideUntil !== null && now >= hideUntil) showPet();

  // Los recordatorios esperan a que vuelvas si no hay nadie frente al equipo.
  if (!tracker.isAway) {
    const due = reminders.takeDue(now);
    if (due.length > 0) {
      water.postpone(now, 90_000);
      notify({ type: 'reminder', text: due.map((r) => r.text).join('\n') });
      bump('reminders', due.length);
      snooze.rang(due.map((r) => r.text), now);
      refreshTray();
    }
  }

  const shown = win !== null && !win.isDestroyed() && win.isVisible();
  const thirsty = water.tick({
    now,
    enabled: settings.waterReminders && shown,
    everyMin: settings.waterEveryMin,
    away: tracker.isAway,
    quiet: focusing() || inMeeting(now) || inDnd(now),
  });
  if (thirsty) {
    lastWaterAt = now;
    send({ type: 'water' });
  }

  const tired = eyes.tick({ now, enabled: settings.eyeBreaks && shown, everyMin: 20, away: tracker.isAway, quiet: inMeeting(now) || inDnd(now) || thirsty });
  if (tired) send({ type: 'eyes' });
  const slouch = posture.tick({ now, enabled: settings.postureReminders && shown, everyMin: 40, away: tracker.isAway, quiet: focusing() || inMeeting(now) || inDnd(now) || thirsty || tired });
  if (slouch) queueNotice('🪑 ¿Cómo va tu postura? Espalda apoyada, hombros sueltos y pantalla a la altura de los ojos.');

  syncAmbient();
  syncTimer();
  tickDay(now, shown);
}

function tickPomodoro(now: number): void {
  const change = pomodoro.tick(now);
  if (!change) {
    if (pomodoro.active) {
      const left = pomodoro.remainingMin(now);
      if (left !== lastFocusMin) {
        lastFocusMin = left;
        refreshTray();
      }
    }
    return;
  }
  const { ended, next } = change;
  if (ended.phase === 'focus') {
    stats.add(now, 'focusSessions');
    stats.add(now, 'focusMin', ended.minutes);
    bump('focus');
    if (next.phase === 'long-break') bump('pomodoros');
    tracker.snooze(now);
    water.postpone(now, 60_000);
    send({ type: 'focus-end', completed: false, minutes: ended.minutes });
    notify({
      type: 'notice',
      text: next.phase === 'long-break'
        ? `🍅 ¡Vuelta completa! ${POMODORO.rounds} focos listos. Descanso largo de ${next.minutes} min: levántate y camina un poco.`
        : `🍅 Foco ${ended.round} de ${POMODORO.rounds} listo. Descanso de ${next.minutes} min: estírate y toma agua.`,
    });
    startRest(next.minutes + 1);
  } else {
    endRest();
    notify({ type: 'focus-start', minutes: next.minutes });
  }
  refreshTray();
}

/** Lo que no necesita revisarse cada segundo: tareas, ánimo, equipo, reuniones. */
let slowTick = 0;
function tickDay(now: number, shown: boolean): void {
  // Las reuniones sí se revisan cada segundo: el aviso tiene que llegar a tiempo.
  if (settings.calendarUrl) {
    for (const m of meetingAlerts.tick(now, meetings, settings.meetingLeadMin)) {
      water.postpone(now, 90_000);
      notify({ type: 'reminder', text: meetingText(m) });
    }
    if (now - calendarFetchedAt > CALENDAR_REFRESH_MS) void refreshCalendar();
  }

  // Al terminar una reunión o el "No molestar", entrega lo que quedó esperando.
  const dndNow = inDnd(now);
  if (dndUntil !== null && !dndNow) {
    dndUntil = null;
    send({ type: 'dnd', on: false });
    refreshTray();
  }
  const onCall = inMeeting(now);
  if (onCall !== callSent) {
    callSent = onCall;
    send({ type: 'meeting', on: onCall });
  }
  const meetingNow = onCall || dndNow;
  if (meetingNow !== wasInMeeting) {
    wasInMeeting = meetingNow;
    refreshTray();
    if (!meetingNow && meetingHeld.length > 0) {
      const lines = meetingHeld.map((t) => `• ${t.split('\n')[0]}`).join('\n');
      meetingHeld = [];
      setTimeout(() => queueNotice(`Mientras tanto:\n${lines}`), 3000);
    }
  }

  if (++slowTick % 5 !== 0) return;
  const away = tracker.isAway;
  awayFrom = away ? awayFrom ?? now : null;
  const windowsOpen = Object.values(panels).some((w) => w && !w.isDestroyed()) || (reminderWin !== null && !reminderWin.isDestroyed());
  if (canAutoRestart({
    ready: updateReady !== null, awayMs: awayFrom === null ? 0 : now - awayFrom, focusing: pomodoro.active || focus.active, windowsOpen,
    hidden: userHidden, dnd: dndUntil !== null, waiting: held.length > 0 || meetingHeld.length > 0 || noticeQueue.length > 0, ballOut,
  })) {
    restartToUpdate();
    return;
  }
  const quiet = focusing() || !shown || meetingNow;

  const today = dayKey(now);
  if (today !== currentDay) {
    currentDay = today;
    tasks.rollover(now);
    sendSettings();
    dayChanged();
    refreshTray();
  }

  const pending = tasks.pending;
  const nudge = nudger.tick({ now, pending: pending.length, enabled: settings.taskNudges, away, quiet });
  if (nudge) {
    const list = pending.slice(0, 3).map((t) => `• ${t.text}`).join('\n');
    const more = pending.length > 3 ? `\n…y ${pending.length - 3} más` : '';
    const head = nudge === 'morning' ? `¡Buen día! Para hoy tienes ${pending.length}:` : `Te quedan ${pending.length} pendiente${pending.length === 1 ? '' : 's'}:`;
    water.postpone(now, 60_000);
    queueNotice(`${head}\n${list}${more}`);
  }

  const alerts = device.tick({
    now,
    enabled: settings.deviceAlerts,
    away,
    online: net.isOnline(),
    battery,
    uptimeSec: os.uptime(),
  });
  for (const a of alerts) {
    if (a.kind === 'battery') notify({ type: 'reminder', text: deviceText(a) });
    else gentle(deviceText(a));
  }

  mood.decay(5000, away);
  sendMood();
  if (mood.hungry && !away && !quiet && now - lastHungerNudge > HUNGER_NUDGE_MS) {
    lastHungerNudge = now;
    queueNotice('Tengo hambre… ¿me sirves comida? 🍽️ (menú → Comida)');
  }

  tickDaily(now, away, meetingNow, shown);

  if (slowTick % 60 === 0) {
    celebrate(achievements.update({ streak: stats.streak(now), named: !!settings.name }));
    stats.save();
    mood.save();
    growth.save();
    dayChanged();
  }
}

function hm(sec: number): string {
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

/** Fin de jornada, resumen semanal, aviso de noche, clima de la mañana y "madrugador". */
function tickDaily(now: number, away: boolean, meetingNow: boolean, shown: boolean): void {
  const d = new Date(now);
  const today = stats.today(now);
  const ready = !away && !meetingNow && shown;

  if (!away && d.getHours() < 8 && d.getHours() >= 4 && earlyCountedDay !== dayKey(now)) {
    earlyCountedDay = dayKey(now);
    bump('early');
  }

  const end = parseHHMM(settings.endOfDayTime) ?? { h: 18, m: 0 };
  if (endOfDay.tick({ now, ...end, enabled: settings.endOfDay, ready: ready && today.activeSec >= 30 * 60 })) {
    const parts = [`${hm(today.activeSec)} frente al equipo`];
    if (today.breaks) parts.push(`${today.breaks} pausa${today.breaks === 1 ? '' : 's'}`);
    if (today.focusSessions) parts.push(`${today.focusSessions} foco${today.focusSessions === 1 ? '' : 's'}`);
    if (today.tasksDone) parts.push(`${today.tasksDone} tarea${today.tasksDone === 1 ? '' : 's'} hecha${today.tasksDone === 1 ? '' : 's'}`);
    const pending = tasks.pending;
    const tomorrow = pending.length ? `\nPara mañana: ${pending.slice(0, 3).map((t) => t.text).join(', ')}${pending.length > 3 ? '…' : ''}` : '';
    const ask = today.moodScore ? '' : '\n¿Cómo estuvo tu día? Cuéntamelo en Mi día.';
    notify({ type: 'notice', text: `🏁 Son las ${settings.endOfDayTime}. ¡Hora de cortar!\nHoy: ${parts.join(', ')}.${tomorrow}${ask}` });
  }

  if (weekly.tick({ now, h: 16, m: 0, enabled: settings.weeklySummary, ready })) {
    const monday = new Date(now);
    monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const week = stats.history(now, 7).filter((x) => new Date(`${x.day}T12:00:00`).getTime() >= monday.getTime());
    const sum = (k: 'activeSec' | 'focusSessions' | 'water' | 'tasksDone'): number => week.reduce((a, x) => a + x.stats[k], 0);
    const best = week.reduce((a, x) => (x.stats.activeSec > a.stats.activeSec ? x : a), week[0]);
    const bestName = best ? new Date(`${best.day}T12:00:00`).toLocaleDateString('es', { weekday: 'long' }) : '';
    const bits = [`${hm(sum('activeSec'))} frente al equipo`, `${sum('focusSessions')} focos`, `${sum('water')} vasos de agua`, `${sum('tasksDone')} tareas`];
    const moods = week.map((x) => x.stats.moodScore).filter((m) => m > 0);
    const avg = moods.length ? MOOD_EMOJI[Math.round(moods.reduce((a, m) => a + m, 0) / moods.length)] : '';
    notify({ type: 'notice', text: `📊 Tu semana: ${bits.join(', ')}.${bestName ? `\nTu mejor día fue el ${bestName}.` : ''}${avg ? `\nÁnimo de la semana: ${avg}` : ''}\n¡Buen fin de semana!` });
  }

  if (lateNight.tick({ now, h: 23, m: 0, enabled: settings.lateNight, ready: ready && today.activeSec >= 10 * 60 })) {
    gentle('🌙 Ya es tarde. ¿Y si lo dejamos para mañana? Yo ya tengo sueño.');
  }

  if (dailyEvents.tick({ now, h: 7, m: 0, enabled: true, ready })) {
    for (const t of countdowns.todayNotices(now)) gentle(t);
    const { milestone } = settings.firstDay ? together(settings.firstDay, now) : { milestone: null };
    if (milestone) {
      gentle(milestone);
      send({ type: 'treat', kind: 'sausage' });
    }
  }

  if (morningQuote.tick({ now, h: 6, m: 0, enabled: settings.dailyQuote, ready: ready && today.activeSec >= 60 })) {
    gentle(`💬 Frase del día: ${quoteOfDay(now)}`);
  }

  if (settings.weatherPlace && morningWeather.tick({ now, h: 6, m: 0, enabled: true, ready })) {
    const place = settings.weatherPlace;
    void fetchForecast(place)
      .then((f) => gentle(weatherMessage(place.name, f)))
      .catch((err) => console.error('No se pudo consultar el clima:', err));
  }
}

// ------------------------------------------------------------------ clima

async function getJson(url: string): Promise<unknown> {
  const res = await net.fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`respuesta ${res.status}`);
  return res.json();
}

/** Busca la ciudad y la guarda en la configuración. */
async function locate(city: string): Promise<Place | null> {
  const place = parsePlace(await getJson(geocodeUrl(city)));
  if (place && settings.weatherCity === city.trim()) updateSettings({ weatherPlace: place });
  return place;
}

async function fetchForecast(place: Place) {
  const f = parseForecast(await getJson(forecastUrl(place)));
  if (!f) throw new Error('respuesta sin pronóstico');
  return f;
}

// ------------------------------------------------- llamar, estirar, sonido

/** El perro corre hasta donde está el cursor (si está en otra pantalla, se muda allá). */
function comeHere(): void {
  const point = screen.getCursorScreenPoint();
  const under = screen.getDisplayNearestPoint(point);
  if (under.id !== currentDisplay().id) moveToDisplay(under);
  showPet();
  send({ type: 'come', x: point.x - bounds.x });
}

function startStretch(): void {
  showPet();
  send({ type: 'stretch' });
}

/** Qué sonido ambiente corresponde ahora (puede ser "solo durante el foco"). */
function wantedAmbient(): Ambient {
  if (settings.ambient === 'off' || tracker.isAway) return 'off';
  if (settings.ambientFocusOnly && !focusing()) return 'off';
  return settings.ambient;
}

function syncAmbient(force = false): void {
  const want = wantedAmbient();
  if (want === ambientNow && !force) return;
  ambientNow = want;
  send({ type: 'ambient', kind: want });
}

// ---------------------------------------------------------------- caza

/** La ventana no toma el foco, así que Esc se escucha como atajo, y solo mientras se juega. */
let huntTimer: NodeJS.Timeout | null = null;

function setHunting(on: boolean): void {
  if (huntTimer) clearTimeout(huntTimer);
  huntTimer = null;
  globalShortcut.unregister('Escape');
  if (!on) return;
  listenEsc();
  // Por si algo sale mal: a los 3 minutos se suelta igual.
  huntTimer = setTimeout(stopHunt, 3 * 60_000);
}

function listenEsc(): void {
  try {
    globalShortcut.register('Escape', stopHunt);
  } catch {
    // Otra app lo tiene tomado: queda el clic derecho.
  }
}

/** Corta la caza (Esc, o la mascota se escondió) y devuelve los clics al escritorio. */
function stopHunt(): void {
  send({ type: 'hunt', on: false });
  setHunting(false);
  if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(true);
}

// ---------------------------------------------------------------- atajos

function registerShortcuts(): void {
  globalShortcut.unregisterAll();
  if (huntTimer) listenEsc();
  shortcutsOk = true;
  if (!settings.shortcuts) return refreshTray();
  const actions: [string, () => void][] = [
    [SHORTCUTS.note, () => openPanel('quick')],
    [SHORTCUTS.focus, toggleFocus],
    [SHORTCUTS.pet, () => (userHidden ? showPet() : hidePet(null))],
    [SHORTCUTS.come, comeHere],
  ];
  for (const [accel, fn] of actions) {
    try {
      if (!globalShortcut.register(accel, fn)) shortcutsOk = false;
    } catch {
      shortcutsOk = false;
    }
  }
  refreshTray();
}

// ---------------------------------------------------------------- app

function start(): void {
  settingsFile = path.join(app.getPath('userData'), 'settings.json');
  settings = loadSettings(settingsFile);
  water = new WaterReminder(Date.now(), settings.waterEveryMin);
  reminders = new ReminderStore(path.join(app.getPath('userData'), 'reminders.json'));
  stats = new StatsStore(path.join(app.getPath('userData'), 'stats.json'));
  tasks = new TaskStore(path.join(app.getPath('userData'), 'tasks.json'));
  mood = new Mood(path.join(app.getPath('userData'), 'mood.json'));
  achievements = new Achievements(path.join(app.getPath('userData'), 'achievements.json'));
  growth = new Growth(path.join(app.getPath('userData'), 'growth.json'), (c) => achievements.count(c));
  habits = new HabitStore(path.join(app.getPath('userData'), 'habits.json'));
  countdowns = new CountdownStore(path.join(app.getPath('userData'), 'countdowns.json'));
  posture = new WaterReminder(Date.now(), 40);
  if (!settings.firstDay) updateSettings({ firstDay: dayKey(Date.now()) });
  eyes = new WaterReminder(Date.now(), 20);
  registerPanelHandlers();

  if (isWin) app.setAppUserModelId('com.dusanap1991.pet');
  if (isMac) app.dock?.hide();

  ipcMain.on('pet:ready', (event) => {
    if (!isFromPet(event)) return;
    rendererReady = true;
    setHunting(false);
    sendSettings();
    sendMood(true);
    if (ballOut) send({ type: 'ball', out: true });
    syncAmbient(true);
    lastTimerKey = '';
    syncTimer();
    if (inDnd(Date.now())) send({ type: 'dnd', on: true });
    if (inMeeting(Date.now())) send({ type: 'meeting', on: true });
    if (tracker.isAway) send({ type: 'away' });
    if (resting) send({ type: 'rest', kind: resting.kind });
    if (focus.active) send({ type: 'focus-start', minutes: focus.minutes });
    if (pomodoro.inFocus) send({ type: 'focus-start', minutes: pomodoro.remainingMin(Date.now()) });
    if (__PET_BUILD__ > settings.lastBuild) {
      if (settings.lastBuild > 0) queueNotice(`✨ Me actualicé a la versión ${__PET_VERSION__}.`);
      updateSettings({ lastBuild: __PET_BUILD__ });
    }
  });

  ipcMain.on('pet:set-interactive', (event, on: unknown) => {
    if (!isFromPet(event)) return;
    win?.setIgnoreMouseEvents(on !== true);
  });

  ipcMain.on('pet:corner', (event, x: unknown) => {
    if (isFromPet(event) && typeof x === 'number' && x >= 0 && x <= 1) updateSettings({ cornerX: x });
  });

  ipcMain.on('pet:hunting', (event, on: unknown) => {
    if (isFromPet(event)) setHunting(on === true);
  });

  ipcMain.on('pet:dragging', (event, on: unknown) => {
    if (!isFromPet(event)) return;
    dragging = on === true;
  });

  ipcMain.on('pet:report', (event, kind: unknown) => {
    if (!isFromPet(event)) return;
    const ok: PetReport[] = ['pet', 'treat', 'play', 'drank', 'stretched', 'treat-cookie', 'treat-bone', 'treat-sausage', 'meal', 'tired', 'obeyed'];
    if (ok.includes(kind as PetReport)) onReport(kind as PetReport);
  });

  ipcMain.on('pet:battery', (event, level: unknown, charging: unknown) => {
    if (!isFromPet(event)) return;
    battery = typeof level === 'number' && level >= 0 && level <= 1 ? { level, charging: charging === true } : null;
  });

  ipcMain.on('pet:drop', (event, paths: unknown) => {
    if (isFromPet(event)) onDrop(paths);
  });

  ipcMain.on('pet:menu', (event) => {
    if (!isFromPet(event) || !win) return;
    buildMenu().popup({ window: win });
  });

  ipcMain.on('reminder:add', (event, raw: unknown) => {
    if (!isFromReminderForm(event)) return;
    const reminder = parseRequest(raw, Date.now());
    if (reminder && reminders.add(reminder)) {
      const every = repeatLabel({ id: '', ...reminder });
      send({ type: 'notice', text: `Anotado: te aviso ${clock(reminder.at)}${every ? ` (${every})` : ''}.` });
    }
    reminderWin?.close();
    refreshTray();
  });

  ipcMain.on('reminder:close', (event) => {
    if (isFromReminderForm(event)) reminderWin?.close();
  });

  createWindow();
  createTray();
  refreshIcons();
  registerShortcuts();
  app.on('will-quit', () => globalShortcut.unregisterAll());

  const stopWatching = watchWindows((windows) => {
    lastWindows = windows;
    updateFullscreen();
  });
  app.on('before-quit', stopWatching);
  watchTyping();
  app.on('before-quit', () => stopWork?.());
  app.on('before-quit', () => {
    stats.save();
    mood.save();
    growth.save();
  });
  void refreshCalendar();

  screen.on('display-metrics-changed', fitToDisplay);
  screen.on('display-added', fitToDisplay);
  screen.on('display-removed', fitToDisplay);

  const goAway = (): void => {
    for (const event of tracker.forceAway(Date.now())) send(event);
  };
  powerMonitor.on('lock-screen', goAway);
  powerMonitor.on('suspend', goAway);

  cursorTimer = setInterval(pollCursor, CURSOR_POLL_MS);
  activityTimer = setInterval(tickActivity, 1000);

  setTimeout(() => void lookForUpdate(false), 15_000);
  setInterval(() => void lookForUpdate(false), UPDATE_CHECK_MS);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showPet();
    refreshTray();
  });

  // La app vive en la bandeja: no se cierra aunque no haya ventanas.
  app.on('window-all-closed', () => {});

  app.on('before-quit', () => {
    clearInterval(cursorTimer);
    clearInterval(activityTimer);
  });

  void app.whenReady().then(start);
}
