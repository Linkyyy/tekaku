import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const key = new PluginKey('multipleCursors');
const empty = { ranges: [], query: '', x: null, composing: false, composition: null };
let segmenter;
const range = (from, to = from) => ({ from, to });
const overlaps = (a, b) => a.from === b.from || a.from < b.to && b.from < a.to;
export const hasMultipleCursors = state => Boolean(key.getState(state)?.ranges.length);

function setCursors(view, cursors, selection = view.state.selection) {
  view.dispatch(view.state.tr.setSelection(selection).setMeta(key, cursors));
}

function deletionRange(doc, cursor, direction) {
  if (cursor.from !== cursor.to) return cursor;
  const pos = cursor.from;
  const $pos = doc.resolve(pos);
  const start = $pos.start(), end = $pos.end();
  if (direction < 0 ? pos === start : pos === end) return cursor;
  const text = $pos.parent.textBetween(0, end - start, '', '\uFFFC');
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const segment = segmenter.segment(text).containing(pos - start + (direction < 0 ? -1 : 0));
  return range(start + segment.index, start + segment.index + segment.segment.length);
}

function applyEdits(view, primary, secondary, text, direction = 0, composition = null) {
  const { state } = view;
  const edits = [...(primary ? [{ ...range(primary.from, primary.to), primary: true }] : []), ...secondary]
    .map(cursor => ({ ...(direction ? deletionRange(state.doc, cursor, direction) : cursor), primary: cursor.primary }))
    .sort((a, b) => a.from - b.from || a.to - b.to);
  const combined = [];
  for (const edit of edits) {
    const previous = combined.at(-1);
    if (previous && overlaps(previous, edit)) {
      previous.to = Math.max(previous.to, edit.to);
      previous.primary ||= edit.primary;
    } else combined.push(edit);
  }

  const tr = state.tr;
  const positions = combined.map(edit => {
    const from = tr.mapping.map(edit.from), to = tr.mapping.map(edit.to);
    tr.insertText(text, from, to);
    return { pos: from + text.length, step: tr.mapping.maps.length, primary: edit.primary };
  });
  const ranges = [];
  for (const position of positions) {
    const pos = tr.mapping.slice(position.step).map(position.pos, -1);
    if (position.primary) tr.setSelection(TextSelection.create(tr.doc, pos));
    else ranges.push(range(pos));
  }
  if (composition !== null) tr.setMeta('composition', composition);
  view.dispatch(tr.setMeta(key, { ...empty, ranges }).scrollIntoView());
  return true;
}

function selectNext(view, cursors, documentMatches) {
  const { state } = view;
  let primary = state.selection;
  let query = cursors.query;
  if (!query) {
    const { $from, $to, empty } = primary;
    if (!$from.sameParent($to)) return false;
    if (empty) {
      const text = $from.parent.textBetween(0, $from.parent.content.size, '', '\uFFFC');
      const word = [...text.matchAll(/[\p{L}\p{N}_\p{M}]+/gu)].find(match =>
        match.index <= $from.parentOffset && match.index + match[0].length >= $from.parentOffset);
      if (!word) return false;
      primary = TextSelection.create(state.doc, $from.start() + word.index, $from.start() + word.index + word[0].length);
    }
    query = state.doc.textBetween(primary.from, primary.to, '', '\uFFFC');
    if (!query || /[\uFFFC\n]/.test(query)) return false;
    if (state.selection.empty) {
      setCursors(view, { ...cursors, query, x: null }, primary);
      return true;
    }
  }
  const last = cursors.ranges.at(-1) ?? primary;
  const matches = documentMatches(state.doc, query, true).filter(match =>
    ![primary, ...cursors.ranges].some(used => overlaps(match, used)));
  const next = matches.find(match => match.from >= last.to) ?? matches[0];
  if (next) setCursors(view, { ...cursors, query, x: null, ranges: [...cursors.ranges, next] });
  return true;
}

function addVertical(view, cursors, direction) {
  const { state } = view;
  if (!state.selection.empty) return false;
  const start = cursors.ranges.at(-1)?.to ?? state.selection.head;
  const rect = view.coordsAtPos(start);
  const x = cursors.x ?? rect.left;
  const y = direction < 0 ? rect.top : rect.bottom;
  const editorBounds = view.dom.getBoundingClientRect();
  const viewport = view.dom.closest('.page-scroll').getBoundingClientRect();
  const bounds = { top: Math.max(editorBounds.top, viewport.top), bottom: Math.min(editorBounds.bottom, viewport.bottom) };
  for (let top = y + direction; top >= bounds.top && top <= bounds.bottom; top += direction * 4) {
    const target = view.posAtCoords({ left: x, top });
    if (!target || !state.doc.resolve(target.pos).parent.isTextblock) continue;
    const coords = view.coordsAtPos(target.pos);
    if (direction < 0 ? coords.top >= rect.top : coords.bottom <= rect.bottom) continue;
    const next = range(target.pos);
    if (![state.selection, ...cursors.ranges].some(used => overlaps(next, used))) {
      setCursors(view, { ...empty, x, ranges: [...cursors.ranges, next] });
      view.domAtPos(target.pos).node.parentElement?.scrollIntoView({ block: 'nearest' });
    }
    return true;
  }
  return true;
}

