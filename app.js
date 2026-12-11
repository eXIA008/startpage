const MAX_MENUS = 5;
const MAX_SHORTCUTS = 8;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const $ = (id) => document.getElementById(id);

const UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2069\ufeff]/g;
const cleanText = (value, max) => (typeof value === 'string' ? value.replace(UNSAFE_CHARS, '').trim().slice(0, max) : '');

async function sniffImageType(blob) {
  const bytes = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  const startsWith = (sig) => sig.every((byte, i) => bytes[i] === byte);
  const ascii = (at, n) => String.fromCharCode(...bytes.slice(at, at + n));
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (ascii(0, 4) === 'GIF8') return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp';
  if (ascii(4, 4) === 'ftyp' && /^avi[fs]$/.test(ascii(8, 4))) return 'image/avif';
  if (ascii(0, 2) === 'BM') return 'image/bmp';
  return null;
}

async function safeImage(blob, fallbackName) {
  if (!(blob instanceof Blob) || blob.size === 0 || blob.size > MAX_IMAGE_BYTES) return null;
  const type = await sniffImageType(blob);
  return type ? new File([blob], cleanText(blob.name, 80) || fallbackName, { type }) : null;
}

const photoImg = $('photo');
const pickPhotoBtn = $('pick-photo');
const fileInput = $('file-input');

