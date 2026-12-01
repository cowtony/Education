/* Display formatting only. Model and optimizer calculations keep full precision. */
(function(root) {
  const FRACTION_DIGITS = 6;
  const short = new Intl.NumberFormat('en-US', {useGrouping: false, notation: 'standard', maximumFractionDigits: FRACTION_DIGITS});
  const detailed = new Intl.NumberFormat('en-US', {useGrouping: false, notation: 'standard', maximumSignificantDigits: 15});
  function check(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('A teaching value must be a finite number');
  }
  function compact(value) {
    check(value);
    if (value === 0) return '0';
    const label = short.format(value);
    return Number(label) === 0 ? '\u22480' : label;
  }
  function precise(value) {
    check(value);
    return value === 0 ? '0' : detailed.format(value);
  }
  function relation(value) {
    const label = compact(value);
    return label === '\u22480' ? '\u2248 0' : '= ' + label;
  }
  const api = {compact, precise, relation, FRACTION_DIGITS};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasLessonNumber = api;
})(globalThis);
