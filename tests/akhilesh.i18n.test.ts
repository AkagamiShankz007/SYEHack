import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CATALOGUE,
  SUPPORTED_UI_LANGS,
  VOICE_PROFILES,
  switchLanguageAndVoice,
} from '../web/src/i18n/catalogue.ts';

test('8-language UI catalogue has 100% key parity and non-empty strings', () => {
  assert.equal(SUPPORTED_UI_LANGS.length, 8);
  const enKeys = Object.keys(CATALOGUE.en).sort();

  for (const lang of SUPPORTED_UI_LANGS) {
    const entry = CATALOGUE[lang];
    assert.ok(entry, `Missing catalogue for ${lang}`);
    assert.deepEqual(Object.keys(entry).sort(), enKeys, `Key mismatch for ${lang}`);
    for (const key of enKeys) {
      const value = entry[key as keyof typeof entry];
      assert.equal(typeof value, 'string', `${lang}.${key} must be a string`);
      assert.ok(value.trim().length > 0, `${lang}.${key} must not be empty`);
    }
    const voice = VOICE_PROFILES[lang];
    assert.ok(voice.bulbulVoiceId.startsWith('bulbul-v4-'), `${lang} must map to Bulbul v4 voice`);
  }
});

test('language and voice switch completes well under 1.5 s latency budget', () => {
  for (const lang of SUPPORTED_UI_LANGS) {
    const result = switchLanguageAndVoice(lang);
    assert.equal(result.lang, lang);
    assert.ok(result.switchMs < 1500, `Switch for ${lang} exceeded 1500 ms: ${result.switchMs}`);
  }
});