function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('startpage', 2);
    open.onupgradeneeded = (e) => {
      const db = open.result;
      if (e.oldVersion < 1) db.createObjectStore('kv');
      const images = db.createObjectStore('images', { autoIncrement: true });
      if (e.oldVersion !== 1) return;
      const kv = open.transaction.objectStore('kv');
      kv.get('photo').onsuccess = (got) => {
        const blob = got.target.result;
        if (!blob) return;
        images.add({ kind: 'photo', blob }).onsuccess = (added) => kv.put(added.target.result, 'photo');
      };
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(['kv', 'images'], mode);
      fn(tx.objectStore('kv'), tx.objectStore('images'));
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

async function readImages(kind) {
  let selected, keys, values;
  await idb('readonly', (kv, images) => {
    selected = kv.get(kind);
    keys = images.getAllKeys();
    values = images.getAll();
  });
  const label = kind === 'photo' ? 'Photo' : 'Background';
  const stored = keys.result.map((id, i) => ({ id, ...values.result[i] })).filter((img) => img.kind === kind);
  const list = (await Promise.all(stored.map(async (img, i) => {
    const blob = await safeImage(img.blob, `${label} ${i + 1}`);
    return blob && { id: img.id, kind, blob };
  }))).filter(Boolean);
  return { list, selected: selected.result ?? (kind === 'background' ? BUILTIN_BACKGROUNDS[0].id : null) };
}

const objectUrls = { photo: [], background: [] };

function trackUrl(kind, blob) {
  const url = URL.createObjectURL(blob);
  objectUrls[kind].push(url);
  return url;
}

const applyImage = {
  photo(url) {
    if (url) photoImg.src = url;
    else photoImg.removeAttribute('src');
    photoImg.hidden = !url;
    pickPhotoBtn.hidden = !!url;
  },
  background(url, pixelArt) {
    document.body.style.backgroundImage = url ? `url("${url}")` : '';
    document.body.classList.toggle('pixel-bg', Boolean(pixelArt));
  },
};

const BUILTIN_BACKGROUNDS = [
  { id: 'builtin:night-city', name: 'Night City', src: 'wallpapers/night-city.png' },
  { id: 'builtin:ridges', name: 'Ridges', src: 'wallpapers/ridges.png' },
  { id: 'builtin:lighthouse', name: 'Lighthouse', src: 'wallpapers/lighthouse.png' },
];

function thumbItem(kind, { id = null, blob, src, name, upload }, selected) {
  const item = document.createElement('div');
  item.className = 'thumb-item';
  const thumb = Object.assign(document.createElement('button'), { type: 'button', className: 'thumb' });
  const frame = Object.assign(document.createElement('span'), { className: 'thumb-frame' });
  thumb.append(frame, Object.assign(document.createElement('span'), { className: 'thumb-name', textContent: name }));
  item.append(thumb);
  if (upload) {
    thumb.classList.add('thumb-upload');
    thumb.dataset.upload = kind;
    frame.textContent = '+';
    return item;
  }
  thumb.dataset.kind = kind;
  thumb.dataset.id = id;
  thumb.setAttribute('aria-pressed', id === selected);
  frame.append(Object.assign(new Image(240, 150), { src: blob ? trackUrl(kind, blob) : src, alt: '' }));
  if (!blob) return item;
  const del = Object.assign(document.createElement('button'), { type: 'button', className: 'thumb-delete' });
  del.dataset.kind = kind;
  del.dataset.id = id;
  del.setAttribute('aria-label', `Delete ${name}`);
  del.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  item.append(del);
  return item;
}

function renderGallery(kind, list, selected) {
  const label = kind === 'photo' ? 'Photo' : 'Background';
  const items = [{ name: 'Upload new', upload: true }];
  if (kind === 'background') items.push(...BUILTIN_BACKGROUNDS);
  items.push(...list.map((img, i) => ({ ...img, name: img.blob.name || `${label} ${i + 1}` })).reverse());
  $(`${kind}-gallery`).replaceChildren(...items.map((item) => thumbItem(kind, item, selected)));
}

async function deleteImage(kind, id) {
  try {
    await idb('readwrite', (kv, images) => {
      images.delete(id);
      kv.get(kind).onsuccess = (got) => {
        if (got.target.result !== id) return;
        if (kind === 'background') {
          kv.delete(kind);
          return;
        }
        const keys = images.getAllKeys();
        const values = images.getAll();
        values.onsuccess = () => {
          const next = keys.result.filter((_, i) => values.result[i].kind === kind).pop();
          if (next === undefined) kv.delete(kind);
          else kv.put(next, kind);
        };
      };
    });
  } catch (err) {
    alert(`The image could not be deleted: ${err?.message ?? err}`);
  }
  await refreshImages(kind);
  document.querySelector(`#settings [data-upload=${kind}]`).focus();
}

async function refreshImages(kind) {
  const oldUrls = objectUrls[kind];
  objectUrls[kind] = [];
  let url = null;
  try {
    const { list, selected } = await readImages(kind);
    const current = [...(kind === 'background' ? BUILTIN_BACKGROUNDS : []), ...list].find((img) => img.id === selected);
    url = current && (current.src ?? trackUrl(kind, current.blob));
    applyImage[kind](url, current?.src);
    renderGallery(kind, list, selected);
  } catch (err) {
    console.error(err);
    applyImage[kind](null);
  }
  oldUrls.forEach((old) => URL.revokeObjectURL(old));
  if (url) await Object.assign(new Image(), { src: url }).decode().catch(() => {});
}

let uploadKind = 'photo';

document.addEventListener('click', (e) => {
  const upload = e.target.closest('[data-upload]');
  if (upload) {
    uploadKind = upload.dataset.upload;
    fileInput.click();
    return;
  }
  const del = e.target.closest('.thumb-delete');
  if (del) {
    deleteImage(del.dataset.kind, Number(del.dataset.id));
    return;
  }
  const thumb = e.target.closest('.thumb');
  if (!thumb || thumb.getAttribute('aria-pressed') === 'true') return;
  const { kind } = thumb.dataset;
  const raw = thumb.dataset.id;
  const id = /^\d+$/.test(raw) ? Number(raw) : raw;
  idb('readwrite', (kv) => kv.put(id, kind))
    .then(() => refreshImages(kind))
    .catch((err) => alert(`That image could not be selected: ${err?.message ?? err}`));
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  const kind = uploadKind;
  fileInput.value = '';
  if (!file) return;
  if (file.size > MAX_IMAGE_BYTES) {
    alert('That image is larger than 25 MB. Choose a smaller one.');
    return;
  }
  const blob = await safeImage(file, kind === 'photo' ? 'Photo' : 'Background');
  if (!blob) {
    alert('Choose a PNG, JPEG, GIF, WebP, AVIF or BMP image.');
    return;
  }
  try {
    await idb('readwrite', (kv, images) => {
      images.add({ kind, blob }).onsuccess = (added) => kv.put(added.target.result, kind);
    });
  } catch (err) {
    alert(`The image could not be saved: ${err?.message ?? err}`);
    return;
  }
  refreshImages(kind);
});

navigator.storage?.persist?.();
Promise.race([
  Promise.all([refreshImages('photo'), refreshImages('background'), document.fonts.load('80px "Archivo Black"')]),
  new Promise((resolve) => setTimeout(resolve, 800)),
]).finally(() => document.body.classList.add('ready'));

const APPS = {
  Classroom: 'https://classroom.google.com/',
  Drive: 'https://drive.google.com/',
  Calendar: 'https://calendar.google.com/',
  Notion: 'https://www.notion.so/',
  YouTube: 'https://www.youtube.com/',
  Wikipedia: 'https://www.wikipedia.org/',
  GitHub: 'https://github.com/',
  Maps: 'https://maps.google.com/',
  Spotify: 'https://open.spotify.com/',
  Pinterest: 'https://www.pinterest.com/',
  Instagram: 'https://www.instagram.com/',
  Reddit: 'https://www.reddit.com/',
  Dribbble: 'https://dribbble.com/',
  Behance: 'https://www.behance.net/',
  Figma: 'https://www.figma.com/',
  Penpot: 'https://penpot.app/',
};

const DEFAULT_MENUS = [
  ['College', 'Classroom Drive Calendar Notion YouTube Wikipedia GitHub Maps'],
  ['Favourite', 'YouTube Spotify Pinterest Instagram Reddit Dribbble Behance Notion'],
  ['Design', 'Figma Penpot Behance Dribbble Pinterest Instagram Drive GitHub'],
  ['Random', 'GitHub Reddit Wikipedia Maps YouTube Spotify Notion Drive'],
].map(([name, apps]) => ({ name, shortcuts: apps.split(' ').map((n) => ({ name: n, url: APPS[n] })) }));

function sanitizeShortcut(s) {
  const name = cleanText(s?.name, 24);
  const url = typeof s?.url === 'string' ? normalizeUrl(s.url) : null;
  if (!name || !url) return null;
  const icon = s.icon === '' ? '' : typeof s.icon === 'string' ? safeIconUrl(s.icon) : null;
  return icon === null ? { name, url } : { name, url, icon };
}

function sanitizeMenus(raw) {
  if (!Array.isArray(raw)) return null;
  const clean = raw.slice(0, MAX_MENUS).map((menu, i) => ({
    name: cleanText(menu?.name, 12) || `Menu ${i + 1}`,
    shortcuts: (Array.isArray(menu?.shortcuts) ? menu.shortcuts : []).map(sanitizeShortcut).filter(Boolean).slice(0, MAX_SHORTCUTS),
  }));
  return clean.length ? clean : null;
}

function loadMenus() {
  try {
    return sanitizeMenus(JSON.parse(localStorage.getItem('menus'))) ?? DEFAULT_MENUS;
  } catch {
    return DEFAULT_MENUS;
  }
}

function save() {
  try {
    localStorage.setItem('menus', JSON.stringify(menus));
  } catch (err) {
    alert(`Changes could not be saved: ${err?.message ?? err}`);
  }
}

function normalizeUrl(input) {
  const s = input.replace(UNSAFE_CHARS, '').trim();
  if (!s || s.length > 2048) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(s) ? s : `https://${s}`);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password || !url.hostname) return null;
    return url.href;
  } catch {
    return null;
  }
}

