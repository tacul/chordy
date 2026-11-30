# Settings page

`Account menu → Settings` (`/settings`). Everything here is **per user** and stored in the `user_settings`
table (migration `0012`). A value saved here wins; if there is none, the server's environment variable is
used (so an install configured with `OLLAMA_URL` before this page existed keeps working); otherwise the default.

| Section | Setting | Environment fallback | Default |
|---|---|---|---|
| Local model | on/off, address, model for names, model for titles without spaces; **Test** lists the models on the server | `OLLAMA_URL`, `OLLAMA_MODEL`, `OLLAMA_RESTORE_MODEL` | on, `chordy-names`, `llama3.2:3b` |
| Search by lyrics | on/off, **Genius client access token** (write-only), **Test the token** | `GENIUS_ACCESS_TOKEN` | on, no token |
| Other services | LRCLIB (artist look-ups), MusicBrainz (country and year, background job) | — | both on |
| Library | days a deleted song stays in the trash; capo suggestion (this browser) | — | 30 days, on |

## Secrets

API keys and tokens are encrypted with AES-256-GCM using a key derived from `AUTH_SECRET`. They are never sent back
to the browser (the page only learns "a key is saved") and a copy of the database or of a backup does not
contain them in the clear. If `AUTH_SECRET` changes, the saved key can no longer be decrypted and has to
be typed again; nothing else is affected.

## What leaves your network, by switch

- **Local model:** the title (and two lyric lines to restore a title's spaces) to *your own* Ollama server.
- **LRCLIB:** the cleaned title.
- **Genius:** 4–6 words of two different lyric lines, plus your own free token. Search results are titles and artists.
- **MusicBrainz:** artist and title, from the background job (`chordy-enrich`), which reads the switch of each song's owner.

Everything is a proposal you accept; nothing is applied automatically.
