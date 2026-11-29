/* ============================================================
   《海里捞》—— 游戏主逻辑
   ------------------------------------------------------------
   文件职责：
     1. 工具函数（取元素、随机数、数值限制等）
     2. 存档读写（localStorage）
     3. 音效（浏览器自带音频合成，不加载任何音频文件）
     4. 页面切换（主页 / 地图 / 场景 / 图鉴 / 背包 / 占位页）
     5. 探查场景的五个环节：
        环节1 声呐感应 → 环节2 吊钩捕捞 → 环节3 合成清沙
        → 环节4 拼图修复 → 环节5 卡片展示入库

   想修改关卡文字、文物资料、难度数值？
   → 请打开 config.js，那里才是给非程序员准备的配置区。
   ============================================================ */

/* ==================== 0. 工具函数 ==================== */

// 取单个元素
function $(sel, root) { return (root || document).querySelector(sel); }
// 取多个元素（转成数组）
function $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }
// 把数值限制在 [a, b] 之间
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
// 防抖：窗口调整等高频事件合并处理
function debounce(fn, ms) { let t; return function () { const a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); }; }
// 可复现的伪随机数（同一种子每次生成同样序列，用于碎片锯齿、泥块位置等）
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
// 生成面板四角的角花 HTML
function cornerHTML() {
  return '<span class="corner c0"><svg class="i"><use href="#ic-corner"/></svg></span>' +
         '<span class="corner c1"><svg class="i"><use href="#ic-corner"/></svg></span>' +
         '<span class="corner c2"><svg class="i"><use href="#ic-corner"/></svg></span>' +
         '<span class="corner c3"><svg class="i"><use href="#ic-corner"/></svg></span>';
}
// 快速创建带样式的元素
function div(cls, style) {
  const el = document.createElement('div');
  if (cls) el.className = cls;
  if (style) Object.assign(el.style, style);
  return el;
}

/* ==================== 1. 存档读写（localStorage） ==================== */

// 默认存档结构：已通关 / 已入库 / 进行中的关卡与环节 / 静音
function defaultSave() {
  return { completed: [false, false, false], collected: [false, false, false], inProgress: null, mute: false };
}
function loadSave() {
  try {
    const raw = localStorage.getItem(GAME_CONFIG.saveKey);
    if (raw) return Object.assign(defaultSave(), JSON.parse(raw));
  } catch (e) { /* 读取失败就用默认存档 */ }
  return defaultSave();
}
function persist() {
  try { localStorage.setItem(GAME_CONFIG.saveKey, JSON.stringify(save)); } catch (e) { /* 部分浏览器禁用本地存储时静默失败 */ }
}
// 记录当前进行到哪个环节（未通关的关卡才记录；通关后重玩从头开始）
function saveInProgress() {
  if (Scene.level >= 0 && !save.completed[Scene.level]) {
    save.inProgress = { level: Scene.level, phase: Scene.phase };
  } else {
    save.inProgress = null;
  }
  persist();
}
// 关卡解锁规则：第1关直接可玩，之后每通关一关解锁下一关
function isLevelUnlocked(levelIndex) {
  if (levelIndex === null) return false;
  if (levelIndex === 0) return true;
  return !!save.completed[levelIndex - 1];
}
// 当前应该去打的关卡（第一个未通关的），全部通关返回 null
function currentTaskLevel() {
  for (let i = 0; i < LEVELS.length; i++) if (!save.completed[i]) return i;
  return null;
}

/* ==================== 2. 音效（合成音，不联网、无音频文件） ==================== */

const Sound = {
  ctx: null,
  muted: false,
  // 浏览器要求用户点击过页面后才允许出声，这里在首次点击时解锁
  unlock() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* 不支持就算了 */ }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  // 播放一个简单的音（频率、时长、波形、音量、延迟、滑音）
  tone(freq, dur, type, vol, when, slideTo) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + (when || 0);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.15, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  },
  // 按名字播放预设音效
  play(name) {
    switch (name) {
      case 'click':  this.tone(640, 0.07, 'sine', 0.10); break;
      case 'grab':   this.tone(300, 0.06, 'triangle', 0.12); break;
      case 'pop':    this.tone(340, 0.09, 'triangle', 0.16); this.tone(510, 0.10, 'sine', 0.12, 0.05); break;
      case 'merge':  this.tone(300, 0.12, 'triangle', 0.16); this.tone(420, 0.14, 'triangle', 0.14, 0.07); break;
      case 'brush':  this.tone(900, 0.35, 'sine', 0.06, 0, 280); break;
      case 'catch':  this.tone(220, 0.10, 'square', 0.07); this.tone(160, 0.12, 'square', 0.07, 0.06); break;
      case 'debris': this.tone(330, 0.12, 'triangle', 0.12); this.tone(220, 0.16, 'triangle', 0.10, 0.08); break;
      case 'snap':   this.tone(880, 0.12, 'sine', 0.14); this.tone(1320, 0.18, 'sine', 0.10, 0.07); break;
      case 'lock':   this.tone(520, 0.12, 'sine', 0.14); this.tone(780, 0.20, 'sine', 0.12, 0.08); break;
      case 'win':    this.tone(660, 0.10, 'triangle', 0.16); this.tone(880, 0.10, 'triangle', 0.16, 0.09); this.tone(1100, 0.16, 'triangle', 0.15, 0.18); break;
      case 'success': [523, 659, 784, 1046].forEach(function (f, i) { Sound.tone(f, 0.22, 'sine', 0.14, i * 0.09); }); break;
      case 'chime':  this.tone(880, 0.3, 'sine', 0.12); this.tone(1318, 0.4, 'sine', 0.09, 0.1); break;
    }
  }
};

/* ==================== 3. 全局状态 ==================== */

let save = loadSave();            // 存档对象（通关/入库/静音）
const App = { page: 'home', mapSelected: null, pendingUnlock: null, advanceTimer: null };
// 游戏背景音乐（BGM/深海旧声.mp3）：全游戏循环播放，沿用右上角静音开关
const HomeMusic = {
  audio: null,
  init() {
    this.audio = new Audio('BGM/深海旧声.mp3');
    this.audio.loop = true;
    this.audio.volume = 0.32;
    this.audio.preload = 'auto';
  },
  // 按静音状态播放/暂停。浏览器规定页面必须先有一次用户操作才允许出声，
  // 若首次 play() 被拒绝，会在用户下一次点击时由全局重试逻辑再次调用
  sync() {
    if (!this.audio) return;
    if (!Sound.muted) {
      const result = this.audio.play();
      if (result && result.catch) result.catch(function () { /* 等下一次用户操作再重试 */ });
    } else {
      this.audio.pause();
    }
  }
};
// 探查场景的当前状态
const Scene = {
  level: -1,        // 当前关卡下标（0/1/2）
  phase: 1,         // 当前环节（1~5）
  energy: 100,      // 精灵能量
  integrity: 60,    // 文物完整度(%)
  paused: false,    // 是否处于暂停层
  introOpen: false, // 环节介绍卡是否打开
  loopId: null,     // 动画循环 id（声呐/捕捞用）
  abort: null,      // 用于批量解绑本环节的事件监听
  stageRect: null,  // 舞台尺寸缓存
  state: {},        // 当前环节的临时数据（进度、泥块、碎片等）
};

/* ==================== 4. 粒子背景层 ==================== */

// 给页面填充光束、星点金尘、上浮气泡（位置随机）
function fillFxLayer(el, opt) {
  opt = opt || {};
  const frag = document.createDocumentFragment();
  let i;
  for (i = 0; i < (opt.beams || 0); i++) {
    const b = document.createElement('div');
    b.className = 'beam';
    b.style.setProperty('--x', (8 + Math.random() * 84) + '%');
    b.style.setProperty('--r', (Math.random() * 30 - 15) + 'deg');
    b.style.setProperty('--t', (6 + Math.random() * 5) + 's');
    b.style.setProperty('--d', (Math.random() * 3) + 's');
    frag.appendChild(b);
  }
  for (i = 0; i < (opt.stars || 0); i++) {
    const s = document.createElement('div');
    s.className = 'star';
    s.style.setProperty('--x', (Math.random() * 100) + '%');
    s.style.setProperty('--y', (Math.random() * 100) + '%');
    s.style.setProperty('--t', (2 + Math.random() * 3) + 's');
    s.style.setProperty('--d', (Math.random() * 3) + 's');
    frag.appendChild(s);
  }
  for (i = 0; i < (opt.bubbles || 0); i++) {
    const b = document.createElement('div');
    b.className = 'bubble';
    b.style.setProperty('--x', (Math.random() * 100) + '%');
    b.style.setProperty('--s', (0.8 + Math.random() * 1.6) + 'rem');
    b.style.setProperty('--t', (9 + Math.random() * 7) + 's');
    b.style.setProperty('--d', (Math.random() * 8) + 's');
    b.style.setProperty('--dx', (Math.random() * 4 - 2) + 'rem');
    frag.appendChild(b);
  }
  el.appendChild(frag);
}

/* ==================== 5. 页面切换 ==================== */