const menus = loadMenus();
let openIndex = 0;

const accordion = $('accordion');
const panelTpl = $('panel-tpl');
const tileTpl = $('tile-tpl');
const addTpl = $('add-tpl');
const isExtension = !!globalThis.chrome?.runtime?.id;

function safeIconUrl(href, base) {
  if (typeof href !== 'string') return null;
  try {
    const url = new URL(href, base);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password && url.href.length <= 2048) return url.href;
    if (/^data:image\/(png|jpeg|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon|svg\+xml)[;,]/i.test(href) && href.length < 20000) return href;
  } catch {}
  return null;
}

function iconScore(link) {
  if (/svg/i.test(link.type) || /\.svg(\?|$)/i.test(link.getAttribute('href'))) return 1000;
  const sizes = (link.getAttribute('sizes') ?? '').match(/\d+/g)?.map(Number);
  if (sizes?.length) return Math.max(...sizes);
  return /apple-touch-icon/i.test(link.rel) ? 180 : 16;
}

async function fetchSiteIcon(url) {
  const res = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(8000) });
  const bareHost = (u) => new URL(u).hostname.replace(/^www\./, '');
  if (bareHost(res.url) !== bareHost(url)) return new URL('/favicon.ico', url).href;
  const fallback = new URL('/favicon.ico', res.url).href;
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('html')) return fallback;
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
  const best = [...doc.querySelectorAll('link[rel~="icon" i], link[rel~="apple-touch-icon" i], link[rel~="apple-touch-icon-precomposed" i]')]
    .map((link) => ({ href: safeIconUrl(link.getAttribute('href') ?? '', res.url), score: iconScore(link) }))
    .filter((icon) => icon.href)
    .sort((a, b) => b.score - a.score)[0];
  return best?.href ?? fallback;
}

const pendingIcons = new Set();

async function fillMissingIcons() {
  if (!isExtension) return;
  const all = menus.flatMap((menu) => menu.shortcuts);
  const todo = [...new Set(all.filter((s) => s.icon === undefined).map((s) => s.url))].filter((url) => !pendingIcons.has(url));
  if (!todo.length) return;
  todo.forEach((url) => pendingIcons.add(url));
  const found = new Map();
  await Promise.all(todo.map(async (url) => {
    try {
      found.set(url, await fetchSiteIcon(url));
    } catch {
    } finally {
      pendingIcons.delete(url);
    }
  }));
  if (!found.size) return;
  for (const s of menus.flatMap((menu) => menu.shortcuts)) if (s.icon === undefined && found.has(s.url)) s.icon = found.get(s.url);
  save();
  renderMenus();
}

const faviconUrl = (pageUrl) => chrome.runtime.getURL(`/_favicon/?${new URLSearchParams({ pageUrl, size: '64' })}`);
const iconBytes = (url) => fetch(url).then((res) => res.arrayBuffer()).then((buf) => new Uint8Array(buf));
const placeholderIcon = isExtension ? iconBytes(faviconUrl('https://placeholder.invalid/')).catch(() => null) : null;

async function browserIcon(pageUrl) {
  if (!isExtension) return null;
  try {
    const url = faviconUrl(pageUrl);
    const [mine, placeholder] = await Promise.all([iconBytes(url), placeholderIcon]);
    const same = placeholder && mine.length === placeholder.length && mine.every((byte, i) => byte === placeholder[i]);
    return same ? null : url;
  } catch {
    return null;
  }
}

function tileEl(shortcut, j) {
  const li = tileTpl.content.firstElementChild.cloneNode(true);
  li.dataset.j = j;
  const a = li.querySelector('.tile');
  a.href = shortcut.url;
  li.querySelector('.tile-name').textContent = shortcut.name;
  li.querySelector('.tile-edit').setAttribute('aria-label', `Edit ${shortcut.name}`);
  const icon = li.querySelector('.tile-icon');
  const letter = shortcut.name.trim().charAt(0);
  const img = Object.assign(new Image(32, 32), { alt: '', referrerPolicy: 'no-referrer' });
  const show = (src) => {
    img.src = src;
    icon.replaceChildren(img);
  };
  const useBrowserIcon = () => browserIcon(shortcut.url).then((src) => (src ? show(src) : icon.replaceChildren(letter)));
  img.onerror = () => {
    img.onerror = () => icon.replaceChildren(letter);
    if (shortcut.icon && navigator.onLine) {
      shortcut.icon = '';
      save();
    }
    useBrowserIcon();
  };
  if (shortcut.icon) show(shortcut.icon);
  else useBrowserIcon();
  return li;
}

