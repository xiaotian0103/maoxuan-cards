'use strict';

const byId = id => document.getElementById(id);
const count = cards.length;
const ids = cards.map(card => card.id);
const readable = cards.filter(card => card.text).map(card => card.id);
const storageKey = 'maoxuan-daily-card.v1';
const dayFormat = new Intl.DateTimeFormat('zh-CN', {month:'long', day:'numeric'});
const imageURL = path => window.siteImages?.[path] || path;
const overview = imageURL('assets/overview.jpg');
const dialogReader = byId('reader');
let memoryDraw = null;
let midnightTimer;
let catalogOpened = false;

function localDay(now) {
  return [now.getFullYear(), number(now.getMonth() + 1), number(now.getDate())].join('-');
}

function savedDraw() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    if (value && typeof value.day === 'string' && ids.includes(value.id)) return value;
  } catch {}
  return memoryDraw;
}

// With no shared writable storage, a calendar-based choice also survives a reload.
function calendarCard(now) {
  const ordinal = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  return ids[((ordinal * 17 % count) + count) % count];
}

function chooseToday(now, randomized) {
  const day = localDay(now);
  const previous = savedDraw();
  if (previous?.day === day) return previous;
  const pool = previous ? ids.filter(id => id !== previous.id) : ids;
  const id = randomized ? pool[Math.floor(Math.random() * pool.length)] : calendarCard(now);
  memoryDraw = {day, id};
  try {
    localStorage.setItem(storageKey, JSON.stringify(memoryDraw));
  } catch {
    memoryDraw.id = calendarCard(now);
  }
  return memoryDraw;
}

