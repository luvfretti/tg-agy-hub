(() => {
  'use strict';

  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  const inTelegram = Boolean(tg && tg.initData !== undefined && tg.platform && tg.platform !== 'unknown');

  const state = {
    apps: [],
    updatedAt: null,
    activeTag: 'Все',
    query: '',
    mode: 'ask',
    currentApp: null,
  };

  const els = {
    envBadge: document.getElementById('env-badge'),
    statusText: document.getElementById('status-text'),
    searchInput: document.getElementById('search-input'),
    refreshBtn: document.getElementById('refresh-btn'),
    tagChips: document.getElementById('tag-chips'),
    appsCount: document.getElementById('apps-count'),
    manifestUpdated: document.getElementById('manifest-updated'),
    appGrid: document.getElementById('app-grid'),
    tabBtns: Array.from(document.querySelectorAll('.tab-btn')),
    panels: {
      apps: document.getElementById('tab-apps'),
      control: document.getElementById('tab-control'),
      upload: document.getElementById('tab-upload'),
    },
    modeBtns: Array.from(document.querySelectorAll('.mode-btn')),
    projectInput: document.getElementById('project-input'),
    promptInput: document.getElementById('prompt-input'),
    promptCounter: document.getElementById('prompt-counter'),
    sendTaskBtn: document.getElementById('send-task-btn'),
    quickBtns: Array.from(document.querySelectorAll('.quick-btn')),
    controlNote: document.getElementById('control-note'),
    copyAppsCmd: document.getElementById('copy-apps-cmd'),
    copyCaptionTpl: document.getElementById('copy-caption-tpl'),
    viewer: document.getElementById('viewer'),
    viewerBack: document.getElementById('viewer-back'),
    viewerTitle: document.getElementById('viewer-title'),
    viewerReload: document.getElementById('viewer-reload'),
    viewerExt: document.getElementById('viewer-ext'),
    viewerFrame: document.getElementById('viewer-frame'),
    toast: document.getElementById('toast'),
  };

  let toastTimer = null;

  function showToast(text, duration = 2600) {
    els.toast.textContent = text;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, duration);
  }

  function haptic(kind = 'light') {
    try {
      tg?.HapticFeedback?.impactOccurred?.(kind);
    } catch {
      // Ignore outside Telegram
    }
  }

  function initTelegram() {
    if (tg) {
      try {
        tg.ready();
        tg.expand();
      } catch {
        // Safe fallback in preview browsers
      }
    }

    if (inTelegram) {
      els.envBadge.textContent = 'Telegram';
      els.envBadge.classList.add('is-tg');
      els.statusText.textContent = 'Подключено к Telegram';
      if (tg.BackButton) {
        tg.BackButton.onClick(() => {
          if (!els.viewer.hidden) {
            closeViewer();
          }
        });
      }
    } else {
      els.envBadge.textContent = 'Предпросмотр';
      els.controlNote.textContent =
        'Открыто вне Telegram: команды копируются в буфер. Для отправки на ПК открой Hub кнопкой клавиатуры в боте.';
    }
  }

  function formatDate(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' });
  }

  function pluralApps(count) {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return `${count} приложение`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} приложения`;
    return `${count} приложений`;
  }

  function sanitizeAppPath(rawPath) {
    if (typeof rawPath !== 'string') return '';
    const trimmed = rawPath.trim();
    if (!trimmed) return '';
    // Only allow relative paths under ./apps/ or https:// URLs
    if (/^https:\/\//i.test(trimmed)) return trimmed;
    if (trimmed.startsWith('apps/') && !trimmed.includes('..') && !trimmed.includes('\\')) {
      return `./${trimmed}`;
    }
    if (trimmed.startsWith('./apps/') && !trimmed.includes('..') && !trimmed.includes('\\')) {
      return trimmed;
    }
    return '';
  }

  async function loadManifest() {
    els.statusText.textContent = 'Обновляю список...';
    try {
      const res = await fetch(`./apps/manifest.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      state.apps = Array.isArray(data.apps) ? data.apps : [];
      state.updatedAt = data.updatedAt || null;
      els.statusText.textContent = inTelegram ? 'Подключено к Telegram' : 'Каталог и пульт ПК';
    } catch {
      state.apps = [];
      els.statusText.textContent = 'Не удалось загрузить каталог';
      showToast('Ошибка загрузки apps/manifest.json');
    }
    renderChips();
    renderApps();
  }

  function getTags() {
    const tags = new Set(['Все']);
    for (const app of state.apps) {
      if (app.tag && typeof app.tag === 'string') {
        tags.add(app.tag.trim());
      }
    }
    return Array.from(tags);
  }

  function renderChips() {
    const tags = getTags();
    if (!tags.includes(state.activeTag)) {
      state.activeTag = 'Все';
    }
    els.tagChips.replaceChildren();
    for (const tag of tags) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `chip${tag === state.activeTag ? ' is-active' : ''}`;
      btn.textContent = tag;
      btn.addEventListener('click', () => {
        haptic();
        state.activeTag = tag;
        renderChips();
        renderApps();
      });
      els.tagChips.appendChild(btn);
    }
  }

  function renderApps() {
    const q = state.query.trim().toLowerCase();
    const filtered = state.apps.filter((app) => {
      const tagOk = state.activeTag === 'Все' || app.tag === state.activeTag;
      if (!tagOk) return false;
      if (!q) return true;
      const hay = `${app.title || ''} ${app.description || ''} ${app.slug || ''} ${app.tag || ''}`.toLowerCase();
      return hay.includes(q);
    });

    els.appsCount.textContent = pluralApps(filtered.length);
    els.manifestUpdated.textContent = state.updatedAt ? `Обн. ${formatDate(state.updatedAt)}` : '';

    els.appGrid.replaceChildren();
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const strong = document.createElement('strong');
      strong.textContent = state.apps.length === 0 ? 'Пока нет приложений' : 'Ничего не найдено';
      const p = document.createElement('p');
      p.textContent =
        state.apps.length === 0
          ? 'Скинь .html или .zip в чат бота — карточка появится здесь.'
          : 'Попробуй другой запрос или сбрось фильтр.';
      empty.append(strong, p);
      els.appGrid.appendChild(empty);
      return;
    }

    for (const app of filtered) {
      const safeUrl = sanitizeAppPath(app.entry || `apps/${app.slug}/index.html`);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'app-card';

      const top = document.createElement('div');
      top.className = 'app-card-top';
      const title = document.createElement('h3');
      title.className = 'app-name';
      title.textContent = app.title || app.slug || 'Без названия';
      top.appendChild(title);

      if (app.tag) {
        const tag = document.createElement('span');
        tag.className = 'app-tag';
        tag.textContent = app.tag;
        top.appendChild(tag);
      }

      const desc = document.createElement('p');
      desc.className = 'app-desc';
      desc.textContent = app.description || 'Веб-приложение внутри Hub';

      const foot = document.createElement('div');
      foot.className = 'app-foot';
      const dateSpan = document.createElement('span');
      dateSpan.textContent = formatDate(app.updatedAt) || app.slug || '';
      const openSpan = document.createElement('span');
      openSpan.className = 'app-open';
      openSpan.textContent = safeUrl ? 'Открыть →' : 'Неверный путь';
      foot.append(dateSpan, openSpan);

      card.append(top, desc, foot);
      card.addEventListener('click', () => {
        if (!safeUrl) {
          showToast('Небезопасный путь у приложения');
          return;
        }
        openViewer(app, safeUrl);
      });
      els.appGrid.appendChild(card);
    }
  }

  function openViewer(app, url) {
    haptic();
    state.currentApp = { app, url };
    els.viewerTitle.textContent = app.title || app.slug || 'Приложение';
    els.viewerExt.href = url;
    els.viewerFrame.src = url;
    els.viewer.hidden = false;
    tg?.BackButton?.show?.();
  }

  function closeViewer() {
    els.viewer.hidden = true;
    els.viewerFrame.src = 'about:blank';
    state.currentApp = null;
    tg?.BackButton?.hide?.();
  }

  function switchTab(name) {
    haptic();
    for (const btn of els.tabBtns) {
      const active = btn.dataset.tab === name;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }
    for (const [key, panel] of Object.entries(els.panels)) {
      const active = key === name;
      panel.hidden = !active;
      panel.classList.toggle('is-active', active);
    }
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      showToast(`Скопируй вручную: ${text}`);
    }
  }

  async function dispatchPayload(payload) {
    const serialized = JSON.stringify(payload);
    // Telegram WebApp.sendData limit is 4096 bytes
    if (new TextEncoder().encode(serialized).length > 3900) {
      showToast('Задача слишком длинная для Telegram sendData');
      return;
    }

    if (inTelegram && typeof tg.sendData === 'function') {
      haptic('medium');
      try {
        tg.sendData(serialized);
        return;
      } catch {
        // Fall through to copy notice
      }
    }

    await copyText(
      payload.action === 'run_task' ? payload.prompt : `/${payload.action}`,
      'Открой Hub кнопкой клавиатуры в боте — команда скопирована'
    );
  }

  // Events
  for (const btn of els.tabBtns) {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  }

  els.searchInput.addEventListener('input', (e) => {
    state.query = e.target.value;
    renderApps();
  });

  els.refreshBtn.addEventListener('click', () => {
    haptic();
    loadManifest();
  });

  for (const btn of els.modeBtns) {
    btn.addEventListener('click', () => {
      haptic();
      state.mode = btn.dataset.mode;
      for (const b of els.modeBtns) {
        b.classList.toggle('is-active', b === btn);
      }
    });
  }

  els.promptInput.addEventListener('input', () => {
    els.promptCounter.textContent = `${els.promptInput.value.length} / 3200`;
  });

  els.sendTaskBtn.addEventListener('click', () => {
    const prompt = els.promptInput.value.trim();
    if (!prompt) {
      showToast('Напиши текст задачи');
      els.promptInput.focus();
      return;
    }
    const project = els.projectInput.value.trim();
    const payload = {
      action: 'run_task',
      mode: state.mode,
      prompt,
      ...(project ? { project } : {}),
    };
    dispatchPayload(payload);
  });

  for (const btn of els.quickBtns) {
    btn.addEventListener('click', () => {
      dispatchPayload({ action: btn.dataset.action });
    });
  }

  els.viewerBack.addEventListener('click', closeViewer);
  els.viewerReload.addEventListener('click', () => {
    if (state.currentApp) {
      els.viewerFrame.src = state.currentApp.url;
    }
  });

  els.copyAppsCmd.addEventListener('click', () => copyText('/apps', 'Команда /apps скопирована'));
  els.copyCaptionTpl.addEventListener('click', () =>
    copyText('Моё приложение | Короткое описание | Инструменты', 'Шаблон подписи скопирован')
  );

  initTelegram();
  loadManifest();
})();
