import type { CSSProperties, ReactNode } from 'react';
import { Chevron } from '@/components/ui/Chevron';
import type { AnyKey } from './landingTexts';
import type { Language } from '@/i18n/language';
import logoUrl from './assets/logo-stepup.svg';

/**
 * What the phone shows on each of the ten steps (docs/LANDING.md §3).
 * Steps 1–6 copy iOS/Safari's own sheets with generic data; 7–10 are the
 * app with Vicent's sample month. Nothing here is real user data.
 */

type T = (key: AnyKey) => string;

const IC = {
  siri: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M6 14c3-4 9-4 12 0',
  tr: 'M4 5h8 M8 3v2 M6 5c0 4 3 7 6 8 M10 5c0 3-2 6-5 8 M14 21l4-10l4 10 M15.5 18h5',
  share: 'M12 15V3 M8 7l4-4l4 4 M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1',
  star: 'M12 3l2.7 5.6l6.1.9l-4.4 4.3l1 6.1L12 17l-5.4 2.9l1-6.1L3.2 9.5l6.1-.9z',
  book: 'M3 5h7a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H3z M21 5h-7a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h7z',
  find: 'M4 3h10l4 4v3 M4 3v18h7 M16 17m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M21 21l-2-2',
  zoom: 'M10 10m-6 0a6 6 0 1 0 12 0a6 6 0 1 0 -12 0 M20 20l-5.5-5.5 M10 7v6 M7 10h6',
  copy: 'M9 9h10v12H9z M5 15V3h10',
  bm: 'M6 3h12v18l-6-4l-6 4z',
  glasses: 'M2 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M14 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M10 14h4',
  down: 'M5 9l7 7l7-7',
  up: 'M5 15l7-7l7 7',
  note: 'M4 4h16v16H4z M8 14l3-4l2 3l3-5',
  add: 'M4 4h16v16H4z M12 8v8 M8 12h8',
  air: 'M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M7 12a5 5 0 0 1 10 0 M4 12a8 8 0 0 1 16 0',
  msg: 'M4 5h16v11H9l-5 4z',
  mail: 'M3 6h18v12H3z M3 7l9 6l9-6',
  notes: 'M7 8h10 M7 12h10 M7 16h6',
};

function Icon({ d, size, stroke = 'currentColor', width = 1.9 }: { d: string; size: number; stroke?: string; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }} aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** The pulsing amber ring on whatever the step says to tap. */
function Ring({ inset, radius }: { inset: string | number; radius: number }) {
  return <span className="lnd-ring" style={{ inset, borderRadius: radius }} />;
}

function Logo({ size, radius, style }: { size: number; radius: number; style?: CSSProperties }) {
  return <img alt="" src={logoUrl} width={size} height={size} style={{ width: size, height: size, borderRadius: radius, display: 'block', ...style }} />;
}

/** "$ 2.348.600" in Spanish, "$ 2,348,600" in English. */
export function money(n: number, language: Language): string {
  return '$ ' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, language === 'en' ? ',' : '.');
}

const seg: CSSProperties = { height: 32, display: 'grid', placeItems: 'center', fontWeight: 600, fontSize: 12.5 };
const segOn: CSSProperties = { ...seg, borderRadius: 9, background: '#2B323E' };
const segOff: CSSProperties = { ...seg, color: '#7C8595' };
const field: CSSProperties = {
  height: 40, borderRadius: 12, background: '#151922', border: '1px solid #2B323E', boxSizing: 'border-box',
  display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px', fontSize: 13, color: '#7C8595',
};

