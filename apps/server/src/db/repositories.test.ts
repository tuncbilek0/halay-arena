import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_COMMANDS, DEFAULT_GIFT_RULES } from '@halay/shared';
import { Database } from './database';
import { Repositories } from './repositories';

describe('hediye kurali gocu (sonradan eklenen varsayilanlar)', () => {
  const dirs: string[] = [];
  const open = () => {
    const dir = dirs[0] ?? mkdtempSync(path.join(tmpdir(), 'halay-repo-'));
    if (!dirs.length) dirs.push(dir);
    const db = new Database(path.join(dir, 'r.db'));
    return { db, repos: new Repositories(db) };
  };
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('eski kurulum takı kuralini bir kez alir; kullanici silerse geri gelmez', () => {
    // Takı kurali olmadan tohumlanmis "eski" kurulum
    let { db, repos } = open();
    repos.giftRules.list();
    repos.giftRules.remove('rule-taki');
    db.db.prepare("DELETE FROM settings WHERE key = 'seeded:gift_rules:rule-taki'").run();
    db.close();

    ({ db, repos } = open());
    const ids = repos.giftRules.list().map((r) => r.id);
    expect(ids).toContain('rule-taki');
    expect(ids).toHaveLength(DEFAULT_GIFT_RULES.length);
    repos.giftRules.remove('rule-taki');
    db.close();

    ({ db, repos } = open());
    expect(repos.giftRules.list().map((r) => r.id)).not.toContain('rule-taki');
    db.close();
  });

  it('eski kurulum Ankara havasinin OYNA komutunu bir kez alir', () => {
    let { db, repos } = open();
    repos.commands.list();
    repos.commands.replaceAll(repos.commands.list().filter((c) => c.id !== 'cmd-oyna'));
    db.db.prepare("DELETE FROM settings WHERE key = 'seeded:commands:cmd-oyna'").run();
    db.close();

    ({ db, repos } = open());
    const list = repos.commands.list();
    expect(list.map((c) => c.id)).toContain('cmd-oyna');
    expect(list).toHaveLength(DEFAULT_COMMANDS.length);
    expect(list.find((c) => c.id === 'cmd-oyna')?.action).toBe('join');
    db.close();
  });

  it('karakter cinsiyeti tercihi kalicidir', () => {
    let { db, repos } = open();
    expect(repos.prefs.gender('u1')).toBeUndefined();
    repos.prefs.setGender('u1', 'f');
    repos.prefs.setGender('u2', 'm');
    db.close();
    ({ db, repos } = open());
    expect(repos.prefs.gender('u1')).toBe('f');
    expect(repos.prefs.gender('u2')).toBe('m');
    repos.prefs.setGender('u1', null);
    expect(repos.prefs.gender('u1')).toBeUndefined();
    db.close();
  });

  it('sarki vurus haritasi kaydedilir; verilmezse korunur, null ile silinir', () => {
    const { db, repos } = open();
    const t = { file: 'x.mp3', title: 'X', bpm: 95, offsetMs: 0 };
    repos.music.upsert(t);
    expect(repos.music.all().get('x.mp3')?.hasBeats).toBe(false);
    repos.music.upsert(t, [0.1, 0.73, 1.36]);
    expect(repos.music.all().get('x.mp3')?.hasBeats).toBe(true);
    expect(repos.music.beats('x.mp3')).toEqual([0.1, 0.73, 1.36]);
    repos.music.upsert({ ...t, bpm: 96 });
    expect(repos.music.beats('x.mp3')).toEqual([0.1, 0.73, 1.36]);
    expect(repos.music.all().get('x.mp3')?.bpm).toBe(96);
    repos.music.upsert(t, null);
    expect(repos.music.beats('x.mp3')).toBeNull();
    db.close();
  });
});