function showPage(name) {
  $$('.page').forEach(function (p) { p.classList.remove('active'); });
  const pg = $('#page-' + name);
  pg.classList.add('active');
  App.page = name;
  HomeMusic.sync();
  // 关掉可能还开着的浮层
  $$('.overlay-panel').forEach(function (o) { o.classList.remove('show'); });
  // 各页面的进入钩子
  if (name === 'map') renderMap();
  if (name === 'gallery') renderGallery();
  if (name === 'backpack') renderBackpack();
  if (name === 'archive') renderArchive();
  if (name === 'workshop') fitWorkshopFrame();
}

/* ==================== 6. 主页 ==================== */

function applyMuteUI() {
  $('#btn-mute use').setAttribute('href', Sound.muted ? '#ic-sound-off' : '#ic-sound-on');
}
function bindHome() {
  // 六个云瓣按钮
  $$('.petal-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      Sound.play('click');
      const goto = b.dataset.goto;
      if (goto === 'map') showPage('map');
      else if (goto === 'gallery') showPage('gallery');
      else if (goto === 'backpack') showPage('backpack');
      else if (goto === 'archive') showPage('archive');
      else if (goto === 'sprite') showPage('sprite');
      else if (goto === 'workshop') showPage('workshop');
      else if (goto === 'placeholder') openPlaceholder(b.dataset.ph);
    });
  });
  // 声音开关
  $('#btn-mute').addEventListener('click', function () {
    Sound.muted = !Sound.muted;
    HomeMusic.sync();
    save.mute = Sound.muted;
    persist();
    applyMuteUI();
  });
}

/* ==================== 7. 海域地图页 ==================== */

// 蜿蜒路径与节点坐标（% 坐标，节点1在最上，节点3在最下）
const MAP_POS = [[55, 20], [42, 46], [58, 72]];
const MAP_PATH_D = 'M 55 8 C 45 12 48 16 55 20 C 62 24 58 30 52 36 C 46 42 46 44 42 46 C 38 48 40 54 48 60 C 56 66 62 68 58 72 C 55 75 56 78 56 82';

function renderMap() {
  // 1) 沙海路径
  $('#map-path-svg').innerHTML =
    '<path class="sand-path" d="' + MAP_PATH_D + '"/>' +
    '<path class="sand-path-edge" d="' + MAP_PATH_D + '"/>' +
    '<path class="gold-path" d="' + MAP_PATH_D + '"/>';
  // 2) 节点
  const wrap = $('#map-nodes');
  wrap.innerHTML = '';
  const icons = { lotus: 'ic-m-lotus', statue: 'ic-m-statue', jar: 'ic-m-jar', lock: 'ic-m-lock' };
  // 默认选中：当前任务关卡对应的节点；全通关则选第1关方便重玩
  const task = currentTaskLevel();
  let defaultSel = null;
  MAP_NODES.forEach(function (node, i) {
    if (node.levelIndex !== null && isLevelUnlocked(node.levelIndex)) {
      if (defaultSel === null) defaultSel = i;
      if (node.levelIndex === task) defaultSel = i;
    }
  });
  App.mapSelected = defaultSel;

  MAP_NODES.forEach(function (node, i) {
    const locked = !isLevelUnlocked(node.levelIndex);
    const done = node.levelIndex !== null && save.completed[node.levelIndex];
    const isTask = node.levelIndex !== null && node.levelIndex === task;
    // 节点三要素：位置（site）/ 文物 / 关卡
    const lv = node.levelIndex !== null ? LEVELS[node.levelIndex] : null;
    const relic = lv ? lv.relic.name : '—';
    const levelNo = lv ? '第 ' + lv.id + ' 关' : '—';
    const el = document.createElement('div');
    el.className = 'map-node' + (locked ? ' locked' : '') + (i % 2 === 0 ? ' label-right' : ' label-left');
    el.style.left = MAP_POS[i][0] + '%';
    el.style.top = MAP_POS[i][1] + '%';
    el.innerHTML =
      '<div class="node-ring">' +
        '<svg class="i"><use href="#' + icons[locked ? 'lock' : node.icon] + '"/></svg>' +
        (done ? '<span class="node-badge"><svg class="i"><use href="#ic-check"/></svg></span>' : '') +
        (isTask ? '<span class="node-flag">任务</span>' : '') +
      '</div>' +
      '<div class="node-info">' +
        '<div class="node-label"><span class="k">位置</span>' + (node.site || node.name) + '</div>' +
        '<div class="node-meta"><span class="k">文物</span>' + relic + '</div>' +
        '<div class="node-meta"><span class="k">关卡</span>' + levelNo + '</div>' +
      '</div>';
    // 点击节点
    const ring = el.querySelector('.node-ring');
    ring.addEventListener('click', function () {
      if (locked) {
        toast(node.open ? '该海域尚未解锁，先完成前面的关卡吧' : '后续海域尚未开放');
        return;
      }
      Sound.play('click');
      App.mapSelected = i;
      applyMapSelection();
    });
    wrap.appendChild(el);
  });
  applyMapSelection();
  // 解锁新海域的提示
  if (App.pendingUnlock) {
    toast('新海域「' + App.pendingUnlock + '」已解锁！');
    App.pendingUnlock = null;
  }
}

// 刷新地图上选中态与底部按钮
function applyMapSelection() {
  $$('.map-node').forEach(function (el, i) {
    el.classList.toggle('selected', i === App.mapSelected);
  });
  const btn = $('#map-enter');
  if (App.mapSelected === null) {
    btn.classList.add('disabled');
    $('#map-hint').textContent = '选择一处已解锁的海域';
  } else {
    btn.classList.remove('disabled');
    const node = MAP_NODES[App.mapSelected];
    const lv = node.levelIndex !== null ? LEVELS[node.levelIndex] : null;
    $('#map-hint').textContent = '已选：' + (node.site || node.name) + (lv ? '（第 ' + lv.id + ' 关）' : '');
  }
}

function bindMap() {
  $('#map-back').addEventListener('click', function () {
    Sound.play('click');
    showPage('home');
  });
  $('#map-enter').addEventListener('click', function () {
    if (App.mapSelected === null) { toast('请先选择一处已解锁的海域'); return; }
    const node = MAP_NODES[App.mapSelected];
    if (node.levelIndex === null || !isLevelUnlocked(node.levelIndex)) {
      toast('该海域尚未解锁，先完成前面的关卡吧');
      return;
    }
    Sound.play('click');
    enterScene(node.levelIndex);
  });
  $('#map-reset').addEventListener('click', function () {
    showConfirm('重置进度', '将清除全部通关记录与已入库文物，确定要重置吗？', resetSave);
  });
}

/* ==================== 8. 探查场景：总控 ==================== */

// 进入某关卡的探查场景
function enterScene(levelIndex) {
  const lv = LEVELS[levelIndex];
  Scene.level = levelIndex;
  Scene.energy = GAME_CONFIG.energyMax;
  Scene.integrity = GAME_CONFIG.integrityBase;
  Scene.paused = false;
  Scene.introOpen = false;
  // 场景背景按关卡深浅调色
  $('#scene-bg').className = 'page-bg scene-bg ' + lv.bg;
  // 深度是本关固定值
  $('#chip-depth').textContent = lv.depth;
  // 已通关的关卡重玩时从环节1开始；未通关的接着上次的环节
  let startPhase = 1;
  if (!save.completed[levelIndex] && save.inProgress && save.inProgress.level === levelIndex) {
    startPhase = save.inProgress.phase;
  }
  showPage('scene');
  setPhase(startPhase);
}

// 切换到某个环节：先清理上一个环节，再搭建本环节的舞台
function setPhase(n) {
  cleanupPhase();
  Scene.phase = n;
  Scene.state = {};
  buildPhaseStage(n);
  updateSideButtons();
  updateStatusBar();
  updateBottomBar();
  updateTags();
  saveInProgress();
  if (n === 5) {
    // 展示卡片直接出现，不再弹介绍
  } else {
    showIntro(n);
  }
}

// 清理当前环节：停动画、解绑事件、清舞台
function cleanupPhase() {
  if (Scene.loopId !== null) { cancelAnimationFrame(Scene.loopId); Scene.loopId = null; }
  if (Scene.abort) { Scene.abort.abort(); Scene.abort = null; }
  clearTimeout(App.advanceTimer);
  Scene.introOpen = false;
  $('#intro-card').classList.remove('show');
  const stage = $('#stage');
  if (stage) stage.innerHTML = '';
}

// 环节完成：横幅庆祝 → 短暂停顿 → 进入下一环节
function completePhase(n) {
  const ph = PHASES[n - 1];
  showBanner(ph.banner, ph.bannerSub);
  Sound.play('success');
  // 环节奖励：感应与清洗完成回复精灵能量；拼图完成补满完整度
  if (n === 1 || n === 3) {
    Scene.energy = Math.min(GAME_CONFIG.energyMax, Scene.energy + GAME_CONFIG.energyBonusPerPhase);
  }
  if (n === 4) Scene.integrity = 100;
  updateStatusBar();
  clearTimeout(App.advanceTimer);
  App.advanceTimer = setTimeout(function () { setPhase(n + 1); }, 1600);
}

