class DOMMatrixReadOnlyPolyfill {
  m22 = 1;
}

if (typeof DOMMatrixReadOnly === "undefined") {
  globalThis.DOMMatrixReadOnly = DOMMatrixReadOnlyPolyfill as unknown as typeof DOMMatrixReadOnly;
}

if (typeof Element !== "undefined") {
  Element.prototype.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      toJSON: () => ({}),
    }) as DOMRect;
}
