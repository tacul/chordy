// Idioma de la letra, sin salir de la red: cuenta palabras frecuentes que son propias de un solo
// idioma. Las compartidas ("de", "que", "a", "e"...) no suman a ninguno.
import { tokenizeSheet } from './chordy.js';

const WORDS = {
  es: 'el la los las del se por con una su para es al lo como pero sus le ya fue este porque esta son entre cuando muy sin sobre también hasta hay donde quien desde todo nos todos uno les ni otros ese eso ellos esto antes algunos qué unos yo otro otra él tanto esa estos mucho nada muchos poco ella estar estas algo mi mis tú te ti tu tus vos sos estás tenés querés voy vas va soy eres está mañana corazón amor noche vida sueño cielo siempre nunca quiero puedo así aquí ahora dónde cómo',
  en: 'the and to of i you it is that me my for on be your with this was all but so we not are do no just what like love can know will at if up when get have one oh baby yeah dont im its never ever wanna gonna there they their been would could from out down night time heart',
  pt: 'não você é do da em um uma os no na mais dos ao ele das tem à seu sua ou ser muito já está eu também só pelo pela até isso ela era depois sem mesmo aos ter seus quem nas esse eles estão tinha foram essa num nem suas meu às minha têm numa pelos elas havia seja qual será nós tenho lhe deles essas esses pelas fosse dele vocês lhes meus minhas teu tua teus tuas coração saudade agora então',
  it: 'di che il un per non una sono mi è si ti ma lo con da io tu più cosa questo se ci della ne nel anche chi gli perché mio tuo sei ho hai luna amore cuore notte sempre quando come dove',
  fr: 'le les des est une pas que qui dans pour sur au avec ce il elle ne je tu nous vous mon ton son moi toi mais ou où plus sans comme être avoir fait suis es amour coeur',
};

const OWN = {};
const seen = new Map();
for (const [lang, list] of Object.entries(WORDS)) for (const w of list.split(' ')) seen.set(w, (seen.get(w) ?? 0) + 1);
for (const [lang, list] of Object.entries(WORDS)) OWN[lang] = new Set(list.split(' ').filter((w) => seen.get(w) === 1));

export function detectLanguage(body) {
  const words = [];
  for (const t of tokenizeSheet(body)) {
    if (t.type !== 'lyrics') continue;
    for (const w of t.text.toLowerCase().replace(/[’']/g, '').split(/[^\p{L}]+/u)) if (w) words.push(w);
  }
  const score = Object.fromEntries(Object.keys(OWN).map((l) => [l, 0]));
  for (const w of words) for (const [l, set] of Object.entries(OWN)) if (set.has(w)) score[l] += 1;
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  const [[best, n], [, second]] = ranked;
  if (n < 6 || n < second * 1.8) return null;
  return best;
}
