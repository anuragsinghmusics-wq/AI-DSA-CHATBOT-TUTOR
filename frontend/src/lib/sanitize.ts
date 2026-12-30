/**
 * Lightweight zero-dependency HTML allowlist sanitizer for rendering problem descriptions
 * and rich-text notes without allowing XSS vectors.
 */

const ALLOWED_TAGS = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'code', 'pre',
  'ul', 'ol', 'li', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'div', 'span', 'sup', 'sub', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'a', 'img', 'font',
]);

const DROP_WITH_CONTENT = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'textarea', 'select', 'button',
]);

const ALLOWED_ATTRS = new Set([
  'class', 'href', 'src', 'alt', 'title', 'width', 'height', 'colspan', 'rowspan', 'color',
]);

function isSafeUrl(raw: string, allowDataImage = false): boolean {
  const val = raw.trim().toLowerCase().replace(/[\x00-\x20]/g, '');
  if (!val) return false;
  if (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/') || val.startsWith('#')) {
    return true;
  }
  if (allowDataImage && /^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(raw.trim())) {
    return true;
  }
  return false;
}

export function sanitizeHtml(dirty: string): string {
  if (!dirty) return '';

  // Server-side / non-DOM fallback: strip dangerous tags, event handlers, and JS URLs
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return dirty
      .replace(/<(script|style|iframe|object|embed|svg|form)[\s\S]*?<\/\1>/gi, '')
      .replace(/<(script|style|iframe|object|embed|svg|form)[^>]*\/?>/gi, '')
      .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\s+(href|src)\s*=\s*("|\')?\s*(javascript|vbscript|data):[^"'>\s]*\2?/gi, '');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(dirty, 'text/html');

  const cleanNode = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.COMMENT_NODE) {
        node.removeChild(child);
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;

      const el = child as Element;
      const tag = el.tagName.toLowerCase();

      if (DROP_WITH_CONTENT.has(tag)) {
        node.removeChild(el);
        continue;
      }

      if (!ALLOWED_TAGS.has(tag)) {
        // Unwrap disallowed container tags but sanitize their children first
        cleanNode(el);
        while (el.firstChild) {
          node.insertBefore(el.firstChild, el);
        }
        node.removeChild(el);
        continue;
      }

      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on') || !ALLOWED_ATTRS.has(name)) {
          el.removeAttribute(attr.name);
          continue;
        }
        if (name === 'href' && !isSafeUrl(attr.value, false)) {
          el.removeAttribute(attr.name);
        }
        if (name === 'src' && !isSafeUrl(attr.value, true)) {
          el.removeAttribute(attr.name);
        }
      }

      if (tag === 'a') {
        el.setAttribute('rel', 'noopener noreferrer');
        if (el.getAttribute('href')?.startsWith('http')) {
          el.setAttribute('target', '_blank');
        }
      }

      cleanNode(el);
    }
  };

  cleanNode(doc.body);
  return doc.body.innerHTML;
}