function panelEl(menu, i) {
  const panel = panelTpl.content.firstElementChild.cloneNode(true);
  panel.dataset.i = i;
  const sub = panel.querySelector('.submenu');
  sub.id = `submenu-${i}`;
  panel.querySelector('.panel-btn').setAttribute('aria-controls', sub.id);
  panel.querySelector('.label').textContent = menu.name;
  const tiles = panel.querySelector('.tiles');
  menu.shortcuts.forEach((s, j) => tiles.append(tileEl(s, j)));
  if (menu.shortcuts.length < MAX_SHORTCUTS) tiles.append(addTpl.content.firstElementChild.cloneNode(true));
  return panel;
}

function setOpen(i) {
  openIndex = i;
  accordion.querySelectorAll('.panel').forEach((panel, k) => {
    const open = k === i;
    panel.classList.toggle('open', open);
    panel.querySelector('.panel-btn').setAttribute('aria-expanded', open);
    panel.querySelector('.submenu').inert = !open;
  });
}

function fitLabels() {
  const max = 487;
  for (const label of accordion.querySelectorAll('.label')) {
    label.style.fontSize = '';
    if (label.offsetHeight > max) label.style.fontSize = `${(80 * max) / label.offsetHeight}px`;
  }
}

function renderMenus() {
  accordion.style.setProperty('--panels', menus.length);
  accordion.replaceChildren(...menus.map(panelEl));
  setOpen(Math.min(openIndex, menus.length - 1));
  fitLabels();
}

accordion.addEventListener('click', (e) => {
  const panel = e.target.closest('.panel');
  if (!panel) return;
  const m = Number(panel.dataset.i);
  if (e.target.closest('.panel-btn')) return setOpen(m);
  if (e.target.closest('.tile-edit, .tile-add')) {
    const j = e.target.closest('li').dataset.j;
    openShortcutDialog(m, j === undefined ? -1 : Number(j));
  }
});

const shortcutDialog = $('shortcut-dialog');
const nameInput = $('sc-name');
const urlInput = $('sc-url');
const removeBtn = $('remove-shortcut');
const saveShortcutBtn = $('save-shortcut');
let editing = { m: 0, j: -1 };

const updateSaveState = () => {
  saveShortcutBtn.disabled = !cleanText(nameInput.value, 24) || !urlInput.value.trim();
};

function openShortcutDialog(m, j) {
  editing = { m, j };
  const s = menus[m].shortcuts[j];
  $('shortcut-title').textContent = s ? 'Edit shortcut' : 'Add shortcut';
  nameInput.value = s?.name ?? '';
  urlInput.value = s?.url ?? '';
  urlInput.setCustomValidity('');
  removeBtn.hidden = !s;
  updateSaveState();
  shortcutDialog.showModal();
}

nameInput.addEventListener('input', updateSaveState);
urlInput.addEventListener('input', () => {
  urlInput.setCustomValidity('');
  updateSaveState();
});

$('shortcut-form').addEventListener('submit', (e) => {
  const url = normalizeUrl(urlInput.value);
  if (!url) {
    e.preventDefault();
    urlInput.setCustomValidity('Enter a valid http or https link.');
    urlInput.reportValidity();
    return;
  }
  const list = menus[editing.m].shortcuts;
  const old = list[editing.j];
  const name = cleanText(nameInput.value, 24);
  if (!name) {
    e.preventDefault();
    return;
  }
  const item = { name, url, icon: old?.url === url ? old.icon : undefined };
  if (editing.j < 0) list.push(item);
  else list[editing.j] = item;
  save();
  renderMenus();
  fillMissingIcons();
});

removeBtn.addEventListener('click', () => {
  menus[editing.m].shortcuts.splice(editing.j, 1);
  save();
  renderMenus();
  shortcutDialog.close();
});

document.addEventListener('click', (e) => e.target.closest('[data-close]')?.closest('dialog').close());

const settings = $('settings');
const menuList = $('menu-list');
const addMenuBtn = $('add-menu');

function renderMenuList() {
  menuList.replaceChildren(...menus.map((menu, i) => {
    const li = document.createElement('li');
    const input = Object.assign(document.createElement('input'), { value: menu.name, maxLength: 12, required: true });
    input.setAttribute('aria-label', `Menu ${i + 1} name`);
    input.addEventListener('change', () => {
      const name = cleanText(input.value, 12);
      input.value = name || menu.name;
      if (!name) return;
      menu.name = name;
      save();
      renderMenus();
    });
    const del = Object.assign(document.createElement('button'), {
      type: 'button', className: 'btn', textContent: 'Delete', disabled: menus.length === 1,
    });
    del.setAttribute('aria-label', `Delete ${menu.name}`);
    del.addEventListener('click', () => {
      const n = menu.shortcuts.length;
      if (n && !confirm(`Delete "${menu.name}" and its ${n} shortcut${n > 1 ? 's' : ''}?`)) return;
      menus.splice(i, 1);
      if (i < openIndex) openIndex--;
      save();
      renderMenus();
      renderMenuList();
    });
    li.append(input, del);
    return li;
  }));
  addMenuBtn.disabled = menus.length >= MAX_MENUS;
}

addMenuBtn.addEventListener('click', () => {
  menus.push({ name: `Menu ${menus.length + 1}`, shortcuts: [] });
  openIndex = menus.length - 1;
  save();
  renderMenus();
  renderMenuList();
  menuList.lastElementChild.querySelector('input').select();
});

const settingsTabs = [...settings.querySelectorAll('[role="tab"]')];

function selectTab(tab) {
  for (const t of settingsTabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !on;
  }
  $('settings-pane').scrollTop = 0;
}

settingsTabs.forEach((tab) => tab.addEventListener('click', () => selectTab(tab)));

