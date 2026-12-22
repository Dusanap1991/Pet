/**
 * Lleva al perro de una pose a la otra. En vez de mezclar dos imágenes (se vería
 * doble), cada una va pegada a una malla que se mueve: la que se va hacia la pose
 * nueva, y la que llega desde la pose vieja. A mitad de camino las dos coinciden.
 *
 * Las mallas las calcula scripts/clips/flows.py. Un solo contexto WebGL sirve para
 * todos los perros; sin WebGL se usa un fundido simple.
 */
export const STAGE = { x: -440, y: -480, w: 880, h: 504 } as const;
const GRID_X = 88;
const GRID_Y = 50;

const MESH_VS = `#version 300 es
in vec2 q;
uniform sampler2D flow;
uniform float t, unit, mirror;
uniform vec4 clip;   // recorte del video dentro del lienzo: x, y, ancho, alto (0..1)
out vec2 uv;
void main() {
  vec2 at = q;
  vec2 f = (texture(flow, at).rg * 255.0 - 128.0) * unit / vec2(${STAGE.w}.0, ${STAGE.h}.0);
  vec2 p = q + f * t;
  // El video de salida puede estar espejado respecto del de llegada.
  vec2 s = vec2(mirror > 0.5 ? 1.0 - q.x : q.x, q.y);
  uv = (s - clip.xy) / clip.zw;
  gl_Position = vec4(p.x * 2.0 - 1.0, p.y * 2.0 - 1.0, 0.0, 1.0);
}`;
const MESH_FS = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D img;
out vec4 color;
void main() {
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) discard;
  color = texture(img, uv);
}`;
const MIX_VS = `#version 300 es
in vec2 q;
out vec2 uv;
void main() {
  uv = q;
  gl_Position = vec4(q.x * 2.0 - 1.0, 1.0 - q.y * 2.0, 0.0, 1.0);
}`;
const MIX_FS = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D a, b;
uniform float w;
out vec4 color;
void main() {
  vec4 m = mix(texture(a, uv), texture(b, uv), w);
  // El borde que solo tiene una de las dos se decide rápido: nada queda a medias.
  float alpha = clamp((m.a - 0.5) * 9.0 + 0.5, 0.0, 1.0);
  color = vec4(m.rgb / max(m.a, 0.004) * alpha, alpha);
}`;

export interface MorphSide {
  video: HTMLVideoElement;
  /** Dónde va el recorte en el lienzo común (px). */
  x: number;
  y: number;
  w: number;
  h: number;
}

type Uniforms = Record<string, WebGLUniformLocation | null>;

export class Morpher {
  private static shared: Morpher | null | undefined;
  /** El morfador compartido, o null si el equipo no tiene WebGL. */
  static get(): Morpher | null {
    if (Morpher.shared === undefined) {
      try {
        Morpher.shared = new Morpher();
      } catch {
        Morpher.shared = null;
      }
    }
    return Morpher.shared;
  }

  readonly canvas = document.createElement('canvas');
  private readonly gl: WebGL2RenderingContext;
  private readonly mesh: { program: WebGLProgram; u: Uniforms; vao: WebGLVertexArrayObject; count: number };
  private readonly mix: { program: WebGLProgram; u: Uniforms; vao: WebGLVertexArrayObject };
  private readonly layers: { tex: WebGLTexture; fbo: WebGLFramebuffer }[] = [];
  private readonly images: WebGLTexture[] = [];
  private readonly flows: WebGLTexture[] = [];
  private loadedFlow: Uint8Array | null = null;

  private constructor() {
    this.canvas.width = STAGE.w;
    this.canvas.height = STAGE.h;
    const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('sin WebGL');
    this.gl = gl;
    // Si el equipo pierde el contexto (suspensión, cambio de tarjeta), se vuelve al fundido.
    this.canvas.addEventListener('webglcontextlost', () => (Morpher.shared = null));

    const quads: number[] = [];
    for (let y = 0; y < GRID_Y; y++) {
      for (let x = 0; x < GRID_X; x++) {
        const [a, b, c, d] = [x / GRID_X, y / GRID_Y, (x + 1) / GRID_X, (y + 1) / GRID_Y];
        quads.push(a, b, c, b, a, d, c, b, c, d, a, d);
      }
    }
    this.mesh = { ...this.program(MESH_VS, MESH_FS, ['flow', 'img', 't', 'unit', 'mirror', 'clip'], new Float32Array(quads)), count: quads.length / 2 };
    this.mix = this.program(MIX_VS, MIX_FS, ['a', 'b', 'w'], new Float32Array([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1]));
    for (let i = 0; i < 2; i++) {
      const tex = this.texture();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, STAGE.w, STAGE.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      this.layers.push({ tex, fbo });
      this.images.push(this.texture());
      this.flows.push(this.texture());
    }
    if (gl.getError() !== gl.NO_ERROR) throw new Error('WebGL incompleto');
  }

  private texture(): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  private program(vs: string, fs: string, names: string[], points: Float32Array): { program: WebGLProgram; u: Uniforms; vao: WebGLVertexArrayObject } {
    const gl = this.gl;
    const program = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'programa');
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'q');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    return { program, vao, u: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, n)])) };
  }

  /**
   * Dibuja en `canvas` la pose intermedia. `t` va de 0 (sale) a 1 (llega); `flow` trae las
   * dos mallas seguidas (ida y vuelta), de `gw`×`gh` puntos; `mirror`: el que sale va espejado.
   */
  draw(from: MorphSide, to: MorphSide, flow: Uint8Array, gw: number, gh: number, unit: number, t: number, mirror: boolean): boolean {
    const gl = this.gl;
    try {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      if (flow !== this.loadedFlow) {
        // Al subir datos crudos no se toca la premultiplicación.
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        const half = gw * gh * 2;
        for (let i = 0; i < 2; i++) {
          gl.bindTexture(gl.TEXTURE_2D, this.flows[i]);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, gw, gh, 0, gl.RG, gl.UNSIGNED_BYTE, flow, i * half);
        }
        this.loadedFlow = flow;
      }
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.disable(gl.BLEND);
      gl.useProgram(this.mesh.program);
      gl.bindVertexArray(this.mesh.vao);
      gl.viewport(0, 0, STAGE.w, STAGE.h);
      gl.uniform1i(this.mesh.u.flow, 0);
      gl.uniform1i(this.mesh.u.img, 1);
      gl.uniform1f(this.mesh.u.unit, unit);
      [from, to].forEach((side, i) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.layers[i].fbo);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.images[i]);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, side.video);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.flows[i]);
        gl.uniform1f(this.mesh.u.t, i === 0 ? t : 1 - t);
        gl.uniform1f(this.mesh.u.mirror, i === 0 && mirror ? 1 : 0);
        gl.uniform4f(this.mesh.u.clip, (side.x - STAGE.x) / STAGE.w, (side.y - STAGE.y) / STAGE.h, side.w / STAGE.w, side.h / STAGE.h);
        gl.drawArrays(gl.TRIANGLES, 0, this.mesh.count);
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.mix.program);
      gl.bindVertexArray(this.mix.vao);
      gl.uniform1i(this.mix.u.a, 0);
      gl.uniform1i(this.mix.u.b, 1);
      // El cambio de una imagen a la otra ocurre cuando ya coinciden, a mitad de camino.
      gl.uniform1f(this.mix.u.w, Math.min(1, Math.max(0, (t - 0.2) / 0.6)));
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.layers[0].tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.layers[1].tex);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      return !gl.isContextLost();
    } catch {
      return false;
    }
  }
}
