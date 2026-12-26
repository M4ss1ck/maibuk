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

const slats = ({ direction, extras }: EffectSettings) => {
  const count = extras?.pieces ?? 8;
  const isUpright = direction === "left" || direction === "right";
  return isUpright ? { columns: count, rows: 1 } : { columns: 1, rows: count };
};

const strips = ({ extras }: EffectSettings) => ({ columns: extras?.pieces ?? 20, rows: 24 });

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
float rand(float at) {
  return fract(sin(at * 78.233 + 1.7) * 43758.5453);
}
vec2 squares(vec2 size) {
  float aspect = size.x / size.y;
  return max(vec2(1.0), floor(u_extra * min(vec2(1.0), vec2(aspect, 1.0 / aspect)) + 0.5));
}
float turn(float delay, float share) {
  float at = u_side > 0.0 ? u_gone : 1.0 - u_gone;
  return clamp(at * (1.0 + share) - delay * share, 0.0, 1.0);
}
vec3 flipped(vec3 p, vec3 c, vec3 axis, float turned) {
  float angle = (u_side > 0.0 ? turned : turned - 1.0) * PI;
  v_light = 1.0 - 0.6 * abs(sin(angle));
  v_alpha = u_side > 0.0 ? step(turned, 0.5) : step(0.5, turned);
  return c + spin(p - c, axis, angle);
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
  flip: {
    slide: "swap",
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  vec3 axis = vec3(-u_dir.y, u_dir.x, 0.0);
  float angle = u_gone * PI * 0.5;
  vec3 q = spin(p, axis, angle);
  q.z -= sin(angle) * 0.5 * max(size.x, size.y);
  v_light = 1.0 - 0.5 * u_gone;
  return q;
}`,
  },
  zoom: {
    slide: "both",
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float grow = u_side > 0.0 ? 1.0 + 1.6 * u_gone * u_intensity : 1.0 - 0.9 * u_gone;
  v_alpha = 1.0 - smoothstep(u_side > 0.0 ? 0.25 : 0.7, 1.0, u_gone);
  return p * grow;
}`,
  },
  burn: {
    slide: "leave",
    paint: `
vec4 paint(vec2 uv) {
  float along = dot(uv - 0.5, u_dir) + 0.5;
  vec2 p = (uv * u_box.zw) * 7.0;
  float order = 0.2 + 0.8 * (along * 0.65 + cloud(p) * 0.35);
  float left = order - u_gone * 1.25;
  vec4 colour = texel(uv);
  float char = 1.0 - smoothstep(0.03, 0.16, left);
  colour.rgb = mix(colour.rgb, vec3(0.09, 0.05, 0.03) * colour.a, char);
  float flicker = 0.75 + 0.5 * noise(p * 3.0 + vec2(0.0, -u_time * 6.0));
  float ember = (1.0 - smoothstep(0.0, 0.05, left)) * flicker;
  colour.rgb += vec3(1.0, 0.45, 0.08) * ember * colour.a;
  colour.rgb += vec3(0.5, 0.45, 0.2) * (1.0 - smoothstep(0.0, 0.015, left)) * colour.a;
  return colour * smoothstep(-0.004, 0.004, left);
}`,
  },
  glitch: {
    slide: "both",
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  return p * vec3(1.4, 1.0, 1.0);
}`,
    paint: `
