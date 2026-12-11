/** @jsxImportSource preact */
import { render } from "preact";

function FrameRoot() {
  return <div data-frame-root="frame-builtin">Frame Built-in</div>;
}

const root = document.getElementById("frame-builtin-root");
if (root) render(<FrameRoot />, root);
