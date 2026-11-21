/* NovaTech Assist - frontend behaviour. Plain JavaScript, no libraries. */

'use strict';

/* ------------------------------------------------------------------ */
/* Constants and application state                                     */
/* ------------------------------------------------------------------ */

const ENDPOINTS = {
  chat: '/api/chat',
  chatStream: '/api/chat/stream',
  reset: '/api/chat/reset',
  health: '/api/health',
  feedback: '/api/feedback',
  feedbackStats: '/api/feedback/stats',
};

const DOC_ENDPOINTS = {
  list: '/api/documents',
  upload: '/api/documents/upload',
  reindex: '/api/documents/reindex',
};

const KNOWLEDGE_ENDPOINT = '/api/knowledge';

const SESSION_KEY = 'assistSessionId';
const LEGACY_RECENT_KEY = 'recentChats';
const HISTORY_KEY = 'chatHistory';
const TEXT_SIZE_KEY = 'textSize';
const THEME_KEY = 'theme';
const ADMIN_TOKEN_KEY = 'assistAdminToken';
const MAX_RECENT = 5;
const MAX_HISTORY = 20;
const ERROR_TEXT = 'Sorry, something went wrong. Please try again.';
const TEXT_SIZES = { Small: '13px', Medium: '14px', Large: '16px' };
const THEME_CHOICES = ['System', 'Light', 'Dark'];

/** Stable id -> element id for the small view switcher. */
const VIEW_IDS = {
  Chat: 'chatView',
  History: 'historyView',
  'Knowledge base': 'knowledgeView',
  Settings: 'settingsView',
  Documents: 'documentsView',
};

/** @type {string | null} Session id is kept in memory and in sessionStorage. */
let sessionId = sessionStorage.getItem(SESSION_KEY) || null;
let waiting = false;
let titleLocked = false;
let typingRow = null;
let toastTimer = null;

/** @type {keyof VIEW_IDS} Currently visible main view. */
let currentView = 'Chat';
/** @type {{role: string, text: string, sources: string[]}[]} Active chat, mirrored for history. */
let conversation = [];
let historyQuery = '';
let knowledgeQuery = '';
/** @type {{name: string, title: string, summary: string}[]} */
let knowledgeItems = [];
let knowledgeLoading = false;
/** @type {boolean} Whether the admin panel has been unlocked in this tab. */
let docsUnlocked = false;
/** @type {number} Nested busy counter; > 0 disables document controls. */
let docsBusyCount = 0;
/** @type {string | null} File queued for deletion. */
let pendingDeleteName = null;
/** @type {ReturnType<typeof setTimeout> | null} Status-line hide timer. */
let statusTimer = null;

/** Streaming state. */
let streaming = false;
/** @type {AbortController | null} */
let streamAbort = null;
let streamBuffer = '';
/** @type {HTMLElement | null} */
let streamBubble = null;
/** @type {HTMLElement | null} Persistent text container for the active answer. */
let streamTextNode = null;
/** @type {HTMLElement | null} Single cursor for the active answer. */
let streamCursor = null;
/** @type {string[]} */
let streamSources = [];
/** @type {string | null} Conversation id queued for deletion. */
let pendingDeleteId = null;
/** @type {HTMLElement | null} Modal currently open, used for focus handling. */
let activeModal = null;
/** @type {HTMLElement | null} Element focused before a modal opened. */
let modalReturnFocus = null;
/** @type {'System' | 'Light' | 'Dark'} Saved appearance preference. */
let themePreference = 'System';
/** @type {Map<string, object>} Answer metadata by bot message id. */
const messageMeta = new Map();
/** @type {HTMLButtonElement | null} Currently highlighted source chip. */
let activeSourceChip = null;
/** @type {string | null} File shown in the source preview. */
let sourcePreviewName = null;
/** @type {number} Guards against an older preview request arriving last. */
let sourceRequestId = 0;

/** Raised when the server rejects the admin token; callers then stay locked. */
class AdminAuthError extends Error {
  constructor() {
    super('Invalid admin token');
    this.name = 'AdminAuthError';
  }
}

const el = {
  backdrop: document.getElementById('sidebarBackdrop'),
  menuBtn: document.getElementById('menuBtn'),
  newChatBtn: document.getElementById('newChatBtn'),
  userAvatar: document.getElementById('userAvatar'),
  userName: document.getElementById('userName'),
  recentList: document.getElementById('recentList'),
  toast: document.getElementById('toast'),
  chatTitle: document.getElementById('chatTitle'),
  healthBadge: document.getElementById('healthBadge'),
  healthText: document.getElementById('healthText'),
  messages: document.getElementById('messages'),
  messagesInner: document.getElementById('messagesInner'),
  welcome: document.getElementById('welcome'),
  welcomeGreeting: document.getElementById('welcomeGreeting'),
  sourcePanel: document.getElementById('sourcePanel'),
  sourceBackdrop: document.getElementById('sourceBackdrop'),
  sourcePanelBody: document.getElementById('sourcePanelBody'),
  closeSourcePanelBtn: document.getElementById('closeSourcePanelBtn'),
  themeToggle: document.getElementById('themeToggle'),
  themeToggleLabel: document.getElementById('themeToggleLabel'),
  form: document.getElementById('chatForm'),
  input: document.getElementById('messageInput'),
  sendBtn: document.getElementById('sendBtn'),

  chatView: document.getElementById('chatView'),
  documentsView: document.getElementById('documentsView'),
  docsMenuBtn: document.getElementById('docsMenuBtn'),
  adminLock: document.getElementById('adminLock'),
  adminTokenInput: document.getElementById('adminToken'),
  unlockBtn: document.getElementById('unlockBtn'),
  lockMessage: document.getElementById('lockMessage'),
  documentsPanel: document.getElementById('documentsPanel'),
  fileInput: document.getElementById('fileInput'),
  uploadBtn: document.getElementById('uploadBtn'),
  reindexBtn: document.getElementById('reindexBtn'),
  dropZone: document.getElementById('dropZone'),
  docsStatus: document.getElementById('docsStatus'),
  docsError: document.getElementById('docsError'),
  docsList: document.getElementById('docsList'),
  docsEmpty: document.getElementById('docsEmpty'),
  previewModal: document.getElementById('previewModal'),
  previewTitle: document.getElementById('previewTitle'),
  previewContent: document.getElementById('previewContent'),
  closePreviewBtn: document.getElementById('closePreviewBtn'),
  confirmModal: document.getElementById('confirmModal'),
  confirmText: document.getElementById('confirmText'),
  closeConfirmBtn: document.getElementById('closeConfirmBtn'),
  cancelDeleteBtn: document.getElementById('cancelDeleteBtn'),
  confirmDeleteBtn: document.getElementById('confirmDeleteBtn'),

  historyView: document.getElementById('historyView'),
  historyMenuBtn: document.getElementById('historyMenuBtn'),
  historySearch: document.getElementById('historySearch'),
  historyList: document.getElementById('historyList'),
  historyEmpty: document.getElementById('historyEmpty'),
  historyConfirmModal: document.getElementById('historyConfirmModal'),
  historyConfirmText: document.getElementById('historyConfirmText'),
  closeHistoryConfirmBtn: document.getElementById('closeHistoryConfirmBtn'),
  cancelHistoryDeleteBtn: document.getElementById('cancelHistoryDeleteBtn'),
  confirmHistoryDeleteBtn: document.getElementById('confirmHistoryDeleteBtn'),

  knowledgeView: document.getElementById('knowledgeView'),
  knowledgeMenuBtn: document.getElementById('knowledgeMenuBtn'),
  knowledgeSearch: document.getElementById('knowledgeSearch'),
  knowledgeStatus: document.getElementById('knowledgeStatus'),
  knowledgeError: document.getElementById('knowledgeError'),
  knowledgeErrorText: document.getElementById('knowledgeErrorText'),
  knowledgeRetryBtn: document.getElementById('knowledgeRetryBtn'),
  knowledgeGrid: document.getElementById('knowledgeGrid'),
  knowledgeEmpty: document.getElementById('knowledgeEmpty'),
  knowledgeModal: document.getElementById('knowledgeModal'),
  knowledgeModalTitle: document.getElementById('knowledgeModalTitle'),
  knowledgeContent: document.getElementById('knowledgeContent'),
  closeKnowledgeModalBtn: document.getElementById('closeKnowledgeModalBtn'),
  closeKnowledgeModalFooterBtn: document.getElementById('closeKnowledgeModalFooterBtn'),

  settingsView: document.getElementById('settingsView'),
  settingsMenuBtn: document.getElementById('settingsMenuBtn'),
  themeSelect: document.getElementById('themeSelect'),
  textSize: document.getElementById('textSize'),
  clearHistoryBtn: document.getElementById('clearHistoryBtn'),
  systemStatusValue: document.getElementById('systemStatusValue'),
  systemModelValue: document.getElementById('systemModelValue'),
  systemChunksValue: document.getElementById('systemChunksValue'),
  systemFeedbackValue: document.getElementById('systemFeedbackValue'),
  systemError: document.getElementById('systemError'),
  refreshStatusBtn: document.getElementById('refreshStatusBtn'),
  clearHistoryModal: document.getElementById('clearHistoryModal'),
  closeClearHistoryBtn: document.getElementById('closeClearHistoryBtn'),
  cancelClearHistoryBtn: document.getElementById('cancelClearHistoryBtn'),
  confirmClearHistoryBtn: document.getElementById('confirmClearHistoryBtn'),
};

/* ------------------------------------------------------------------ */
/* Full conversation history and preference storage                    */
/* All access is guarded so private browsing cannot break the app.      */
/* ------------------------------------------------------------------ */

