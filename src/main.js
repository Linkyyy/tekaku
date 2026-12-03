import { Editor } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import {documentPlaceholder, installReadOnlyGuard} from './reading-mode';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Markdown } from '@tiptap/markdown';
import { version } from '../package.json';
import './style.css';
import { desktopEditorExtensions, extraExtensions, resetImageCache } from './editor-extensions';
import { installFeatures } from './features';
import storage from './storage.js';
import { installWindowFiles } from './window-files';
import { shortcutGuide } from './shortcuts';
import { icon } from './icons';
import { installDocumentScroll } from './document-scroll';
import { installExternalFiles } from './external-files';
import { installSourceLineNumbers, syncRichLineNumbers } from './line-numbers';
import { hasMultipleCursors } from './multiple-cursors';
await storage.ready;

const blankDocument = { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 } }, { type: 'paragraph' }] };
const themes = [
  { id: 'slate', name: '灰蓝', detail: '柔和 · 默认' },
  { id: 'white', name: '纯白', detail: '干净 · 明亮' },
  { id: 'paper', name: '纸笺', detail: '柔和 · 暖色' },
  { id: 'sage', name: '青苔', detail: '清新 · 护眼' },
  { id: 'night', name: '深夜', detail: '沉静 · 深色' },
];
const defaultSettings = { theme: 'slate', startupFullscreen: true, startupSidebarCollapsed: true, showToolbar: false, showStatusbar: false, showOutline: true, panelAnimations: true, font: 'system', fontSize: 16, lineHeight: 1.9, contentWidth: 780, showLineNumbers: false };
let settings = { ...defaultSettings };
try {
  const saved = JSON.parse(storage.getItem('tekaku-settings') || 'null');
  if (themes.some(theme => theme.id === saved?.theme)) settings.theme = saved.theme;
  for (const key of ['startupFullscreen', 'startupSidebarCollapsed', 'showToolbar', 'showStatusbar', 'showOutline', 'panelAnimations', 'showLineNumbers']) if (typeof saved?.[key] === 'boolean') settings[key] = saved[key];
  if (['system', 'serif', 'mono'].includes(saved?.font)) settings.font = saved.font;
  for (const [key, min, max] of [['fontSize', 14, 24], ['lineHeight', 1.5, 2.4], ['contentWidth', 600, 1100]]) if (Number.isFinite(saved?.[key])) settings[key] = Math.min(max, Math.max(min, saved[key]));
} catch { /* Use default settings if settings cannot be read. */ }
document.body.classList.toggle('sidebar-hidden', settings.startupSidebarCollapsed);
document.body.dataset.theme = settings.theme;
let stored = null;
try { const value = JSON.parse(storage.getItem('tekaku-draft') || 'null'); if (typeof value?.content === 'string' && typeof value?.name === 'string') stored = value; } catch { /* Ignore a damaged local draft. */ }
let nextTabId = 0;
function makeTab(data = {}) {
  return { id: ++nextTabId, name: data.name || '未命名.md', path: data.path || null,
    content: typeof data.content === 'string' ? data.content : null, dirty: Boolean(data.dirty),
    editing: typeof data.content !== 'string', mode: false, state: null, previewScroll: 0, sourceScroll: 0, revision: 0 };
}
const recovered = Array.isArray(stored?.tabs) ? stored.tabs.filter(tab => typeof tab?.name === 'string' && typeof tab?.content === 'string') : [];
let tabs = recovered.length ? recovered.map(makeTab) : [makeTab(stored ? { ...stored, dirty: true } : {})];
let activeTab = tabs[Math.min(Math.max(0, Number(stored?.activeIndex) || 0), tabs.length - 1)];
let fileName = activeTab.name, filePath = activeTab.path, dirty = activeTab.dirty;
let switchingTab = false, nativeDirty, closingTabs = false;
let sourceMode = false;
let sourceBefore = '';
let activeSlash = false;
let slashIndex = 0;
let toastTimer;
let persistTimer;
let lastCountDocument;
let lastCountText;
let nativeTheme;
let features;
let documentScroll;
document.querySelector('#app').innerHTML = `
  <header id="titlebar">
    <div class="breadcrumb" aria-live="polite"><span id="filename"></span><span id="unsaved"></span></div>
    <div id="document-tabs" role="tablist" aria-label="打开的文档"></div>
    <button id="new-tab" aria-label="新建标签" title="新建文档（Ctrl+N）">${icon('plus')}</button>
    <div class="titlebar-drag-space" aria-hidden="true"></div>
    <span id="save-state"></span>
    <div class="window-controls"><button id="window-minimize" aria-label="最小化" title="最小化">${icon('minimize')}</button><button id="window-maximize" aria-label="还原窗口" title="还原窗口">${icon('maximize')}</button><button id="window-close" aria-label="关闭窗口" title="关闭窗口">${icon('close')}</button></div>
  </header>
<div class="sidebar-rail"><aside id="sidebar" class="sidebar" aria-label="侧边栏">
  <div class="brand"><span class="brand-mark">手</span><strong>手书 <small>TEKAKU</small></strong></div>
  <div class="sidebar-content">
    <button class="new-document" id="new">${icon('plus')}<span>新建文档</span><kbd>⌘ N</kbd></button>
    <button class="nav-item selected" id="current">${icon('document')}<span id="sidebar-name"></span><span class="tiny-dot">•</span></button>
    <div class="section-label">文件</div>
    <button class="nav-item" id="open">${icon('open')}<span>打开文件</span><kbd>⌘ O</kbd></button>
    <button class="nav-item" id="save">${icon('save')}<span>保存文档</span><kbd>⌘ S</kbd></button>
    <button class="nav-item" id="save-as">${icon('saveAs')}<span>另存为</span><kbd>⌘ ⇧ S</kbd></button>

  </div>
  <div class="sidebar-bottom">
    <button class="nav-item" id="settings" aria-label="设置">${icon('settings')}<span>设置</span><kbd>Ctrl ,</kbd></button>
    <button class="nav-item" id="help">${icon('keyboard')}<span>输入指南</span></button>
  </div>
</aside></div>

<main>
  <div class="toolbar"><div class="toolbar-group"><button data-action="paragraph" title="正文">${icon('paragraph')}</button><span class="toolbar-divider"></span><button data-action="bold" title="粗体 (Ctrl/Cmd+B)">${icon('bold')}</button><button data-action="italic" title="斜体">${icon('italic')}</button><button data-action="strike" title="删除线">${icon('strike')}</button><button data-action="code" title="行内代码">${icon('code')}</button><span class="toolbar-divider"></span><button data-action="heading" title="二级标题">${icon('heading')}</button><button data-action="bulletList" title="无序列表">${icon('bulletList')}</button><button data-action="taskList" title="待办清单">${icon('taskList')}</button><button data-action="blockquote" title="引用">${icon('quote')}</button><button data-action="undo" title="撤销">${icon('undo')}</button><button data-action="redo" title="重做">${icon('redo')}</button></div></div>
  <div class="workbench"><div class="editor-surface"><div class="sidebar-toggle-dock floating-controls"><button id="expand" aria-label="切换侧栏" title="切换侧栏" aria-controls="sidebar">${icon('panel')}</button></div>  <div class="corner-tools floating-controls"><button id="toggle-editing" class="mode-toggle" aria-label="进入编辑模式" aria-pressed="false">${icon('edit')}<span>编辑</span></button><button id="toggle-outline" aria-label="切换大纲" title="显示或隐藏大纲" aria-expanded="true">${icon('outline')}</button><button id="source" aria-label="切换 Markdown 源码" title="切换源码（Ctrl+Shift+M）" aria-pressed="false">${icon('code', 'data-view-icon="source"')}${icon('preview', 'data-view-icon="preview" hidden')}</button></div><section id="document-view" class="page-scroll" role="tabpanel"><div class="paper"><div id="editor"></div></div><textarea id="source-editor" spellcheck="false" aria-label="Markdown 源码" hidden></textarea><div id="source-line-numbers" aria-hidden="true" hidden><div></div></div></section></div><div class="outline-rail"><aside id="outline-panel" class="outline-panel" aria-label="文档大纲"><div class="outline-heading"><h2>大纲</h2></div><nav id="outline" aria-label="标题导航"></nav></aside></div><div id="document-scrollbar" tabindex="0" aria-label="文档滚动条" aria-controls="editor"><div></div></div></div>

  <footer><div><span class="local-dot"></span><span id="status">所有内容仅保存在本地</span></div><div><span id="word-count"></span><span>UTF-8</span><span>Markdown</span></div></footer>
</main>
<div id="slash-menu" class="floating-menu" hidden><div class="menu-title">添加内容块</div><div id="slash-items"></div><div class="menu-hint">↑ ↓ 选择 · Enter 插入 · Esc 关闭</div></div>

<div id="toast" role="status"></div>
${shortcutGuide()}
<dialog class="scroll-dialog" id="settings-dialog" aria-labelledby="settings-title">
  <div class="settings-heading"><div><span class="eyebrow">TEKAKU</span><h2 id="settings-title">设置</h2></div><button id="close-settings" aria-label="关闭设置">${icon('close')}</button></div>
  <div class="dialog-body settings-body"><section class="settings-section"><h3>外观</h3><p>选择适合你的写作空间。</p><div class="theme-options" role="group" aria-label="皮肤">${themes.map(theme => `<button class="theme-option" data-theme-choice="${theme.id}" aria-pressed="false"><span class="theme-preview preview-${theme.id}"><span></span><i></i><i></i></span><strong>${theme.name}</strong><small>${theme.detail}</small><span class="theme-check">${icon('check')}</span></button>`).join('')}</div></section>
  <section class="settings-section"><h3>编辑器</h3>
    <label class="setting-row"><span>字体</span><select id="setting-font"><option value="system">系统字体</option><option value="serif">衬线字体</option><option value="mono">等宽字体</option></select></label>
    <label class="setting-row"><span>字号 <output id="font-size-value"></output></span><input id="setting-font-size" type="range" min="14" max="24" step="1"></label>
    <label class="setting-row"><span>行距 <output id="line-height-value"></output></span><input id="setting-line-height" type="range" min="1.5" max="2.4" step="0.1"></label>
    <label class="setting-row"><span>正文宽度 <output id="content-width-value"></output></span><input id="setting-content-width" type="range" min="600" max="1100" step="20"></label>
    <label class="setting-row"><span>显示格式工具栏</span><span class="switch"><input id="show-toolbar" type="checkbox"><span></span></span></label>
    <label class="setting-row"><span>面板展开动画 <small>侧栏与大纲滑入、滑出</small></span><span class="switch"><input id="panel-animations" type="checkbox"><span></span></span></label>
    <label class="setting-row"><span>显示右侧大纲</span><span class="switch"><input id="show-outline" type="checkbox"><span></span></span></label>
    <label class="setting-row"><span>显示行号</span><span class="switch"><input id="show-line-numbers" type="checkbox"><span></span></span></label>
    <label class="setting-row"><span>显示字数与状态栏</span><span class="switch"><input id="show-statusbar" type="checkbox"><span></span></span></label>
  </section>
  <section class="settings-section"><h3>启动</h3>
    <label class="setting-row"><span>启动时全屏 <small>F11 切换，Esc 退出</small></span><span class="switch"><input id="startup-fullscreen" type="checkbox"><span></span></span></label>
    <label class="setting-row"><span>启动时收起侧栏</span><span class="switch"><input id="startup-sidebar" type="checkbox"><span></span></span></label>
  </section>
  <section class="settings-section"><h3>文件关联</h3><p id="association-status">Windows 桌面版可加入 Markdown 的打开方式。</p><div class="association-actions"><button id="register-association" class="primary-button">添加到打开方式</button><button id="remove-association">移除关联</button></div><p>仅设置当前用户的 .md / .markdown 打开方式；默认程序由你在 Windows 中选择。</p></section>
  </div><div class="settings-footer"><button id="reset-settings">恢复默认设置</button><span>手书 ${version} · 自动保存</span></div>
</dialog>
<dialog id="confirm-dialog" class="message-dialog" aria-labelledby="confirm-title"><h2 id="confirm-title">保存修改？</h2><p id="confirm-message"></p><div class="dialog-actions"><button id="confirm-cancel">取消</button><button id="confirm-discard">不保存</button><button id="confirm-save" class="primary-button">保存</button></div></dialog>
<dialog id="error-dialog" class="message-dialog" aria-labelledby="error-title"><h2 id="error-title">操作失败</h2><p id="error-message"></p><div class="dialog-actions"><button id="error-close" class="primary-button">知道了</button></div></dialog>
<input id="file-input" type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" multiple hidden>`;
const $ = (selector) => document.querySelector(selector);
function toast(message) { $('#toast').textContent = message; $('#toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3000); }
const syncSourceLineNumbers = installSourceLineNumbers($('#source-editor'), $('#source-line-numbers'));

function markdown() { return sourceMode ? $('#source-editor').value : editor.getMarkdown(); }
function snapshotTab() {
  Object.assign(activeTab, { name: fileName, path: filePath, dirty, content: markdown(), state: editor.state,
    mode: sourceMode, sourceBefore, previewScroll: sourceMode ? previewScroll : $('.page-scroll').scrollTop,
    sourceScroll: sourceMode ? $('#source-editor').scrollTop : sourceScroll,
    sourceSelection: [$('#source-editor').selectionStart, $('#source-editor').selectionEnd] });
}
function persist() {
  clearTimeout(persistTimer); snapshotTab();
  storage.setItem('tekaku-draft', JSON.stringify({ name: fileName, path: filePath, content: activeTab.content,
    activeIndex: tabs.indexOf(activeTab), tabs: tabs.map(({name,path,content,dirty}) => ({name,path,content:content ?? '',dirty})) }));
}
function syncNativeDirty() {
  const value = tabs.some(tab => tab === activeTab ? dirty : tab.dirty);
  if (value !== nativeDirty) { nativeDirty = value; window.desktop?.dirty(value); }
}
function renderTabs() {
  const strip = $('#document-tabs');
  for (const node of strip.querySelectorAll('[data-tab-id]')) if (!tabs.some(tab => tab.id === Number(node.dataset.tabId))) node.remove();
  for (const tab of tabs) {
    let item = strip.querySelector(`[data-tab-id="${tab.id}"]`);
    if (!item) {
      item = document.createElement('div'); item.className = 'document-tab'; item.dataset.tabId = tab.id;
      const button = document.createElement('button'); button.className = 'tab-select'; button.role = 'tab'; button.id = `document-tab-${tab.id}`; button.setAttribute('aria-controls', 'document-view');
      button.innerHTML = `${icon('document')}<span class="tab-name"></span><span class="tab-dirty" aria-hidden="true"></span>`;
      button.onclick = () => switchTab(tab);
      const close = document.createElement('button'); close.className = 'tab-close'; close.innerHTML = icon('close'); close.onclick = () => closeTab(tab);
      item.append(button, close); strip.append(item);
    }
    const selected = tab === activeTab, button = item.querySelector('.tab-select');
    button.setAttribute('aria-selected', String(selected)); button.tabIndex = selected ? 0 : -1;
    button.title = tab.path || tab.name; button.setAttribute('aria-label', tab.name + (tab.dirty ? '，未保存' : ''));
    item.querySelector('.tab-name').textContent = tab.name;
    item.querySelector('.tab-dirty').textContent = tab.dirty ? '•' : '';
    item.querySelector('.tab-close').setAttribute('aria-label', `关闭 ${tab.name}`);
    item.classList.toggle('selected', selected);
  }
  $('#document-view').setAttribute('aria-labelledby', `document-tab-${activeTab.id}`);
}
function revealTab() { $('#document-tabs .selected')?.scrollIntoView({block:'nearest', inline:'nearest'}); }
function switchTab(tab) {
  if (!tab || tab === activeTab || switchingTab) return;
  snapshotTab(); switchingTab = true; closeSlash();
  try {
    activeTab = tab; fileName = tab.name; filePath = tab.path; dirty = tab.dirty;
    resetImageCache(filePath);
    if (tab.state) editor.view.updateState(tab.state);
    else replaceDocument(tab.content ?? blankDocument, tab.content === null ? 'json' : 'markdown');
    sourceMode = tab.mode; syncReadMode(); previewScroll = tab.previewScroll; sourceScroll = tab.sourceScroll;
    sourceBefore = sourceMode ? tab.sourceBefore : '';
    $('#source-editor').value = sourceMode ? tab.content : '';
    $('#source-editor').hidden = !sourceMode; $('#editor').hidden = sourceMode;
    syncViewMode();
    $('.page-scroll').scrollTop = previewScroll; $('#source-editor').scrollTop = sourceScroll;
    if (tab.sourceSelection) $('#source-editor').setSelectionRange(...tab.sourceSelection);
    syncRichLineNumbers(editor, settings.showLineNumbers);
    features?.onLoad();
  } finally { switchingTab = false; }
  updateState(); revealTab(); persist();
}
async function closeTab(tab = activeTab) {
  if (closingTabs) return;
  closingTabs = true;
  try {
    switchTab(tab);
    if (!await confirmDiscard()) return;
    const index = tabs.indexOf(tab), next = tabs[index + 1] || tabs[index - 1] || makeTab();
    if (!tabs.includes(next)) tabs.push(next);
    switchTab(next); tabs = tabs.filter(item => item !== tab);
    updateState(); revealTab(); persist();
  } finally { closingTabs = false; }
}
async function confirmAllTabs() {
  if (closingTabs) return false;
  closingTabs = true; const discard = [];
  try {
    snapshotTab();
    for (const tab of tabs.filter(tab => tab.dirty)) {
      switchTab(tab); if (!await confirmDiscard()) return false;
      if (dirty) discard.push(tab);
    }
    const keep = tabs.filter(tab => !discard.includes(tab));
    if (!keep.length) keep.push(makeTab());
    if (!keep.includes(activeTab)) switchTab(keep[0]);
    tabs = keep; updateState(); persist(); return true;
  } finally { closingTabs = false; }
}
function schedulePersist() { clearTimeout(persistTimer); persistTimer = setTimeout(persist, 600); }
storage.onError = () => toast('本地草稿写入失败，请保存文档到文件');
function updateState(changed = false) {
  if (switchingTab) return;
  if (changed) { dirty = true; activeTab.revision++; schedulePersist(); }
  Object.assign(activeTab, {name:fileName, path:filePath, dirty}); renderTabs(); syncNativeDirty();
  syncReadMode();
  documentScroll?.refresh();
  $('#filename').textContent = fileName;
  $('#sidebar-name').textContent = fileName.replace(/\.(md|markdown)$/i, '');
  $('#unsaved').textContent = dirty ? '•' : '';
  syncViewMode();
  $('#save-state').textContent = dirty ? '未保存' : '已保存';
  if (settings.showStatusbar && (sourceMode ? lastCountText !== $('#source-editor').value : lastCountDocument !== editor.state.doc)) {
    const text = sourceMode ? markdown() : editor.getText();
    $('#word-count').textContent = `${text.replace(/\s/g, '').length.toLocaleString()} 字`;
    lastCountDocument = sourceMode ? null : editor.state.doc;
    lastCountText = sourceMode ? text : null;
  }
  document.title = `${dirty ? '• ' : ''}${fileName} — 手书`;
  document.querySelectorAll('[data-action]').forEach(button => button.classList.toggle('active', button.dataset.action === 'heading' ? editor.isActive('heading', { level: 2 }) : editor.isActive(button.dataset.action)));
}
const commands = [
  ['正文', '普通的文字段落', 'paragraph', chain => chain.setParagraph()],
  ['一级标题', '清晰有力的大标题', 'heading', chain => chain.setHeading({ level: 1 })],
  ['二级标题', '为内容划分章节', 'heading', chain => chain.setHeading({ level: 2 })],
  ['三级标题', '细分你的想法', 'heading', chain => chain.setHeading({ level: 3 })],
  ['四级标题', '更细一层的内容', 'heading', chain => chain.setHeading({ level: 4 })],
  ['五级标题', '组织细节', 'heading', chain => chain.setHeading({ level: 5 })],
  ['六级标题', '补充说明', 'heading', chain => chain.setHeading({ level: 6 })],
  ['无序列表', '有条理地记录', 'bulletList', chain => chain.toggleBulletList()],
  ['有序列表', '一步一步，慢慢来', 'orderedList', chain => chain.toggleOrderedList()],
  ['待办清单', '让想法付诸行动', 'taskList', chain => chain.toggleTaskList()],
  ['引用', '留下一句值得记住的话', 'quote', chain => chain.toggleBlockquote()],
  ['代码块', '写下一段代码', 'code', chain => chain.toggleCodeBlock()],
  ['分割线', '分隔内容', 'rule', chain => chain.setHorizontalRule()],
  ['图片', '插入本地或网络图片', 'image', chain => { features.imageDialog(); return chain; }],
  ['表格', '三行三列表格', 'table', chain => chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true })],
  ['链接', '编辑链接地址', 'link', chain => { features.linkDialog(); return chain; }],
];
const editor = new Editor({
  element: $('#editor'),
  editable: activeTab.editing,
  extensions: [StarterKit.configure({ codeBlock: false, heading: false, paragraph: false, link: { openOnClick: false }, undoRedo: { depth: 40 } }), documentPlaceholder('开始写点什么，或输入 / 添加内容…'), TaskList, TaskItem.configure({ nested: true }), ...extraExtensions, ...desktopEditorExtensions, Markdown],
  content: activeTab.content ?? blankDocument, contentType: activeTab.content === null ? 'json' : 'markdown',
  editorProps: {
    attributes: { 'aria-label': '文档编辑器', spellcheck: 'false' },
    handleKeyDown(view, event) {
      if (event.isComposing) return false;
      if (activeSlash && ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(event.key)) {
        event.preventDefault();
        if (event.key === 'Escape') closeSlash();
        else if (event.key === 'Enter') runSlash(slashIndex);
        else { slashIndex = (slashIndex + (event.key === 'ArrowDown' ? 1 : -1) + commands.length) % commands.length; renderSlash(); }
        return true;
      }
      return false;
    },
  },
  onTransaction({ editor }) {
    if (activeSlash && hasMultipleCursors(editor.state)) closeSlash();
  },
  onUpdate() { updateState(true); updateSlash(); features?.onUpdate(); },
  onSelectionUpdate() { updateState(); updateSlash(); },
});
function closeSlash() { activeSlash = false; $('#slash-menu').hidden = true; }
function renderBlockIcon(name) { return icon(name); }
function renderSlash() {
  $('#slash-items').innerHTML = commands.map(([title, desc, icon], index) => `<button class="slash-item ${index === slashIndex ? 'chosen' : ''}" data-command="${index}"><span class="block-icon">${renderBlockIcon(icon)}</span><span><strong>${title}</strong><small>${desc}</small></span></button>`).join('');
  $('#slash-items').querySelector('.chosen')?.scrollIntoView({ block: 'nearest' });
}
function updateSlash() {
  if (!editor.isEditable || hasMultipleCursors(editor.state)) {closeSlash();return;}
  const { $from, empty } = editor.state.selection;
  if (!empty || $from.parent.textContent !== '/' || !$from.parent.isTextblock) { closeSlash(); return; }
  if (!activeSlash) slashIndex = 0;
  activeSlash = true; renderSlash(); $('#slash-menu').hidden = false;
  const rect = editor.view.coordsAtPos(editor.state.selection.from);
  $('#slash-menu').style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 300))}px`;
  $('#slash-menu').style.top = `${Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - 420))}px`;
}
function runSlash(index) {
  if (!editor.isEditable) return;
  const { $from } = editor.state.selection;
  const from = $from.start();
  closeSlash(); const chain = editor.chain().focus().deleteRange({ from, to: from + 1 });
  if (commands[index][0] === '图片' || commands[index][0] === '链接') { chain.run(); if (commands[index][0] === '图片') features.imageDialog(); else features.linkDialog(); }
  else commands[index][3](chain).run();
}
$('#slash-items').addEventListener('mousedown', event => { const button = event.target.closest('[data-command]'); if (button) { event.preventDefault(); runSlash(Number(button.dataset.command)); } });
let previewScroll = 0, sourceScroll = 0;
function syncReadMode() {
  const editing = activeTab.editing;
  if (editor.isEditable !== editing) editor.setEditable(editing, false);
  document.body.classList.toggle('is-reading', !editing);
  $('#source-editor').readOnly = !editing;
  const button = $('#toggle-editing');
  button.setAttribute('aria-pressed', String(editing));
  button.setAttribute('aria-label', editing ? '切换阅读模式' : '进入编辑模式');
  button.title = editing ? '切换阅读模式' : '进入编辑模式';
  const label = editing ? '阅读' : '编辑';
  if (button.dataset.mode !== label) {button.innerHTML = icon(editing ? 'read' : 'edit') + `<span>${label}</span>`;button.dataset.mode = label;}
  for (const checkbox of document.querySelectorAll('.tiptap input[type=checkbox]')) checkbox.disabled = !editing;
}
function toggleEditing() {
  const scroll = $('.page-scroll').scrollTop;
  if (activeTab.editing) {exitSource();activeTab.editing = false;closeSlash();}
  else activeTab.editing = true;
  updateState();features?.onLoad();
  if (activeTab.editing) (sourceMode ? $('#source-editor') : editor.view.dom).focus({preventScroll:true});
  $('.page-scroll').scrollTop = scroll;
}
$('#toggle-editing').onclick = toggleEditing;
function syncViewMode() {
  document.body.classList.toggle('is-source', sourceMode);
  syncSourceLineNumbers(settings.showLineNumbers && sourceMode);
  $('#source').classList.toggle('active', sourceMode);
  $('#source').setAttribute('aria-pressed', String(sourceMode));
  $('#source').setAttribute('aria-label', sourceMode ? '查看预览' : '查看 Markdown 源码');
  $('#source').title = sourceMode ? '查看预览（Ctrl+Shift+M）' : '查看源码（Ctrl+Shift+M）';
  $('[data-view-icon="source"]').toggleAttribute('hidden', sourceMode);
  $('[data-view-icon="preview"]').toggleAttribute('hidden', !sourceMode);
}
function exitSource() {
  if (!sourceMode) return;
  sourceScroll = $('#source-editor').scrollTop;
  if ($('#source-editor').value !== sourceBefore) editor.commands.setContent($('#source-editor').value, { contentType: 'markdown' });
  sourceMode = false; $('#source-editor').value = ''; sourceBefore = '';
  $('#source-editor').hidden = true; $('#editor').hidden = false; syncViewMode();
  $('.page-scroll').scrollTop = previewScroll;
  features?.sourceChanged();
}
function toggleSource() {
  closeSlash();
  if (sourceMode) { exitSource(); if (activeTab.editing) editor.view.focus(); }
  else {
    previewScroll = $('.page-scroll').scrollTop;
    sourceBefore = editor.getMarkdown(); $('#source-editor').value = sourceBefore; sourceMode = true;
    $('#source-editor').hidden = false; $('#editor').hidden = true; syncViewMode();
    $('#source-editor').focus({ preventScroll: true }); $('#source-editor').scrollTop = sourceScroll;
  }
  updateState(); features?.sourceChanged();
}
let pendingConfirmation;
function showError(title, message) {
  $('#error-title').textContent = title; $('#error-message').textContent = String(message);
  if (!$('#error-dialog').open) $('#error-dialog').showModal();
}
$('#error-close').onclick = () => $('#error-dialog').close();
function confirmDiscard() {
  if (!dirty) return true;
  if (pendingConfirmation) return pendingConfirmation;
  const dialog = $('#confirm-dialog');
  let resolveDecision;
  const decision = new Promise(resolve => { resolveDecision = resolve; });
  pendingConfirmation = decision;
  let finished = false;
  let saving = false;
  const finish = result => {
    if (finished) return;
    finished = true;
    // Clear before hiding the dialog, so another close request can immediately
    // create its own confirmation after a canceled native save dialog.
    if (pendingConfirmation === decision) pendingConfirmation = null;
    dialog.removeEventListener('cancel', cancel);
    dialog.removeEventListener('close', closed);
    dialog.close();
    resolveDecision(result);
  };
  const cancel = event => { event.preventDefault(); if (!saving) finish(false); };
  // A previous close event may be queued when a new confirmation has already
  // opened. Only settle this decision if this dialog is actually closed.
  const closed = () => { if (!dialog.open) finish(false); };
  dialog.addEventListener('cancel', cancel);
  dialog.addEventListener('close', closed);
  $('#confirm-message').textContent = `“${fileName}”有未保存的修改。`;
  $('#confirm-cancel').onclick = () => finish(false);
  $('#confirm-discard').onclick = () => finish(true);
  $('#confirm-save').onclick = async () => {
    saving = true;
    dialog.querySelectorAll('button').forEach(button => { button.disabled = true; });
    const saved = await saveDocument();
    dialog.querySelectorAll('button').forEach(button => { button.disabled = false; });
    saving = false;
    finish(saved);
  };
  dialog.showModal(); $('#confirm-save').focus();
  return decision;
}
async function newDocument() {
  const tab = makeTab(); tabs.push(tab); switchTab(tab); editor.commands.focus('start');
}
function replaceDocument(content, contentType = 'markdown') {
  editor.commands.setContent(content, { contentType, emitUpdate: false });
  // Each file starts its own history. setContent alone leaves the previous
  // document in the undo stack and may merge a quick first paste into it.
  const state = editor.state;
  editor.view.updateState(EditorState.create({ schema: state.schema, doc: state.doc, plugins: state.plugins }));
}
async function loadDocument(data) {
  if (!data) return;
  if (data.path) {
    const canonical = path => path.replaceAll('\\', '/').toLowerCase();
    const existing = tabs.find(tab => tab.path && canonical(tab.path) === canonical(data.path));
    if (existing) { switchTab(existing); return; }
  }
  const replaceBlank = tabs.length === 1 && !dirty && !filePath && editor.isEmpty && !sourceMode;
  const blank = activeTab, tab = makeTab(data); tabs.push(tab); switchTab(tab);
  if (replaceBlank) { tabs = tabs.filter(item => item !== blank); renderTabs(); persist(); }
  toast('文档已打开');
}
async function openDocument() {
  try {
    if (window.desktop?.openFiles) { for (const data of await window.desktop.openFiles() || []) await loadDocument(data); }
    else if (window.desktop) await loadDocument(await window.desktop.open());
    else $('#file-input').click();
  } catch (error) { showError('打开失败', error.message || error); }
}
async function saveDocument(saveAs = false) {
  if (!saveAs && !activeTab.editing && !dirty && filePath) return true;
  const target = activeTab; snapshotTab(); const revision = target.revision, content = target.content;
  try {
    if (window.desktop) {
      const result = await window.desktop.save({ content, saveAs, path: target.path, name: target.name });
      if (!result) return false;
      target.name = result.name; target.path = result.path || target.path;
      if (target === activeTab) { fileName = target.name; filePath = target.path; }
      if (target.revision === revision && typeof result.content === 'string' && result.content !== content) {
        target.content = result.content; target.state = null;
        if (target === activeTab) {
          resetImageCache(target.path);
          if (sourceMode) $('#source-editor').value = result.content;
          else editor.commands.setContent(result.content, { contentType: 'markdown', emitUpdate: false });
          features?.onLoad();
        }
      }
    } else {
      const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
      const link = document.createElement('a'); link.href = url; link.download = target.name; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    target.dirty = target.revision !== revision;
    if (target === activeTab) { fileName = target.name; filePath = target.path; dirty = target.dirty; resetImageCache(filePath); }
    persist(); updateState(); toast(window.desktop ? '文档已保存' : 'Markdown 文件已导出'); return !target.dirty;
  } catch (error) { showError('保存失败', error.message || error); return false; }
}
$('#new').onclick = newDocument;
$('#open').onclick = openDocument;
$('#save').onclick = () => saveDocument();
$('#save-as').onclick = () => saveDocument(true);
$('#file-input').onchange = async event => {
  const files = [...event.target.files]; event.target.value = '';
  for (const file of files) {
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('文档不能超过 8 MiB');
      const content = new TextDecoder('utf-8', {fatal:true}).decode(await file.arrayBuffer());
      await loadDocument({name:file.name, content});
    } catch (error) { showError('打开失败', error.message || error); break; }
  }
};
$('#new-tab').onclick = newDocument;
$('#document-tabs').addEventListener('wheel', event => {
  if (event.deltaY && !event.ctrlKey) { event.preventDefault(); event.currentTarget.scrollLeft += event.deltaY; }
}, {passive:false});
$('#document-tabs').addEventListener('keydown', event => {
  if (!event.target.matches('.tab-select') || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  event.preventDefault();
  const index = tabs.indexOf(activeTab), tab = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : tabs[(index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
  switchTab(tab); $(`#document-tab-${tab.id}`).focus();
});
$('#source').onclick = toggleSource;
$('#source-editor').oninput = () => { if (!activeTab.editing) return; updateState(true); features?.sourceChanged(); };
function syncSidebar() {
  const collapsed = document.body.classList.contains('sidebar-hidden');
  $('#expand').setAttribute('aria-expanded', String(!collapsed));
  $('#expand').title = collapsed ? '展开侧栏' : '收起侧栏';
  $('#sidebar').inert = collapsed;
  $('#sidebar').setAttribute('aria-hidden', String(collapsed));
}
function toggleSidebar() { document.body.classList.toggle('sidebar-hidden'); syncSidebar(); }
$('#expand').onclick = toggleSidebar;
syncSidebar();
requestAnimationFrame(() => document.body.classList.add('layout-ready'));
$('#current').onclick = () => editor.commands.focus();
function syncSettings() {
  document.body.dataset.theme = settings.theme;
  if (window.desktop?.window && nativeTheme !== settings.theme) {
    nativeTheme = settings.theme;
    Promise.resolve(window.desktop.window(`theme-${settings.theme}`)).catch(() => { nativeTheme = null; });
  }
  document.body.classList.toggle('show-toolbar', settings.showToolbar);
  document.body.classList.toggle('show-statusbar', settings.showStatusbar);
  document.body.classList.toggle('outline-hidden', !settings.showOutline);
  document.body.classList.toggle('panels-static', !settings.panelAnimations);
  $('#panel-animations').checked = settings.panelAnimations;
  $('#toggle-outline').setAttribute('aria-expanded', String(settings.showOutline));
  $('#outline-panel').inert = !settings.showOutline;
  $('#outline-panel').setAttribute('aria-hidden', String(!settings.showOutline));
  document.body.style.setProperty('--editor-font-size', `${settings.fontSize}px`);
  document.body.style.setProperty('--editor-line-height', settings.lineHeight);
  document.body.style.setProperty('--content-width', `${settings.contentWidth}px`);
  document.body.dataset.font = settings.font;
  document.querySelectorAll('[data-theme-choice]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.themeChoice === settings.theme));
  });
  $('#startup-fullscreen').checked = settings.startupFullscreen;
  $('#startup-sidebar').checked = settings.startupSidebarCollapsed;
  $('#show-toolbar').checked = settings.showToolbar;
  $('#show-statusbar').checked = settings.showStatusbar;
  $('#show-line-numbers').checked = settings.showLineNumbers;
  document.body.classList.toggle('show-line-numbers', settings.showLineNumbers);
  syncRichLineNumbers(editor, settings.showLineNumbers);
  syncSourceLineNumbers(settings.showLineNumbers && sourceMode);
  $('#show-outline').checked = settings.showOutline;
  $('#setting-font').value = settings.font;
  $('#setting-font-size').value = settings.fontSize;
  $('#setting-line-height').value = settings.lineHeight;
  $('#setting-content-width').value = settings.contentWidth;
  $('#font-size-value').textContent = `${settings.fontSize}px`;
  $('#line-height-value').textContent = settings.lineHeight.toFixed(1);
  $('#content-width-value').textContent = `${settings.contentWidth}px`;
  documentScroll?.refresh();
  if (settings.showStatusbar) updateState();
}
function saveSettings() { storage.setItem('tekaku-settings', JSON.stringify(settings)); }
function openSettings() { syncSettings(); $('#settings-dialog').showModal(); updateAssociation(); }
let associationBusy=false, associationIsRegistered=false;
async function updateAssociation(action='status') {
  if(associationBusy)return;
  const available=Boolean(window.desktop?.integration);
  $('#register-association').disabled=true; $('#remove-association').disabled=true;
  if (!available) { $('#association-status').textContent='此功能需要 Windows 桌面版。'; return; }
  associationBusy=true;
  try { const state=await window.desktop.integration(action); $('#association-status').textContent=state.message; associationIsRegistered=state.registered; }
  catch(error) { showError('文件关联失败', error.message||error); }
  finally {associationBusy=false;$('#register-association').disabled=false;$('#remove-association').disabled=!associationIsRegistered;}
}
$('#register-association').onclick=()=>updateAssociation('register');
$('#remove-association').onclick=()=>updateAssociation('remove');
$('#toggle-outline').onclick=()=>{settings.showOutline=!settings.showOutline;syncSettings();saveSettings();};

