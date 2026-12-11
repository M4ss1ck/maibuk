/** @jsxImportSource preact */

import { render } from "preact";
import { Gallery } from "./gallery";

export type GalleryColorScheme = "light" | "dark";

export type GalleryReadingTheme = "light" | "sepia" | "dark" | "black";

export type GalleryMotion = "reduce" | "no-preference";

export interface GalleryEnvironment {
  colorScheme: GalleryColorScheme;
  reading: GalleryReadingTheme;
  eink: boolean;
  motion: GalleryMotion;
}

const READING_THEMES: readonly GalleryReadingTheme[] = ["light", "sepia", "dark", "black"];

function isReadingTheme(value: string): value is GalleryReadingTheme {
  return (READING_THEMES as readonly string[]).includes(value);
}

export function readGalleryEnvironment(search: string): GalleryEnvironment {
  const params = new URLSearchParams(search);
  const colorScheme: GalleryColorScheme = params.get("theme") === "dark" ? "dark" : "light";
  const requested = params.get("reading");
  let reading: GalleryReadingTheme =
    requested !== null && isReadingTheme(requested) ? requested : "light";
  const eink = params.get("eink") === "1";
  if (eink && reading !== "black") reading = "light";
  const motion: GalleryMotion = params.get("motion") === "reduce" ? "reduce" : "no-preference";
  return { colorScheme, reading, eink, motion };
}

export function applyGalleryEnvironment(
  environment: GalleryEnvironment,
  root: HTMLElement = document.documentElement
): void {
  root.dataset.colorScheme = environment.colorScheme;
  root.dataset.eink = String(environment.eink);
  root.dataset.motion = environment.motion;
  root.dataset.readingTheme = environment.reading;
  root.style.setProperty("--maibuk-color-scheme", environment.colorScheme);
  root.style.setProperty("--maibuk-motion", environment.motion);
}

const galleryRoot = document.getElementById("gallery-root");
if (galleryRoot) {
  applyGalleryEnvironment(readGalleryEnvironment(window.location.search));
  render(<Gallery />, galleryRoot);
}
