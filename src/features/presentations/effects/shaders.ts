import type { BoldEffectId, EffectSettings } from "@/features/presentations/effects/catalogue";
import { gridFor, type MeshKind } from "@/features/presentations/effects/meshes";

export type SlideMode = "leave" | "both" | "swap";

export interface EffectShader {
  slide: SlideMode;
  arrivingOnTop?: boolean;
  mesh?: MeshKind;
  grid?: (settings: EffectSettings, aspect: number) => { columns: number; rows: number };
  move?: string;
  paint?: string;
}

const pieces = ({ extras }: EffectSettings, aspect: number) =>
  gridFor(extras?.pieces ?? 12, aspect);

export const VERTEX_PRELUDE = `
precision highp float;
attribute vec2 a_uv;
attribute vec2 a_centre;
attribute vec4 a_random;
uniform vec4 u_box;
uniform float u_aspect;
uniform float u_gone;
uniform float u_time;
uniform float u_side;
uniform float u_intensity;
uniform float u_extra;
uniform vec2 u_dir;
varying vec2 v_uv;
varying vec2 v_centre;
varying vec4 v_random;
varying float v_light;
varying float v_alpha;
varying float v_piece;
const float PI = 3.14159265;
vec3 spin(vec3 p, vec3 axis, float angle) {
  float c = cos(angle);
  return p * c + cross(axis, p) * sin(angle) + axis * dot(axis, p) * (1.0 - c);
}
float after(float delay, float share) {
  return clamp((u_gone * (1.0 + share) - delay * share), 0.0, 1.0);
}
`;

export const VERTEX_MAIN = `
void main() {
  vec2 size = u_box.zw;
  v_uv = a_uv;
  v_centre = a_centre;
  v_random = a_random;
  v_light = 1.0;
  v_alpha = 1.0;
  v_piece = u_gone;
  vec3 p = move(vec3((a_uv - 0.5) * size, 0.0), vec3((a_centre - 0.5) * size, 0.0), size);
  p.xy += u_box.xy;
  float w = max(0.05, 1.0 - p.z / 3.0);
  gl_Position = vec4(p.x * 2.0 / u_aspect, p.y * 2.0, clamp(-p.z * 0.3, -w, w), w);
}
`;

export const FRAGMENT_PRELUDE = `
precision highp float;
uniform sampler2D u_image;
uniform vec4 u_box;
uniform float u_gone;
uniform float u_time;
uniform float u_side;
uniform float u_intensity;
uniform float u_extra;
uniform vec2 u_dir;
varying vec2 v_uv;
varying vec2 v_centre;
varying vec4 v_random;
varying float v_light;
varying float v_alpha;
varying float v_piece;
const float PI = 3.14159265;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float cloud(vec2 p) {
  return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.28 + noise(p * 4.3 + 1.7) * 0.17;
}
vec4 texel(vec2 uv) {
  vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  return texture2D(u_image, uv) * inside.x * inside.y;
}
vec2 grid(float across) {
  return u_box.z > u_box.w
    ? vec2(across, max(1.0, floor(across * u_box.w / u_box.z + 0.5)))
    : vec2(max(1.0, floor(across * u_box.z / u_box.w + 0.5)), across);
}
`;

export const FRAGMENT_MAIN = `
void main() {
  vec4 colour = paint(v_uv);
  colour.rgb = min(colour.rgb * v_light, vec3(colour.a));
  colour *= v_alpha;
  if (colour.a < 0.004) discard;
  gl_FragColor = colour;
}
`;

export const STILL = "vec3 move(vec3 p, vec3 c, vec2 size) { return p; }";
export const PLAIN = "vec4 paint(vec2 uv) { return texel(uv); }";

export const SHADERS: Readonly<Record<BoldEffectId, EffectShader>> = {
  rotate: {
    slide: "both",
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float angle = -u_dir.x * u_gone * PI * u_intensity;
  v_alpha = 1.0 - smoothstep(0.55, 1.0, u_gone);
  return spin(p * (1.0 - 0.85 * u_gone), vec3(0.0, 0.0, 1.0), angle);
}`,
  },
  dissolve: {
    slide: "leave",
    paint: `
vec4 paint(vec2 uv) {
  float order = hash(floor(uv * grid(u_extra)) + 3.0);
  return texel(uv) * (1.0 - smoothstep(order, order + 0.12, u_gone * 1.12));
}`,
  },
  shatter: {
    slide: "leave",
    mesh: "shards",
    grid: pieces,
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float reach = max(size.x, size.y);
  float g = after(length(c.xy) / reach * 1.2 + a_random.x * 0.2, 0.4);
  vec3 axis = normalize(vec3(a_random.y - 0.5, a_random.z - 0.5, 0.25));
  float angle = g * g * (3.0 + 7.0 * a_random.w) * u_intensity;
  vec3 q = c + spin(p - c, axis, angle);
  vec2 burst = normalize(c.xy + (a_random.yz - 0.5) * 0.2 * reach) * (0.15 + 0.35 * a_random.w);
  q.xy += (burst * g + u_dir * g * g * 1.1) * reach * u_intensity;
  q.z += g * (0.15 + 1.1 * a_random.x) * u_intensity;
  v_light = 1.0 - 0.45 * abs(sin(angle)) * min(1.0, g * 5.0);
  v_alpha = 1.0 - smoothstep(0.72, 1.0, g);
  return q;
}`,
  },
};
