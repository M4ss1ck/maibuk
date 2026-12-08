/**
 * Pure view maths for the SVG Cover Designer stage.
 *
 * The stage's view now lives in the controller (`stage/cover-controller.ts`),
 * which owns zoom, pan and the fit rule, so the only piece the page still
 * shares is the step its zoom buttons and Commands take.
 */

export const ZOOM_STEP = 1.25;