/** Remove the superseded recent-chats key once at startup. */
function removeLegacyRecentKey() {
  try {
    localStorage.removeItem(LEGACY_RECENT_KEY);
  } catch {
    /* Storage disabled: nothing to remove. */
  }
}

/** Keep malformed localStorage data from breaking the message renderer. */
function normalizeMessages(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => item && (item.role === 'user' || item.role === 'bot'))
    .map((item) => ({
      role: item.role,
      text: typeof item.text === 'string' ? item.text : '',
      sources: Array.isArray(item.sources) ? item.sources.map(String) : [],
      id: typeof item.id === 'string' ? item.id : '',
      question: typeof item.question === 'string' ? item.question : '',
      rating: item.rating === 'up' || item.rating === 'down' ? item.rating : null,
    }));
}

/** @returns {{id: string, title: string, updatedAt: string, messages: object[]}[]} */
function readChatHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === 'object' && item.id)
      .map((item) => ({
        id: String(item.id),
        title: typeof item.title === 'string' ? item.title : 'Untitled conversation',
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : '',
        messages: normalizeMessages(item.messages),
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, MAX_HISTORY);
  } catch {
    return [];
  }
}

function writeChatHistory(items) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, MAX_HISTORY)));
  } catch {
    /* Storage disabled: conversations simply will not persist. */
  }
}

