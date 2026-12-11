(() => {
  const pong = document.querySelector('[data-testid="pong"]');
  const port = window.maibuk && window.maibuk.port;
  if (!port) return;
  port.onmessage = (event) => {
    const data = event.data;
    if (data && typeof data === "object" && data.kind === "pong" && pong) {
      pong.textContent = "pong";
    }
  };
  port.start();
  port.postMessage({ kind: "ping" });
})();
