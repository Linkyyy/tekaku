import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const key = new PluginKey('lineNumbers');

function numberLabel(number) {
  const label = document.createElement('span');
  label.className = 'line-number';
  label.dataset.line = number;
  label.setAttribute('aria-hidden', 'true');
  return label;
}

function richNumbers(doc) {
  const decorations = [];
  let number = 0;
  const add = pos => {
    const line = ++number;
    decorations.push(Decoration.widget(pos, () => numberLabel(line), {
      key: `line-number-${line}`,
      side: -1,
      ignoreSelection: true,
    }));
  };
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: 'numbered-textblock' }));
    add(pos + 1);
    node.forEach((child, offset) => {
      const start = pos + 1 + offset;
      if (child.type.name === 'hardBreak') add(start + child.nodeSize);
      if (child.isText && node.type.spec.code) {
        for (const match of child.text.matchAll(/\n/g)) add(start + match.index + 1);
      }
    });
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

export const LineNumbers = Extension.create({
  name: 'lineNumbers',
  addProseMirrorPlugins() {
    return [new Plugin({
      key,
      state: {
        init: () => ({ enabled: false, decorations: DecorationSet.empty }),
        apply(tr, previous) {
          const enabled = tr.getMeta(key) ?? previous.enabled;
          if (enabled !== previous.enabled || (enabled && tr.docChanged)) {
            return { enabled, decorations: enabled ? richNumbers(tr.doc) : DecorationSet.empty };
          }
          return previous;
        },
      },
      props: { decorations: state => key.getState(state).decorations },
    })];
  },
});

export function syncRichLineNumbers(editor, enabled) {
  if (key.getState(editor.state).enabled !== enabled) {
    editor.view.dispatch(editor.state.tr.setMeta(key, enabled));
  }
}

// Match the textarea's wrapping so long lines still receive a single number.
export function installSourceLineNumbers(field, gutter) {
  const mirror = gutter.firstElementChild;
  let previous = null;
  function syncScroll() {
    mirror.style.transform = `translateY(-${field.scrollTop}px)`;
  }
  field.addEventListener('scroll', syncScroll, { passive: true });
  return function sync(enabled) {
    gutter.hidden = !enabled;
    if (!enabled) return;
    if (field.value !== previous) {
      previous = field.value;
      const lines = document.createDocumentFragment();
      previous.split('\n').forEach((content, i) => {
        const line = document.createElement('div');
        line.append(numberLabel(i + 1), content || '\u200B');
        lines.append(line);
      });
      mirror.replaceChildren(lines);
    }
    syncScroll();
  };
}