// 按环节编号搭建舞台内容
function buildPhaseStage(n) {
  Scene.stageRect = $('#stage').getBoundingClientRect();
  Scene.abort = new AbortController();   // 本环节所有事件监听都挂在这个信号上，便于整体解绑
  if (n === 1) buildSonar();
  else if (n === 2) buildFishing();
  else if (n === 3) buildCleaning();
  else if (n === 4) buildPuzzle();
  else if (n === 5) buildDisplay();
}

// 舞台尺寸（带缓存，动画循环里反复调用不卡顿）
function stageRect() {
  if (!Scene.stageRect || !Scene.stageRect.width) {
    Scene.stageRect = $('#stage').getBoundingClientRect();
  }
  return Scene.stageRect;
}

// 顶部状态栏：深度（固定）/ 完整度 / 能量
function updateStatusBar() {
  $('#chip-int').textContent = Scene.integrity + '%';
  $('#chip-int-bar').style.width = Scene.integrity + '%';
  $('#chip-energy').textContent = Math.round(Scene.energy);
  $('#chip-energy-bar').style.width = (Scene.energy / GAME_CONFIG.energyMax * 100) + '%';
}

// 右侧五个环节按钮：已完成的打勾，当前的发光，未到达的置灰
function updateSideButtons() {
  $$('#scene-btns .scene-btn').forEach(function (btn) {
    const p = Number(btn.dataset.phase);
    btn.classList.toggle('done', p < Scene.phase);
    btn.classList.toggle('current', p === Scene.phase);
    btn.classList.toggle('locked', p > Scene.phase);
  });
}

// 底部主按钮：文案与可用状态随环节变化
function updateBottomBar() {
  const ph = PHASES[Scene.phase - 1];
  const btn = $('#scene-main-btn');
  const txt = $('#scene-main-text');
  txt.textContent = ph.button;
  btn.classList.remove('disabled');
  if (Scene.phase === 1) {
    btn.classList.add('disabled');   // 声呐环节：扫描自动进行，按钮仅作状态展示
  } else if (Scene.phase === 2) {
    const st = Scene.state.fishing;
    if (st && st.mode !== 'swing') { txt.textContent = '收钩中…'; btn.classList.add('disabled'); }
  } else if (Scene.phase === 3) {
    const st = Scene.state.cleaning;
    const hasBig = st && st.blobs.some(function (b) { return b.tier === 2 && !b.dead; });
    if (!hasBig) btn.classList.add('disabled');   // 还没有大沙团时按钮置灰
  } else if (Scene.phase === 5) {
    txt.textContent = '返回地图';
  }
  $('#scene-pause-btn').style.display = (Scene.phase === 5) ? 'none' : '';
}

// 舞台上方：文物名称标签 + 当前状态标签
function updateTags() {
  $('#tag-name').textContent = LEVELS[Scene.level].relic.name;
  $('#tag-status').textContent = PHASES[Scene.phase - 1].status;
}

// 场景内各按钮的绑定（只在启动时执行一次）
function bindSceneShell() {
  // 右侧环节按钮：点已完成的/未到达的给出提示
  $$('#scene-btns .scene-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const p = Number(btn.dataset.phase);
      if (p < Scene.phase) toast('该环节已完成');
      else if (p > Scene.phase) toast('请先完成当前环节');
      else toast(PHASES[p - 1].hint || PHASES[p - 1].desc);
    });
  });
  // 底部主按钮
  $('#scene-main-btn').addEventListener('click', function () {
    const p = Scene.phase;
    if (p === 2) dropHook();
    else if (p === 3) brushAllBig();
    else if (p === 4) toast(PHASES[3].hint);
    else if (p === 5) leaveSceneToMap();
  });
  // 暂停观察
  $('#scene-pause-btn').addEventListener('click', openPause);
  $('#pause-resume').addEventListener('click', function () {
    Sound.play('click');
    Scene.paused = false;
    $('#pause-overlay').classList.remove('show');
  });
  $('#pause-map').addEventListener('click', function () {
    Sound.play('click');
    Scene.paused = false;
    if (Scene.phase === 5 && !save.collected[Scene.level]) toast('还没有收入图鉴，本关还未通关哦');
    cleanupPhase();
    showPage('map');
  });
  $('#pause-reset').addEventListener('click', function () {
    showConfirm('重置进度', '将清除全部通关记录与已入库文物，确定要重置吗？', function () {
      resetSave();
      Scene.paused = false;
      showPage('home');
    });
  });
  // 环节介绍卡的「开始」按钮
  $('#intro-start').addEventListener('click', function () {
    Sound.play('click');
    $('#intro-card').classList.remove('show');
    Scene.introOpen = false;
    if (Scene.phase === 1) startSonarLoop();
    if (Scene.phase === 2) startFishingLoop();
  });
}

// 离开场景回到地图（环节5的返回按钮也走这里）
function leaveSceneToMap() {
  if (Scene.phase === 5 && !save.collected[Scene.level]) {
    toast('还没有收入图鉴，本关还未通关哦');
  }
  cleanupPhase();
  showPage('map');
}

/* ==================== 9. 环节1：声呐感应 ==================== */

function buildSonar() {
  const stage = $('#stage');
  const r = stageRect();
  const st = Scene.state.sonar = {
    progress: 0, done: false,
    relicX: r.width * 0.55, relicY: r.height * 0.62,   // 文物藏在沙下的位置
    light: { x: r.width * 0.5, y: r.height * 0.30 },    // 光圈当前位置
    target: { x: r.width * 0.5, y: r.height * 0.30 },   // 光圈目标位置（跟随指针）
    last: 0,
  };
  stage.innerHTML = '';
  // 海床沙地
  stage.appendChild(div('sandbed'));
  // 沙下文物微光（玩家寻找的线索）
  const spot = div('glow-spot');
  spot.style.left = st.relicX + 'px'; spot.style.top = st.relicY + 'px';
  stage.appendChild(spot);
  // 文物本体（随感应度逐渐显现）
  const reveal = div('relic-reveal');
  reveal.style.left = st.relicX + 'px'; reveal.style.top = (st.relicY - r.height * 0.03) + 'px';
  reveal.style.width = (r.width * 0.30) + 'px';
  reveal.style.height = (r.width * 0.30 * 0.75) + 'px';
  reveal.style.opacity = '0.12';
  reveal.innerHTML = '<svg viewBox="0 0 320 240" style="width:100%;height:100%">' + relicContent(Scene.level, 'snr', 'play') + '</svg>';
  stage.appendChild(reveal);
  st.reveal = reveal;
  // 探照光圈
  const light = div('sonar-light');
  light.style.left = st.light.x + 'px'; light.style.top = st.light.y + 'px';
  stage.appendChild(light);
  st.lightEl = light;
  // 感应度进度条
  const bar = div('stage-progress');
  bar.innerHTML =
    '<div class="stage-progress-label"><span>感应度</span><span class="stage-progress-val">0%</span></div>' +
    '<div class="stage-progress-track"><div class="stage-progress-fill"></div></div>';
  stage.appendChild(bar);
  st.fill = bar.querySelector('.stage-progress-fill');
  st.val = bar.querySelector('.stage-progress-val');
  // 首次操作提示气泡
  const hint = div('hint-bubble');
  hint.style.left = (r.width * 0.14) + 'px'; hint.style.top = (r.height * 0.08) + 'px';
  hint.textContent = '拖动光圈，在沙床上寻找微光';
  stage.appendChild(hint);
  st.hint = hint;
  // 指针在舞台上移动 → 光圈跟随
  const onMove = function (e) {
    const rr = stageRect();
    st.target.x = clamp(e.clientX - rr.left, 0, rr.width);
    st.target.y = clamp(e.clientY - rr.top, 0, rr.height);
    if (st.hint) { st.hint.remove(); st.hint = null; }   // 动一下就撤掉提示
  };
  stage.addEventListener('pointerdown', onMove, { signal: Scene.abort.signal });
  stage.addEventListener('pointermove', onMove, { signal: Scene.abort.signal });
}

