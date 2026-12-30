type Props = Record<string, unknown>;

/** Creates an element. Strings become text nodes, so user-provided names are never parsed as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: (Node | string | null)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('aria-') || key === 'for' || key === 'role') el.setAttribute(key, String(value));
    else (el as unknown as Props)[key] = value;
  }
  el.append(...children.filter((c) => c !== null));
  return el;
}

export const app = () => document.getElementById('app')!;