$('#settings').onclick = openSettings;
$('#close-settings').onclick = () => $('#settings-dialog').close();
$('#settings-dialog').addEventListener('click', event => { if (event.target === $('#settings-dialog')) { const r = event.target.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) event.target.close(); } });
document.querySelectorAll('[data-theme-choice]').forEach(button => button.onclick = () => {
  settings.theme = button.dataset.themeChoice; syncSettings(); saveSettings();
});
for (const [id, key] of [['startup-fullscreen', 'startupFullscreen'], ['startup-sidebar', 'startupSidebarCollapsed'], ['show-toolbar', 'showToolbar'], ['show-statusbar', 'showStatusbar'], ['show-outline', 'showOutline'], ['panel-animations', 'panelAnimations'], ['show-line-numbers', 'showLineNumbers']]) $(`#${id}`).onchange = event => { settings[key] = event.target.checked; syncSettings(); saveSettings(); };
$('#setting-font').onchange = event => { settings.font = event.target.value; syncSettings(); saveSettings(); };
for (const [id, key] of [['setting-font-size', 'fontSize'], ['setting-line-height', 'lineHeight'], ['setting-content-width', 'contentWidth']]) $(`#${id}`).oninput = event => { settings[key] = Number(event.target.value); syncSettings(); saveSettings(); };
$('#reset-settings').onclick = () => { settings = { ...defaultSettings }; syncSettings(); saveSettings(); };

