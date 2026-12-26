import type {
  EffectId,
  EffectSettings,
  EffectUse,
} from "@/features/presentations/effects/catalogue";
import { lettersIn } from "@/features/presentations/effects/letters";
import { buildLetterMesh, buildMesh, VERTEX_FLOATS } from "@/features/presentations/effects/meshes";
import {
  type EffectShader,
  FRAGMENT_MAIN,
  FRAGMENT_PRELUDE,
  PLAIN,
  SHADERS,
  STILL,
  VERTEX_MAIN,
  VERTEX_PRELUDE,
} from "@/features/presentations/effects/shaders";
import type { Sprite } from "@/features/presentations/effects/sprite";
import { goneAt, TRAVEL } from "@/features/presentations/effects/timing";

export interface EffectJob {
  use: EffectUse;
  settings: EffectSettings;
  leaving: Sprite | null;
  arriving: Sprite | null;
}

export interface EffectPainter {
  draw(target: HTMLCanvasElement, job: EffectJob, progress: number): void;
  release(): void;
}

interface Program {
  handle: WebGLProgram;
  uniform: (name: string) => WebGLUniformLocation | null;
}

const ATTRIBUTES = [
  ["a_uv", 2],
  ["a_centre", 2],
  ["a_random", 4],
] as const;

function compile(gl: WebGLRenderingContext, shader: EffectShader): Program {
  const handle = gl.createProgram();
  const sources = [
    [gl.VERTEX_SHADER, VERTEX_PRELUDE + (shader.move ?? STILL) + VERTEX_MAIN],
    [gl.FRAGMENT_SHADER, FRAGMENT_PRELUDE + (shader.paint ?? PLAIN) + FRAGMENT_MAIN],
  ] as const;
  for (const [type, source] of sources) {
    const part = gl.createShader(type);
    if (!part) throw new Error("Could not create a shader");
    gl.shaderSource(part, source);
    gl.compileShader(part);
    if (!gl.getShaderParameter(part, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getShaderInfoLog(part) ?? "A shader did not compile");
    }
    gl.attachShader(handle, part);
  }
  for (const [index, [name]] of ATTRIBUTES.entries()) gl.bindAttribLocation(handle, index, name);
  gl.linkProgram(handle);
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getProgramInfoLog(handle) ?? "A shader did not link");
  }
  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    handle,
    uniform: (name) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(handle, name));
      return places.get(name) ?? null;
    },
  };
}

