export function buildNotification(outcome) {
  return { variant: "info", message: `tracer ready; direct fetch: ${outcome}` };
}
