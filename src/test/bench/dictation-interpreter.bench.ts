// @vitest-environment node
import { bench, describe } from "vitest";
import {
  INITIAL_INTERPRETER_STATE,
  buildPhraseTable,
  interpret,
} from "@/features/dictation/interpreter";
import { DICTATION_LANGUAGES } from "@/features/dictation/spoken-punctuation";
import { interpreterBenchCase } from "@/test/support/dictation-bench";

for (const language of DICTATION_LANGUAGES) {
  const benchCase = interpreterBenchCase(language);
  const table = buildPhraseTable(language, benchCase.options);

  describe(`dictation interpreter (${language})`, () => {
    bench("interpret: worst-case line", () => {
      interpret({
        line: benchCase.line,
        before: benchCase.before,
        capabilities: benchCase.capabilities,
        table,
        state: INITIAL_INTERPRETER_STATE,
      });
    });

    bench("rebuild: phrase table", () => {
      buildPhraseTable(language, benchCase.options);
    });
  });
}
