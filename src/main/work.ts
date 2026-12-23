/**
 * "Trabaja contigo": cuándo la mascota saca su teclado y se pone a escribir.
 *
 * Solo se mira el nombre del programa que está al frente y CUÁNTAS teclas se
 * apretaron, nunca cuáles. No se guarda nada ni sale del equipo, y no hace falta
 * dar permisos: son contadores que el sistema ya lleva.
 */
import { spawn, type ChildProcess } from 'node:child_process';

/** apps = solo con programas de oficina; any = siempre que escribas. */
export type WorkMode = 'apps' | 'any' | 'off';
export const WORK_MODES: [WorkMode, string][] = [
  ['apps', 'En Word, Excel y otros de oficina'],
  ['any', 'Siempre que escriba'],
  ['off', 'No'],
];

// En Windows llega el nombre del proceso (WINWORD); en Mac, el de la app (Microsoft Word).
const WORK_APPS =
  /^(winword|excel|powerpnt|outlook|olk|onenote|onenotem|msaccess|mspub|visio|winproj|soffice(\.bin)?|swriter|scalc|simpress|notepad|wordpad|wps|et|wpp|notion|obsidian|evernote|microsoft (word|excel|powerpoint|outlook|onenote)|pages|numbers|keynote|notes|notas|textedit|mail|libreoffice|openoffice)$/i;

export function isWorkApp(name: string): boolean {
  return WORK_APPS.test(name.trim());
}

/** Teclas seguidas que hacen falta para empezar, y en cuánto tiempo. */
const START = { apps: { keys: 3, ms: 5_000 }, any: { keys: 10, ms: 8_000 } } as const;
/** Sin escribir por este rato, guarda el teclado. */
const REST_MS = { apps: 60_000, any: 25_000 } as const;
/** Al cambiar de programa espera un poco: puede que solo mires algo y vuelvas. */
const LEAVE_MS = 6_000;

/** Decide cuándo trabaja, a partir del programa al frente y las teclas contadas. */
export class WorkTracker {
  private app = '';
  private leftAt = 0;
  private lastKey = 0;
  private recent: number[] = [];
  working = false;

  setApp(name: string, now: number): void {
    if (isWorkApp(this.app) && !isWorkApp(name)) this.leftAt = now;
    this.app = name;
  }

  /** Se apretaron `n` teclas. Devuelve true si la mascota las tiene que imitar. */
  keys(n: number, now: number, mode: WorkMode): boolean {
    if (mode === 'off' || (mode === 'apps' && !isWorkApp(this.app))) return false;
    this.lastKey = now;
    const { keys, ms } = START[mode];
    for (let i = 0; i < Math.min(n, keys); i++) this.recent.push(now);
    this.recent = this.recent.filter((t) => now - t <= ms).slice(-keys);
    if (this.recent.length >= keys) this.working = true;
    return this.working;
  }

  /** Revisa si ya toca dejar de trabajar. */
  tick(now: number, mode: WorkMode, away: boolean): boolean {
    if (!this.working) return false;
    const left = mode === 'apps' && !isWorkApp(this.app) && now - this.leftAt >= LEAVE_MS;
    if (away || mode === 'off' || left || now - this.lastKey >= REST_MS[mode]) {
      this.working = false;
      this.recent = [];
    }
    return this.working;
  }
}

/** Cada línea es "PET-A:programa" (cambió el que está al frente) o "PET-K:3" (se apretaron 3 teclas). */
export function parseLine(line: string): { app: string } | { keys: number } | null {
  const m = /^PET-([AK]):(.*)$/.exec(line.trim());
  if (!m) return null;
  if (m[1] === 'A') return { app: m[2].trim() };
  const n = Number(m[2]);
  return Number.isInteger(n) && n > 0 && n < 1000 ? { keys: n } : null;
}