export function multipleCursors(documentMatches) {
  return Extension.create({
    name: 'multipleCursors',
    priority: 1000,
    addProseMirrorPlugins() {
      return [new Plugin({
        key,
        state: {
          init: () => empty,
          apply(tr, cursors) {
            const next = tr.getMeta(key);
            if (next) return next;
            const composition = tr.getMeta('composition');
            if (composition && cursors.ranges.length) {
              return { ...cursors, composition, ranges: cursors.ranges.map(({ from, to }) =>
                range(tr.mapping.map(from), tr.mapping.map(to))) };
            }
            return tr.docChanged || tr.selectionSet ? empty : cursors;
          },
        },
        props: {
          decorations(state) {
            return DecorationSet.create(state.doc, key.getState(state).ranges.map(({ from, to }) => {
              if (from !== to) return Decoration.inline(from, to, { class: 'secondary-selection' });
              return Decoration.widget(from, () => {
                const caret = document.createElement('span');
                caret.className = 'secondary-caret';
                caret.setAttribute('aria-hidden', 'true');
                return caret;
              }, { key: 'secondary-caret', side: -1 });
            }));
          },
          handleKeyDown(view, event) {
            if (!view.editable || view.composing || event.isComposing) return false;
            const cursors = key.getState(view.state);
            const mod = event.ctrlKey || event.metaKey;
            if (mod && !event.altKey && !event.shiftKey && event.code === 'KeyD') {
              return selectNext(view, cursors, documentMatches);
            }
            if (mod && event.altKey && !event.shiftKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
              return addVertical(view, cursors, event.key === 'ArrowUp' ? -1 : 1);
            }
            if (!cursors.ranges.length) return false;
            if (event.key === 'Escape') {
              setCursors(view, empty);
              return true;
            }
            if (!mod && !event.altKey && !event.shiftKey && ['Backspace', 'Delete'].includes(event.key)) {
              return applyEdits(view, view.state.selection, cursors.ranges, '', event.key === 'Backspace' ? -1 : 1);
            }
            return false;
          },
          handleTextInput(view, from, to, text) {
            const { ranges, composing } = key.getState(view.state);
            return view.editable && !view.composing && !composing && ranges.length > 0 &&
              applyEdits(view, range(from, to), ranges, text);
          },
          handlePaste(view, event) {
            const { ranges } = key.getState(view.state);
            const text = event.clipboardData?.getData('text/plain');
            return view.editable && ranges.length > 0 && Boolean(text) && !/[\r\n]/.test(text) &&
              applyEdits(view, view.state.selection, ranges, text);
          },
          handleDOMEvents: {
            mousedown(view, event) {
              const cursors = key.getState(view.state);
              if (!view.editable || event.button !== 0) return false;
              if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
                if (cursors.ranges.length || cursors.query) setCursors(view, empty);
                return false;
              }
              const target = view.posAtCoords({ left: event.clientX, top: event.clientY });
              if (!target || !view.state.doc.resolve(target.pos).parent.isTextblock) return false;
              const next = range(target.pos);
              const existing = cursors.ranges.find(used => overlaps(next, used));
              if (existing) setCursors(view, { ...empty, ranges: cursors.ranges.filter(used => used !== existing) });
              else if (!overlaps(next, view.state.selection)) setCursors(view, { ...empty, ranges: [...cursors.ranges, next] });
              view.focus();
              event.preventDefault();
              return true;
            },
            compositionstart(view) {
              const cursors = key.getState(view.state);
              if (cursors.ranges.length) {
                view.dispatch(view.state.tr.setMeta(key, { ...cursors, composing: true, composition: null }));
              }
              return false;
            },
            compositionend(view, event) {
              if (!hasMultipleCursors(view.state)) return false;
              const text = event.data;
              // Let the native composition commit at the primary caret first.
              setTimeout(() => {
                if (view.isDestroyed || view.composing || !view.editable) return;
                const cursors = key.getState(view.state);
                if (!cursors.composing) return;
                if (text && cursors.composition !== null) {
                  applyEdits(view, null, cursors.ranges, text, 0, cursors.composition);
                } else {
                  view.dispatch(view.state.tr.setMeta(key, { ...cursors, composing: false }));
                }
              }, 0);
              return false;
            },
            blur(view) {
              if (!view.composing && hasMultipleCursors(view.state)) setCursors(view, empty);
              return false;
            },
          },
        },
      })];
    },
  });
}
