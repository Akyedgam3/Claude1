import { describe, expect, it } from 'vitest';
import { parseWifiList, splitTerse } from '../src/main/waznos';

describe('Wazn OS wifi', () => {
  it('splits nmcli terse output with escaped colons', () => {
    expect(splitTerse('*:My\\:Net:80:WPA2')).toEqual(['*', 'My:Net', '80', 'WPA2']);
  });
  it('dedupes networks, active first then signal', () => {
    const list = parseWifiList([' :Shop:40:WPA2', ' :Home:90:WPA2', '*:Shop:35:WPA2', ' ::70:WPA2', ' :Open:60:'].join('\n'));
    expect(list.map((n) => n.ssid)).toEqual(['Shop', 'Home', 'Open']);
    expect(list[0]).toMatchObject({ active: true, secure: true });
    expect(list[2]?.secure).toBe(false);
  });
});
