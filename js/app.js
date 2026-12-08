/* 楊梅高中校歌教學網 — 主程式 */
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const root = document.documentElement;
  const SONGS = window.SONGS;
  const I18N = window.I18N;
  const SFX = window.SFX;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- 安全的 localStorage ---------- */
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ---------- 3D 音樂廳事件匯流排（hall3d.js 監聽 ymhs:* 事件） ---------- */
  const bus = (type, detail) => { try { window.dispatchEvent(new CustomEvent('ymhs:' + type, { detail })); } catch (e) {} };

  /* ---------- 設定 ---------- */
  const DEFAULTS = { fullscreen: 'off', sound: 'on', device: 'auto', layout: 'auto', lang: 'zh', font: 'standard', theme: 'system' };
  const settings = Object.assign({}, DEFAULTS, store.get('ymhs-settings', {}), { fullscreen: 'off' });

  const t = (k, vars) => {
    let s = (I18N[settings.lang] && I18N[settings.lang][k]) || I18N.zh[k] || k;
    if (vars) Object.keys(vars).forEach(n => { s = s.replace('{' + n + '}', vars[n]); });
    return s;
  };
  const bi = (o, tag = 'span', cls = '') =>
    `<${tag}${cls ? ` class="${cls}"` : ''} data-zh="${esc(o.zh)}" data-en="${esc(o.en)}">${esc(o[settings.lang] || o.zh)}</${tag}>`;
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  function applyLang() {
    root.lang = settings.lang === 'en' ? 'en' : 'zh-Hant-TW';
    document.title = t('siteTitle');
    $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    $$('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
    $$('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); el.setAttribute('aria-label', t(el.dataset.i18nTitle)); });
    $$('[data-zh]').forEach(el => { el.textContent = el.dataset[settings.lang] || el.dataset.zh; });
    $$('img[data-alt-zh]').forEach(el => { el.alt = settings.lang === 'en' ? el.dataset.altEn : el.dataset.altZh; });
    renderStamps();
    players.forEach(p => p.refreshLabels());
  }

  function applyTheme() {
    root.dataset.theme = settings.theme;
    const dark = settings.theme === 'dark' || (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    $$('meta[name="theme-color"]').forEach(m => { m.content = dark ? '#2A1538' : '#9C65B9'; m.removeAttribute('media'); });
  }

  function applySettings(changed) {
    root.dataset.font = settings.font;
    root.dataset.device = settings.device;
    root.dataset.layout = settings.layout;
    applyTheme();
    SFX.setEnabled(settings.sound === 'on');
    if (!changed || changed === 'lang') applyLang();
    $$('.seg-switch').forEach(sw => {
      const v = settings[sw.dataset.setting];
      $$('button', sw).forEach(b => {
        const on = b.dataset.value === v;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
    const { fullscreen, ...persist } = settings;
    store.set('ymhs-settings', persist);
    bus('settings', Object.assign({}, settings));
  }

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  /* 全螢幕 */
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement; }
  function setFullscreen(on) {
    const el = document.documentElement;
    try {
      if (on && !fsElement()) {
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (!req) { toast(t('toastFsFail')); settings.fullscreen = 'off'; applySettings('fullscreen'); return; }
        const r = req.call(el); if (r && r.catch) r.catch(() => { settings.fullscreen = 'off'; applySettings('fullscreen'); });
      } else if (!on && fsElement()) {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      }
    } catch (e) { toast(t('toastFsFail')); }
  }
  ['fullscreenchange', 'webkitfullscreenchange'].forEach(ev => document.addEventListener(ev, () => {
    settings.fullscreen = fsElement() === document.documentElement ? 'on' : 'off';
    applySettings('fullscreen');
  }));

  /* 設定面板 */
  const panel = $('#settingsPanel'), scrim = $('#scrim');
  let lastFocus = null;
  function openSettings() {
    lastFocus = document.activeElement;
    panel.hidden = false; scrim.hidden = false;
    requestAnimationFrame(() => { panel.classList.add('is-open'); scrim.classList.add('is-open'); });
    SFX.play('open');
    setTimeout(() => $('#closeSettings').focus(), 50);
  }
  function closeSettings() {
    panel.classList.remove('is-open'); scrim.classList.remove('is-open');
    SFX.play('close');
    setTimeout(() => { panel.hidden = true; scrim.hidden = true; }, 280);
    if (lastFocus) lastFocus.focus();
  }
  $('#openSettings').addEventListener('click', openSettings);
  $('#closeSettings').addEventListener('click', closeSettings);
  scrim.addEventListener('click', closeSettings);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) closeSettings(); });

  $$('.seg-switch').forEach(sw => sw.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const key = sw.dataset.setting, val = b.dataset.value;
    if (settings[key] === val) return;
    settings[key] = val;
    if (key === 'fullscreen') setFullscreen(val === 'on');
    applySettings(key);
    SFX.play('toggle');
    if (key === 'device' || key === 'layout') window.dispatchEvent(new Event('resize'));
  }));
  $('#resetSettings').addEventListener('click', () => {
    Object.assign(settings, DEFAULTS);
    setFullscreen(false);
    applySettings();
    SFX.play('toggle');
    toast(t('toastReset'));
  });

  /* ---------- 提示訊息 ---------- */
  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg; el.classList.add('is-show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('is-show'), 2400);
  }

  /* ---------- 學習印章 ---------- */
  const STAMPS = [
    { id: 'anthem-listen', song: 'anthem', kind: 'stampListen', icon: '♪' },
    { id: 'anthem-score', song: 'anthem', kind: 'stampScore', icon: '𝄞' },
    { id: 'anthem-quiz', song: 'anthem', kind: 'stampQuiz', icon: '★' },
    { id: 'meigang-listen', song: 'meigang', kind: 'stampListen', icon: '♪' },
    { id: 'meigang-score', song: 'meigang', kind: 'stampScore', icon: '𝄞' },
    { id: 'meigang-quiz', song: 'meigang', kind: 'stampQuiz', icon: '★' }
  ];
  let progress = store.get('ymhs-progress', {});
  function renderStamps() {
    const box = $('#stamps'); if (!box) return;
    box.innerHTML = STAMPS.map(s => {
      const got = !!progress[s.id];
      const song = SONGS[s.song].title[settings.lang];
      return `<div class="stamp ${got ? 'is-got' : ''} stamp-${s.song}" title="${esc(song)}・${esc(t(s.kind))}">
        <span class="stamp-ico" aria-hidden="true">${s.icon}</span>
        <span class="stamp-txt">${esc(t(s.kind))}</span>
        <span class="stamp-song">${esc(s.song === 'anthem' ? (settings.lang === 'en' ? 'Anthem' : '校歌') : (settings.lang === 'en' ? 'Meigang' : '梅岡'))}</span>
        <span class="sr-only">${got ? '✓' : ''}</span>
      </div>`;
    }).join('');
  }
  function award(id) {
    if (progress[id]) return;
    progress[id] = Date.now();
    store.set('ymhs-progress', progress);
    renderStamps();
    const s = STAMPS.find(x => x.id === id);
    SFX.play('stamp');
    toast(t('toastStamp') + SONGS[s.song].title[settings.lang] + '・' + t(s.kind));
    const el = $$('.stamp')[STAMPS.indexOf(s)];
    if (el) { el.classList.add('just-got'); setTimeout(() => el.classList.remove('just-got'), 900); }
    bus('award', { id, progress: Object.assign({}, progress) });
  }
  $('#resetProgress').addEventListener('click', () => {
    progress = {}; store.set('ymhs-progress', progress); renderStamps(); SFX.play('close'); toast(t('toastProgressReset'));
    bus('award', { id: null, progress: {} });
  });

  /* ---------- 歌曲區塊 ---------- */
  const ICON = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>',
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg>',
    loop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg>',
    fork: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3v10.5a3.5 3.5 0 1 1-2-3.2V3z"/><path d="M9 3h8v4H9"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
    fit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/></svg>',
    full: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8V3h5M21 8V3h-5M3 16v5h5M21 16v5h-5"/></svg>',
    dl: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>'
  };

  function fmt(s) { if (!isFinite(s)) s = 0; const m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + String(r).padStart(2, '0'); }

  function songMarkup(song) {
    const sid = song.id;
    return `
    <section class="section song song-${sid}" id="${sid}" data-section="${sid}">
      <header class="section-head">
        <span class="section-num">${song.num}</span>
        <div>
          <h2>${bi(song.title)}</h2>
          <p>${bi(song.credit)}</p>
        </div>
      </header>

      <div class="song-grid">
        <div class="card player-card">
          <div class="pc-top">
            <span class="label" data-i18n="version">${t('version')}</span>
            <div class="chips" role="radiogroup" aria-label="${esc(t('version'))}">
              ${song.versions.map((v, i) => `<button class="chip" role="radio" aria-checked="${i === 0}" data-ver="${v.id}">${bi(v.label)}</button>`).join('')}
            </div>
          </div>

          <div class="stage">
            <div class="disc" aria-hidden="true">
              <div class="disc-grooves"></div>
              <img src="assets/img/ymhs-emblem.png" alt="" width="488" height="404">
            </div>
            <div class="stage-now">
              <span class="now-tag"></span>
              <p class="now-line">♪</p>
              <div class="bars" aria-hidden="true">${'<i></i>'.repeat(14)}</div>
            </div>
          </div>

          <div class="seek">
            <div class="seek-track" role="slider" tabindex="0" aria-label="播放進度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
              <div class="seek-fill"></div>
              <div class="seek-marks"></div>
              <div class="seek-thumb"></div>
            </div>
            <div class="seek-time"><span class="t-cur">0:00</span><span class="t-dur">0:00</span></div>
          </div>

          <div class="controls">
            <button class="icon-btn ctl-prev" data-i18n-title="prev">${ICON.prev}</button>
            <button class="play-btn" data-i18n-title="play">${ICON.play}</button>
            <button class="icon-btn ctl-next" data-i18n-title="next">${ICON.next}</button>
          </div>

          <div class="tools">
            <div class="speed" role="group">
              <span class="label" data-i18n="speed">${t('speed')}</span>
              ${[0.75, 1, 1.25].map(r => `<button class="mini-chip ${r === 1 ? 'is-on' : ''}" data-rate="${r}">${r}×</button>`).join('')}
            </div>
            <button class="toggle-pill ctl-loop" aria-pressed="false">${ICON.loop}<span data-i18n="loopLine">${t('loopLine')}</span></button>
            <button class="toggle-pill ctl-pitch">${ICON.fork}<span data-i18n="pitch">${t('pitch')}</span></button>
          </div>
          <p class="pitch-note">${bi(song.startNote)}</p>
          <audio preload="metadata" src="${song.versions[0].file}"></audio>
        </div>

        <div class="card lyrics-card">
          <div class="lc-head">
            <h3 data-i18n="lyricsTitle">${t('lyricsTitle')}</h3>
            <button class="toggle-pill ctl-en" aria-pressed="false"><span>EN</span><span data-i18n="showEn">${t('showEn')}</span></button>
          </div>
          <p class="lc-hint" data-i18n="lyricsHint">${t('lyricsHint')}</p>
          <p class="lc-inst" hidden data-i18n="instHint">${t('instHint')}</p>
          <ol class="lyrics">
            ${song.lyrics.map((l, i) => `
              <li><button class="lyric" data-i="${i}" style="--p:0%">
                <span class="ly-n">${String(i + 1).padStart(2, '0')}</span>
                <span class="ly-text"><span class="ly-zh">${esc(l.zh)}</span><span class="ly-en">${esc(l.en)}</span></span>
              </button></li>`).join('')}
          </ol>
          <p class="lc-note" data-i18n="syncNote">${t('syncNote')}</p>
        </div>
      </div>

      <div class="card tabs-card">
        <div class="tabs" role="tablist">
          <button role="tab" class="tab is-on" aria-selected="true" data-tab="score" id="${sid}-tab-score" aria-controls="${sid}-pane-score"><span data-i18n="tabScore">${t('tabScore')}</span></button>
          <button role="tab" class="tab" aria-selected="false" data-tab="tips" id="${sid}-tab-tips" aria-controls="${sid}-pane-tips" tabindex="-1"><span data-i18n="tabTips">${t('tabTips')}</span></button>
          <button role="tab" class="tab" aria-selected="false" data-tab="info" id="${sid}-tab-info" aria-controls="${sid}-pane-info" tabindex="-1"><span data-i18n="tabInfo">${t('tabInfo')}</span></button>
          <span class="tab-ink" aria-hidden="true"></span>
        </div>

        <div class="pane is-on" role="tabpanel" data-pane="score" id="${sid}-pane-score" aria-labelledby="${sid}-tab-score">
          <div class="score-tools">
            <button class="icon-btn sm z-out" data-i18n-title="zoomOut">${ICON.minus}</button>
            <span class="z-val">100%</span>
            <button class="icon-btn sm z-in" data-i18n-title="zoomIn">${ICON.plus}</button>
            <button class="icon-btn sm z-fit" data-i18n-title="zoomFit">${ICON.fit}</button>
            <span class="grow"></span>
            <button class="btn btn-ghost sm z-full">${ICON.full}<span data-i18n="scoreFull">${t('scoreFull')}</span></button>
            <a class="btn btn-ghost sm" href="${song.pdf}" download>${ICON.dl}<span data-i18n="downloadPdf">${t('downloadPdf')}</span></a>
          </div>
          <div class="score-wrap">
            <div class="score-view" tabindex="0">
              <img src="${song.score}" loading="lazy" data-alt-zh="${esc(song.title.zh)} 樂譜" data-alt-en="${esc(song.title.en)} sheet music" alt="${esc(song.title.zh)} 樂譜">
            </div>
            <button class="icon-btn score-close" aria-label="close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
          </div>
        </div>

        <div class="pane" role="tabpanel" data-pane="tips" id="${sid}-pane-tips" aria-labelledby="${sid}-tab-tips" hidden>
          <ol class="tips">
            ${song.tips.map((tp, i) => `<li class="tip" style="--i:${i}"><span class="tip-n">${i + 1}</span><div>${bi(tp.t, 'h4')}${bi(tp.d, 'p')}</div></li>`).join('')}
          </ol>
        </div>

        <div class="pane" role="tabpanel" data-pane="info" id="${sid}-pane-info" aria-labelledby="${sid}-tab-info" hidden>
          <div class="info-grid">
            <dl class="facts">
              ${song.facts.map(f => `<div class="fact">${bi(f.k, 'dt')}${bi(f.v, 'dd')}</div>`).join('')}
            </dl>
            <div class="info-emblem">
              <img src="assets/img/ymhs-emblem.png" alt="" width="488" height="404">
              <p>${bi(song.credit)}</p>
            </div>
          </div>
        </div>
      </div>
    </section>`;
  }

  /* 不支援元素全螢幕（如 iPhone）時的樂譜覆蓋層 */
  let scoreOverlay = null;
  function openOverlay(src, alt) {
    scoreOverlay = document.createElement('div');
    scoreOverlay.className = 'score-overlay';
    scoreOverlay.innerHTML = `<div class="score-view"><img src="${src}" alt="${esc(alt)}"></div><button class="icon-btn score-close" aria-label="close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
    document.body.appendChild(scoreOverlay);
    document.body.classList.add('no-scroll');
    $('.score-close', scoreOverlay).addEventListener('click', closeOverlay);
  }
  function closeOverlay() {
    if (!scoreOverlay) return;
    scoreOverlay.remove(); scoreOverlay = null; document.body.classList.remove('no-scroll'); SFX.play('close');
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeOverlay(); });

  /* ---------- 播放器 ---------- */
  const players = [];
  let current = null; // 目前播放中的 Player

  class Player {
    constructor(song, el) {
      this.song = song; this.el = el;
      this.audio = $('audio', el);
      this.ver = song.versions[0];
      this.active = -1;
      this.loop = false;
      this.listenedAt = 0;
      this.lines = $$('.lyric', el);
      this.bind();
      this.buildMarks();
    }
    bind() {
      const a = this.audio, el = this.el;
      $('.play-btn', el).addEventListener('click', () => this.toggle());
      $('.ctl-prev', el).addEventListener('click', () => this.step(-1));
      $('.ctl-next', el).addEventListener('click', () => this.step(1));
      $$('.chip', el).forEach(c => c.addEventListener('click', () => this.setVersion(c.dataset.ver)));
      $$('.mini-chip', el).forEach(c => c.addEventListener('click', () => {
        a.playbackRate = +c.dataset.rate;
        $$('.mini-chip', el).forEach(x => x.classList.toggle('is-on', x === c));
        SFX.play('click');
      }));
      $('.ctl-loop', el).addEventListener('click', e => {
        this.loop = !this.loop;
        e.currentTarget.setAttribute('aria-pressed', this.loop);
        SFX.play('toggle');
      });
      $('.ctl-pitch', el).addEventListener('click', () => { SFX.pitch(this.song.pitch.tonic, this.song.pitch.start); });
      $('.ctl-en', el).addEventListener('click', e => {
        const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
        e.currentTarget.setAttribute('aria-pressed', on);
        el.classList.toggle('show-en', on);
        SFX.play('toggle');
      });
      this.lines.forEach(b => b.addEventListener('click', () => {
        if (!this.ver.sync) return;
        const i = +b.dataset.i;
        a.currentTime = Math.max(0, this.song.lyrics[i].s - 0.05);
        this.setActive(i);
        if (a.paused) this.play();
        SFX.play('click');
      }));

      /* 進度條 */
      const track = $('.seek-track', el);
      const seekTo = x => {
        const r = track.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (x - r.left) / r.width));
        if (isFinite(a.duration)) a.currentTime = p * a.duration;
        this.paint();
      };
      track.addEventListener('pointerdown', e => {
        track.setPointerCapture(e.pointerId); seekTo(e.clientX);
        const mv = ev => seekTo(ev.clientX);
        const up = () => { track.removeEventListener('pointermove', mv); track.removeEventListener('pointerup', up); };
        track.addEventListener('pointermove', mv); track.addEventListener('pointerup', up);
      });
      track.addEventListener('keydown', e => {
        if (e.key === 'ArrowRight') { a.currentTime = Math.min(a.duration || 0, a.currentTime + 5); e.preventDefault(); }
        if (e.key === 'ArrowLeft') { a.currentTime = Math.max(0, a.currentTime - 5); e.preventDefault(); }
      });

      a.addEventListener('loadedmetadata', () => { $('.t-dur', el).textContent = fmt(a.duration); this.buildMarks(); this.paint(); });
      a.addEventListener('timeupdate', () => this.onTime());
      a.addEventListener('play', () => this.onPlayState(true));
      a.addEventListener('pause', () => this.onPlayState(false));
      a.addEventListener('ended', () => { award(this.song.id + '-listen'); this.setActive(-1); this.paint(); });

      /* 分頁 */
      const tabs = $$('.tab', el);
      const selectTab = (tab, focus) => {
        tabs.forEach(x => {
          const on = x === tab;
          x.classList.toggle('is-on', on); x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1;
          const pane = $(`[data-pane="${x.dataset.tab}"]`, el);
          pane.hidden = !on; pane.classList.toggle('is-on', on);
        });
        this.moveInk();
        if (focus) tab.focus();
        if (tab.dataset.tab === 'score') this.scoreSeen();
      };
      tabs.forEach((tb, i) => {
        tb.addEventListener('click', () => { selectTab(tb); SFX.play('tab'); });
        tb.addEventListener('keydown', e => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
            selectTab(n, true); SFX.play('tab');
          }
        });
      });
      window.addEventListener('resize', () => this.moveInk());
      requestAnimationFrame(() => this.moveInk());

      /* 樂譜檢視 */
      this.zoom = 1;
      const view = $('.score-view', el), img = $('img', view);
      const setZoom = z => {
        this.zoom = Math.min(3, Math.max(0.6, Math.round(z * 100) / 100));
        img.style.width = (this.zoom * 100) + '%';
        $('.z-val', el).textContent = Math.round(this.zoom * 100) + '%';
        this.scoreSeen();
      };
      $('.z-in', el).addEventListener('click', () => { setZoom(this.zoom + 0.25); SFX.play('click'); });
      $('.z-out', el).addEventListener('click', () => { setZoom(this.zoom - 0.25); SFX.play('click'); });
      $('.z-fit', el).addEventListener('click', () => { setZoom(1); view.scrollTo({ left: 0, top: 0 }); SFX.play('click'); });
      const wrap = $('.score-wrap', el);
      const toggleMax = () => {
        if (fsElement() === wrap) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
        if (scoreOverlay) { closeOverlay(); return; }
        const req = wrap.requestFullscreen || wrap.webkitRequestFullscreen;
        const fallback = () => openOverlay(img.src, img.alt);
        if (req) { try { const r = req.call(wrap); if (r && r.catch) r.catch(fallback); } catch (e) { fallback(); } }
        else fallback();
        this.scoreSeen(); SFX.play('open');
      };
      $('.z-full', el).addEventListener('click', toggleMax);
      $('.score-close', el).addEventListener('click', toggleMax);
      /* 拖曳平移 */
      let drag = null;
      view.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'mouse' || e.target.closest('button')) return;
        drag = { x: e.clientX, y: e.clientY, l: view.scrollLeft, t: view.scrollTop }; view.classList.add('is-drag');
      });
      window.addEventListener('pointermove', e => { if (drag) { view.scrollLeft = drag.l - (e.clientX - drag.x); view.scrollTop = drag.t - (e.clientY - drag.y); } });
      window.addEventListener('pointerup', () => { drag = null; view.classList.remove('is-drag'); });
      view.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); setZoom(this.zoom + (e.deltaY < 0 ? 0.1 : -0.1)); } }, { passive: false });

      /* 樂譜分頁停留 3 秒即獲得讀譜印章 */
      const io = new IntersectionObserver(ents => {
        ents.forEach(en => {
          if (en.isIntersecting && !$('[data-pane="score"]', el).hidden) {
            clearTimeout(this.scoreTimer);
            this.scoreTimer = setTimeout(() => this.scoreSeen(), 3000);
          } else clearTimeout(this.scoreTimer);
        });
      }, { threshold: 0.5 });
      io.observe(view);
    }
    scoreSeen() { award(this.song.id + '-score'); }
    moveInk() {
      const on = $('.tab.is-on', this.el), ink = $('.tab-ink', this.el);
      if (!on || !ink) return;
      ink.style.width = on.offsetWidth + 'px';
      ink.style.transform = `translateX(${on.offsetLeft}px)`;
    }
    buildMarks() {
      const box = $('.seek-marks', this.el);
      const d = this.audio.duration;
      if (!this.ver.sync || !isFinite(d)) { box.innerHTML = ''; return; }
      box.innerHTML = this.song.lyrics.map(l => `<i style="left:${(l.s / d) * 100}%"></i>`).join('');
    }
    setVersion(id) {
      const v = this.song.versions.find(x => x.id === id);
      if (!v || v === this.ver) return;
      const a = this.audio, wasPlaying = !a.paused;
      const keep = v.sync && this.ver.sync ? a.currentTime : 0;
      const rate = a.playbackRate;
      this.ver = v;
      a.src = v.file; a.load();
      a.playbackRate = rate;
      a.addEventListener('loadedmetadata', () => { a.currentTime = keep; a.playbackRate = rate; if (wasPlaying) this.play(); }, { once: true });
      $$('.chip', this.el).forEach(c => c.setAttribute('aria-checked', c.dataset.ver === id));
      this.el.classList.toggle('is-inst', !v.sync);
      $('.lc-inst', this.el).hidden = v.sync;
      $('.lc-hint', this.el).hidden = !v.sync;
      this.setActive(-1);
      SFX.play('tab');
      this.updateMini();
      bus('state', this.snapshot());
    }
    snapshot() {
      const a = this.audio;
      return { id: this.song.id, ver: this.ver.id, sync: this.ver.sync, playing: !a.paused, ended: a.ended,
        active: this.active, time: a.currentTime, duration: a.duration, rate: a.playbackRate };
    }
    play() {
      if (current && current !== this) current.pause();
      current = this;
      const p = this.audio.play(); if (p && p.catch) p.catch(() => {});
    }
    pause() { this.audio.pause(); }
    toggle() { this.audio.paused ? this.play() : this.pause(); SFX.play('click'); }
    step(dir) {
      if (!this.ver.sync) { this.audio.currentTime = Math.max(0, this.audio.currentTime + dir * 10); return; }
      const L = this.song.lyrics, tm = this.audio.currentTime;
      let i = this.active;
      if (i < 0) i = dir > 0 ? L.findIndex(l => l.s > tm) : L.length - 1;
      else i = i + dir;
      if (dir < 0 && this.active >= 0 && tm - L[this.active].s > 1.5) i = this.active;
      i = Math.max(0, Math.min(L.length - 1, i < 0 ? 0 : i));
      this.audio.currentTime = L[i].s - 0.05;
      this.setActive(i);
      if (this.audio.paused) this.play();
      SFX.play('click');
    }
    onPlayState(playing) {
      this.el.classList.toggle('is-playing', playing);
      const btn = $('.play-btn', this.el);
      btn.innerHTML = playing ? ICON.pause : ICON.play;
      btn.dataset.i18nTitle = playing ? 'pause' : 'play';
      btn.title = t(btn.dataset.i18nTitle); btn.setAttribute('aria-label', btn.title);
      if (playing) this.raf();
      this.updateMini();
      bus('state', this.snapshot());
    }
    raf() {
      cancelAnimationFrame(this._raf);
      const loop = () => { this.paint(); if (!this.audio.paused) this._raf = requestAnimationFrame(loop); };
      this._raf = requestAnimationFrame(loop);
    }
    onTime() {
      const a = this.audio;
      if (isFinite(a.duration) && a.currentTime / a.duration > 0.92) award(this.song.id + '-listen');
      if (a.paused) this.paint();
    }
    paint() {
      const a = this.audio, el = this.el, d = a.duration || 0, tm = a.currentTime;
      const pct = d ? (tm / d) * 100 : 0;
      $('.seek-fill', el).style.width = pct + '%';
      $('.seek-thumb', el).style.left = pct + '%';
      $('.seek-track', el).setAttribute('aria-valuenow', Math.round(pct));
      $('.t-cur', el).textContent = fmt(tm);
      if (!this.ver.sync) return;
      const L = this.song.lyrics;
      /* 單句循環 */
      if (this.loop && this.active >= 0 && tm >= L[this.active].e) { a.currentTime = L[this.active].s; return; }
      let i = L.findIndex(l => tm >= l.s && tm < l.e);
      if (this.loop && this.active >= 0 && i !== this.active && tm < L[this.active].s) i = this.active;
      if (i !== this.active) this.setActive(i);
      if (i >= 0) {
        const p = Math.min(110, ((tm - L[i].s) / (L[i].e - L[i].s)) * 118);
        this.lines[i].style.setProperty('--p', p + '%');
      }
    }
    setActive(i) {
      this.active = i;
      this.lines.forEach((b, k) => {
        b.classList.toggle('is-active', k === i);
        b.classList.toggle('is-past', i >= 0 && k < i);
        if (k !== i) b.style.setProperty('--p', i >= 0 && k < i ? '110%' : '0%');
      });
      const line = i >= 0 ? this.song.lyrics[i] : null;
      $('.now-line', this.el).textContent = line ? line.zh : '♪';
      $('.now-tag', this.el).textContent = line ? t('lineN', { n: i + 1 }) : '';
      /* 讓目前歌詞保持在歌詞框可見範圍（不使用 scrollIntoView） */
      const list = $('.lyrics', this.el);
      if (line && list.scrollHeight > list.clientHeight + 4) {
        const b = this.lines[i].parentElement;
        list.scrollTo({ top: b.offsetTop - list.clientHeight / 2 + b.offsetHeight / 2, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      }
      this.updateMini();
      bus('line', { id: this.song.id, active: i });
    }
    refreshLabels() {
      this.setActive(this.active);
      const btn = $('.play-btn', this.el);
      if (btn.dataset.i18nTitle) { btn.title = t(btn.dataset.i18nTitle); btn.setAttribute('aria-label', btn.title); }
    }
    updateMini() {
      if (current !== this) return;
      const mini = $('#miniPlayer');
      const playing = !this.audio.paused;
      mini.classList.toggle('is-playing', playing);
      $('#miniTitle').textContent = this.song.title[settings.lang] + '・' + this.ver.label[settings.lang];
      $('#miniLine').textContent = this.active >= 0 ? this.song.lyrics[this.active].zh : '';
      $('#miniToggle').innerHTML = playing ? ICON.pause : ICON.play;
      updateMiniVisibility();
    }
  }

  /* 建立兩首歌 */
  const songsBox = $('#songs');
  songsBox.innerHTML = Object.values(SONGS).map(songMarkup).join('');
  Object.values(SONGS).forEach(s => players.push(new Player(s, $('#' + s.id))));

  /* 迷你播放列：目前歌曲不在畫面時顯示 */
  const visible = {};
  const secObs = new IntersectionObserver(ents => {
    ents.forEach(en => { visible[en.target.id] = en.isIntersecting; });
    updateMiniVisibility();
  }, { threshold: 0.08 });
  players.forEach(p => secObs.observe(p.el));
  function updateMiniVisibility() {
    const mini = $('#miniPlayer');
    const show = current && !current.audio.paused && !visible[current.song.id];
    if (show) { mini.hidden = false; requestAnimationFrame(() => mini.classList.add('is-show')); }
    else { mini.classList.remove('is-show'); }
  }
  $('#miniToggle').addEventListener('click', () => current && current.toggle());
  $('.mini-info').addEventListener('click', () => current && goTo(current.song.id));

  /* ---------- 導覽 ---------- */
  function goTo(id) {
    const target = document.getElementById(id);
    if (!target) return;
    const top = id === 'home' ? 0 : target.getBoundingClientRect().top + window.scrollY - ($('.topbar').offsetHeight + 12);
    window.scrollTo({ top, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    history.replaceState(null, '', '#' + id);
  }
  $$('[data-nav]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); goTo(a.dataset.nav); SFX.play('tab'); }));
  const navObs = new IntersectionObserver(ents => {
    ents.forEach(en => {
      if (en.isIntersecting) $$('.mainnav a').forEach(a => a.classList.toggle('is-on', a.dataset.nav === en.target.dataset.section));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  $$('[data-section]').forEach(s => navObs.observe(s));
  window.addEventListener('scroll', () => $('.topbar').classList.toggle('is-scrolled', window.scrollY > 10), { passive: true });

  /* 進場動畫 */
  const revObs = new IntersectionObserver(ents => ents.forEach(en => { if (en.isIntersecting) { en.target.classList.add('is-in'); revObs.unobserve(en.target); } }), { threshold: 0.12 });
  $$('.section-head, .card, .song-picks, .progress-card, .quiz-setup').forEach(el => { el.classList.add('reveal'); revObs.observe(el); });

  /* ---------- 練習挑戰 ---------- */
  const quiz = { song: null, mode: null, qs: [], i: 0, score: 0, answered: false };
  const clip = new Audio();
  clip.preload = 'none';
  let clipEnd = 0;
  clip.addEventListener('timeupdate', () => { if (clip.currentTime >= clipEnd) clip.pause(); });

  const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  function buildQuestions(song, mode) {
    const L = song.lyrics, qs = [];
    if (mode === 'fill') {
      const pairs = [];
      L.forEach((l, li) => song.blanks.forEach(w => { if (l.zh.includes(w)) pairs.push({ li, w }); }));
      shuffle(pairs).slice(0, 5).forEach(p => {
        const same = song.blanks.filter(w => w !== p.w && w.length === p.w.length);
        const others = shuffle(same.length >= 3 ? same : song.blanks.filter(w => w !== p.w)).slice(0, 3);
        qs.push({ type: 'fill', prompt: L[p.li].zh.replace(p.w, '＿'.repeat(p.w.length)), answer: p.w, options: shuffle([p.w, ...others]) });
      });
    } else if (mode === 'listen') {
      shuffle(L.map((_, i) => i)).slice(0, 5).forEach(i => {
        const others = shuffle(L.filter((_, k) => k !== i).map(l => l.zh)).slice(0, 3);
        qs.push({ type: 'listen', line: L[i], answer: L[i].zh, options: shuffle([L[i].zh, ...others]) });
      });
    } else {
      shuffle(L.slice(0, -1).map((_, i) => i)).slice(0, 5).forEach(i => {
        const others = shuffle(L.filter((_, k) => k !== i + 1 && k !== i).map(l => l.zh)).slice(0, 3);
        qs.push({ type: 'order', prompt: L[i].zh, answer: L[i + 1].zh, options: shuffle([L[i + 1].zh, ...others]) });
      });
    }
    return qs;
  }

  function startQuiz() {
    const sid = $('input[name="qsong"]:checked').value;
    const mode = $('input[name="qmode"]:checked').value;
    Object.assign(quiz, { song: SONGS[sid], mode, qs: buildQuestions(SONGS[sid], mode), i: 0, score: 0 });
    if (current) current.pause();
    $('#quizSetup').hidden = true; $('#quizResult').hidden = true; $('#quizBoard').hidden = false;
    SFX.play('open');
    showQ();
  }

  function showQ() {
    const q = quiz.qs[quiz.i];
    quiz.answered = false;
    $('#quizCount').textContent = (quiz.i + 1) + ' / ' + quiz.qs.length;
    $('#quizScore').textContent = quiz.score;
    $('#quizBar').style.width = (quiz.i / quiz.qs.length) * 100 + '%';
    $('#quizFb').textContent = ''; $('#quizFb').className = 'quiz-feedback';
    $('#quizNext').hidden = true;
    const qEl = $('#quizQ');
    if (q.type === 'fill') qEl.innerHTML = `<small>${esc(t('qFill'))}</small><span class="q-lyric">${esc(q.prompt)}</span>`;
    if (q.type === 'order') qEl.innerHTML = `<small>${esc(t('qOrder'))}</small><span class="q-lyric">${esc(q.prompt)}</span>`;
    if (q.type === 'listen') qEl.innerHTML = `<small>${esc(t('qListen'))}</small>`;
    $('#quizReplay').hidden = q.type !== 'listen';
    $('#quizOpts').innerHTML = q.options.map((o, k) => `<button class="opt" style="--k:${k}" data-v="${esc(o)}"><b>${'ABCD'[k]}</b><span>${esc(o)}</span></button>`).join('');
    $$('#quizOpts .opt').forEach(b => b.addEventListener('click', () => answer(b)));
    if (q.type === 'listen') playClip();
    const board = $('#quizBoard'); board.classList.remove('q-enter'); void board.offsetWidth; board.classList.add('q-enter');
  }

  function playClip() {
    const q = quiz.qs[quiz.i]; if (!q || q.type !== 'listen') return;
    const ver = quiz.song.versions.find(v => v.id === 'mixed');
    if (!clip.src.endsWith(ver.file)) { clip.src = ver.file; }
    const go = () => { clip.currentTime = q.line.s; clipEnd = q.line.e; const p = clip.play(); if (p && p.catch) p.catch(() => {}); };
    if (clip.readyState >= 1) go(); else clip.addEventListener('loadedmetadata', go, { once: true }), clip.load();
  }
  $('#quizReplay').addEventListener('click', playClip);

  function answer(btn) {
    if (quiz.answered) return;
    quiz.answered = true;
    const q = quiz.qs[quiz.i];
    const ok = btn.dataset.v === q.answer;
    $$('#quizOpts .opt').forEach(b => { b.disabled = true; if (b.dataset.v === q.answer) b.classList.add('is-right'); });
    const fb = $('#quizFb');
    if (ok) { quiz.score++; fb.textContent = t('correct'); fb.className = 'quiz-feedback ok'; SFX.play('correct'); }
    else { btn.classList.add('is-wrong'); fb.textContent = t('wrong') + ' ' + q.answer; fb.className = 'quiz-feedback no'; SFX.play('wrong'); }
    $('#quizScore').textContent = quiz.score;
    $('#quizBar').style.width = ((quiz.i + 1) / quiz.qs.length) * 100 + '%';
    const last = quiz.i === quiz.qs.length - 1;
    $('#quizNext').textContent = last ? t('quizFinish') : t('quizNext');
    $('#quizNext').hidden = false;
    $('#quizNext').focus({ preventScroll: true });
  }
  $('#quizNext').addEventListener('click', () => {
    clip.pause();
    if (quiz.i < quiz.qs.length - 1) { quiz.i++; showQ(); SFX.play('click'); }
    else finishQuiz();
  });

  function finishQuiz() {
    $('#quizBoard').hidden = true; $('#quizResult').hidden = false;
    const n = quiz.score, total = quiz.qs.length;
    const medal = n === total ? 'gold' : n >= 3 ? 'silver' : 'bronze';
    $('#resultMedal').className = 'result-medal m-' + medal;
    $('#resultMedal').innerHTML = `<span>${n}</span><small>/ ${total}</small>`;
    $('#resultTitle').textContent = n === total ? t('r5') : n >= 3 ? t('r3') : t('r0');
    $('#resultText').textContent = t('rText', { n }) + (n === total ? ' ' + t('rStamp') : '');
    if (n === total) { SFX.play('fanfare'); confetti(); award(quiz.song.id + '-quiz'); }
    else SFX.play(n >= 3 ? 'correct' : 'close');
    bus('quiz', { song: quiz.song.id, score: n, total });
  }
  $('#quizStart').addEventListener('click', startQuiz);
  $('#quizAgain').addEventListener('click', () => { $('#quizResult').hidden = true; $('#quizSetup').hidden = false; SFX.play('click'); });
  $$('.quiz-setup input').forEach(i => i.addEventListener('change', () => SFX.play('click')));

  /* ---------- 彩帶 ---------- */
  function confetti() {
    if (reduceMotion.matches) return;
    const cv = $('#confetti'), cx = cv.getContext('2d');
    const W = cv.width = innerWidth, H = cv.height = innerHeight;
    const colors = ['#9C65B9', '#EC1A27', '#FF8FA3', '#FFC83D', '#2BB5A0', '#ffffff'];
    const ps = Array.from({ length: 160 }, () => ({
      x: W / 2 + (Math.random() - 0.5) * 120, y: H * 0.55, vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 18 - 6,
      r: Math.random() * 6 + 4, c: colors[(Math.random() * colors.length) | 0], a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4
    }));
    let f = 0;
    cv.classList.add('is-on');
    (function tick() {
      cx.clearRect(0, 0, W, H);
      ps.forEach(p => { p.vy += 0.45; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
        cx.save(); cx.translate(p.x, p.y); cx.rotate(p.a); cx.fillStyle = p.c; cx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); cx.restore(); });
      if (++f < 180) requestAnimationFrame(tick); else { cx.clearRect(0, 0, W, H); cv.classList.remove('is-on'); }
    })();
  }

  /* ---------- 飄落梅花 ---------- */
  (function petals() {
    const cv = $('#petals'); const cx = cv.getContext('2d');
    let W, H, items = [], running = true;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    function size() { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    function make(init) {
      const pal = ['236,26,39', '255,143,163', '156,101,185', '255,200,61'];
      return { x: Math.random() * W, y: init ? Math.random() * H : -30, r: 6 + Math.random() * 9, s: 0.25 + Math.random() * 0.6,
        w: Math.random() * Math.PI * 2, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.02, c: pal[(Math.random() * pal.length) | 0], o: 0.25 + Math.random() * 0.35 };
    }
    function flower(p) {
      cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot);
      cx.fillStyle = `rgba(${p.c},${p.o})`;
      for (let k = 0; k < 5; k++) { cx.rotate(Math.PI * 2 / 5); cx.beginPath(); cx.ellipse(0, -p.r * 0.62, p.r * 0.42, p.r * 0.55, 0, 0, Math.PI * 2); cx.fill(); }
      cx.fillStyle = `rgba(255,236,170,${p.o + 0.2})`; cx.beginPath(); cx.arc(0, 0, p.r * 0.2, 0, Math.PI * 2); cx.fill();
      cx.restore();
    }
    function frame() {
      if (!running) return;
      cx.clearRect(0, 0, W, H);
      items.forEach((p, i) => {
        p.y += p.s; p.w += 0.012; p.x += Math.sin(p.w) * 0.5; p.rot += p.vr;
        if (p.y > H + 30) items[i] = make(false);
        flower(p);
      });
      requestAnimationFrame(frame);
    }
    function start() {
      size(); items = Array.from({ length: W < 600 ? 12 : 22 }, () => make(true));
      if (reduceMotion.matches) { cx.clearRect(0, 0, W, H); items.forEach(flower); return; }
      running = true; frame();
    }
    window.addEventListener('resize', size);
    document.addEventListener('visibilitychange', () => { running = !document.hidden && !reduceMotion.matches; if (running) frame(); });
    start();
  })();

  /* ---------- PWA ---------- */
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; $('#installBtn').hidden = false; });
  $('#installBtn').addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; $('#installBtn').hidden = true;
  });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').then(reg => {
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          nw && nw.addEventListener('statechange', () => { if (nw.state === 'activated' && !navigator.serviceWorker.controller) toast(t('toastOffline')); });
        });
      }).catch(() => {});
    });
  }

  /* ---------- 對 3D 音樂廳公開的介面 ---------- */
  const playerOf = id => players.find(p => p.song.id === id);
  window.YMHS = {
    songs: SONGS, players, settings, t, toast, award, goTo, SFX,
    get current() { return current; },
    progress: () => Object.assign({}, progress),
    stampsTotal: STAMPS.length,
    lang: () => settings.lang,
    play(id) { const p = playerOf(id) || players[0]; if (p.audio.paused) p.play(); },
    toggle(id) { const p = playerOf(id) || current || players[0]; p.toggle(); },
    pause() { if (current) current.pause(); },
    setVersion(id, ver) { const p = playerOf(id); if (p) p.setVersion(ver); },
    step(dir) { if (current) current.step(dir); },
    pitch(id) { const s = SONGS[id] || SONGS.anthem; SFX.pitch(s.pitch.tonic, s.pitch.start); },
    snapshot(id) { const p = playerOf(id) || current; return p ? p.snapshot() : null; }
  };
  bus('ready', {});

  /* ---------- 啟動 ---------- */
  applySettings();
  if (location.hash && location.hash.length > 1) setTimeout(() => goTo(location.hash.slice(1)), 300);
})();
