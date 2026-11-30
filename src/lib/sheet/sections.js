// Section labels that mark a chorus, in the languages the library uses: "Chorus", "Estribillo",
// "Coro", "Refrán", "Refrain", "Hook", "Ritornello", with an optional number or "x2" after it.
const CHORUS = /^(chorus|estribillo|stribillo|coro|refr[aá]n|refrain|hook|ritornello|pre-?chorus|pre-?estribillo)\b/i;

export function isChorusLabel(label) {
  return CHORUS.test(String(label ?? '').trim());
}
