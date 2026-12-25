import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/state/settings';
import { partySocketUrl } from './client';

const native = vi.hoisted(() => ({ value: false }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native.value } }));

const query = new URLSearchParams({ room: 'ABC234' });
const setPage = (url: string) => (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(url);

beforeEach(() => {
  native.value = false;
  setPage('http://localhost:5173/listen-together');
});
afterEach(() => useSettingsStore.setState({ serverUrl: '' }));

describe('partySocketUrl', () => {
  it('uses the page host by default', () => {
    expect(partySocketUrl(query)).toBe('ws://localhost:5173/api/party/ws?room=ABC234');
    setPage('https://rem.example/listen-together');
    expect(partySocketUrl(query)).toBe('wss://rem.example/api/party/ws?room=ABC234');
  });

  it.each([
    ['http://192.168.1.5:3001', 'ws://192.168.1.5:3001/api/party/ws?room=ABC234'],
    ['http://192.168.1.5:3001/', 'ws://192.168.1.5:3001/api/party/ws?room=ABC234'],
    ['https://rem.example/api', 'wss://rem.example/api/party/ws?room=ABC234'],
    ['https://rem.example/api/', 'wss://rem.example/api/party/ws?room=ABC234'],
  ])('has one /api for the custom server %s', (serverUrl, expected) => {
    useSettingsStore.setState({ serverUrl });
    expect(partySocketUrl(query)).toBe(expected);
  });

  it('has one /api for the hosted site and the Android app', () => {
    const cloud = 'wss://rem-server-nwib.onrender.com/api/party/ws?room=ABC234';
    setPage('https://rem-mocha.vercel.app/listen-together');
    expect(partySocketUrl(query)).toBe(cloud);
    setPage('http://localhost/');
    native.value = true;
    expect(partySocketUrl(query)).toBe(cloud);
  });
});
