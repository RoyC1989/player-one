// Minimal DOM patcher: renders an HTML string into a container but keeps the
// existing elements where they match. Replacing a button while the game ticks
// would swallow the player's click; patching it in place does not.
export function morph(container, html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  patchChildren(container, template.content);
}

function sameKind(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return false;
  if (a.nodeType !== Node.ELEMENT_NODE) return true;
  return a.getAttribute('data-key') === b.getAttribute('data-key');
}

function patchChildren(parent, next) {
  const current = [...parent.childNodes];
  const wanted = [...next.childNodes];
  wanted.forEach((node, i) => {
    const existing = current[i];
    if (!existing) parent.appendChild(node);
    else if (!sameKind(existing, node)) parent.replaceChild(node, existing);
    else patchNode(existing, node);
  });
  for (let i = wanted.length; i < current.length; i++) current[i].remove();
}

function patchNode(node, next) {
  if (node.nodeType !== Node.ELEMENT_NODE) {
    if (node.nodeValue !== next.nodeValue) node.nodeValue = next.nodeValue;
    return;
  }
  for (const { name } of [...node.attributes]) {
    if (!next.hasAttribute(name)) node.removeAttribute(name);
  }
  for (const { name, value } of [...next.attributes]) {
    if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }
  patchChildren(node, next);
}
