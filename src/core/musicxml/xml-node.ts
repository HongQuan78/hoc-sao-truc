/**
 * A minimal, DOM-free XML element tree. `adapters/score` builds it from
 * DOMParser so `core/musicxml` stays pure and tests can feed it directly.
 */
export type XmlNode = {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  /** The element's own text (its direct text nodes, trimmed). */
  text: string;
};

/** First direct child called `name`. */
export const child = (node: XmlNode | undefined, name: string): XmlNode | undefined =>
  node?.children.find((c) => c.name === name);

/** Every direct child called `name`. */
export const childrenNamed = (node: XmlNode | undefined, name: string): XmlNode[] =>
  node ? node.children.filter((c) => c.name === name) : [];

/** Follows a path of direct children, e.g. `at(score, 'work', 'work-title')`. */
export function at(node: XmlNode | undefined, ...path: string[]): XmlNode | undefined {
  let cur = node;
  for (const name of path) cur = child(cur, name);
  return cur;
}

/** Trimmed text of the child at `path`, or '' when it is missing. */
export const textAt = (node: XmlNode | undefined, ...path: string[]): string => at(node, ...path)?.text ?? '';

/** Every descendant called `name`, in document order. */
export function descendants(node: XmlNode, name: string): XmlNode[] {
  const out: XmlNode[] = [];
  const walk = (n: XmlNode) => {
    for (const c of n.children) {
      if (c.name === name) out.push(c);
      walk(c);
    }
  };
  walk(node);
  return out;
}

/** Small builder for tests and fixtures: `el('note', {}, [el('rest')])`. */
export const el = (name: string, attrs: Record<string, string> = {}, children: XmlNode[] = [], text = ''): XmlNode => ({
  name,
  attrs,
  children,
  text,
});
