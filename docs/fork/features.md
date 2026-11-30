# Features added in this fork

Everything here sits on top of upstream [meceware/chordy](https://github.com/meceware/chordy).
Each feature lives in its own commit, so you can read or cherry-pick it on its own. The code
comments and some labels are in Spanish (the fork is used in Spanish); the structure is plain.

| Feature | Where | Notes |
|---|---|---|
| **Import from files and URLs** | `src/app/api/import/route.js`, `src/components/song-import.js`, `extras/importer` | Word, PDF, text, ChordPro, saved pages, `.url` shortcuts, web pages. See [importer.md](importer.md). |
| **Upload a folder** | `song-import.js` | Scans subfolders, sends them in batches (≤40 files / 60 MB), shows progress. |
| **Date added kept from the file** | `route.js` | The browser sends `File.lastModified`; "Recently added" sorts by it. |
| **Email + password sign-in** | `src/lib/auth.js`, `src/app/auth-actions.js` | Sign-up stays disabled. Own rate limiter (8 tries / 15 min per IP and account). |
| **Explore** | `src/app/explore`, `src/components/explore.js` | Browse by artist, country, language and decade, with search and sort. |
| **Country, language, year** | migration `0008_song_details.sql` | Edited in the song editor; filled automatically by `chordy-enrich`. |
| **Version tabs** | `src/lib/versions.js`, `src/components/version-tabs.js` | Songs with the same base title and artist are versions. No table: computed on open. |
| **Fit to screen** | `src/components/fit-sheet.js` | Normal / fitted layout, remembered per browser. "Screen" mode (columns, fixed height) or "flow" mode. |
| **Bulk edit** | `src/components/bulk-bar.js`, `src/lib/songs.js` | Tags (add / remove / replace), artist, country, language, year, date added, delete. |
| **Merge two songs** | `src/components/merge-dialog.js`, `src/lib/merge.js` | Keep both as versions, or combine into one; pick A or B per field. Backup before deleting. |
| **Find duplicates** | `/songs/duplicates` | Groups songs with the same lyrics; default is to add them as versions of the best-documented one. Optional: delete exact copies. |
| **Trash** | `src/lib/trash.js`, `/songs/trash` | Every delete (single, bulk, merge, duplicate) keeps the song 30 days, with its tags and history. Always delete through `trashSongs`. |
| **Song history** | `src/lib/history.js`, `/songs/[id]/history` | State before an edit that changed the sheet or main data; at most one per 10 min, last 30; restore is undoable. |
| **Setlists** | `src/lib/setlists.js`, `/setlists` | Ordered songs, each with its **own transposition and capo** (copied from the song when added, never written back to it). Open a song from a setlist for previous / next and a capo control. |
| **Print / PDF a setlist** | `/setlists/[id]/print` | An index page, then one song per page with the setlist's key and capo; "Print / Save as PDF" uses the browser. |
| **Offline setlists** | `src/lib/offline-store.js`, `/offline/setlists`, `public/sw.js` | "Save for offline" stores the setlist and its sheets in IndexedDB; a reader page kept by the service worker shows them with no connection (no chord diagrams). Needs HTTPS (or localhost). |
| **Capo suggestion** | `src/lib/capo.js` | One quiet line when the chords are mostly barre shapes and a capo would make ≥75% of them open (power chords never trigger it). "Not now" / "Don't suggest" dismiss it. |
| **Lyrics search** | `src/lib/lyrics-search.js` | The library search also looks inside the lyrics (in-memory index, rebuilt when songs change). |
| **Review imports** | `/songs/review`, `src/lib/review.js` | Songs with unknown chords, no chords, file-name titles, no artist, no key; fix title / artist / key inline or mark "It's fine". |
| **Fill in artists** | `/songs/artists`, `src/lib/artist-lookup.js` | Proposes artists from the open LRCLIB service. Only the cleaned **title** is sent; lyrics are compared locally. Nothing is applied until you tick it. |
| **Local model (optional)** | `src/lib/llm-names.js`, [ollama.md](ollama.md) | "Ask AI" in Review imports and a second pass in Fill in artists, using a small model on your own network. Proposals only; an artist is kept only if it is in the name. |
| **Settings** | `/settings`, `src/lib/settings.js` | Local model address and models, Genius token (encrypted), LRCLIB / MusicBrainz switches, trash days. See [settings.md](settings.md). |
| **Search by lyrics (optional)** | `src/lib/lyric-search.js` | Third pass in Fill in artists: a few words of two lyric lines go to the Genius API (your own free token); proposals only. |
| **Check names** | `/songs/names`, `src/lib/name-check.js` | Compares each song's artist and title with what a few lyric words say on Genius and proposes: a missing artist, a title that lost its spaces/accents (same letters), a different title, and — only when Genius is sure — an artist that looks wrong. History keeps the old names. |
| **Smart tags** | `/songs/rules`, `src/lib/tag-rules.js` | Rules ("year < 1980 and country is AR → tag") that only ever add tags; applied on save, on import and when the library page loads. |
| **Tools menu** | `src/components/song-list.js` | Select songs, find duplicates, import. |

## How versions work

A "version" is not a row or a table. Two songs are versions of each other when their *base title*
(without "(in G, capo 2)", "(version 2)", a trailing number…) and their artist match, or one of
them has no artist. This is why merging "as versions" means giving both songs the same identity,
and why a new song joins its group on its own.

## Bulk edit

Open **Tools → Select songs**. Rows get a checkbox; "Select all N shown" respects the current
search and tag filter. The bar at the bottom edits what is selected; nothing is applied until
"Apply to N songs". All changes run in one SQLite transaction and only touch the signed-in user's
songs. Tags left with no songs are removed.

## Merge and duplicates

- **Merge** (select exactly two songs): the dialog compares both, says whether they are copies,
  versions or different songs, and lets you choose A or B for each differing field. *Keep both as
  versions* leaves both sheets in place with one shared identity and the union of tags. *Combine into
  one* keeps one sheet, fills its gaps from the other, and deletes the other.
- **Duplicates**: songs with the same lyrics are grouped; the best-documented is suggested (artist,
  country, year, tags, favourite, opened). The default action adds the rest as versions of it.
  *Delete exact copies* (same lyrics and same chords) is a separate mode.
- Anything that deletes first writes `pre-merge-*.db` / `pre-dedupe-*.db` into the `backups`
  folder next to the database (the last 10 are kept). The server re-checks every pair before
  deleting; the browser cannot ask it to delete a song that is not an exact copy.

## Setlists, offline and print

A setlist entry stores `transpose` and `capo` of its own. When a song is opened with
`?setlist=<id>&item=<id>`, the song page shows those values and saves changes to the entry, not to
the song. Offline use needs a secure origin for the service worker (HTTPS through `tailscale serve`
works; plain http on a LAN address does not register it). The saved copy is a snapshot: save again
after changing the setlist.

## Network use

The only outgoing requests are MusicBrainz (country and year, artist and title only) and, when you
run *Fill in artists*, LRCLIB (the cleaned title only). Both identify themselves honestly and wait
at least a second between requests. Remove `chordy-enrich.timer` and don't open *Fill in artists*
to keep the app fully offline.
