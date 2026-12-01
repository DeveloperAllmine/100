import { addDays, localDate, summarize } from './challenge.js';

describe('challenge', () => {
  it('takes the calendar day from the time zone', () => {
    const now = new Date('2026-12-01T22:30:00Z');
    expect(localDate(now, 'Europe/Istanbul')).toBe('2026-12-02');
    expect(localDate(now, 'America/New_York')).toBe('2026-12-01');
    expect(() => localDate(now, 'Not/AZone')).toThrow(RangeError);
  });

  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('counts the streak up to today, or yesterday when today is still open', () => {
    const days = ['2026-12-01', '2026-12-03', '2026-12-04'];
    expect(summarize('2026-12-01', '2026-12-04', days)).toMatchObject({ dayNumber: 4, completed: 3, streak: 2, uploadedToday: true });
    expect(summarize('2026-12-01', '2026-12-05', days)).toMatchObject({ dayNumber: 5, streak: 2, uploadedToday: false });
    expect(summarize('2026-12-01', '2026-12-06', days)).toMatchObject({ streak: 0 });
  });

  it('finishes after day 100', () => {
    expect(summarize('2026-12-01', addDays('2026-12-01', 99), [])).toMatchObject({ dayNumber: 100, finished: false });
    expect(summarize('2026-12-01', addDays('2026-12-01', 100), [])).toMatchObject({ dayNumber: 100, finished: true });
  });
});
