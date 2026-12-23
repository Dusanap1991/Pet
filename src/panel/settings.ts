import { $, panel } from './panel';

type Thing = 'head' | 'keyboard' | 'bed';

interface PanelSettings {
  name: string;
  sound: boolean;
  calendarUrl: string;
  meetingLeadMin: number;
  dropFolder: string;
  deviceAlerts: boolean;
  taskNudges: boolean;
  quietInMeetings: boolean;
  shortcuts: boolean;
  shortcutsOk: boolean;
  endOfDay: boolean;
  endOfDayTime: string;
  weeklySummary: boolean;
  lateNight: boolean;
  eyeBreaks: boolean;
  weatherCity: string;
  weatherPlace: string;
  costumes: boolean;
  coat: string;
  coats: [string, string][];
  style: string;
  waterGoal: number;
  waterGoals: number[];
  dailyQuote: boolean;
  showTimer: boolean;
  speak: boolean;
  postureReminders: boolean;
  workMode: string;
  workModes: [string, string][];
  gear: boolean;
  surprises: boolean;
  thingsAlways: boolean;
  showBed: boolean;
  showBowl: boolean;
  showWater: boolean;
  showToy: boolean;
  canMove: boolean;
  level: number;
  things: Record<Thing, { id: string; label: string; level: number }[]>;
  head: string;
  keyboard: string;
  bed: string;
  species: string;
  speciesList: [string, string][];
  cuyCoat: string;
  cuyCoats: [string, string][];
}

const set = (patch: Partial<PanelSettings>): Promise<unknown> => panel().invoke('settings:set', patch);

const name = $<HTMLInputElement>('name');
const url = $<HTMLInputElement>('calendarUrl');
const lead = $<HTMLSelectElement>('meetingLeadMin');
const status = $<HTMLParagraphElement>('calendar-status');
const checks = [
  'sound', 'deviceAlerts', 'taskNudges', 'quietInMeetings', 'shortcuts', 'endOfDay', 'weeklySummary', 'lateNight', 'eyeBreaks', 'costumes',
  'dailyQuote', 'showTimer', 'speak', 'postureReminders', 'gear', 'surprises', 'showBed', 'showBowl', 'showWater', 'showToy',
] as const;
const coat = $<HTMLSelectElement>('coat');
const style = $<HTMLSelectElement>('style');
const waterGoal = $<HTMLSelectElement>('waterGoal');
const workMode = $<HTMLSelectElement>('workMode');
const endTime = $<HTMLInputElement>('endOfDayTime');
const city = $<HTMLInputElement>('weatherCity');
const weatherStatus = $<HTMLParagraphElement>('weather-status');

// En Mac la tecla se llama Opción.
if (navigator.platform.toLowerCase().includes('mac')) for (const id of ['alt1', 'alt2', 'alt3', 'alt4']) $(id).textContent = '⌥ Opción';

function showStatus(text: string, kind: 'ok' | 'error' | '' = ''): void {
  status.textContent = text;
  status.className = `status ${kind}`;
}

/** Los menús de mascota y color: se llenan una vez y muestran solo lo que corresponde. */
function loadSpecies(s: PanelSettings): void {
  const fill = (id: 'species' | 'cuyCoat', options: [string, string][]): void => {
    const el = $<HTMLSelectElement>(id);
    if (el.options.length === 0) {
      for (const [value, label] of options) el.add(new Option(label, value));
      el.addEventListener('change', () => void set({ [id]: el.value }));
    }
    el.value = s[id];
  };
  fill('species', s.speciesList);
  fill('cuyCoat', s.cuyCoats);
  for (const el of document.querySelectorAll<HTMLElement>('[data-for]')) el.hidden = el.dataset.for !== s.species;
}

