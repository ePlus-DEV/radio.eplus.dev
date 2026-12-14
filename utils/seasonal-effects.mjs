/** Browser-local calendar; no geolocation or network dependencies. */
export function isWinterSeason(date = new Date()) {
  const month = date.getMonth();
  return month === 11 || month === 0 || month === 1;
}

export function shouldShowWinter({ date = new Date(), enabled = true, reduceMotion = false, systemReduceMotion = false } = {}) {
  return Boolean(enabled && !reduceMotion && !systemReduceMotion && isWinterSeason(date));
}

export function millisecondsUntilNextDay(date = new Date()) {
  const midnight = new Date(date);
  midnight.setHours(24, 0, 0, 0);
  return Math.max(1, midnight.getTime() - date.getTime());
}
