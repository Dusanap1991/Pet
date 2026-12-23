import type { BedKind, CornerThing, HeadKind, KeyboardKind, PetEvent } from '../shared/types';

/** Alto de la barra de tareas falsa de la vista previa. */
export const DEMO_TASKBAR = 48;

/**
 * Vista previa en un navegador común, sin Electron: un escritorio falso y
 * botones para disparar los mismos eventos que manda la app de verdad.
 */
export function setupDemo(emit: (e: PetEvent) => void): void {
  document.body.classList.add('demo');

  const bar = document.createElement('div');
  bar.className = 'demo-taskbar';
  document.body.appendChild(bar);

  const panel = document.createElement('div');
  panel.className = 'demo-panel';
  const title = document.createElement('strong');
  title.textContent = 'Vista previa: clic para acariciar, arrastra para levantarlo';
  panel.appendChild(title);

  const add = (label: string, fn: () => void): void => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', fn);
    panel.appendChild(b);
  };

  add('Premio', () => emit({ type: 'treat' }));
  add('Salchicha', () => emit({ type: 'treat', kind: 'sausage' }));
  add('Comida', () => emit({ type: 'meal' }));
  add('Esconder', () => emit({ type: 'hide' }));
  add('Láser', () => emit({ type: 'laser', seconds: 30 }));
  add('Lluvia de premios', () => emit({ type: 'treatRain', seconds: 20 }));
  let work = false;
  add('Trabajar', () => emit({ type: 'work', on: (work = !work), solo: true }));
  window.addEventListener('keydown', () => work && emit({ type: 'keys', n: 1 }));
  add('Caza', () => emit({ type: 'hunt', on: true }));
  add('Siéntate', () => emit({ type: 'command', cmd: 'sit', chance: 1 }));
  add('Me fui (duerme)', () => emit({ type: 'away' }));
  add('Volví', () => emit({ type: 'back', awaySec: 600 }));
  add('Aviso de descanso', () => emit({ type: 'break-due', minutes: 50 }));
  add('Aviso de agua', () => emit({ type: 'water' }));
  add('Anoté un vaso', () => emit({ type: 'glass', goal: false }));
  const rests = [null, 'blanket', 'sofa', 'phone'] as const;
  let rest: (typeof rests)[number] = null;
  add('Descansar: manta / sofá / celular / no', () => emit({ type: 'rest', kind: (rest = rests[(rests.indexOf(rest) + 1) % rests.length]) }));
  add('Se asoma', () => emit({ type: 'visit', how: 'peek' }));
  add('Besito', () => emit({ type: 'visit', how: 'kiss' }));
  add('Recordatorio', () => emit({ type: 'reminder', text: 'Llamar a Ana' }));
  add('Empezar foco', () => emit({ type: 'focus-start', minutes: 25 }));
  add('Terminar foco', () => emit({ type: 'focus-end', completed: true, minutes: 25 }));
  let ball = false;
  add('Pelota', () => emit({ type: 'ball', out: (ball = !ball) }));
  add('Triste', () => emit({ type: 'mood', joy: 10, food: 10 }));
  add('Feliz', () => emit({ type: 'mood', joy: 90, food: 90 }));
  add('Tareas', () => emit({ type: 'notice', text: '¡Buen día! Para hoy tienes 2:\n• Enviar informe\n• Llamar a Ana' }));
  const look = { size: 'm' as const, sound: false, name: '', style: '2d' as '2d' | '3d' | 'photo', speak: false, species: 'dog' as 'dog' | 'cuy', cuyCoat: 'tricolor' as const,
    head: 'none' as HeadKind, keyboard: 'pastel' as KeyboardKind, gear: true, surprises: false, corner: { bed: 'classic' as BedKind, x: 1, always: false, has: ['bed', 'bowl', 'water', 'toy'] as CornerThing[] } };
  const styles = ['2d', 'photo', '3d'] as const;
  add('Estilo: dibujo / realista / 3D', () => {
    look.style = styles[(styles.indexOf(look.style) + 1) % styles.length];
    emit({ type: 'settings', ...look, coat: 'red', outfit: null });
  });
  add('Mascota: perro / cuy', () => {
    look.species = look.species === 'dog' ? 'cuy' : 'dog';
    emit({ type: 'settings', ...look, coat: 'red', outfit: null });
  });
  const next = <T>(list: readonly T[], now: T): T => list[(list.indexOf(now) + 1) % list.length];
  const refresh = (): void => emit({ type: 'settings', ...look, coat: 'red', outfit: null });
  add('Adorno', () => {
    look.head = next(['none', 'bow', 'flower', 'cap', 'crown'] as const, look.head);
    refresh();
  });
  add('Teclado', () => {
    look.keyboard = next(['pastel', 'white', 'black', 'rgb', 'retro'] as const, look.keyboard);
    refresh();
  });
  add('Cama', () => {
    look.corner.bed = next(['classic', 'blue', 'cloud', 'royal'] as const, look.corner.bed);
    refresh();
  });
  add('Sus cosas: cuando las necesita / siempre', () => {
    look.corner.always = !look.corner.always;
    refresh();
  });
  add('Juguete', () => emit({ type: 'toy' }));
  add('Mover su rincón', () => emit({ type: 'move-corner' }));
  let call = false;
  add('Reunión', () => emit({ type: 'meeting', on: (call = !call) }));
  add('Navidad', () => emit({ type: 'settings', ...look, coat: 'red', outfit: 'santa' }));
  add('Halloween', () => emit({ type: 'settings', ...look, coat: 'blacktan', outfit: 'witch' }));
  add('Bufanda', () => emit({ type: 'settings', ...look, coat: 'dapple', outfit: 'scarf' }));
  add('Sin disfraz', () => emit({ type: 'settings', ...look, coat: 'red', outfit: null }));
  add('Vista 20-20-20', () => emit({ type: 'eyes' }));
  add('Estirarse', () => emit({ type: 'stretch' }));
  add('Respirar', () => emit({ type: 'breathe' }));
  add('Foco 25 min', () => emit({ type: 'timer', endsAt: Date.now() + 25 * 60_000, icon: '🍅', label: 'foco' }));
  add('Ven aquí', () => emit({ type: 'come', x: 150 }));
  add('Lluvia', () => emit({ type: 'ambient', kind: 'rain' }));
  add('Fondo claro/oscuro', () => document.body.classList.toggle('dark'));

  document.body.appendChild(panel);
}
