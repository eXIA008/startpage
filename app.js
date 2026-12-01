const MAX_MENUS = 5;
const MAX_SHORTCUTS = 8;
const $ = (id) => document.getElementById(id);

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
  const list = keys.result.map((id, i) => ({ id, ...values.result[i] })).filter((img) => img.kind === kind);
  return { list, selected: selected.result ?? null };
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
  background(url) {
    document.body.style.backgroundImage = url ? `url("${url}")` : '';
  },
};

function thumbItem(kind, { id = null, blob, name, upload }, selected) {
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
  thumb.dataset.id = id ?? '';
  thumb.setAttribute('aria-pressed', id === selected);
  if (!blob) {
    frame.classList.add('thumb-default');
    return item;
  }
  frame.append(Object.assign(new Image(240, 150), { src: trackUrl(kind, blob), alt: '' }));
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
  if (kind === 'background') items.push({ name: 'Default' });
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
  try {
    const { list, selected } = await readImages(kind);
    const current = list.find((img) => img.id === selected);
    applyImage[kind](current && trackUrl(kind, current.blob));
    renderGallery(kind, list, selected);
  } catch (err) {
    console.error(err);
    applyImage[kind](null);
  }
  oldUrls.forEach((url) => URL.revokeObjectURL(url));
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
  const id = thumb.dataset.id === '' ? null : Number(thumb.dataset.id);
  idb('readwrite', (kv) => (id === null ? kv.delete(kind) : kv.put(id, kind)))
    .then(() => refreshImages(kind))
    .catch((err) => alert(`That image could not be selected: ${err?.message ?? err}`));
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  const kind = uploadKind;
  fileInput.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    alert('Choose an image file.');
    return;
  }
  try {
    await idb('readwrite', (kv, images) => {
      images.add({ kind, blob: file }).onsuccess = (added) => kv.put(added.target.result, kind);
    });
  } catch (err) {
    alert(`The image could not be saved: ${err?.message ?? err}`);
    return;
  }
  refreshImages(kind);
});

navigator.storage?.persist?.();
refreshImages('photo');
refreshImages('background');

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

function loadMenus() {
  try {
    const saved = JSON.parse(localStorage.getItem('menus'));
    if (Array.isArray(saved) && saved.length) return saved;
  } catch {}
  return DEFAULT_MENUS;
}

function save() {
  try {
    localStorage.setItem('menus', JSON.stringify(menus));
  } catch (err) {
    alert(`Changes could not be saved: ${err?.message ?? err}`);
  }
}

function normalizeUrl(input) {
  const s = input.trim();
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(s) ? s : `https://${s}`);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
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

function tileEl(shortcut, j) {
  const li = tileTpl.content.firstElementChild.cloneNode(true);
  li.dataset.j = j;
  const a = li.querySelector('.tile');
  a.href = shortcut.url;
  li.querySelector('.tile-name').textContent = shortcut.name;
  li.querySelector('.tile-edit').setAttribute('aria-label', `Edit ${shortcut.name}`);
  const icon = li.querySelector('.tile-icon');
  if (isExtension) {
    const img = new Image(32, 32);
    img.alt = '';
    img.src = chrome.runtime.getURL(`/_favicon/?${new URLSearchParams({ pageUrl: shortcut.url, size: '32' })}`);
    icon.append(img);
  } else {
    icon.textContent = shortcut.name.trim()[0] ?? '';
  }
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
  const max = 491;
  for (const label of accordion.querySelectorAll('.label')) {
    label.style.fontSize = '';
    if (label.offsetHeight > max) label.style.fontSize = `${(80 * max) / label.offsetHeight}px`;
  }
}

function renderMenus() {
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
let editing = { m: 0, j: -1 };

function openShortcutDialog(m, j) {
  editing = { m, j };
  const s = menus[m].shortcuts[j];
  $('shortcut-title').textContent = s ? 'Edit shortcut' : 'Add shortcut';
  nameInput.value = s?.name ?? '';
  urlInput.value = s?.url ?? '';
  urlInput.setCustomValidity('');
  removeBtn.hidden = !s;
  shortcutDialog.showModal();
}

urlInput.addEventListener('input', () => urlInput.setCustomValidity(''));

$('shortcut-form').addEventListener('submit', (e) => {
  const url = normalizeUrl(urlInput.value);
  if (!url) {
    e.preventDefault();
    urlInput.setCustomValidity('Enter a valid http or https link.');
    urlInput.reportValidity();
    return;
  }
  const list = menus[editing.m].shortcuts;
  const item = { name: nameInput.value.trim(), url };
  if (editing.j < 0) list.push(item);
  else list[editing.j] = item;
  save();
  renderMenus();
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
      const name = input.value.trim();
      if (!name) { input.value = menu.name; return; }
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
  settings.showModal();
});

renderMenus();
document.fonts.ready.then(fitLabels);
