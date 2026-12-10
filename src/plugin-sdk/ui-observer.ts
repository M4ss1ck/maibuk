import {
  connectRemoteNode,
  disconnectRemoteNode,
  remoteId,
  serializeRemoteNode,
  setRemoteId,
} from "@remote-dom/core/elements";
import {
  MUTATION_TYPE_INSERT_CHILD,
  MUTATION_TYPE_REMOVE_CHILD,
  MUTATION_TYPE_UPDATE_PROPERTY,
  MUTATION_TYPE_UPDATE_TEXT,
  ROOT_ID,
  type RemoteConnection,
  type RemoteMutationRecord,
} from "@remote-dom/core";

export class PluginUiMutationObserver {
  readonly #connection: RemoteConnection;
  readonly #observer: MutationObserver;
  readonly #sent = new Map<Node, Node[]>();

  constructor(connection: RemoteConnection) {
    this.#connection = connection;
    this.#observer = new MutationObserver((records) => {
      this.#deliver(records);
    });
  }

  observe(target: Node): void {
    setRemoteId(target, ROOT_ID);
    this.#sent.set(target, []);
    const records: RemoteMutationRecord[] = [];
    this.#insertMissing(target, records, new Set());
    if (records.length > 0) this.#connection.mutate(records);
    this.#observer.observe(target, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
  }

  flush(): void {
    this.#deliver(this.#observer.takeRecords());
  }

  disconnect(): void {
    this.#observer.disconnect();
    this.#sent.clear();
  }

  #deliver(mutations: readonly MutationRecord[]): void {
    const parents = new Set<Node>();
    const texts = new Set<Node>();
    const attributes = new Map<Element, Set<string>>();
    for (const mutation of mutations) {
      if (mutation.type === "childList") {
        parents.add(mutation.target);
      } else if (mutation.type === "characterData") {
        texts.add(mutation.target);
      } else if (
        mutation.type === "attributes" &&
        mutation.attributeName !== null &&
        mutation.target instanceof Element &&
        !mutation.target.tagName.includes("-")
      ) {
        const names = attributes.get(mutation.target) ?? new Set<string>();
        names.add(mutation.attributeName);
        attributes.set(mutation.target, names);
      }
    }

    const records: RemoteMutationRecord[] = [];
    for (const parent of parents) this.#removeStale(parent, records);
    const fresh = new Set<Node>();
    for (const parent of parents) this.#insertMissing(parent, records, fresh);

    for (const text of texts) {
      if (!this.#sent.has(text) || fresh.has(text)) continue;
      records.push([MUTATION_TYPE_UPDATE_TEXT, remoteId(text), text.textContent ?? ""]);
    }
    for (const [element, names] of attributes) {
      if (!this.#sent.has(element) || fresh.has(element)) continue;
      for (const name of names) {
        records.push([
          MUTATION_TYPE_UPDATE_PROPERTY,
          remoteId(element),
          name,
          element.getAttribute(name),
        ]);
      }
    }

    if (records.length > 0) this.#connection.mutate(records);
  }

  #removeStale(parent: Node, records: RemoteMutationRecord[]): void {
    const sent = this.#sent.get(parent);
    if (sent === undefined) return;
    const finalIndex = new Map<Node, number>();
    parent.childNodes.forEach((child, index) => {
      finalIndex.set(child, index);
    });
    const kept = longestInOrder(sent.map((child) => finalIndex.get(child)));
    let index = 0;
    for (const [position, child] of sent.slice().entries()) {
      if (kept.has(position)) {
        index += 1;
        continue;
      }
      records.push([MUTATION_TYPE_REMOVE_CHILD, remoteId(parent), index]);
      sent.splice(index, 1);
      this.#forget(child);
    }
  }

  #insertMissing(parent: Node, records: RemoteMutationRecord[], fresh: Set<Node>): void {
    const sent = this.#sent.get(parent);
    if (sent === undefined) return;
    const children = Array.from(parent.childNodes);
    for (let index = 0; index < children.length; index++) {
      const child = children[index] as Node;
      if (sent[index] === child) continue;
      connectRemoteNode(child, this.#connection);
      records.push([
        MUTATION_TYPE_INSERT_CHILD,
        remoteId(parent),
        serializeRemoteNode(child),
        index,
      ]);
      sent.splice(index, 0, child);
      this.#remember(child, fresh);
    }
  }

  #remember(node: Node, fresh: Set<Node>): void {
    const children = Array.from(node.childNodes);
    this.#sent.set(node, children);
    fresh.add(node);
    for (const child of children) this.#remember(child, fresh);
  }

  #forget(node: Node): void {
    disconnectRemoteNode(node);
    this.#unindex(node);
  }

  #unindex(node: Node): void {
    for (const child of this.#sent.get(node) ?? []) this.#unindex(child);
    this.#sent.delete(node);
  }
}

function longestInOrder(values: readonly (number | undefined)[]): Set<number> {
  const tails: number[] = [];
  const previous = new Array<number>(values.length).fill(-1);
  for (const [position, value] of values.entries()) {
    if (value === undefined) continue;
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((values[tails[middle] as number] as number) < value) low = middle + 1;
      else high = middle;
    }
    if (low > 0) previous[position] = tails[low - 1] as number;
    tails[low] = position;
  }
  const run = new Set<number>();
  for (
    let at = tails.length === 0 ? -1 : (tails[tails.length - 1] as number);
    at !== -1;
    at = previous[at] as number
  )
    run.add(at);
  return run;
}
