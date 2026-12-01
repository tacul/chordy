# Fork changelog

## Unreleased
- Offline navigation no longer reloads the whole page on every tap: a tap on a song, the back arrow, or the song page's own moves are handled inside the page (a lost listener had made each one fail a router request and reload everything, which took a minute on a slow tablet). Song links no longer prefetch, "back" no longer asks the router to refresh when offline, and Settings → Offline has "Check this device's speed" plus the last screen timings.
- Opening a song is much lighter on phones and tablets: titles sort with one shared `Intl.Collator` instead of `localeCompare` with options (a new collator per comparison, about 45,000 per song opened), the "recent songs" list no longer sorts the whole library, and the two search indexes (library, Songs drawer) are built when something is first typed.
- Offline fix: the service worker read the escaped chunk names of the reader page wrongly (a trailing backslash), so some script files were never saved and the page could not start with no connection. It now saves every file the reader and its styles name; Settings → Offline checks them all (and fetches what is missing); with nothing saved the worker answers with a plain explanation instead of the browser error.
- Offline, a song opens in the real song page (same toolbar, Normal/Fit, notation, play bar, metronome, chord diagrams) fed from the device copy; what needs the server (edit, favourite, saving key/speed) is switched off. `SongSheet` takes an `offline` prop.
- Offline reader now reuses the real library list (tags, rows/compact/table, sort, columns, remembered layout); the saved copy has a light index so the list opens fast; a song opens without reloading the page; the service worker stops waiting on a network that does not answer (3.5 s) and opens the copy on the device.
- Settings → Offline shows how much of the library is on the device (percent bar, songs saved of total) and whether it is ready to use with no connection (HTTPS, offline helper, reader page saved); the background sync refills a copy the browser partly cleared.
- Speed: the library draws 100 songs at a time (more as you scroll) instead of 1,400: page weight 3.2 MB to 0.6 MB, 41,000 DOM nodes to 3,300; the review scan only re-reads songs that changed.
- Offline: a copy of the library (everything, favourites only, or nothing; Settings → Offline) is kept on the device and synced in the background; with no connection any page opens `/offline/songs` (list, search, favourites, transposition, text size, notation); `/songs/123` opens that song. Signing out removes the copy.
- The remembered library layout now includes the column you sorted the table by and the Favourites chip (a symbol that could not be stored).
- Library layout is saved through `POST /api/list-prefs` (sent with keepalive when the app is put away) instead of a server action, and a page restored from the router cache no longer overrides what the tab chose last.
- The library remembers its sort, view, table columns and chosen tag on the account (`ui.list`), so the installed app and every device start the same. The column picker moved into the table header (top right).
- Everything in English (Explore, the importer messages, version tabs, editor fields); on phones the song bar shows icons only (Songs, Normal/Fit) so more controls fit.
- Renamed to Chordy+. Chord notation switch on the song page (C D E / Do Re Mi), remembered per account (`ui.notation`). Back-to-top button on the list. Header: Explorar and Setlists one tap away (labelled when there is room), GitHub link moved to the account menu, tools menu grouped; themed 404 page; verses lose the italics (thin rule only); iPad is recognised for the install hint.
- Merge works on any number of songs (2 to 30): versions or combine, pick each field from any of them; floating Select button appears once the list is scrolled; bulk bar gets All/Clear; verses ("Verse 2", "Verso", "Estrofa") and bridges ("Bridge", "Puente") get their own muted italic blocks.
- Gamepad (Gamepad API): D-pad / left stick move between controls, A presses, B goes back, X search or Songs, Y add or Favourite, LB/RB previous/next song, LT/RT transpose, Start scroll, Select shortcuts, right stick scrolls.
- Keyboard: arrow keys move between controls (library, menus, song bar); `/` searches, `N` adds a song, `?` lists the shortcuts; on a song ← → change song, `V S C R T M E B 0 , .` and the play-bar keys; focus is always visible; returning to the library focuses the last song.
- Library: the song you last opened is marked (rows, compact, table) and scrolled into view when you come back.
- Sheets: `[/]` (or `[/Chorus]`, `[/Bridge]`…) ends the section above without starting another; ChordPro `{end_of_*}` imports as `[/]`.
- Library table: the sticky header follows the hiding site header (no rows showing above it) and stays above the rows.
- Search online: ranks songs named like the query first, up to 20 per site with "Show more".
- A visible Select button in the library toolbar (multi-select in any view).
- Artist page (`/?artist=`): own heading and back arrow, no tag chips; the chosen tag filter is kept for the way back.
- Song bar: the capo shows beside the key; the unused show/hide chords control is gone.
- Artist names (library rows, table, song bar and card) open the library filtered to that artist (`/?artist=`).
- Explore lists each group as a sortable table.
- Search online: when a search finds nothing (or on demand), Cifra Club, Ultimate Guitar and La Cuerda are asked, and a result can be added to the library at once through the importer (cleaned like any import).
- Song bar: controls centred, the ⋯ menu at the end, a back button and Backspace to return to the library; smaller tag chips on the library.
- Song page: a single top bar in the header (Songs, Normal/Fit, Favourite, Edit, key, metronome, chords, text size, and Chords/Versions/Tutorial rows that open under it). Fit is the default view.
- Settings: "Show Continue playing" (off by default); the library table has a Recently added column.
- Fitted view: the title card collapses to one line (default there), Favourite/Edit/more live in its toolbar.
- Library views: Rows, Compact and Table; table columns are chosen from a menu and sorted by clicking their headings.
- Sheet: choruses (Chorus/Estribillo/Coro/Refrán…) sit in a tinted block with an accent edge; the fitted view toolbar has a Songs button.
- Chord lines: `A#Dim`, `CMAJ7` (capitals in dim/aug/maj/min/sus/add/alt) and stray commas no longer turn a whole chord line into lyrics.
- Check names: proposed corrections of titles and artists from the lyric search.
- Lyric search uses the Genius API (free token) instead of Musixmatch (no free plan).
- Settings page (local model, Musixmatch key stored encrypted, service switches, trash days) and a Musixmatch lyric-search pass; migration `0012`.
- Optional local model (Ollama) to read odd names; stable GPU device numbers for LXC (`extras/host`).
- Setlists with their own key and capo per song; print/PDF; offline reader; quiet capo suggestion.
- Lyrics search, import review, artist lookup (LRCLIB), smart tags; migrations `0010` and `0011`.
- Trash (30 days) and per-song history; migration `0009_trash_history.sql`.
- `TRUSTED_ORIGINS` / `INSECURE_COOKIES` to use HTTPS and LAN http side by side.
- Tests for the fork's library functions (`src/lib/library.test.js`) and a CI workflow.

## 1.0.0
- Import from files, folders and URLs; date added kept from the file's modification time.
- Email + password sign-in (sign-up stays disabled).
- Explore by artist / country / language / year; country, language and year per song, filled
  automatically (`chordy-enrich`).
- Version tabs.
- Fit-to-screen sheet layout.
- Bulk edit, merge two songs, duplicates finder, Tools menu.
- `extras/`: importer, systemd units, backup timer.
- Song sections are collapsible: tap a section title (chevron) to fold it to its title; in Fit view the text re-fits to the freed space. Folds are per visit (reset on another song/edit).
- Folded sections are remembered per user and song (account setting ui.folds via /api/folds; also kept in this browser for offline; a changed sheet starts unfolded).
- Fit view: the column width ignores folded sections, so folding a wide section (a tab riff) lets the text grow.
- Fit view: a tab wider than the lyrics is drawn smaller (down to 60%) so it no longer sets the column width for the whole song.
- Fit view: section boxes (verse/chorus/bridge) are kept whole in one column unless that would shrink the text by more than ~15%.
