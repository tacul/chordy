import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { prepared } from './db.js';

// Per-user settings. A value saved here wins; otherwise the server's environment variable (if the
// setting has one); otherwise the default. Secrets (API keys) are encrypted with a key derived
// from AUTH_SECRET, so a copy of the database or of a backup does not carry them in the clear.
// They are never sent back to the browser: the settings page only learns whether one is saved.

export const SETTINGS = {
  'ollama.enabled': { type: 'bool', default: true },
  'ollama.url': { type: 'url', env: 'OLLAMA_URL', default: '' },
  'ollama.model': { type: 'text', env: 'OLLAMA_MODEL', default: 'chordy-names', max: 80 },
  'ollama.restoreModel': { type: 'text', env: 'OLLAMA_RESTORE_MODEL', default: 'llama3.2:3b', max: 80 },
  'genius.enabled': { type: 'bool', default: true },
  'genius.key': { type: 'secret', env: 'GENIUS_ACCESS_TOKEN' },
  'lrclib.enabled': { type: 'bool', default: true },
  'musicbrainz.enabled': { type: 'bool', default: true },
  // The "Continue playing" shortcut on top of the library: off unless asked for.
  'ui.continue': { type: 'bool', default: false },
  // How chords are written on a song: 'american' (C D E) or 'latin' (Do Re Mi).
  'ui.notation': { type: 'text', default: 'american', max: 10 },
  // How black-key chords are written: 'auto' (as the sheet is), 'flat' (Bb) or 'sharp' (A#).
  'ui.accidental': { type: 'text', default: 'auto', max: 10 },
  // The library's own layout, kept per account so the installed app and every device start the
  // same: JSON { sort, view, columns, tag }.
  'ui.list': { type: 'text', default: '', max: 1500 },
  // Folded song sections, per song: JSON { songId: [bodyLength, ...sectionLineIndexes] }, newest last.
  'ui.folds': { type: 'text', default: '', max: 30000 },
  'trash.days': { type: 'int', default: 30, min: 1, max: 365 },
};

const encryptionKey = () => {
  if (!process.env.AUTH_SECRET) throw new Error('AUTH_SECRET is not set: secrets cannot be stored.');
  return createHash('sha256').update(`chordy-settings:${process.env.AUTH_SECRET}`).digest();
};

export function encryptSecret(plain) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const body = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return `enc1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${body.toString('base64')}`;
}

export function decryptSecret(stored) {
  try {
    const [tag, iv, auth, body] = String(stored).split(':');
    if (tag !== 'enc1') return null;
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(auth, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(body, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    // AUTH_SECRET changed since it was saved: the key has to be typed again.
    return null;
  }
}

/** http(s) only, no embedded credentials; returns the origin-and-path form or null. */
export function cleanUrl(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  try {
    const url = new URL(text);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

const stored = (userId, key) => prepared('SELECT value FROM user_settings WHERE user_id = ? AND key = ?').get(userId, key)?.value ?? null;

const parse = (def, raw) => {
  if (def.type === 'bool') return raw === '1';
  if (def.type === 'int') return Number(raw);
  return raw;
};

/** The value in force: saved, else environment, else default. Secrets come back decrypted: server use only. */
export function getSetting(userId, key) {
  const def = SETTINGS[key];
  const raw = userId ? stored(userId, key) : null;
  if (raw !== null) {
    if (def.type === 'secret') return decryptSecret(raw);
    return parse(def, raw);
  }
  if (def.env && process.env[def.env]) return def.type === 'secret' ? process.env[def.env] : parse(def, process.env[def.env]);
  return def.type === 'secret' ? null : def.default;
}

/** What the settings page may see: secrets reduced to "is one saved, and where from". */
export function settingsForPage(userId) {
  const out = {};
  for (const [key, def] of Object.entries(SETTINGS)) {
    if (def.type === 'secret') {
      const saved = stored(userId, key) !== null && decryptSecret(stored(userId, key)) !== null;
      out[key] = { saved, fromEnvironment: !saved && Boolean(def.env && process.env[def.env]) };
    } else {
      out[key] = { value: getSetting(userId, key), fromEnvironment: stored(userId, key) === null && Boolean(def.env && process.env[def.env]) };
    }
  }
  return out;
}

/**
 * `patch`: { key: value }. A secret that is `undefined` or '' is left alone; `null` removes it.
 * Returns an error message, or null when everything was saved.
 */
export function saveSettings(userId, patch) {
  const writes = [];
  for (const [key, value] of Object.entries(patch ?? {})) {
    const def = SETTINGS[key];
    if (!def) return `Unknown setting: ${key}`;
    if (def.type === 'secret') {
      if (value === null) writes.push([key, null]);
      else if (typeof value === 'string' && value.trim()) {
        if (value.trim().length < 8 || value.trim().length > 200 || /\s/.test(value.trim())) return 'That does not look like an API key.';
        writes.push([key, encryptSecret(value.trim())]);
      }
      continue;
    }
    if (def.type === 'bool') writes.push([key, value ? '1' : '0']);
    else if (def.type === 'int') {
      const n = Math.trunc(Number(value));
      if (!Number.isFinite(n) || n < def.min || n > def.max) return `${key} must be between ${def.min} and ${def.max}.`;
      writes.push([key, String(n)]);
    } else if (def.type === 'url') {
      const url = cleanUrl(value);
      if (url === null) return 'The address must start with http:// or https:// and have no user name or password.';
      writes.push([key, url || null]);
    } else {
      const text = String(value ?? '').trim();
      if (text.length > (def.max ?? 200)) return `${key} is too long.`;
      writes.push([key, text || null]);
    }
  }
  for (const [key, value] of writes) {
    if (value === null) prepared('DELETE FROM user_settings WHERE user_id = ? AND key = ?').run(userId, key);
    else prepared('INSERT INTO user_settings (user_id, key, value) VALUES (?, ?, ?) ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value').run(userId, key, value);
  }
  return null;
}

/** The local-model settings as one object (server use). */
export function llmSettings(userId) {
  return {
    enabled: getSetting(userId, 'ollama.enabled'),
    url: getSetting(userId, 'ollama.url'),
    model: getSetting(userId, 'ollama.model') || 'chordy-names',
    restoreModel: getSetting(userId, 'ollama.restoreModel') || 'llama3.2:3b',
  };
}
