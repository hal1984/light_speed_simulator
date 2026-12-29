// Validate the HTML contract at startup. Controls can request a specific DOM
// class and receive the narrowed type without a separate cast at each call site.
export function element(id: string): HTMLElement;
export function element<T extends HTMLElement>(id: string, type: typeof HTMLElement & { new (): T }): T;
export function element(id: string, type = HTMLElement): HTMLElement {
  const node = document.getElementById(id);
  if (!(node instanceof type)) throw Error(`Missing or invalid element #${id}.`);
  return node;
}

export const fmt = (x: number, n = 3) => x.toLocaleString("en-US", { maximumSignificantDigits: n });
