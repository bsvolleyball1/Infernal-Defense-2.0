/**
 * Reuses one DOM node per keyed item across frames: creates nodes for new keys,
 * updates every live node, and removes nodes whose keys disappeared.
 */
export class KeyedLayer<T, N extends Element = SVGElement> {
  private readonly nodes = new Map<number, N>();

  constructor(
    private readonly options: {
      key: (item: T) => number;
      create: (item: T) => N;
      update: (node: N, item: T) => void;
      /** Return true when an existing node no longer fits its item and must be rebuilt. */
      stale?: (node: N, item: T) => boolean;
      /** When true, keeps host DOM children in the exact order of `items` so later items paint on top. */
      ordered?: boolean;
    },
  ) {}

  sync(items: readonly T[], host: Element): void {
    const live = new Set(items.map((item) => this.options.key(item)));
    for (const [key, node] of this.nodes)
      if (!live.has(key)) {
        node.remove();
        this.nodes.delete(key);
      }

    let cursor: Element | null = this.options.ordered ? host.firstElementChild : null;
    for (const item of items) {
      const key = this.options.key(item);
      let node = this.nodes.get(key);
      if (node && this.options.stale?.(node, item)) {
        if (node === cursor) cursor = cursor.nextElementSibling;
        node.remove();
        node = undefined;
      }
      if (!node) {
        node = this.options.create(item);
        this.nodes.set(key, node);
        if (this.options.ordered) host.insertBefore(node, cursor);
        else host.append(node);
      } else if (this.options.ordered) {
        if (node === cursor) cursor = cursor.nextElementSibling;
        else host.insertBefore(node, cursor);
      }
      this.options.update(node, item);
    }
  }

  /** Forgets every node, for when the host markup is replaced wholesale. */
  clear(): void {
    this.nodes.clear();
  }
}
