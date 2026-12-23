/**
 * Mueve las patas delanteras del video de frente: cada pierna se estira o se encoge
 * de a poco desde el codo, así la pata llega a la tecla sin cortes en el pelo.
 */
import type { DeskPlan } from './desk';

const VS = `#version 300 es
in vec2 q;
out vec2 at;
uniform vec2 size;
void main() {
  at = q * size;
  gl_Position = vec4(q.x * 2.0 - 1.0, 1.0 - q.y * 2.0, 0.0, 1.0);
}`;
const FS = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D img;
uniform vec2 size;
uniform vec4 leg[2];   // centro, desde dónde se mueve, altura de la pata, medio ancho
uniform vec2 edge[2];  // bordes de la pata
uniform vec2 off[2];   // cuánto se corre
uniform float bob, only;
out vec4 color;
void main() {
  vec2 s = at;
  s.y -= bob * (1.0 - smoothstep(size.y * 0.35, size.y * 0.7, at.y));
  for (int i = 0; i < 2; i++) {
    float wy = smoothstep(leg[i].y, leg[i].z - 6.0, at.y);
    float wx = 1.0 - smoothstep(leg[i].w, leg[i].w + 30.0, abs(at.x - off[i].x * wy - leg[i].x));
    s -= off[i] * wy * wx;
  }
  vec2 uv = s / size;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { color = vec4(0.0); return; }
  color = texture(img, uv);
  if (only > 0.5) {
    float m = 0.0;
    for (int i = 0; i < 2; i++) {
      float inside = smoothstep(edge[i].x - 1.5, edge[i].x + 1.5, s.x) * (1.0 - smoothstep(edge[i].y - 1.5, edge[i].y + 1.5, s.x));
      m = max(m, inside * smoothstep(leg[i].z - 58.0, leg[i].z - 50.0, s.y));
    }
    color *= m;
  }
}`;

export class PawWarp {
  private static shared: PawWarp | null | undefined;
  /** El único que se usa, o null si el equipo no tiene WebGL (la mascota se ve igual, con las patas quietas). */
  static get(): PawWarp | null {
    if (PawWarp.shared === undefined) {
      try {
        PawWarp.shared = new PawWarp();
      } catch {
        PawWarp.shared = null;
      }
    }
    return PawWarp.shared;
  }

  readonly canvas = document.createElement('canvas');
  private readonly gl: WebGL2RenderingContext;
  private readonly u: Record<string, WebGLUniformLocation | null> = {};

  private constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('sin WebGL');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => (PawWarp.shared = null));
    const program = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'programa');
    gl.useProgram(program);
    for (const n of ['img', 'size', 'leg', 'edge', 'off', 'bob', 'only']) this.u[n] = gl.getUniformLocation(program, n);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const q = gl.getAttribLocation(program, 'q');
    gl.enableVertexAttribArray(q);
    gl.vertexAttribPointer(q, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  }

  /** Dibuja el cuadro en `canvas`. `only`: solo las patas, para ponerlas sobre el teclado. `fresh`: hay que leer el video de nuevo. */
  draw(video: HTMLVideoElement, w: number, h: number, ax: number, ay: number, plan: DeskPlan, off: [number, number][], bob: number, only: boolean, fresh = !only): boolean {
    const gl = this.gl;
    try {
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      // Las patas se dibujan justo después del cuerpo, con el mismo cuadro del video.
      if (fresh) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      gl.uniform1i(this.u.img, 0);
      gl.uniform2f(this.u.size, w, h);
      gl.uniform4fv(this.u.leg, plan.paws.flatMap((p) => [ax + p.x, ay + p.top, ay + p.y, p.half]));
      gl.uniform2fv(this.u.edge, plan.paws.flatMap((p) => [ax + p.left, ax + p.right]));
      gl.uniform2fv(this.u.off, off.flat());
      gl.uniform1f(this.u.bob, bob);
      gl.uniform1f(this.u.only, only ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return !gl.isContextLost();
    } catch {
      return false;
    }
  }
}
