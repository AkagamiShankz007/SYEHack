/**
 * S2 smoke script — generates a lie for a sample section and runs all 4 verification outcomes.
 */
import { generateLie, validateLie, verifyLieCorrection } from '../server/src/core/lie.ts';
import { getRegisteredBook, registerSampleBooks } from '../server/src/core/sampleBooks.ts';

registerSampleBooks();
const book = getRegisteredBook('sample-indian-railways-dates');
if (!book) throw new Error('sample-indian-railways-dates missing');
const section = book.sections[0];
const sectionText = section.lines.map((l) => l.text).join(' ');

const lie = await generateLie('smoke-lie', sectionText, { forceFresh: true });
if (!lie) throw new Error('Failed to generate lie');

console.log('Lie:', lie);
console.log('Validation:', validateLie(lie, sectionText));
console.log('Caught:', await verifyLieCorrection(sectionText, lie, `No, it was ${lie.error.right}.`));
console.log('Give up:', await verifyLieCorrection(sectionText, lie, '', true));
console.log('Unsupported:', await verifyLieCorrection(sectionText, lie, 'Aliens arrived in purple rockets.'));
