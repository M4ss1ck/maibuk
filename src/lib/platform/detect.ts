function platformName(): string {
  const ua = (
    navigator as Navigator & {
      userAgentData?: { platform?: string };
    }
  ).userAgentData;
  return ua?.platform ?? navigator.platform ?? "";
}

export function isMac(): boolean {
  if (typeof navigator === "undefined") return false;
  return /mac|iphone|ipad/i.test(platformName());
}

export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  const platform = platformName();
  return (
    /^(iphone|ipad)/i.test(platform) || (/^mac/i.test(platform) && navigator.maxTouchPoints > 1)
  );
}