// 开始声呐动画循环（介绍卡点「开始」后调用）
function startSonarLoop() {
  if (Scene.loopId !== null) return;
  const loop = function (now) {
    Scene.loopId = requestAnimationFrame(loop);
    if (Scene.paused || Scene.introOpen) return;
    const st = Scene.state.sonar;
    if (!st || st.done) return;
    const r = stageRect();
    const dt = clamp(st.last ? (now - st.last) / 1000 : 0, 0, 0.05);
    st.last = now;
    // 光圈平滑跟随指针
    st.light.x += (st.target.x - st.light.x) * 0.16;
    st.light.y += (st.target.y - st.light.y) * 0.16;
    st.lightEl.style.left = st.light.x + 'px';
    st.lightEl.style.top = st.light.y + 'px';
    // 光圈离文物越近，感应度涨得越快；离远则缓慢回落
    const d = Math.hypot(st.light.x - st.relicX, st.light.y - st.relicY);
    const R = r.width * 0.30;   // 判定范围（宽松，不难找）
    if (d < R) st.progress = clamp(st.progress + (1 - d / R) * 34 * dt, 0, 100);
    else st.progress = clamp(st.progress - 5 * dt, 0, 100);
    // 更新进度条与文物显现程度
    st.fill.style.width = st.progress + '%';
    st.val.textContent = Math.round(st.progress) + '%';
    st.reveal.style.opacity = (0.12 + 0.88 * st.progress / 100).toFixed(2);
    // 感应度满 → 锁定目标，完成环节
    if (st.progress >= 100) {
      st.done = true;
      const ring = div('lock-ring');
      ring.style.left = st.relicX + 'px'; ring.style.top = st.relicY + 'px';
      $('#stage').appendChild(ring);
      spawnSparks(st.relicX, st.relicY, 14, 70);
      Sound.play('lock');
      completePhase(1);
    }
  };
  Scene.loopId = requestAnimationFrame(loop);
}

/* ==================== 10. 环节2：黄金矿工式捕捞 ==================== */

// 杂物出现的位置（相对舞台的坐标，避开中央的文物）
const FISH_SPOTS = [[0.20, 0.26], [0.80, 0.32], [0.24, 0.55], [0.78, 0.60]];

function buildFishing() {
  const stage = $('#stage');
  const r = stageRect();
  const lv = LEVELS[Scene.level];
  const st = Scene.state.fishing = {
    mode: 'swing',      // swing 左右摆动 / descend 下放 / retract 回收
    angle: 0,           // 吊绳与竖直方向的夹角（弧度）
    len: r.height * 0.10,
    t: 0, last: 0,
    target: null,       // 钩住的物件
    objects: [],        // 场景里的物件（文物 + 杂物）
    pivotX: r.width * 0.5, pivotY: r.height * 0.055,
    bottomLen: 0,
  };
  stage.innerHTML = '';
  // 吊机（顶部吊臂）
  const cw = r.width * 0.30;
  const ch = cw * 44 / 120;
  const crane = div('crane');
  crane.style.width = cw + 'px';
  crane.style.height = ch + 'px';
  crane.style.left = (st.pivotX - cw * 112 / 120) + 'px';
  crane.style.top = (st.pivotY - ch * 8 / 44) + 'px';
  crane.innerHTML =
    '<svg viewBox="0 0 120 44" style="width:100%;height:100%">' +
      '<path d="M 16 40 L 16 12" stroke="#c8a86a" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M 16 12 L 112 8" stroke="#c8a86a" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M 16 12 L 112 8 L 16 40" stroke="#b98a42" stroke-width="1.5" fill="rgba(127,200,216,0.15)"/>' +
      '<circle cx="112" cy="8" r="5.5" fill="#e8c987" stroke="#b98a42" stroke-width="1.5"/>' +
      '<circle cx="16" cy="40" r="7" fill="#8a6a3a" stroke="#5b4527" stroke-width="1.5"/>' +
    '</svg>';
  stage.appendChild(crane);
  // 摆动容器：吊绳 + 吊钩作为一个整体，绕顶部固定支点（pivot）做单摆。
  // 容器内吊绳从支点垂直垂下，吊钩固定在绳子最末端——两者共用同一套
  // 旋转与长度计算，结构上不可能脱节。
  const ropeWrap = div('rope-wrap');
  ropeWrap.style.left = (st.pivotX - 1.5) + 'px';
  ropeWrap.style.top = st.pivotY + 'px';
  ropeWrap.style.height = st.len + 'px';
  ropeWrap.innerHTML = '<div class="rope" style="width:0.3rem;height:100%"></div>';
  // 吊钩放进容器内部，固定在绳端
  const hook = div('hook');
  hook.style.width = '3.6rem'; hook.style.height = '3.6rem';
  hook.innerHTML = '<svg class="i" style="width:100%;height:100%"><use href="#ic-s-pick"/></svg>';
  ropeWrap.appendChild(hook);
  st.hook = hook;
  // 连接点：钩子元素内 (宽/2, 高×2.2/3.6) 处与绳底精确重合；
  // 尺寸在构建时实测，任何窗口缩放都保持对齐
  st.ropeHalf = ropeWrap.offsetWidth / 2;
  st.hookW = hook.offsetWidth;
  st.hookH = hook.offsetHeight;
  st.hookAnchorY = 2.2 / 3.6;
  // 初始位置（介绍卡未关时动画循环不更新，先摆好避免悬空闪现）
  st.hook.style.left = (st.ropeHalf - st.hookW / 2) + 'px';
  st.hook.style.top = (st.len - st.hookH * st.hookAnchorY) + 'px';
  stage.appendChild(ropeWrap);
  st.ropeWrap = ropeWrap;
  // 目标文物（固定在底部中央，判定宽松）
  st.objects.push(makeFishObj('relic', lv.relic.name, 0.5, 0.80, r.width * 0.22, true));
  // 杂物（固定在两侧，不遮挡文物）
  const spots = FISH_SPOTS.slice(0, lv.debris.length);
  lv.debris.forEach(function (name, k) {
    st.objects.push(makeFishObj('debris', name, spots[k][0], spots[k][1], r.width * 0.105, false));
  });
  // 底部一点沙色光晕
  const bedGlow = div('glow-spot');
  bedGlow.style.left = (r.width * 0.5) + 'px';
  bedGlow.style.top = (r.height * 0.97) + 'px';
  bedGlow.style.width = '100%';
  stage.appendChild(bedGlow);
}

// 创建一个水中的物件（文物或杂物）
function makeFishObj(type, name, nx, ny, size, isRelic) {
  const r = stageRect();
  const el = div('fishing-obj' + (isRelic ? ' relic-obj' : ''));
  el.style.width = size + 'px';
  el.style.height = (size * (isRelic ? 0.75 : 1)) + 'px';
  const obj = {
    type: type, name: name,
    x: nx * r.width, y: ny * r.height,
    r: (isRelic ? size * 0.60 : size * 0.42),   // 文物判定半径给得很宽松
    el: el, alive: true, caught: false,
  };
  el.style.left = obj.x + 'px';
  el.style.top = obj.y + 'px';
  el.innerHTML = isRelic
    ? '<div class="obj-glow"></div><svg viewBox="0 0 320 240" class="debris-svg">' + relicContent(Scene.level, 'fsr', 'play') + '</svg>'
    : debrisSVG(name, 'fs' + name + Math.random());
  $('#stage').appendChild(el);
  return obj;
}

// 放下吊钩（底部主按钮）
function dropHook() {
  const st = Scene.state.fishing;
  if (!st || st.mode !== 'swing') return;
  Sound.play('grab');
  st.mode = 'descend';
  // 本次下放最多伸到海底（按当前角度换算绳长）
  st.bottomLen = (stageRect().height * 0.97 - st.pivotY) / Math.cos(st.angle);
  updateBottomBar();
}

// 开始捕捞动画循环（介绍卡点「开始」后调用）
function startFishingLoop() {
  if (Scene.loopId !== null) return;
  const loop = function (now) {
    Scene.loopId = requestAnimationFrame(loop);
    if (Scene.paused || Scene.introOpen) return;
    const st = Scene.state.fishing;
    if (!st || st.mode === 'done') return;
    const r = stageRect();
    const dt = clamp(st.last ? (now - st.last) / 1000 : 0, 0, 0.05);
    st.last = now;
    // —— 左右摆动 ——
    if (st.mode === 'swing') {
      st.t += dt;
      st.angle = 0.9 * Math.sin(st.t * 1.6);   // 最大摆角约 0.9 弧度
    }
    // —— 下放 ——
    else if (st.mode === 'descend') {
      st.len += r.height * 1.05 * dt;
      const hit = nearestHit(st, r);
      if (hit) {
        st.len = hit.len;
        st.target = hit.obj;
        st.mode = 'retract';
        Sound.play('catch');
        if (hit.obj.type === 'debris') {
          hit.obj.caught = true;
          hit.obj.el.classList.add('caught');
        }
      } else if (st.len >= st.bottomLen) {
        st.mode = 'retract';   // 没碰到任何东西，空钩收回
        st.target = null;
      }
    }
    // —— 回收 ——
    else if (st.mode === 'retract') {
      const speed = (st.target && st.target.type === 'relic') ? 0.42 : 0.95;   // 文物重，回收慢
      st.len -= r.height * speed * dt;
      if (st.len <= r.height * 0.10) resolveCatch(st);
    }
    // —— 更新吊绳、吊钩、被钩物件的位置 ——
    const dx = Math.sin(st.angle), dy = Math.cos(st.angle);
    const tipX = st.pivotX + dx * st.len, tipY = st.pivotY + dy * st.len;
    st.ropeWrap.style.height = st.len + 'px';
    st.ropeWrap.style.transform = 'rotate(' + st.angle + 'rad)';
    // 吊钩在容器内部：水平居中于吊绳，连接点固定在绳底（随绳长升降）
    st.hook.style.left = (st.ropeHalf - st.hookW / 2) + 'px';
    st.hook.style.top = (st.len - st.hookH * st.hookAnchorY) + 'px';
    if (st.target) {
      st.target.el.style.left = tipX + 'px';
      st.target.el.style.top = tipY + 'px';
    }
  };
  Scene.loopId = requestAnimationFrame(loop);
}