/** The login (2026-12-10): the cover with fifteen days, then the email and Continuar. */
const COVER = [38, 22, 54, 30, 64, 18, 46, 72, 26, 58, 34, 80, 42, 24, 50];
function SignIn({ t, highlight }: { t: T; highlight: boolean }) {
  return (
    <div className="lnd-abs" style={{ background: '#0B0D12', padding: '62px 20px 0', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <Logo size={44} radius={12} />
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 5, height: 70, marginTop: 16 }}>
        {COVER.map((h, i) => <span key={i} style={{ width: 8, height: h * 0.85, borderRadius: 4, background: i === 9 ? '#FFB340' : i < 9 ? '#F4F6FA' : '#2B323E' }} />)}
      </div>
      <div style={{ fontSize: 14, fontWeight: 600, marginTop: 14 }}>{t('landing.p.cover')}</div>
      <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-.035em', marginTop: 22, textAlign: 'center' }}>{t('landing.p.hello')}</div>
      <div style={{ fontSize: 12.5, color: '#A3ABBA', marginTop: 4 }}>{t('landing.p.helloSub')}</div>
      <div style={{ ...field, alignSelf: 'stretch', marginTop: 18 }}><Icon size={15} stroke="#7C8595" width={1.8} d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 7l9 6l9-6" />{t('landing.p.emailPh')}</div>
      <div style={{
        position: 'relative', alignSelf: 'stretch', marginTop: 12, height: 44, borderRadius: 22, fontWeight: 600, fontSize: 15, display: 'grid', placeItems: 'center',
        background: highlight ? '#6B8AFF' : '#1D222C', color: highlight ? '#0B0D12' : '#4A5263',
      }}>
        {t('landing.p.signIn')}
        {highlight && <Ring inset={-4} radius={26} />}
      </div>
      <div style={{ flex: 1 }} />
      <div style={{ textAlign: 'center', fontSize: 10.5, color: '#7C8595', marginBottom: 26, lineHeight: 1.45 }}>
        <span style={{ display: 'block' }}>{t('landing.p.foot1')}</span>
        <span style={{ display: 'block' }}>{t('landing.p.foot2')}</span>
      </div>
    </div>
  );
}

const pill: CSSProperties = { width: 44, height: 44, borderRadius: 22, background: 'rgba(52,54,62,.95)', display: 'grid', placeItems: 'center', flex: 'none' };

