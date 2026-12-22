// /pro — Pro activation page (Gumroad license → http-only cookie via /api/verify-license).
// Uses the shared createPro helper; no analytics script is loaded (CSS X-Ray keeps the site tracking-free).
import { SITE, UI } from '../content.mjs';
import { createPro } from '../../../_shared/redesign-v2/client-v2.js';

const lang: 'en' | 'ko' = document.documentElement.lang === 'ko' ? 'ko' : 'en';
const ui: any = UI[lang];
const p = ui.pro;
const m = ui.modal;

function boot(): void {
  const pro = createPro({ ui, site: SITE });
  const badge = document.getElementById('proBadge');
  const panel = document.getElementById('proPanel');
  const msg = document.getElementById('proMsg') as HTMLElement | null;
  const btn = document.getElementById('proGo') as HTMLButtonElement | null;
  const input = document.getElementById('proKey') as HTMLInputElement | null;

  function paintActive(): void {
    if (badge) badge.dataset.on = '1';
    if (!panel) return;
    panel.innerHTML = `
      <h2>${p.activeHead}</h2>
      <p>${p.activeBody}</p>
      <p class="key-msg is-ok" id="proActiveEmail"></p>
      <button type="button" class="btn btn-secondary" id="proOff">${p.deactivate}</button>`;
    const email = document.getElementById('proActiveEmail');
    if (email) email.textContent = pro.state.email || '';
    const off = document.getElementById('proOff');
    if (off) {
      off.addEventListener('click', async () => {
        (off as HTMLButtonElement).disabled = true;
        await pro.deactivate();
        location.reload();
      });
    }
  }

  async function go(): Promise<void> {
    if (!msg || !btn || !input) return;
    msg.textContent = m.activating;
    msg.className = 'key-msg is-info';
    btn.disabled = true;
    const res = await pro.activate(input.value);
    btn.disabled = false;
    if (res.ok) {
      paintActive();
      return;
    }
    msg.textContent = res.error === 'empty' ? m.empty : res.error === 'offline' ? m.offline : m.bad;
    msg.className = 'key-msg is-bad';
    input.focus();
  }

  if (btn) btn.addEventListener('click', () => void go());
  if (input)
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') void go();
    });

  (window as any).__cssxrayPro = { pro, go };
  pro.refresh().then(() => {
    if (pro.state.active) paintActive();
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
