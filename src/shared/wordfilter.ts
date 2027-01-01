import { normalise } from './matching';

// ROT13, so the list is not sitting in plain sight for anyone reading the code.
const LIST = (
  'shpx fuvg phag ovgpu jnax jnaxre gjng qvpx qvpxurnq pbpx chffl cravf onfgneq juber fyhg encr encvfg ' +
  'anmv uvgyre avttre avttn snttbg snt ergneq fcnfgvp genaal cnxv puvax tbbx xvxr fcvp pbba jbt qlxr ' +
  'cbea phz wvmm gvgf obbof nefr nefrubyr nff nffubyr obyybpxf cevpx xabo zbgureshpxre xlf vaprfg crqb ' +
  'cnrqb cnrqbcuvyr crqbcuvyr'
).replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97)).split(' ');

const WORDS = new RegExp(`^(?:${LIST.join('|')})(?:s|y|ty|ed|er|ers|ing|in|face|head)?$`);
const LOOKALIKES: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b' };

/**
 * Whether an answer may be shown to strangers. It works on whole words, so "Scunthorpe" is fine.
 * It is a first net. The 5-person minimum, the report link and the hidden list do the rest.
 */
export function isClean(raw: string): boolean {
  // Look-alikes first, or punctuation stripping would eat them.
  const text = normalise(raw.replace(/[@$!]/g, (c) => ({ '@': 'a', $: 's', '!': 'i' })[c]!));
  if (/\d{5,}/.test(text.replaceAll(' ', ''))) return false; // phone numbers and the like
  // "f u c k" reads as one word.
  const words = text.replace(/\b(?:\S ){2,}\S\b/g, (m) => m.replaceAll(' ', '')).split(' ');
  return !words.some((word) => {
    if (/^(?:https?|www)$/.test(word)) return true;
    const plain = word.replace(/[0134578]/g, (d) => LOOKALIKES[d]!);
    const forms = [word, plain, plain.replace(/(.)\1{2,}/g, '$1')];
    if (plain.length > 3) forms.push(plain.replace(/(.)\1+/g, '$1'));
    return forms.some((f) => WORDS.test(f));
  });
}