// 计算下放过程中最先碰到的物件（沿绳方向做 射线-圆 相交检测）
function nearestHit(st, r) {
  const dx = Math.sin(st.angle), dy = Math.cos(st.angle);
  let best = null, bestLen = Infinity;
  st.objects.forEach(function (o) {
    if (!o.alive) return;
    const fx = o.x - st.pivotX, fy = o.y - st.pivotY;
    const f = fx * dx + fy * dy;               // 物件在绳方向上的投影距离
    if (f <= 0) return;
    const perp2 = fx * fx + fy * fy - f * f;   // 到绳的垂直距离平方
    if (perp2 < o.r * o.r) {
      const tHit = f - Math.sqrt(o.r * o.r - perp2);
      if (tHit < bestLen && tHit <= st.len) { bestLen = tHit; best = o; }
    }
  });
  return best ? { obj: best, len: bestLen } : null;
}

// 吊钩回到顶部：结算这次捕捞
function resolveCatch(st) {
  if (st.target && st.target.type === 'relic') {
    // 钩到文物 → 成功！停止动画，庆祝进入下一环节
    st.mode = 'done';
    const r = stageRect();
    spawnSparks(r.width * 0.5, r.height * 0.12, 16, 80);
    Sound.play('win');
    completePhase(2);
  } else if (st.target) {
    // 钩到杂物 → 拿走杂物、扣除能量（能量耗尽免费补给，无惩罚）
    const name = st.target.name;
    st.target.alive = false;
    st.target.el.remove();
    st.target = null;
    Scene.energy -= GAME_CONFIG.energyCostPerDebris;
    if (Scene.energy <= 0) {
      Scene.energy = GAME_CONFIG.energyMax;
      toast('精灵能量耗尽，为你免费补给！');
    } else {
      toast('钩到了' + name + '，能量 -' + GAME_CONFIG.energyCostPerDebris);
    }
    Sound.play('debris');
    updateStatusBar();
    st.mode = 'swing';
    st.t = 0;
  } else {
    // 空钩收回 → 不扣能量，鼓励再试
    st.mode = 'swing';
    st.t = 0;
    toast('这次没有钩到东西，再试试吧');
  }
  updateBottomBar();
}

/* ==================== 11. 环节3：合成清沙 ==================== */

function buildCleaning() {
  const stage = $('#stage');
  const r = stageRect();
  const lv = LEVELS[Scene.level];
  const st = Scene.state.cleaning = {
    blobs: [], removedUnits: 0, totalUnits: lv.mudCount, done: false,
  };
  stage.innerHTML = '';
  // 海床沙地
  stage.appendChild(div('sandbed'));
  // 文物（沾满泥沙，随清洗变亮）
  const boxW = r.width * 0.62, boxH = boxW * 0.75;
  const boxX = (r.width - boxW) / 2, boxY = r.height * 0.58 - boxH / 2;
  const rd = div('relic-display');
  rd.style.left = (boxX + boxW / 2) + 'px';
  rd.style.top = (boxY + boxH / 2) + 'px';
  rd.style.width = boxW + 'px';
  rd.style.height = boxH + 'px';
  rd.innerHTML = '<svg viewBox="0 0 320 240" style="width:100%;height:100%">' + relicContent(Scene.level, 'cln', 'play') + '</svg>';
  stage.appendChild(rd);
  st.relic = rd;
  // 泥沙覆盖度进度条
  const bar = div('stage-progress');
  bar.innerHTML =
    '<div class="stage-progress-label"><span>泥沙覆盖度</span><span class="stage-progress-val">100%</span></div>' +
    '<div class="stage-progress-track"><div class="stage-progress-fill" style="width:100%"></div></div>';
  stage.appendChild(bar);
  st.fill = bar.querySelector('.stage-progress-fill');
  st.val = bar.querySelector('.stage-progress-val');
  // 生成小泥块（可复现随机分布，散落在文物表面）
  const rnd = mulberry32(Scene.level * 31337 + 17);
  const cols = 4, rows = Math.ceil(lv.mudCount / cols);
  for (let k = 0; k < lv.mudCount; k++) {
    const gx = (k % cols + 0.5) / cols;
    const gy = (Math.floor(k / cols) + 0.5) / rows;
    const bx = boxX + boxW * (0.16 + 0.68 * gx) + (rnd() * 2 - 1) * boxW * 0.04;
    const by = boxY + boxH * (0.10 + 0.80 * gy) + (rnd() * 2 - 1) * boxH * 0.05;
    st.blobs.push(createBlob(bx, by, 0));
  }
  updateCoverage();   // 初始状态：文物蒙尘发暗
}

// 创建一个泥块（tier：0 小泥块 / 1 中泥团 / 2 大沙团）
function createBlob(x, y, tier) {
  const r = stageRect();
  const sizes = [r.width * 0.085, r.width * 0.13, r.width * 0.19];
  const w = sizes[tier];
  const el = div('mud-blob');
  el.style.width = w + 'px'; el.style.height = w + 'px';
  el.style.left = (x - w / 2) + 'px'; el.style.top = (y - w / 2) + 'px';
  el.style.zIndex = 6 + tier;
  const blob = { tier: tier, x: x, y: y, w: w, homeX: x, homeY: y, el: el, dead: false, moved: 0 };
  bindBlobDrag(blob);
  $('#stage').appendChild(el);
  return blob;
}

// 泥块拖拽：拖到同等级泥块上会合成；大沙团直接点击刷除
function bindBlobDrag(blob) {
  const el = blob.el;
  const sig = Scene.abort.signal;
  el.addEventListener('pointerdown', function (e) {
    if (Scene.state.cleaning.done) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    blob.sx = e.clientX; blob.sy = e.clientY;
    blob.ox = blob.x; blob.oy = blob.y;
    blob.moved = 0;
    el.style.transition = 'none';
    el.classList.add('dragging');
    Sound.play('grab');
  }, { signal: sig });
  el.addEventListener('pointermove', function (e) {
    if (!el.classList.contains('dragging')) return;
    const r = stageRect();
    blob.x = clamp(blob.ox + e.clientX - blob.sx, blob.w / 2, r.width - blob.w / 2);
    blob.y = clamp(blob.oy + e.clientY - blob.sy, blob.w / 2, r.height - blob.w / 2);
    blob.moved = Math.max(blob.moved, Math.abs(e.clientX - blob.sx) + Math.abs(e.clientY - blob.sy));
    el.style.left = (blob.x - blob.w / 2) + 'px';
    el.style.top = (blob.y - blob.w / 2) + 'px';
  }, { signal: sig });
  const end = function () {
    if (!el.classList.contains('dragging')) return;
    el.classList.remove('dragging');
    if (blob.moved < 8) onBlobClick(blob);   // 几乎没动 → 视为点击
    else tryMergeBlob(blob);
  };
  el.addEventListener('pointerup', end, { signal: sig });
  el.addEventListener('pointercancel', end, { signal: sig });
}

// 点击泥块：大沙团刷除；小/中泥块给提示
function onBlobClick(blob) {
  if (blob.dead) return;
  if (blob.tier === 2) {
    brushRemove(blob);
  } else {
    toast('把两个相同的小泥块拖到一起，才能合成哦');
  }
}

// 松手时尝试合成：找到同等级且够近的另一块
function tryMergeBlob(blob) {
  const st = Scene.state.cleaning;
  if (blob.dead || st.done) return;
  let best = null, bd = Infinity;
  st.blobs.forEach(function (b) {
    if (b === blob || b.tier !== blob.tier || b.dead) return;
    const d = Math.hypot(b.x - blob.x, b.y - blob.y);
    if (d < bd) { bd = d; best = b; }
  });
  const mergeDist = (blob.w + (best ? best.w : 0)) * 0.5;
  if (best && bd < mergeDist && blob.tier < 2) {
    // 合成！在两者中点生成更高一级的泥团
    blob.dead = true; best.dead = true;
    blob.el.remove(); best.el.remove();
    const nb = createBlob((blob.x + best.x) / 2, (blob.y + best.y) / 2, blob.tier + 1);
    nb.el.classList.add('pop');
    st.blobs.push(nb);
    Sound.play('merge');
    spawnCleanBubbles(nb.x, nb.y, 4);
    if (nb.tier === 2) toast('合成出大沙团！点击它就能刷除');
    updateBottomBar();
  } else {
    // 没合成上 → 弹回原位
    blob.x = blob.homeX; blob.y = blob.homeY;
    const el = blob.el;
    el.style.transition = 'left .35s cubic-bezier(.2,1.4,.4,1), top .35s cubic-bezier(.2,1.4,.4,1)';
    el.style.left = (blob.homeX - blob.w / 2) + 'px';
    el.style.top = (blob.homeY - blob.w / 2) + 'px';
  }
}

