# Foreign keys and cascades on web

The web build (sql.js) keeps SQLite's `foreign_keys` pragma off, and deletes
keep removing their dependent rows by hand. Maibuk does not enable
`foreign_keys` on web, and does not rely on `ON DELETE CASCADE` for deletes on
any platform.

## Why this is out of scope

Desktop and Android connections run with `foreign_keys` on, so cascades fire
there. The web never cascades, and `links` has no foreign key at all. Instead
of two behaviors, every delete removes its dependent rows explicitly in the
same `executeAtomic`: `bookDependentDeletes()` in
`src/features/books/write.ts` for a Book, and `chapterDependentDeletes()` in
`src/features/chapters/write.ts` for a Chapter (a Book's deletes reuse it).

Declaring cascades does not help, because they do nothing on web while the
pragma is off. Turning the pragma on is not a local change. It would reach
imports, sync pulls, migrations, and orphaned rows already sitting in
existing web Libraries, and the hand deletes would still be needed for
`links`.

The convention is guarded by tests. The delete tests run with
`PRAGMA foreign_keys = OFF` as well as ON, and
`delete-dependents-cover-schema.test.ts` fails when a new child table is not
covered. See "Foreign keys differ by platform" in `CODING_STANDARDS.md`.

## Prior requests

- #1267: "Manual dependent deletes replace missing cascades on web"
