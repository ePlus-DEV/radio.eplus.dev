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
    for (const key of ['snow_title','snow_hint','snow_wind','snow_left','snow_right','snow_speed','snow_temperature','snow_temperature_hint','snow_reset','snow_plow','snow_plow_hint']) {
      assert.ok(messages.listener_settings[key]?.trim(), locale + ': ' + key);
    }
  }
});

test('numeric snow controls migrate, clamp, snap to steps and reject invalid types', () => {
  const legacy = parseListenerPreferences('{"seasonalEffects":false}');
  assert.equal(legacy.seasonalEffects, false);
  assert.equal(legacy.snowWind, 0);
  assert.equal(legacy.snowSpeed, 1);
  assert.equal(legacy.snowTemperature, 2);
  const limits = parseListenerPreferences({snowWind: -999, snowSpeed: 7, snowTemperature: 99});
  assert.equal(limits.snowWind, -60);
  assert.equal(limits.snowSpeed, 2);
  assert.equal(limits.snowTemperature, 15);
  const invalid = parseListenerPreferences({snowWind: '50', snowSpeed: NaN, snowTemperature: true});
  assert.equal(invalid.snowWind, 0);
  assert.equal(invalid.snowSpeed, 1);
  assert.equal(invalid.snowTemperature, 2);
  assert.equal(parseListenerPreferences({snowSpeed: 1.36}).snowSpeed, 1.4);
});

test('automatic snowplow defaults on and preserves explicit opt-out', () => {
  assert.equal(parseListenerPreferences('{}').snowPlow, true);
  assert.equal(parseListenerPreferences({snowPlow:false}).snowPlow, false);
  assert.equal(parseListenerPreferences({snowPlow:'false'}).snowPlow, true);
});
