# Importer

`extras/importer` is a small Node (ESM) program that converts chord sheets from many formats into
Chordy songs. It **uses Chordy's own code** (`detectFormat`, `chordproToText`, `tokenizeSheet`,
`createSong`, `findDuplicate`), so an imported song is stored exactly like a pasted one. The path
to Chordy's `src/lib` is `CHORDY_LIB` (default `/opt/chordy/src/src/lib`). **After updating Chordy,
run an import preview to check it still works.**

Dependencies: `fflate`, `node-html-parser`. Tools used when present: `antiword`, `catdoc`,
`pdftotext` (poppler-utils), `unrtf`.

## Commands

```bash
chordy-add [--aplicar] <file|folder|url>...   # without --aplicar: preview only
chordy-add --tag mytag --todas --reemplazar --solo-letra ...
chordy-enrich --nuevas                         # country, language and year for new songs
chordy-reprocess [--aplicar] <id>...           # re-convert a saved song from its source text
```

`chordy-add` walks folders and subfolders. Output goes to `--salida <dir>`: `informe.html`, `.md`
and `.json`, with the converted songs and duplicates as text.

## What it does

- Reads docx, doc, txt, ChordPro, crd, pdf, saved web pages (`.html`, `.mht`), rtf, `.url`, and
  web pages.
- Converts Do-Re-Mi chords to letters, rewrites suffixes (`7M`, `m7(b5)`, `º`, `/Am`), maps
  sections to `[Chorus]`-style labels, extracts capo, key and tempo, realigns chords from Word
  documents in proportional fonts, turns "chord above / lyric below" tables into ChordPro.
- Groups the same song coming from several files (same lyrics, or same title and artist) and
  separates real versions (transposed chords, key or capo in the name).
- Strips transcriber data (name, email, web) from old `.crd` songbooks.

## Artist detection

When a file gives no artist, `lib/artist-hints.js` reads the first lines for the headers of the old
Usenet/OLGA tab files (`Band:`, `By:`, `ARTIST/GROUP:`, `Author/Artist:`, the path in `Subject:`),
and `lib/web.js` understands file names like `ATAME Artist-Title` and `Copia de ATAME ...`. Every
artist then goes through `canonicalArtist`, one spelling per artist (accents, capitals, "The",
"Beatles" → "The Beatles"…). Add your own pairs to `CANON` in `artist-hints.js`.

## Pitfalls that cost time

- **An unknown chord on a line makes Chordy show the whole line as lyrics.** Unknown chords are
  moved to the nearest known one (with a warning); there is a cross-check with Chordy's tokenizer.
- **Zero-width space (U+200B)** at the start of lines on some sites breaks chord-line detection.
- Some sites block plain `curl`; use the honest user agent of the importer and **don't evade blocks**.
  Some sites ship the sheet scrambled on purpose: paste those by hand.
- Same song from several files is decided by the lyrics, not by the estimated key (that created
  phantom versions and could drop a different song as a duplicate).

## Automatic metadata: `chordy-enrich`

- **Language** is detected from the lyrics, locally.
- **Country and year** come from [MusicBrainz](https://musicbrainz.org). Only artist and title
  are sent, one request per second, with an honest user agent. This is the one network call the
  fork makes; remove the timer if you don't want it.
- It never overwrites data that is already set (except with `--forzar`).
- Run it every 5 minutes over new or changed songs with `extras/systemd/chordy-enrich.timer`.
  What it has already looked at is kept in `enrich-state.json` next to the database.
- MusicBrainz pitfalls: Node tries IPv6 and IPv4 with 250 ms per attempt, so the timeout is raised
  with `net.setDefaultAutoSelectFamilyAttemptTimeout(2500)`. Search by words, then check that all
  words of the name are present (initials count). Several artists share a name: the one with the
  recording wins; if none has it and there is more than one, nothing is filled. The year is the
  first release *under that artist's name*, so a cover gets the cover's year.