vec4 paint(vec2 uv) {
  uv.x = (uv.x - 0.5) * 1.4 + 0.5;
  float beat = floor(u_time * 24.0);
  float slice = floor(uv.y * 14.0 + hash(vec2(beat, 2.0)) * 3.0);
  float torn = step(1.0 - u_gone * 0.9, hash(vec2(slice, beat)));
  float shift = (hash(vec2(beat, slice + 9.0)) - 0.5) * 0.35 * torn * u_gone * u_intensity;
  float split = (0.004 + 0.03 * hash(vec2(beat, 5.0))) * u_intensity * smoothstep(0.0, 0.25, u_gone);
  vec2 at = vec2(uv.x + shift, uv.y);
  vec4 red = texel(at + vec2(split, 0.0));
  vec4 green = texel(at);
  vec4 blue = texel(at - vec2(split, 0.0));
  vec4 colour = vec4(red.r, green.g, blue.b, max(green.a, max(red.a, blue.a)));
  colour.rgb *= 1.0 - 0.25 * smoothstep(0.0, 0.3, u_gone) * step(0.5, fract(uv.y * u_box.w * 90.0));
  float block = hash(floor(uv * vec2(18.0, 10.0))) * 0.999;
  float swapped = smoothstep(0.2, 0.8, u_side > 0.0 ? u_gone : 1.0 - u_gone);
  float leaving = step(swapped, block);
  return colour * (u_side > 0.0 ? leaving : 1.0 - leaving);
}`,
  },
  vortex: {
    slide: "leave",
    mesh: "tiles",
    grid: pieces,
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float reach = length(size) * 0.5;
  float g = after(length(c.xy) / reach * 0.8 + a_random.x * 0.2, 1.1);
  float pull = g * g;
  vec3 q = spin(c, vec3(0.0, 0.0, 1.0), -u_dir.x * pull * PI * 3.0) * (1.0 - pull);
  q += spin(p - c, normalize(vec3(a_random.yz - 0.5, 0.6)), g * 6.0) * (1.0 - 0.6 * g);
  q.z += sin(g * PI) * (0.2 + 0.5 * a_random.w) * reach;
  v_light = 1.0 - 0.35 * sin(g * PI) * a_random.y;
  v_alpha = 1.0 - smoothstep(0.85, 1.0, g);
  return q;
}`,
  },
  wipe: {
    slide: "leave",
    paint: `
vec4 paint(vec2 uv) {
  float along = dot(uv - 0.5, u_dir) + 0.5;
  return texel(uv) * smoothstep(0.0, 0.08, along - u_gone * 1.08 + 0.08);
}`,
  },
  iris: {
    slide: "leave",
    paint: `
vec4 paint(vec2 uv) {
  vec2 p = (uv - 0.5) * u_box.zw;
  float reach = length(u_box.zw) * 0.5 / cos(PI / 8.0) + 0.02;
  float blade = mod(atan(p.y, p.x + 0.00001) + u_gone * 1.6, PI / 4.0) - PI / 8.0;
  float edge = (1.0 - u_gone) * reach - length(p) * cos(blade);
  vec4 colour = texel(uv);
  colour.rgb *= mix(1.0, 0.55, (1.0 - smoothstep(0.0, 0.05, edge)) * smoothstep(0.0, 0.1, u_gone));
  return colour * smoothstep(0.0, 0.006, edge);
}`,
  },
  checkerboard: {
    slide: "both",
    mesh: "tiles",
    grid: pieces,
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  vec2 cell = floor(a_centre * squares(size));
  float along = dot(a_centre - 0.5, u_dir) * u_side + 0.5;
  float q = turn(mod(cell.x + cell.y, 2.0) * 0.55 + along * 0.45, 1.0);
  return flipped(p, c, vec3(-u_dir.y, u_dir.x, 0.0) * u_side, q);
}`,
  },
  shred: {
    slide: "leave",
    mesh: "tiles",
    grid: strips,
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float strip = rand(a_centre.x * 91.7);
  float g = after(strip * 0.7, 0.5);
  vec3 q = p;
  float along = dot(p.xy, u_dir) / size.y + 0.5;
  q.xy += u_dir * g * (size.y * 0.4 + 1.1) * (0.8 + 0.4 * strip);
  q.x += (rand(a_centre.x * 13.1) - 0.5) * g * 0.18;
  float bend = along * 5.0 + strip * 6.0 + g * 5.0;
  q.z += sin(bend) * 0.1 * g + g * strip * 0.35;
  v_light = 1.0 - 0.35 * abs(cos(bend)) * min(1.0, g * 4.0) - 0.15 * strip * min(1.0, u_gone * 8.0);
  v_alpha = 1.0 - smoothstep(0.75, 1.0, g);
  return q;
}`,
  },
  blinds: {
    slide: "both",
    mesh: "tiles",
    grid: slats,
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float along = dot(a_centre - 0.5, u_dir) * u_side + 0.5;
  return flipped(p, c, vec3(-u_dir.y, u_dir.x, 0.0) * u_side, turn(along, 0.35));
}`,
  },
  spiral: {
    slide: "leave",
    mesh: "tiles",
    grid: pieces,
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  vec2 squaresAcross = squares(size);
  vec2 cell = floor(a_centre * squaresAcross);
  vec2 inner = min(cell, squaresAcross - 1.0 - cell);
  float ring = min(inner.x, inner.y);
  float rings = ceil(min(squaresAcross.x, squaresAcross.y) * 0.5);
  float around = fract(atan(-u_dir.x * c.y, c.x + 0.00001) / (2.0 * PI) + 1.0);
  float g = after((ring + around) / rings, 4.0);
  vec3 q = c + spin(p - c, vec3(0.0, 0.0, 1.0), -u_dir.x * g * PI) * (1.0 - g);
  q.z += g * 0.5;
  v_alpha = 1.0 - smoothstep(0.8, 1.0, g);
  return q;
}`,
  },
  cube: {
    slide: "both",
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float deep = abs(dot(size, u_dir)) * 0.5;
  vec3 axis = vec3(-u_dir.y, u_dir.x, 0.0);
  float angle = u_gone * PI * 0.5;
  vec3 q = spin(p + vec3(0.0, 0.0, deep), axis, angle);
  q.z -= deep + sin(u_gone * PI) * 0.6;
  vec3 normal = spin(vec3(0.0, 0.0, 1.0), axis, angle);
  v_light = 1.0 - 0.6 * u_gone;
  v_alpha = step(0.0, dot(normal, vec3(0.0, 0.0, 3.0) - q) + 0.0001);
  return q;
}`,
  },
  curtain: {
    slide: "leave",
    mesh: "tiles",
    grid: () => ({ columns: 160, rows: 12 }),
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float half_ = size.x * 0.5;
  float from = half_ - abs(p.x);
  float g = clamp(u_gone * 1.2 - 0.2 * (0.5 - p.y / size.y) * (1.0 - u_gone), 0.0, 1.0);
  float side = c.x < 0.0 ? -1.0 : 1.0;
  float fold = from * 26.0;
  float bunch = smoothstep(0.0, 0.25, u_gone);
  float x = half_ + 0.12 * u_gone * u_gone - from * (1.0 - 0.95 * g);
  v_light = 1.0 - (0.32 + 0.3 * cos(fold)) * bunch;
  v_alpha = 1.0 - smoothstep(0.92, 1.0, u_gone);
  return vec3(side * x, p.y, (0.04 + 0.05 * sin(fold)) * bunch);
}`,
  },
  doors: {
    slide: "both",
    mesh: "tiles",
    grid: () => ({ columns: 2, rows: 1 }),
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  if (u_side < 0.0) {
    v_light = 1.0 - 0.6 * u_gone;
    return vec3(p.xy, -2.2 * u_gone);
  }
  float side = c.x < 0.0 ? -1.0 : 1.0;
  vec3 hinge = vec3(side * size.x * 0.5, 0.0, 0.0);
  v_light = 1.0 - 0.5 * u_gone;
  v_alpha = 1.0 - smoothstep(0.9, 1.0, u_gone);
  return hinge + spin(p - hinge, vec3(0.0, 1.0, 0.0), side * u_gone * PI * 0.55);
}`,
  },
  pageCurl: {
    slide: "leave",
    mesh: "tiles",
    grid: () => ({ columns: 96, rows: 54 }),
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float radius = 0.13;
  float half_ = size.x * 0.5;
  float along = -p.x * u_dir.x;
  float lift = sin(u_gone * PI) * 0.35 * p.y;
  float line = mix(half_ + 0.002, -half_ - radius * 1.2, u_gone) - lift;
  float past = along - line;
  v_piece = 0.0;
  if (past <= 0.0) {
    return p;
  }
  float angle = past / radius;
  float turned = min(angle, PI);
  float at = angle < PI ? line + radius * sin(angle) : line - (past - PI * radius);
  v_piece = smoothstep(PI * 0.48, PI * 0.52, turned);
  v_light = 0.72 + 0.28 * abs(cos(turned));
  return vec3(-at * u_dir.x, p.y, radius * (1.0 - cos(turned)));
}`,
    paint: `
vec4 paint(vec2 uv) {
  vec4 colour = texel(uv);
  return vec4(mix(colour.rgb, mix(vec3(0.93, 0.92, 0.89), colour.rgb, 0.12), v_piece), colour.a);
}`,
  },
  gallery: {
    slide: "both",
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float turned = sin(u_gone * PI * 0.5);
  vec3 q = spin(p, vec3(0.0, 1.0, 0.0), -u_dir.x * turned * 0.7);
  q.x += u_dir.x * u_gone * (size.x + 0.3);
  q.z -= sin(u_gone * PI) * 0.9;
  v_light = 1.0 - 0.45 * turned;
  return q;
}`,
  },
  honeycomb: {
    slide: "leave",
    mesh: "hexagons",
    grid: pieces,
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float reach = length(size) * 0.5;
  float g = after(length(c.xy) / reach * 0.6 + a_random.x * 0.4, 1.1);
  vec3 axis = normalize(vec3(a_random.y - 0.5, a_random.z - 0.5, 0.0) + 0.001);
  vec3 q = c + spin(p - c, axis, g * PI * 0.9) * (1.0 - g * 0.5);
  q.z += g * g * (0.5 + 1.2 * a_random.w);
  v_light = 1.0 - 0.4 * sin(g * PI);
  v_alpha = 1.0 - smoothstep(0.55, 1.0, g);
  return q;
}`,
  },
  ripple: {
    slide: "both",
    paint: `
vec4 paint(vec2 uv) {
  vec2 p = (uv - 0.5) * u_box.zw;
  float reach = length(u_box.zw) * 0.5;
  float at = u_side > 0.0 ? u_gone : 1.0 - u_gone;
  float front = at * (reach + 0.35);
  float away = length(p) - front;
  float still = smoothstep(0.0, 0.1, at) * (1.0 - smoothstep(0.75, 1.0, at));
  float wave = sin(away * 42.0) * exp(-abs(away) * 5.0) * still * u_intensity;
  vec2 bent = uv + normalize(p + 0.0001) * wave * 0.035;
  vec4 colour = texture2D(u_image, clamp(bent, 0.0, 1.0));
  colour.rgb *= 1.0 + wave * 0.3;
  return u_side > 0.0 ? colour * smoothstep(-0.2, 0.0, away) : colour;
}`,
  },
  origami: {
    slide: "leave",
    mesh: "tiles",
    grid: () => ({ columns: 192, rows: 108 }),
    move: `
vec3 folded(vec3 p, vec3 tip, float slope, float turned, float lift) {
  vec3 crease = vec3(-cos(slope), sin(slope), 0.0);
  if (dot(p - tip, vec3(sin(slope), cos(slope), 0.0)) <= 0.0005) return p;
  v_piece = turned > PI * 0.5 ? 1.0 - v_piece : v_piece;
  v_light -= 0.3 * sin(turned) + 0.05 * turned / PI;
  vec3 q = tip + spin(p - tip, crease, -turned);
  q.z += lift * turned / PI;
  return q;
}
vec3 move(vec3 p, vec3 c, vec2 size) {
  float facing = u_dir.x;
  float half_ = c.y < 0.0 ? -1.0 : 1.0;
  float wings = smoothstep(0.42, 0.6, u_gone);
  float shrink = smoothstep(0.12, 0.62, u_gone);
  float fly = clamp((u_gone - 0.56) / 0.44, 0.0, 1.0);
  v_piece = 0.0;
  vec3 tip = vec3(size.x * 0.5, 0.0, 0.0);
  vec3 q = vec3(p.x * facing, p.y * half_, 0.0);
  q = folded(q, tip, PI * 0.25, smoothstep(0.0, 0.28, u_gone) * PI, 0.006);
  q = folded(q, tip, PI * 0.12, smoothstep(0.24, 0.48, u_gone) * PI, 0.012);
  q = spin(q, vec3(1.0, 0.0, 0.0), wings * 0.75);
  v_light -= half_ * 0.12 * wings;
  q.y *= half_;
  q = spin(q, vec3(1.0, 0.0, 0.0), -wings * 0.85) * (1.0 - 0.5 * shrink);
  q = spin(q, vec3(0.0, 0.0, 1.0), wings * 0.3 - fly * 0.1);
  q.x -= sin(clamp((u_gone - 0.5) * 6.0, 0.0, PI)) * 0.12;
  q.xy += vec2(u_aspect * 1.1, 0.75) * fly * fly;
  q.x *= facing;
  return q;
}`,
    paint: `
vec4 paint(vec2 uv) {
  vec4 colour = texel(uv);
  return vec4(mix(colour.rgb, vec3(0.93, 0.92, 0.89), v_piece * 0.85), colour.a);
}`,
  },
  bounce: {
    slide: "both",
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float at = 1.0 - u_gone;
  float drop = 1.0;
  float hop = 0.0;
  if (at < 0.4) drop = 1.0 - at * at / 0.16;
  else if (at < 0.7) {
    hop = (at - 0.55) / 0.15;
    drop = 0.22 * (1.0 - hop * hop);
  }
  else if (at < 0.88) {
    hop = (at - 0.79) / 0.09;
    drop = 0.07 * (1.0 - hop * hop);
  }
  else {
    hop = (at - 0.94) / 0.06;
    drop = 0.02 * (1.0 - hop * hop);
  }
  float squash = (1.0 - smoothstep(0.0, 0.035, abs(at - 0.4))) * 0.16;
  vec2 along = abs(u_dir);
  vec2 far = vec2(u_aspect, 1.0) * 0.5 + size * 0.5 - u_box.xy * u_dir;
  vec2 q = p.xy * (1.0 - squash * along + squash * 0.5 * along.yx);
  q -= u_dir * squash * 0.5 * size;
  return vec3(q + u_dir * far * drop, 0.0);
}`,
  },
  typewriter: {
    slide: "both",
    mesh: "letters",
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  v_alpha = step(a_random.x, 1.0 - u_gone + 0.0001);
  return p;
}`,
  },
  spring: {
    slide: "both",
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float at = 1.0 - u_gone;
  float swing = u_gone * exp(-4.5 * at) * cos(at * 15.0);
  float overshoot = swing < 0.0 ? swing * u_intensity : swing;
  v_alpha = smoothstep(0.0, 0.08, at);
  return p * max(0.0, 1.0 - overshoot);
}`,
  },
  crumple: {
    slide: "leave",
    mesh: "shards",
    grid: (_, aspect) => gridFor(26, aspect),
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float k = smoothstep(0.0, 0.62, u_gone);
  float fall = smoothstep(0.55, 1.0, u_gone);
  float reach = min(size.x, size.y);
  vec3 seed = p * 9.0 / reach;
  vec3 jag = vec3(sin(seed.x * 1.7 + seed.y * 2.3), sin(seed.y * 1.9 - seed.x * 1.3 + 2.0),
    sin(seed.x * 2.9 + 1.0) * cos(seed.y * 2.7));
  vec3 ball = normalize(vec3(p.xy / size * 2.6, 0.35) + jag * 0.8) * reach * 0.2;
  vec3 q = mix(p + jag * reach * 0.07 * k, ball, k * k);
  q = spin(q, normalize(vec3(0.4, 0.3, 1.0)), k * 1.1 + fall * 2.5);
  q.y -= fall * fall * 1.4;
  v_light = 1.0 - (0.15 + 0.5 * a_random.x) * smoothstep(0.0, 0.3, k);
  v_alpha = 1.0 - smoothstep(0.9, 1.0, u_gone);
  return q;
}`,
  },
  hingeFall: {
    slide: "leave",
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float swing = clamp(u_gone / 0.68, 0.0, 1.0);
  float fall = clamp((u_gone - 0.68) / 0.32, 0.0, 1.0);
  vec3 hinge = vec3(u_dir.x * size * 0.5, 0.0) * vec3(1.0, 0.0, 0.0) + vec3(0.0, size.y * 0.5, 0.0);
  float angle = 1.15 * (1.0 - exp(-3.6 * swing) * cos(swing * 11.0));
  vec3 q = hinge + spin(p - hinge, vec3(0.0, 0.0, 1.0), u_dir.x * (angle + fall * 0.35));
  q.y -= fall * fall * 1.7;
  v_alpha = 1.0 - smoothstep(0.85, 1.0, fall);
  return q;
}`,
  },
  turnToAsh: {
    slide: "leave",
    mesh: "tiles",
    grid: pieces,
    move: `