settings.querySelector('[role="tablist"]').addEventListener('keydown', (e) => {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const next = settingsTabs[(settingsTabs.indexOf(document.activeElement) + step + settingsTabs.length) % settingsTabs.length];
  selectTab(next);
  next.focus();
});

$('open-settings').addEventListener('click', () => {
  renderMenuList();
  renderBookmarkEditor();
  settings.showModal();
});

const bookmarksBar = $('bookmarks');
const bookmarkFolders = $('bookmark-folders');
const updateBarVisibility = () => {
  bookmarksBar.hidden = !bookmarksBar.querySelector('.bm');
};

function hasUnsavedInput(container) {
  const active = document.activeElement;
  return container.contains(active) && active.tagName === 'INPUT' && active.value !== active.defaultValue;
}

function replaceKeepingFocus(container, nodes, fallback) {
  const active = container.contains(document.activeElement) ? document.activeElement : null;
  container.replaceChildren(...nodes);
  if (!active) return;
  const next = active.dataset.key && container.querySelector(`[data-key="${active.dataset.key}"]`);
  if (!next) return fallback.focus();
  next.focus();
  if (active.tagName === 'INPUT') next.setSelectionRange(active.selectionStart, active.selectionEnd);
}
const FOLDER_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/></svg>';

function bookmarkLink(node, className, depth = 0) {
  const url = normalizeUrl(node.url ?? '');
  if (!url) return null;
  const label = cleanText(node.title, 80) || new URL(url).hostname;
  const a = Object.assign(document.createElement('a'), { className, href: url, target: '_blank', rel: 'noopener noreferrer', title: label });
  a.style.setProperty('--depth', depth);
  const icon = Object.assign(document.createElement('span'), { className: 'bm-icon' });
  browserIcon(url).then((src) => {
    if (src) icon.append(Object.assign(new Image(16, 16), { src, alt: '' }));
  });
  a.append(icon, Object.assign(document.createElement('span'), { className: 'bm-title', textContent: label }));
  return a;
}

function appendFolderItems(menu, children, depth) {
  for (const child of children) {
    if (child.children) {
      if (depth >= 3) continue;
      const heading = Object.assign(document.createElement('div'), { className: 'bm-heading', textContent: cleanText(child.title, 80) || 'Folder' });
      heading.style.setProperty('--depth', depth);
      menu.append(heading);
      appendFolderItems(menu, child.children, depth + 1);
    } else {
      const link = bookmarkLink(child, 'bm-item', depth);
      if (link) menu.append(link);
    }
  }
}

function bookmarkFolder(node, i) {
  const label = cleanText(node.title, 80) || 'Folder';
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'bm bm-folder', title: label });
  button.innerHTML = FOLDER_ICON;
  button.append(Object.assign(document.createElement('span'), { className: 'bm-title', textContent: label }));
  const menu = Object.assign(document.createElement('div'), { className: 'bm-menu', id: `bm-menu-${i}`, popover: 'auto' });
  menu.setAttribute('aria-label', label);
  button.popoverTargetElement = menu;
  button.style.setProperty('anchor-name', `--bm-${i}`);
  menu.style.setProperty('position-anchor', `--bm-${i}`);
  appendFolderItems(menu, node.children ?? [], 0);
  if (!menu.childElementCount) menu.append(Object.assign(document.createElement('p'), { className: 'bm-empty', textContent: 'This folder is empty.' }));
  return [button, menu];
}

async function bookmarksBarNode() {
  const [root] = await chrome.bookmarks.getTree();
  return root.children?.find((node) => node.folderType === 'bookmarks-bar' || node.id === 'toolbar_____') ?? root.children?.[0];
}

async function renderBookmarks() {
  try {
    const bar = await bookmarksBarNode();
    const parts = (bar?.children ?? []).flatMap((node, i) => (node.children ? bookmarkFolder(node, i) : []));
    bookmarkFolders.replaceChildren(...parts);
  } catch (err) {
    console.error(err);
    bookmarkFolders.replaceChildren();
  }
  updateBarVisibility();
}

const bmEditor = $('bm-editor');
const editorNote = (text) => Object.assign(document.createElement('p'), { className: 'note', textContent: text });
const countBookmarks = (node) => node.children.reduce((n, child) => n + (child.children ? countBookmarks(child) : 1), 0);

function saveBookmark(id, changes) {
  chrome.bookmarks.update(id, changes).catch((err) => alert(`The bookmark could not be saved: ${err?.message ?? err}`));
}

function editorField(labelText, value, max, key, commit) {
  const label = document.createElement('label');
  const input = Object.assign(document.createElement('input'), { defaultValue: value, maxLength: max, autocomplete: 'off', spellcheck: false });
  input.dataset.key = key;
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    commit(input);
  });
  input.addEventListener('change', () => commit(input));
  label.append(labelText, input);
  return label;
}

function commitTitle(node, input) {
  const title = cleanText(input.value, 200);
  input.defaultValue = input.value = title || input.defaultValue;
  if (title && title !== node.title) saveBookmark(node.id, { title });
}

function commitUrl(node, input) {
  const url = normalizeUrl(input.value);
  input.setCustomValidity(url ? '' : 'Enter a valid http or https link.');
  if (!url) return input.reportValidity();
  input.defaultValue = input.value = url;
  if (url !== node.url) saveBookmark(node.id, { url });
}