// 刷除一个大沙团（刷子扫过 → 泥沙覆盖度下降 → 文物变亮）
// st 参数：批量刷除时传入当时的环节状态，防止玩家中途离开场景后延时任务误触发
function brushRemove(blob, st) {
  st = st || Scene.state.cleaning;
  if (!st || st !== Scene.state.cleaning || blob.dead || st.done) return;
  blob.dead = true;
  const el = blob.el;
  // 刷子扫过动画
  const brush = div('brush-sweep');
  brush.style.left = (blob.x - blob.w * 0.9) + 'px';
  brush.style.top = (blob.y - blob.w * 0.55) + 'px';
  brush.style.width = (blob.w * 1.8) + 'px';
  brush.innerHTML = '<svg viewBox="0 0 24 24" style="width:100%;height:100%"><use href="#ic-s-brush"/></svg>';
  $('#stage').appendChild(brush);
  setTimeout(function () { brush.remove(); el.remove(); }, 650);
  spawnCleanBubbles(blob.x, blob.y, 8);
  Sound.play('brush');
  st.removedUnits += 4;   // 一个大沙团 = 4 个小泥块的量
  updateCoverage();
  updateBottomBar();
  // 全部清除 → 完成清洗
  if (st.removedUnits >= st.totalUnits && !st.done) {
    st.done = true;
    spawnSparks(st.relic.offsetLeft, st.relic.offsetTop, 14, 90);
    setTimeout(function () { completePhase(3); }, 500);
  }
}

// 底部按钮：把现有的大沙团全部刷掉（逐个扫过）
function brushAllBig() {
  const st = Scene.state.cleaning;
  if (!st || st.done) return;
  const bigs = st.blobs.filter(function (b) { return b.tier === 2 && !b.dead; });
  if (!bigs.length) { toast('先把两个相同的泥块拖到一起，合成出大沙团'); return; }
  bigs.forEach(function (b, i) { setTimeout(function () { brushRemove(b, st); }, i * 320); });
}

// 更新泥沙覆盖度与文物亮度
function updateCoverage() {
  const st = Scene.state.cleaning;
  const cov = Math.max(0, 100 * (1 - st.removedUnits / st.totalUnits));
  if (st.fill) st.fill.style.width = cov + '%';
  if (st.val) st.val.textContent = Math.round(cov) + '%';
  if (st.relic) {
    st.relic.style.filter = 'brightness(' + (0.55 + 0.45 * (1 - cov / 100)) + ') drop-shadow(0 0.8rem 1rem rgba(0,20,40,0.5))';
  }
}

/* ==================== 12. 环节4：拼图修复 ==================== */

// 把文物的矩形区域切成不规则碎片（共享锯齿边，保证能拼合）
// W/H 为画布尺寸（按关卡图片宽高比传入，默认 320×240）
function makeShards(cols, rows, seed, W, H) {
  const rnd = mulberry32(seed);
  W = W || 320; H = H || 240;
  const J = Math.max(6, W * 0.0375);   // 锯齿幅度（随画布宽度缩放）
  const xs = [], ys = [];
  for (let i = 0; i <= cols; i++) xs.push(W * i / cols);
  for (let i = 0; i <= rows; i++) ys.push(H * i / rows);
  // 每条内部边线的中点加随机偏移 → 碎片边缘呈锯齿状
  const midV = {}, midH = {};
  for (let b = 1; b < cols; b++) {
    midV[b] = {};
    for (let rr = 0; rr < rows; rr++) {
      midV[b][rr] = [xs[b] + (rnd() * 2 - 1) * J * 0.6, (ys[rr] + ys[rr + 1]) / 2 + (rnd() * 2 - 1) * J * 0.4];
    }
  }
  for (let b = 1; b < rows; b++) {
    midH[b] = {};
    for (let cc = 0; cc < cols; cc++) {
      midH[b][cc] = [(xs[cc] + xs[cc + 1]) / 2 + (rnd() * 2 - 1) * J * 0.5, ys[b] + (rnd() * 2 - 1) * J * 0.5];
    }
  }
  const shards = [];
  for (let ri = 0; ri < rows; ri++) {
    for (let ci = 0; ci < cols; ci++) {
      const pts = [[xs[ci], ys[ri]]];
      if (ri > 0) pts.push(midH[ri][ci]);           // 顶边（内部边带锯齿）
      pts.push([xs[ci + 1], ys[ri]]);
      if (ci < cols - 1) pts.push(midV[ci + 1][ri]); // 右边
      pts.push([xs[ci + 1], ys[ri + 1]]);
      if (ri < rows - 1) pts.push(midH[ri + 1][ci]); // 底边
      pts.push([xs[ci], ys[ri + 1]]);
      if (ci > 0) pts.push(midV[ci][ri]);            // 左边
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      pts.forEach(function (p) {
        x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]);
        x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
      });
      shards.push({ poly: pts, bbox: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } });
    }
  }
  return shards;
}

function buildPuzzle() {
  const stage = $('#stage');
  const r = stageRect();
  const lv = LEVELS[Scene.level];
  const total = lv.shards.cols * lv.shards.rows;
  const st = Scene.state.puzzle = { placed: 0, total: total, done: false, pieces: [] };
  stage.innerHTML = '';
  // 拼图画布：与文物图片同宽高比（config 的 shardCanvas），
  // 保证每块碎片都有内容，不会出现玩家找不到的透明空片
  const cv = relicCanvas(Scene.level);
  const W = cv.w, H = cv.h;
  // 幽灵槽位大小：居中显眼，同时保证碎片在两侧能排得下（允许少量交叠）
  const nSide = Math.ceil(total / 2);
  const s = Math.min(
    r.width * 0.62 / W,                                            // 宽度上限
    r.height * 0.78 / H,                                           // 高度上限
    (r.height - 28) * lv.shards.rows / (H * (0.75 * nSide + 1))    // 两侧散落不堆叠上限
  );
  const boxW = Math.max(120, W * s), boxH = H * s;
  const boxX = (r.width - boxW) / 2, boxY = (r.height - boxH) / 2;
  const ghost = div('puzzle-ghost');
  ghost.style.left = boxX + 'px'; ghost.style.top = boxY + 'px';
  ghost.style.width = boxW + 'px'; ghost.style.height = boxH + 'px';
  const shards = makeShards(lv.shards.cols, lv.shards.rows, 42 + Scene.level * 1313, W, H);
  let seams = '';
  shards.forEach(function (sh) {
    seams += '<polygon points="' + sh.poly.map(function (p) { return p[0] + ',' + p[1]; }).join(' ') +
             '" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="1" stroke-dasharray="4 3"/>';
  });
  ghost.innerHTML =
    '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:100%;opacity:0.35">' + relicContent(Scene.level, 'gh', 'play', W, H) + '</svg>' +
    '<svg viewBox="0 0 ' + W + ' ' + H + '" style="position:absolute;inset:0;width:100%;height:100%">' + seams + '</svg>' +
    '<div class="ghost-outline"></div>';
  stage.appendChild(ghost);
  // 生成碎片（散落在舞台两侧）
  const rnd = mulberry32(Scene.level * 777 + 5);
  shards.forEach(function (sh, i) {
    const bb = sh.bbox;
    const pw = bb.w / W * boxW, ph = bb.h / H * boxH;
    const slotCX = boxX + bb.x / W * boxW + pw / 2;
    const slotCY = boxY + bb.y / H * boxH + ph / 2;
    // 左右交替散落
    const onLeft = i % 2 === 0;
    const arr = onLeft
      ? shards.map(function (_, k) { return k; }).filter(function (k) { return k % 2 === 0; })
      : shards.map(function (_, k) { return k; }).filter(function (k) { return k % 2 === 1; });
    const k = arr.indexOf(i), n = arr.length;
    let cx = onLeft ? boxX - 14 - pw / 2 : boxX + boxW + 14 + pw / 2;
    cx = clamp(cx, 2 + pw / 2, r.width - 2 - pw / 2);
    const cy = 14 + ph / 2 + (k + 0.5) / n * (r.height - 28 - ph);
    const rot = (rnd() - 0.5) * 18;
    const el = div('piece');
    el.style.width = pw + 'px';
    el.style.height = ph + 'px';
    el.style.left = (cx - pw / 2) + 'px';
    el.style.top = (cy - ph / 2) + 'px';
    el.style.transform = 'rotate(' + rot + 'deg)';
    // 用碎片多边形裁剪 SVG，让碎片呈现锯齿形（而不是外接矩形）
    const clipId = 'clip' + Scene.level + 'x' + i;
    const polyStr = sh.poly.map(function (p) { return p[0] + ',' + p[1]; }).join(' ');
    el.innerHTML = '<svg viewBox="' + bb.x + ' ' + bb.y + ' ' + bb.w + ' ' + bb.h + '" preserveAspectRatio="none" style="width:100%;height:100%">' +
      '<defs><clipPath id="' + clipId + '"><polygon points="' + polyStr + '"/></clipPath></defs>' +
      '<g clip-path="url(#' + clipId + ')">' + relicContent(Scene.level, 'pz' + i, 'play', W, H) + '</g>' +
      '</svg>';
    stage.appendChild(el);
    const piece = { el: el, slotCX: slotCX, slotCY: slotCY, cx: cx, cy: cy, pw: pw, ph: ph, homeCX: cx, homeCY: cy, homeRot: rot, placed: false };
    st.pieces.push(piece);
    bindPieceDrag(piece);
  });
}