/** Create a local id only when the server has not issued one yet. */
function ensureSessionId() {
  if (!sessionId) {
    sessionId = `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
  storeSession(sessionId);
  return sessionId;
}

/** Update the entry for this session in place; never create duplicates. */
function saveCurrentChat() {
  const id = ensureSessionId();
  const firstUser = conversation.find((item) => item.role === 'user');
  const title = truncate(firstUser ? firstUser.text : 'Untitled conversation', 40);
  const entry = {
    id,
    title,
    updatedAt: new Date().toISOString(),
    messages: conversation.map((item) => ({
      role: item.role,
      text: item.text,
      sources: [...item.sources],
      id: item.role === 'bot' ? (item.id || '') : undefined,
      question: item.role === 'bot' ? (item.question || '') : undefined,
      rating: item.role === 'bot' ? (item.rating || null) : undefined,
    })),
  };
  updateDocumentTitle();
  writeChatHistory([entry, ...readChatHistory().filter((item) => item.id !== id)]);
  renderRecent();
  if (currentView === 'History') renderHistory();
}

function deleteChatHistory(id) {
  if (!id) return;
  writeChatHistory(readChatHistory().filter((item) => item.id !== id));
  if (pendingDeleteId === id) pendingDeleteId = null;
  renderRecent();
  renderHistory();
}

/** @returns {'Small' | 'Medium' | 'Large'} Saved text size, defaulting to Medium. */
function readTextSize() {
  try {
    const value = localStorage.getItem(TEXT_SIZE_KEY);
    return Object.prototype.hasOwnProperty.call(TEXT_SIZES, value) ? value : 'Medium';
  } catch {
    return 'Medium';
  }
}

/** Apply the text size through a root CSS variable and remember the choice. */
function applyTextSize(size) {
  const choice = Object.prototype.hasOwnProperty.call(TEXT_SIZES, size) ? size : 'Medium';
  document.documentElement.style.setProperty('--base-font-size', TEXT_SIZES[choice]);
  el.textSize.value = choice;
  try {
    localStorage.setItem(TEXT_SIZE_KEY, choice);
  } catch {
    /* Storage disabled: the size still applies for this page load. */
  }
}

/** Generate a UUID for a bot message, with an offline fallback. */
function createId() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    const value = character === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

/* ------------------------------------------------------------------ */
/* Appearance: theme preference, toggle and system-scheme sync          */
/* ------------------------------------------------------------------ */

/** @returns {'System' | 'Light' | 'Dark'} Saved theme, defaulting to System. */
function readThemePreference() {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return THEME_CHOICES.includes(value) ? value : 'System';
  } catch {
    return 'System';
  }
}

function prefersDarkScheme() {
  return Boolean(window.matchMedia
    && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

/** @returns {'light' | 'dark'} The theme currently painted on the page. */
function currentResolvedTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

/** Apply the theme to the root element and keep the header/select controls in sync. */
function applyTheme(preference, persist = true) {
  themePreference = THEME_CHOICES.includes(preference) ? preference : 'System';
  const resolved = themePreference === 'System'
    ? (prefersDarkScheme() ? 'dark' : 'light')
    : themePreference.toLowerCase();
  document.documentElement.setAttribute('data-theme', resolved);

  const isDark = resolved === 'dark';
  el.themeToggle.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  el.themeToggleLabel.textContent = isDark ? 'Light' : 'Dark';
  el.themeSelect.value = themePreference;

  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, themePreference);
    } catch {
      /* Storage disabled: the theme still applies for this page load. */
    }
  }
}

function toggleTheme() {
  applyTheme(currentResolvedTheme() === 'dark' ? 'Light' : 'Dark');
}

/* ------------------------------------------------------------------ */
/* Skeleton placeholders                                                */
/* ------------------------------------------------------------------ */

/** Create one grey placeholder line or block. */
function createSkeletonPiece(kind, width = '') {
  const piece = document.createElement('span');
  piece.className = `skeleton skeleton-${kind} ${width}`.trim();
  return piece;
}

/** Six shimmer cards while the knowledge catalogue is loading. */
function renderKnowledgeSkeletons() {
  el.knowledgeGrid.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (let index = 0; index < 6; index += 1) {
    const card = document.createElement('div');
    card.className = 'skeleton-card';
    card.setAttribute('aria-hidden', 'true');
    card.append(
      createSkeletonPiece('line', 'wide'),
      createSkeletonPiece('line', 'medium'),
      createSkeletonPiece('line', 'wide'),
      createSkeletonPiece('line', 'narrow')
    );
    fragment.append(card);
  }
  el.knowledgeGrid.append(fragment);
  el.knowledgeEmpty.hidden = true;
}

/** Three shimmer rows for History and Documents lists. */
function renderSkeletonRows(container) {
  const wrapper = document.createElement('div');
  wrapper.className = 'skeleton-rows';
  wrapper.setAttribute('aria-hidden', 'true');
  for (let index = 0; index < 3; index += 1) {
    const row = document.createElement('div');
    row.className = 'skeleton-row';
    const lines = document.createElement('div');
    lines.append(
      createSkeletonPiece('line', 'wide'),
      createSkeletonPiece('line', 'medium')
    );
    row.append(createSkeletonPiece('block'), lines);
    wrapper.append(row);
  }
  container.replaceChildren(wrapper);
}

/** Four shimmer lines while a source document is loading. */
function renderSourceSkeleton() {
  el.sourcePanelBody.replaceChildren();
  const wrapper = document.createElement('div');
  wrapper.className = 'source-skeletons';
  wrapper.setAttribute('aria-hidden', 'true');
  for (let index = 0; index < 4; index += 1) {
    wrapper.append(createSkeletonPiece('line', index % 2 ? 'medium' : 'wide'));
  }
  el.sourcePanelBody.append(wrapper);
}

/** @returns {string} Admin token from this tab's sessionStorage only. */
function readAdminToken() {
  try {
    return sessionStorage.getItem(ADMIN_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

/** @param {string} token Token kept only for the current browser tab. */
function saveAdminToken(token) {
  try {
    sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
  } catch {
    /* Storage disabled: the unlocked panel still works until reload. */
  }
}

function clearAdminToken() {
  try {
    sessionStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    /* Storage disabled: nothing to clear. */
  }
}

function truncate(text, limit) {
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

/** Set the avatar from the displayed user name; textContent escapes the character. */
function setUserAvatarInitial() {
  const name = el.userName.textContent.trim();
  const first = Array.from(name)[0] || '';
  el.userAvatar.textContent = first.toUpperCase();
}

/** @returns {{id: string, title: string, updatedAt: string, messages: object[]}[]} Up to five unique-title chats. */
function getUniqueRecentChats() {
  const seenTitles = new Set();
  return readChatHistory()
    .filter((item) => {
      // History is already newest first, so the first match is the most recent.
      if (seenTitles.has(item.title)) return false;
      seenTitles.add(item.title);
      return true;
    })
    .slice(0, MAX_RECENT);
}

/* ------------------------------------------------------------------ */
/* Sidebar: recent chats and drawer                                     */
/* ------------------------------------------------------------------ */

function renderRecent() {
  const items = getUniqueRecentChats();
  el.recentList.replaceChildren();

  if (!items.length) {
    const empty = document.createElement('li');
    empty.className = 'recent-empty';
    empty.textContent = 'No recent chats';
    el.recentList.append(empty);
    return;
  }

  items.forEach((item) => {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'recent-item';
    button.textContent = truncate(item.title, 42);
    button.title = item.title;
    if (item.id === sessionId) button.classList.add('is-active');
    button.addEventListener('click', () => restoreConversation(item.id));
    row.append(button);
    el.recentList.append(row);
  });
}

/* ------------------------------------------------------------------ */
/* History view                                                        */
/* ------------------------------------------------------------------ */

function createHistoryButton(label, ariaLabel, action, id, className) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `history-btn ${className}`;
  button.textContent = label;
  button.setAttribute('aria-label', ariaLabel);
  button.dataset.action = action;
  button.dataset.id = id;
  return button;
}

/** Rebuild the History cards from localStorage, applying the title filter. */
function renderHistory() {
  const all = readChatHistory();
  const query = historyQuery.trim().toLowerCase();
  const items = query ? all.filter((item) => item.title.toLowerCase().includes(query)) : all;

  el.historyList.replaceChildren();
  el.historyEmpty.hidden = items.length > 0;
  if (!items.length) {
    el.historyEmpty.textContent = all.length
      ? 'No conversations match your search.'
      : 'No conversations yet. Start a chat to see it here.';
    return;
  }

  items.forEach((item) => {
    const card = document.createElement('article');
    card.className = 'history-card';

    const main = document.createElement('div');
    main.className = 'history-card-main';
    const title = document.createElement('h3');
    title.className = 'history-card-title';
    title.textContent = item.title;
    const meta = document.createElement('p');
    meta.className = 'history-card-meta';
    const count = item.messages.length;
    meta.textContent = `${formatDate(item.updatedAt)} • ${count} ${count === 1 ? 'message' : 'messages'}`;
    main.append(title, meta);

    const actions = document.createElement('div');
    actions.className = 'history-actions';
    actions.append(
      createHistoryButton('Open', `Open conversation: ${item.title}`, 'open', item.id, 'btn-yellow'),
      createHistoryButton('Delete', `Delete conversation: ${item.title}`, 'delete', item.id, 'btn-white')
    );

    card.append(main, actions);
    el.historyList.append(card);
  });
}

function askDeleteHistory(id) {
  const chat = readChatHistory().find((item) => item.id === id);
  if (!chat) return;
  pendingDeleteId = id;
  el.historyConfirmText.textContent = `Delete "${chat.title}"? This cannot be undone.`;
  openModal(el.historyConfirmModal);
}

function cancelHistoryDelete() {
  pendingDeleteId = null;
  closeModal(el.historyConfirmModal);
}

function confirmDeleteHistory() {
  const id = pendingDeleteId;
  closeModal(el.historyConfirmModal);
  if (!id) return;
  deleteChatHistory(id);
  showToast('Conversation deleted.');
}

/** Restore a saved conversation into the Chat view, reusing its session id. */
function restoreConversation(id) {
  if (!id) return;
  if (streaming && streamAbort) {
    try { streamAbort.abort(); } catch { /* ignore */ }
  }

  const chat = readChatHistory().find((item) => item.id === id);
  if (!chat) return;
  const title = chat.title;

  sessionId = id;
  storeSession(id);

  conversation = normalizeMessages(chat.messages);
  el.messagesInner.querySelectorAll('.msg').forEach((node) => node.remove());
  messageMeta.clear();
  conversation.forEach((message, index) => {
    if (message.role === 'user') {
      appendUserMessage(message.text);
      return;
    }
    const previous = conversation[index - 1];
    const question = message.question || (previous && previous.role === 'user' ? previous.text : '');
    appendBotMessage(message.text, message.sources, {
      id: message.id || createId(),
      question,
      rating: message.rating,
    });
  });

  closeSourcePanel();
  el.welcome.hidden = conversation.length > 0;
  el.chatTitle.textContent = title;
  titleLocked = true;
  el.input.value = '';
  autoGrow();
  activateView('Chat');
  closeDrawer();
  renderRecent();
  updateMessageActions();
  updateDocumentTitle();
  scrollToBottom(true);
}

function openDrawer() {
  document.body.classList.add('drawer-open');
  el.backdrop.hidden = false;
}

function closeDrawer() {
  document.body.classList.remove('drawer-open');
  el.backdrop.hidden = true;
}

function toggleDrawer() {
  if (document.body.classList.contains('drawer-open')) closeDrawer();
  else openDrawer();
}

function showToast(message, isError = false) {
  el.toast.textContent = message;
  el.toast.classList.toggle('is-error', isError);
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 2600);
}

/* ------------------------------------------------------------------ */
/* Health badge                                                        */
/* ------------------------------------------------------------------ */

async function checkHealth() {
  try {
    const response = await fetch(ENDPOINTS.health);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (data.status !== 'ok') throw new Error('Service reported unhealthy');

    el.healthBadge.classList.remove('status-offline');
    el.healthBadge.classList.add('status-online');
    el.healthText.textContent = 'Knowledge base synced';
  } catch {
    el.healthBadge.classList.remove('status-online');
    el.healthBadge.classList.add('status-offline');
    el.healthText.textContent = 'Server offline';
  }
}

/* ------------------------------------------------------------------ */
/* Minimal markdown built from DOM nodes (textContent only, no HTML)    */
/* ------------------------------------------------------------------ */

/** Append bold and inline-code text with textContent so HTML is escaped first. */
function appendInlineMarkdown(parent, text) {
  String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g).forEach((part) => {
    if (!part) return;
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
      const strong = document.createElement('strong');
      strong.textContent = part.slice(2, -2);
      parent.append(strong);
    } else if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
      const code = document.createElement('code');
      code.className = 'md-code';
      code.textContent = part.slice(1, -1);
      parent.append(code);
    } else {
      parent.append(document.createTextNode(part));
    }
  });
}

function appendPlainLine(node, line) {
  const paragraph = document.createElement('p');
  appendInlineMarkdown(paragraph, line);
  node.append(paragraph);
}

function isTableLine(line) {
  return /^\|.*\|$/.test(line);
}

function isTableSeparator(line) {
  return /^\|(?:\s*:?-+:?\s*\|)+$/.test(line);
}

function parseTableRow(line) {
  return line.slice(1, -1).split('|').map((cell) => cell.trim());
}

/** Build a real table from DOM nodes; cell text is escaped by appendInlineMarkdown. */
function appendTable(node, block) {
  const wrap = document.createElement('div');
  wrap.className = 'md-table-wrap';

  const table = document.createElement('table');
  table.className = 'md-table';

  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');
  parseTableRow(block[0]).forEach((cell) => {
    const th = document.createElement('th');
    appendInlineMarkdown(th, cell);
    headerRow.append(th);
  });
  thead.append(headerRow);
  table.append(thead);

  const tbody = document.createElement('tbody');
  block.slice(2).forEach((line) => {
    const row = document.createElement('tr');
    parseTableRow(line).forEach((cell) => {
      const td = document.createElement('td');
      appendInlineMarkdown(td, cell);
      row.append(td);
    });
    tbody.append(row);
  });
  table.append(tbody);

  wrap.append(table);
  node.append(wrap);
}

/** Build paragraphs, lists, headings, rules and tables with safe DOM nodes. */
function renderMarkdownInto(node, text) {
  // Each render replaces the old output; every text node escapes HTML before styling is added.
  node.replaceChildren();
  const lines = String(text ?? '').split(/\r?\n/);
  let list = null;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    const heading = /^#{1,3}(?!#)\s*(.+)$/.exec(trimmed);

    if (heading) {
      list = null;
      const block = document.createElement('div');
      block.className = 'md-heading';
      appendInlineMarkdown(block, heading[1]);
      node.append(block);
      continue;
    }

    if (trimmed === '---') {
      list = null;
      const rule = document.createElement('hr');
      rule.className = 'md-hr';
      node.append(rule);
      continue;
    }

    const bullet = /^[-*]\s+(.*)$/.exec(trimmed);
    const numbered = /^\d+\.\s+(.*)$/.exec(trimmed);

    if (bullet || numbered) {
      const tag = bullet ? 'ul' : 'ol';
      if (!list || list.tagName.toLowerCase() !== tag) {
        list = document.createElement(tag);
        node.append(list);
      }
      const item = document.createElement('li');
      appendInlineMarkdown(item, bullet ? bullet[1] : numbered[1]);
      list.append(item);
      continue;
    }

    if (isTableLine(trimmed)) {
      const block = [];
      while (i < lines.length && isTableLine(lines[i].trim())) {
        block.push(lines[i].trim());
        i += 1;
      }
      i -= 1;
      list = null;
      // Incomplete tables stay as plain lines until all rows have streamed in.
      if (block.length >= 3 && isTableSeparator(block[1])) appendTable(node, block);
      else block.forEach((line) => appendPlainLine(node, line));
      continue;
    }

    if (list && trimmed) {
      const item = list.lastElementChild;
      if (item && item.tagName === 'LI') {
        // Keep a URL or other plain line inside the preceding list item.
        item.append(document.createElement('br'));
        appendInlineMarkdown(item, trimmed);
        continue;
      }
    }

    list = null;
    if (!trimmed) {
      const space = document.createElement('div');
      space.className = 'md-space';
      node.append(space);
    } else {
      appendPlainLine(node, trimmed);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Message DOM builders                                                */
/* ------------------------------------------------------------------ */

function isNearBottom() {
  const distance = el.messages.scrollHeight - el.messages.scrollTop - el.messages.clientHeight;
  return distance < 80;
}

function scrollToBottom(force = false) {
  if (!force && !isNearBottom()) return;
  requestAnimationFrame(() => {
    const reduceMotion = window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.messages.scrollTo({
      top: el.messages.scrollHeight,
      behavior: !force && !reduceMotion ? 'smooth' : 'auto',
    });
  });
}

function appendUserMessage(text) {
  const row = document.createElement('div');
  row.className = 'msg user';

  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text; // User text is always inserted as plain text.

  row.append(bubble);
  el.messagesInner.append(row);
  scrollToBottom(true);
}

function createBotRow(bubbleClass) {
  const row = document.createElement('div');
  row.className = 'msg bot';

  const avatar = document.createElement('div');
  avatar.className = 'ai-avatar';
  avatar.setAttribute('aria-hidden', 'true');
  avatar.textContent = 'AI';

  const bubble = document.createElement('div');
  bubble.className = `bubble ${bubbleClass}`.trim();

  row.append(avatar, bubble);
  el.messagesInner.append(row);
  scrollToBottom(true);
  return bubble;
}

function appendSources(bubble, sources, question = '') {
  if (!Array.isArray(sources) || !sources.length) return;
  const block = document.createElement('div');
  block.className = 'sources';

  const label = document.createElement('div');
  label.className = 'sources-label';
  label.textContent = 'Sources';
  block.append(label);

  sources.forEach((source) => {
    const name = String(source);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'source-chip';
    chip.textContent = name;
    chip.setAttribute('aria-label', `Preview source ${name}`);
    chip.dataset.action = 'source';
    chip.dataset.name = name;
    chip.dataset.question = question;
    block.append(chip);
  });

  bubble.append(block);
}

function createBotTextNode() {
  const node = document.createElement('div');
  node.className = 'bot-text';
  return node;
}

function appendBotMessage(answer, sources, meta = {}) {
  const bubble = createBotRow('');
  const id = meta.id || createId();
  const row = bubble.closest('.msg');
  if (row) row.dataset.messageId = id;

  const textNode = createBotTextNode();
  renderMarkdownInto(textNode, answer);
  bubble.append(textNode);
  appendSources(bubble, sources, meta.question || '');
  attachMessageActions(bubble, {
    id,
    text: answer,
    sources: Array.isArray(sources) ? sources.map(String) : [],
    question: meta.question || '',
    rating: meta.rating || null,
  });
  scrollToBottom(true);
}

function showTyping() {
  const bubble = createBotRow('typing');
  bubble.setAttribute('aria-label', 'Assistant is typing');
  for (let i = 0; i < 3; i += 1) {
    bubble.append(document.createElement('span'));
  }
  typingRow = bubble.closest('.msg');
  scrollToBottom(true);
}

function hideTyping() {
  if (typingRow) {
    typingRow.remove();
    typingRow = null;
  }
}

/* ------------------------------------------------------------------ */
/* Per-answer actions: copy, feedback and regenerate                    */
/* ------------------------------------------------------------------ */

/** Build a decorative SVG icon from path data using DOM nodes only. */
function createMessageIcon(paths) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  paths.forEach((pathData) => {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', pathData);
    svg.append(path);
  });
  return svg;
}

function createMessageAction(action, id, label, ariaLabel, paths, extraClass = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `message-action ${extraClass}`.trim();
  button.dataset.action = action;
  button.dataset.id = id;
  button.setAttribute('aria-label', ariaLabel);
  if (!label) button.classList.add('is-icon-only');
  if (action === 'feedback-up' || action === 'feedback-down') {
    button.setAttribute('aria-pressed', 'false');
  }
  if (label) {
    const text = document.createElement('span');
    text.className = 'message-action-label';
    text.textContent = label;
    button.append(text);
  }
  button.append(createMessageIcon(paths));
  return button;
}

const COPY_ICON = ['M9 9h9v11H9z', 'M5 15H4V4h11v1'];
const THUMB_UP_ICON = ['M7 10v10H4V10z', 'M7 10l4-7a2 2 0 0 1 3 2l-1 5h5a2 2 0 0 1 2 2l-1.5 7a2 2 0 0 1-2 1.5H7'];
const THUMB_DOWN_ICON = ['M7 14V4H4v10z', 'M7 14l4 7a2 2 0 0 0 3-2l-1-5h5a2 2 0 0 0 2-2l-1.5-7A2 2 0 0 0 16.5 4H7'];
const REGENERATE_ICON = ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 4v7h-7'];

/** Add the action row to a finished bot bubble. */
function attachMessageActions(bubble, meta) {
  const row = bubble.closest('.msg');
  if (!row) return;
  messageMeta.set(meta.id, { ...meta });

  const actions = document.createElement('div');
  actions.className = 'message-actions';
  actions.append(
    createMessageAction('copy', meta.id, 'Copy', 'Copy answer', COPY_ICON),
    createMessageAction('feedback-up', meta.id, '', 'Helpful', THUMB_UP_ICON),
    createMessageAction('feedback-down', meta.id, '', 'Not helpful', THUMB_DOWN_ICON),
    createMessageAction('regenerate', meta.id, 'Regenerate', 'Regenerate answer', REGENERATE_ICON, 'is-regenerate')
  );
  bubble.append(actions);
  applyRatingUI(row, meta.rating);
  updateMessageActions();
}

/** Reflect a stored rating: pressed style on the chosen button, other disabled. */
function applyRatingUI(row, rating) {
  if (!row) return;
  const up = row.querySelector('button[data-action="feedback-up"]');
  const down = row.querySelector('button[data-action="feedback-down"]');
  if (!up || !down) return;
  up.setAttribute('aria-pressed', rating === 'up' ? 'true' : 'false');
  down.setAttribute('aria-pressed', rating === 'down' ? 'true' : 'false');
  up.disabled = rating === 'down';
  down.disabled = rating === 'up';
}

/** Regenerate belongs only to the last bot message and is disabled while streaming. */
function updateMessageActions() {
  const rows = Array.from(el.messagesInner.querySelectorAll('.msg.bot'));
  const lastBot = rows[rows.length - 1];
  rows.forEach((row) => {
    const regenerate = row.querySelector('button[data-action="regenerate"]');
    if (!regenerate) return;
    regenerate.hidden = row !== lastBot;
    regenerate.disabled = streaming || waiting;
  });
}

function findMessageMeta(id) {
  return messageMeta.get(id) || conversation.find((item) => item.id === id) || null;
}

/* ------------------------------------------------------------------ */
/* Streaming UI helpers                                                */
/* ------------------------------------------------------------------ */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Swap the send button icon using SVG DOM nodes instead of HTML strings. */
function setSendButtonIcon(isStop) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', isStop ? 'currentColor' : 'none');
  svg.setAttribute('aria-hidden', 'true');
  if (!isStop) {
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
  }

  if (isStop) {
    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', '6');
    rect.setAttribute('y', '6');
    rect.setAttribute('width', '12');
    rect.setAttribute('height', '12');
    rect.setAttribute('rx', '1');
    svg.append(rect);
  } else {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M12 19V5M5 12l7-7 7 7');
    svg.append(path);
  }

  el.sendBtn.replaceChildren(svg);
}

function setSendModeStop(isStop) {
  setSendButtonIcon(isStop);
  el.sendBtn.setAttribute('aria-label', isStop ? 'Stop generating' : 'Send message');
  el.sendBtn.classList.toggle('is-stop', isStop);
  // Stop must remain clickable while input is disabled during streaming.
  el.sendBtn.disabled = false;
}

function startStreamingBubble(messageId) {
  if (streamBubble) return;
  // One bubble, one text container and one cursor are kept for the whole answer.
  streamBubble = createBotRow('');
  const row = streamBubble.closest('.msg');
  if (row && messageId) row.dataset.messageId = messageId;
  streamTextNode = createBotTextNode();
  streamCursor = document.createElement('span');
  streamCursor.className = 'stream-cursor';
  streamCursor.setAttribute('aria-hidden', 'true');
  streamBubble.append(streamTextNode, streamCursor);
}

function renderStreamingBubble() {
  if (!streamTextNode) return;
  renderMarkdownInto(streamTextNode, streamBuffer);
  scrollToBottom(false);
}

function finishStreamingBubble(text, sources, meta = {}) {
  if (!streamBubble || !streamTextNode) return;
  if (streamCursor) {
    streamCursor.remove();
    streamCursor = null;
  }
  renderMarkdownInto(streamTextNode, text);
  appendSources(streamBubble, sources, meta.question || '');
  attachMessageActions(streamBubble, {
    id: meta.id || createId(),
    text,
    sources: Array.isArray(sources) ? sources.map(String) : [],
    question: meta.question || '',
    rating: meta.rating || null,
  });
  streamBubble = null;
  streamTextNode = null;
  scrollToBottom(false);
}

/* ------------------------------------------------------------------ */
/* Input and chat flow                                                 */
/* ------------------------------------------------------------------ */

function setWaiting(value) {
  waiting = value;
  el.input.disabled = value;
  if (!streaming) {
    el.sendBtn.disabled = value;
  }
}

function autoGrow() {
  el.input.style.height = 'auto';
  const styles = window.getComputedStyle(el.input);
  const lineHeight = parseFloat(styles.lineHeight) || 22;
  const padding = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
  const maxHeight = lineHeight * 5 + padding;

  el.input.style.height = `${Math.min(el.input.scrollHeight, maxHeight)}px`;
  el.input.style.overflowY = el.input.scrollHeight > maxHeight ? 'auto' : 'hidden';
}

function storeSession(id) {
  sessionId = id || sessionId;
  if (sessionId) {
    try {
      sessionStorage.setItem(SESSION_KEY, sessionId);
    } catch {
      /* Storage disabled: the session still lives in memory. */
    }
  }
}

/** Add a bot reply to the active chat and persist the updated conversation. */
function recordBotReply(text, sources, isRealAnswer = true, meta = {}) {
  if (!isRealAnswer) return null;
  const answer = String(text ?? '');
  if (!answer || answer === ERROR_TEXT) return null;
  const entry = {
    role: 'bot',
    text: answer,
    sources: Array.isArray(sources) ? sources.map(String) : [],
    id: meta.id || createId(),
    question: meta.question || '',
    rating: null,
  };
  conversation.push(entry);
  saveCurrentChat();
  return entry;
}

/** Render a finished answer, keep its metadata and persist it when genuine. */
function finalizeBotAnswer(answer, sources, options) {
  const meta = {
    id: options.id || createId(),
    question: options.question || '',
    rating: null,
  };
  const entry = recordBotReply(answer, sources, options.isRealAnswer !== false, meta);
  const viewMeta = entry || { ...meta, text: answer, sources };
  if (streamBubble) finishStreamingBubble(answer, sources, viewMeta);
  else appendBotMessage(answer, sources, viewMeta);
}

async function sendMessageNonStreaming(message, options = {}) {
  const messageId = createId();
  showTyping();
  try {
    const response = await fetch(ENDPOINTS.chat, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        session_id: sessionId,
        regenerate: options.regenerate === true,
      }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    storeSession(data.session_id || sessionId);
    hideTyping();
    finalizeBotAnswer(String(data.answer ?? ''), data.sources, {
      id: messageId,
      question: message,
    });
  } catch (error) {
    console.error('Chat request failed:', error);
    hideTyping();
    finalizeBotAnswer(ERROR_TEXT, [], {
      id: messageId,
      question: message,
      isRealAnswer: false,
    });
    checkHealth();
  } finally {
    el.input.value = '';
    autoGrow();
    streaming = false;
    setWaiting(false);
    setSendModeStop(false);
    updateMessageActions();
    updateDocumentTitle();
    el.input.focus();
    scrollToBottom(true);
  }
}

function parseSSEBuffer(buffer, onEvent) {
  // Split on blank-line boundaries; keep any incomplete tail in the buffer.
  let rest = buffer;
  let idx;
  while ((idx = rest.indexOf('\n\n')) !== -1) {
    const block = rest.slice(0, idx);
    rest = rest.slice(idx + 2);
    const lines = block.split(/\r?\n/);
    lines.forEach((line) => {
      if (line.startsWith('data: ')) {
        try {
          onEvent(JSON.parse(line.slice(6)));
        } catch {
          /* Ignore malformed event payloads. */
        }
      }
    });
  }
  return rest;
}

async function sendMessage(rawText, options = {}) {
  const message = rawText.trim();
  if (!message || waiting || streaming) return;

  const regenerate = options.regenerate === true;
  const messageId = createId();
  setWaiting(true);
  el.welcome.hidden = true;

  if (!regenerate) {
    appendUserMessage(message);
    conversation.push({ role: 'user', text: message, sources: [] });

    // The header title is the first user message of this conversation.
    if (!titleLocked) {
      el.chatTitle.textContent = truncate(message, 60);
      titleLocked = true;
      updateDocumentTitle();
    }
  }

  const controller = new AbortController();
  streamAbort = controller;
  streaming = true;
  streamBuffer = '';
  streamBubble = null;
  streamTextNode = null;
  streamCursor = null;
  streamSources = [];
  setSendModeStop(true);
  updateMessageActions();

  let gotFirstToken = false;
  let completed = false;
  let hadError = false;
  let sawUsefulText = false;

  try {
    const response = await fetch(ENDPOINTS.chatStream, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, session_id: sessionId, regenerate }),
      signal: controller.signal,
    });

    // Fall back to the legacy endpoint when streaming is unavailable.
    if (response.status === 404) {
      await sendMessageNonStreaming(message, { regenerate });
      return;
    }

    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status}`);
    }

    showTyping();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let sseBuffer = '';

    const handleEvent = (event) => {
      if (!event || typeof event !== 'object') return;
      if (event.type === 'session') {
        storeSession(event.session_id || sessionId);
        return;
      }
      if (event.type === 'token') {
        const text = String(event.text ?? '');
        if (!text) return;
        if (!gotFirstToken) {
          gotFirstToken = true;
          hideTyping();
          startStreamingBubble(messageId);
        }
        streamBuffer += text;
        sawUsefulText = sawUsefulText || text.trim().length > 0;
        renderStreamingBubble();
        return;
      }
      if (event.type === 'done') {
        streamSources = Array.isArray(event.sources) ? event.sources : [];
        completed = true;
        return;
      }
      if (event.type === 'error') {
        hadError = true;
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      sseBuffer += decoder.decode(value, { stream: true });
      sseBuffer = parseSSEBuffer(sseBuffer, handleEvent);
      if (completed || hadError) break;
    }
    if (sseBuffer) {
      sseBuffer += '\n\n';
      parseSSEBuffer(sseBuffer, handleEvent);
    }

    hideTyping();

    if (hadError) {
      const answer = streamBubble && sawUsefulText ? streamBuffer : ERROR_TEXT;
      finalizeBotAnswer(answer, [], { id: messageId, question: message, isRealAnswer: sawUsefulText });
      checkHealth();
    } else if (completed) {
      finalizeBotAnswer(streamBuffer, streamSources, { id: messageId, question: message });
    } else {
      // Unexpected end of stream without a terminal event.
      const answer = streamBubble && sawUsefulText ? streamBuffer : ERROR_TEXT;
      finalizeBotAnswer(answer, [], { id: messageId, question: message, isRealAnswer: sawUsefulText });
      checkHealth();
    }
  } catch (error) {
    if (error && error.name === 'AbortError') {
      // Stop keeps the partial text and removes the cursor without archiving it.
      hideTyping();
      if (streamBubble) {
        finishStreamingBubble(streamBuffer, [], { id: messageId, question: message });
      }
    } else {
      console.error('Streaming chat request failed:', error);
      hideTyping();
      finalizeBotAnswer(ERROR_TEXT, [], {
        id: messageId,
        question: message,
        isRealAnswer: false,
      });
      checkHealth();
    }
  } finally {
    streaming = false;
    streamAbort = null;
    streamBubble = null;
    streamTextNode = null;
    streamCursor = null;
    streamBuffer = '';
    streamSources = [];
    el.input.value = '';
    autoGrow();
    setWaiting(false);
    setSendModeStop(false);
    updateMessageActions();
    updateDocumentTitle();
    el.input.focus();
    scrollToBottom(true);
  }
}