function editorDelete(node, name) {
  const del = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Delete' });
  del.dataset.key = `${node.id}:delete`;
  del.setAttribute('aria-label', `Delete ${name}`);
  del.addEventListener('click', async () => {
    const n = node.children ? countBookmarks(node) : 0;
    const question = node.children
      ? `Delete the folder "${name}"${n ? ` and its ${n} bookmark${n > 1 ? 's' : ''}` : ''}? It is also removed from your browser's bookmarks bar.`
      : `Delete the bookmark "${name}"? It is also removed from your browser's bookmarks.`;
    if (!confirm(question)) return;
    try {
      await (node.children ? chrome.bookmarks.removeTree(node.id) : chrome.bookmarks.remove(node.id));
    } catch (err) {
      alert(`That could not be deleted: ${err?.message ?? err}`);
    }
  });
  return del;
}

function editorLink(node) {
  const name = cleanText(node.title, 200) || node.url;
  const row = Object.assign(document.createElement('li'), { className: 'bm-edit-row' });
  row.append(
    editorField('Name', cleanText(node.title, 200), 200, `${node.id}:title`, (input) => commitTitle(node, input)),
    editorField('Link', node.url, 2048, `${node.id}:url`, (input) => commitUrl(node, input)),
    editorDelete(node, name),
  );
  return row;
}

function editorFolder(node) {
  const name = cleanText(node.title, 200) || 'Folder';
  const group = Object.assign(document.createElement('li'), { className: 'bm-edit-group' });
  const head = Object.assign(document.createElement('div'), { className: 'bm-edit-row bm-edit-head' });
  head.append(editorField('Folder', cleanText(node.title, 200), 200, `${node.id}:title`, (input) => commitTitle(node, input)), editorDelete(node, name));
  const list = Object.assign(document.createElement('ol'), { className: 'bm-edit-list' });
  const items = node.children.filter((child) => child.children || child.url);
  list.append(...items.map((child) => (child.children ? editorFolder(child) : editorLink(child))));
  group.append(head, items.length ? list : editorNote('This folder is empty.'));
  return group;
}

async function renderBookmarkEditor() {
  if (!globalThis.chrome?.bookmarks) {
    bmEditor.replaceChildren(editorNote(isExtension ? 'This browser does not let extensions read bookmarks.' : 'Bookmarks can only be edited when the startpage runs as the browser extension.'));
    return;
  }
  if (hasUnsavedInput(bmEditor)) return;
  let content;
  try {
    const folders = ((await bookmarksBarNode())?.children ?? []).filter((node) => node.children);
    const tree = Object.assign(document.createElement('ol'), { className: 'bm-edit-list bm-edit-tree' });
    tree.append(...folders.map(editorFolder));
    content = folders.length ? tree : editorNote('Your bookmarks bar has no folders. Folders you add in the browser show up here.');
  } catch (err) {
    console.error(err);
    content = editorNote('Bookmarks could not be loaded. Close Settings and open it again to retry.');
  }
  if (!hasUnsavedInput(bmEditor)) replaceKeepingFocus(bmEditor, [content], $('tab-bookmarks'));
}

const TAB_GROUP_COLOURS = {
  grey: '#bdc1c6', blue: '#8ab4f8', red: '#f28b82', yellow: '#fdd663', green: '#81c995',
  pink: '#ff8bcb', purple: '#d7aefb', cyan: '#78d9ec', orange: '#fcad70',
};
const TAB_GROUPS_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="14" height="12"/><path d="M7 4h14v12"/></svg>';
const tabGroupsSlot = $('tab-groups-slot');
let tabGroupsButton = null;
let tabGroupsMenu = null;
let tabGroupsCount = null;

const tabGroupsFailed = (err) => alert(`The tab group could not be changed: ${err?.message ?? err}`);
const menuNote = (text) => Object.assign(document.createElement('p'), { className: 'bm-empty', textContent: text });

function tabGroupAction(text, key, label, run) {
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: text });
  button.dataset.key = key;
  button.setAttribute('aria-label', label);
  button.addEventListener('click', () => Promise.resolve().then(run).catch(tabGroupsFailed));
  return button;
}

function tabGroupTab(tab) {
  const label = cleanText(tab.title, 120) || 'Untitled tab';
  const li = document.createElement('li');
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'bm-item tg-tab', title: label });
  button.dataset.key = `tab:${tab.id}`;
  const icon = Object.assign(document.createElement('span'), { className: 'bm-icon' });
  const pageUrl = normalizeUrl(tab.url ?? '');
  if (pageUrl) browserIcon(pageUrl).then((src) => src && icon.append(Object.assign(new Image(16, 16), { src, alt: '' })));
  button.append(icon, Object.assign(document.createElement('span'), { className: 'bm-title', textContent: label }));
  button.addEventListener('click', () => chrome.tabs.update(tab.id, { active: true })
    .then(() => chrome.windows.update(tab.windowId, { focused: true }))
    .catch((err) => alert(`That tab could not be opened: ${err?.message ?? err}`)));
  li.append(button);
  return li;
}

const MORE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
const SAVED_KEY = /^[\w-]{1,64}$/;
const expandedGroups = new Set();
const tabCount = (n) => `${n} tab${n === 1 ? '' : 's'}`;

