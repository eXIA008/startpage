const isWeb = (url) => typeof url === 'string' && /^https?:\/\//i.test(url) && url.length <= 2048;
const tabUrl = (tab) => (isWeb(tab.url) ? tab.url : tab.pendingUrl);
const snapshot = (tabs) => tabs
  .map((tab) => ({ title: (tab.title ?? '').slice(0, 200), url: tabUrl(tab) }))
  .filter((tab) => isWeb(tab.url))
  .slice(0, 100);
const overlap = (a, b) => {
  const urls = new Set(a.map((tab) => tab.url));
  return b.filter((tab) => urls.has(tab.url)).length;
};

function pickClosed(group, snap, pool) {
  const title = group.title ?? '';
  return pool
    .filter((entry) => entry.title === title && (title || entry.color === group.color))
    .map((entry) => ({ entry, shared: overlap(entry.tabs, snap), sameColour: Number(entry.color === group.color) }))
    .filter((candidate) => candidate.shared > 0)
    .sort((a, b) => b.shared - a.shared || b.sameColour - a.sameColour || (Number(b.entry.closedAt) || 0) - (Number(a.entry.closedAt) || 0))[0]?.entry;
}

async function sync() {
  const [groups, tabs, stored, session] = await Promise.all([
    chrome.tabGroups.query({}), chrome.tabs.query({}), chrome.storage.local.get(null), chrome.storage.session.get(null),
  ]);
  const saved = new Map(Object.entries(stored).filter(([key]) => key.startsWith('group:')).map(([, entry]) => [entry.key, entry]));
  const live = session.live ?? {};
  const claims = Object.fromEntries(Object.entries(session).filter(([key]) => key.startsWith('claim:')).map(([key, value]) => [key.slice(6), value]));
  const byGroup = Map.groupBy(tabs.filter((tab) => tab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE), (tab) => tab.groupId);
  const openIds = new Set(groups.map((group) => group.id));
  const tabIds = new Set(tabs.map((tab) => tab.id));
  const writes = {};
  const removals = [];

  for (const [id, key] of Object.entries(live)) {
    const entry = saved.get(key);
    if (openIds.has(Number(id)) || !entry) continue;
    if (entry.tabIds?.some((tabId) => tabIds.has(tabId))) {
      removals.push(`group:${key}`);
      saved.delete(key);
    } else {
      writes[`group:${key}`] = { ...entry, open: false, tabIds: [], closedAt: Date.now() };
    }
  }

  const nextLive = {};
  const taken = new Set();
  const unmatched = [];
  for (const group of groups) {
    const key = live[group.id] ?? claims[group.id];
    if (key) {
      nextLive[group.id] = key;
      taken.add(key);
    } else {
      unmatched.push(group);
    }
  }
  const snaps = new Map(unmatched.map((group) => [group.id, snapshot(byGroup.get(group.id) ?? [])]));
  const bestShared = (group) => Math.max(0, ...[...saved.values()].map((entry) => overlap(entry.tabs, snaps.get(group.id))));
  unmatched.sort((a, b) => bestShared(b) - bestShared(a));
  for (const group of unmatched) {
    const snap = snaps.get(group.id);
    if (!snap.length) continue;
    const pool = [...saved.values()].filter((entry) => !taken.has(entry.key));
    const key = pickClosed(group, snap, pool)?.key ?? crypto.randomUUID();
    nextLive[group.id] = key;
    taken.add(key);
  }

  for (const entry of saved.values()) {
    if (entry.open && !taken.has(entry.key)) writes[`group:${entry.key}`] ??= { ...entry, open: false, tabIds: [], closedAt: Date.now() };
  }

  for (const group of groups) {
    const key = nextLive[group.id];
    if (!key) continue;
    const groupTabs = byGroup.get(group.id) ?? [];
    const previous = saved.get(key);
    const snap = snapshot(groupTabs);
    const entry = {
      key,
      title: (group.title ?? '').slice(0, 200),
      color: group.color,
      tabs: snap.length ? snap : previous?.tabs ?? [],
      tabIds: groupTabs.map((tab) => tab.id),
      open: true,
      closedAt: 0,
    };
    if (JSON.stringify(entry) !== JSON.stringify(previous)) writes[`group:${key}`] = entry;
    else delete writes[`group:${key}`];
  }

  await chrome.storage.session.set({ live: nextLive });
  const usedClaims = Object.keys(claims).map((id) => `claim:${id}`);
  if (usedClaims.length) await chrome.storage.session.remove(usedClaims);
  if (removals.length) await chrome.storage.local.remove(removals);
  if (Object.keys(writes).length) await chrome.storage.local.set(writes);
}

let timer = 0;
let running = Promise.resolve();
const queue = () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    running = running.then(sync).catch((err) => console.error(err));
  }, 400);
};

if (globalThis.chrome?.tabGroups) {
  for (const event of ['onCreated', 'onUpdated', 'onRemoved', 'onMoved']) chrome.tabGroups[event].addListener(queue);
  for (const event of ['onCreated', 'onAttached', 'onDetached', 'onMoved', 'onReplaced']) chrome.tabs[event].addListener(queue);
  chrome.tabs.onRemoved.addListener((tabId, info) => {
    if (!info.isWindowClosing) queue();
  });
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if ('title' in info || 'url' in info || 'groupId' in info) queue();
  });
  chrome.runtime.onStartup.addListener(queue);
  chrome.runtime.onInstalled.addListener(queue);
  queue();
}