/** Replace the final answer with a fresh one for the previous question. */
async function regenerateAnswer() {
  if (streaming || waiting) return;
  let botIndex = -1;
  for (let index = conversation.length - 1; index >= 0; index -= 1) {
    if (conversation[index].role === 'bot') {
      botIndex = index;
      break;
    }
  }
  if (botIndex < 1) return;

  let userIndex = botIndex - 1;
  while (userIndex >= 0 && conversation[userIndex].role !== 'user') userIndex -= 1;
  if (userIndex < 0) return;

  const question = conversation[userIndex].text;
  const removed = conversation.splice(botIndex, 1)[0];
  if (removed && removed.id) messageMeta.delete(removed.id);

  const rows = el.messagesInner.querySelectorAll('.msg.bot');
  const lastRow = rows[rows.length - 1];
  if (lastRow) lastRow.remove();

  closeSourcePanel();
  saveCurrentChat();
  updateMessageActions();
  await sendMessage(question, { regenerate: true });
}

/* ------------------------------------------------------------------ */
/* Copy and answer feedback                                             */
/* ------------------------------------------------------------------ */

/** Copy the plain answer text, with a hidden-textarea fallback. */
async function copyAnswer(id, button) {
  const meta = findMessageMeta(id);
  if (!meta) return;
  const text = String(meta.text || '');

  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      const copied = document.execCommand('copy');
      area.remove();
      if (!copied) throw new Error('Copy command rejected');
    }

    const label = button.querySelector('.message-action-label');
    if (label) {
      label.textContent = 'Copied';
      clearTimeout(button.copyTimer);
      button.copyTimer = setTimeout(() => {
        label.textContent = 'Copy';
      }, 1500);
    }
  } catch {
    showToast('Could not copy answer.', true);
  }
}