// 碎片拖拽：拖到槽位附近自动吸附，拖错位置弹回
function bindPieceDrag(piece) {
  const el = piece.el;
  const sig = Scene.abort.signal;
  el.addEventListener('pointerdown', function (e) {
    if (piece.placed || Scene.state.puzzle.done) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    el.classList.add('dragging');
    const r = stageRect();
    piece.offX = e.clientX - r.left - piece.cx;
    piece.offY = e.clientY - r.top - piece.cy;
    Sound.play('grab');
  }, { signal: sig });
  el.addEventListener('pointermove', function (e) {
    if (!el.classList.contains('dragging')) return;
    const r = stageRect();
    piece.cx = clamp(e.clientX - r.left - piece.offX, -piece.pw * 0.2, r.width + piece.pw * 0.2);
    piece.cy = clamp(e.clientY - r.top - piece.offY, -piece.ph * 0.2, r.height + piece.ph * 0.2);
    el.style.left = (piece.cx - piece.pw / 2) + 'px';
    el.style.top = (piece.cy - piece.ph / 2) + 'px';
  }, { signal: sig });
  const end = function () {
    if (!el.classList.contains('dragging')) return;
    el.classList.remove('dragging');
    // 吸附半径随碎片尺寸放大（大碎片更宽松），降低"看着放对却没吸上"的概率
    const snapR = Math.max(GAME_CONFIG.shardSnapRadius, Math.min(piece.pw, piece.ph) * 0.45);
    const d = Math.hypot(piece.cx - piece.slotCX, piece.cy - piece.slotCY);
    if (d < snapR) snapPiece(piece);
    else flyPieceBack(piece);
  };
  el.addEventListener('pointerup', end, { signal: sig });
  el.addEventListener('pointercancel', end, { signal: sig });
}

// 碎片放对位置：吸附 + 金色闪光 + 完整度上升
function snapPiece(piece) {
  const st = Scene.state.puzzle;
  piece.placed = true;
  const el = piece.el;
  el.classList.add('placed');
  el.style.left = (piece.slotCX - piece.pw / 2) + 'px';
  el.style.top = (piece.slotCY - piece.ph / 2) + 'px';
  el.style.transform = 'rotate(0deg)';
  st.placed++;
  Scene.integrity = Math.round(GAME_CONFIG.integrityBase + (100 - GAME_CONFIG.integrityBase) * st.placed / st.total);
  updateStatusBar();
  spawnSparks(piece.slotCX, piece.slotCY, 10, 50);
  Sound.play('snap');
  // 剩余 ≤2 片时，给未归位的碎片加金色呼吸提示，玩家不会再"找不到"
  const left = st.total - st.placed;
  st.pieces.forEach(function (p) {
    p.el.classList.toggle('urgent', !p.placed && left > 0 && left <= 2);
  });
  if (st.placed >= st.total && !st.done) {
    st.done = true;
    // 延时庆祝；若玩家中途离开场景（环节状态被重建），取消本次庆祝
    setTimeout(function () {
      if (Scene.phase === 4 && Scene.state.puzzle === st) completePhase(4);
    }, 800);
  }
}

// 碎片放错位置：弹回散落点
function flyPieceBack(piece) {
  piece.cx = piece.homeCX; piece.cy = piece.homeCY;
  const el = piece.el;
  el.style.left = (piece.homeCX - piece.pw / 2) + 'px';
  el.style.top = (piece.homeCY - piece.ph / 2) + 'px';
  el.style.transform = 'rotate(' + piece.homeRot + 'deg)';
}

/* ==================== 13. 环节5：文物卡片展示入库 ==================== */

function buildDisplay() {
  const stage = $('#stage');
  const lv = LEVELS[Scene.level];
  Scene.integrity = 100;
  stage.innerHTML = '';
  const collected = save.collected[Scene.level];
  const card = div('display-card');
  card.innerHTML =
    (collected ? '<div class="card-badge">已收入图鉴</div>' : '') +
    '<div class="card-relic"><svg viewBox="0 0 320 240">' + relicContent(Scene.level, 'disp', 'display') + '</svg></div>' +
    '<div class="card-name">' + lv.relic.name + '</div>' +
    '<div class="card-fullname">' + lv.relic.fullName + '</div>' +
    '<div class="card-meta">' +
      '<div class="card-row"><span class="k">年代</span><span>' + lv.relic.era + '</span></div>' +
      '<div class="card-row"><span class="k">出土地</span><span>' + lv.relic.origin + '</span></div>' +
      '<div class="card-row"><span class="k">现藏机构</span><span>' + lv.relic.museum + '</span></div>' +
    '</div>' +
    '<div class="card-intro">' + lv.relic.intro + '</div>' +
    '<div class="card-blessing">' + lv.relic.blessing + '</div>' +
    '<div class="card-btns">' +
      '<button class="main-btn" id="btn-collect">' + (collected ? '已收入图鉴 ✓' : '收入图鉴') + '</button>' +
      '<button class="soft-btn" id="btn-back-map">返回地图</button>' +
    '</div>';
  stage.appendChild(card);
  // 收入图鉴：写入存档，出现在图鉴与背包
  $('#btn-collect').addEventListener('click', function () {
    if (save.collected[Scene.level]) { toast('这件文物已经在图鉴里啦'); return; }
    save.collected[Scene.level] = true;
    save.completed[Scene.level] = true;
    save.inProgress = null;
    persist();
    Sound.play('chime');
    const r = stageRect();
    spawnSparks(r.width / 2, r.height * 0.32, 18, 90);
    toast('已收入图鉴！返回地图，新的海域已解锁');
    App.pendingUnlock = Scene.level + 1 < LEVELS.length ? LEVELS[Scene.level + 1].zoneName : null;
    buildDisplay();   // 重建卡片，显示「已收入图鉴」徽记
  });
  $('#btn-back-map').addEventListener('click', function () {
    Sound.play('click');
    leaveSceneToMap();
  });
}

/* ==================== 14. 图鉴 / 背包 / 占位页 ==================== */

function renderGallery() {
  const list = $('#gallery-list');
  list.innerHTML = '';
  const count = save.collected.filter(Boolean).length;
  const head = document.createElement('div');
  head.style.cssText = 'text-align:center;font-size:1.3rem;color:#f6ecd4;letter-spacing:.1rem;text-shadow:0 .1rem .3rem rgba(0,20,40,.8)';
  head.textContent = '已收录 ' + count + ' / ' + LEVELS.length + ' 件文物';
  list.appendChild(head);
  LEVELS.forEach(function (lv, i) {
    const has = save.collected[i];
    const card = document.createElement('div');
    card.className = 'relic-card panel-card';
    card.innerHTML = cornerHTML() +
      '<div class="thumb' + (has ? '' : ' locked') + '"><svg viewBox="0 0 320 240">' + relicContent(i, 'gl' + i, 'display') + '</svg></div>' +
      '<div class="info">' +
        '<div class="r-name">' + lv.relic.name + (has ? '<span class="r-badge">已入库</span>' : '') + '</div>' +
        (has ?
          '<div class="r-line"><b>年代：</b>' + lv.relic.era + '</div>' +
          '<div class="r-line"><b>出土地：</b>' + lv.relic.origin + '</div>' +
          '<div class="r-line"><b>现藏机构：</b>' + lv.relic.museum + '</div>' +
          '<div class="r-line">' + lv.relic.intro + '</div>'
          :
          '<div class="r-none">尚未发现 —— 完成「' + lv.zoneName + '」海域探查后解锁</div>') +
      '</div>';
    list.appendChild(card);
  });
}

function renderBackpack() {
  const list = $('#backpack-list');
  list.innerHTML = '';
  const has = save.collected.filter(Boolean).length;
  if (has === 0) {
    const box = document.createElement('div');
    box.className = 'empty-box panel-card';
    box.innerHTML = cornerHTML() +
      '<div class="e-icon"><svg class="i"><use href="#ic-b-bag"/></svg></div>' +
      '<div class="e-text">背包空空如也<br>去海域打捞第一件文物吧</div>' +
      '<button class="main-btn" id="bp-go">前往海域地图</button>';
    list.appendChild(box);
    $('#bp-go').addEventListener('click', function () { Sound.play('click'); showPage('map'); });
    return;
  }
  LEVELS.forEach(function (lv, i) {
    if (!save.collected[i]) return;
    const card = document.createElement('div');
    card.className = 'relic-card panel-card';
    card.innerHTML = cornerHTML() +
      '<div class="thumb"><svg viewBox="0 0 320 240">' + relicContent(i, 'bp' + i, 'play') + '</svg></div>' +
      '<div class="info">' +
        '<div class="r-name">' + lv.relic.name + '<span class="r-badge">已入库</span></div>' +
        '<div class="r-line"><b>年代：</b>' + lv.relic.era + '</div>' +
        '<div class="r-line"><b>状态：</b>修复完成 · 完整度 100%</div>' +
      '</div>';
    list.appendChild(card);
  });
}