syncSettings();
let nativeFullscreen = Boolean(window.desktop?.window);
function syncWindowState(state) {
  if (!state) return;
  nativeFullscreen = state.fullscreen;
  const restore = state.fullscreen || state.maximized;
  $('#window-maximize').setAttribute('aria-label', restore ? '还原窗口' : '最大化窗口');
  $('#window-maximize').title = restore ? '还原窗口' : '最大化窗口';
  $('#window-maximize').innerHTML = icon(restore ? 'restore' : 'maximize');
  document.body.classList.toggle('is-fullscreen', Boolean(state.fullscreen));
  document.body.classList.toggle('is-maximized', Boolean(state.maximized));
}
async function windowAction(action) {
  try {
    if (window.desktop?.window) syncWindowState(await window.desktop.window(action));
    else if (action === 'fullscreen' || action === 'exit-fullscreen') {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (action === 'fullscreen') await document.documentElement.requestFullscreen();
    }
  } catch (error) { toast(`窗口操作失败：${error.message || error}`); }
}
window.addEventListener('tekaku-window-state', event => syncWindowState(event.detail));
document.addEventListener('fullscreenchange', () => { if (!window.desktop?.window) syncWindowState({fullscreen:Boolean(document.fullscreenElement),maximized:false}); });
if (!window.desktop?.window) $('.window-controls').hidden = true;
$('#window-minimize').onclick = () => windowAction('minimize');
$('#window-maximize').onclick = () => windowAction('maximize');
$('#window-close').onclick = () => windowAction('close');
let dragStart;
$('#titlebar').addEventListener('pointerdown', event => {
  if (event.button === 0 && !event.target.closest('button, input, a, #document-tabs')) dragStart = { x: event.screenX, y: event.screenY };
});
$('#titlebar').addEventListener('pointermove', event => {
  if (dragStart && event.buttons === 1 && Math.hypot(event.screenX - dragStart.x, event.screenY - dragStart.y) > 4) { dragStart = null; windowAction('drag'); }
});
window.addEventListener('pointerup', () => { dragStart = null; });
$('#titlebar').addEventListener('dblclick', event => { if (!event.target.closest('button, input, a, #document-tabs')) windowAction('maximize'); });
document.addEventListener('keydown', event => {
  if (event.defaultPrevented) return;
  if (event.key === 'F11') { event.preventDefault(); windowAction('fullscreen'); }
  if (event.key === 'Escape' && !document.querySelector('dialog[open]') && !activeSlash && nativeFullscreen) { event.preventDefault(); windowAction('exit-fullscreen'); }
  if ((event.ctrlKey || event.metaKey) && event.key === ',') { event.preventDefault(); if (!$('#settings-dialog').open) openSettings(); }
});
function selectGuide(id, focus = false) {
  for (const tab of document.querySelectorAll('[data-guide-tab]')) {
    const selected = tab.id === id;
    tab.setAttribute('aria-selected', String(selected)); tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
    if (focus && selected) tab.focus();
  }
  $('#help-body').scrollTop = 0;
}
for (const tab of document.querySelectorAll('[data-guide-tab]')) {
  tab.onclick = () => selectGuide(tab.id);
  tab.onkeydown = event => {
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...document.querySelectorAll('[data-guide-tab]')];
    selectGuide((event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : tabs[(tabs.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]).id, true);
  };
}
$('#help').onclick = () => $('#help-dialog').showModal();
$('#close-help').onclick = () => $('#help-dialog').close();
document.addEventListener('click', event => { if (!event.target.closest('#slash-menu') && !event.target.closest('.tiptap')) closeSlash(); });
document.querySelector('.toolbar-group').onmousedown = event => {
  const button = event.target.closest('[data-action]'); if (!activeTab.editing || !button) return; event.preventDefault(); exitSource();
  const chain = editor.chain().focus();
  const actions = { paragraph: () => chain.setParagraph(), heading: () => chain.toggleHeading({ level: 2 }), bold: () => chain.toggleBold(), italic: () => chain.toggleItalic(), strike: () => chain.toggleStrike(), code: () => chain.toggleCode(), bulletList: () => chain.toggleBulletList(), taskList: () => chain.toggleTaskList(), blockquote: () => chain.toggleBlockquote(), undo: () => chain.undo(), redo: () => chain.redo() };
  actions[button.dataset.action]().run(); updateState();
};
document.addEventListener('keydown', event => {
  if (!(event.metaKey || event.ctrlKey)) return;
  const key = event.key.toLowerCase();
  if (key === 'w') { event.preventDefault(); if (!document.querySelector('dialog[open]')) closeTab(); return; }
  if (event.key === 'Tab') { event.preventDefault(); switchTab(tabs[(tabs.indexOf(activeTab) + (event.shiftKey ? tabs.length - 1 : 1)) % tabs.length]); return; }
  if (['s', 'o', 'n'].includes(key) || (key === 'm' && event.shiftKey)) { event.preventDefault(); if (key === 's') saveDocument(event.shiftKey); if (key === 'o') openDocument(); if (key === 'n') newDocument(); if (key === 'm') toggleSource(); }
});
window.addEventListener('tekaku-close-request', async () => { if (await confirmAllTabs()) windowAction('close-confirmed'); });
window.addEventListener('beforeunload', event => { if (tabs.some(tab => tab.dirty) && !window.desktop) { event.preventDefault(); event.returnValue = ''; } });
features = installFeatures({ editor, exitSource, isSource: () => sourceMode, sourceField: () => $('#source-editor'), fileName: () => fileName, showError, toast });
installWindowFiles({ loadDocument, showError, toast, windowAction });
documentScroll = installDocumentScroll();
installReadOnlyGuard(editor, $('#source-editor'));
resetImageCache(filePath); updateState();
installExternalFiles({ loadDocument, showError, isBusy: () => closingTabs });
if (!window.desktop?.nextOpenFile && window.desktop?.initialFile) {
  try { const initial = await window.desktop.initialFile(false); if (initial) await loadDocument(await window.desktop.initialFile(true)); } catch (error) { showError('打开失败', error.message || error); }
}
window.addEventListener('blur', () => { if (tabs.some(tab => tab.dirty)) persist(); });
window.addEventListener('pagehide', () => { if (tabs.some(tab => tab.dirty)) persist(); });
if (!/Mac|iPhone|iPad/.test(navigator.platform)) {
  document.querySelectorAll('kbd, #source span').forEach(label => { label.textContent = label.textContent.replaceAll('⌘', 'Ctrl').replaceAll('⇧', 'Shift'); });
}

if (window.desktop?.window) windowAction('state');