vec3 move(vec3 p, vec3 c, vec2 size) {
  float along = 0.5 - dot(c.xy / size, u_dir);
  float g = after(along * 0.75 + a_random.x * 0.25, 1.4);
  v_piece = g;
  vec2 drift = u_dir * (0.25 + 0.5 * a_random.y) + vec2(0.0, 0.05 + 0.4 * a_random.z);
  drift += vec2(sin(c.y * 14.0 + g * 5.0), cos(c.x * 14.0 + g * 6.0)) * 0.09;
  vec3 q = c + spin(p - c, vec3(0.0, 0.0, 1.0), g * 4.0 * (a_random.w - 0.5)) * (1.0 - 0.75 * g);
  q.xy += drift * g * g * 0.8;
  q.z += g * a_random.w * 0.3;
  v_alpha = 1.0 - smoothstep(0.35 + 0.4 * a_random.y, 1.0, g);
  return q;
}`,
    paint: `
vec4 paint(vec2 uv) {
  vec4 colour = texel(uv);
  float grey = dot(colour.rgb, vec3(0.3, 0.5, 0.2)) * (0.35 + 0.35 * v_random.w) + 0.06 * colour.a;
  colour.rgb = mix(colour.rgb, vec3(grey), smoothstep(0.0, 0.18, v_piece));
  float ember = smoothstep(0.0, 0.04, v_piece) * (1.0 - smoothstep(0.04, 0.2, v_piece));
  colour.rgb += vec3(0.9, 0.35, 0.05) * ember * step(0.6, v_random.z) * colour.a;
  return colour;
}`,
  },
};