/** macOS: el contador de teclas del sistema y el dueño de la primera ventana. */
const MAC = `
ObjC.import('CoreGraphics');
function run() {
  var app = null, keys = $.CGEventSourceCounterForEventType(0, 10);
  // Termina cada tanto y la app lo vuelve a lanzar: así nunca acumula memoria.
  for (var i = 0; i < 6000; i++) {
    if (i % 12 === 0) {
      var info = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(1 | 16, 0))) || [];
      for (var j = 0; j < info.length; j++) {
        var b = info[j].kCGWindowBounds;
        if (info[j].kCGWindowLayer !== 0 || !b || b.Width < 200 || b.Height < 120) continue;
        var name = String(info[j].kCGWindowOwnerName || '');
        if (name !== app) { app = name; console.log('PET-A:' + name); }
        break;
      }
    }
    var now = $.CGEventSourceCounterForEventType(0, 10);
    if (now > keys) console.log('PET-K:' + (now - keys));
    keys = now;
    delay(0.1);
  }
}
`;

/**
 * Windows: la hora del último uso del teclado o mouse, descontando el mouse (si se
 * movió el cursor o hay un botón apretado). No se lee ninguna tecla.
 */
const WINDOWS_CS = `
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
public static class PetWork {
  [StructLayout(LayoutKind.Sequential)] struct LII { public uint size; public uint time; }
  [StructLayout(LayoutKind.Sequential)] struct PT { public int x; public int y; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LII i);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out PT p);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static void Run(int parent) {
    LII i = new LII(); i.size = (uint)Marshal.SizeOf(typeof(LII));
    GetLastInputInfo(ref i);
    uint last = i.time, shown = 0; PT at; GetCursorPos(out at); string app = null; int n = 0, mouse = 0;
    while (true) {
      if (n++ % 16 == 0) {
        try { Process.GetProcessById(parent); } catch { return; }
        uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid);
        if (pid != 0 && pid != shown) {
          shown = pid; string name = "";
          try { name = Process.GetProcessById((int)pid).ProcessName; } catch { }
          if (name != app) { app = name; Console.WriteLine("PET-A:" + name); }
        }
      }
      PT p; GetCursorPos(out p); GetLastInputInfo(ref i);
      if (p.x != at.x || p.y != at.y) mouse = 4;
      if (i.time != last && mouse == 0) Console.WriteLine("PET-K:1");
      if (mouse > 0) mouse--;
      last = i.time; at = p;
      Thread.Sleep(55);
    }
  }
}`;

function command(): { file: string; args: string[] } | null {
  if (process.platform === 'darwin') return { file: '/usr/bin/osascript', args: ['-l', 'JavaScript', '-e', MAC] };
  if (process.platform === 'win32') {
    const script = `$ErrorActionPreference='Stop'; Add-Type -TypeDefinition @'\n${WINDOWS_CS}\n'@; [PetWork]::Run(${process.pid})`;
    return { file: 'powershell.exe', args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script] };
  }
  return null;
}

/**
 * Empieza a contar. Si el equipo no lo permite (por ejemplo, por una política de la
 * empresa), no insiste: la mascota sigue igual, solo que no se pone a trabajar sola.
 */
export function watchWork(onApp: (name: string) => void, onKeys: (n: number) => void): () => void {
  const cmd = command();
  if (!cmd) return () => {};
  let child: ChildProcess | null = null;
  let stopped = false;
  let quickFailures = 0;
  let again: NodeJS.Timeout | undefined;

  const launch = (): void => {
    if (stopped) return;
    const startedAt = Date.now();
    try {
      child = spawn(cmd.file, cmd.args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch {
      return;
    }
    // osascript escribe console.log por la salida de diagnóstico; PowerShell, por la normal.
    for (const stream of [child.stdout, child.stderr]) {
      let buffer = '';
      stream?.setEncoding('utf8');
      stream?.on('data', (chunk: string) => {
        buffer += chunk;
        let nl: number;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const msg = parseLine(buffer.slice(0, nl));
          buffer = buffer.slice(nl + 1);
          if (!msg || stopped) continue;
          if ('app' in msg) onApp(msg.app);
          else onKeys(msg.keys);
        }
      });
    }
    child.on('error', () => {});
    child.on('exit', () => {
      child = null;
      quickFailures = Date.now() - startedAt < 8000 ? quickFailures + 1 : 0;
      if (!stopped && quickFailures < 3) again = setTimeout(launch, 1000);
    });
  };

  launch();
  return () => {
    stopped = true;
    clearTimeout(again);
    child?.kill();
  };
}
