import { getDb, prepared } from './db.js';

// Smart tags: rules that add a tag to every song matching all of their conditions. Rules only add;
// they never remove a tag, so a hand-made label is never lost.

export const FIELDS = {
  year: { label: 'Year', type: 'number' },
  country: { label: 'Country', type: 'text' },
  language: { label: 'Language', type: 'text' },
  artist: { label: 'Artist', type: 'text' },
  title: { label: 'Title', type: 'text' },
  songKey: { label: 'Key', type: 'text' },
  capo: { label: 'Capo', type: 'number' },
  favourite: { label: 'Favourite', type: 'flag' },
  tag: { label: 'Tags', type: 'tag' },
  added: { label: 'Date added', type: 'date' },
};

export const OPS = {
  number: ['=', '<', '>', '<=', '>='],
  text: ['is', 'is not', 'contains', 'starts with'],
  flag: ['is'],
  tag: ['has', 'has not'],
  date: ['before', 'after'],
};

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function matches(song, conditions) {
  return conditions.length > 0 && conditions.every(({ field, op, value }) => {
    const def = FIELDS[field];
    if (!def || !OPS[def.type].includes(op)) return false;
    if (def.type === 'number') {
      const n = song[field];
      const v = Number(value);
      if (n === null || n === undefined || !Number.isFinite(v)) return false;
      return { '=': n === v, '<': n < v, '>': n > v, '<=': n <= v, '>=': n >= v }[op];
    }
    if (def.type === 'text') {
      const s = fold(song[field]);
      const v = fold(value);
      if (!v) return false;
      return { is: s === v, 'is not': s !== v, contains: s.includes(v), 'starts with': s.startsWith(v) }[op];
    }
    if (def.type === 'flag') return Boolean(song.favourite) === (value === 'yes' || value === true);
    if (def.type === 'tag') {
      const has = song.tags.some((t) => fold(t) === fold(value));
      return op === 'has' ? has : !has;
    }
    const t = Date.parse(value);
    if (!Number.isFinite(t)) return false;
    return op === 'before' ? song.createdAt < t : song.createdAt >= t + 86400000;
  });
}

function loadSongs(userId, ids = null) {
  const rows = prepared('SELECT id, title, artist, song_key AS songKey, capo, favourite, country, language, year, created_at AS createdAt FROM songs WHERE user_id = ?').all(userId);
  const tags = new Map();
  for (const r of prepared('SELECT st.song_id AS id, t.name FROM song_tags st JOIN tags t ON t.id = st.tag_id WHERE t.user_id = ?').all(userId)) {
    tags.set(r.id, [...(tags.get(r.id) ?? []), r.name]);
  }
  const wanted = ids ? new Set(ids.map(Number)) : null;
  return rows.filter((r) => !wanted || wanted.has(r.id)).map((r) => ({ ...r, tags: tags.get(r.id) ?? [] }));
}

export function listRules(userId) {
  return prepared('SELECT id, tag, conditions, enabled FROM tag_rules WHERE user_id = ? ORDER BY id').all(userId).map((r) => ({ ...r, conditions: JSON.parse(r.conditions), enabled: Boolean(r.enabled) }));
}

const cleanConditions = (list) => (Array.isArray(list) ? list : []).slice(0, 3).map((c) => ({ field: String(c.field), op: String(c.op), value: String(c.value ?? '').slice(0, 80) }));

export function saveRule(userId, { tag, conditions }) {
  const name = String(tag ?? '').trim().slice(0, 40);
  const list = cleanConditions(conditions);
  if (!name || list.length === 0) return null;
  return Number(prepared('INSERT INTO tag_rules (user_id, tag, conditions) VALUES (?, ?, ?)').run(userId, name, JSON.stringify(list)).lastInsertRowid);
}

export const deleteRule = (userId, id) => prepared('DELETE FROM tag_rules WHERE id = ? AND user_id = ?').run(Number(id), userId).changes > 0;
export const setRuleEnabled = (userId, id, enabled) => prepared('UPDATE tag_rules SET enabled = ? WHERE id = ? AND user_id = ?').run(enabled ? 1 : 0, Number(id), userId).changes > 0;

/** What a rule would do: how many songs match and how many of those would get the tag now. */
export function previewRule(userId, { tag, conditions }) {
  const list = cleanConditions(conditions);
  const name = String(tag ?? '').trim();
  const hits = loadSongs(userId).filter((s) => matches(s, list));
  const fresh = hits.filter((s) => !s.tags.some((t) => fold(t) === fold(name)));
  return { matching: hits.length, newlyTagged: fresh.length, sample: fresh.slice(0, 5).map((s) => s.title) };
}

/** Applies every enabled rule (to `ids` only, or to the whole library). Returns how many tags were added. */
export function applyRules(userId, ids = null) {
  const rules = listRules(userId).filter((r) => r.enabled);
  if (rules.length === 0) return { added: 0, byRule: {} };
  return getDb().transaction(() => {
    const songs = loadSongs(userId, ids);
    const byRule = {};
    let added = 0;
    for (const rule of rules) {
      for (const song of songs) {
        if (song.tags.some((t) => fold(t) === fold(rule.tag)) || !matches(song, rule.conditions)) continue;
        prepared('INSERT OR IGNORE INTO tags (user_id, name) VALUES (?, ?)').run(userId, rule.tag);
        const tag = prepared('SELECT id FROM tags WHERE user_id = ? AND name = ?').get(userId, rule.tag);
        prepared('INSERT OR IGNORE INTO song_tags (song_id, tag_id) VALUES (?, ?)').run(song.id, tag.id);
        song.tags.push(rule.tag);
        byRule[rule.id] = (byRule[rule.id] ?? 0) + 1;
        added += 1;
      }
    }
    return { added, byRule };
  })();
}

const lastRun = new Map();
/** Cheap enough to call on page loads: runs the rules over the library at most once a minute. */
export function applyRulesSometimes(userId) {
  const now = Date.now();
  if (now - (lastRun.get(userId) ?? 0) < 60_000) return;
  lastRun.set(userId, now);
  if (prepared('SELECT 1 FROM tag_rules WHERE user_id = ? AND enabled = 1 LIMIT 1').get(userId)) applyRules(userId);
}
