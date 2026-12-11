export const CONFORMANCE_COLLECTOR_ORIGIN = "http://127.0.0.1:8787";

export const CONFORMANCE_IDENTIFIER = "com.massick.maibuk.conformance";

export const CONFORMANCE_PRODUCT_NAME = "maibuk-conformance";

export const BENCH_IDENTIFIER = "com.massick.maibuk.bench";

export const BENCH_PRODUCT_NAME = "maibuk-bench";

export function cspWithCollectorConnectSrc(
  baseCsp: string | null | undefined,
  origin: string = CONFORMANCE_COLLECTOR_ORIGIN
): string | null {
  if (baseCsp === null || baseCsp === undefined || baseCsp.trim() === "") return null;
  const directives = baseCsp
    .split(";")
    .map((directive) => directive.trim())
    .filter((directive) => directive !== "");

  let found = false;
  const merged = directives.map((directive) => {
    const tokens = directive.split(/\s+/);
    if (tokens[0] !== "connect-src") return directive;
    found = true;
    return tokens.includes(origin) ? directive : `${directive} ${origin}`;
  });
  if (!found) merged.push(`connect-src 'self' ${origin}`);
  return merged.join("; ");
}

function baseCspOf(baseConfig: unknown): string | null {
  const security = (baseConfig as { app?: { security?: { csp?: unknown } } } | null)?.app?.security;
  return typeof security?.csp === "string" ? security.csp : null;
}

export function conformanceConfigOverride(baseConfig: unknown): {
  identifier: string;
  productName: string;
  app: { security: { csp: string | null } };
} {
  return {
    identifier: CONFORMANCE_IDENTIFIER,
    productName: CONFORMANCE_PRODUCT_NAME,
    app: { security: { csp: cspWithCollectorConnectSrc(baseCspOf(baseConfig)) } },
  };
}

export function benchConfigOverride(baseConfig: unknown): {
  identifier: string;
  productName: string;
  app: { security: { csp: string | null } };
} {
  return {
    identifier: BENCH_IDENTIFIER,
    productName: BENCH_PRODUCT_NAME,
    app: { security: { csp: cspWithCollectorConnectSrc(baseCspOf(baseConfig)) } },
  };
}
