import { afterAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../config';
import { TikTokSource } from './tiktokSource';

/**
 * TikTok koprusu ayri bir surec olarak baslar ve IPC ile yanit verir.
 * (Gercek TikTok baglantisi canli bir yayin gerektirdigi icin burada test edilmez.)
 */
describe('TikTok koprusu', () => {
  const src = new TikTokSource(loadConfig().bridgeEntry, () => false);
  afterAll(() => src.shutdown());

  it('ayri surecte baslar ve ping/pong yanitlar', async () => {
    expect(await src.ping()).toBe(true);
    expect(src.status().state).toBe('disconnected');
  }, 30_000);
});
