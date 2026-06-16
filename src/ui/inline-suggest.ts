import { type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';

class GhostWidget extends WidgetType {
  constructor(private text: string) { super(); }
  toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = 'llm-ghost-text';
    span.textContent = this.text;
    return span;
  }
  eq(other: GhostWidget): boolean { return other.text === this.text; }
}

const setSuggestion = StateEffect.define<string | null>();

const suggestionField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decos, tr) {
    decos = decos.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setSuggestion)) {
        if (effect.value === null) {
          decos = Decoration.none;
        } else {
          const pos = tr.newSelection.main.head;
          decos = Decoration.set([
            Decoration.widget({ widget: new GhostWidget(effect.value), side: 1 }).range(pos),
          ]);
        }
      }
    }
    if (tr.docChanged && !tr.effects.some(e => e.is(setSuggestion))) {
      decos = Decoration.none;
    }
    return decos;
  },
  provide: f => EditorView.decorations.from(f),
});

export function createInlineSuggestExtension(
  triggerFn: (contextText: string) => Promise<string | null>,
  shortcutKey: string,
): Extension {
  let pendingAbort: AbortController | null = null;
  let currentSuggestion: string | null = null;

  const acceptSuggestion = (view: EditorView): boolean => {
    if (!currentSuggestion) return false;
    view.dispatch({
      changes: { from: view.state.selection.main.head, insert: currentSuggestion },
      effects: setSuggestion.of(null),
    });
    currentSuggestion = null;
    return true;
  };

  const clearSuggestion = (view: EditorView): void => {
    if (currentSuggestion) {
      currentSuggestion = null;
      view.dispatch({ effects: setSuggestion.of(null) });
    }
    pendingAbort?.abort();
    pendingAbort = null;
  };

  const [modifier, key] = shortcutKey.includes('+')
    ? shortcutKey.split('+').map(s => s.trim()) as [string, string]
    : ['', shortcutKey];

  return [
    suggestionField,
    EditorView.domEventHandlers({
      keydown(e, view) {
        if (e.key === 'Tab' && currentSuggestion) {
          e.preventDefault();
          acceptSuggestion(view);
          return true;
        }
        if (e.key === 'Escape' && currentSuggestion) {
          clearSuggestion(view);
          return true;
        }
        const ctrlMatch = modifier.toLowerCase() === 'ctrl' && e.ctrlKey;
        const altMatch = modifier.toLowerCase() === 'alt' && e.altKey;
        const noMod = !modifier;
        if ((noMod || ctrlMatch || altMatch) && e.key === key) {
          e.preventDefault();
          pendingAbort?.abort();
          const abort = new AbortController();
          pendingAbort = abort;

          const doc = view.state.doc;
          const pos = view.state.selection.main.head;
          const contextText = doc.sliceString(Math.max(0, pos - 500), pos);

          triggerFn(contextText).then(suggestion => {
            if (abort.signal.aborted || !suggestion) return;
            currentSuggestion = suggestion;
            view.dispatch({ effects: setSuggestion.of(suggestion) });
          }).catch(() => {/* ignore */});

          return true;
        }
        if (currentSuggestion && !e.ctrlKey && !e.altKey && !e.metaKey) {
          clearSuggestion(view);
        }
        return false;
      },
    }),
  ];
}
