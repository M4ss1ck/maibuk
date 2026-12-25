export function isAppleWebKit(userAgent: string = navigator.userAgent): boolean {
  return userAgent.includes("AppleWebKit") && !/Chrome|Chromium/.test(userAgent);
}
