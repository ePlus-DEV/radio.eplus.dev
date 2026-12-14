import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isWinterSeason, shouldShowWinter, millisecondsUntilNextDay } from '../utils/seasonal-effects.mjs';
import { DEFAULT_LISTENER_PREFERENCES, parseListenerPreferences } from '../utils/listener-preferences.mjs';

const date = (year, month, day) => new Date(year, month - 1, day, 12);
test('winter starts December 1 and ends March 1, including leap day', () => {
  for (const d of [date(2026,12,1), date(2027,1,1), date(2027,2,28), date(2028,2,29)]) assert.equal(isWinterSeason(d), true);
  for (const d of [date(2026,11,30), date(2027,3,1), date(2027,7,15)]) assert.equal(isWinterSeason(d), false);
});
test('both motion settings and seasonal preference override winter', () => {
  const winter = { date: date(2026,12,14) };
  assert.equal(shouldShowWinter(winter), true);
  for (const option of [{ enabled:false }, { reduceMotion:true }, { systemReduceMotion:true }]) assert.equal(shouldShowWinter({...winter,...option}), false);
});
test('calendar refresh is scheduled to local midnight', () => {
  assert.equal(millisecondsUntilNextDay(new Date(2026,11,31,23,59,59,500)), 500);
});
test('stored preferences migrate safely and preserve explicit opt-out', () => {
  assert.equal(DEFAULT_LISTENER_PREFERENCES.seasonalEffects, true);
  assert.equal(parseListenerPreferences('{"reduceMotion":true}').seasonalEffects, true);
  assert.equal(parseListenerPreferences('{"seasonalEffects":false}').seasonalEffects, false);
  assert.equal(parseListenerPreferences('{"seasonalEffects":"false"}').seasonalEffects, true);
});
test('all supported locales include both seasonal settings strings', async () => {
  for (const locale of ['en-US','vi-VN','fr-FR','ja-JP','ru-RU','zh-CN','zh-TW']) {
    const messages = JSON.parse(await readFile(new URL('../lang/'+locale+'.json',import.meta.url),'utf8'));
    assert.ok(messages.listener_settings.seasonal_effects);
    assert.ok(messages.listener_settings.seasonal_effects_hint);
  }
});
