# Staying in sync with upstream

Branches:

- `main`: a plain mirror of `meceware/chordy`. Never commit fork work here.
- `chordy-plus`: upstream plus this fork's commits (the default branch).

```bash
git remote add upstream https://github.com/meceware/chordy.git
git fetch upstream
git checkout main && git merge --ff-only upstream/main && git push origin main
git checkout chordy-plus && git rebase main
```

After a rebase: `npm ci && npm run build`, check the importer (`chordy-add` preview of a sample),
open a song in the fitted layout, and run the tools on a **copy** of the database. Conflicts are
most likely in `src/components/song-list.js`, `song-row.js`, `song-editor.js`, `src/lib/songs.js`
and `src/lib/auth.js`; the migration number (`0008`) can also clash if upstream adds its own.
Push with `git push --force-with-lease origin chordy-plus`.
