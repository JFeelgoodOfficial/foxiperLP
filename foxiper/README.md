# Adding the Lesson Planner to Foxiper

`lesson-planner.patch` is made for Foxiper at commit `e24654b` (`catcude/foxiper`). It adds the Lesson Planner button above Super Foxiper, a file called `lessons.js`, one tool named `lesson_plans`, and tests.

1. Find the Foxiper folder this Mac really runs. Look at `start.command` or ask her. There are two repos with similar names, `catcude/foxiper` and `JFeelgoodOfficial/foxiper`, so check before editing.
2. In that folder, make sure `git status` is clean. Then run:

   ```bash
   git apply --check "/path/to/foxiperLP/foxiper/lesson-planner.patch"
   git apply "/path/to/foxiperLP/foxiper/lesson-planner.patch"
   npm test
   ```

   If the check fails because Foxiper has changed since, try `git apply --3way`, or make the same small edits by hand. The patch is short.
3. Restart Foxiper and press the button. It opens `~/Applications/Lesson Planner.app`, so run `npm run make-app` first.
4. Try these in chat: "what lessons do I have this week", "draft Friday's lesson", "approve Friday". The last one must be refused.

Foxiper's README says nothing leaves the computer. That stops being true for drafts, which send textbook pages to OpenAI, so update that line too.
