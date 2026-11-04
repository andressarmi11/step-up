import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const transcribe = vi.fn();
let clip: Blob | null = new Blob(['x']);
let recordError: unknown = null;
vi.mock('@/data/supabase/client', () => ({ isSupabaseConfigured: () => true }));
vi.mock('@/features/savings/assistant/llmClient', () => ({ accessToken: async () => 'tok' }));
vi.mock('./transcribe', () => ({ transcribe: (...a: unknown[]) => transcribe(...a) }));
vi.mock('./recordVoice', () => ({
  canRecord: () => true,
  recordVoice: () => ({ stop: vi.fn(), done: recordError ? Promise.reject(recordError) : Promise.resolve(clip) }),
}));

const { listen, hasDictation, usesRecorder } = await import('./speech');

function run() {
  return new Promise<{ text?: string; error?: string }>((resolve) => {
    const out: { text?: string; error?: string } = {};
    listen({ onText: (t) => { out.text = t; }, onError: (m) => { out.error = m; }, onEnd: () => resolve(out) });
  });
}

describe('dictado v2: record and transcribe on the iPhone home-screen app', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { standalone: true });
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    clip = new Blob(['x']);
    recordError = null;
    transcribe.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('records even without Web Speech, and the transcript arrives as final text', async () => {
    expect(hasDictation()).toBe(true);
    expect(usesRecorder()).toBe(true);
    transcribe.mockResolvedValue({ text: 'gasté 20 mil en almuerzo' });
    expect(await run()).toEqual({ text: 'gasté 20 mil en almuerzo' });
  });

  it('says why when it fails: quota, nothing said, no permission', async () => {
    transcribe.mockResolvedValue({ limit: 'user' });
    expect((await run()).error).toMatch(/dictados|dictations/);
    clip = null;
    expect((await run()).error).toMatch(/nada|nothing/);
    recordError = { name: 'NotAllowedError' };
    expect((await run()).error).toMatch(/Permitir|Allow/);
  });

  it('a normal browser tab with Web Speech keeps using it', () => {
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('window', { webkitSpeechRecognition: class {} });
    expect(usesRecorder()).toBe(false);
  });
});
