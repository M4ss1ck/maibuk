// biome-ignore-all lint/correctness/noComponentHookFactories: the factory builds each component once, never during a render.
import { createRemoteElement } from "@remote-dom/core/elements";
import { countRemoteNode } from "@/plugin-sdk/ui-node-budget";
import {
  createElement,
  forwardRef,
  useCallback,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { PLUGIN_UI_TABLE } from "@/plugin-sdk/ui-table";
import type { PluginUiComponents, PluginUiElementProps } from "@/plugin-sdk/ui.generated";

export type {
  PluginUiComponents,
  PluginUiElementProps,
  PluginUiTag,
} from "@/plugin-sdk/ui.generated";
export { PLUGIN_UI_TAGS } from "@/plugin-sdk/ui.generated";
export { PLUGIN_UI_LIMITS, PLUGIN_UI_TABLE } from "@/plugin-sdk/ui-table";

interface RuntimeElement {
  tag: string;
  properties: string[];
  events: string[];
  methods: string[];
}

function runtimeElements(): RuntimeElement[] {
  return PLUGIN_UI_TABLE.map((element) => ({
    tag: element.tag,
    properties: Object.entries(element.props)
      .filter(([, prop]) => prop.kind !== "node")
      .map(([name]) => name),
    events: element.events.map((event) => event.event),
    methods: [...element.methods],
  }));
}

const KIT_PROPS = "maibukProps";

interface KitProps {
  properties: Record<string, unknown>;
  listeners: Record<string, EventListener | undefined>;
}

const NO_KIT_PROPS: KitProps = { properties: {}, listeners: {} };

function kitElement(definition: Omit<RuntimeElement, "tag">) {
  const Base = createRemoteElement(definition) as unknown as {
    new (): HTMLElement & Record<string, unknown>;
  };
  return class KitElement extends Base {
    #applied: KitProps = NO_KIT_PROPS;

    constructor() {
      super();
      countRemoteNode();
    }

    get [KIT_PROPS](): KitProps {
      return this.#applied;
    }

    set [KIT_PROPS](next: KitProps) {
      const previous = this.#applied;
      this.#applied = next;
      for (const name of Object.keys(previous.properties)) {
        if (!(name in next.properties)) this.#setProperty(name, undefined);
      }
      for (const [name, value] of Object.entries(next.properties)) {
        if (previous.properties[name] !== value) this.#setProperty(name, value);
      }
      for (const event of new Set([
        ...Object.keys(previous.listeners),
        ...Object.keys(next.listeners),
      ])) {
        const before = previous.listeners[event];
        const after = next.listeners[event];
        if (before === after) continue;
        if (before !== undefined) this.removeEventListener(event, before);
        if (after !== undefined) this.addEventListener(event, after);
      }
    }

    #setProperty(name: string, value: unknown): void {
      if (name in this) this[name] = value;
      else if (value == null) this.removeAttribute(name);
      else this.setAttribute(name, String(value));
    }
  };
}

export function installPluginUiElements(): void {
  if (typeof customElements === "undefined") return;
  for (const { tag, properties, events, methods } of runtimeElements()) {
    if (customElements.get(tag) !== undefined) continue;
    customElements.define(tag, kitElement({ properties, events, methods }));
  }
}

function kitComponent(
  tag: string,
  eventProps: Readonly<Record<string, string>>,
  name: string
): ComponentType<Record<string, unknown>> {
  const KitComponent = forwardRef<HTMLElement, Record<string, unknown>>(function KitComponent(
    { children, ...props },
    ref
  ) {
    const bundle: KitProps = { properties: {}, listeners: {} };
    for (const [prop, value] of Object.entries(props)) {
      const event = eventProps[prop];
      if (event === undefined) bundle.properties[prop] = value;
      else if (typeof value === "function") bundle.listeners[event] = value as EventListener;
    }
    return createElement(tag, { ref, [KIT_PROPS]: bundle }, children as ReactNode);
  });
  KitComponent.displayName = name;
  return KitComponent as unknown as ComponentType<Record<string, unknown>>;
}

const components = new Map<string, ComponentType<Record<string, unknown>>>();

function withOpenSeq(
  Remote: ComponentType<Record<string, unknown>>,
  name: string
): ComponentType<Record<string, unknown>> {
  function WithOpenSeq(props: Record<string, unknown>) {
    const [openSeq, setOpenSeq] = useState(0);
    const onOpenChange = props.onOpenChange as ((event: unknown) => void) | undefined;
    const handle = useCallback(
      (event: unknown) => {
        setOpenSeq((count) => count + 1);
        onOpenChange?.(event);
      },
      [onOpenChange]
    );
    return <Remote {...props} onOpenChange={handle} openSeq={openSeq} />;
  }
  WithOpenSeq.displayName = name;
  return WithOpenSeq;
}

function buildComponents(): void {
  installPluginUiElements();
  for (const element of runtimeElements()) {
    if (components.has(element.tag)) continue;
    const row = PLUGIN_UI_TABLE.find((candidate) => candidate.tag === element.tag);
    const remote = kitComponent(
      element.tag,
      Object.fromEntries(row?.events.map((event) => [event.prop, event.event]) ?? []),
      row?.component ?? element.tag
    );
    const component =
      row !== undefined && Object.keys(row.props).includes("openSeq")
        ? withOpenSeq(remote, row.component)
        : remote;
    components.set(element.tag, component);
  }
}

export const ui: PluginUiComponents = new Proxy({} as PluginUiComponents, {
  get(_target, name: string) {
    if (components.size === 0) buildComponents();
    const element = PLUGIN_UI_TABLE.find((row) => row.component === name);
    if (element === undefined) return undefined;
    return components.get(element.tag);
  },
});

export type PluginUiProps<Tag extends keyof PluginUiElementProps> = PluginUiElementProps[Tag];
