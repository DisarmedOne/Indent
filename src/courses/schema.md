# Course format

Each course is a CommonJS module in this folder: `{ id, name, file, units: [{ id, title, summary, lessons }], placement }`.

A lesson: `{ id, title, minutes, concepts: [ids], steps: [...], cards: [{ front, back }] }`. Lesson ids are unique across all courses.

Steps (`kind`):

- `read`: `{ title, body }`. Text with `**bold**`, `` `code` `` and fenced ``` blocks.
- `predict`: `{ code, question?, options: [..], answer: index, why }`. The test suite runs `code` and checks its output is `options[answer]` (unless `noRun: true`).
- `code`: `{ title, task, starter, solution, tests: [{ stdin?, out | contains | pattern, hidden? }], hints: [..], require?: [{ pattern, message }], forbid? }`. The suite checks the solution passes and the starter does not.
- `fix`: same as `code`, but the starter is broken on purpose.
- `order`: `{ task, lines: [correct order], out? }`. Shown shuffled. When `out` is set, the suite runs the joined lines.
- `blank`: `{ task, code: 'text with ___', answers: ['…'], accept?: [[alternatives]] }`.
- HTML/CSS `code` steps use `checks: [{ selector, exists | count | text | attr | style, message }]` instead of `tests`.

Concepts are short ids such as `print` or `loops-for`; their names live in `concepts.js`.
