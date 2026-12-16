// Smooth time: pure helpers that turn the game's whole hours into continuous motion.
// No DOM here, so the tests can check them.

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// The share of the next hour that has passed since the last tick: the clock's carry plus the
// time since it was last counted. Never a whole hour, so the view never runs ahead of a tick.
export function hourFraction(carry, secondsSince, hoursPerSecond) {
  return Math.min(0.999, Math.max(0, carry + secondsSince * hoursPerSecond));
}

// The sky at a moment of the day (hours, may have a fraction). The sun rises at 06:00, is
// highest at 12:00 and sets at 18:00. elevation: -1 (midnight) to 1 (noon); daylight: 0 to 1;
// twilight: 1 when the sun is on the horizon, fading to 0 well above or below it;
// arc: 0 at sunrise to 1 at sunset (the sun's place across the sky).
export function skyAt(hour) {
  const h = ((hour % 24) + 24) % 24;
  const elevation = Math.sin(((h - 6) / 12) * Math.PI);
  return {
    elevation,
    daylight: clamp01(0.5 + 0.8 * elevation),
    twilight: clamp01(1 - Math.abs(elevation) / 0.3),
    arc: (h - 6) / 12,
  };
}

// A number on its way from one tick's value to the next: t is the share of the glide done.
export function glideValue(from, to, t) {
  return from + (to - from) * clamp01(t);
}

// How far along a trip is, counting the part of the current hour already flown.
export function tripProgress(hoursLeft, totalHours, fraction, hoursPerTick = 1) {
  if (!totalHours) return 0;
  return clamp01(1 - (hoursLeft - fraction * hoursPerTick) / totalHours);
}
