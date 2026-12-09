import { MockPhotoDisk } from './storage.js';

describe('MockPhotoDisk', () => {
  it('discards the bytes and gives each key a stable placeholder url', async () => {
    const disk = new MockPhotoDisk();
    await disk.put('u1/day-1.jpg', Buffer.alloc(1024, 1));
    expect((await disk.stat('u1/day-1.jpg')).size).toBe(0);
    expect(disk.url('u1/day-1.jpg')).toBe('https://picsum.photos/seed/u1day1jpg/800/1000');
    await disk.delete('u1/day-1.jpg');
    expect(await disk.exists('u1/day-1.jpg')).toBe(false);
  });
});
