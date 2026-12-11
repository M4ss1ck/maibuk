declare module "postcss/lib/tokenize" {
  import type Input from "postcss/lib/input";

  export type TokenType =
    | "word"
    | "string"
    | "comment"
    | "at-word"
    | "brackets"
    | "space"
    | "end"
    | "("
    | ")"
    | "["
    | "]"
    | "{"
    | "}"
    | ";"
    | ":"
    | ",";

  export type Token = [TokenType, string, number?, number?, string?];

  export interface Tokenizer {
    back(token: Token): void;
    endOfFile(): boolean;
    nextToken(options?: { ignoreUnclosed?: boolean }): Token | undefined;
    position(): number;
  }

  export default function tokenize(input: Input, options?: { ignoreErrors?: boolean }): Tokenizer;
}
