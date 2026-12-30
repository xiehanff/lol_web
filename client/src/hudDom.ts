// Patch the live HUD in place. A snapshot may arrive between pointerdown and
// pointerup; replacing the controls would discard the browser's click target.
function key(node: Node): string {
  if (!(node instanceof Element)) return String(node.nodeType);
  const identity = node.id || node.getAttribute('data-lvl') ||
    node.getAttribute('data-skill') || node.getAttribute('data-summoner') || node.getAttribute('data-tip') ||
    node.getAttribute('data-room-list-id') || node.getAttribute('data-room-id') || node.getAttribute('data-member') || node.getAttribute('data-online-player') ||
    node.getAttribute('data-champ') || node.getAttribute('data-preview') || node.getAttribute('data-color') ||
    node.getAttribute('data-role') || node.getAttribute('data-team') ||
    (node.hasAttribute('data-summoner-choice')?node.getAttribute('data-slot')+':'+node.getAttribute('data-summoner-choice'):'') ||
    node.getAttribute('data-action') ||
    node.classList.item(0) || '';
  return node.tagName + ':' + identity;
}

function syncNode(current: Node, next: Node): void {
  if (current.isEqualNode(next)) return;
  if (current instanceof Element && next instanceof Element) {
    for (const attr of Array.from(current.attributes)) {
      if (!next.hasAttribute(attr.name)) current.removeAttribute(attr.name);
    }
    for (const attr of Array.from(next.attributes)) {
      if (current.getAttribute(attr.name) !== attr.value) current.setAttribute(attr.name, attr.value);
    }
    syncChildren(current, next);
  } else if (current.nodeValue !== next.nodeValue) {
    current.nodeValue = next.nodeValue;
  }
}

function syncChildren(current: Node, next: Node): void {
  const desired = Array.from(next.childNodes);
  let cursor = current.firstChild;
  for (let i = 0; i < desired.length; i++) {
    const child = desired[i], childKey = key(child);
    // Remove obsolete siblings without detaching still-present controls.
    while (cursor && key(cursor) !== childKey &&
      !desired.slice(i).some(item => key(item) === key(cursor!))) {
      const old = cursor;
      cursor = cursor.nextSibling;
      current.removeChild(old);
    }
    if (cursor && key(cursor) === childKey) {
      syncNode(cursor, child);
      cursor = cursor.nextSibling;
    } else {
      current.insertBefore(child.cloneNode(true), cursor);
    }
  }
  while (cursor) {
    const old = cursor;
    cursor = cursor.nextSibling;
    current.removeChild(old);
  }
}

export function updateHudDom(root: HTMLElement, html: string): void {
  const template = document.createElement('template');
  template.innerHTML = html;
  syncChildren(root, template.content);
}
