/** Shared helpers that do not belong to a single check. */

export function formatBytes(n) {
  if (!Number.isFinite(n)) return String(n);
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = n;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export function errorMessage(error) {
  return error && typeof error === 'object' && 'message' in error ? String(error.message) : String(error);
}
