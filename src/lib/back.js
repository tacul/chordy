// Backspace is "back". A link that opens a filtered library (an artist's page, a tag) notes where it
// leads; if that is where we are when Backspace is pressed, the browser's own history takes us back
// (no reload, the scroll and the filters as they were). From anywhere else it goes to the library.
const KEY = 'chordy.back';

export function noteForward(href) {
  try { sessionStorage.setItem(KEY, href); } catch {}
}

export function goBack(router) {
  let noted = null;
  try { noted = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch {}
  if (noted && noted === location.pathname + location.search) router.back();
  else router.push('/');
}
