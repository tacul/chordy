# Testing the interface safely

Never test against your real database. A throwaway instance on another port, with a **copy** of
the data:

1. Make a consistent copy with SQLite's online backup (`better-sqlite3`'s `db.backup(path)`), not
   a file copy.
2. Run the built app (`node server.js`) with `PORT=3100`, `DATABASE_PATH=<copy>`,
   `DISABLE_SIGNUP=false` and its **own** `AUTH_SECRET`.
3. Create a test account from the sign-in form; the code is printed in the instance's log. In the
   copy only, move the songs to it: `UPDATE songs SET user_id = <test user id>` (same for `tags`).
4. Drive it with Playwright and the system Chromium (`executable_path`), at 1600×900, 1280×720,
   390×844 and 844×390. Save the session with `storage_state` to avoid logging in every time.
5. Overflow check: compare `document.documentElement.scrollWidth` with `innerWidth`. To find the
   culprit, walk the text nodes with `Range.getBoundingClientRect()`; an element's own rectangle
   doesn't show text that spills out of it.
6. If it passes, copy the build over the real app. **Delete the copy of the data** afterwards.
