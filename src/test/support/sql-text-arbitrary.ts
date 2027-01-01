import * as fc from "fast-check";

const FRAGMENTS = [
  "'",
  "''",
  '"',
  '""',
  ";",
  "--",
  "\\",
  "\n",
  "\r\n",
  ",",
  "(",
  ")",
  "\0",
  "\n-- Canvases\n",
  "\n-- Plugin Storage\n",
  "INSERT INTO books VALUES ('x');",
  "❄ 中文 🎉",
  " ",
  "a",
];

export const sqlTextArb: fc.Arbitrary<string> = fc
  .array(fc.oneof(fc.constantFrom(...FRAGMENTS), fc.string({ unit: "grapheme", maxLength: 5 })), {
    maxLength: 10,
  })
  .map((parts) => parts.join(""));