/** Send one rating to the backend and persist it with the saved message. */
async function submitRating(id, rating, button) {
  const meta = findMessageMeta(id);
  if (!meta || meta.rating) return;

  const payload = {
    session_id: sessionId || '',
    message_id: String(id).slice(0, 64),
    rating,
    question: String(meta.question || '').slice(0, 1000),
    answer: String(meta.text || '').slice(0, 4000),
    sources: Array.isArray(meta.sources) ? meta.sources.map(String) : [],
  };

  try {
    const response = await fetch(ENDPOINTS.feedback, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const entry = conversation.find((item) => item.id === id);
    if (entry) entry.rating = rating;
    messageMeta.set(id, { ...meta, rating });
    applyRatingUI(button.closest('.msg'), rating);
    saveCurrentChat();
  } catch {
    showToast('Could not save feedback.', true);
  }
}

/* ------------------------------------------------------------------ */
/* Source preview panel                                                 */
/* ------------------------------------------------------------------ */

function setActiveSourceChip(chip) {
  if (activeSourceChip && activeSourceChip !== chip) {
    activeSourceChip.classList.remove('is-active');
  }
  activeSourceChip = chip || null;
  if (activeSourceChip) activeSourceChip.classList.add('is-active');
}

function openSourcePanel() {
  el.sourcePanel.hidden = false;
  el.sourceBackdrop.hidden = false;
}

/** Close the source preview and clear the chip highlight. */
function closeSourcePanel() {
  if (el.sourcePanel.hidden) return;
  sourceRequestId += 1;
  el.sourcePanel.hidden = true;
  el.sourceBackdrop.hidden = true;
  sourcePreviewName = null;
  setActiveSourceChip(null);
}

function showSourceError() {
  el.sourcePanelBody.replaceChildren();
  const error = document.createElement('p');
  error.className = 'source-error';
  error.textContent = 'Could not load this document';
  el.sourcePanelBody.append(error);
}

/** Words of at least three characters are used for line matching. */
function highlightWords(text) {
  return new Set(String(text || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []);
}

/** Highlight the document lines with the highest overlap with question and answer. */
function renderHighlightedDocument(container, content, question, answer) {
  const targets = new Set([...highlightWords(question), ...highlightWords(answer)]);
  const lines = String(content || '').split(/\r?\n/);
  const scores = lines.map((line) => {
    let score = 0;
    highlightWords(line).forEach((word) => {
      if (targets.has(word)) score += 1;
    });
    return score;
  });
  const best = Math.max(0, ...scores);

  const wrapper = document.createElement('div');
  wrapper.className = 'source-lines';
  lines.forEach((line, index) => {
    const node = document.createElement('div');
    node.className = 'preview-line';
    if (best > 0 && scores[index] === best) node.classList.add('is-highlighted');
    node.textContent = line || ' ';
    wrapper.append(node);
  });
  container.append(wrapper);
}

/** Fetch one document and show it in the preview panel (or mobile modal sheet). */
async function openSourcePreview(name, question, answer, chip) {
  if (!name) return;
  const requestId = sourceRequestId + 1;
  sourceRequestId = requestId;
  setActiveSourceChip(chip);
  sourcePreviewName = name;
  openSourcePanel();
  renderSourceSkeleton();

  try {
    const response = await fetch(`${KNOWLEDGE_ENDPOINT}/${encodeURIComponent(name)}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (requestId !== sourceRequestId) return;

    const title = document.createElement('h3');
    title.className = 'source-title';
    title.textContent = String(data.title || data.name || name);
    const file = document.createElement('p');
    file.className = 'source-file';
    file.textContent = name;

    el.sourcePanelBody.replaceChildren(title, file);
    renderHighlightedDocument(el.sourcePanelBody, data.content, question, answer);

    const openButton = document.createElement('button');
    openButton.type = 'button';
    openButton.className = 'btn-yellow source-open-btn';
    openButton.textContent = 'Open in Knowledge base';
    openButton.setAttribute('aria-label', `Open ${name} in Knowledge base`);
    openButton.dataset.action = 'open-kb';
    openButton.dataset.name = name;
    el.sourcePanelBody.append(openButton);
  } catch {
    if (requestId !== sourceRequestId) return;
    showSourceError();
  }
}

function openSourceInKnowledge(name) {
  const target = name || sourcePreviewName;
  closeSourcePanel();
  activateView('Knowledge base');
  if (target) readKnowledge(target);
}

/* ------------------------------------------------------------------ */
/* Welcome greeting, page title and loading views                       */
/* ------------------------------------------------------------------ */

/** Greet by local time using the first name shown in the sidebar. */
function updateWelcomeGreeting() {
  const name = el.userName.textContent.trim().split(/\s+/)[0] || 'there';
  const now = new Date();
  const hour = now.getHours() + now.getMinutes() / 60;
  const greeting = hour < 12 ? 'Good morning' : (hour <= 17 ? 'Good afternoon' : 'Good evening');
  el.welcomeGreeting.textContent = `${greeting}, ${name}`;
}

/** The browser tab title mirrors the open chat only on the Chat view. */
function updateDocumentTitle() {
  document.title = currentView === 'Chat' && conversation.length > 0
    ? `${el.chatTitle.textContent} - NovaTech Assist`
    : 'NovaTech Assist';
}

/** Show skeleton rows briefly before rendering cached History entries. */
function loadHistoryView() {
  renderSkeletonRows(el.historyList);
  el.historyEmpty.hidden = true;
  setTimeout(renderHistory, 120);
}

async function newChat() {
  if (streaming && streamAbort) {
    // Abort an in-flight stream before resetting state.
    try { streamAbort.abort(); } catch { /* ignore */ }
  }
  if (waiting && !streaming) return;

  if (sessionId) {
    try {
      await fetch(ENDPOINTS.reset, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId }),
      });
    } catch (error) {
      console.error('Reset request failed:', error);
    }
  }

  // A fresh session id will be issued by the server on the next message.
  sessionId = null;
  conversation = [];
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* Storage disabled: nothing to clear. */
  }

  el.messagesInner.querySelectorAll('.msg').forEach((node) => node.remove());
  messageMeta.clear();
  closeSourcePanel();
  renderRecent(); // Clear the active highlight for the new, unsaved session.
  el.welcome.hidden = false;
  updateWelcomeGreeting();
  titleLocked = false;
  el.chatTitle.textContent = 'New conversation';
  el.input.value = '';
  autoGrow();
  closeDrawer();
  updateMessageActions();
  updateDocumentTitle();
  scrollToBottom(true);
}

/* ------------------------------------------------------------------ */
/* View switching                                                      */
/* ------------------------------------------------------------------ */

function setActiveNav(view) {
  document.querySelectorAll('.nav-link').forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle('is-active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
}

/** Show a main view. Hidden views keep their DOM and state, including chat. */
function activateView(view) {
  currentView = Object.prototype.hasOwnProperty.call(VIEW_IDS, view) ? view : 'Chat';

  Object.values(VIEW_IDS).forEach((id) => {
    const node = document.getElementById(id);
    if (node) node.hidden = true;
  });
  const active = document.getElementById(VIEW_IDS[currentView]);
  if (active) active.hidden = false;
  setActiveNav(currentView);
  updateDocumentTitle();

  if (currentView === 'History') loadHistoryView();
  if (currentView === 'Knowledge base') loadKnowledge();
  if (currentView === 'Settings') loadSystemStatus();
  if (currentView === 'Documents') {
    if (readAdminToken()) {
      docsUnlocked = true;
      el.adminLock.hidden = true;
      el.documentsPanel.hidden = false;
      loadDocuments();
    } else {
      lockDocuments();
    }
  }
}

/* ------------------------------------------------------------------ */
/* Knowledge base view                                                 */
/* ------------------------------------------------------------------ */

function setKnowledgeMessage(text, isError = false) {
  el.knowledgeStatus.textContent = isError ? '' : text;
  el.knowledgeStatus.hidden = !text || isError;
  el.knowledgeErrorText.textContent = isError ? text : 'Could not load documents';
  el.knowledgeError.hidden = !isError;
}

function createKnowledgeButton(label, ariaLabel, action, name, className) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `knowledge-btn ${className}`;
  button.textContent = label;
  button.setAttribute('aria-label', ariaLabel);
  button.dataset.action = action;
  button.dataset.name = name;
  return button;
}

/** Fetch the public document catalogue and render its loading/error states. */
async function loadKnowledge() {
  if (knowledgeLoading) return;
  knowledgeLoading = true;
  setKnowledgeMessage('Loading knowledge base\u2026');
  renderKnowledgeSkeletons();

  try {
    const response = await fetch(KNOWLEDGE_ENDPOINT);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    knowledgeItems = Array.isArray(data)
      ? data.filter((item) => item && typeof item.name === 'string')
      : [];
    setKnowledgeMessage('');
    renderKnowledge();
  } catch (error) {
    knowledgeItems = [];
    renderKnowledge();
    el.knowledgeEmpty.hidden = true;
    setKnowledgeMessage('Could not load documents', true);
    showToast('Could not load documents', true);
  } finally {
    knowledgeLoading = false;
  }
}

/** Build the responsive card grid, filtering on title and summary. */
function renderKnowledge() {
  const query = knowledgeQuery.trim().toLowerCase();
  const items = query
    ? knowledgeItems.filter((item) =>
        `${item.title ?? ''} ${item.summary ?? ''}`.toLowerCase().includes(query)
      )
    : knowledgeItems;

  el.knowledgeGrid.replaceChildren();
  el.knowledgeEmpty.hidden = items.length > 0;
  if (!items.length) {
    el.knowledgeEmpty.textContent = knowledgeItems.length
      ? 'No documents match your search.'
      : 'No documents found.';
    return;
  }

  items.forEach((item) => {
    const name = String(item.name);
    const title = String(item.title || name);
    const card = document.createElement('article');
    card.className = 'knowledge-card';

    const heading = document.createElement('h3');
    heading.className = 'knowledge-title';
    heading.textContent = title;

    const summary = document.createElement('p');
    summary.className = 'knowledge-summary';
    summary.textContent = String(item.summary || 'No summary available.');

    const file = document.createElement('p');
    file.className = 'knowledge-file';
    file.textContent = name;

    const actions = document.createElement('div');
    actions.className = 'knowledge-actions';
    actions.append(
      createKnowledgeButton('Read', `Read ${title}`, 'read', name, 'btn-yellow'),
      createKnowledgeButton('Ask about this', `Ask about ${title}`, 'ask', name, 'btn-white')
    );

    card.append(heading, summary, file, actions);
    el.knowledgeGrid.append(card);
  });
}

/** Open a document in the read-only modal; all content stays plain text. */
async function readKnowledge(name) {
  if (!name) return;
  setKnowledgeMessage(`Loading ${name}\u2026`);
  try {
    const response = await fetch(`${KNOWLEDGE_ENDPOINT}/${encodeURIComponent(name)}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    el.knowledgeModalTitle.textContent = String(data.title || data.name || name);
    el.knowledgeContent.textContent = String(data.content ?? '');
    setKnowledgeMessage('');
    openModal(el.knowledgeModal);
  } catch (error) {
    setKnowledgeMessage(`Could not open ${name}.`, true);
    showToast(`Could not open ${name}.`, true);
  }
}

/** Switch to Chat and pre-fill a question without sending it. */
function askAboutKnowledge(name) {
  const item = knowledgeItems.find((entry) => entry.name === name);
  const title = item ? String(item.title || name) : name;
  activateView('Chat');
  el.input.value = `Tell me about ${title}`;
  autoGrow();
  el.input.focus();
  closeDrawer();
}

/* ------------------------------------------------------------------ */
/* Settings view                                                       */
/* ------------------------------------------------------------------ */

/** Fill the feedback summary from GET /api/feedback/stats. */
async function loadFeedbackStats() {
  el.systemFeedbackValue.textContent = 'Checking\u2026';
  try {
    const response = await fetch(ENDPOINTS.feedbackStats);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const up = Number(data.up) || 0;
    const down = Number(data.down) || 0;
    el.systemFeedbackValue.textContent = `${up} helpful, ${down} not helpful`;
  } catch {
    el.systemFeedbackValue.textContent = 'Unavailable';
  }
}

/** Fill the System status card from GET /api/health. */
async function loadSystemStatus() {
  loadFeedbackStats();
  el.systemError.hidden = true;
  el.systemStatusValue.textContent = 'Checking\u2026';
  el.systemStatusValue.classList.remove('status-offline-text');
  el.systemModelValue.textContent = '\u2014';
  el.systemChunksValue.textContent = '\u2014';
  el.refreshStatusBtn.disabled = true;

  try {
    const response = await fetch(ENDPOINTS.health);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    el.systemStatusValue.textContent = data.status === 'ok' ? 'Online' : String(data.status || 'Unknown');
    el.systemModelValue.textContent = String(data.model || 'Unknown');
    el.systemChunksValue.textContent = String(data.documents_indexed ?? 0);
  } catch (error) {
    el.systemStatusValue.textContent = 'Server offline';
    el.systemStatusValue.classList.add('status-offline-text');
    el.systemError.textContent = 'Could not reach the system status endpoint.';
    el.systemError.hidden = false;
  } finally {
    el.refreshStatusBtn.disabled = false;
  }
}

async function clearAllHistory() {
  closeModal(el.clearHistoryModal);
  await newChat();
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    /* Storage disabled: the in-memory chat was still reset. */
  }
  conversation = [];
  renderRecent();
  renderHistory();
  activateView('Chat');
  showToast('Chat history cleared.');
}

/* ------------------------------------------------------------------ */
/* Documents: admin auth, list, upload, re-index and modals             */
/* ------------------------------------------------------------------ */

function showLockMessage(text) {
  el.lockMessage.textContent = text;
  el.lockMessage.hidden = !text;
}

function showDocsError(text) {
  el.docsError.textContent = text;
  el.docsError.hidden = !text;
}

function clearDocsError() {
  showDocsError('');
}

function showDocsStatus(text, keep = false) {
  clearTimeout(statusTimer);
  el.docsStatus.textContent = text;
  el.docsStatus.hidden = !text;
  if (text && !keep) {
    statusTimer = setTimeout(() => {
      el.docsStatus.hidden = true;
    }, 6000);
  }
}

function syncDocsButtons() {
  const disabled = docsBusyCount > 0 || !docsUnlocked;
  [el.uploadBtn, el.reindexBtn, el.fileInput].forEach((node) => {
    node.disabled = disabled;
  });
  el.docsList.querySelectorAll('button').forEach((node) => {
    node.disabled = disabled;
  });
}

/** Run a document operation with all controls disabled until it finishes. */
async function withDocsBusy(task) {
  docsBusyCount += 1;
  syncDocsButtons();
  try {
    return await task();
  } finally {
    docsBusyCount -= 1;
    syncDocsButtons();
  }
}

/** Fetch a documents endpoint with the tab's admin token; lock on HTTP 401. */
async function adminFetch(url, options = {}) {
  const token = readAdminToken();
  const headers = new Headers(options.headers || {});
  if (token) headers.set('X-Admin-Token', token);

  const response = await fetch(url, { ...options, headers });
  if (response.status === 401) {
    lockAfterUnauthorized();
    throw new AdminAuthError();
  }
  return response;
}

function lockAfterUnauthorized() {
  clearAdminToken();
  docsUnlocked = false;
  el.adminLock.hidden = false;
  el.documentsPanel.hidden = true;
  el.adminTokenInput.value = '';
  el.docsList.replaceChildren();
  el.docsEmpty.hidden = true;
  showLockMessage('Invalid admin token');
  clearDocsError();
  showDocsStatus('');
  syncDocsButtons();
}

function lockDocuments(message = '') {
  docsUnlocked = false;
  el.adminLock.hidden = false;
  el.documentsPanel.hidden = true;
  showLockMessage(message);
  syncDocsButtons();
}

async function unlockDocuments() {
  const token = el.adminTokenInput.value.trim();
  if (!token) {
    showLockMessage('Enter the admin token.');
    return;
  }

  el.unlockBtn.disabled = true;
  showLockMessage('');
  clearDocsError();

  try {
    // Verify the token before persisting it in sessionStorage.
    const response = await fetch(DOC_ENDPOINTS.list, {
      headers: { 'X-Admin-Token': token },
    });
    if (response.status === 401) {
      clearAdminToken();
      lockDocuments('Invalid admin token');
      return;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    saveAdminToken(token);
    el.adminTokenInput.value = '';
    docsUnlocked = true;
    el.adminLock.hidden = true;
    el.documentsPanel.hidden = false;
    showDocsStatus('');
    renderDocuments(await response.json());
  } catch (error) {
    showDocsError(`Could not unlock documents: ${error.message}`);
  } finally {
    el.unlockBtn.disabled = false;
    syncDocsButtons();
  }
}

function formatSize(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(1) : '0.0';
}

function formatDate(value) {
  if (typeof value !== 'string' || !value) return 'Unknown date';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

/** Build the decorative file icon without injecting any HTML string. */
function createFileIcon() {
  const namespace = 'http://www.w3.org/2000/svg';

  function svgNode(tag, attributes) {
    const node = document.createElementNS(namespace, tag);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
    return node;
  }

  const icon = svgNode('svg', {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  icon.append(
    svgNode('path', { d: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z' }),
    svgNode('path', { d: 'M14 3v5h5M9 13h6M9 17h6' })
  );
  return icon;
}

function createDocButton(label, ariaLabel, action, name) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'doc-action';
  button.textContent = label;
  button.setAttribute('aria-label', ariaLabel);
  button.dataset.action = action;
  button.dataset.name = name;
  return button;
}

function renderDocuments(files) {
  const rows = Array.isArray(files) ? files : [];
  el.docsList.replaceChildren();
  el.docsEmpty.hidden = rows.length > 0;

  rows.forEach((file) => {
    const name = String(file.name ?? '');
    const row = document.createElement('div');
    row.className = 'doc-row';

    const meta = document.createElement('div');
    meta.className = 'doc-meta';
    const nameNode = document.createElement('span');
    nameNode.className = 'doc-name';
    nameNode.textContent = name;
    const detail = document.createElement('span');
    detail.className = 'doc-detail';
    detail.textContent = `${formatSize(file.size_kb)} KB • ${formatDate(file.modified)}`;
    meta.append(nameNode, detail);

    const actions = document.createElement('div');
    actions.className = 'doc-actions';
    actions.append(
      createDocButton('Preview', `Preview ${name}`, 'preview', name),
      createDocButton('Delete', `Delete ${name}`, 'delete', name)
    );

    row.append(createFileIcon(), meta, actions);
    el.docsList.append(row);
  });

  syncDocsButtons();
}

async function loadDocuments() {
  if (!readAdminToken()) {
    lockDocuments();
    return;
  }

  await withDocsBusy(async () => {
    renderSkeletonRows(el.docsList);
    el.docsEmpty.hidden = true;
    try {
      const response = await adminFetch(DOC_ENDPOINTS.list);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      renderDocuments(await response.json());
    } catch (error) {
      if (!(error instanceof AdminAuthError)) {
        showDocsError(`Could not load documents: ${error.message}`);
      }
    }
  });
}

async function reindexAndRefresh() {
  await withDocsBusy(async () => {
    showDocsStatus('Re-indexing...', true);
    try {
      const response = await adminFetch(DOC_ENDPOINTS.reindex, { method: 'POST' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      showDocsStatus(`Done: ${data.files} files, ${data.chunks} chunks`);
      await loadDocuments();
      checkHealth();
    } catch (error) {
      if (!(error instanceof AdminAuthError)) {
        clearDocsError();
        showDocsError(`Re-index failed: ${error.message}`);
        showDocsStatus('');
      }
    }
  });
}

async function uploadFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length || !docsUnlocked) return;

  await withDocsBusy(async () => {
    clearDocsError();
    const form = new FormData();
    files.forEach((file) => form.append('files', file, file.name));

    try {
      const response = await adminFetch(DOC_ENDPOINTS.upload, {
        method: 'POST',
        body: form,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const data = await response.json();
      const errors = Array.isArray(data.errors) ? data.errors : [];
      if (errors.length) {
        showDocsError(errors.map((item) => `${item.name}: ${item.reason}`).join(' • '));
      }

      const saved = Array.isArray(data.saved) ? data.saved : [];
      if (saved.length) await reindexAndRefresh();
      else await loadDocuments();
    } catch (error) {
      if (!(error instanceof AdminAuthError)) {
        showDocsError(`Upload failed: ${error.message}`);
      }
    }
  });
}

const MODAL_FOCUS_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getFocusable(modal) {
  return Array.from(modal.querySelectorAll(MODAL_FOCUS_SELECTOR))
    .filter((item) => item.offsetParent !== null);
}

function openModal(modal) {
  if (!modal) return;
  if (activeModal && activeModal !== modal) closeModal(activeModal);
  modalReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  activeModal = modal;
  modal.hidden = false;
  const focusable = getFocusable(modal);
  if (focusable.length) focusable[0].focus();
}

function closeModal(modal) {
  if (!modal) return;
  modal.hidden = true;
  if (activeModal === modal) {
    activeModal = null;
    const returnTo = modalReturnFocus;
    modalReturnFocus = null;
    if (returnTo && returnTo.isConnected && typeof returnTo.focus === 'function') {
      returnTo.focus();
    }
  }
}

async function previewDocument(name) {
  await withDocsBusy(async () => {
    try {
      const response = await adminFetch(
        `${DOC_ENDPOINTS.list}/${encodeURIComponent(name)}`
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();

      el.previewTitle.textContent = String(data.name ?? name);
      el.previewContent.textContent = String(data.content ?? ''); // Plain text only.
      openModal(el.previewModal);
    } catch (error) {
      if (!(error instanceof AdminAuthError)) {
        showDocsError(`Could not preview ${name}: ${error.message}`);
      }
    }
  });
}

function askDelete(name) {
  pendingDeleteName = name;
  el.confirmText.textContent = `Delete ${name}? This cannot be undone.`;
  openModal(el.confirmModal);
}

async function deleteDocument() {
  const name = pendingDeleteName;
  pendingDeleteName = null;
  closeModal(el.confirmModal);
  if (!name) return;

  await withDocsBusy(async () => {
    try {
      const response = await adminFetch(
        `${DOC_ENDPOINTS.list}/${encodeURIComponent(name)}`,
        { method: 'DELETE' }
      );
      if (!response.ok && response.status !== 404) {
        throw new Error(`HTTP ${response.status}`);
      }
      clearDocsError();
      await reindexAndRefresh();
    } catch (error) {
      if (!(error instanceof AdminAuthError)) {
        showDocsError(`Could not delete ${name}: ${error.message}`);
      }
    }
  });
}

/** True when a shortcut would otherwise interrupt typing. */
function isTypingTarget(target) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable
    || target.tagName === 'INPUT'
    || target.tagName === 'TEXTAREA'
    || target.tagName === 'SELECT';
}

/* ------------------------------------------------------------------ */
/* Event wiring                                                        */
/* ------------------------------------------------------------------ */

function init() {
  el.form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (streaming && streamAbort) {
      // Stop generating while a stream is in progress.
      streamAbort.abort();
      return;
    }
    sendMessage(el.input.value);
  });

  el.input.addEventListener('input', autoGrow);
  el.input.addEventListener('keydown', (event) => {
    // Enter sends; Shift+Enter inserts a newline. Ignore IME composition.
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (!streaming) {
        el.form.requestSubmit();
      }
    }
  });

  el.newChatBtn.addEventListener('click', () => {
    activateView('Chat');
    newChat();
  });
  [el.menuBtn, el.docsMenuBtn, el.historyMenuBtn, el.knowledgeMenuBtn, el.settingsMenuBtn]
    .forEach((button) => button.addEventListener('click', toggleDrawer));
  el.backdrop.addEventListener('click', closeDrawer);

  document.querySelectorAll('.suggestion-card').forEach((button) => {
    button.addEventListener('click', () => sendMessage(button.dataset.question || ''));
  });

  // Answer action row: copy, rate and regenerate are delegated to the bubble id.
  el.messagesInner.addEventListener('click', (event) => {
    const button = event.target instanceof Element
      ? event.target.closest('button[data-action][data-id]')
      : null;
    if (!button || button.disabled) return;
    const id = button.dataset.id;
    if (button.dataset.action === 'copy') copyAnswer(id, button);
    if (button.dataset.action === 'feedback-up') submitRating(id, 'up', button);
    if (button.dataset.action === 'feedback-down') submitRating(id, 'down', button);
    if (button.dataset.action === 'regenerate') regenerateAnswer();
  });

  // Source chips open the preview; buttons inside it can jump to the Knowledge base.
  el.messagesInner.addEventListener('click', (event) => {
    const chip = event.target instanceof Element
      ? event.target.closest('button.source-chip[data-action="source"]')
      : null;
    if (!chip) return;
    const row = chip.closest('.msg');
    const meta = findMessageMeta(row ? row.dataset.messageId : '');
    openSourcePreview(chip.dataset.name, chip.dataset.question || (meta && meta.question) || '',
      (meta && meta.text) || '', chip);
  });
  el.closeSourcePanelBtn.addEventListener('click', closeSourcePanel);
  el.sourceBackdrop.addEventListener('click', closeSourcePanel);
  el.sourcePanelBody.addEventListener('click', (event) => {
    const button = event.target instanceof Element
      ? event.target.closest('button[data-action="open-kb"]')
      : null;
    if (button) openSourceInKnowledge(button.dataset.name);
  });

  document.querySelectorAll('.nav-link').forEach((button) => {
    button.addEventListener('click', () => {
      closeDrawer();
      activateView(button.dataset.view);
    });
  });

  // History: live title filter plus delegated Open/Delete actions.
  el.historySearch.addEventListener('input', () => {
    historyQuery = el.historySearch.value;
    renderHistory();
  });
  el.historyList.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('button[data-action]') : null;
    if (!button) return;
    if (button.dataset.action === 'open') restoreConversation(button.dataset.id);
    if (button.dataset.action === 'delete') askDeleteHistory(button.dataset.id);
  });
  el.closeHistoryConfirmBtn.addEventListener('click', cancelHistoryDelete);
  el.cancelHistoryDeleteBtn.addEventListener('click', cancelHistoryDelete);
  el.confirmHistoryDeleteBtn.addEventListener('click', confirmDeleteHistory);
  el.historyConfirmModal.addEventListener('click', (event) => {
    if (event.target === el.historyConfirmModal) cancelHistoryDelete();
  });

  // Knowledge base: filter cards, open the reader, or pre-fill a question.
  el.knowledgeSearch.addEventListener('input', () => {
    knowledgeQuery = el.knowledgeSearch.value;
    renderKnowledge();
  });
  el.knowledgeGrid.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('button[data-action]') : null;
    if (!button) return;
    if (button.dataset.action === 'read') readKnowledge(button.dataset.name);
    if (button.dataset.action === 'ask') askAboutKnowledge(button.dataset.name);
  });
  el.closeKnowledgeModalBtn.addEventListener('click', () => closeModal(el.knowledgeModal));
  el.closeKnowledgeModalFooterBtn.addEventListener('click', () => closeModal(el.knowledgeModal));
  el.knowledgeModal.addEventListener('click', (event) => {
    if (event.target === el.knowledgeModal) closeModal(el.knowledgeModal);
  });
  el.knowledgeRetryBtn.addEventListener('click', loadKnowledge);

  // Settings: appearance, text size, confirmation modal and system status refresh.
  el.themeToggle.addEventListener('click', toggleTheme);
  el.themeSelect.addEventListener('change', () => applyTheme(el.themeSelect.value));
  el.textSize.addEventListener('change', () => applyTextSize(el.textSize.value));
  el.clearHistoryBtn.addEventListener('click', () => {
    openModal(el.clearHistoryModal);
  });
  el.closeClearHistoryBtn.addEventListener('click', () => closeModal(el.clearHistoryModal));
  el.cancelClearHistoryBtn.addEventListener('click', () => closeModal(el.clearHistoryModal));
  el.clearHistoryModal.addEventListener('click', (event) => {
    if (event.target === el.clearHistoryModal) closeModal(el.clearHistoryModal);
  });
  el.confirmClearHistoryBtn.addEventListener('click', clearAllHistory);
  el.refreshStatusBtn.addEventListener('click', loadSystemStatus);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Tab' && activeModal) {
      const focusable = getFocusable(activeModal);
      if (!focusable.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k'
      && !activeModal) {
      event.preventDefault();
      activateView('Chat');
      newChat().then(() => el.input.focus());
      return;
    }
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey
      && !activeModal && !isTypingTarget(event.target)) {
      event.preventDefault();
      activateView('Chat');
      el.input.focus();
      return;
    }
    if (event.key !== 'Escape') return;
    if (activeModal) {
      if (activeModal === el.historyConfirmModal) pendingDeleteId = null;
      closeModal(activeModal);
      return;
    }
    if (!el.sourcePanel.hidden) {
      closeSourcePanel();
      return;
    }
    closeDrawer();
  });

  // Admin unlock.
  el.unlockBtn.addEventListener('click', unlockDocuments);
  el.adminTokenInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') unlockDocuments();
  });

  // Upload toolbar and drag-and-drop zone.
  el.uploadBtn.addEventListener('click', () => el.fileInput.click());
  el.fileInput.addEventListener('change', (event) => {
    uploadFiles(event.target.files);
    event.target.value = ''; // Allow selecting the same file again.
  });
  el.dropZone.addEventListener('click', () => el.fileInput.click());
  el.dropZone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      el.fileInput.click();
    }
  });
  ['dragenter', 'dragover'].forEach((type) => {
    el.dropZone.addEventListener(type, (event) => {
      event.preventDefault();
      el.dropZone.classList.add('is-dragging');
    });
  });
  ['dragleave', 'drop'].forEach((type) => {
    el.dropZone.addEventListener(type, (event) => {
      event.preventDefault();
      el.dropZone.classList.remove('is-dragging');
    });
  });
  el.dropZone.addEventListener('drop', (event) => {
    uploadFiles(event.dataTransfer.files);
  });

  el.reindexBtn.addEventListener('click', reindexAndRefresh);

  // Preview/delete buttons are delegated so refreshed rows stay wired.
  el.docsList.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('button[data-action]') : null;
    if (!button || button.disabled) return;
    if (button.dataset.action === 'preview') previewDocument(button.dataset.name);
    if (button.dataset.action === 'delete') askDelete(button.dataset.name);
  });

  el.closePreviewBtn.addEventListener('click', () => closeModal(el.previewModal));
  el.previewModal.addEventListener('click', (event) => {
    if (event.target === el.previewModal) closeModal(el.previewModal);
  });

  el.closeConfirmBtn.addEventListener('click', () => closeModal(el.confirmModal));
  el.cancelDeleteBtn.addEventListener('click', () => closeModal(el.confirmModal));
  el.confirmModal.addEventListener('click', (event) => {
    if (event.target === el.confirmModal) closeModal(el.confirmModal);
  });
  el.confirmDeleteBtn.addEventListener('click', deleteDocument);

  removeLegacyRecentKey();
  setUserAvatarInitial();
  updateWelcomeGreeting();
  applyTheme(readThemePreference(), false);
  const scheme = window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;
  if (scheme && typeof scheme.addEventListener === 'function') {
    scheme.addEventListener('change', () => {
      if (themePreference === 'System') applyTheme('System', false);
    });
  }
  applyTextSize(readTextSize());
  renderRecent();
  renderHistory();
  updateDocumentTitle();
  autoGrow();
  checkHealth();
  syncDocsButtons();
  setSendModeStop(false);
}

init();