function textEl(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function linked(label, href) {
  const link = textEl('a', label);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function number(id) { return String(id).padStart(2, '0'); }
function title(id) { return cards[id - 1].title; }
function position(id) {
  const row = id <= 45 ? Math.ceil(id / 9) : 6;
  return '总览第 ' + row + ' 行 · 第 ' + (id - (row - 1) * 9) + ' 张';
}

// Map the four photographed corners to a flat 55:85 display window.
function projectPhoto(corners) {
  const dest = [[0,0],[550,0],[550,850],[0,850]];
  const equations = corners.flatMap(([x,y], index) => {
    const [u,v] = dest[index];
    return [[x,y,1,0,0,0,-u*x,-u*y,u], [0,0,0,x,y,1,-v*x,-v*y,v]];
  });
  for (let j = 0; j < 8; j++) {
    let pivot = j;
    for (let k = j + 1; k < 8; k++) {
      if (Math.abs(equations[k][j]) > Math.abs(equations[pivot][j])) pivot = k;
    }
    [equations[j], equations[pivot]] = [equations[pivot], equations[j]];
    const divisor = equations[j][j];
    for (let k = j; k < 9; k++) equations[j][k] /= divisor;
    for (let i = 0; i < 8; i++) {
      if (i === j) continue;
      const factor = equations[i][j];
      for (let k = j; k < 9; k++) equations[i][k] -= factor * equations[j][k];
    }
  }
  const [a,b,c,d,e,f,g,h] = equations.map(row => row[8]);
  return 'matrix3d(' + [a,d,0,g,b,e,0,h,0,0,1,0,c,f,0,1].join(',') + ')';
}

function putOverview(frame, id) {
  const [x,y,w,h] = cards[id - 1].frame;
  const thumb = new Image();
  thumb.alt = '';
  thumb.className = 'contact-sheet';
  Object.assign(thumb.style, {width: (1000 / w * 100) + '%', height: (1000 / h * 100) + '%',
    left: (-x / w * 100) + '%', top: (-y / h * 100) + '%'});
  thumb.src = overview;
  frame.append(thumb);
}

const scalePhotos = new ResizeObserver(entries => {
  for (const entry of entries) {
    const canvas = entry.target.querySelector('.photo-scale');
    if (canvas) canvas.style.transform = 'scale(' + entry.contentRect.width / 550 + ')';
  }
});

function cardFace(id, fullSize) {
  const frame = document.createElement('div');
  frame.className = 'facsimile';
  frame.setAttribute('role','img');
  frame.setAttribute('aria-label', '第 ' + id + ' 张卡面，' + title(id));
  putOverview(frame, id);
  const detail = cards[id - 1].photo;
  if (fullSize && detail) {
    const stage = document.createElement('div');
    stage.className = 'photo-scale';
    const photo = new Image();
    photo.alt = '';
    photo.style.width = detail.width + 'px';
    photo.style.height = detail.height + 'px';
    photo.style.transform = projectPhoto(detail.corners);
    photo.referrerPolicy = 'no-referrer';
    photo.src = imageURL(detail.path);
    stage.append(photo);
    frame.append(stage);
    scalePhotos.observe(frame);
  }
  return frame;
}

function showEvidence(id) {
  const evidence = cards[id - 1].crop;
  const view = byId('evidence-view');
  const crop = byId('evidence-crop');
  view.open = false;
  view.hidden = !evidence;
  crop.replaceChildren();
  if (!evidence) return;
  const photo = new Image();
  photo.alt = '第 ' + id + ' 张实物正文局部';
  photo.src = imageURL(evidence.path);
  crop.append(photo);
  const origin = byId('evidence-origin');
  origin.href = evidence.source;
  origin.textContent = evidence.seconds ? '查看实拍视频 · 约 ' + evidence.seconds + ' 秒' : '查看实物原图';
}

function showCard(id, context) {
  const card = cards[id - 1];
  byId('reader-context').textContent = context;
  byId('reader-title').textContent = title(id);
  byId('read-meta').textContent = '卡片 ' + number(id) + '　·　' + position(id);
  const mount = byId('face-mount');
  if (mount.firstElementChild) scalePhotos.unobserve(mount.firstElementChild);
  mount.replaceChildren(cardFace(id, true));
  const excerpt = byId('excerpt');
  excerpt.textContent = card.text || '';
  excerpt.hidden = !excerpt.textContent;
  byId('type-size').hidden = excerpt.hidden;
  const noteEl = byId('edition-note');
  noteEl.textContent = card.note || '公开图中的小字还无法逐字核清。这张保留在整套目录中。';
  showEvidence(id);
  const readingImage = byId('reading-image');
  readingImage.hidden = !card.readingImage;
  if (card.readingImage) readingImage.href = imageURL(card.readingImage);
  else readingImage.removeAttribute('href');
  const source = byId('source');
  source.textContent = card.sourceLabel || (card.text ? '查看核对来源' : '查看整套原图');
  source.href = card.source || sheetURL;
  if (!dialogReader.open) dialogReader.showModal();
  dialogReader.scrollTop = 0;
  byId('reader-title').focus({preventScroll:true});
}

function refreshDaily() {
  const now = new Date();
  const drawn = savedDraw()?.day === localDay(now);
  const label = drawn ? '查看今日卡片' : '抽取今日卡片';
  byId('draw-label').textContent = label;
  byId('cover').setAttribute('aria-label', label);
  byId('cover-hint').textContent = drawn ? '点击牌堆查看' : '点击牌堆抽取';
  byId('day-label').textContent = dayFormat.format(now);
  clearTimeout(midnightTimer);
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  midnightTimer = setTimeout(refreshDaily, midnight - now);
}

async function draw() {
  let result;
  if (navigator.locks?.request) {
    try {
      result = await navigator.locks.request(storageKey, () => chooseToday(new Date(), true));
    } catch {}
  }
  if (!result) result = chooseToday(new Date(), false);
  refreshDaily();
  const [year, month, day] = result.day.split('-').map(Number);
  const date = dayFormat.format(new Date(year, month - 1, day));
  byId('status').textContent = date + '的卡片是《' + title(result.id) + '》。';
  showCard(result.id, date + ' · 每日一抽');
}

function openCatalog() {
  if (!catalogOpened) {
    const catalog = byId('catalog');
    for (const id of ids) {
      const item = document.createElement('button');
      item.className = 'catalog-card';
      item.append(cardFace(id,false),textEl('strong',title(id)),textEl('small',number(id) + ' · ' + (readable.includes(id) ? '正文已核' : '待核正文')));
      item.addEventListener('click',() => showCard(id,'目录阅览'));
      catalog.append(item);
    }
    catalogOpened = true;
  }
  byId('library').showModal();
}

function setup() {
  byId('edition').textContent = '竹叶山水盒装 · 全套 ' + count + ' 张';
  byId('pack-size').textContent = '55 × 85 mm';
  byId('cover-edition').textContent = count + ' 张';

  byId('catalog-caption').textContent = '共 ' + count + ' 张，按实物总览排列。' + readable.length + ' 张已有清晰正文。' + (readable.length < count ? '另有 ' + (count - readable.length) + ' 张待核。' : '');
  const about = byId('about-body');
  about.append(textEl('h3','卡组如何认定'),textEl('p','商品标注《毛选》思维小卡，竹叶山水盒装，55 张，每张 55 × 85 毫米。三张实拍的文字、人物和排版，分别与总览图序 41、10、19 对应。站内编号按图中排列顺序编排。'));
  const sourceLine = textEl('p','');
  sourceLine.append(linked('查看商品总览',sheetURL),document.createTextNode('　'),linked('京东商品页',sellerURL),document.createTextNode('　'),linked('同盒实物对照','https://assets.xrkmm.cn/u/2000000545498070/75d3b780-ca33-4221-b22e-4fb319c08c47.jpg'));
  sourceLine.append(document.createTextNode('　'),linked('查看盒装规格','https://assets.xrkmm.cn/u/2000000545498070/ac7550aa-db85-4366-be8f-753a75233675.jpg'));
  about.append(sourceLine,textEl('h3','卡面与文字'),textEl('p','全套卡片都可抽取，牌面按实物展示。正文按卡面排字，保留能确认的卡面措辞。卡面上的《毛选》署名与原著有出入时，附可供对照的说明。目录标题由本站整理。抽卡桌上的山河牌背为本站绘制。'));
  for (const id of [41,10,19]) {
    const button = document.createElement('button');
    button.className = 'sample';
    const label = document.createElement('span');
    label.append(textEl('small','图序 ' + number(id)), textEl('strong',title(id)));
    button.append(cardFace(id, true),label);
    button.addEventListener('click',() => showCard(id,'实拍卡面'));
    byId('samples').append(button);
  }
  byId('type-size').addEventListener('click',() => {
    const large = dialogReader.classList.toggle('large-type');
    byId('type-size').setAttribute('aria-pressed',String(large));
    byId('type-size').textContent = large ? '标准字号' : '放大正文';
  });
  for (const id of ['draw','cover']) byId(id).addEventListener('click',draw);
  document.querySelectorAll('[data-catalog]').forEach(b => b.addEventListener('click',openCatalog));
  document.querySelector('[data-about]').addEventListener('click',() => byId('about').showModal());
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click',() => {
    if (b.dataset.close === 'desk') {
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      byId('draw').focus();
    } else b.closest('dialog').close();
  }));
  byId('nav-desk').addEventListener('click',() => byId('desk').scrollIntoView({block:'start'}));
  document.querySelectorAll('dialog').forEach(d => d.addEventListener('click',event => {
    if (event.target !== d) return;
    const r = d.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) d.close();
  }));
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) refreshDaily();
  });
  window.addEventListener('pageshow', refreshDaily);
  window.addEventListener('focus', refreshDaily);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshDaily();
  });
  refreshDaily();
  const cardMatch = /^#card-(\d+)$/.exec(location.hash);
  if (cardMatch && ids.includes(Number(cardMatch[1]))) showCard(Number(cardMatch[1]),'卡面阅览');
}
setup();