class ShaderPainter {
  private readonly programs = new Map<string, Program>();
  private readonly meshes = new Map<string, { buffer: WebGLBuffer; count: number }>();
  private readonly letters = new Map<Sprite, { buffer: WebGLBuffer; count: number }>();
  private readonly textures = new Map<Sprite, WebGLTexture>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly gl: WebGLRenderingContext
  ) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthFunc(gl.LEQUAL);
  }

  get lost(): boolean {
    return this.gl.isContextLost();
  }

  private program(effect: keyof typeof SHADERS): Program {
    const known = this.programs.get(effect);
    if (known) return known;
    const made = compile(this.gl, SHADERS[effect]);
    this.programs.set(effect, made);
    return made;
  }

  private mesh(settings: EffectSettings, shader: EffectShader, sprite: Sprite) {
    if (shader.mesh === "letters") return this.letterMesh(sprite);
    const aspect = sprite.box.width / sprite.box.height;
    const { columns, rows } = shader.grid?.(settings, aspect) ?? { columns: 1, rows: 1 };
    const kind = shader.mesh ?? "sheet";
    const key = `${kind} ${columns} ${rows} ${kind === "hexagons" ? aspect : ""}`;
    const known = this.meshes.get(key);
    if (known) return known;
    const made = this.upload(buildMesh(kind, columns, rows, aspect));
    this.meshes.set(key, made);
    return made;
  }

  private upload(floats: Float32Array) {
    const { gl } = this;
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, floats, gl.STATIC_DRAW);
    return { buffer, count: floats.length / VERTEX_FLOATS };
  }

  private letterMesh(sprite: Sprite) {
    const known = this.letters.get(sprite);
    if (known) return known;
    const made = this.upload(buildLetterMesh(lettersIn(sprite.picture)));
    this.letters.set(sprite, made);
    return made;
  }

  private texture(sprite: Sprite): WebGLTexture {
    const known = this.textures.get(sprite);
    if (known) return known;
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sprite.picture);
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
      gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    this.textures.set(sprite, texture);
    return texture;
  }

  private drawSprite(
    settings: EffectSettings,
    sprite: Sprite,
    gone: number,
    side: 1 | -1,
    progress: number
  ): void {
    const { gl, canvas } = this;
    const effect = settings.effect as keyof typeof SHADERS;
    const { box } = sprite;
    const mesh = this.mesh(settings, SHADERS[effect], sprite);
    const { handle, uniform } = this.program(effect);
    const { width, height } = canvas;
    const [x, y] = TRAVEL[settings.direction ?? "left"];
    // biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
    gl.useProgram(handle);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
    let offset = 0;
    for (const [index, [, size]] of ATTRIBUTES.entries()) {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, size, gl.FLOAT, false, VERTEX_FLOATS * 4, offset * 4);
      offset += size;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.texture(sprite));
    gl.uniform4f(
      uniform("u_box"),
      (box.x + box.width / 2 - width / 2) / height,
      (height / 2 - box.y - box.height / 2) / height,
      box.width / height,
      box.height / height
    );
    gl.uniform1f(uniform("u_aspect"), width / height);
    gl.uniform1f(uniform("u_gone"), gone);
    gl.uniform1f(uniform("u_time"), (progress * settings.duration) / 1000);
    gl.uniform1f(uniform("u_side"), side);
    gl.uniform1f(uniform("u_intensity"), settings.intensity ?? 1);
    gl.uniform1f(uniform("u_extra"), Object.values(settings.extras ?? {})[0] ?? 0);
    gl.uniform2f(uniform("u_dir"), x * side, y * side);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    if (mesh.count > 6) gl.enable(gl.DEPTH_TEST);
    else gl.disable(gl.DEPTH_TEST);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  draw(target: HTMLCanvasElement, job: EffectJob, progress: number): void {
    const { gl, canvas } = this;
    const { settings, use } = job;
    const shader = SHADERS[settings.effect as keyof typeof SHADERS];
    if (canvas.width !== target.width || canvas.height !== target.height) {
      canvas.width = target.width;
      canvas.height = target.height;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, use === "slide" ? 1 : 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const gone = goneAt(progress, settings.easing, use, shader.slide);
    const layers = [
      { sprite: job.arriving, gone: gone.arriving, side: -1 as const },
      { sprite: job.leaving, gone: gone.leaving, side: 1 as const },
    ];
    if (shader.arrivingOnTop) layers.reverse();
    for (const { sprite, gone, side } of layers) {
      if (sprite && gone < 1) this.drawSprite(settings, sprite, gone, side, progress);
    }
    const context = target.getContext("2d");
    context?.clearRect(0, 0, target.width, target.height);
    context?.drawImage(canvas, 0, 0);
  }

  release(): void {
    for (const texture of this.textures.values()) this.gl.deleteTexture(texture);
    this.textures.clear();
    for (const { buffer } of this.letters.values()) this.gl.deleteBuffer(buffer);
    this.letters.clear();
  }

  dispose(): void {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

function paintFlat(target: HTMLCanvasElement, job: EffectJob, progress: number): void {
  const context = target.getContext("2d");
  if (!context) return;
  const { settings, use, leaving, arriving } = job;
  const gone = goneAt(progress, settings.easing, use, "both");
  const [x, y] = settings.effect === "push" ? TRAVEL[settings.direction ?? "left"] : [0, 0];
  const place = (sprite: Sprite | null, at: number, alpha: number) => {
    if (!sprite) return;
    context.globalAlpha = alpha;
    const { box, picture } = sprite;
    context.drawImage(picture, box.x + x * at * target.width, box.y - y * at * target.height);
  };
  context.clearRect(0, 0, target.width, target.height);
  const slides = use === "slide";
  place(arriving, -gone.arriving, slides ? 1 : 1 - gone.arriving);
  place(leaving, gone.leaving, settings.effect === "push" ? 1 : 1 - gone.leaving);
  context.globalAlpha = 1;
}

function openShaderPainter(): ShaderPainter | null {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: true });
  return gl && new ShaderPainter(canvas, gl);
}

let shared: ShaderPainter | null | undefined;
const failed = new Set<EffectId>();

export function createEffectPainter(): EffectPainter {
  return {
    draw(target, job, progress) {
      const { effect } = job.settings;
      if (effect in SHADERS && !failed.has(effect)) {
        try {
          if (shared === undefined || shared?.lost) shared = openShaderPainter();
          if (shared && !shared.lost) {
            shared.draw(target, job, progress);
            return;
          }
        } catch (error) {
          failed.add(effect);
          console.warn(`This device cannot draw the ${effect} Effect, so it fades:`, error);
        }
      }
      paintFlat(target, job, progress);
    },
    release: () => shared?.release(),
  };
}
