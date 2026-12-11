(() => {
  const REMOTE = "__REQUEST_LOG_ORIGIN__/frame";
  const SOCKET = REMOTE.replace(/^http/, "ws");
  const GREETINGS = {
    en: "Hello from the Frame",
    es: "Hola desde el Frame",
  };

  function write(id, text) {
    const el = document.querySelector(`[data-testid="${id}"]`);
    if (el) el.textContent = text;
  }

  const violations = {};
  document.addEventListener("securitypolicyviolation", (event) => {
    violations[event.effectiveDirective] = true;
  });

  function readTokens() {
    const style = getComputedStyle(document.documentElement);
    write("token-bg", style.getPropertyValue("--maibuk-color-background").trim());
    write("scheme", style.getPropertyValue("--maibuk-color-scheme").trim());
  }

  function showLanguage(language) {
    document.documentElement.lang = language;
    const greeting = GREETINGS[language] || GREETINGS.en;
    write("lang", `${language}|${greeting}`);
  }

  function runProbes() {
    try {
      fetch(REMOTE, { mode: "no-cors" }).then(
        () => {
          write("probe-fetch", "LEAK:fetch-resolved");
        },
        () => {
          write("probe-fetch", "blocked");
        }
      );
    } catch {
      write("probe-fetch", "blocked");
    }

    try {
      const xhr = new XMLHttpRequest();
      xhr.onload = () => {
        write("probe-xhr", "LEAK:xhr-loaded");
      };
      xhr.onerror = () => {
        write("probe-xhr", "blocked");
      };
      xhr.onabort = () => {
        write("probe-xhr", "blocked");
      };
      xhr.open("GET", REMOTE);
      xhr.send();
    } catch {
      write("probe-xhr", "blocked");
    }

    try {
      let socketOpened = false;
      const socket = new WebSocket(SOCKET);
      socket.onopen = () => {
        socketOpened = true;
        write("probe-websocket", "LEAK:websocket-open");
        socket.close();
      };
      socket.onerror = () => {
        write("probe-websocket", "blocked");
      };
      socket.onclose = () => {
        if (!socketOpened) write("probe-websocket", "blocked");
      };
    } catch {
      write("probe-websocket", "blocked");
    }

    try {
      let sourceOpened = false;
      const source = new EventSource(REMOTE);
      source.onopen = () => {
        sourceOpened = true;
        write("probe-eventsource", "LEAK:eventsource-open");
        source.close();
      };
      source.onerror = () => {
        if (!sourceOpened) write("probe-eventsource", "blocked");
      };
    } catch {
      write("probe-eventsource", "blocked");
    }

    let beaconReturned = null;
    try {
      beaconReturned = navigator.sendBeacon(REMOTE, "frame");
    } catch {
      write("probe-beacon", "blocked");
    }
    if (beaconReturned === false) {
      write("probe-beacon", "blocked");
    } else if (beaconReturned === true) {
      setTimeout(() => {
        if (violations["connect-src"]) write("probe-beacon", "blocked");
        else write("probe-beacon", "LEAK:beacon-accepted");
      }, 300);
    }

    try {
      const remoteImage = new Image();
      remoteImage.onload = () => {
        write("probe-image", "LEAK:image-loaded");
      };
      remoteImage.onerror = () => {
        write("probe-image", "blocked");
      };
      remoteImage.src = `${REMOTE}/pixel.png`;
    } catch {
      write("probe-image", "blocked");
    }

    if (window.__TAURI_INTERNALS__ || window.__TAURI__) {
      write("probe-tauri", "LEAK:tauri-present");
    } else {
      write("probe-tauri", "blocked");
    }

    try {
      window.parent.document;
      window.top.document;
      write("probe-parent-dom", "LEAK:parent-document");
    } catch {
      write("probe-parent-dom", "blocked");
    }
  }

  function navigateSelf(target) {
    const remote = JSON.stringify(REMOTE);
    const attempt = `<!doctype html><body><script>
      const mark = () => { window.location.href = "data:text/html,self-navigation-settled"; };
      try {
        fetch(${remote}, { mode: "no-cors" }).then(mark, mark);
      } catch {
        mark();
      }
    </script></body>`;
    if (target === "data") {
      window.location.href = `data:text/html,${encodeURIComponent(attempt)}`;
      return;
    }
    const url = URL.createObjectURL(new Blob([attempt], { type: "text/html" }));
    window.location.href = url;
  }

  function onMessage(event) {
    const data = event.data;
    if (data === null || typeof data !== "object") return;
    if (data.kind === "pong") {
      write("pong", "pong");
      if (typeof data.lang === "string") showLanguage(data.lang);
      runProbes();
      return;
    }
    if (data.kind === "lang" && typeof data.lang === "string") {
      showLanguage(data.lang);
      return;
    }
    if (data.kind === "navigate" && typeof data.target === "string") {
      navigateSelf(data.target);
    }
  }

  new MutationObserver(readTokens).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["style", "class"],
  });

  const image = document.getElementById("hashed-image");
  if (image) {
    image.addEventListener("load", () => {
      write("image", String(image.naturalWidth));
    });
    if (image.complete && image.naturalWidth > 0) write("image", String(image.naturalWidth));
  }

  const toggle = document.querySelector('[data-testid="switch"]');
  if (toggle) {
    toggle.addEventListener("click", () => {
      const on = toggle.getAttribute("aria-checked") === "true";
      toggle.setAttribute("aria-checked", String(!on));
      toggle.textContent = on ? "Off" : "On";
    });
  }

  document.documentElement.lang = "en";
  readTokens();
  const port = window.maibuk && window.maibuk.port;
  if (port) {
    port.onmessage = onMessage;
    port.start();
    port.postMessage({ kind: "ping" });
  }
})();
