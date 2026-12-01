// Section labels that mark a chorus, in the languages the library uses: "Chorus", "Estribillo",
// "Coro", "Refrán", "Refrain", "Hook", "Ritornello", with an optional number or "x2" after it.
const CHORUS = /^(chorus|estribillo|stribillo|coro|refr[aá]n|refrain|hook|ritornello|pre-?chorus|pre-?estribillo)\b/i;

export function isChorusLabel(label) {
  return CHORUS.test(String(label ?? '').trim());
}

// Verses ("Verse 2", "Verso", "Estrofa") and bridges ("Bridge", "Puente") get their own quieter look.
const VERSE = /^(verse|verses|vers|verso|versos|estrofa|estrofas|strophe|couplet)\b/i;
const BRIDGE = /^(bridge|puente|middle ?8|break)\b/i;

/** 'chorus' | 'verse' | 'bridge' | null for a section label. */
export function sectionKind(label) {
  const text = String(label ?? '').trim();
  if (isChorusLabel(text)) return 'chorus';
  if (VERSE.test(text)) return 'verse';
  if (BRIDGE.test(text)) return 'bridge';
  return null;
}
