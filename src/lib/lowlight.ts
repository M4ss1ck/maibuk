import { common, createLowlight, type LanguageFn } from "lowlight";

type Language = ReturnType<LanguageFn>;
type Mode = Exclude<NonNullable<Language["contains"]>[number], "self">;

const WORD = "A-Za-z0-9\\u00C0-\\u024F";

const UNDERSCORE_RULES: Record<string, { begin: RegExp; end: RegExp }> = {
  "_(?![_\\s])": {
    begin: new RegExp(`(?<![${WORD}_\\\\])_(?![_\\s])(?=[^\\n]*?[^\\s_]_(?![${WORD}]))`),
    end: new RegExp(`_(?![${WORD}])`),
  },
  "_{2}(?!\\s)": {
    begin: new RegExp(`(?<![${WORD}_\\\\])_{2}(?!\\s)`),
    end: new RegExp(`_{2}(?![${WORD}])`),
  },
};

export function withCommonMarkUnderscores(grammar: LanguageFn): LanguageFn {
  return (hljs) => {
    const language = grammar(hljs);
    const seen = new Set<Mode>();
    const visit = (mode: Mode | "self" | undefined) => {
      if (!mode || mode === "self" || seen.has(mode)) return;
      seen.add(mode);
      const rule = mode.begin instanceof RegExp ? UNDERSCORE_RULES[mode.begin.source] : undefined;
      if (rule) {
        mode.begin = rule.begin;
        mode.end = rule.end;
      }
      for (const child of [...(mode.contains ?? []), ...(mode.variants ?? [])]) visit(child);
      visit(mode.starts);
    };
    for (const mode of language.contains ?? []) visit(mode);
    return language;
  };
}

const baseLowlight = createLowlight({
  ...common,
  markdown: withCommonMarkUnderscores(common.markdown),
});

export const lowlight: typeof baseLowlight = {
  ...baseLowlight,
  highlightAuto(value) {
    return { type: "root", children: [{ type: "text", value }] };
  },
};