function tabGroupRow({ rowKey, title, color, count, open, activate, manage }) {
  const label = title || tabCount(count);
  const meta = open ? `${tabCount(count)} · open` : tabCount(count);
  const row = Object.assign(document.createElement('li'), { className: 'tg-row' });
  row.style.setProperty('--tg', TAB_GROUP_COLOURS[color] ?? TAB_GROUP_COLOURS.grey);

  const main = Object.assign(document.createElement('button'), { type: 'button', className: 'tg-main' });
  main.dataset.key = `${rowKey}:main`;
  main.setAttribute('aria-label', `${open ? 'Go to' : 'Reopen'} ${label}, ${meta}`);
  main.append(
    Object.assign(document.createElement('span'), { className: 'tg-swatch' }),
    Object.assign(document.createElement('span'), { className: 'tg-name', textContent: label }),
    Object.assign(document.createElement('span'), { className: 'tg-meta', textContent: meta }),
  );
  main.addEventListener('click', () => Promise.resolve().then(activate).catch(tabGroupsFailed));

  const panel = Object.assign(document.createElement('div'), { className: 'tg-manage', id: `tg-manage-${rowKey}`, hidden: !expandedGroups.has(rowKey) });
  panel.append(...manage());
  const more = Object.assign(document.createElement('button'), { type: 'button', className: 'tg-more' });
  more.innerHTML = MORE_ICON;
  more.dataset.key = `${rowKey}:more`;
  more.setAttribute('aria-label', `Manage ${label}`);
  more.setAttribute('aria-controls', panel.id);
  more.setAttribute('aria-expanded', !panel.hidden);
  more.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    more.setAttribute('aria-expanded', !panel.hidden);
    if (panel.hidden) expandedGroups.delete(rowKey);
    else expandedGroups.add(rowKey);
  });

  const line = Object.assign(document.createElement('div'), { className: 'tg-line' });
  line.append(main, more);
  row.append(line, panel);
  return row;
}

function openGroupRow(group, tabs, key) {
  const name = cleanText(group.title, 80);
  const shownName = name || tabCount(tabs.length);
  return tabGroupRow({
    rowKey: `g${group.id}`,
    title: name,
    color: group.color,
    count: tabs.length,
    open: true,
    activate: () => chrome.tabs.update(tabs[0].id, { active: true }).then(() => chrome.windows.update(tabs[0].windowId, { focused: true })),
    manage: () => openGroupManager(group, tabs, name, shownName, key),
  });
}

function savedGroupRow(entry) {
  const name = cleanText(entry.title, 80);
  const tabs = (Array.isArray(entry.tabs) ? entry.tabs : [])
    .map((tab) => ({ title: cleanText(tab?.title, 120), url: normalizeUrl(typeof tab?.url === 'string' ? tab.url : '') }))
    .filter((tab) => tab.url);
  const shownName = name || tabCount(tabs.length);
  const color = TAB_GROUP_COLOURS[entry.color] ? entry.color : 'grey';
  const reopen = () => reopenGroup(entry.key, name, color, tabs);
  return tabGroupRow({
    rowKey: `s${entry.key}`,
    title: name,
    color,
    count: tabs.length,
    open: false,
    activate: reopen,
    manage: () => {
      const list = Object.assign(document.createElement('ul'), { className: 'tg-saved-tabs' });
      list.append(...tabs.map((tab) => Object.assign(document.createElement('li'), { textContent: tab.title || new URL(tab.url).hostname, title: tab.url })));
      const actions = Object.assign(document.createElement('div'), { className: 'tg-actions' });
      actions.append(
        Object.assign(document.createElement('span'), { className: 'tg-count', textContent: 'Closed' }),
        tabGroupAction('Reopen', `s${entry.key}:reopen`, `Reopen ${shownName}`, reopen),
        tabGroupAction('Forget', `s${entry.key}:forget`, `Forget ${shownName}`,
          () => confirm(`Forget the closed group "${shownName}"? It is removed from this list. Its tabs are not affected.`) && chrome.storage.local.remove(`group:${entry.key}`)),
      );
      return [list, actions];
    },
  });
}

async function reopenGroup(key, title, color, tabs) {
  if (!tabs.length) {
    alert('This group has no web pages to reopen.');
    return;
  }
  const { windowId } = await chrome.tabs.getCurrent();
  const ids = [];
  for (const tab of tabs) ids.push((await chrome.tabs.create({ url: tab.url, windowId, active: false })).id);
  const groupId = await chrome.tabs.group({ tabIds: ids, createProperties: { windowId } });
  await chrome.storage.session.set({ [`claim:${groupId}`]: key });
  await chrome.tabGroups.update(groupId, { title, color });
  await chrome.tabs.update(ids[0], { active: true });
}

function openGroupManager(group, tabs, name, shownName, key) {
  const nameField = editorField('Name', name, 80, `${group.id}:title`, (input) => {
    const title = cleanText(input.value, 80);
    input.defaultValue = input.value = title;
    if (title !== name) chrome.tabGroups.update(group.id, { title }).catch(tabGroupsFailed);
  });
  nameField.querySelector('input').placeholder = 'Unnamed group';

  const colourField = document.createElement('label');
  const select = document.createElement('select');
  select.dataset.key = `${group.id}:color`;
  select.append(...Object.keys(TAB_GROUP_COLOURS).map((colour) => new Option(colour[0].toUpperCase() + colour.slice(1), colour)));
  select.value = group.color;
  select.addEventListener('change', () => chrome.tabGroups.update(group.id, { color: select.value }).catch(tabGroupsFailed));
  colourField.append('Colour', select);

  const head = Object.assign(document.createElement('div'), { className: 'tg-head' });
  head.append(nameField, colourField);

  const ids = tabs.map((tab) => tab.id);
  const actions = Object.assign(document.createElement('div'), { className: 'tg-actions' });
  actions.append(
    Object.assign(document.createElement('span'), { className: 'tg-count', textContent: 'Open' }),
    tabGroupAction(group.collapsed ? 'Expand' : 'Collapse', `${group.id}:collapse`, `${group.collapsed ? 'Expand' : 'Collapse'} ${shownName}`,
      () => chrome.tabGroups.update(group.id, { collapsed: !group.collapsed })),
    tabGroupAction('Ungroup', `${group.id}:ungroup`, `Ungroup ${shownName}`, () => chrome.tabs.ungroup(ids)),
    tabGroupAction('Close', `${group.id}:close`, `Close ${shownName}`,
      () => confirm(`Close the group "${shownName}" and its ${tabCount(ids.length)}? It stays in this list so you can reopen it.`) && chrome.tabs.remove(ids)),
    tabGroupAction('Delete', `${group.id}:delete`, `Delete ${shownName}`, async () => {
      if (!confirm(`Delete the group "${shownName}"? Its ${tabCount(ids.length)} close and it is removed from this list.`)) return;
      await chrome.tabs.remove(ids);
      if (key) await chrome.storage.local.remove(`group:${key}`);
    }),
  );

  const list = Object.assign(document.createElement('ul'), { className: 'tg-tabs' });
  list.append(...tabs.map(tabGroupTab));
  return [head, actions, list];
}

