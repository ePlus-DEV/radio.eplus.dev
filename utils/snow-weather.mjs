/** Simulated controls, independent of geolocation and actual weather. */
export const DEFAULT_SNOW_WEATHER = Object.freeze({ snowWind: 0, snowSpeed: 1, snowTemperature: 2 });
export const SNOW_WEATHER_RANGES = Object.freeze({
  snowWind: Object.freeze({ min: -60, max: 60, step: 5 }),
  snowSpeed: Object.freeze({ min: .5, max: 2, step: .1 }),
  snowTemperature: Object.freeze({ min: -10, max: 15, step: 1 }),
});
export function normalizeSnowWeather(raw = {}) {
  return Object.fromEntries(Object.entries(DEFAULT_SNOW_WEATHER).map(([key, fallback]) => {
    const value = raw?.[key];
    const { min, max, step } = SNOW_WEATHER_RANGES[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) return [key, fallback];
    const clamped = Math.max(min, Math.min(max, value));
    return [key, Number((Math.round((clamped - min) / step) * step + min).toFixed(2))];
  }));
}
export const snowMeltMultiplier = temperature => Math.max(0, temperature / 2);
