import { normalise } from './matching';

const rot13 = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97));

// ROT13, so the list is not sitting in plain sight for anyone reading the code.
const LIST = rot13(
  'shpx fuvg phag ovgpu jnax jnaxre gjng qvpx qvpxurnq pbpx chffl cravf onfgneq juber fyhg encr encvfg ' +
  'anmv uvgyre avttre avttn snttbg snt ergneq fcnfgvp genaal cnxv puvax tbbx xvxr fcvp pbba jbt qlxr ' +
  'cbea phz wvmm gvgf obbof nefr nefrubyr nff nffubyr obyybpxf cevpx xabo zbgureshpxre xlf vaprfg crqb ' +
  'cnrqb cnrqbcuvyr crqbcuvyr crqbcuvyvn cnrqbcuvyvn ohyyfuvg ubefrfuvg fuvgurnq qhzonff wnpxnff pbpxfhpxre pbpxfhpxvat zbgureshpxvat'
).split(' ');

const WORDS = new RegExp(`^(?:${LIST.join('|')})(?:s|y|ty|ed|er|ers|ing|in|face|head)?$`);
/** Never part of an innocent word, so caught anywhere, as in run-together words. */
const ANYWHERE = new RegExp(rot13('shpx|(?<!f)avttre|snttbg|zbgureshpx'));
const PHRASES = new RegExp(rot13('\\o(?:xvyy|unat) (?:lbhefrys|hefrys|zlfrys)\\o'));
/** A word with its first vowel knocked out, as "x*y" becomes once symbols are gone. */
const GAPPED = new RegExp(`\\b(?:${LIST.filter((w) => w.length > 3 && /^[^aeiou]+[aeiou]/.test(w)).map((w) => w.replace(/[aeiou]/, ' ')).join('|')})\\b`);
/** Everyday words the endings above would catch. */
const FINE = /^(?:spic(?:y|ed|es|er|ing)|cumin|knobs?|cock(?:y|er|ed)|prick(?:ed|ing))$/;
/** The plain word behind a plural or a dropped "e": "-ies" to "-y", "-es" to nothing, "-ing" to "-e". */
const bare = (w: string): string[] => [
  w.replace(/ies$/, 'y'), w.replace(/es$/, ''), w.replace(/(?:ed|ing|in|ers?)$/, 'e'),
].filter((b) => b !== w);
const LOOKALIKES: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b' };

/**
 * Whether an answer may be shown to strangers. It works on whole words, so "Scunthorpe" is fine.
 * It is a first net. The 5-person minimum, the report link and the hidden list do the rest.
 */
export function isClean(raw: string): boolean {
  // Starred-out letters, or one word mixing Latin with another alphabet, are only ever disguises.
  if (/\p{L}\*+\p{L}/u.test(raw)) return false;
  if (raw.split(/[^\p{L}]+/u).some((w) => /\p{Script=Latin}/u.test(w) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(w))) return false;
  // Look-alikes first, or punctuation stripping would eat them.
  const text = normalise(raw.replace(/[@$!]/g, (c) => ({ '@': 'a', $: 's', '!': 'i' })[c]!));
  // Long runs of digits may be phone numbers. Only a whole round amount, like "1,000,000", is let off.
  const runs = text.match(/\d[\d ]*/g) ?? [];
  if (runs.some((r) => r.replaceAll(' ', '').length >= 7 && !/^\d{1,3}(?: ?000)+$/.test(r.trim()))) return false;
  if (ANYWHERE.test(text.replace(/[0134578]/g, (d) => LOOKALIKES[d]!)) || PHRASES.test(text) || GAPPED.test(text)) return false;
  // "f u c k" reads as one word.
  const words = text.replace(/\b(?:\S ){2,}\S\b/g, (m) => m.replaceAll(' ', '')).split(' ');
  return !words.some((word) => {
    if (FINE.test(word)) return false;
    if (/^(?:https?|www)$/.test(word)) return true;
    const plain = word.replace(/[0134578]/g, (d) => LOOKALIKES[d]!);
    const forms = [word, plain, plain.replace(/(.)\1{2,}/g, '$1')];
    if (plain.length > 3) forms.push(plain.replace(/(.)\1+/g, '$1'));
    return [...forms, ...bare(word), ...bare(plain)].some((f) => WORDS.test(f));
  });
}
