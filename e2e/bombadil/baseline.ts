import { actions, extract, registerCustomAction } from "@antithesishq/bombadil/browser";

export * from "@antithesishq/bombadil/browser/defaults/properties";

const ROUTES = [
  "/",
  "/book/d389320a-673f-48ed-a57b-05285bb4185d",
  "/notes",
  "/notes/9576a488-b655-41de-91bc-bb31e0933eed",
];
const loaded = extract((state) => state.document.querySelectorAll("button").length > 2);
const goTo = registerCustomAction("goTo", async (_document, window, to: string) => {
  window.location.assign(to);
});

export const visit = actions(() =>
  !loaded.current
    ? ["Wait" as const]
    : ["Wait" as const, "Reload" as const, ...ROUTES.map((to) => goTo(to))]
);
