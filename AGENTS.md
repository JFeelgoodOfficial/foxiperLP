# For Codex, on the teacher's Mac

You're finishing an app for a teacher who doesn't write code. Do the terminal work yourself. Ask her only for things she knows: her book, her outline, her template, her classes. Use plain words and one question at a time.

## Rules that can't change

1. Only she approves plans. `Service.approve` is reachable from the window alone. Never add it, or any edit or delete, to `forFoxiper()` or `api/server.js`.
2. Never loosen `checks/quotes.js` to make a draft pass. If a real quote fails, find out how the PDF text differs and add a test with a made-up sentence that has the same problem.
3. Textbook files, her template, her plans, and student information never go into git or to any service other than the model provider.
4. Standards codes and wording come from the state's document. Don't type them from memory.
5. A draft never overwrites her plan. New versions go through `proposal`.
6. No homework, and no texts from outside the book unless she agrees.

## Set it up

1. `node --version` must be 22.13 or newer. Run `npm install`, then `npm test` and `npm run test:app`. Everything should pass before you change anything. The app test opens windows by itself for about half a minute.
2. Check `codex --version` and `codex login status`. If she's signed out, have her run `codex login`.
3. Ask her to open ChatGPT, Settings, Data controls, and turn off "Improve the model for everyone". Check whether Codex has its own setting for this. The menu names may have changed.
4. `npm run make-app`, then open `~/Applications/Lesson Planner.app`. Have her press "Try the sample first" and click around. That mode uses no AI.
5. In Settings, choose Codex and press "Check Codex". Draft one day of the sample unit. **This is the first real AI draft this app has ever made**, so read it closely against `model/prompt.md`.
6. Make her real unit. Keep the PDF outside iCloud. Compare the three sample pages with her printed book, then check ten more pages from different parts of the unit in the page viewer.
7. Standards: download 19 TAC §110.39, English IV (adopted 2017), from the Texas Education Agency's website as a PDF, Word file, or text. Add it in Settings. Compare every code and its wording with the source before she saves the list. The `E4.` prefix is this app's own; change it to match her school's format if needed (the `prefix` argument in `core/standards.js`).
8. Template: in Google Docs, File, Download, Microsoft Word. Add it in Settings, check each dropdown, export one day, and open that file in Google Docs with her.
9. Import her outline. Confirm with her that no line was lost or reworded.
10. Add the button to Foxiper. See `foxiper/README.md`.

## What has and hasn't been tested

Built and tested on Linux with an invented nine-page unit. Passing there: page numbers, OCR on one clean scanned page, quote checks, outline import, drafting with practice mode, editing, approval, exports (opened in LibreOffice), Foxiper's connection, and the packaged app.

Not tested, because it needs her Mac, account, or files:

- A real draft from Codex. The command line was accepted by Codex 0.179.0, but it wasn't signed in. `model/codex.js` is the only file to change if options differ.
- The OpenAI key option. It was tested against a pretend server only.
- macOS: signing, first launch, notifications, saving a key in the Keychain, and the iCloud warning. The Mac bundle was built on Linux but never opened.
- A real myPerspectives PDF. Expect trouble with sidebars, two columns, line numbers printed beside poems, footnotes, and decorative headings. Text order comes from the PDF itself in `pageLines()` in `ingest/pdf.js`. Look there first if sentences come out scrambled.
- Her school's template. Detection was tested on two made-up ones.
- TEKS import from the real document. It was tested on short made-up text in the same outline format.
- Whether `qwen3:8b` in Foxiper picks the right action and day.

## Before you call it finished

- 20 quotes from different pages match her printed book.
- Five real days are drafted, and she'd teach at least three after less than ten minutes of editing each.
- She teaches one and times it. Put her real reading speeds in Settings. The numbers there now are guesses.
- An exported plan looks right in Google Docs.
- From Foxiper: "draft Friday's lesson" works, and "approve Friday" is refused.

## Questions only she can answer

- Which unit is next, and when does it start?
- Does the template hold one day or a whole week?
- Student or teacher edition? Texas edition? If answer keys are printed in the same PDF, tell her the app treats the whole textbook PDF as student text.
- How many students per class, how many sections, and which programs may students use?
- Does the school want ELPS or anything else on each plan?
- Does the district have rules about AI or about sending textbook excerpts to one? The app can't settle this, and neither can you.
- Do the skill steps in Settings match how she teaches them? They were written for this app, not taken from a published program.

## Known gaps

- The app can't recognize every outside book or film a draft might mention. Her review is the safeguard.
- A page number can be real while the claim about that page is wrong. That's why the page sits beside the plan.
- A copy she edited in Google Docs can inform "Next week", but it isn't merged back into the saved plan.
- Differentiation, minutes, and tone are checked for presence and arithmetic, not for quality.
- Only text from the textbook PDF can be quoted. Added resources are background for the model.

## Working on the code

Plain JavaScript, no build step. `npm start` runs it. Tests set `LP_HOME` and `LP_DATA` to temporary folders; do the same when you experiment, so her plans in `~/Documents/Lesson Planner` stay untouched. After any change, run `npm test` and `npm run test:app`, then quit the app and run `npm run make-app` again. Copy her `Lesson Planner` folder somewhere safe before changing how files are saved.
