export const NOW = new Date('2026-12-16T10:30:00+09:00');

export const booking = (over = {}) => ({
  space: 'A-07', date: '2026-12-17', start: 9, end: 18, name: '김하나', plate: '12가 3456', ...over,
});
