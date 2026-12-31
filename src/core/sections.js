export const ALL_SECTIONS = ['host', 'profile', 'compatibility', 'live', 'filesystem', 'sessions'];

/**
 * @param {undefined|null|string|string[]} input
 * @returns {{sections: string[], unknown: string[]}}
 */
export function normalizeSections(input) {
  if (input === undefined || input === null) return { sections: [...ALL_SECTIONS], unknown: [] };
  const raw = Array.isArray(input) ? input : String(input).split(/[\s,]+/);
  const requested = raw.map((item) => String(item).trim().toLowerCase()).filter(Boolean);
  if (requested.length === 0) return { sections: [...ALL_SECTIONS], unknown: [] };
  const unknown = [...new Set(requested.filter((section) => !ALL_SECTIONS.includes(section)))];
  const sections = ALL_SECTIONS.filter((section) => requested.includes(section));
  return { sections, unknown };
}
