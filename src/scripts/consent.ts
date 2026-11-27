// Consentimiento de cookies: NADA opcional (GA4, AdSense) se carga antes de que la persona acepte.
type Consent = { analytics: boolean; ads: boolean; ts: number };
const KEY = 'gp_consent_v1';
const cfg = JSON.parse(document.getElementById('gp-config')?.textContent || '{}') as {
  ga4?: string; adsEnabled?: boolean; adsClient?: string; autoAds?: boolean;
};
const hasOptional = !!cfg.ga4 || !!cfg.adsEnabled;

const read = (): Consent | null => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const write = (c: Consent) => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* almacenamiento bloqueado */ } };
const addScript = (src: string, attrs: Record<string, string> = {}) => {
  const s = document.createElement('script'); s.async = true; s.src = src;
  Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v));
  document.head.appendChild(s); return s;
};

function loadAnalytics() {
  if (!cfg.ga4 || !/^G-[A-Z0-9]+$/.test(cfg.ga4)) return;
  const w = window as any; w.dataLayer = w.dataLayer || [];
  w.gtag = function () { w.dataLayer.push(arguments); };
  w.gtag('js', new Date()); w.gtag('config', cfg.ga4, { anonymize_ip: true });
  addScript(`https://www.googletagmanager.com/gtag/js?id=${cfg.ga4}`);
}
function loadAds() {
  if (!cfg.adsEnabled || !cfg.adsClient || !/^ca-pub-\d+$/.test(cfg.adsClient)) return;
  const w = window as any; w.adsbygoogle = w.adsbygoogle || [];
  const s = addScript(`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${cfg.adsClient}`, { crossorigin: 'anonymous' });
  s.onload = () => document.querySelectorAll('ins.adsbygoogle').forEach(() => { try { w.adsbygoogle.push({}); } catch { /* ya inicializado */ } });
  if (cfg.autoAds) w.adsbygoogle.push({ google_ad_client: cfg.adsClient, enable_page_level_ads: true });
}
function apply(c: Consent) { if (c.analytics) loadAnalytics(); if (c.ads) loadAds(); }

const banner = document.getElementById('cookie-banner');
const panel = document.getElementById('cookie-panel') as HTMLElement | null;
const show = () => banner?.classList.remove('hidden');
const hide = () => banner?.classList.add('hidden');
const save = (analytics: boolean, ads: boolean) => { const c = { analytics, ads, ts: Date.now() }; write(c); hide(); apply(c); };

const saved = read();
if (saved) apply(saved); else if (hasOptional) show();

document.getElementById('cookie-accept')?.addEventListener('click', () => save(true, true));
document.getElementById('cookie-reject')?.addEventListener('click', () => save(false, false));
document.getElementById('cookie-config')?.addEventListener('click', () => panel?.classList.toggle('hidden'));
document.getElementById('cookie-save')?.addEventListener('click', () => {
  save((document.getElementById('c-analytics') as HTMLInputElement).checked, (document.getElementById('c-ads') as HTMLInputElement).checked);
});
document.querySelectorAll('[data-cookie-prefs]').forEach((el) => el.addEventListener('click', (e) => {
  e.preventDefault(); show(); panel?.classList.remove('hidden');
  const c = read(); (document.getElementById('c-analytics') as HTMLInputElement).checked = !!c?.analytics; (document.getElementById('c-ads') as HTMLInputElement).checked = !!c?.ads;
}));
