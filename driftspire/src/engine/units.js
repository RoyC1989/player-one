// Energy is stored in joules everywhere; these helpers keep the scale readable.
export const MJ = 1e6;
export const GJ = 1e9;
export const TJ = 1e12;
export const PJ = 1e15;
export const EJ = 1e18;
export const ZJ = 1e21;

const ENERGY_UNITS = [
  ['ZJ', ZJ],
  ['EJ', EJ],
  ['PJ', PJ],
  ['TJ', TJ],
  ['GJ', GJ],
  ['MJ', MJ],
];

function threeDigits(value) {
  if (value >= 100) return value.toFixed(0);
  if (value >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

export function formatEnergy(joules) {
  const sign = joules < 0 ? '-' : '';
  const abs = Math.abs(joules);
  for (const [unit, size] of ENERGY_UNITS) {
    if (abs >= size) return `${sign}${threeDigits(abs / size)} ${unit}`;
  }
  return `${sign}${Math.round(abs)} J`;
}

export function formatNumber(value, decimals = 0) {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatCompact(value) {
  if (value >= 1e6) return `${threeDigits(value / 1e6)}M`;
  if (value >= 1e4) return `${threeDigits(value / 1e3)}k`;
  return formatNumber(Math.floor(value));
}
