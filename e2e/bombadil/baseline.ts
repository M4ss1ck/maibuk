import { actions, extract, registerCustomAction } from "@antithesishq/bombadil/browser";
import { routes } from "./device.ts";

export * from "@antithesishq/bombadil/browser/defaults/properties";

const loaded = extract((state) => state.document.querySelectorAll("button").length > 2);
const goTo = registerCustomAction("goTo", async (_document, window, to: string) => {
  window.location.assign(to);
});

export const visit = actions(() =>
  !loaded.current
    ? ["Wait" as const]
    : [
        "Wait" as const,
        "Reload" as const,
        goTo("/"),
        goTo("/notes"),
        ...(routes.current ? [goTo(routes.current.book), goTo(routes.current.note)] : []),
      ]
);