/** Safari's bottom bar: back, the address pill with the ≡ menu, tabs. */
function SafariBar({ ringPill, ringMenu }: { ringPill: boolean; ringMenu: boolean }) {
  return (
    <div style={{ position: 'absolute', left: 10, right: 10, bottom: 14, display: 'flex', gap: 8, zIndex: 4 }}>
      <span style={pill}><Icon size={18} stroke="#A3ABBA" width={2.2} d="M15 5l-7 7l7 7" /></span>
      <span style={{ position: 'relative', flex: 1, height: 44, borderRadius: 22, background: 'rgba(52,54,62,.95)', display: 'flex', alignItems: 'center', padding: '0 10px', gap: 6, minWidth: 0 }}>
        <span style={{ position: 'relative', display: 'flex', flex: 'none' }}>
          <Icon size={20} stroke="#F4F6FA" width={2.2} d="M4 7h16M4 12h10M4 17h16" />
          {ringMenu && <Ring inset={-8} radius={14} />}
        </span>
        <span style={{ flex: 1, minWidth: 0, textAlign: 'center', fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>stepup-finance.com</span>
        <Icon size={17} stroke="#F4F6FA" width={2.2} d="M20 12a8 8 0 1 1-3-6.2 M20 4v5h-5" />
        {ringPill && <Ring inset={-4} radius={26} />}
      </span>
      <span style={pill}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#F4F6FA" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="8" y="8" width="12" height="12" rx="3" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg>
      </span>
    </div>
  );
}

function PageMenu({ t }: { t: T }) {
  const items: [AnyKey, string][] = [
    ['landing.p.siri', IC.siri], ['landing.p.translate', IC.tr], ['landing.p.share', IC.share],
    ['landing.p.addFavorites', IC.star], ['landing.p.addBookmark', IC.book], ['landing.p.find', IC.find], ['landing.p.zoom', IC.zoom],
  ];
  return (
    <div style={{ position: 'absolute', left: 46, bottom: 66, width: 218, background: 'rgba(48,50,58,.97)', borderRadius: 22, padding: '6px 8px', zIndex: 8, boxShadow: '0 14px 40px rgba(0,0,0,.5)' }}>
      {items.map(([key, icon], i) => {
        const on = i === 2;
        return (
          <div key={key} style={{
            position: 'relative', display: 'flex', alignItems: 'center', gap: 10, height: 36, padding: '0 6px', borderRadius: 10, fontSize: 13,
            borderTop: i === 2 || i === 5 ? '1px solid #4A4D56' : 'none', background: on ? 'rgba(107,138,255,.22)' : 'transparent', fontWeight: on ? 600 : 500,
          }}>
            <Icon size={16} d={icon} /><span style={{ flex: 1 }}>{t(key)}</span>
            {on && <Ring inset={0} radius={10} />}
          </div>
        );
      })}
    </div>
  );
}

const sep: CSSProperties = { height: 1, background: '#3A3D46', margin: '10px 0' };
const grid4: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 4, textAlign: 'center' };
const under: CSSProperties = { fontSize: 10.5, marginTop: 4, color: '#E4E8F5', lineHeight: 1.2 };

/** The share sheet: compact on step 3, expanded with its list on step 4. */
function ShareSheet({ t, expanded }: { t: T; expanded: boolean }) {
  const contacts: [string, string][] = [['Maricela', '#8A5A44'], ['Anfe', '#44668A'], [t('landing.p.family'), '#8A4468'], [t('landing.p.work'), '#5A8A44']];
  const apps: [string, string, string][] = [['AirDrop', '#0A84FF', IC.air], [t('landing.p.messages'), '#34C759', IC.msg], ['Mail', '#0A84FF', IC.mail], [t('landing.p.notes'), '#FFB800', IC.notes]];
  const acts: [string, string, boolean][] = [
    [t('landing.p.copy'), IC.copy, false], [t('landing.p.addFavorites'), IC.bm, false], [t('landing.p.addReading'), IC.glasses, false],
    [expanded ? t('landing.p.viewLess') : t('landing.p.viewMore'), expanded ? IC.up : IC.down, !expanded],
  ];
  const list: [AnyKey, string][] = [
    ['landing.p.addBookmark', IC.book], ['landing.p.addFavorites', IC.star], ['landing.p.quickNote', IC.note], ['landing.p.find', IC.find], ['landing.p.addHome', IC.add],
  ];
  return (
    <div style={{ position: 'absolute', left: 6, right: 6, bottom: 6, top: expanded ? 40 : 'auto', background: 'rgba(38,40,47,.98)', borderRadius: 30, padding: 14, boxSizing: 'border-box', zIndex: 8, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ width: 52, height: 52, borderRadius: 13, background: '#fff', display: 'grid', placeItems: 'center', flex: 'none' }}><Logo size={34} radius={5} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>Step up</span>
          <span style={{ display: 'block', fontSize: 12, color: '#A3ABBA' }}>stepup-finance.com</span>
          <span style={{ display: 'inline-block', marginTop: 5, height: 22, lineHeight: '22px', padding: '0 10px', borderRadius: 11, background: '#3A3D46', fontSize: 11.5 }}>{t('landing.p.options')} <Chevron dir="right" size={12} /></span>
        </span>
        {expanded && <span style={{ width: 30, height: 30, borderRadius: 15, background: '#3A3D46', display: 'grid', placeItems: 'center', fontSize: 13, alignSelf: 'flex-start' }}>✕</span>}
      </div>
      <div style={{ ...sep, margin: '12px 0 10px' }} />
      <div style={grid4}>
        {contacts.map(([n, bg]) => (
          <div key={n}>
            <span style={{ position: 'relative', display: 'inline-grid', placeItems: 'center', width: 48, height: 48, borderRadius: 24, background: bg, fontWeight: 600, fontSize: 17, color: '#fff' }}>
              {n.charAt(0)}
              <span style={{ position: 'absolute', right: -3, bottom: -1, width: 18, height: 18, borderRadius: 6, background: '#25D366', border: '2px solid #26282F' }} />
            </span>
            <div style={under}>{n}</div>
          </div>
        ))}
      </div>
      <div style={sep} />
      <div style={grid4}>
        {apps.map(([n, bg, icon]) => (
          <div key={n}>
            <span style={{ display: 'inline-grid', placeItems: 'center', width: 48, height: 48, borderRadius: 13, background: bg, color: '#fff' }}><Icon size={24} d={icon} /></span>
            <div style={under}>{n}</div>
          </div>
        ))}
      </div>
      <div style={sep} />
      <div style={grid4}>
        {acts.map(([n, icon, ring]) => (
          <div key={icon}>
            <span style={{ position: 'relative', display: 'inline-grid', placeItems: 'center', width: 48, height: 48, borderRadius: 24, background: '#3A3D46', color: '#F4F6FA' }}>
              <Icon size={22} d={icon} />
              {ring && <Ring inset={-4} radius={28} />}
            </span>
            <div style={under}>{n}</div>
          </div>
        ))}
      </div>
      {expanded && (
        <div style={{ marginTop: 12, background: '#3A3D46', borderRadius: 20, padding: '4px 10px' }}>
          {list.map(([key, icon], i) => {
            const on = i === list.length - 1;
            return (
              <div key={key} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 12, height: 40, borderTop: i ? '1px solid #4A4D56' : 'none', fontSize: 13.5, fontWeight: on ? 600 : 500 }}>
                <Icon size={18} width={1.8} d={icon} /><span style={{ flex: 1 }}>{t(key)}</span>
                {on && <Ring inset="1px -4px" radius={12} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const key: CSSProperties = { flex: 1, height: 34, borderRadius: 6, background: '#5A5A5E', display: 'grid', placeItems: 'center', fontSize: 17, color: '#fff' };

/** "Add to Home Screen": title bar, the name field, the web-app switch and the keyboard. */
function AddToHome({ t }: { t: T }) {
  const rows = ['qwertyuiop', 'asdfghjklñ'];
  return (
    <>
      <div className="lnd-abs" style={{ background: '#000', zIndex: 8 }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: 46, background: '#1C1C1E', borderRadius: '30px 30px 0 0', zIndex: 9, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', padding: 12 }}>
          <span style={{ width: 38, height: 38, borderRadius: 19, background: '#3A3A3C', display: 'grid', placeItems: 'center', fontSize: 14, flex: 'none' }}>✕</span>
          <span style={{ flex: 1, textAlign: 'center', fontWeight: 600, fontSize: 15 }}>{t('landing.p.addHome')}</span>
          <span style={{ position: 'relative', height: 38, padding: '0 16px', borderRadius: 19, background: '#3E8BFF', color: '#fff', fontWeight: 600, fontSize: 14, display: 'grid', placeItems: 'center', flex: 'none' }}>
            {t('landing.p.add')}<Ring inset={-4} radius={23} />
          </span>
        </div>
        <div style={{ height: 1, background: '#38383A' }} />
        <div style={{ background: '#2C2C2E', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px' }}>
          <Logo size={56} radius={13} style={{ flex: 'none' }} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 16, paddingBottom: 7, borderBottom: '1px solid #444' }}>
              Step up<span style={{ display: 'inline-block', width: 2, height: 16, background: '#3E8BFF', verticalAlign: -3, marginLeft: 1 }} />
            </span>
            <span style={{ display: 'block', fontSize: 13, color: '#8E8E93', paddingTop: 7 }}>https://stepup-finance.com/</span>
          </span>
        </div>
        <div style={{ height: 1, background: '#38383A', marginTop: 14 }} />
        <div style={{ background: '#2C2C2E', display: 'flex', alignItems: 'center', padding: '0 14px', height: 46, fontSize: 14.5 }}>
          <span style={{ flex: 1 }}>{t('landing.p.webApp')}</span>
          <span style={{ width: 46, height: 28, borderRadius: 14, background: '#30D158', position: 'relative' }}>
            <span style={{ position: 'absolute', right: 2, top: 2, width: 24, height: 24, borderRadius: 12, background: '#fff' }} />
          </span>
        </div>
        <div style={{ padding: '8px 14px', fontSize: 11.5, color: '#8E8E93', lineHeight: 1.4 }}>{t('landing.p.addHomeDesc')}</div>
        <div style={{ flex: 1 }} />
        <div style={{ background: '#2A2A2C', borderRadius: '18px 18px 0 0', padding: '8px 4px 6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-around', fontSize: 13, color: '#C7C7CC', padding: '4px 0 8px' }}><span>“up”</span><span>upon</span><span>UP!</span></div>
          {rows.map((r) => (
            <div key={r} style={{ display: 'flex', gap: 4, padding: '0 3px', marginBottom: 6, justifyContent: 'center' }}>
              {r.split('').map((k) => <span key={k} style={key}>{k}</span>)}
            </div>
          ))}
          <div style={{ display: 'flex', gap: 4, padding: '0 3px', marginBottom: 6, justifyContent: 'center' }}>
            <span style={{ ...key, flex: 1.5, background: '#3E3E41' }}>⇧</span>
            {'zxcvbnm'.split('').map((k) => <span key={k} style={key}>{k}</span>)}
            <span style={{ ...key, flex: 1.5, background: '#3E3E41' }}>⌫</span>
          </div>
          <div style={{ display: 'flex', gap: 4, padding: '0 3px 4px' }}>
            <span style={{ ...key, flex: 1.5, fontSize: 14 }}>123</span>
            <span style={{ ...key, flex: 5 }} />
            <span style={{ ...key, flex: 2, background: '#0A84FF', fontSize: 18 }}>✓</span>
          </div>
        </div>
      </div>
    </>
  );
}

function HomeScreen({ t }: { t: T }) {
  const apps: [string, string][] = [
    [t('landing.p.calendar'), '#FF453A'], [t('landing.p.photos'), '#FFD60A'], [t('landing.p.camera'), '#8E8E93'], [t('landing.p.maps'), '#30B0C7'],
    [t('landing.p.notes'), '#FFCC00'], [t('landing.p.clock'), '#1C1C1E'], [t('landing.p.weather'), '#0A84FF'], ['Step up', ''],
    [t('landing.p.music'), '#FF375F'], [t('landing.p.health'), '#FF2D55'], [t('landing.p.settings'), '#8E8E93'], [t('landing.p.messages'), '#34C759'],
  ];
  return (
    <div className="lnd-abs" style={{ background: 'radial-gradient(420px 300px at 20% 12%, #8FB4E8, transparent 70%), radial-gradient(400px 360px at 90% 60%, #6E6A3C, transparent 70%), linear-gradient(#5E7FA6, #3E4A3A)' }}>
      <div style={{ padding: '70px 14px 0' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '20px 6px', justifyItems: 'center' }}>
          {apps.map(([n, bg]) => (
            <div key={n} style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, width: 64 }}>
              <span style={{ width: 56, height: 56, borderRadius: 14, background: bg || '#0B0D12', display: 'block', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,.25)' }}>
                {!bg && <Logo size={56} radius={0} />}
              </span>
              <span style={{ fontSize: 10.5, color: '#fff', textShadow: '0 1px 3px rgba(0,0,0,.5)', whiteSpace: 'nowrap' }}>{n}</span>
              {!bg && <span className="lnd-ring" style={{ top: -6, left: -2, width: 68, height: 68, borderRadius: 19, boxSizing: 'border-box' }} />}
            </div>
          ))}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 104, display: 'flex', justifyContent: 'center' }}>
        <span style={{ height: 30, padding: '0 18px', borderRadius: 15, background: 'rgba(0,0,0,.28)', fontSize: 12.5, color: '#fff', display: 'flex', alignItems: 'center' }}>⌕ {t('landing.p.search')}</span>
      </div>
      <div style={{ position: 'absolute', left: 12, right: 12, bottom: 14, height: 76, borderRadius: 30, background: 'rgba(255,255,255,.22)', display: 'flex', justifyContent: 'space-around', alignItems: 'center' }}>
        {['#34C759', '#0A84FF', '#30D158', '#FF375F'].map((c) => <span key={c} style={{ width: 52, height: 52, borderRadius: 13, background: c }} />)}
      </div>
    </div>
  );
}

const cell: CSSProperties = { background: '#151922', padding: '11px 13px' };
const cellLabel: CSSProperties = { fontSize: 11, color: '#A3ABBA' };
const cellValue: CSSProperties = { fontSize: 14, fontWeight: 600 };

function AppHome({ t, language }: { t: T; language: Language }) {
  const m = (n: number) => money(n, language);
  const due: [string, string, string, number, string, string][] = [
    ['Netflix', 'N', t('landing.p.netflixWhen'), 29900, 'rgba(0,200,227,.16)', '#00C8E3'],
    [t('landing.p.gym'), 'G', t('landing.p.gymWhen'), 120000, 'rgba(0,204,198,.16)', '#00CCC6'],
    [t('landing.p.moto'), 'S', t('landing.p.motoWhen'), 389000, 'rgba(197,179,55,.16)', '#C5B337'],
  ];
  return (
    <div className="lnd-abs" style={{ padding: '56px 18px 0', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 40 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 600, fontSize: 15 }}><Logo size={22} radius={6} />Step up</span>
        <span style={{ fontSize: 12, fontWeight: 600, padding: '6px 12px', borderRadius: 15, background: '#151922', border: '1px solid #232936' }}><Chevron dir="left" size={12} /> {t('landing.p.monthYear')} <Chevron dir="right" size={12} /></span>
      </div>
      {/* Tarjeta (look A, 2026-12-10): "Puedes gastar hoy" on top, the period's days under it. */}
      <div style={{ marginTop: 10, borderRadius: 20, padding: '14px 16px', background: '#4A5BD8', color: '#fff' }}>
        <div style={{ fontSize: 12, opacity: 0.85 }}>{t('landing.p.canSpend')}</div>
        <div className="lnd-num" style={{ fontSize: 34, fontWeight: 600, letterSpacing: '-.035em', marginTop: 2 }}>{m(84300)}</div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 30, marginTop: 8 }}>
          {[12, 20, 8, 26, 14, 18, 30, 6, 6, 6, 6, 6, 6, 6, 6].map((h, i) => <span key={i} style={{ flex: 1, height: h, borderRadius: 3, background: i === 6 ? '#FFB340' : i < 6 ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.3)' }} />)}
        </div>
      </div>
      <div style={{ padding: '14px 2px 12px' }}>
        <div style={{ fontSize: 12, color: '#A3ABBA' }}>{t('landing.p.hi')}</div>
        <div className="lnd-num" style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-.03em', marginTop: 2 }}>{m(2348600)}</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, background: '#232936', borderRadius: 18, overflow: 'hidden', border: '1px solid #232936' }}>
        <div style={cell}><div style={cellLabel}>{t('landing.p.received')}</div><div style={{ ...cellValue, color: '#3DD16B' }}>{m(6100000)}</div></div>
        <div style={cell}><div style={cellLabel}>{t('landing.p.toReceive')}</div><div style={{ ...cellValue, color: '#A3ABBA' }}>{m(850000)}</div></div>
        <div style={cell}><div style={cellLabel}>{t('landing.p.paid')}</div><div style={cellValue}>{m(3212400)}</div></div>
        <div style={cell}><div style={cellLabel}>{t('landing.p.toPay')}</div><div style={{ ...cellValue, color: '#FF7A70' }}>{m(538900)}</div></div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', margin: '18px 2px 8px' }}>
        <span style={{ fontWeight: 600, fontSize: 16 }}>{t('landing.p.due')}</span>
        <span style={{ fontSize: 12, color: '#6B8AFF', fontWeight: 600 }}>{t('landing.p.seeAll')}</span>
      </div>
      <div style={{ background: '#151922', border: '1px solid #232936', borderRadius: 18, overflow: 'hidden' }}>
        {due.map(([n, i, d, a, bg, c], idx) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderTop: idx ? '1px solid #232936' : 'none' }}>
            <span style={{ width: 22, height: 22, borderRadius: 11, border: '1.5px solid #3A4250', flex: 'none', boxSizing: 'border-box' }} />
            <span style={{ width: 32, height: 32, borderRadius: 10, background: bg, color: c, display: 'grid', placeItems: 'center', fontWeight: 600, fontSize: 13, flex: 'none' }}>{i}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>{n}</span>
              <span style={{ display: 'block', fontSize: 10.5, color: '#A3ABBA' }}>{d}</span>
            </span>
            <span className="lnd-num" style={{ fontWeight: 600, fontSize: 13 }}>{m(a)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const chip: CSSProperties = { height: 30, padding: '0 11px', borderRadius: 15, display: 'flex', alignItems: 'center', fontSize: 12, fontWeight: 600, boxSizing: 'border-box' };

/** Nuevo movimiento, compact (2026-12-10), over the phone's own number keyboard (never one of ours). */
function NewExpense({ t, language }: { t: T; language: Language }) {
  const keys: [string, string][] = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'], ['', ''], ['0', ''], ['⌫', '']];
  return (
    <>
      <div className="lnd-abs" style={{ background: '#0B0D12', opacity: 0.5 }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: 52, background: '#151922', borderRadius: '26px 26px 0 0', padding: '10px 18px 0', boxSizing: 'border-box', display: 'flex', flexDirection: 'column' }}>
        <div style={{ width: 36, height: 5, borderRadius: 3, background: '#3A4250', margin: '0 auto 10px' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ color: '#6B8AFF', fontSize: 15 }}>{t('landing.p.cancel')}</span>
          <span style={{ fontWeight: 600, fontSize: 15 }}>{t('landing.p.newExpense')}</span>
          <span style={{ width: 30 }} />
        </div>
        <div style={{ textAlign: 'center', padding: '18px 0 4px' }}>
          <span style={{ fontSize: 22, fontWeight: 600, color: '#7C8595', verticalAlign: 'top', marginRight: 4 }}>$</span>
          <span className="lnd-num" style={{ fontSize: 44, fontWeight: 600, letterSpacing: '-.03em' }}>{money(86500, language).slice(2)}</span>
        </div>
        <div style={{ textAlign: 'center', fontSize: 14 }}>{t('landing.p.concept')}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', background: '#0B0D12', borderRadius: 12, padding: 3, marginTop: 12 }}>
          <span style={segOn}>{t('landing.p.expense')}</span>
          <span style={segOff}>{t('landing.p.income')}</span>
          <span style={segOff}>{t('landing.p.saving')}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 10 }}>
          <span style={{ ...chip, border: '1px solid #F7945A', background: 'rgba(247,148,90,.16)' }}>{t('landing.p.food')}</span>
          <span style={{ ...chip, border: '1px solid #232936' }}>{t('landing.p.outings')}</span>
          <span style={{ ...chip, border: '1px dashed #2B323E', color: '#A3ABBA' }}>{t('landing.p.more')}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 8 }}>
          {(['landing.p.today', 'landing.p.debit', 'landing.p.split'] as const).map((k) => <span key={k} style={{ ...chip, height: 26, background: '#1D222C', color: '#A3ABBA' }}>{t(k)}</span>)}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <span style={{ width: 52, height: 44, borderRadius: 13, background: '#1D222C', color: '#A3ABBA', display: 'grid', placeItems: 'center', fontSize: 10, fontWeight: 600 }}>{t('landing.p.repeat')}</span>
          <span style={{ flex: 1, height: 44, borderRadius: 22, background: '#6B8AFF', color: '#0B0D12', fontWeight: 600, fontSize: 15, display: 'grid', placeItems: 'center' }}>{t('landing.p.saveExpense')}</span>
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 6, margin: '10px -12px 0', padding: '8px 6px 22px', background: '#2B2F38' }}>
          {keys.map(([k, l], i) => (
            <span key={i} style={{ height: 40, borderRadius: 6, background: k && k !== '⌫' ? '#5B5F68' : 'transparent', display: 'grid', placeItems: 'center', lineHeight: 1 }}>
              <span style={{ fontSize: 19 }}>{k}{l && <span style={{ display: 'block', fontSize: 8, letterSpacing: '.12em', textAlign: 'center', marginTop: 1 }}>{l}</span>}</span>
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

function Insights({ t, language }: { t: T; language: Language }) {
  const m = (n: number) => money(n, language);
  const cats: [AnyKey, number, number, string][] = [
    ['landing.p.rent', 1600000, 50, '#F889AD'], ['landing.p.groceries', 1020000, 32, '#F7945A'],
    ['landing.p.transport', 330000, 10, '#C5B337'], ['landing.p.outings', 262400, 8, '#A4BE50'],
  ];
  const bars = [46, 62, 55, 78, 66, 88];
  const periods: AnyKey[] = ['landing.p.payPeriod', 'landing.p.month', 'landing.p.quarter', 'landing.p.year'];
  return (
    <div className="lnd-abs" style={{ padding: '56px 18px 0', overflow: 'hidden' }}>
      <div style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-.025em', height: 44, display: 'flex', alignItems: 'center' }}>{t('landing.p.insights')}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', background: '#151922', borderRadius: 12, padding: 3, border: '1px solid #232936', marginTop: 4 }}>
        {periods.map((p, i) => (
          <span key={p} style={{ height: 30, display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 600, ...(i === 1 ? { borderRadius: 9, background: '#2B323E' } : { color: '#A3ABBA' }) }}>{t(p)}</span>
        ))}
      </div>
      <div style={{ padding: '18px 2px 10px' }}>
        <div style={{ fontSize: 12, color: '#A3ABBA' }}>{t('landing.p.balance')}</div>
        <div className="lnd-num" style={{ fontSize: 30, fontWeight: 600, letterSpacing: '-.03em', color: '#3DD16B' }}>+{m(2887600)}</div>
        <div style={{ display: 'flex', marginTop: 10, height: 8 }}><span style={{ flex: 1, background: '#3DD16B', borderRadius: 4 }} /></div>
        <div style={{ display: 'flex', marginTop: 5, height: 8 }}><span style={{ flex: 3212400, background: '#FF7A70', borderRadius: 4 }} /><span style={{ flex: 2887600 }} /></div>
      </div>
      <div style={{ background: '#151922', border: '1px solid #232936', borderRadius: 18, padding: '13px 14px' }}>
        <div style={{ fontWeight: 600, fontSize: 14 }}>{t('landing.p.byCategory')}</div>
        <div style={{ display: 'flex', gap: 3, height: 9, margin: '10px 0 4px' }}>
          {cats.map(([k, , f, c]) => <span key={k} style={{ flex: f, background: c, borderRadius: 5 }} />)}
        </div>
        {cats.map(([k, a, , c]) => (
          <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid #232936' }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: c, flex: 'none' }} />
            <span style={{ flex: 1, fontSize: 13 }}>{t(k)}</span>
            <span className="lnd-num" style={{ fontSize: 13, fontWeight: 600 }}>{m(a)}</span>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 7, height: 78, marginTop: 12, padding: '0 6px' }}>
        {bars.map((h, i) => <span key={i} style={{ flex: 1, height: `${h}%`, borderRadius: 6, background: i === bars.length - 1 ? '#6B8AFF' : '#2B323E' }} />)}
      </div>
    </div>
  );
}

/** The phone for step `step` (0-based): frame, status bar and that step's screen. */
export function Phone({ step, t, language }: { step: number; t: T; language: Language }) {
  let screen: ReactNode;
  if (step <= 3) {
    // Safari on the sign-in page, with whatever sheet the step opens.
    screen = (
      <>
        <SignIn t={t} highlight={false} />
        {step >= 1 && <div className="lnd-abs" style={{ background: 'rgba(0,0,0,.5)', zIndex: 5 }} />}
        {step <= 1 && <SafariBar ringPill={step === 0} ringMenu={step === 1} />}
        {step === 1 && <PageMenu t={t} />}
        {step >= 2 && <ShareSheet t={t} expanded={step === 3} />}
      </>
    );
  } else if (step === 4) screen = <AddToHome t={t} />;
  else if (step === 5) screen = <HomeScreen t={t} />;
  else if (step === 6) screen = <SignIn t={t} highlight />;
  else if (step === 7) screen = <AppHome t={t} language={language} />;
  else if (step === 8) screen = <NewExpense t={t} language={language} />;
  else screen = <Insights t={t} language={language} />;

  return (
    <div className="lnd-phone" aria-hidden>
      <div className="lnd-screen">
        {screen}
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 46, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 26px 0', zIndex: 30, fontWeight: 600, fontSize: 14, pointerEvents: 'none' }}>
          <span>9:41</span>
          <span style={{ width: 104, height: 30, borderRadius: 18, background: '#000', position: 'absolute', left: '50%', top: 9, transform: 'translateX(-50%)' }} />
          <span style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <span style={{ width: 16, height: 9, borderRadius: 2, background: '#F4F6FA' }} />
            <span style={{ width: 22, height: 10, borderRadius: 3, border: '1.5px solid #F4F6FA', padding: 1, display: 'flex', boxSizing: 'content-box' }}><span style={{ flex: 1, background: '#F4F6FA', borderRadius: 1 }} /></span>
          </span>
        </div>
        <div style={{ position: 'absolute', bottom: 5, left: '50%', transform: 'translateX(-50%)', width: 120, height: 4, borderRadius: 2, background: 'rgba(255,255,255,.55)', zIndex: 40, pointerEvents: 'none' }} />
      </div>
    </div>
  );
}
