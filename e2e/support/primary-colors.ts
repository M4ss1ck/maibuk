import type { Locator } from "@playwright/test";

/** Read a button's rendered colors beside the current primary color tokens. */
export function primaryButtonColors(button: Locator) {
  return button.evaluate((element) => {
    const sample = document.createElement("div");
    sample.style.backgroundColor = "var(--color-primary)";
    sample.style.color = "var(--color-primary-foreground)";
    document.body.append(sample);
    const actual = getComputedStyle(element);
    const expected = getComputedStyle(sample);
    const colors = {
      background: actual.backgroundColor,
      foreground: actual.color,
      primaryBackground: expected.backgroundColor,
      primaryForeground: expected.color,
    };
    sample.remove();
    return colors;
  });
}

/**
 * The color a CSS value (a token like `var(--maibuk-color-background)`)
 * resolves to in the document that holds `scope`, as `getComputedStyle`
 * reports it, so `toHaveCSS` can compare a surface against a token.
 */
export function resolvedColor(
  scope: Locator,
  value: string,
  property: "backgroundColor" | "color"
): Promise<string> {
  return scope.evaluate(
    (element, [cssValue, cssProperty]) => {
      const sample = element.ownerDocument.createElement("div");
      sample.style[cssProperty as "color"] = cssValue;
      element.ownerDocument.body.append(sample);
      const resolved = getComputedStyle(sample)[cssProperty as "color"];
      sample.remove();
      return resolved;
    },
    [value, property]
  );
}