/** Adorno, teclado y cama: lo que falta desbloquear queda con candado. */
function loadThings(s: PanelSettings): void {
  $('level').textContent = `nivel ${s.level}`;
  for (const key of ['head', 'keyboard', 'bed'] as const) {
    const el = $<HTMLSelectElement>(key);
    el.replaceChildren(...s.things[key].map((p) => {
      const o = new Option(p.level > s.level ? `🔒 ${p.label} (nivel ${p.level})` : p.label, p.id);
      o.disabled = p.level > s.level;
      return o;
    }));
    el.value = s[key];
  }
  $<HTMLSelectElement>('thingsAlways').value = s.thingsAlways ? '1' : '';
  const move = $<HTMLButtonElement>('moveCorner');
  move.disabled = !s.canMove;
  move.textContent = s.thingsAlways ? 'Mover su rincón' : 'Mover su cama';
}
for (const key of ['head', 'keyboard', 'bed'] as const) {
  const el = $<HTMLSelectElement>(key);
  el.addEventListener('change', () => void set({ [key]: el.value }));
}
$<HTMLSelectElement>('thingsAlways').addEventListener('change', (e) => void set({ thingsAlways: (e.target as HTMLSelectElement).value === '1' }));
$('moveCorner').addEventListener('click', () => void panel().invoke('corner:move'));

async function load(): Promise<void> {
  const s = await panel().invoke<PanelSettings>('settings:get');
  loadSpecies(s);
  loadThings(s);
  if (document.activeElement !== name) name.value = s.name;
  if (document.activeElement !== url) url.value = s.calendarUrl;
  lead.value = String(s.meetingLeadMin);
  for (const key of checks) $<HTMLInputElement>(key).checked = s[key];
  if (coat.options.length === 0) for (const [id, label] of s.coats) coat.add(new Option(label, id));
  coat.value = s.coat;
  style.value = s.style;
  if (workMode.options.length === 0) for (const [id, label] of s.workModes) workMode.add(new Option(label, id));
  workMode.value = s.workMode;
  if (waterGoal.options.length === 0) for (const n of s.waterGoals) waterGoal.add(new Option(String(n), String(n)));
  waterGoal.value = String(s.waterGoal);
  if (document.activeElement !== endTime) endTime.value = s.endOfDayTime;
  endTime.disabled = !s.endOfDay;
  if (document.activeElement !== city) city.value = s.weatherCity;
  if (s.weatherPlace && !weatherStatus.textContent) {
    weatherStatus.textContent = `Ubicación: ${s.weatherPlace}`;
    weatherStatus.className = 'status';
  }
  $('shortcuts-status').textContent = s.shortcuts && !s.shortcutsOk ? 'Algún atajo ya lo usa otra aplicación y no se pudo activar.' : '';
  $('dropFolder').textContent = s.dropFolder || 'Sin carpeta: te pregunto cada vez';
  $('dropFolder').title = s.dropFolder;
  $<HTMLButtonElement>('clearFolder').hidden = !s.dropFolder;
}

name.addEventListener('change', () => void set({ name: name.value }));
coat.addEventListener('change', () => void set({ coat: coat.value }));
style.addEventListener('change', () => void set({ style: style.value }));
workMode.addEventListener('change', () => void set({ workMode: workMode.value }));
waterGoal.addEventListener('change', () => void set({ waterGoal: Number(waterGoal.value) }));
endTime.addEventListener('change', () => void set({ endOfDayTime: endTime.value }));

async function testWeather(): Promise<void> {
  weatherStatus.textContent = 'Consultando…';
  weatherStatus.className = 'status';
  const r = await panel().invoke<{ ok: boolean; message: string }>('weather:test', city.value);
  weatherStatus.textContent = r.message;
  weatherStatus.className = `status ${r.ok ? 'ok' : 'error'}`;
}
city.addEventListener('change', () => {
  weatherStatus.textContent = '';
  void set({ weatherCity: city.value }).then(() => (city.value.trim() ? testWeather() : undefined));
});
$('weatherTest').addEventListener('click', () => void testWeather());
lead.addEventListener('change', () => void set({ meetingLeadMin: Number(lead.value) }));
for (const key of checks) {
  const box = $<HTMLInputElement>(key);
  box.addEventListener('change', () => void set({ [key]: box.checked }));
}

async function testCalendar(): Promise<void> {
  showStatus('Consultando…');
  const r = await panel().invoke<{ ok: boolean; message: string }>('calendar:test', url.value);
  showStatus(r.message, r.ok ? 'ok' : 'error');
}

url.addEventListener('change', () => {
  void set({ calendarUrl: url.value }).then(() => (url.value.trim() ? testCalendar() : showStatus('')));
});
$('test').addEventListener('click', () => void testCalendar());

$('choose').addEventListener('click', () => void panel().invoke('folder:choose').then(load));
$('clearFolder').addEventListener('click', () => void set({ dropFolder: '' }).then(load));

panel().on('settings:changed', () => void load());
void load();