function openPlaceholder(name) {
  $('#ph-title').textContent = name;
  $('#ph-desc').textContent = PLACEHOLDER_TEXTS[name] || '敬请期待';
  showPage('placeholder');
}

// 考古档案室：水下考古发展历程（3 个阶段按时间先后竖列排版，
// 内容在 config.js 的 ARCHIVE_STAGES，改文字不用碰这里）
function renderArchive() {
  const list = $('#archive-list');
  list.innerHTML = '';
  // 页首小标题
  const head = document.createElement('div');
  head.className = 'archive-intro';
  head.textContent = '中国水下考古的三个阶段';
  list.appendChild(head);
  // 三个阶段板块
  ARCHIVE_STAGES.forEach(function (st, i) {
    const card = document.createElement('div');
    card.className = 'stage-card panel-card';
    card.innerHTML = cornerHTML() +
      '<div class="stage-head">' +
        '<div class="stage-num">' + ['壹', '贰', '叁'][i] + '</div>' +
        '<div class="stage-period">' + st.period + '</div>' +
      '</div>' +
      '<div class="stage-title">' + st.title + '</div>' +
      '<div class="stage-text">' + st.text + '</div>';
    list.appendChild(card);
  });
}

/* ==================== 15. 全局浮层与小反馈 ==================== */

// 轻提示
function toast(msg) {
  const box = $('#toasts');
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  box.appendChild(t);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(function () { t.classList.add('hide'); setTimeout(function () { t.remove(); }, 400); }, 2600);
}

// 完成横幅
function showBanner(main, sub) {
  const b = $('#banner');
  b.classList.remove('show');
  void b.offsetWidth;   // 强制重排，让动画能重新播放
  $('#banner-main').textContent = main;
  $('#banner-sub').textContent = sub || '';
  b.classList.add('show');
}

// 环节介绍卡
function showIntro(n) {
  const ph = PHASES[n - 1];
  $('#intro-step').textContent = '环节 ' + n + ' / 5';
  $('#intro-icon').innerHTML = '<svg class="i"><use href="#ic-' + ph.icon + '"/></svg>';
  $('#intro-name').textContent = ph.name;
  $('#intro-desc').textContent = ph.desc;
  $('#intro-hint').textContent = ph.hint;
  $('#intro-card').classList.add('show');
  Scene.introOpen = true;
}

// 暂停观察层
function openPause() {
  Scene.paused = true;
  $('#pause-info').textContent = LEVELS[Scene.level].zoneName + ' · 环节 ' + Scene.phase + '/5 ' + PHASES[Scene.phase - 1].name;
  $('#pause-overlay').classList.add('show');
}

// 确认框（重置进度等危险操作用）
let confirmCb = null;
function showConfirm(title, text, cb) {
  $('#confirm-title').textContent = title;
  $('#confirm-text').textContent = text;
  confirmCb = cb;
  $('#confirm-overlay').classList.add('show');
}

// 金色尘粒爆发
function spawnSparks(x, y, n, area) {
  const stage = $('#stage');
  for (let i = 0; i < n; i++) {
    const s = document.createElement('div');
    s.className = 'spark';
    const dx = (Math.random() * 2 - 1) * (area || 60);
    const dy = (Math.random() * 2 - 1) * (area || 60);
    s.style.left = x + 'px';
    s.style.top = y + 'px';
    s.style.setProperty('--dx', dx + 'px');
    s.style.setProperty('--dy', dy + 'px');
    s.style.setProperty('--t', (0.6 + Math.random() * 0.7) + 's');
    stage.appendChild(s);
    setTimeout(function () { s.remove(); }, 1400);
  }
}

// 清洗时的小气泡
function spawnCleanBubbles(x, y, n) {
  const stage = $('#stage');
  for (let i = 0; i < n; i++) {
    const b = document.createElement('div');
    b.className = 'clean-bubble';
    const s = 0.4 + Math.random() * 0.9;
    b.style.width = s + 'rem';
    b.style.height = s + 'rem';
    b.style.left = (x + (Math.random() * 2 - 1) * 30) + 'px';
    b.style.top = y + 'px';
    b.style.setProperty('--bx', (Math.random() * 2 - 1) * 30 + 'px');
    b.style.animationDelay = (Math.random() * 0.25) + 's';
    stage.appendChild(b);
    setTimeout(function () { b.remove(); }, 1500);
  }
}

/* ==================== 16. 重置进度 ==================== */

function resetSave() {
  save = defaultSave();
  persist();
  App.mapSelected = null;
  App.pendingUnlock = null;
  toast('进度已重置，欢迎重新出发');
  Sound.play('chime');
}

/* ==================== 17. 启动 ==================== */

// 游戏框按 9:16 等比缩放。
// 关键：rem 单位只认 <html> 根元素的字号，
// 所以把根字号设为「窗口宽 / 46」px，全站 rem 尺寸才真正随窗口等比缩放
// （460px 设计宽 = 1rem 基准 10px）。
function fitGame() {
  const g = $('#game');
  const w = Math.min(window.innerWidth, window.innerHeight * 9 / 16);
  g.style.width = w + 'px';
  g.style.height = (w * 16 / 9) + 'px';
  document.documentElement.style.fontSize = (w / 46) + 'px';
}

// 打捞工坊模块按 390×760 设计基准等比缩放（transform 缩放，
// 不直接改 iframe 尺寸，避免模块内文字与卡片被挤压变形）
function fitWorkshopFrame() {
  const f = $('#workshop-frame');
  if (!f) return;
  const wrap = f.parentElement.getBoundingClientRect();
  const s = Math.min(wrap.width / 390, wrap.height / 760);
  f.style.transform = 'scale(' + s + ')';
}

// 窗口大小变化：重新适配；若在场景中，重新布置当前环节
function onResize() {
  fitGame();
  fitWorkshopFrame();
  if (App.page === 'scene' && Scene.level >= 0) {
    cleanupPhase();
    buildPhaseStage(Scene.phase);
    updateBottomBar();
    if (!Scene.introOpen) {
      if (Scene.phase === 1) startSonarLoop();
      else if (Scene.phase === 2) startFishingLoop();
    }
  }
}

function boot() {
  fitGame();
  window.addEventListener('resize', debounce(onResize, 250));
  // 任何一次点击后允许浏览器出声：解锁音效并启动背景音乐
  document.addEventListener('pointerdown', function () {
    Sound.unlock();
    HomeMusic.sync();
  });
  // 沉船精灵模块（iframe）的「返回」按钮通过消息通知游戏回主页
  window.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'haililao-exit-sprite') {
      Sound.play('click');
      showPage('home');
    }
  });
  // 粒子背景
  fillFxLayer($('#home-fx'), { beams: 3, stars: 24, bubbles: 8 });
  fillFxLayer($('#map-fx'), { beams: 3, stars: 18, bubbles: 6 });
  fillFxLayer($('#scene-fx'), { beams: 4, stars: 16, bubbles: 10 });
  fillFxLayer($('#gallery-fx'), { beams: 2, stars: 14, bubbles: 5 });
  fillFxLayer($('#backpack-fx'), { beams: 2, stars: 14, bubbles: 5 });
  fillFxLayer($('#ph-fx'), { beams: 2, stars: 14, bubbles: 5 });
  fillFxLayer($('#archive-fx'), { beams: 2, stars: 14, bubbles: 5 });
  fillFxLayer($('#workshop-fx'), { beams: 2, stars: 14, bubbles: 5 });
  // 绑定各页面事件
  Sound.muted = !!save.mute;
  HomeMusic.init();
  bindHome();
  bindMap();
  bindSceneShell();
  $('#confirm-cancel').addEventListener('click', function () {
    $('#confirm-overlay').classList.remove('show');
    confirmCb = null;
  });
  $('#confirm-ok').addEventListener('click', function () {
    $('#confirm-overlay').classList.remove('show');
    const cb = confirmCb; confirmCb = null;
    if (cb) cb();
  });
  $('#ph-back').addEventListener('click', function () { Sound.play('click'); showPage('home'); });
  $('#ph-home').addEventListener('click', function () { Sound.play('click'); showPage('home'); });
  $('#gallery-back').addEventListener('click', function () { Sound.play('click'); showPage('home'); });
  $('#backpack-back').addEventListener('click', function () { Sound.play('click'); showPage('home'); });
  $('#archive-back').addEventListener('click', function () { Sound.play('click'); showPage('home'); });
  $('#workshop-back').addEventListener('click', function () { Sound.play('click'); showPage('home'); });
  applyMuteUI();
  showPage('home');
  console.log('《海里捞》已启动，欢迎下水！');
}

// 页面加载完成后启动游戏
window.addEventListener('DOMContentLoaded', boot);
