function isInEditor(node: Node): boolean {
  const element = node instanceof Element ? node : node.parentElement;
  return element?.closest('[contenteditable]:not([contenteditable="false"])') != null;
}

function isInert(node: Node): boolean {
  const element = node instanceof Element ? node : node.parentElement;
  return element?.closest("[inert]") != null;
}

const NO_RESTORE = () => {};

export function parkInertSelection(): () => void {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0) return NO_RESTORE;
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
  if (!anchorNode || !focusNode || !(isInert(anchorNode) || isInert(focusNode))) {
    return NO_RESTORE;
  }
  selection.removeAllRanges();
  if (isInEditor(anchorNode) || isInEditor(focusNode)) return NO_RESTORE;

  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    const current = document.getSelection();
    if (!current) return;
    const authorSelected =
      current.rangeCount > 0 &&
      (!current.isCollapsed || (current.anchorNode !== null && isInEditor(current.anchorNode)));
    if (authorSelected || !anchorNode.isConnected || !focusNode.isConnected) return;
    try {
      current.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
    } catch {}
  };
}