async function renderTabGroups() {
  if (hasUnsavedInput(tabGroupsMenu)) return;
  let content;
  try {
    const [groups, tabs, stored, session] = await Promise.all([
      chrome.tabGroups.query({}), chrome.tabs.query({}), chrome.storage.local.get(null), chrome.storage.session.get('live'),
    ]);
    const byGroup = Map.groupBy(tabs.filter((tab) => tab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE), (tab) => tab.groupId);
    const open = groups
      .filter((group) => byGroup.has(group.id))
      .sort((a, b) => a.windowId - b.windowId || byGroup.get(a.id)[0].index - byGroup.get(b.id)[0].index);
    const openKeys = new Set(open.map((group) => session.live?.[group.id]));
    const closed = Object.entries(stored)
      .filter(([storeKey, entry]) => storeKey.startsWith('group:') && SAVED_KEY.test(entry?.key) && !entry.open && !openKeys.has(entry.key))
      .map(([, entry]) => entry)
      .sort((a, b) => (Number(b.closedAt) || 0) - (Number(a.closedAt) || 0));
    tabGroupsCount.textContent = open.length + closed.length;
    const rows = [...open.map((group) => openGroupRow(group, byGroup.get(group.id), session.live?.[group.id])), ...closed.map(savedGroupRow)];
    const list = Object.assign(document.createElement('ul'), { className: 'tg-list' });
    list.append(...rows);
    content = rows.length
      ? [list]
      : [menuNote('No tab groups yet. Group some tabs in the browser and they show up here, and stay listed after you close them.')];
  } catch (err) {
    console.error(err);
    content = [menuNote('Tab groups could not be loaded. Open a new tab to try again.')];
  }
  if (!hasUnsavedInput(tabGroupsMenu)) replaceKeepingFocus(tabGroupsMenu, content, tabGroupsButton);
}

if (globalThis.chrome?.tabGroups) {
  tabGroupsButton = Object.assign(document.createElement('button'), { type: 'button', className: 'bm bm-folder', title: 'Tab groups' });
  tabGroupsButton.innerHTML = TAB_GROUPS_ICON;
  tabGroupsCount = Object.assign(document.createElement('span'), { className: 'bm-count' });
  tabGroupsButton.append(Object.assign(document.createElement('span'), { className: 'bm-title', textContent: 'Tab groups' }), tabGroupsCount);
  tabGroupsMenu = Object.assign(document.createElement('div'), { className: 'bm-menu tg-menu', id: 'tab-groups-menu', popover: 'auto' });
  tabGroupsMenu.setAttribute('aria-label', 'Tab groups');
  tabGroupsMenu.append(menuNote('Loading tab groups...'));
  tabGroupsButton.popoverTargetElement = tabGroupsMenu;
  tabGroupsButton.style.setProperty('anchor-name', '--tab-groups');
  tabGroupsMenu.style.setProperty('position-anchor', '--tab-groups');
  tabGroupsSlot.append(tabGroupsButton, tabGroupsMenu);
  updateBarVisibility();

  let tabGroupsTimer = 0;
  const queueTabGroups = () => {
    clearTimeout(tabGroupsTimer);
    tabGroupsTimer = setTimeout(renderTabGroups, 150);
  };
  for (const event of ['onCreated', 'onUpdated', 'onRemoved', 'onMoved']) chrome.tabGroups[event]?.addListener(queueTabGroups);
  for (const event of ['onCreated', 'onRemoved', 'onAttached', 'onDetached', 'onMoved']) chrome.tabs[event]?.addListener(queueTabGroups);
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if ('title' in info || 'url' in info || 'groupId' in info) queueTabGroups();
  });
  chrome.storage.onChanged.addListener(queueTabGroups);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) renderTabGroups();
  });
  renderTabGroups();
}

if (globalThis.chrome?.bookmarks) {
  let bookmarksTimer = 0;
  const queueBookmarks = () => {
    clearTimeout(bookmarksTimer);
    bookmarksTimer = setTimeout(() => {
      renderBookmarks();
      if (settings.open) renderBookmarkEditor();
    }, 150);
  };
  for (const event of ['onCreated', 'onRemoved', 'onChanged', 'onMoved', 'onChildrenReordered', 'onImportEnded']) chrome.bookmarks[event]?.addListener(queueBookmarks);
  renderBookmarks();
}

renderMenus();
document.fonts.ready.then(fitLabels);
fillMissingIcons();
