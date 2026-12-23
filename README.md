# Lesson Planner

A desktop app for a 12th grade English teacher. It reads the unit PDF from her textbook, follows the outline she already wrote, and drafts 45-minute lesson plans in her school's template. She edits them, approves them, and exports Word files for Google Docs. Her assistant, Foxiper, can open the app and ask for drafts.

## Rules the code enforces

- A quotation must match the textbook word for word on the page it cites. The app prints the textbook's own text, never the model's copy.
- Every plan adds up to 45 minutes. Reading time is checked against word counts.
- No homework. All four support groups and a catch-up path are filled in every day.
- Standards come only from the list she imports.
- Only she can approve a plan. Foxiper's connection has no way to do it.
- A new draft never replaces a plan she already has. It waits beside it for a yes or no.
- The PDFs stay on her Mac. Drafting sends that day's pages, her outline, and her notes to OpenAI.

## Install on her Mac

Needs [Node.js](https://nodejs.org) 22.13 or newer, plus Codex signed in with a ChatGPT plan.

```bash
git clone https://github.com/JFeelgoodOfficial/foxiperLP.git
cd foxiperLP
npm install
npm test
npm run make-app
```

This builds `Lesson Planner.app` and puts it in the Applications folder inside her home folder. `npm start` runs it without installing.

Codex should follow [AGENTS.md](AGENTS.md), which covers setup, what hasn't been tested yet, and what's left to do.

## Where things are

| Folder | What it does |
|---|---|
| `core/` | Units, roadmap, plans, approvals, files on disk |
| `ingest/` | Reads PDFs and Word files, finds printed page numbers, OCR for scanned pages |
| `checks/` | Quotes, page numbers, minutes, homework, standards |
| `model/` | The prompt, the answer formats, Codex, OpenAI, and practice mode |
| `export/` | Fills the school template and makes Word files |
| `api/` | The local connection Foxiper uses |
| `ui/` | The screens |
| `foxiper/` | The change to make in Foxiper's own repo |
| `test/` | `npm test` checks the parts; `npm run test:app` drives the real app |

[PLAN.md](PLAN.md) has the reasoning behind these choices. `mockup/index.html` is the clickable design they came from.

The sample unit in `samples/` is an invented story, safe to share. Never commit textbook files, a school template with staff names, or anything about students.
