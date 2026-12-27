'use strict';

/* =========================================================================
 * 东秦校园 - 东北大学秦皇岛分校校园助手
 * 纯前端 SPA，数据抓取与登录由 Android 壳（Api.java）提供。
 * ========================================================================= */

const EAMS_BASE = 'https://jwxt.neuq.edu.cn/eams';
const APP_VERSION = '0.9.5';
const DAY_NAMES = ['一', '二', '三', '四', '五', '六', '日'];
const BUILDINGS = [
  { id: '1', name: '工学馆' },
  { id: '2', name: '基础楼' },
  { id: '3', name: '综合实验楼' },
  { id: '4', name: '地质楼' },
  { id: '5', name: '管理楼' },
  { id: '6', name: '大学会馆' },
  { id: '7', name: '旧实验楼' },
  { id: '8', name: '人文楼' },
  { id: '9', name: '科技楼' }
];
const FREE_BLOCKS = [
  { start: 1, end: 2, label: '1-2' },
  { start: 3, end: 4, label: '3-4' },
  { start: 5, end: 6, label: '5-6' },
  { start: 7, end: 8, label: '7-8' },
  { start: 9, end: 10, label: '9-10' },
  { start: 11, end: 12, label: '11-12' }
];
const COMP_RE = /(竞赛|大赛|比赛|挑战杯|数学建模|建模|蓝桥杯|程序设计|ACM|图灵杯|科技节|TRIZ|CISCN|节能减排|能源经济|创新大赛|创新创业|创新方法|科研|学术|创意征集)/;

// 国务院办公厅 2026 / 2027 年部分节假日安排中的放假日。
// 2026: https://www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm
// 2027: https://www.gov.cn/zhengce/content/202611/content_7085101.htm
// 只标放假日期；调休上班日不自动调整课程。
const CN_HOLIDAYS = [
  { name: '元旦', start: '2026-01-01', end: '2026-01-03' },
  { name: '春节', start: '2026-02-15', end: '2026-02-23' },
  { name: '清明节', start: '2026-04-04', end: '2026-04-06' },
  { name: '劳动节', start: '2026-05-01', end: '2026-05-05' },
  { name: '端午节', start: '2026-06-19', end: '2026-06-21' },
  { name: '中秋节', start: '2026-09-25', end: '2026-09-27' },
  { name: '国庆节', start: '2026-10-01', end: '2026-10-07' },
  { name: '元旦', start: '2027-01-01', end: '2027-01-03' },
  { name: '春节', start: '2027-02-05', end: '2027-02-13' },
  { name: '清明节', start: '2027-04-03', end: '2027-04-05' },
  { name: '劳动节', start: '2027-05-01', end: '2027-05-05' },
  { name: '端午节', start: '2027-06-09', end: '2027-06-09' },
  { name: '中秋节', start: '2027-09-15', end: '2027-09-15' },
  { name: '国庆节', start: '2027-10-01', end: '2027-10-07' }
];

/* ------------------------------ 状态 ------------------------------ */

function scheduleDefaults() {
  return {
    user: '',
    courses: null,
    currentWeek: 1,
    week: 1,
    weekKnown: false,
    weekOne: '',
    weekOneSemester: '',
    semesterId: '',
    semesterLabel: '',
    unitCount: 12,
    maxWeek: 20,
    updatedAt: 0,
    loading: false,
    step: '',
    error: ''
  };
}

function studyDefaults() {
  return {
    userKey: '',
    assignments: null,
    assignmentsNote: '',
    eamsExams: null,
    cxExams: null,
    examsNote: '',
    grades: null,
    gradesNote: '',
    gradeSummary: '',
    credits: 0,
    gpa: '',
    updatedAt: 0,
    loading: false,
    step: '',
    error: '',
    showAllWorks: false
  };
}

function campusDefaults() {
  return {
    notices: null,
    noticesAt: 0,
    showAllNotices: false,
    noticeLoading: false,
    noticeError: '',
    freeRooms: null,
    freeParams: null,
    freeAt: 0,
    freeDate: '',
    freeBuilding: '1',
    freePeriod: '1',
    loadingFree: false,
    freeError: '',
    freeStep: '',
    customTodos: [],
    showDoneCustom: false,
    notifyGranted: true,
    notifyCanRequest: false,
    notifyCheckedAt: 0,
    card: null,
    cardUser: '',
    cardAt: 0,
    cardLoading: false,
    cardError: '',
    network: null
  };
}

const S = {
  page: 'schedule',
  config: {},
  schedule: scheduleDefaults(),
  study: studyDefaults(),
  campus: campusDefaults()
};
let scheduleAnimDirection = '';

/* ------------------------------ 基础工具 ------------------------------ */

function $(sel, root) {
  return (root || document).querySelector(sel);
}

function $$(sel, root) {
  return Array.prototype.slice.call((root || document).querySelectorAll(sel));
}

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function cleanText(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
}

function stripHtml(html) {
  return String(html == null ? '' : html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function decodeEntities(value) {
  const ta = document.createElement('textarea');
  ta.innerHTML = String(value == null ? '' : value);
  return ta.value;
}

function plainFromFragment(html) {
  return decodeEntities(stripHtml(html));
}

function parseHtmlDoc(html) {
  try {
    return new DOMParser().parseFromString(html || '', 'text/html');
  } catch (e) {
    return document.implementation.createHTMLDocument('');
  }
}

function bodyText(html) {
  const doc = parseHtmlDoc(html);
  return cleanText(doc.body ? doc.body.textContent : '');
}

function formEncode(obj) {
  return Object.keys(obj).map(function (k) {
    const v = obj[k] == null ? '' : obj[k];
    return encodeURIComponent(k) + '=' + encodeURIComponent(v);
  }).join('&');
}

function absoluteUrl(href, base) {
  try {
    return new URL(href, base).href;
  } catch (e) {
    return '';
  }
}

function pause(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function ymd(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function todayYMD() {
  return ymd(new Date());
}

function md(d) {
  return (d.getMonth() + 1) + '/' + d.getDate();
}

function fullDate(d) {
  return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}

function mondayOfToday() {
  const n = new Date();
  const wd = (n.getDay() + 6) % 7;
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - wd);
}

function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function parseYmd(value) {
  const m = String(value || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return null;
  const d = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  return isNaN(d.getTime()) ? null : d;
}

function weekNumberFromWeekOne(weekOne) {
  const monday = parseYmd(weekOne);
  if (!monday) return 0;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.floor((today - monday) / 86400000);
  return Math.floor(diff / 7) + 1;
}

function holidayForDate(date) {
  if (!(date instanceof Date) || isNaN(date.getTime())) return null;
  const key = ymd(date);
  for (let i = 0; i < CN_HOLIDAYS.length; i++) {
    const h = CN_HOLIDAYS[i];
    if (key >= h.start && key <= h.end) return h;
  }
  return null;
}

function weekHolidaySummary(monday) {
  const groups = [];
  for (let d = 0; d < 7; d++) {
    const h = holidayForDate(addDays(monday, d));
    if (!h) continue;
    let group = null;
    for (let i = 0; i < groups.length; i++) {
      if (groups[i].name === h.name) { group = groups[i]; break; }
    }
    if (!group) {
      group = { name: h.name, first: d, last: d };
      groups.push(group);
    } else {
      group.last = d;
    }
  }
  return groups.map(function (g) {
    const first = addDays(monday, g.first);
    const last = addDays(monday, g.last);
    return (g.first === g.last ? fullDate(first) : fullDate(first) + '—' + fullDate(last)) + ' ' + g.name;
  }).join('、');
}

function stale(ts, ttl) {
  return !ts || (Date.now() - ts) > ttl;
}

function timeAgo(ts) {
  if (!ts) return '尚未同步';
  const sec = Math.floor((Date.now() - ts) / 1000);
  if (sec < 60) return '刚刚同步';
  const min = Math.floor(sec / 60);
  if (min < 60) return min + ' 分钟前同步';
  const h = Math.floor(min / 60);
  if (h < 24) return h + ' 小时前同步';
  return Math.floor(h / 24) + ' 天前同步';
}

function nativeCall(name) {
  if (!window.Android || typeof window.Android[name] !== 'function') {
    throw new Error('此功能需要在东秦校园 Android App 内使用');
  }
  const args = Array.prototype.slice.call(arguments, 1);
  return window.Android[name].apply(window.Android, args);
}

function api(system, url, options) {
  options = options || {};
  const method = options.method || 'GET';
  const headers = options.headers || {};
  let body = options.body;
  if (body != null && typeof body === 'object') {
    body = formEncode(body);
  }
  if (body === undefined) body = null;
  let res;
  try {
    res = JSON.parse(nativeCall('request', system, method, url, JSON.stringify(headers), body));
  } catch (e) {
    throw new Error('App 通信失败：' + (e.message || e));
  }
  if (!res.ok) {
    throw new Error(res.error || '网络请求失败');
  }
  if (res.needLogin) {
    const err = new Error((system === 'eams' ? '教务系统' : '学习通') + '登录已失效，请到设置重新登录');
    err.needLogin = true;
    throw err;
  }
  return res;
}

function readCache(key) {
  try {
    const raw = nativeCall('getCache', key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function writeCache(key, value) {
  try {
    nativeCall('setCache', key, JSON.stringify(value));
  } catch (e) {
    /* 忽略存储失败，界面仍可继续使用 */
  }
}

function clearCacheKey(key) {
  try {
    nativeCall('setCache', key, '');
  } catch (e) {
    /* ignore */
  }
}

function currentStudyUserKey() {
  return (S.config.eamsUser || '') + '|' + (S.config.chaoxingUser || '');
}

function refreshConfigSafe() {
  try {
    S.config = JSON.parse(nativeCall('getConfig'));
  } catch (e) {
    S.config = S.config || {};
  }
}

function updateNetworkInfo() {
  try {
    S.campus.network = JSON.parse(nativeCall('getNetworkInfo'));
  } catch (e) {
    S.campus.network = null;
  }
}

let toastTimer = null;
function showToast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message || '';
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    el.classList.remove('show');
  }, 2400);
}

function openExternal(url) {
  if (!url) return;
  try {
    nativeCall('openUrl', url);
  } catch (e) {
    try {
      window.open(url, '_blank');
    } catch (ignore) {
    }
  }
}

/* ------------------------------ 弹层 ------------------------------ */

function showOverlay(innerHtml) {
  const o = document.getElementById('overlay');
  if (!o) return;
  o.innerHTML = innerHtml;
  o.classList.remove('hidden');
  o.setAttribute('aria-hidden', 'false');
}

function closeOverlay() {
  const o = document.getElementById('overlay');
  if (!o) return;
  o.classList.add('hidden');
  o.innerHTML = '';
  o.setAttribute('aria-hidden', 'true');
}

function handleBack() {
  const o = document.getElementById('overlay');
  if (o && !o.classList.contains('hidden')) {
    closeOverlay();
    return true;
  }
  if (S.page !== 'schedule') {
    switchTab('schedule');
    return true;
  }
  return false;
}

/* ------------------------------ 缓存与初始状态 ------------------------------ */

function writeScheduleCache() {
  const st = S.schedule;
  writeCache('schedule', {
    user: S.config.eamsUser || st.user || '',
    courses: st.courses,
    currentWeek: st.currentWeek,
    week: st.week,
    weekKnown: st.weekKnown,
    weekOne: st.weekOne,
    weekOneSemester: st.weekOneSemester,
    semesterId: st.semesterId,
    semesterLabel: st.semesterLabel,
    unitCount: st.unitCount,
    maxWeek: st.maxWeek,
    updatedAt: st.updatedAt
  });
}

function writeStudyCache() {
  const st = S.study;
  writeCache('study', {
    schema: 5,
    userKey: currentStudyUserKey(),
    assignments: st.assignments,
    assignmentsNote: st.assignmentsNote,
    eamsExams: st.eamsExams,
    cxExams: st.cxExams,
    examsNote: st.examsNote,
    grades: st.grades,
    gradesNote: st.gradesNote,
    gradeSummary: st.gradeSummary,
    credits: st.credits,
    gpa: st.gpa,
    updatedAt: st.updatedAt
  });
}

function writeCampusCache() {
  const c = S.campus;
  writeCache('campus', {
    notices: c.notices,
    noticesAt: c.noticesAt,
    freeRooms: c.freeRooms,
    freeParams: c.freeParams,
    freeAt: c.freeAt,
    freeDate: c.freeDate,
    freeBuilding: c.freeBuilding,
    freePeriod: c.freePeriod,
    customTodos: c.customTodos
  });
}

function resetScheduleState() {
  S.schedule = scheduleDefaults();
  clearCacheKey('schedule');
}

function resetStudyState() {
  S.study = studyDefaults();
  clearCacheKey('study');
}

function loadAllCaches() {
  refreshConfigSafe();

  const sc = readCache('schedule');
  if (sc && S.config.eamsUser && sc.user === S.config.eamsUser) {
    S.schedule = Object.assign(scheduleDefaults(), sc);
    S.schedule.loading = false;
    S.schedule.step = '';
    S.schedule.error = '';
  } else {
    S.schedule = scheduleDefaults();
  }

  const stc = readCache('study');
  if (stc && stc.schema === 5 && stc.userKey === currentStudyUserKey() && (S.config.eamsUser || S.config.chaoxingUser)) {
    S.study = Object.assign(studyDefaults(), stc);
    S.study.loading = false;
    S.study.step = '';
    S.study.error = '';
    S.study.showAllWorks = false;
  } else {
    S.study = studyDefaults();
  }

  const ca = readCache('campus');
  S.campus = ca ? Object.assign(campusDefaults(), ca) : campusDefaults();
  S.campus.noticeLoading = false;
  S.campus.loadingFree = false;
  S.campus.cardLoading = false;
  S.campus.cardError = '';
  if (!S.campus.freeDate) S.campus.freeDate = todayYMD();
  if (!S.campus.freeBuilding) S.campus.freeBuilding = '1';
  if (!S.campus.freePeriod) S.campus.freePeriod = '1';
  S.campus.freeStep = '';
  S.campus.freePeriod = normalizeFreePeriod(S.campus.freePeriod);
  if (S.campus.freeRooms && (!S.campus.freeParams || S.campus.freeParams.version !== 2)) {
    S.campus.freeRooms = null;
    S.campus.freeParams = null;
    S.campus.freeAt = 0;
  }
  if (!Array.isArray(S.campus.customTodos)) S.campus.customTodos = [];

  updateNetworkInfo();
}

/* ------------------------------ 页面调度 ------------------------------ */

function pageLoading() {
  if (S.page === 'schedule') return S.schedule.loading;
  if (S.page === 'study') return S.study.loading;
  return S.campus.noticeLoading || S.campus.loadingFree || S.campus.cardLoading;
}

function updateTabs() {
  $$('.tab').forEach(function (tab) {
    tab.classList.toggle('active', tab.getAttribute('data-tab') === S.page);
  });
}

function render(keepScroll) {
  const view = document.getElementById('view');
  if (!view) return;
  const top = (keepScroll === false) ? 0 : view.scrollTop;
  updateTabs();
  if (S.page === 'schedule') {
    renderSchedule(view);
  } else if (S.page === 'study') {
    renderStudy(view);
  } else {
    renderCampus(view);
  }
  view.scrollTop = top;
}

function topbar(title, subtitle, allowRefresh) {
  const loading = pageLoading();
  const refresh = (allowRefresh === false) ? '' :
    '<button class="icon-btn' + (loading ? ' spin' : '') + '" onclick="refreshCurrentPage()" aria-label="刷新">↻</button>';
  const kicker = title === '学习' ? '自强不息 知行合一'
    : (title === '校园' ? 'NEUQ' : '欢迎');
  const kickerClass = title === '校园' ? ' top-kicker-brand'
    : (title === '学习' ? ' top-kicker-motto' : ' top-kicker-welcome');
  return '<div class="topbar">' +
    '<div class="top-copy">' +
    '<div class="top-kicker' + kickerClass + '">' + esc(kicker) + '</div>' +
    '<div class="subtitle">' + esc(subtitle) + '</div></div>' +
    '<div class="top-actions">' + refresh +
    '<button class="icon-btn" onclick="openSettings()" aria-label="设置">⚙</button>' +
    '</div></div>';
}

function switchTab(tab) {
  if (['schedule', 'study', 'campus'].indexOf(tab) === -1) return;
  if (S.page === tab) {
    const view = document.getElementById('view');
    if (view) view.scrollTop = 0;
    return;
  }
  S.page = tab;
  render(false);
  maybeAutoSync(false);
}

function refreshCurrentPage() {
  if (S.page === 'schedule') refreshSchedule(true);
  else if (S.page === 'study') refreshStudy(true);
  else {
    refreshCampus(true);
    refreshCampusCard(true);
  }
}

function maybeAutoSync(force) {
  if (S.page === 'schedule') {
    if (!S.config.eamsUser || S.schedule.loading) return;
    if (force || stale(S.schedule.updatedAt, 10 * 60 * 1000)) refreshSchedule(force);
  } else if (S.page === 'study') {
    if ((!S.config.eamsUser && !S.config.chaoxingUser) || S.study.loading) return;
    if (force || stale(S.study.updatedAt, 10 * 60 * 1000)) refreshStudy(force);
  } else {
    updateNetworkInfo();
    if (S.config.eamsUser && !S.campus.cardError && !S.schedule.loading && !S.study.loading) {
      const cardFresh = S.campus.card && S.campus.cardUser === S.config.eamsUser &&
        S.campus.cardAt && !stale(S.campus.cardAt, 5 * 60 * 1000);
      if (force || !cardFresh) refreshCampusCard(force);
    }
    if (S.campus.noticeLoading) return;
    if (force || stale(S.campus.noticesAt, 30 * 60 * 1000)) refreshCampus(force);
  }
}

function bindCard(kind) {
  if (kind === 'eams') {
    return '<div class="card cta-card">' +
      '<div class="cta-icon">课</div>' +
      '<div class="cta-title">绑定教务系统</div>' +
      '<div class="cta-text">输入学号和统一身份认证密码。绑定一次后自动同步课表、成绩与考试；密码只保存在本机。</div>' +
      '<button class="btn primary" onclick="openSettings()">去绑定</button>' +
      '</div>';
  }
  return '<div class="card cta-card">' +
    '<div class="cta-icon">学</div>' +
    '<div class="cta-title">绑定学习通</div>' +
    '<div class="cta-text">使用学习通绑定的手机号和密码，同步待交作业与学习通考试。</div>' +
    '<button class="btn primary" onclick="openSettings()">去绑定</button>' +
    '</div>';
}

function scheduleFeatureCard() {
  return '<div class="card">' +
    '<div class="section-head"><div class="section-title">课表怎么用</div></div>' +
    '<div class="feature-list">' +
    '<div class="feature-row"><div class="feature-dot">1</div><div>绑定一次教务系统，打开 App 自动同步课表。</div></div>' +
    '<div class="feature-row"><div class="feature-dot">2</div><div>在课表区域左右滑动可以切换周，也可以点“回到本周”。</div></div>' +
    '<div class="feature-row"><div class="feature-dot">3</div><div>点课程卡片可以查看教室、教师和上课周次。</div></div>' +
    '</div></div>';
}

function studyFeatureCard() {
  return '<div class="card">' +
    '<div class="section-head"><div class="section-title">学习中心</div></div>' +
    '<div class="feature-list">' +
    '<div class="feature-row"><div class="feature-dot">1</div><div>学习通：汇总未结课课程的作业待办。</div></div>' +
    '<div class="feature-row"><div class="feature-dot">2</div><div>考试：教务考试安排 + 学习通考试列表。</div></div>' +
    '<div class="feature-row"><div class="feature-dot">3</div><div>成绩与学分：从教务系统读取成绩，统计已修学分与平均绩点。</div></div>' +
    '</div></div>';
}

function errorCard(message, action) {
  return '<div class="card error-card"><div class="error-text">' + esc(message) + '</div>' +
    '<div class="btn-row"><button class="btn small primary" onclick="' + action + '">重试</button>' +
    '<button class="btn small" onclick="openSettings()">账号设置</button></div></div>';
}

/* =========================================================================
 * 课表
 * ========================================================================= */

function renderSchedule(view) {
  if (!S.config.eamsUser) {
    view.innerHTML = topbar('课表', '东北大学秦皇岛分校', false) +
      '<div class="page-body">' + bindCard('eams') + scheduleFeatureCard() + '</div>';
    return;
  }

  const st = S.schedule;
  if (st.weekOne) {
    const semKey = st.weekOneSemester || '';
    const curKey = st.semesterId || st.semesterLabel || '';
    if (!semKey || !curKey || semKey === curKey) {
      const cw = weekNumberFromWeekOne(st.weekOne);
      if (cw > 0) {
        st.currentWeek = cw;
        st.weekKnown = true;
        if (cw > (st.maxWeek || 20)) st.maxWeek = cw;
      }
    }
  }
  let sub = st.semesterLabel || '教务课程表';
  if (st.weekKnown && st.currentWeek) sub += ' · 当前第 ' + st.currentWeek + ' 周';

  let body = '';
  if (st.loading) {
    body += '<div class="sync-banner"><span class="spinner"></span><span>' +
      esc(st.step || '正在同步…') + '</span></div>';
  }
  if (st.error) body += errorCard(st.error, 'refreshSchedule(true)');

  if (!st.courses) {
    if (!st.loading) {
      body += '<div class="card"><div class="empty">还没有课程数据。<br>点击右上角刷新，或先绑定教务系统。</div>' +
        '<div class="btn-row" style="justify-content:center">' +
        '<button class="btn primary" onclick="refreshSchedule(true)">立即同步课表</button>' +
        '<button class="btn ghost" onclick="openSettings()">账号设置</button></div></div>';
    } else {
      body += '<div class="card"><div class="empty">正在准备你的课表…</div></div>';
    }
    view.innerHTML = topbar('课表', sub) + '<div class="page-body">' + body + '</div>';
    return;
  }

  if (!st.courses.length) {
    body += '<div class="card"><div class="empty">教务系统返回的是空课表。<br>可能是当前学期未选课，或课表解析方式需要更新。</div>' +
      '<div class="btn-row" style="justify-content:center">' +
      '<button class="btn" onclick="refreshSchedule(true)">重新同步</button></div></div>';
    view.innerHTML = topbar('课表', sub) + '<div class="page-body">' + body + '</div>';
    return;
  }

  const maxW = st.maxWeek || 20;
  if (st.week < 1) st.week = 1;
  if (st.week > maxW) st.week = maxW;

  const weekOneDate = parseYmd(st.weekOne);
  const monday = weekOneDate
    ? addDays(weekOneDate, (st.week - 1) * 7)
    : addDays(mondayOfToday(), (st.week - st.currentWeek) * 7);
  const sunday = addDays(monday, 6);
  const todayIdx = (new Date().getDay() + 6) % 7;
  const isCurrent = st.week === st.currentWeek;
  const periods = periodsForCourses(st.courses);
  const weekDates = [];
  const weekHols = [];
  for (let d = 0; d < 7; d++) {
    const dt = addDays(monday, d);
    weekDates.push(dt);
    weekHols.push(holidayForDate(dt));
  }
  const todayHoliday = holidayForDate(new Date());

  body += '<div class="week-switch">' +
    '<button class="week-arrow" onclick="changeWeek(-1)" aria-label="上一周">‹</button>' +
    '<div class="week-center">' +
    '<div class="week-num">第 <b>' + st.week + '</b> 周</div>' +
    '<div class="week-range">' + esc(fullDate(monday)) + ' — ' + esc(fullDate(sunday)) +
    (isCurrent ? ' · 本周' : '') + '</div>' +
    '</div>' +
    '<button class="week-arrow" onclick="changeWeek(1)" aria-label="下一周">›</button>' +
    '</div>';

  body += '<div class="week-tools">' +
    '<button class="chip-btn" onclick="changeWeek(0)">回到本周</button>' +
    '<button class="chip-btn" onclick="openWeekSetup()">' +
    (weekOneDate ? '开学日期 ' + esc(md(weekOneDate)) : '设置开学日期') +
    '</button>' +
    '</div>';
  body += '<div class="hint" style="text-align:center;margin-bottom:8px">左右滑动课表切换周 · ' +
    esc(timeAgo(st.updatedAt)) + '</div>';
  if (!weekOneDate) {
    body += '<div class="sync-banner" style="background:#fff7ed;color:#b45309;margin-bottom:10px">' +
      '<span>当前教学周未能自动识别，请点“设置开学日期”，选择第 1 周的日期。</span></div>';
  }
  const holidayText = weekHolidaySummary(monday);
  if (holidayText) {
    body += '<div class="holiday-note">本周节假日：<b>' + esc(holidayText) +
      '</b>，当天课程灰显（停课）。</div>';
  }

  let grid = '<div class="tt-wrap" id="ttWrap"><div class="tt-grid" id="ttGrid" style="--periods:' + periods + '">';
  grid += '<div class="tt-corner"></div>';
  for (let d = 0; d < 7; d++) {
    const dt = weekDates[d];
    const hol = weekHols[d];
    let cls = 'tt-day';
    if (isCurrent && d === todayIdx) cls += ' today';
    if (hol) cls += ' holiday';
    grid += '<div class="' + cls + '"' +
      (hol ? ' title="' + esc(hol.name + '（休）') + '"' : '') + '>' +
      '<span>周' + DAY_NAMES[d] + '</span><span class="date">' + md(dt) +
      (hol ? '<span class="holiday-badge">休</span>' : '') + '</span></div>';
  }
  for (let p = 1; p <= periods; p++) {
    grid += '<div class="tt-period" style="grid-column:1;grid-row:' + (p + 1) + '">' + p + '</div>';
  }
  for (let d = 0; d < 7; d++) {
    for (let p = 1; p <= periods; p++) {
      grid += '<div class="tt-cell" style="grid-column:' + (d + 2) + ';grid-row:' + (p + 1) + '"></div>';
    }
  }

  const active = [];
  st.courses.forEach(function (c, idx) {
    if (courseActive(c, st.week) && c.day >= 1 && c.day <= 7 && c.start >= 1 && c.end >= c.start) {
      active.push({ c: c, idx: idx });
    }
  });
  active.sort(function (a, b) {
    return (a.c.day - b.c.day) || (a.c.start - b.c.start) || (a.c.end - b.c.end);
  });

  active.forEach(function (o) {
    const c = o.c;
    const span = Math.max(1, c.end - c.start + 1);
    const hue = hueOf(c.name || '课程');
    const courseHoliday = weekHols[c.day - 1] || null;
    grid += '<div class="course-block' + (courseHoliday ? ' holiday-course' : '') +
      '" style="--hue:' + hue +
      ';grid-column:' + (c.day + 1) + ';grid-row:' + (c.start + 1) + ' / span ' + span +
      '" onclick="showCourse(' + o.idx + ')" title="' +
      esc(c.name + (c.location ? ' · ' + c.location : '') +
        (courseHoliday ? ' · ' + courseHoliday.name + '（休，停课）' : '')) + '">' +
      '<div class="cname">' + esc(c.name) + '</div>' +
      (c.location ? '<div class="croom">' + esc(c.location) + '</div>' : '') +
      '</div>';
  });
  grid += '</div></div>';

  body += grid + '<div class="tt-hint">左右滑动切换周，点课程查看详情</div>';

  if (isCurrent) {
    const todayCourses = [];
    st.courses.forEach(function (c, idx) {
      if (c.day === todayIdx + 1 && courseActive(c, st.currentWeek)) todayCourses.push({ c: c, idx: idx });
    });
    todayCourses.sort(function (a, b) { return a.c.start - b.c.start; });
    let rows = '';
    if (todayCourses.length) {
      todayCourses.forEach(function (o) {
        const c = o.c;
        rows += '<button class="today-row' + (todayHoliday ? ' holiday-row' : '') +
          '" style="border:none;background:transparent;width:100%" onclick="showCourse(' + o.idx + ')">' +
          '<span class="today-time">' + c.start + '-' + c.end + ' 节</span>' +
          '<span style="flex:1;min-width:0"><span class="today-name" style="display:block">' + esc(c.name) + '</span>' +
          '<span class="today-meta">' + esc([c.location, c.teacher].filter(Boolean).join(' · ')) + '</span></span>' +
          '</button>';
      });
    } else {
      rows = '<div class="empty">今天没有课，好好安排时间～</div>';
    }
    body += '<div class="card today-card"><div class="section-head"><div class="section-title">今天 · 周' +
      DAY_NAMES[todayIdx] + (todayHoliday ? ' · ' + esc(todayHoliday.name) + '（休）' : '') +
      '</div><span class="section-sub">' + (todayHoliday ? '停课' : todayCourses.length + ' 门课') +
      '</span></div>' + rows + '</div>';
  }

  const animClass = scheduleAnimDirection ? ' week-anim-' + scheduleAnimDirection : '';
  view.innerHTML = topbar('课表', sub) + '<div class="page-body' + animClass + '">' + body + '</div>';
  bindTimetableSwipe();
}

function periodsForCourses(courses) {
  let maxEnd = 12;
  (courses || []).forEach(function (c) {
    if (c.end > maxEnd) maxEnd = c.end;
  });
  const unit = S.schedule.unitCount || 12;
  return Math.max(12, unit, maxEnd);
}

function hueOf(text) {
  let h = 0;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
}

function courseActive(course, week) {
  if (Array.isArray(course.weeks) && course.weeks.length) {
    return course.weeks.indexOf(week) !== -1;
  }
  return week >= (course.startWeek || 1) && week <= (course.endWeek || 16);
}

function formatWeeks(weeks) {
  if (!Array.isArray(weeks) || !weeks.length) return '周次未知';
  const arr = weeks.slice().sort(function (a, b) { return a - b; });
  const allOdd = arr.every(function (w) { return w % 2 === 1; });
  const allEven = arr.every(function (w) { return w % 2 === 0; });
  if (arr.length > 2 && (allOdd || allEven)) {
    let ok = true;
    for (let w = arr[0]; w <= arr[arr.length - 1]; w += 2) {
      if (arr.indexOf(w) === -1) { ok = false; break; }
    }
    if (ok) return '第' + arr[0] + '-' + arr[arr.length - 1] + '周' + (allOdd ? '（单周）' : '（双周）');
  }
  const groups = [];
  let start = arr[0], prev = arr[0];
  for (let i = 1; i < arr.length; i++) {
    const w = arr[i];
    if (w === prev + 1) {
      prev = w;
    } else {
      groups.push([start, prev]);
      start = prev = w;
    }
  }
  groups.push([start, prev]);
  return '第' + groups.map(function (g) {
    return g[0] === g[1] ? String(g[0]) : (g[0] + '-' + g[1]);
  }).join('、') + '周';
}

function changeWeek(delta) {
  const st = S.schedule;
  if (!st.courses) {
    showToast('先同步课表后再切换周');
    return;
  }
  const max = st.maxWeek || 20;
  const oldWeek = st.week;
  let target;
  if (delta === 0) {
    target = st.currentWeek;
  } else {
    target = Math.min(max, Math.max(1, oldWeek + delta));
  }
  if (target === oldWeek) return;
  scheduleAnimDirection = target > oldWeek ? 'next' : 'prev';
  st.week = target;
  render(true);
  scheduleAnimDirection = '';
}

function bindTimetableSwipe() {
  const wrap = document.getElementById('ttWrap');
  if (!wrap) return;
  let sx = 0, sy = 0, st = 0;
  wrap.addEventListener('touchstart', function (e) {
    if (!e.touches || !e.touches.length) return;
    const t = e.touches[0];
    sx = t.clientX;
    sy = t.clientY;
    st = Date.now();
  }, { passive: true });
  wrap.addEventListener('touchend', function (e) {
    if (!e.changedTouches || !e.changedTouches.length) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx;
    const dy = t.clientY - sy;
    if (Date.now() - st > 800) return;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      changeWeek(dx < 0 ? 1 : -1);
    }
  }, { passive: true });
}

function showCourse(idx) {
  const c = S.schedule.courses ? S.schedule.courses[idx] : null;
  if (!c) return;
  let holidayRow = '';
  const st = S.schedule;
  const weekOneDate = parseYmd(st.weekOne);
  const viewedMonday = weekOneDate
    ? addDays(weekOneDate, (st.week - 1) * 7)
    : addDays(mondayOfToday(), (st.week - st.currentWeek) * 7);
  const viewedDate = addDays(viewedMonday, (c.day || 1) - 1);
  const hol = holidayForDate(viewedDate);
  if (hol) {
    holidayRow = '<div class="detail-row"><div class="detail-label">节假日</div><div class="detail-value">' +
      esc(fullDate(viewedDate) + ' ' + hol.name + '（休，停课）') + '</div></div>';
  }
  const html = '<div class="sheet">' +
    '<div class="sheet-handle"></div>' +
    '<div class="sheet-head"><div class="sheet-title">课程详情</div>' +
    '<button class="icon-btn" onclick="closeOverlay()" aria-label="关闭">×</button></div>' +
    '<div class="sheet-body">' +
    '<div class="detail-row"><div class="detail-label">课程</div><div class="detail-value"><b>' + esc(c.name) + '</b></div></div>' +
    '<div class="detail-row"><div class="detail-label">时间</div><div class="detail-value">周' +
    DAY_NAMES[(c.day || 1) - 1] + ' 第' + c.start + '-' + c.end + '节</div></div>' +
    '<div class="detail-row"><div class="detail-label">周次</div><div class="detail-value">' + esc(formatWeeks(c.weeks)) + '</div></div>' +
    (c.teacher ? '<div class="detail-row"><div class="detail-label">教师</div><div class="detail-value">' + esc(c.teacher) + '</div></div>' : '') +
    '<div class="detail-row"><div class="detail-label">地点</div><div class="detail-value">' + esc(c.location || '未注明') + '</div></div>' +
    holidayRow +
    '</div></div>';
  showOverlay(html);
}

function openWeekSetup() {
  const st = S.schedule;
  if (!st.courses || !st.courses.length) {
    showToast('先同步课表后再设置开学日期');
    return;
  }
  const current = st.weekOne || '';
  const html = '<div class="sheet">' +
    '<div class="sheet-handle"></div>' +
    '<div class="sheet-head"><div class="sheet-title">设置开学日期</div>' +
    '<button class="icon-btn" onclick="closeOverlay()" aria-label="关闭">×</button></div>' +
    '<div class="sheet-body">' +
    '<div class="muted">选择本学期第 1 周的任意一天，App 会自动换算成该周周一并推算当前教学周。日期只保存在本机。</div>' +
    '<div class="field" style="margin-top:12px"><label>第 1 周的日期</label>' +
    '<input id="week-one-input" type="date" value="' + esc(current) + '"></div>' +
    '<div class="form-status" id="week-one-msg"></div>' +
    '<div class="btn-row"><button class="btn primary" onclick="saveWeekOne()">保存</button>' +
    '<button class="btn ghost" onclick="closeOverlay()">取消</button></div>' +
    '<div class="field-note">很多同学会填开学第一周的周一；填该周任意一天也可以。</div>' +
    '</div></div>';
  showOverlay(html);
}

function saveWeekOne() {
  const input = document.getElementById('week-one-input');
  const msg = document.getElementById('week-one-msg');
  const value = input ? input.value : '';
  if (!value) {
    if (msg) msg.textContent = '请选择日期';
    return;
  }
  const picked = parseYmd(value);
  if (!picked) {
    if (msg) msg.textContent = '日期格式不正确';
    return;
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (picked > today) {
    if (msg) msg.textContent = '开学日期不能晚于今天';
    return;
  }
  const weekday = (picked.getDay() + 6) % 7;
  const monday = addDays(picked, -weekday);
  const st = S.schedule;
  st.weekOne = ymd(monday);
  st.weekOneSemester = st.semesterId || st.semesterLabel || '';
  let cw = weekNumberFromWeekOne(st.weekOne);
  if (cw < 1) cw = 1;
  st.currentWeek = cw;
  st.maxWeek = Math.max(st.maxWeek || 20, cw);
  st.weekKnown = true;
  st.week = cw;
  st.error = '';
  writeScheduleCache();
  closeOverlay();
  showToast('已设置开学日期，当前第 ' + cw + ' 周');
  render(true);
}

/* ------------------------------ 教务课表抓取 ------------------------------ */

function parseIds(html) {
  if (!html) return '';
  let m = html.match(/bg\.form\.addInput\(\s*form\s*,\s*["']ids["']\s*,\s*["'](\d+)["']\s*\)/i);
  if (m) return m[1];
  m = html.match(/name\s*=\s*["']ids["'][^>]*value\s*=\s*["'](\d+)["']/i);
  if (m) return m[1];
  m = html.match(/value\s*=\s*["'](\d+)["'][^>]*name\s*=\s*["']ids["']/i);
  if (m) return m[1];
  m = html.match(/id\s*=\s*["']ids["'][^>]*value\s*=\s*["'](\d+)["']/i);
  if (m) return m[1];
  return '';
}

function parseEntryParams(html) {
  const ids = parseIds(html);
  const tm = (html || '').match(/id\s*=\s*["'](semesterBar\d+Semester)["']/i);
  return { ids: ids, tagId: tm ? tm[1] : '' };
}

function normLabel(s) {
  return String(s || '').replace(/\s+/g, '');
}

function parseSemesterCalendar(body) {
  const out = { semesters: [], currentId: '' };
  if (!body) return out;
  function pushItem(id, schoolYear, name) {
    if (id == null) return;
    const idStr = String(id);
    if (!idStr) return;
    const sy = String(schoolYear == null ? '' : schoolYear).trim();
    const nm = String(name == null ? '' : name).trim();
    if (!/^\d{4}-\d{4}$/.test(sy)) return;
    if (!/^\d+$/.test(nm) && !/^(秋季|春季|夏季|冬季)$/.test(nm)) return;
    const label = /^\d+$/.test(nm)
      ? (sy + '学年第' + nm + '学期')
      : (sy + nm + '学期');
    if (!out.semesters.some(function (x) { return x.id === idStr; })) {
      out.semesters.push({ id: idStr, label: label, schoolYear: sy, name: nm });
    }
  }
  let obj = null;
  try { obj = JSON.parse(body); } catch (e) { obj = null; }
  if (obj && obj.semesters) {
    const ys = obj.semesters;
    Object.keys(ys).forEach(function (k) {
      const v = ys[k];
      if (!v) return;
      const arr = Array.isArray(v) ? v : Object.keys(v).map(function (kk) { return v[kk]; });
      arr.forEach(function (x) {
        if (x && typeof x === 'object') pushItem(x.id, x.schoolYear, x.name);
      });
    });
    if (obj.semesterId != null) out.currentId = String(obj.semesterId);
  } else {
    const re = /\{\s*id\s*:\s*["']?(\d+)["']?\s*,\s*schoolYear\s*:\s*["']([^"']*)["']\s*,\s*name\s*:\s*["']?([^"',}]+)["']?/g;
    let m;
    while ((m = re.exec(body))) pushItem(m[1], m[2], m[3]);
    if (!out.semesters.length) {
      const objRe = /\{[^{}]*\}/g;
      let om;
      while ((om = objRe.exec(body))) {
        const s = om[0];
        if (!/id\s*:/.test(s) || !/schoolYear\s*:/.test(s) || !/name\s*:/.test(s)) continue;
        const im = s.match(/id\s*:\s*["']?(\d+)/);
        const ym = s.match(/schoolYear\s*:\s*["']([^"']+)["']/);
        const nm = s.match(/name\s*:\s*["']?([^"',}]+)["']?/);
        if (im && ym && nm) pushItem(im[1], ym[1], nm[1]);
      }
    }
    const cm = body.match(/semesterId\s*[:=]\s*["']?(\d+)/);
    if (cm) out.currentId = cm[1];
  }
  function termOrder(name) {
    if (name === '秋季' || name === '1') return 1;
    if (name === '春季' || name === '2') return 2;
    if (name === '夏季' || name === '3') return 3;
    if (name === '冬季' || name === '4') return 4;
    return 9;
  }
  out.semesters.sort(function (a, b) {
    if (a.schoolYear !== b.schoolYear) return String(a.schoolYear).localeCompare(String(b.schoolYear));
    return termOrder(a.name) - termOrder(b.name);
  });
  return out;
}

function parseSemesterFromEntry(html) {
  const res = { semesterId: '', semesterLabel: '' };
  try {
    const doc = parseHtmlDoc(html);

    const selected = doc.querySelector('option[selected]');
    if (selected) {
      const t = cleanText(selected.textContent);
      if (/学期/.test(t)) {
        res.semesterLabel = t;
        res.semesterId = String(selected.value || '').trim();
      }
    }

    if (!res.semesterLabel) {
      const sel = doc.querySelector('select[name*="semester"], select[id*="semester"]');
      if (sel) {
        const opts = sel.querySelectorAll('option');
        for (let i = 0; i < opts.length; i++) {
          let isSelected = false;
          try { isSelected = opts[i].selected || opts[i].hasAttribute('selected'); } catch (e) { isSelected = false; }
          if (!isSelected) continue;
          const t = cleanText(opts[i].textContent);
          if (/学期/.test(t)) {
            res.semesterLabel = t;
            res.semesterId = String(opts[i].value || '').trim();
            break;
          }
        }
      }
    }

    const inp = doc.querySelector('input[name="semester.id"], input[id="semester.id"]');
    if (inp && !res.semesterId) res.semesterId = String(inp.value || '').trim();
    if (!res.semesterId) {
      const m = (html || '').match(/semesterId\s*[:=]\s*["']?(\d+)/) || (html || '').match(/semester\.id\s*[:=]\s*["']?(\d+)/);
      if (m) res.semesterId = m[1];
    }
  } catch (e) {
    /* ignore */
  }
  return res;
}

function chooseSemester(cal, homeLabel, entrySem) {
  const list = (cal && cal.semesters) || [];
  let id = '';
  let label = '';
  function findById(x) {
    if (x == null) return null;
    const s = String(x);
    for (let i = 0; i < list.length; i++) if (list[i].id === s) return list[i];
    return null;
  }
  function findByLabel(x) {
    const n = normLabel(x);
    if (!n) return null;
    for (let i = 0; i < list.length; i++) if (normLabel(list[i].label) === n) return list[i];
    return null;
  }
  if (homeLabel) {
    const f = findByLabel(homeLabel);
    if (f) { id = f.id; label = f.label; }
  }
  if (!id && entrySem && entrySem.semesterLabel) {
    const f = findByLabel(entrySem.semesterLabel);
    if (f) { id = f.id; label = f.label; }
    else { id = entrySem.semesterId || ''; label = entrySem.semesterLabel; }
  }
  if (!id && entrySem && entrySem.semesterId) {
    id = entrySem.semesterId;
    const f = findById(id);
    if (f) label = f.label;
  }
  if (!id && cal && cal.currentId) {
    id = cal.currentId;
    const f = findById(id);
    if (f) label = f.label;
  }
  if (!id && list.length) {
    const f = list[list.length - 1];
    id = f.id;
    label = f.label;
  }
  if (!label && id) {
    const f = findById(id);
    if (f) label = f.label;
  }
  if (!label && homeLabel) label = homeLabel;
  return { id: id, label: label };
}

function parseWeekInfoFromHome(html) {
  try {
    const text = bodyText(html);
    // 东秦教务首页当前格式：“2026-2027第秋季学期 17 教学周”
    let m = text.match(/(\d{4})\s*-\s*(\d{4})\s*第?\s*(秋季|春季|夏季|冬季)\s*学期\s*第?\s*(\d+)\s*教学周/);
    if (m) {
      return {
        week: parseInt(m[4], 10),
        semesterLabel: m[1] + '-' + m[2] + m[3] + '学期'
      };
    }
    // 兼容旧版/其他格式：“本周为 2025-2026学年第2学期 的 第8教学周”
    const idx = text.indexOf('本周为');
    const chunk = idx >= 0 ? text.slice(idx, idx + 160) : text;
    let sm = chunk.match(/(\d{4})\s*-\s*(\d{4})\s*学年第\s*(\d)\s*学期/);
    if (!sm) sm = text.match(/(\d{4})\s*-\s*(\d{4})\s*学年第\s*(\d)\s*学期/);
    let wm = chunk.match(/第?\s*(\d+)\s*教学周/);
    if (!wm && idx >= 0) wm = text.match(/第?\s*(\d+)\s*教学周/);
    if (!wm) return null;
    const week = parseInt(wm[1], 10);
    if (!week) return null;
    const semesterLabel = sm ? (sm[1] + '-' + sm[2] + '学年第' + sm[3] + '学期') : '';
    return { week: week, semesterLabel: semesterLabel };
  } catch (e) {
    return null;
  }
}

function parseTaskActivitiesLegacy(html) {
  html = html || '';
  let unitCount = 12;
  const um = html.match(/unitCount\s*=\s*(\d+)/);
  if (um) unitCount = parseInt(um[1], 10) || 12;

  const courses = [];
  const re = /var\s+teachers\s*=\s*\[([^\]]*)\][\s\S]*?var\s+courseName\s*=\s*"([^"]*)"([\s\S]*?)(?=var\s+teachers|$)/g;
  let m;
  let bi = 0;
  while ((m = re.exec(html))) {
    const teacherBlock = m[1] || '';
    const courseName = decodeEntities(m[2] || '').trim();
    const rest = m[3] || '';
    const teachers = [];
    const tre = /name\s*:\s*["']([^"']+)["']/g;
    let tm;
    while ((tm = tre.exec(teacherBlock))) teachers.push(decodeEntities(tm[1]));

    let location = '';
    let bitmap = '';
    const rw = rest.match(/,\s*"([*#]?[^"]*)"\s*,\s*"([01]{53})"/);
    if (rw) {
      location = decodeEntities(rw[1]).replace(/^[*#]\s*/, '');
      bitmap = rw[2];
    } else {
      const wm = rest.match(/"([01]{53})"/);
      if (wm) bitmap = wm[1];
    }

    const weeks = [];
    for (let i = 1; i < bitmap.length; i++) {
      if (bitmap[i] === '1') weeks.push(i);
    }

    const positions = [];
    const ire = /index\s*=\s*(\d+)\s*\*\s*unitCount\s*\+\s*(\d+)/g;
    let im;
    while ((im = ire.exec(rest))) {
      positions.push([parseInt(im[1], 10), parseInt(im[2], 10)]);
    }

    if (courseName && positions.length) {
      const byDay = {};
      positions.forEach(function (pos) {
        const day = pos[0];
        const node = pos[1];
        if (day < 0 || day > 6 || node < 0) return;
        if (!byDay[day]) byDay[day] = [];
        if (byDay[day].indexOf(node) === -1) byDay[day].push(node);
      });
      Object.keys(byDay).forEach(function (dayKey) {
        const day = parseInt(dayKey, 10);
        const nodes = byDay[dayKey].slice().sort(function (a, b) { return a - b; });
        const ranges = [];
        let start = nodes[0], prev = nodes[0];
        for (let i = 1; i < nodes.length; i++) {
          const n = nodes[i];
          if (n === prev + 1) {
            prev = n;
          } else {
            ranges.push([start, prev]);
            start = prev = n;
          }
        }
        ranges.push([start, prev]);
        ranges.forEach(function (r) {
          courses.push({
            id: bi + ':' + day + ':' + r[0] + ':' + r[1],
            name: courseName,
            teacher: teachers.join('、'),
            location: location,
            day: day + 1,
            start: r[0] + 1,
            end: r[1] + 1,
            weeks: weeks,
            bitmap: bitmap
          });
        });
      });
    }
    bi++;
  }

  const seen = {};
  const deduped = courses.filter(function (c) {
    const key = [c.name, c.teacher, c.location, c.day, c.start, c.end, c.bitmap].join('|');
    if (seen[key]) return false;
    seen[key] = true;
    return true;
  });
  deduped.sort(function (a, b) {
    return (a.day - b.day) || (a.start - b.start) || a.name.localeCompare(b.name);
  });
  return { unitCount: unitCount, courses: deduped };
}

function splitJsArgs(text) {
  const args = [];
  let cur = '';
  let quote = '';
  let escaped = false;
  for (let i = 0; i < String(text || '').length; i++) {
    const ch = text.charAt(i);
    if (escaped) { cur += ch; escaped = false; continue; }
    if (ch === '\\') { cur += ch; escaped = true; continue; }
    if (quote) { cur += ch; if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { cur += ch; quote = ch; continue; }
    if (ch === ',') { args.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim() || /,$/.test(String(text || ''))) args.push(cur.trim());
  return args;
}

function unquoteJsLiteral(token) {
  const t = String(token == null ? '' : token).trim();
  if (!t || t === 'null' || t === 'undefined') return '';
  if ((t.charAt(0) === '"' && t.slice(-1) === '"') ||
      (t.charAt(0) === "'" && t.slice(-1) === "'")) {
    return t.slice(1, -1);
  }
  if (t.indexOf('+') >= 0 && /^[a-zA-Z_$][\w$]*\s*\+/.test(t)) {
    return t.split('+')[0].trim();
  }
  return t;
}

function cleanCourseName(name) {
  return decodeEntities(String(name == null ? '' : name))
    .replace(/\([\d.]+\)\s*$/, '')
    .trim();
}

function resolveActTeachers(fullText, endIdx) {
  const seg = String(fullText || '').slice(Math.max(0, endIdx - 2200), endIdx);
  const re = /var\s+actTeachers\s*=\s*\[([\s\S]*?)\]\s*;/g;
  let m;
  let last = null;
  while ((m = re.exec(seg)) !== null) last = m[1];
  if (!last) return '';
  const names = [];
  const nameRe = /name\s*:\s*(?:"([^"]*)"|'([^']*)')/g;
  let nm;
  while ((nm = nameRe.exec(last)) !== null) {
    const v = decodeEntities((nm[1] || nm[2] || '').trim());
    if (v) names.push(v);
  }
  const uniq = [];
  names.forEach(function (n) { if (uniq.indexOf(n) === -1) uniq.push(n); });
  return uniq.join('、');
}

function resolveCourseNameVar(fullText, endIdx) {
  const seg = String(fullText || '').slice(Math.max(0, endIdx - 3000), endIdx);
  const re = /(?:var\s+)?courseName\s*=\s*(?:"([^"]*)"|'([^']*)')(?:\s*;)?/gi;
  let m;
  const values = [];
  while ((m = re.exec(seg)) !== null) {
    const v = decodeEntities((m[1] || m[2] || '').trim());
    if (v) values.push(v);
  }
  return values.length ? values[values.length - 1] : '';
}

function parseTaskActivitiesCurrent(html) {
  const text = String(html || '');
  let unitCount = 12;
  const um = text.match(/\bvar\s+unitCount\s*=\s*(\d+)/);
  if (um) unitCount = parseInt(um[1], 10) || 12;

  const courses = [];
  const re = /(?:var\s+)?activity\s*=\s*new\s+TaskActivity\(([\s\S]*?)\);([\s\S]*?)(?=var\s+taskId|activity\s*=\s*new|$)/g;
  let m;
  let bi = 0;
  while ((m = re.exec(text))) {
    const args = splitJsArgs(m[1]);
    const after = m[2] || '';
    if (args.length < 7) { bi++; continue; }

    let teacher = unquoteJsLiteral(args[1]);
    if (args[1] && !/^['"]/.test(args[1].trim()) && /join\s*\(|actTeachers/.test(args[1])) {
      const resolved = resolveActTeachers(text, m.index);
      if (resolved) teacher = resolved;
    }
    teacher = decodeEntities(teacher);

    let name = unquoteJsLiteral(args[3]);
    if (args[3] && !/^['"]/.test(args[3].trim()) && /courseName/.test(args[3])) {
      const resolved = resolveCourseNameVar(text, m.index);
      if (resolved) {
        const sm = String(args[3]).match(/\+\s*["']([^)]+)["']$/);
        name = resolved + (sm ? '(' + sm[1] + ')' : '');
      }
    }
    name = cleanCourseName(name);
    if (!name) { bi++; continue; }

    let bitmap = '';
    let positionToken = '';
    for (let i = args.length - 1; i >= 0; i--) {
      const v = unquoteJsLiteral(args[i]);
      if (/^[01]{10,}$/.test(v)) {
        bitmap = v;
        if (i > 0) positionToken = args[i - 1];
        break;
      }
    }
    if (!bitmap) {
      positionToken = args[5];
      bitmap = unquoteJsLiteral(args[6]);
    }
    let location = unquoteJsLiteral(positionToken)
      .replace(/"/g, '')
      .replace(/^[*#]\s*/, '')
      .trim();

    const weeks = [];
    for (let i = 0; i < bitmap.length; i++) {
      if (bitmap.charAt(i) === '1' && i > 0) weeks.push(i);
    }

    const positions = [];
    const idxRe = /index\s*=\s*(\d+)\s*\*\s*unitCount\s*\+\s*(\d+)/g;
    let im;
    while ((im = idxRe.exec(after))) {
      positions.push([parseInt(im[1], 10), parseInt(im[2], 10)]);
    }
    if (!positions.length) { bi++; continue; }

    const byDay = {};
    positions.forEach(function (pos) {
      const day = pos[0];
      const node = pos[1];
      if (day < 0 || day > 6 || node < 0) return;
      if (!byDay[day]) byDay[day] = [];
      if (byDay[day].indexOf(node) === -1) byDay[day].push(node);
    });

    Object.keys(byDay).forEach(function (dayKey) {
      const day = parseInt(dayKey, 10);
      const nodes = byDay[dayKey].slice().sort(function (a, b) { return a - b; });
      const ranges = [];
      let start = nodes[0];
      let prev = nodes[0];
      for (let i = 1; i < nodes.length; i++) {
        const n = nodes[i];
        if (n === prev + 1) {
          prev = n;
        } else {
          ranges.push([start, prev]);
          start = prev = n;
        }
      }
      ranges.push([start, prev]);
      ranges.forEach(function (r) {
        courses.push({
          id: bi + ':' + day + ':' + r[0] + ':' + r[1],
          name: name,
          teacher: teacher,
          location: location,
          day: day + 1,
          start: r[0] + 1,
          end: r[1] + 1,
          weeks: weeks,
          bitmap: bitmap
        });
      });
    });
    bi++;
  }

  const seen = {};
  const deduped = courses.filter(function (c) {
    const key = [c.name, c.teacher, c.location, c.day, c.start, c.end, c.weeks.join(',')].join('|');
    if (seen[key]) return false;
    seen[key] = true;
    return true;
  });
  deduped.sort(function (a, b) {
    return (a.day - b.day) || (a.start - b.start) || a.name.localeCompare(b.name);
  });
  return { unitCount: unitCount, courses: deduped };
}

function parseTaskActivities(html) {
  const current = parseTaskActivitiesCurrent(html);
  if (current.courses.length) return current;
  return parseTaskActivitiesLegacy(html);
}

function maxWeekOf(courses) {
  let m = 0;
  (courses || []).forEach(function (c) {
    (c.weeks || []).forEach(function (w) {
      if (w > m) m = w;
    });
  });
  return Math.min(30, Math.max(20, m));
}

async function refreshSchedule(force) {
  const st = S.schedule;
  if (st.loading) return;
  if (!S.config.eamsUser) {
    openSettings();
    return;
  }
  st.loading = true;
  st.error = '';
  st.step = '正在连接教务系统…';
  if (S.page === 'schedule') render(true);
  await pause(30);

  try {
    let homeHtml = '';
    let homeInfo = null;
    try {
      const home = api('eams', EAMS_BASE + '/homeExt.action');
      homeHtml = home.body || '';
      homeInfo = parseWeekInfoFromHome(homeHtml);
    } catch (e) {
      if (e.needLogin) throw e;
    }

    st.step = '读取学期信息…';
    if (S.page === 'schedule') { render(true); await pause(20); }

    let entryHtml = '';
    let entrySem = { semesterId: '', semesterLabel: '' };
    let ids = '';
    let tagId = '';
    try {
      const entry = api('eams', EAMS_BASE + '/courseTableForStd.action?&sf_request_type=ajax', {
        headers: { 'X-Requested-With': 'XMLHttpRequest' }
      });
      entryHtml = entry.body || '';
      const params = parseEntryParams(entryHtml);
      ids = params.ids;
      tagId = params.tagId;
      entrySem = parseSemesterFromEntry(entryHtml);
    } catch (e) {
      if (e.needLogin) throw e;
    }
    if (!ids) ids = parseIds(homeHtml);

    let cal = { semesters: [], currentId: '' };
    try {
      const dqBody = (tagId ? 'tagId=' + encodeURIComponent(tagId) + '&' : '') + 'dataType=semesterCalendar';
      const dq = api('eams', EAMS_BASE + '/dataQuery.action?sf_request_type=ajax', {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        body: dqBody
      });
      cal = parseSemesterCalendar(dq.body || '');
    } catch (e) {
      if (e.needLogin) throw e;
    }

    const sem = chooseSemester(cal, homeInfo ? homeInfo.semesterLabel : '', entrySem);
    if (!ids) {
      throw new Error('教务系统未返回课表入口参数 ids，可能是会话异常或页面结构变化。');
    }

    st.step = '下载课程表…';
    if (S.page === 'schedule') { render(true); await pause(20); }

    const form = { ignoreHead: '1', 'setting.kind': 'std', startWeek: '', ids: ids };
    if (sem.id) form['semester.id'] = sem.id;

    let tableRes = await retry(() => api('eams', EAMS_BASE + '/courseTableForStd!courseTable.action?sf_request_type=ajax', {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      body: form
    }), 1);
    if (tableRes.status >= 400) throw new Error('教务系统返回 HTTP ' + tableRes.status + '，课表下载失败。');
    let parsed = parseTaskActivities(tableRes.body || '');

    if (!parsed.courses.length && sem.id) {
      const form2 = { ignoreHead: '1', 'setting.kind': 'std', startWeek: '', ids: ids };
      const tableRes2 = api('eams', EAMS_BASE + '/courseTableForStd!courseTable.action?sf_request_type=ajax', {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        body: form2
      });
      const parsed2 = parseTaskActivities(tableRes2.body || '');
      if (parsed2.courses.length) parsed = parsed2;
    }

    if (!parsed.courses.length) {
      const body = tableRes.body || '';
      const hits = (body.match(/TaskActivity/g) || []).length;
      const snippet = stripHtml(body).slice(0, 80);
      throw new Error('没有解析到课程（响应 ' + body.length + ' 字节，TaskActivity ' + hits +
        ' 处，' + (snippet || '空页面') + '）');
    }

    const weekInfo = homeInfo || parseWeekInfoFromHome(tableRes.body) || parseWeekInfoFromHome(entryHtml);
    const oldCurrent = st.currentWeek;
    const oldSemKey = st.semesterId || st.semesterLabel || '';
    const newSemId = sem.id || st.semesterId || '';
    const newLabel = sem.label || (weekInfo && weekInfo.semesterLabel) || st.semesterLabel || '课程表';
    const newSemKey = newSemId || newLabel || '';
    const hadCourses = Array.isArray(st.courses) && st.courses.length > 0;

    if (st.weekOne && st.weekOneSemester && newSemKey && st.weekOneSemester !== newSemKey) {
      st.weekOne = '';
      st.weekOneSemester = '';
    }
    if (weekInfo && weekInfo.week) {
      st.weekOne = ymd(addDays(mondayOfToday(), -(weekInfo.week - 1) * 7));
      st.weekOneSemester = newSemKey;
    }

    let newCurrent = st.currentWeek || 1;
    const newKnown = !!st.weekOne;
    if (st.weekOne) {
      const cw = weekNumberFromWeekOne(st.weekOne);
      if (cw > 0) newCurrent = cw;
    }

    st.courses = parsed.courses;
    st.unitCount = parsed.unitCount || st.unitCount || 12;
    st.currentWeek = newCurrent;
    st.weekKnown = newKnown;
    st.semesterId = newSemId;
    st.semesterLabel = newLabel;
    st.maxWeek = maxWeekOf(parsed.courses);
    if (st.weekOne) {
      if (newCurrent > st.maxWeek) st.maxWeek = newCurrent;
    }
    st.user = S.config.eamsUser;
    if (!hadCourses || oldCurrent !== newCurrent || oldSemKey !== newSemKey) st.week = newCurrent;
    st.week = Math.max(1, Math.min(st.maxWeek, st.week));
    st.updatedAt = Date.now();
    st.error = '';
    writeScheduleCache();
  } catch (e) {
    st.error = e.message || '同步课表失败';
  } finally {
    st.loading = false;
    st.step = '';
    if (S.page === 'schedule') render(true);
  }
}

function retry(fn, retries) {
  try {
    return fn();
  } catch (e) {
    if (retries > 0) return retry(fn, retries - 1);
    throw e;
  }
}

/* =========================================================================
 * 学习
 * ========================================================================= */

function renderStudy(view) {
  const st = S.study;
  const sub = '学习通作业 · 考试 · 成绩';
  let body = '';
  if (st.loading) {
    body += '<div class="sync-banner"><span class="spinner"></span><span>' +
      esc(st.step || '正在同步…') + '</span></div>';
  }
  if (st.error) body += errorCard(st.error, 'refreshStudy(true)');

  if (!S.config.eamsUser && !S.config.chaoxingUser) {
    body += bindCard('eams') + bindCard('cx') + studyFeatureCard();
    view.innerHTML = topbar('学习', sub) + '<div class="page-body">' + body + '</div>';
    return;
  }

  body += renderAssignmentsCard();
  body += renderExamsCard();
  body += renderGradesCard();
  view.innerHTML = topbar('学习', sub) + '<div class="page-body">' + body + '</div>';
}

function isWorkFinished(a) {
  const status = String((a && a.statusRaw) || '').replace(/\s+/g, '');
  return !!status && (status.indexOf('已完成') !== -1 || status.indexOf('待批阅') !== -1
    || status.indexOf('已批阅') !== -1 || status.indexOf('已提交') !== -1);
}

function workStatusClass(a) {
  if (a.statusRaw === '已完成') return 'chip-green';
  if (a.statusRaw === '待批阅') return 'chip-blue';
  if (a.expired || /过期/.test(a.statusRaw || '') || /过期/.test(a.remain || '')) return 'chip-red';
  if (a.statusRaw === '未交' || a.statusRaw === '未开始') return 'chip-orange';
  return 'chip-gray';
}

function workStatusText(a) {
  if (a.expired) return '已过期';
  if (a.statusRaw) return a.statusRaw;
  return '状态未知';
}

function workSort(a, b) {
  function rank(x) {
    if (x.expired) return 2;
    if (x.statusRaw === '未交' || x.statusRaw === '未开始') return 0;
    if (x.statusRaw === '待批阅') return 3;
    if (x.statusRaw === '已完成') return 4;
    return 1;
  }
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra - rb;
  return String(a.course || '').localeCompare(String(b.course || '')) ||
    String(a.title || '').localeCompare(String(b.title || ''));
}

function renderAssignmentsCard() {
  const st = S.study;
  if (!S.config.chaoxingUser) {
    return '<div class="card"><div class="section-head"><div class="section-title">学习通待办</div>' +
      '<span class="pill gray">未绑定</span></div>' +
      '<div class="muted">绑定学习通后显示作业和学习通考试。</div>' +
      '<div class="btn-row" style="margin-top:10px"><button class="btn small primary" onclick="openSettings()">去绑定学习通</button></div></div>';
  }

  const list = st.assignments;
  let pending = 0;
  let finished = 0;
  if (Array.isArray(list)) {
    list.forEach(function (a) {
      if (isWorkFinished(a)) finished++;
      else pending++;
    });
  }
  const hasFinished = finished > 0;

  let html = '<div class="card"><div class="section-head"><div class="section-title">学习通待办</div>' +
    '<span class="pill' + (pending ? ' orange' : ' gray') + '">' +
    (Array.isArray(list) ? pending + ' 项待办' : '未同步') + '</span></div>';

  if (st.assignmentsNote) {
    html += '<div class="hint" style="margin-bottom:6px">' + esc(st.assignmentsNote) + '</div>';
  }
  if (hasFinished) {
    html += '<div class="btn-row" style="margin:2px 0 7px">' +
      '<button class="chip-btn" onclick="toggleStudyWorks()">' +
      (st.showAllWorks ? '只看待办（' + pending + '）' : '显示已完成（' + finished + '）') +
      '</button></div>';
  }

  if (st.loading && !Array.isArray(list)) {
    html += '<div class="empty"><span class="spinner" style="display:inline-block;vertical-align:middle;margin-right:6px"></span>正在同步学习通…</div>';
  } else if (!Array.isArray(list)) {
    html += '<div class="empty">尚未同步学习通作业。</div>' +
      '<div class="btn-row" style="justify-content:center"><button class="btn small" onclick="refreshStudy(true)">立即同步</button></div>';
  } else {
    let visible = list.filter(function (a) {
      return st.showAllWorks ? true : !isWorkFinished(a);
    });
    visible.sort(workSort);
    if (!visible.length) {
      html += '<div class="empty">' + (st.showAllWorks ? '没有作业记录。' : '没有待交作业，干得漂亮。') + '</div>';
    } else {
      if (visible.length > 40) visible = visible.slice(0, 40);
      html += visible.map(function (a) {
        return '<div class="item"><div class="item-main">' +
          '<div class="item-title">' + esc(a.title || '未命名作业') + '</div>' +
          '<div class="item-sub">' + esc(a.course || '') + (a.remain ? ' · ' + esc(a.remain) : '') + '</div>' +
          '</div><span class="status-chip ' + workStatusClass(a) + '">' + esc(workStatusText(a)) + '</span></div>';
      }).join('');
    }
  }
  html += '</div>';
  return html;
}

function renderExamsCard() {
  const st = S.study;
  let html = '<div class="card"><div class="section-head"><div class="section-title">考试</div>' +
    '<span class="pill gray">教务 + 学习通</span></div>';

  if (S.config.eamsUser) {
    html += '<div class="section-sub" style="margin:4px 0 2px;font-weight:600">教务考试安排</div>';
    const ex = st.eamsExams;
    if (Array.isArray(ex) && ex.length) {
      html += ex.map(function (e) {
        return '<div class="item"><div class="item-main"><div class="item-title">' +
          esc(e.name || '考试') + '</div><div class="item-sub">' +
          esc([e.time, e.place, e.seat ? '座位 ' + e.seat : '',
            e.batch ? '批次：' + e.batch : '', e.note].filter(Boolean).join(' · ')) +
          '</div></div></div>';
      }).join('');
    } else if (!Array.isArray(ex)) {
      html += '<div class="empty">尚未同步教务考试。</div>';
    } else {
      html += '<div class="empty">暂无教务考试安排。</div>';
    }
  } else {
    html += '<div class="muted" style="margin:6px 0">绑定教务系统后显示考试安排。' +
      '<button class="btn link" onclick="openSettings()">去绑定</button></div>';
  }

  if (S.config.chaoxingUser) {
    html += '<div class="section-sub" style="margin:12px 0 2px;font-weight:600">学习通考试</div>';
    const ex2 = st.cxExams;
    if (Array.isArray(ex2) && ex2.length) {
      html += ex2.map(function (e) {
        return '<div class="item"><div class="item-main"><div class="item-title">' +
          esc(e.title || '考试') + '</div><div class="item-sub">' +
          esc(e.detail || '') + '</div></div></div>';
      }).join('');
    } else if (!Array.isArray(ex2)) {
      html += '<div class="empty">尚未同步学习通考试。</div>';
    } else {
      html += '<div class="empty">暂无学习通考试。</div>';
    }
  }

  if (st.examsNote) {
    html += '<div class="hint" style="margin-top:6px">' + esc(st.examsNote) + '</div>';
  }
  html += '</div>';
  return html;
}

function renderGradesCard() {
  const st = S.study;
  if (!S.config.eamsUser) {
    return '<div class="card"><div class="section-head"><div class="section-title">成绩与学分</div>' +
      '<span class="pill gray">未绑定</span></div>' +
      '<div class="muted">绑定教务系统后显示成绩、已修学分与绩点。</div>' +
      '<div class="btn-row" style="margin-top:10px"><button class="btn small primary" onclick="openSettings()">去绑定教务</button></div></div>';
  }

  let html = '<div class="card"><div class="section-head"><div class="section-title">成绩与学分</div>' +
    '<span class="pill gray">教务</span></div>';

  const grades = st.grades;
  if (Array.isArray(grades)) {
    html += '<div class="stats-row">' +
      '<div class="metric"><div class="metric-value">' + esc(st.credits || 0) + '</div><div class="metric-label">已修学分</div></div>' +
      '<div class="metric"><div class="metric-value">' + esc(st.gpa || '—') + '</div><div class="metric-label">平均绩点</div></div>' +
      '<div class="metric"><div class="metric-value">' + grades.length + '</div><div class="metric-label">课程数</div></div>' +
      '</div>';
    if (grades.length) {
      html += '<div class="grade-list">';
      grades.forEach(function (g) {
        const scoreNum = parseFloat(g.score);
        const scoreStyle = (!isNaN(scoreNum) && scoreNum < 60) ? ' style="color:var(--red)"' : '';
        const meta = [g.kind, g.term, g.credit ? g.credit + ' 学分' : ''].filter(Boolean).join(' · ');
        html += '<div class="grade-row"><div style="flex:1;min-width:0">' +
          '<div class="grade-name">' + esc(g.name || '') + '</div>' +
          '<div class="grade-meta">' + esc(meta) + (g.gpa ? ' · 绩点 ' + esc(g.gpa) : '') + '</div>' +
          '</div><div class="grade-score"' + scoreStyle + '>' + esc(g.score || '—') +
          '<small>' + (g.credit ? esc(g.credit) + ' 学分' : '') + '</small></div></div>';
      });
      html += '</div>';
    } else {
      html += '<div class="empty">暂无成绩记录。</div>' +
        '<div class="btn-row" style="justify-content:center"><button class="btn small" onclick="refreshStudy(true)">重新同步</button></div>';
    }
  } else if (st.loading) {
    html += '<div class="empty"><span class="spinner" style="display:inline-block;vertical-align:middle;margin-right:6px"></span>正在同步成绩…</div>';
  } else {
    html += '<div class="empty">尚未同步成绩。</div>' +
      '<div class="btn-row" style="justify-content:center"><button class="btn small" onclick="refreshStudy(true)">立即同步</button></div>';
  }

  if (st.gradesNote) {
    html += '<div class="hint" style="margin-top:6px">' + esc(st.gradesNote) + '</div>';
  }
  html += '</div>';
  return html;
}

function toggleStudyWorks() {
  S.study.showAllWorks = !S.study.showAllWorks;
  render(true);
}

async function studyStep(text) {
  S.study.step = text;
  if (S.page === 'study') render(true);
  await pause(20);
}

async function refreshStudy(force) {
  const st = S.study;
  if (st.loading) return;
  if (!S.config.eamsUser && !S.config.chaoxingUser) {
    openSettings();
    return;
  }
  st.loading = true;
  st.error = '';
  st.step = '正在连接…';
  if (S.page === 'study') render(true);
  await pause(30);

  let fatal = '';
  let eamsBlocked = false;
  let homeHtml = '';

  if (S.config.eamsUser) {
    await studyStep('连接教务系统…');
    try {
      homeHtml = api('eams', EAMS_BASE + '/homeExt!submenus.action?menu.id=', {
        headers: { 'X-Requested-With': 'XMLHttpRequest' }
      }).body || '';
    } catch (e) {
      if (e.needLogin) { fatal = e.message || '教务系统登录已失效'; eamsBlocked = true; }
    }

    if (!eamsBlocked) {
      await studyStep('读取成绩与学分…');
      try {
        const g = fetchEamsGradesData(homeHtml);
        if (g) {
          st.grades = g.courses;
          st.credits = g.credits;
          st.gpa = g.gpa;
          st.gradesNote = g.courses.length ? '' : '教务系统中暂未返回成绩记录。';
        } else {
          st.grades = Array.isArray(st.grades) ? st.grades : [];
          st.gradesNote = '未解析到成绩数据，可能需要在教务系统内选择学期，或教务接口已更新。';
        }
      } catch (e) {
        if (e.needLogin) { fatal = e.message || '教务系统登录已失效'; eamsBlocked = true; }
        else st.gradesNote = e.message || '读取成绩失败';
      }
    }

    if (!eamsBlocked) {
      await studyStep('读取考试安排…');
      try {
        const ex = await fetchEamsExamsData(homeHtml);
        if (Array.isArray(ex)) {
          st.eamsExams = ex;
          st.examsNote = '';
        } else {
          st.eamsExams = Array.isArray(st.eamsExams) ? st.eamsExams : [];
          st.examsNote = '未解析到教务考试安排。';
        }
      } catch (e) {
        if (e.needLogin) { fatal = e.message || '教务系统登录已失效'; eamsBlocked = true; }
        else {
          st.eamsExams = Array.isArray(st.eamsExams) ? st.eamsExams : [];
          st.examsNote = e.message || '读取考试安排失败';
        }
      }
    }
  }

  if (S.config.chaoxingUser) {
    try {
      await studyStep('连接学习通…');
      const r = await fetchChaoxingData(studyStep);
      st.assignments = r.assignments;
      st.cxExams = r.cxExams;
      st.assignmentsNote = '';
      if (r.loginError) st.assignmentsNote = r.loginError;
      else if (!r.courses) st.assignmentsNote = '未发现未结课的课程。';
      else if (r.failures) st.assignmentsNote = r.failures + ' 门课程读取失败';
    } catch (e) {
      if (e.needLogin) fatal = fatal || (e.message || '学习通登录已失效');
      else st.assignmentsNote = e.message || '读取学习通数据失败';
    }
  }

  if (fatal) st.error = fatal;
  st.loading = false;
  st.step = '';
  st.updatedAt = Date.now();
  writeStudyCache();
  if (S.page === 'study') render(true);
}

function discoverEamsLinks(html) {
  const grades = [], exams = [];
  function add(arr, u) {
    if (!u) return;
    if (arr.indexOf(u) !== -1) return;
    if (u.indexOf('jwxt.neuq.edu.cn/eams') === -1) return;
    if (/loginExt|logout|homeExt|resetPassword/i.test(u)) return;
    arr.push(u);
  }
  try {
    const doc = parseHtmlDoc(html);
    const anchors = doc.querySelectorAll('a[href]');
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const href = a.getAttribute('href') || '';
      if (!href || href.indexOf('javascript:') === 0) continue;
      const text = cleanText(a.textContent);
      const u = absoluteUrl(href, EAMS_BASE + '/');
      if (/成绩|绩点|学分|grade|score/i.test(text) || /scoreStd|grade\/course/i.test(href)) add(grades, u);
      if (/考试|exam/i.test(text) || /exam/i.test(href)) add(exams, u);
    }
  } catch (e) {
    /* ignore */
  }
  const re = /(?:https?:\/\/jwxt\.neuq\.edu\.cn)?\/eams\/[A-Za-z0-9_!\/.\-?=&%:;]+/g;
  let m;
  const raw = String(html || '');
  while ((m = re.exec(raw))) {
    const u = m[0].replace(/&amp;/g, '&');
    const abs = absoluteUrl(u, EAMS_BASE + '/');
    if (/scoreStd|grade\/course|studentGrade|score\//i.test(u)) add(grades, abs);
    if (/exam/i.test(u)) add(exams, abs);
  }
  return { grades: grades, exams: exams };
}

function parseGradeTables(html) {
  const doc = parseHtmlDoc(html);
  const tables = doc.querySelectorAll('table');
  const out = [];
  const seen = {};

  for (let ti = 0; ti < tables.length; ti++) {
    const rows = tables[ti].querySelectorAll('tr');
    if (!rows.length) continue;
    let headerIdx = -1;
    let map = null;
    const limit = Math.min(rows.length, 8);
    for (let ri = 0; ri < limit; ri++) {
      const cells = [];
      const kids = rows[ri].children;
      for (let ci = 0; ci < kids.length; ci++) {
        if (kids[ci].tagName === 'TD' || kids[ci].tagName === 'TH') {
          cells.push(cleanText(kids[ci].textContent));
        }
      }
      const m = {};
      for (let ci = 0; ci < cells.length; ci++) {
        const t = cells[ci];
        if ((/^(课程名称|课程名)$/.test(t) || /^课程$/.test(t)) && m.name === undefined) {
          m.name = ci;
        } else if (/^(总成绩|最终成绩|总评成绩|综合成绩|总评|成绩)$/.test(t) && m.score === undefined) {
          m.score = ci;
        } else if (/成绩/.test(t) && !/备注|性质|类型|学分/.test(t) && m.score === undefined) {
          m.score = ci;
        }
        if (/绩点|GPA|平均学分绩点/i.test(t) && m.gpa === undefined) m.gpa = ci;
        if (/学分/.test(t) && !/绩点/.test(t) && m.credit === undefined) m.credit = ci;
        if (/学期|学年/.test(t) && m.term === undefined) m.term = ci;
        if (/课程性质|课程类别|课程属性|考核方式/.test(t) && m.kind === undefined) m.kind = ci;
        if (/教师|任课教师/.test(t) && m.teacher === undefined) m.teacher = ci;
      }
      if (m.name !== undefined && m.score !== undefined) {
        headerIdx = ri;
        map = m;
        break;
      }
    }
    if (headerIdx < 0) continue;

    for (let ri = headerIdx + 1; ri < rows.length; ri++) {
      const cells = [];
      const kids = rows[ri].children;
      for (let ci = 0; ci < kids.length; ci++) {
        if (kids[ci].tagName === 'TD' || kids[ci].tagName === 'TH') {
          cells.push(cleanText(kids[ci].textContent));
        }
      }
      if (!cells.length) continue;
      const need = Math.max(map.name, map.score);
      if (cells.length <= need) continue;
      const name = cells[map.name] || '';
      if (!name || /^(课程名称|课程名|课程)$/.test(name)) continue;
      const score = cells[map.score] || '';
      if (!score) continue;
      const creditRaw = map.credit !== undefined ? cells[map.credit] : '';
      const credit = parseFloat(creditRaw) || 0;
      const item = {
        name: name,
        score: score,
        credit: credit,
        gpa: map.gpa !== undefined ? (cells[map.gpa] || '') : '',
        term: map.term !== undefined ? (cells[map.term] || '') : '',
        kind: map.kind !== undefined ? (cells[map.kind] || '') : '',
        teacher: map.teacher !== undefined ? (cells[map.teacher] || '') : ''
      };
      const key = item.name + '|' + item.term + '|' + item.score;
      if (seen[key]) continue;
      seen[key] = true;
      out.push(item);
    }
  }
  return { courses: out };
}

function isPassedScore(score) {
  const s = String(score == null ? '' : score).trim();
  if (!s) return false;
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s) >= 60;
  if (/不合格|未通过|不及格|缺考|作弊|违纪/.test(s)) return false;
  return /(合格|通过|优秀|良好|中等|及格|免修|缓考)/.test(s);
}

function sumEarnedCredits(courses) {
  let sum = 0;
  (courses || []).forEach(function (c) {
    if (isPassedScore(c.score)) sum += (c.credit || 0);
  });
  return Math.round(sum * 100) / 100;
}

function parseGradeSummary(html) {
  const text = bodyText(html);
  const out = { gpa: '', credits: null };
  let m = text.match(/平均学分绩点\s*[:：]?\s*([\d.]+)/);
  if (!m) m = text.match(/平均绩点\s*[:：]?\s*([\d.]+)/);
  if (!m) m = text.match(/GPA\s*[:：]?\s*([\d.]+)/i);
  if (m) out.gpa = m[1];
  m = text.match(/已修学分\s*[:：]?\s*([\d.]+)/);
  if (!m) m = text.match(/总学分\s*[:：]?\s*([\d.]+)/);
  if (m) out.credits = parseFloat(m[1]);
  return out;
}

function buildGradeResult(html, courses) {
  const summary = parseGradeSummary(html);
  const computed = sumEarnedCredits(courses);
  let gpa = summary.gpa || '';
  if (!gpa) {
    let sumW = 0, sumC = 0;
    courses.forEach(function (c) {
      const g = parseFloat(c.gpa);
      if (!isNaN(g) && c.credit > 0) { sumW += g * c.credit; sumC += c.credit; }
    });
    if (sumC > 0) gpa = (sumW / sumC).toFixed(2);
  }
  return {
    courses: courses,
    credits: summary.credits !== null ? summary.credits : computed,
    gpa: gpa
  };
}

function fetchEamsGradesData(homeHtml) {
  const links = homeHtml ? discoverEamsLinks(homeHtml) : { grades: [], exams: [] };
  const candidates = [];
  function add(u) {
    if (u && candidates.indexOf(u) === -1) candidates.push(u);
  }
  links.grades.forEach(add);
  add(EAMS_BASE + '/teach/grade/course/person.action');

  let gradePageHtml = '';
  for (let i = 0; i < candidates.length && i < 6; i++) {
    let res;
    try {
      res = api('eams', candidates[i]);
    } catch (e) {
      if (e.needLogin) throw e;
      continue;
    }
    if (res.status >= 400) continue;
    const body = res.body || '';
    const parsed = parseGradeTables(body);
    if (parsed.courses.length) return buildGradeResult(body, parsed.courses);
    if (body.indexOf('person!search.action') !== -1 || /teach\/grade\/course\/person/.test(candidates[i])) {
      gradePageHtml = body;
    }
  }
  if (!gradePageHtml) return null;

  const sm = gradePageHtml.match(/person!search\.action\?semesterId=(\d+)&projectType=/) ||
    gradePageHtml.match(/person!search\.action\?semesterId=(\d+)/);
  const semId = sm ? sm[1] : (S.schedule.semesterId || '');

  let searchHtml = '';
  let historyHtml = '';
  let sawPage = false;

  if (semId) {
    try {
      const r = api('eams', EAMS_BASE + '/teach/grade/course/person!search.action?semesterId=' +
        encodeURIComponent(semId) + '&projectType=', {
        headers: { 'X-Requested-With': 'XMLHttpRequest' }
      });
      if (r.status < 400) {
        searchHtml = r.body || '';
        sawPage = true;
      }
    } catch (e) {
      if (e.needLogin) throw e;
    }
  }

  const historyUrl = EAMS_BASE + '/teach/grade/course/person!historyCourseGrade.action?projectType=MAJOR';
  try {
    const r = api('eams', historyUrl, {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      body: ''
    });
    if (r.status < 400) {
      historyHtml = r.body || '';
      sawPage = true;
    }
  } catch (e) {
    if (e.needLogin) throw e;
  }
  if (!historyHtml) {
    try {
      const r = api('eams', historyUrl, {
        headers: { 'X-Requested-With': 'XMLHttpRequest' }
      });
      if (r.status < 400) {
        historyHtml = r.body || '';
        sawPage = true;
      }
    } catch (e) {
      if (e.needLogin) throw e;
    }
  }

  if (!sawPage) return null;

  const historyCourses = historyHtml ? parseGradeTables(historyHtml).courses : [];
  const searchCourses = searchHtml ? parseGradeTables(searchHtml).courses : [];
  const courses = historyCourses.length ? historyCourses : searchCourses;
  const result = buildGradeResult(historyHtml || searchHtml, courses);
  result.empty = courses.length === 0;
  return result;
}

function parseExamBatches(html) {
  const out = [];
  const doc = parseHtmlDoc(html);
  const selects = doc.querySelectorAll('select');
  for (let i = 0; i < selects.length; i++) {
    const sel = selects[i];
    const meta = (sel.getAttribute('id') || '') + ' ' + (sel.getAttribute('name') || '');
    if (!/examBatch/i.test(meta)) continue;
    const opts = sel.querySelectorAll('option');
    for (let j = 0; j < opts.length; j++) {
      const v = String(opts[j].getAttribute('value') || '').trim();
      if (!v) continue;
      if (!out.some(function (x) { return x.id === v; })) {
        out.push({ id: v, label: cleanText(opts[j].textContent) });
      }
    }
  }
  if (!out.length) {
    const re = /examBatch\.id\s*[=:]\s*["']?(\d+)["']?/g;
    let m;
    while ((m = re.exec(html || ''))) {
      const id = m[1];
      if (!out.some(function (x) { return x.id === id; })) out.push({ id: id, label: '' });
    }
  }
  return out;
}

function parseExamTables(html) {
  const doc = parseHtmlDoc(html);
  const tables = doc.querySelectorAll('table');
  const out = [];
  const seen = {};
  for (let ti = 0; ti < tables.length; ti++) {
    const rows = tables[ti].querySelectorAll('tr');
    if (!rows.length) continue;
    let headerIdx = -1;
    let map = null;
    const limit = Math.min(rows.length, 8);
    for (let ri = 0; ri < limit; ri++) {
      const cells = [];
      const kids = rows[ri].children;
      for (let ci = 0; ci < kids.length; ci++) {
        if (kids[ci].tagName === 'TD' || kids[ci].tagName === 'TH') cells.push(cleanText(kids[ci].textContent));
      }
      const m = {};
      for (let ci = 0; ci < cells.length; ci++) {
        const t = cells[ci];
        if (/^(考试名称|课程名称|考试科目|科目|课程)$/.test(t) && m.name === undefined) m.name = ci;
        else if (/考试名称|课程名称|考试科目/.test(t) && m.name === undefined) m.name = ci;
        if (/考试时间|时间|日期/.test(t) && m.time === undefined) m.time = ci;
        if (/^考试安排$/.test(t) && m.timeDetail === undefined) m.timeDetail = ci;
        if (/考试地点|地点|考场|教室/.test(t) && m.place === undefined) m.place = ci;
        if (/座位号|座位|座号/.test(t) && m.seat === undefined) m.seat = ci;
        if (/备注/.test(t) && m.note === undefined) m.note = ci;
      }
      if (m.time !== undefined || m.place !== undefined) {
        headerIdx = ri;
        map = m;
        break;
      }
    }
    if (headerIdx < 0) continue;
    for (let ri = headerIdx + 1; ri < rows.length; ri++) {
      const cells = [];
      const kids = rows[ri].children;
      for (let ci = 0; ci < kids.length; ci++) {
        if (kids[ci].tagName === 'TD' || kids[ci].tagName === 'TH') cells.push(cleanText(kids[ci].textContent));
      }
      if (!cells.length) continue;
      const item = {
        name: map.name !== undefined ? (cells[map.name] || '') : '',
        time: [
          map.time !== undefined ? (cells[map.time] || '') : '',
          map.timeDetail !== undefined ? (cells[map.timeDetail] || '') : ''
        ].filter(Boolean).join(' '),
        place: map.place !== undefined ? (cells[map.place] || '') : '',
        seat: map.seat !== undefined ? (cells[map.seat] || '') : '',
        note: map.note !== undefined ? (cells[map.note] || '') : ''
      };
      if (!item.name && !item.time) continue;
      if (!item.name && !item.place) continue;
      const key = [item.name, item.time, item.place, item.seat].join('|');
      if (seen[key]) continue;
      seen[key] = true;
      out.push(item);
    }
  }
  return out;
}

async function fetchEamsExamsData(homeHtml) {
  // 教务考试页会按批次加载；一次快速连发多个批次请求会被教务判定为异常并踢下线。
  await pause(500);
  const links = homeHtml ? discoverEamsLinks(homeHtml) : { grades: [], exams: [] };
  const candidates = [];
  function add(u) {
    if (u && candidates.indexOf(u) === -1) candidates.push(u);
  }
  add(EAMS_BASE + '/stdExamTable.action');
  links.exams.forEach(add);
  let sawPage = false;

  for (let i = 0; i < candidates.length && i < 5; i++) {
    let res;
    try {
      res = api('eams', candidates[i]);
    } catch (e) {
      if (e.needLogin) throw e;
      continue;
    }
    if (res.status >= 400) continue;
    sawPage = true;
    const body = res.body || '';
    const batches = parseExamBatches(body);
    if (!batches.length) {
      const rows = parseExamTables(body);
      if (rows.length) return rows;
      continue;
    }

    const all = [];
    const seen = {};
    const maxBatches = Math.min(batches.length, 14);
    for (let b = 0; b < maxBatches; b++) {
      const batch = batches[b];
      let url = '';
      const m = body.match(new RegExp('["\'][^"\']*examTable[^"\']*?examBatch\\.id=' + batch.id + '[^"\']*["\']', 'i'));
      if (m) {
        const u = m[0].slice(1, -1).replace(/&amp;/g, '&');
        url = absoluteUrl(u, candidates[i]);
      }
      if (!url) {
        url = EAMS_BASE + '/stdExamTable!examTable.action?examBatch.id=' + encodeURIComponent(batch.id);
      }
      await pause(800);
      let r2;
      try {
        r2 = api('eams', url, {
          headers: {
            'X-Requested-With': 'XMLHttpRequest',
            'Referer': EAMS_BASE + '/stdExamTable.action'
          }
        });
      } catch (e) {
        if (e.needLogin) throw e;
        continue;
      }
      if (r2.status >= 400) continue;
      const rows = parseExamTables(r2.body || '');
      rows.forEach(function (row) {
        row.batch = batch.label || ('批次 ' + batch.id);
        const key = [row.batch, row.name, row.time, row.place, row.seat].join('|');
        if (seen[key]) return;
        seen[key] = true;
        all.push(row);
      });
    }
    all.sort(function (a, b) {
      return String(a.time || '9999').localeCompare(String(b.time || '9999'));
    });
    return all;
  }
  return sawPage ? [] : null;
}

/* ------------------------------ 学习通 ------------------------------ */

function cxListCourses() {
  const base = api('chaoxing', 'https://i.chaoxing.com/base');
  let interaction = '';
  const m = (base.body || '').match(/https:\/\/mooc2-ans\.chaoxing\.com\/[^"'\s<>]*interaction\?s=[A-Za-z0-9]+/);
  if (m) interaction = m[0].replace(/&amp;/g, '&');
  if (!interaction) interaction = 'https://mooc2-ans.chaoxing.com/mooc2-ans/visit/interaction';

  let page;
  try {
    page = api('chaoxing', interaction, { headers: { 'Referer': 'https://i.chaoxing.com/base' } });
  } catch (e) {
    if (e.needLogin) throw e;
    throw e;
  }
  const doc = parseHtmlDoc(page.body || '');
  function val(sel) {
    const el = doc.querySelector(sel);
    return el ? (el.value || '') : '';
  }
  const fields = {
    pageHeader: val('#stuPageHeader'),
    single: val('#single'),
    superstarClass: val('#superstarClass') || '0',
    isFirefly: val('#isFirefly') === '1' ? '1' : '0',
    fid: val('#filterFid'),
    from: val('#from'),
    courseLevelLabelId: '0',
    query: '',
    courseType: '1'
  };
  const folderIds = ['0'];
  const folders = doc.querySelectorAll('ul.file-list > li[fileid]');
  for (let i = 0; i < folders.length; i++) {
    const id = String(folders[i].getAttribute('fileid') || '');
    if (id && folderIds.indexOf(id) === -1) folderIds.push(id);
  }

  let all = [];
  for (let f = 0; f < folderIds.length; f++) {
    const body = Object.assign({}, fields, { courseFolderId: folderIds[f] });
    let res;
    try {
      res = api('chaoxing', 'https://mooc2-ans.chaoxing.com/mooc2-ans/visit/courselistdata', {
        method: 'POST',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          'Referer': interaction,
          'Origin': 'https://mooc2-ans.chaoxing.com',
          'Accept': 'text/html, */*; q=0.01'
        },
        body: body
      });
    } catch (e) {
      if (e.needLogin) throw e;
      continue;
    }
    const list = parseCxCourseList(res.body || '');
    list.forEach(function (c) {
      const key = c.courseId + ':' + c.clazzId;
      if (!all.some(function (x) { return x.key === key; })) {
        c.key = key;
        all.push(c);
      }
    });
  }
  return all;
}

function parseCxCourseList(html) {
  const doc = parseHtmlDoc(html);
  const out = [];
  const cards = doc.querySelectorAll('div.course');
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const nameEl = card.querySelector('.course-name');
    const name = cleanText(nameEl ? (nameEl.getAttribute('title') || nameEl.textContent) : '');
    let courseId = '';
    let clazzId = '';
    let cpi = '';
    const cidEl = card.querySelector('.courseId');
    if (cidEl) courseId = String(cidEl.value || cidEl.getAttribute('value') || '');
    if (!courseId) {
      const m = (card.getAttribute('id') || '').match(/^c_(\d+)$/);
      if (m) courseId = m[1];
    }
    const clazzEl = card.querySelector('.clazzId');
    if (clazzEl) clazzId = String(clazzEl.value || clazzEl.getAttribute('value') || '');
    const cpiEl = card.querySelector('.curPersonId');
    if (cpiEl) cpi = String(cpiEl.value || cpiEl.getAttribute('value') || '');
    const link = card.querySelector('a[href*="cpi="]');
    if (link) {
      try {
        const u = new URL(link.getAttribute('href'), 'https://mooc2-ans.chaoxing.com/');
        if (!cpi) cpi = u.searchParams.get('cpi') || '';
      } catch (e) { /* ignore */ }
    }
    if (!name || !courseId) continue;
    const text = card.textContent || '';
    const closed = !!card.querySelector('.not-open-tip') || /课程已结束/.test(text);
    out.push({ courseId: courseId, clazzId: clazzId, cpi: cpi, name: name, closed: closed });
  }
  return out;
}

function fieldValue(html, id) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp('id\\s*=\\s*["\']' + escaped + '["\'][^>]*value\\s*=\\s*["\']([^"\']*)["\']', 'i');
  let m = (html || '').match(re1);
  if (m) return decodeEntities(m[1]);
  const re2 = new RegExp('value\\s*=\\s*["\']([^"\']*)["\'][^>]*id\\s*=\\s*["\']' + escaped + '["\']', 'i');
  m = (html || '').match(re2);
  return m ? decodeEntities(m[1]) : '';
}

function looksLikeCxWorkList(html) {
  const s = html || '';
  return s.indexOf('goTask(this)') !== -1 || s.indexOf('work-progress-box') !== -1
    || s.indexOf('暂无作业') !== -1 || s.indexOf('bottomList') !== -1;
}

async function cxCourseWorks(course) {
  const url = 'https://mooc1.chaoxing.com/visit/stucoursemiddle?courseid=' +
    encodeURIComponent(course.courseId) +
    '&clazzid=' + encodeURIComponent(course.clazzId) +
    '&cpi=' + encodeURIComponent(course.cpi) +
    '&ismooc2=1&v=2&pageHeader=8';
  const res = api('chaoxing', url);
  const html = res.body || '';
  const workEnc = fieldValue(html, 'workEnc');
  if (!workEnc) {
    const err = new Error('学习通课程页缺少作业入口');
    err.missingWorkEnc = true;
    throw err;
  }
  const courseId = fieldValue(html, 'courseid') || course.courseId;
  const clazzId = fieldValue(html, 'clazzid') || course.clazzId;
  const cpi = fieldValue(html, 'cpi') || course.cpi;
  const stuEnc = fieldValue(html, 'enc');
  const t = fieldValue(html, 't');
  let domain = fieldValue(html, 'moocDomainName') || 'https://mooc1.chaoxing.com';
  if (domain.indexOf('://') === -1) domain = 'https://' + domain;
  domain = domain.replace(/\/+$/, '');
  const workUrl = domain + '/mooc2/work/list?courseId=' + encodeURIComponent(courseId) +
    '&classId=' + encodeURIComponent(clazzId) +
    '&cpi=' + encodeURIComponent(cpi) +
    '&ut=s&t=' + encodeURIComponent(t) +
    '&stuenc=' + encodeURIComponent(stuEnc) +
    '&enc=' + encodeURIComponent(workEnc);
  const wres = api('chaoxing', workUrl, { headers: { 'Referer': url } });
  const firstHtml = wres.body || '';
  if (!looksLikeCxWorkList(firstHtml)) {
    const err = new Error('学习通作业页返回异常');
    err.badWorkList = true;
    throw err;
  }
  let works = parseCxWorks(firstHtml, course.name);

  // 学习通作业列表每页 12 条。之前只读第一页，后面的未完成作业会漏掉。
  const pageMatch = firstHtml.match(/pageNum\s*:\s*(\d+)/);
  let pageCount = pageMatch ? parseInt(pageMatch[1], 10) : 1;
  if (!isFinite(pageCount) || pageCount < 1) pageCount = 1;
  pageCount = Math.min(pageCount, 20);

  if (pageCount > 1) {
    const pCourseId = fieldValue(firstHtml, 'courseId') || courseId;
    const pClassId = fieldValue(firstHtml, 'classId') || clazzId;
    const pCpi = fieldValue(firstHtml, 'cpi') || cpi;
    const pEnc = fieldValue(firstHtml, 'enc') || workEnc;
    const pStatus = fieldValue(firstHtml, 'status') || '0';
    const pTopicId = fieldValue(firstHtml, 'topicId') || '0';
    const pageBase = domain + '/mooc-ans/mooc2/work/list?courseId=' +
      encodeURIComponent(pCourseId) +
      '&classId=' + encodeURIComponent(pClassId) +
      '&cpi=' + encodeURIComponent(pCpi) +
      '&enc=' + encodeURIComponent(pEnc) +
      '&status=' + encodeURIComponent(pStatus) +
      '&topicId=' + encodeURIComponent(pTopicId);

    for (let page = 2; page <= pageCount; page++) {
      await pause(300);
      const pageRes = api('chaoxing', pageBase + '&pageNum=' + page, {
        headers: { 'Referer': workUrl }
      });
      if (pageRes.status >= 400) {
        throw new Error('读取学习通作业失败（HTTP ' + pageRes.status + '）');
      }
      const pageHtml = pageRes.body || '';
      if (!looksLikeCxWorkList(pageHtml)) {
        const err = new Error('学习通作业分页返回异常');
        err.badWorkList = true;
        throw err;
      }
      works = works.concat(parseCxWorks(pageHtml, course.name));
    }
  }

  const seen = {};
  return works.filter(function (w) {
    const key = w.url || ((w.course || '') + '|' + (w.title || '') + '|' + (w.statusRaw || ''));
    if (seen[key]) return false;
    seen[key] = true;
    return true;
  });
}

function parseCxWorks(html, courseName) {
  const works = [];
  const liRe = /<li\b[^>]*\bonclick\s*=\s*["']goTask\(this\);["'][^>]*>([\s\S]*?)<\/li>/g;
  let m;
  while ((m = liRe.exec(html || ''))) {
    const full = m[0];
    const body = m[1];
    const dm = full.match(/\bdata\s*=\s*"([^"]+)"/) || full.match(/\bdata\s*=\s*'([^']+)'/);
    const dataUrl = dm ? decodeEntities(dm[1]) : '';
    const tm = body.match(/<p[^>]*class\s*=\s*["'][^"']*overHidden2[^"']*["'][^>]*>([\s\S]*?)<\/p>/);
    const sm = body.match(/<p[^>]*class\s*=\s*["'][^"']*status[^"']*["'][^>]*>([\s\S]*?)<\/p>/);
    const rm = body.match(/<div[^>]*class\s*=\s*["'][^"']*time[^"']*["'][^>]*>([\s\S]*?)<\/div>/);
    const title = tm ? plainFromFragment(tm[1]) : '';
    const statusRaw = sm ? plainFromFragment(sm[1]) : '';
    const remain = rm ? plainFromFragment(rm[1]) : '';
    if (!title) continue;
    const expired = (statusRaw === '未交' && !remain) || remain.indexOf('过期') !== -1;
    works.push({
      course: courseName || '',
      title: title,
      statusRaw: statusRaw,
      remain: remain,
      expired: expired,
      url: dataUrl
    });
  }
  return works;
}

function fetchCxExams() {
  const res = api('chaoxing', 'https://mooc1-api.chaoxing.com/exam-ans/exam/test/examcode/examlist', {
    headers: { 'X-Requested-With': 'XMLHttpRequest', 'Referer': 'https://mooc1.chaoxing.com/' }
  });
  const doc = parseHtmlDoc(res.body || '');
  const rows = doc.querySelectorAll('tr.dataTr');
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const cells = [];
    const tds = rows[i].querySelectorAll('td');
    for (let j = 0; j < tds.length; j++) {
      const t = cleanText(tds[j].textContent);
      if (t) cells.push(t);
    }
    if (!cells.length) continue;
    out.push({ title: cells[0], detail: cells.slice(1).join(' · ') });
  }
  return out;
}

function forceChaoxingRelogin() {
  try {
    const raw = nativeCall('relogin', 'chaoxing');
    const res = JSON.parse(raw || '{}');
    if (res && res.ok) return { ok: true, message: '' };
    return { ok: false, message: (res && res.message) || '重新登录学习通失败' };
  } catch (e) {
    return { ok: false, message: e.message || '重新登录学习通失败' };
  }
}

async function fetchChaoxingData(stepCb) {
  await stepCb('读取学习通课程列表…');
  const all = cxListCourses();
  const active = all.filter(function (c) { return !c.closed; }).slice(0, 30);
  let loginError = '';
  let reloginTried = false;

  async function readAssignments() {
    const assignments = [];
    let failures = 0;
    let authFailures = 0;
    for (let i = 0; i < active.length; i++) {
      await stepCb('读取学习通作业 ' + (i + 1) + '/' + active.length + '：' + active[i].name);
      try {
        const works = await cxCourseWorks(active[i]);
        works.forEach(function (w) { assignments.push(w); });
      } catch (e) {
        if (e.needLogin) throw e;
        failures++;
        if (e.missingWorkEnc || e.badWorkList) authFailures++;
      }
    }
    return { assignments: assignments, failures: failures, authFailures: authFailures };
  }

  let read = await readAssignments();
  if (active.length && read.authFailures > 0) {
    await stepCb('学习通登录可能已失效，正在自动重新登录…');
    const relogin = forceChaoxingRelogin();
    reloginTried = true;
    if (relogin.ok) {
      read = await readAssignments();
      if (read.authFailures > 0) {
        loginError = '学习通登录自动恢复失败，请到设置重新登录后刷新。';
      }
    } else {
      loginError = '学习通登录可能已失效，请到设置重新登录后刷新。' +
        (relogin.message ? '（' + relogin.message + '）' : '');
    }
  }

  await stepCb('读取学习通考试…');
  let cxExams = [];
  try {
    cxExams = fetchCxExams();
  } catch (e) {
    if (e.needLogin) throw e;
  }

  return {
    assignments: read.assignments,
    cxExams: cxExams,
    failures: read.failures,
    courses: active.length,
    loginError: loginError,
    reloginTried: reloginTried
  };
}

/* =========================================================================
 * 校园
 * ========================================================================= */

function renderCampus(view) {
  const sub = '竞赛通知 · 空闲教室 · 校园服务';
  let body = '';
  if (S.campus.noticeLoading || S.campus.loadingFree) {
    body += '<div class="sync-banner"><span class="spinner"></span><span>' +
      (S.campus.noticeLoading ? '正在获取通知…' : (S.campus.freeStep || '正在查询空闲教室…')) +
      '</span></div>';
  }
  body += campusTodoCard();
  body += campusNoticesCard();
  body += campusFreeCard();
  body += campusOneCard();
  body += campusNetworkCard();
  view.innerHTML = topbar('校园', sub) + '<div class="page-body">' + body + '</div>';
}

function todoRemindMs(todo) {
  if (!todo || !todo.remindAt) return 0;
  const ms = new Date(todo.remindAt).getTime();
  return isFinite(ms) ? ms : 0;
}

function todoRemindText(todo) {
  if (!todo || !todo.remindAt) return '';
  const d = new Date(todo.remindAt);
  if (!isFinite(d.getTime())) return String(todo.remindAt);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' +
    pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function customTodoFind(id) {
  if (!id) return null;
  const list = Array.isArray(S.campus.customTodos) ? S.campus.customTodos : [];
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}

function customTodoId() {
  return 'todo-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

function customTodoSort(a, b) {
  const am = todoRemindMs(a), bm = todoRemindMs(b);
  if (am && !bm) return -1;
  if (!am && bm) return 1;
  if (am && bm && am !== bm) return am - bm;
  return (a.createdAt || 0) - (b.createdAt || 0);
}

function readNotificationPermission() {
  try {
    const p = JSON.parse(nativeCall('getNotificationPermission') || '{}');
    S.campus.notifyGranted = !!(p && p.granted);
    S.campus.notifyCanRequest = !!(p && p.canRequest);
    S.campus.notifyCheckedAt = Date.now();
    return S.campus.notifyGranted;
  } catch (e) {
    return S.campus.notifyGranted !== false;
  }
}

function schedulePermissionRefresh() {
  [1500, 5000].forEach(function (ms) {
    setTimeout(function () {
      if (S.page === 'campus') render(true);
    }, ms);
  });
}

function allowNotifications() {
  try {
    nativeCall('requestNotificationPermission');
  } catch (e) {
    try { nativeCall('openNotificationSettings'); } catch (ignore) {}
  }
  schedulePermissionRefresh();
}

function openNotificationSettings() {
  try {
    nativeCall('openNotificationSettings');
  } catch (e) {
    showToast('无法打开通知设置');
  }
}

function customTodoRowHtml(todo) {
  const done = !!todo.done;
  const meta = [];
  if (todo.remindAt) {
    const ms = todoRemindMs(todo);
    meta.push('提醒：' + todoRemindText(todo) +
      (!done && ms && ms <= Date.now() ? '（已到时间）' : ''));
  }
  if (done) meta.push('已完成');
  return '<div class="item">' +
    '<button class="todo-check' + (done ? ' done' : '') + '" aria-label="' +
    (done ? '恢复为未完成' : '标记为已完成') + '" onclick="toggleCustomTodo(\'' + esc(todo.id) + '\')">' +
    (done ? '✓' : '') + '</button>' +
    '<div class="item-main"><div class="item-title' + (done ? ' done' : '') + '">' +
    esc(todo.title || '未命名事项') + '</div>' +
    (meta.length ? '<div class="item-sub">' + esc(meta.join(' · ')) + '</div>' : '') + '</div>' +
    '<button class="btn link" style="padding:2px 0;font-size:12px" onclick="openCustomTodo(\'' +
    esc(todo.id) + '\')">编辑</button></div>';
}

function openCustomTodo(id) {
  const existing = customTodoFind(id);
  const title = existing ? (existing.title || '') : '';
  const remindAt = existing ? (existing.remindAt || '') : '';
  const itemId = existing ? existing.id : '';
  showOverlay('<div class="sheet"><div class="sheet-handle"></div>' +
    '<div class="sheet-head"><div class="sheet-title">' + (existing ? '编辑未办事项' : '新增未办事项') + '</div>' +
    '<button class="icon-btn" onclick="closeOverlay()" aria-label="关闭">×</button></div>' +
    '<div class="sheet-body">' +
    '<div class="field"><label>事项内容</label>' +
    '<input id="todo-title" type="text" maxlength="80" value="' + esc(title) + '" placeholder="例如：周五前交实验报告"></div>' +
    '<div class="field"><label>提醒时间（可选，只提醒一次）</label>' +
    '<input id="todo-remind" type="datetime-local" step="60" value="' + esc(remindAt) + '"></div>' +
    '<div class="btn-row" style="margin:2px 0 8px">' +
    '<button class="btn link" style="padding:0" type="button" onclick="quickTodoReminder(1)">1 分钟后</button>' +
    '<button class="btn link" style="padding:0" type="button" onclick="quickTodoReminder(60)">1 小时后</button>' +
    '<button class="btn link" style="padding:0" type="button" onclick="clearTodoReminder()">清除时间</button>' +
    '</div>' +
    '<div class="form-status" id="msg-todo"></div>' +
    '<div class="btn-row" style="margin-top:6px">' +
    '<button class="btn primary" type="button" onclick="saveCustomTodo(\'' + esc(itemId) + '\')">保存</button>' +
    '<button class="btn ghost" type="button" onclick="closeOverlay()">取消</button>' +
    (existing ? '<button class="btn danger small" type="button" onclick="deleteCustomTodo(\'' + esc(itemId) + '\')">删除</button>' : '') +
    '</div>' +
    '<div class="field-note">到点后会通过系统通知提醒一次。如果首次保存时系统询问通知权限，请选择允许。</div>' +
    '</div></div>');
}

function quickTodoReminder(minutes) {
  const el = document.getElementById('todo-remind');
  if (!el) return;
  const target = new Date(Math.ceil((Date.now() + minutes * 60000) / 60000) * 60000);
  el.value = target.getFullYear() + '-' + pad2(target.getMonth() + 1) + '-' + pad2(target.getDate()) +
    'T' + pad2(target.getHours()) + ':' + pad2(target.getMinutes());
  setMsg('msg-todo', '');
}

function clearTodoReminder() {
  const el = document.getElementById('todo-remind');
  if (el) el.value = '';
  setMsg('msg-todo', '');
}

function scheduleTodoNative(id, title, ms) {
  const raw = nativeCall('scheduleReminder', id, title || '未办事项', ms);
  const res = JSON.parse(raw || '{}');
  if (!res || !res.ok) throw new Error((res && res.error) || '设置提醒失败');
  return res;
}

function cancelTodoNative(id) {
  try {
    nativeCall('cancelReminder', id);
  } catch (e) {
    // 旧版本或测试环境没有这个桥接方法时忽略。
  }
}

function saveCustomTodo(id) {
  const titleEl = document.getElementById('todo-title');
  const remindEl = document.getElementById('todo-remind');
  const title = cleanText(titleEl ? titleEl.value : '');
  if (!title) {
    setMsg('msg-todo', '请输入事项内容');
    return;
  }
  const existing = customTodoFind(id);
  const done = existing ? !!existing.done : false;
  const remindAt = remindEl ? String(remindEl.value || '') : '';
  let remindMs = 0;
  if (remindAt) {
    remindMs = new Date(remindAt).getTime();
    if (!isFinite(remindMs)) {
      setMsg('msg-todo', '提醒时间格式不正确');
      return;
    }
    if (!done && remindMs <= Date.now() + 1000) {
      setMsg('msg-todo', '提醒时间需要晚于现在');
      return;
    }
  }
  const targetId = existing ? existing.id : customTodoId();
  try {
    if (remindAt && !done) {
      scheduleTodoNative(targetId, title, remindMs);
    } else if (existing) {
      cancelTodoNative(targetId);
    }
  } catch (e) {
    setMsg('msg-todo', e.message || '设置提醒失败');
    return;
  }
  if (existing) {
    existing.title = title;
    existing.remindAt = remindAt;
  } else {
    if (!Array.isArray(S.campus.customTodos)) S.campus.customTodos = [];
    S.campus.customTodos.push({
      id: targetId, title: title, remindAt: remindAt, done: false, createdAt: Date.now()
    });
  }
  writeCampusCache();
  closeOverlay();
  if (S.page === 'campus') render(true);
  showToast(remindAt && !done ? '提醒已保存' : '已保存');
  if (remindAt && !done) {
    readNotificationPermission();
    schedulePermissionRefresh();
    if (!S.campus.notifyGranted) showToast('提醒已保存，请允许通知权限');
  }
}

function toggleCustomTodo(id) {
  const todo = customTodoFind(id);
  if (!todo) return;
  const nextDone = !todo.done;
  if (nextDone) {
    cancelTodoNative(todo.id);
  } else if (todo.remindAt) {
    const ms = new Date(todo.remindAt).getTime();
    if (isFinite(ms) && ms > Date.now()) {
      try {
        scheduleTodoNative(todo.id, todo.title || '未办事项', ms);
      } catch (e) {
        showToast(e.message || '恢复提醒失败');
        return;
      }
    } else {
      cancelTodoNative(todo.id);
    }
  }
  todo.done = nextDone;
  writeCampusCache();
  if (S.page === 'campus') render(true);
  if (!nextDone && todo.remindAt && todoRemindMs(todo) > Date.now()) {
    readNotificationPermission();
    schedulePermissionRefresh();
  }
}

function deleteCustomTodo(id) {
  if (!id || !window.confirm('删除这条自定义未办事项？')) return;
  cancelTodoNative(id);
  if (Array.isArray(S.campus.customTodos)) {
    S.campus.customTodos = S.campus.customTodos.filter(function (t) { return t.id !== id; });
  }
  writeCampusCache();
  closeOverlay();
  if (S.page === 'campus') render(true);
}

function toggleCustomDoneVisible() {
  S.campus.showDoneCustom = !S.campus.showDoneCustom;
  if (S.page === 'campus') render(true);
}

function campusTodoCard() {
  const st = S.study;
  const c = S.campus;
  const custom = Array.isArray(c.customTodos) ? c.customTodos : [];
  const pendingCustom = custom.filter(function (t) { return !t.done; }).sort(customTodoSort);
  const doneCustom = custom.filter(function (t) { return t.done; }).sort(function (a, b) {
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
  const assignments = st.assignments;
  const assignmentPending = Array.isArray(assignments)
    ? assignments.filter(function (a) { return !isWorkFinished(a); }).sort(workSort)
    : [];
  const count = pendingCustom.length + assignmentPending.length;

  if (pendingCustom.some(function (t) { return todoRemindMs(t) > Date.now(); })) {
    readNotificationPermission();
  }

  let html = '<div class="card"><div class="section-head"><div class="section-title">未办事项</div>' +
    '<span class="pill ' + (count ? 'orange' : 'gray') + '">' + count + ' 项</span></div>';

  html += '<div style="display:flex;align-items:center;justify-content:space-between;margin-top:2px">' +
    '<div class="section-sub" style="margin:0;font-weight:700">自定义</div>' +
    '<button class="btn link" style="padding:2px 0;font-size:12px" onclick="openCustomTodo(\'\')">＋ 新增</button></div>';

  if (!pendingCustom.length && !doneCustom.length) {
    html += '<div class="empty" style="padding:8px 0">还没有自定义未办事项。</div>';
  } else {
    html += pendingCustom.map(customTodoRowHtml).join('');
    if (doneCustom.length) {
      if (c.showDoneCustom) html += doneCustom.map(customTodoRowHtml).join('');
      html += '<div class="btn-row" style="justify-content:flex-start;margin-top:4px">' +
        '<button class="btn link" style="padding:2px 0;font-size:12px" onclick="toggleCustomDoneVisible()">' +
        (c.showDoneCustom ? '收起已完成（' + doneCustom.length + '）' : '查看已完成（' + doneCustom.length + '）') +
        '</button></div>';
    }
  }

  const upcoming = pendingCustom.some(function (t) { return todoRemindMs(t) > Date.now(); });
  if (upcoming && c.notifyGranted === false) {
    html += '<div class="hint" style="margin-top:8px;color:var(--orange)">通知未开启，定时提醒不会弹出。' +
      (c.notifyCanRequest ? '<button class="btn link" style="padding:0 0 0 4px;font-size:12px" onclick="allowNotifications()">允许通知</button>' : '') +
      '<button class="btn link" style="padding:0 0 0 4px;font-size:12px" onclick="openNotificationSettings()">通知设置</button></div>';
  }

  html += '<div class="section-sub" style="margin:12px 0 2px;font-weight:700">学习通作业</div>';
  if (!S.config.chaoxingUser) {
    html += '<div class="muted">绑定学习通后，会在这里汇总未交作业。</div>' +
      '<div class="btn-row" style="margin-top:8px"><button class="btn small" onclick="openSettings()">去绑定</button>' +
      '<button class="btn small ghost" onclick="switchTab(\'study\')">去学习页</button></div>';
  } else if (!Array.isArray(assignments)) {
    html += '<div class="empty" style="padding:6px 0">' +
      (st.loading ? '<span class="spinner" style="display:inline-block;vertical-align:middle;margin-right:6px"></span>正在同步学习通数据…' : '打开学习页同步后，这里会显示未交作业。') +
      '</div><div class="btn-row" style="justify-content:flex-start"><button class="btn small primary" onclick="switchTab(\'study\')">去学习页</button></div>';
  } else if (!assignmentPending.length) {
    html += '<div class="empty" style="padding:6px 0">目前没有未交作业。</div>';
  } else {
    const shown = assignmentPending.slice(0, 5);
    html += shown.map(function (a) {
      return '<div class="item"><div class="item-main"><div class="item-title">' + esc(a.title || '未命名作业') + '</div>' +
        '<div class="item-sub">' + esc(a.course || '') + (a.remain ? ' · ' + esc(a.remain) : '') + '</div></div>' +
        '<span class="status-chip ' + workStatusClass(a) + '">' + esc(workStatusText(a)) + '</span></div>';
    }).join('');
    if (assignmentPending.length > 5) {
      html += '<div class="btn-row" style="justify-content:flex-start;margin-top:8px">' +
        '<button class="btn link" style="padding:2px 0;font-size:12px" onclick="switchTab(\'study\')">查看全部 ' + assignmentPending.length + ' 项</button></div>';
    }
  }

  html += '<div class="hint" style="margin-top:8px">自定义事项可设置提醒时间，到点后由系统通知提醒一次；如果收不到提醒，请检查系统是否允许“东秦校园”发送通知。</div></div>';
  return html;
}

function campusNoticesCard() {
  const c = S.campus;
  const list = c.notices;
  let html = '<div class="card"><div class="section-head"><div class="section-title">竞赛通知</div>' +
    '<span class="pill gray">' + (Array.isArray(list) ? list.length + ' 条' : '未加载') + '</span></div>';

  if (c.noticeError) {
    html += '<div class="error-text" style="margin-bottom:6px">' + esc(c.noticeError) + '</div>';
  }
  if (c.noticeLoading && !Array.isArray(list)) {
    html += '<div class="empty"><span class="spinner" style="display:inline-block;vertical-align:middle;margin-right:6px"></span>正在获取通知…</div>';
  } else if (!Array.isArray(list)) {
    html += '<div class="empty">尚未加载通知。</div>' +
      '<div class="btn-row" style="justify-content:center"><button class="btn small" onclick="refreshCampus(true)">加载通知</button></div>';
  } else if (!list.length) {
    html += '<div class="empty">暂时没有竞赛相关通知。</div>';
  } else {
    const shown = c.showAllNotices ? list : list.slice(0, 8);
    html += shown.map(function (item) {
      return '<button class="notice-item" data-url="' + esc(item.url) + '" onclick="openExternal(this.dataset.url)">' +
        '<span class="notice-bullet">' + (item.source === '教务处' ? '教' : '创') + '</span>' +
        '<span style="flex:1;min-width:0"><span class="notice-title" style="display:block">' + esc(item.title) + '</span>' +
        '<span class="notice-meta">' + esc(item.source) + (item.date ? ' · ' + esc(item.date) : '') + '</span></span></button>';
    }).join('');
    if (list.length > 8) {
      html += '<div class="btn-row" style="justify-content:center;margin-top:8px">' +
        '<button class="btn link" onclick="toggleCampusNotices()">' +
        (c.showAllNotices ? '收起' : '展开全部 ' + list.length + ' 条') + '</button></div>';
    }
  }
  html += '<div class="hint" style="margin-top:8px">来源：学校教务处、大学生创新创业中心（创新创业协会）。点击条目在浏览器中打开。</div></div>';
  return html;
}

function toggleCampusNotices() {
  S.campus.showAllNotices = !S.campus.showAllNotices;
  render(true);
}

function buildingName(id) {
  const s = String(id || '');
  for (let i = 0; i < BUILDINGS.length; i++) if (BUILDINGS[i].id === s) return BUILDINGS[i].name;
  return '教学楼';
}

function normalizeFreePeriod(value) {
  let n = parseInt(value, 10);
  if (!isFinite(n) || n < 1) n = 1;
  if (n > 12) n = 11;
  return String(Math.floor((n - 1) / 2) * 2 + 1);
}

function freeBlockFor(value) {
  const n = parseInt(normalizeFreePeriod(value), 10);
  for (let i = 0; i < FREE_BLOCKS.length; i++) {
    if (FREE_BLOCKS[i].start === n) return FREE_BLOCKS[i];
  }
  return FREE_BLOCKS[0];
}

function campusFreeCard() {
  const c = S.campus;
  let html = '<div class="card"><div class="section-head"><div class="section-title">空闲教室</div>' +
    '<span class="pill gray">教务系统</span></div>';

  if (!S.config.eamsUser) {
    html += '<div class="muted">绑定教务系统后可以查询空闲教室。</div>' +
      '<div class="btn-row" style="margin-top:10px"><button class="btn small primary" onclick="openSettings()">去绑定教务</button></div></div>';
    return html;
  }

  let buildingOptions = '';
  BUILDINGS.forEach(function (b) {
    buildingOptions += '<option value="' + b.id + '"' +
      (String(c.freeBuilding) === b.id ? ' selected' : '') + '>' + esc(b.name) + '</option>';
  });
  let periodOptions = '';
  const selectedBlock = freeBlockFor(c.freePeriod);
  FREE_BLOCKS.forEach(function (block) {
    periodOptions += '<option value="' + block.start + '"' +
      (selectedBlock.start === block.start ? ' selected' : '') + '>第 ' +
      esc(block.label) + ' 节</option>';
  });

  html += '<div class="free-controls">' +
    '<div class="full"><input class="date-input" type="date" value="' + esc(c.freeDate || todayYMD()) +
    '" onchange="setFreeDate(this.value)"></div>' +
    '<select class="select" onchange="setFreeBuilding(this.value)">' + buildingOptions + '</select>' +
    '<select class="select" onchange="setFreePeriod(this.value)">' + periodOptions + '</select>' +
    '</div>';
  html += '<div class="btn-row"><button class="btn primary" ' +
    (c.loadingFree ? 'disabled ' : '') +
    'onclick="queryFreeRooms()">' + (c.loadingFree ? '查询中…' : '查询空教室') + '</button></div>';

  if (c.freeError) {
    html += '<div class="error-text" style="margin-top:10px">' + esc(c.freeError) + '</div>';
  }

  if (Array.isArray(c.freeRooms)) {
    const p = c.freeParams || { date: c.freeDate, building: c.freeBuilding, period: c.freePeriod };
    const resultBlock = freeBlockFor(p.period);
    html += '<div class="section-sub" style="margin-top:10px;font-weight:600">' +
      esc(p.date || '') + ' · ' + esc(buildingName(p.building)) + ' · 第' + esc(resultBlock.label) + '节 · ' +
      c.freeRooms.length + ' 间</div>';
    if (!c.freeRooms.length) {
      html += '<div class="empty">该时段没有空教室。</div>';
    } else {
      html += '<div class="free-list">';
      c.freeRooms.slice(0, 120).forEach(function (r) {
        const freeText = Array.isArray(r.blocks) && r.blocks.length ? r.blocks.join('、') : '';
        html += '<div class="free-row"><div><div class="free-room">' + esc(r.name) +
          (freeText ? '<span class="free-slots">空闲：' + esc(freeText) + '</span>' : '') + '</div>' +
          '<div class="free-meta">' + esc([r.type, r.capacity ? r.capacity + ' 座' : ''].filter(Boolean).join(' · ')) +
          '</div></div></div>';
      });
      html += '</div>';
    }
  }
  html += '<div class="hint" style="margin-top:8px">课节按两节一组选择。查询会核对当天全部六个时段，结果显示每个教室的空闲节次；数据来自教务系统，请耐心等待并避免连续查询。</div></div>';
  return html;
}

function formatCardBalance(balance) {
  const s = String(balance == null ? '' : balance).trim();
  if (!s) return '';
  if (/^[¥￥]/.test(s)) return s;
  if (/^-?\d+(?:,\d{3})*(?:\.\d+)?$/.test(s)) {
    const n = Number(s.replace(/,/g, ''));
    if (isFinite(n)) return '¥' + n.toFixed(2);
  }
  return s;
}

function clearCampusCard() {
  S.campus.card = null;
  S.campus.cardAt = 0;
  S.campus.cardUser = '';
  S.campus.cardError = '';
  S.campus.cardLoading = false;
}

function fetchCampusCardBalance() {
  const entry = api('eams', 'https://cardmobile.neuq.edu.cn/home/toHomePage', {
    headers: { 'Referer': 'https://cardmobile.neuq.edu.cn/' }
  });
  const finalUrl = String(entry.url || '');
  const om = finalUrl.match(/[?&]openid=([^&]+)/);
  if (!om) throw new Error('一卡通登录未完成，请稍后重试。');
  const openid = decodeURIComponent(om[1]);
  const um = finalUrl.match(/[?&]usertype=([^&]+)/);
  const usertype = um ? decodeURIComponent(um[1]) : '3';
  const apiUrl = 'https://cardmobile.neuq.edu.cn/home/openHomePageApp?openid=' +
    encodeURIComponent(openid) + '&usertype=' + encodeURIComponent(usertype);
  const res = api('eams', apiUrl, {
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
      'Accept': 'application/json',
      'session-type': 'uniapp',
      'isWechatApp': 'true',
      'orgid': '2',
      'Referer': 'https://cardmobile.neuq.edu.cn/'
    }
  });
  let outer;
  try {
    outer = JSON.parse(String(res.body || '').trim());
  } catch (e) {
    throw new Error('一卡通接口返回格式异常。');
  }
  if (!outer || outer.datajson == null) throw new Error('一卡通接口没有返回余额数据。');
  let inner;
  try {
    inner = JSON.parse(nativeCall('decodeCardData', String(outer.datajson)) || '');
  } catch (e) {
    throw new Error('一卡通余额读取失败，请稍后重试。');
  }
  if (!inner || !inner.success) throw new Error('一卡通余额读取失败，请稍后重试。');
  const info = (inner.data && inner.data.cardinfo) || {};
  const balance = info.cardbal == null ? '' : String(info.cardbal).trim();
  if (!balance) throw new Error('未读取到一卡通余额。');
  return { balance: balance, status: String(info.accstatusStr || '') };
}

async function refreshCampusCard(force) {
  const user = S.config.eamsUser || '';
  if (!user) {
    clearCampusCard();
    if (S.page === 'campus') render(true);
    return;
  }
  if (S.campus.cardUser && S.campus.cardUser !== user) clearCampusCard();
  if (S.campus.cardLoading) return;
  if (S.schedule.loading || S.study.loading) {
    if (force) setTimeout(function () { refreshCampusCard(true); }, 1200);
    return;
  }
  const fresh = S.campus.card && S.campus.cardUser === user && S.campus.cardAt &&
    (Date.now() - S.campus.cardAt < 5 * 60 * 1000);
  if (!force && fresh) return;
  S.campus.cardLoading = true;
  S.campus.cardError = '';
  if (S.page === 'campus') render(true);
  await pause(20);
  try {
    const data = fetchCampusCardBalance();
    S.campus.card = data;
    S.campus.cardAt = Date.now();
    S.campus.cardUser = user;
  } catch (e) {
    S.campus.cardError = e.message || '读取一卡通余额失败';
  } finally {
    S.campus.cardLoading = false;
    if (S.page === 'campus') render(true);
  }
}

function campusOneCard() {
  const c = S.campus;
  const user = S.config.eamsUser || '';
  let html = '<div class="card"><div class="section-head"><div class="section-title">一卡通</div>';
  if (!user) {
    html += '<span class="pill gray">未绑定</span></div>' +
      '<div class="muted">绑定教务（统一认证）后会自动读取校园卡余额。</div>' +
      '<div class="btn-row" style="margin-top:10px">' +
      '<button class="btn small primary" onclick="openSettings()">去绑定</button>' +
      '<button class="btn small ghost" onclick="openExternal(\'https://cardmobile.neuq.edu.cn/home/toHomePage\')">官方页面</button>' +
      '</div></div>';
    return html;
  }

  const hasData = !!(c.card && c.cardUser === user);
  const loading = !!c.cardLoading;
  const label = loading ? '读取中' : (c.cardError ? '读取失败' : (hasData ? '已同步' : '校园卡'));
  const cls = loading ? 'orange' : (c.cardError ? 'red' : (hasData ? 'green' : 'gray'));
  html += '<span class="pill ' + cls + '">' + label + '</span></div>';

  if (hasData) {
    html += '<div style="font-size:28px;font-weight:700;letter-spacing:-0.4px;margin:6px 0 2px">' +
      esc(formatCardBalance(c.card.balance)) + '</div>';
    const meta = [
      c.card.status ? '状态：' + c.card.status : '',
      c.cardAt ? timeAgo(c.cardAt) : ''
    ].filter(Boolean).join(' · ');
    if (meta) html += '<div class="item-sub">' + esc(meta) + '</div>';
  } else if (loading) {
    html += '<div class="empty"><span class="spinner" style="display:inline-block;vertical-align:middle;margin-right:6px"></span>正在读取一卡通余额…</div>';
  } else {
    html += '<div class="muted">使用学校统一认证自动读取校园卡余额。</div>';
  }
  if (c.cardError) {
    html += '<div class="error-text" style="margin-top:8px">' + esc(c.cardError) + '</div>';
  }
  html += '<div class="btn-row" style="margin-top:10px">' +
    '<button class="btn small primary" ' + (loading ? 'disabled ' : '') +
    'onclick="refreshCampusCard(true)">' + (loading ? '读取中…' : (hasData ? '刷新余额' : '读取余额')) + '</button>' +
    '<button class="btn small ghost" onclick="openExternal(\'https://cardmobile.neuq.edu.cn/home/toHomePage\')">官方页面</button>' +
    '</div>' +
    '<div class="hint" style="margin-top:8px">余额来自校园卡官方页面。流水、充值、挂失等请在“东秦校园卡”微信小程序或“智慧东秦”中操作。</div></div>';
  return html;
}

function campusNetworkCard() {
  const net = S.campus.network;
  let label = '未知';
  let cls = 'gray';
  let needsAuth = false;
  if (net) {
    if (!net.connected) { label = '未联网'; cls = 'red'; }
    else if (net.captive) { label = '需要认证'; cls = 'red'; needsAuth = true; }
    else if (net.type === 'wifi' && net.validated === false) { label = 'WLAN 受限'; cls = 'orange'; needsAuth = true; }
    else if (net.type === 'wifi') { label = 'WLAN'; cls = 'green'; }
    else if (net.type === 'mobile') { label = '移动网络'; cls = 'orange'; }
    else { label = '已联网'; cls = 'green'; }
  }
  return '<div class="card"><div class="section-head"><div class="section-title">校园网</div>' +
    '<span class="pill ' + cls + '">' + esc(label) + '</span></div>' +
    '<div class="muted">校园网 SSID：NEUQ。认证账号与学校统一身份认证一致（学号 + 统一身份认证密码）。</div>' +
    (needsAuth
      ? '<div class="sync-banner" style="background:#fff7ed;color:#b45309;margin-top:8px">当前网络可能需要登录认证。点“网络认证”会打开学校页面，通常会跳转到认证入口。</div>'
      : '') +
    '<div class="muted" style="margin-top:4px">如需查询网络账号或缴费，请打开学校网络自助服务平台。</div>' +
    '<div class="btn-row" style="margin-top:10px">' +
    '<button class="btn small primary" onclick="openExternal(\'http://www.neuq.edu.cn\')">网络认证</button>' +
    '<button class="btn small" onclick="openExternal(\'https://ipgate.neuq.edu.cn:8800/login\')">网络自助服务</button>' +
    '<button class="btn small ghost" onclick="openExternal(\'https://eone.neuq.edu.cn\')">一网通办</button></div></div>';
}

function parseNoticePage(html, baseUrl, source) {
  const doc = parseHtmlDoc(html);
  const out = [];
  const seen = {};
  const anchors = doc.querySelectorAll('a[href]');
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const href = String(a.getAttribute('href') || '').trim();
    if (!href || href.indexOf('/info/') === -1) continue;
    let title = cleanText(a.getAttribute('title') || a.textContent || '');
    if (!title || title.length < 4) continue;
    if (/^(更多|more)$/i.test(title)) continue;
    const url = absoluteUrl(href, baseUrl);
    if (!url || seen[url]) continue;

    let li = null;
    try { li = a.closest('li'); } catch (e) { li = null; }
    const context = li ? (li.textContent || '') : ((a.parentElement && a.parentElement.textContent) || '');
    let date = '';
    const dm = context.match(/20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}/);
    if (dm) date = dm[0].replace(/[/.]/g, '-');
    if (source === '教务处' && !date) continue;

    seen[url] = true;
    out.push({ title: title, url: url, date: date, source: source });
  }
  return out;
}

function fetchCampusNotices() {
  const sources = [
    { name: '教务处', url: 'https://jwc.neuq.edu.cn/index/tzgg.htm', filter: true },
    { name: '创新创业中心', url: 'https://cxcyzx.neuq.edu.cn/index/tzgg.htm', filter: false }
  ];
  let all = [];
  let ok = 0;
  const errors = [];
  sources.forEach(function (src) {
    try {
      const res = api('public', src.url);
      if (res.status >= 400) throw new Error('HTTP ' + res.status);
      let items = parseNoticePage(res.body || '', src.url, src.name);
      if (src.filter) {
        items = items.filter(function (it) { return COMP_RE.test(it.title); });
      }
      items.forEach(function (it) { it.source = src.name; });
      all = all.concat(items);
      ok++;
    } catch (e) {
      errors.push(src.name + '：' + (e.message || '失败'));
    }
  });
  if (!ok) throw new Error('通知获取失败（' + errors.join('；') + '）');

  const seen = {};
  all = all.filter(function (it) {
    if (!it.url || seen[it.url]) return false;
    seen[it.url] = true;
    return true;
  });
  all.sort(function (a, b) {
    return String(b.date || '').localeCompare(String(a.date || ''));
  });
  return all.slice(0, 40);
}

async function refreshCampus(force) {
  updateNetworkInfo();
  if (S.campus.noticeLoading) return;
  if (!force && !stale(S.campus.noticesAt, 30 * 60 * 1000)) {
    if (S.page === 'campus') render(true);
    return;
  }
  S.campus.noticeLoading = true;
  S.campus.noticeError = '';
  if (S.page === 'campus') render(true);
  await pause(20);
  try {
    const notices = fetchCampusNotices();
    S.campus.notices = notices;
    S.campus.noticesAt = Date.now();
    writeCampusCache();
  } catch (e) {
    S.campus.noticeError = e.message || '获取通知失败';
    if (!Array.isArray(S.campus.notices)) S.campus.notices = [];
  } finally {
    S.campus.noticeLoading = false;
    if (S.page === 'campus') render(true);
  }
}

function parseFreeRooms(html) {
  const doc = parseHtmlDoc(html);
  const rows = doc.querySelectorAll('table.gridtable tbody tr');
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const cells = [];
    const tds = rows[i].querySelectorAll('td');
    for (let j = 0; j < tds.length; j++) cells.push(cleanText(tds[j].textContent));
    if (cells.length < 6) continue;
    const name = cells[1];
    if (!name || name.indexOf('具体安排') !== -1) continue;
    out.push({
      name: name,
      building: cells[2],
      campus: cells[3],
      type: cells[4],
      capacity: cells[5]
    });
  }
  return out;
}

function setFreeDate(v) {
  S.campus.freeDate = v || todayYMD();
  writeCampusCache();
}

function setFreeBuilding(v) {
  S.campus.freeBuilding = v || '1';
  writeCampusCache();
}

function setFreePeriod(v) {
  S.campus.freePeriod = v || '1';
  writeCampusCache();
}

async function queryFreeRooms() {
  if (!S.config.eamsUser) {
    openSettings();
    return;
  }
  if (S.campus.loadingFree) return;
  const params = {
    date: S.campus.freeDate || todayYMD(),
    building: S.campus.freeBuilding || '1',
    period: normalizeFreePeriod(S.campus.freePeriod || '1')
  };
  const selectedBlock = freeBlockFor(params.period);
  S.campus.loadingFree = true;
  S.campus.freeError = '';
  S.campus.freeStep = '';
  if (S.page === 'campus') render(true);
  await pause(30);
  try {
    const allRooms = {};
    const order = [];
    for (let i = 0; i < FREE_BLOCKS.length; i++) {
      const block = FREE_BLOCKS[i];
      S.campus.freeStep = '正在查询第 ' + block.label + ' 节（' + (i + 1) + '/' + FREE_BLOCKS.length + '）…';
      if (S.page === 'campus') render(true);
      // 教务对连续查询很敏感；每两节一段时间隔一下，避免被判定为过快点击。
      await pause(1200);
      const body = {
        'classroom.type.id': '',
        'classroom.campus.id': '',
        'classroom.building.id': params.building,
        'seats': '',
        'classroom.name': '',
        'cycleTime.cycleCount': '1',
        'cycleTime.cycleType': '1',
        'cycleTime.dateBegin': params.date,
        'cycleTime.dateEnd': params.date,
        'roomApplyTimeType': '0',
        'timeBegin': String(block.start),
        'timeEnd': String(block.end),
        'pageNo': '1',
        'pageSize': '1000'
      };
      const res = api('eams', EAMS_BASE + '/classroom/apply/free!search.action', {
        method: 'POST',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          'Referer': EAMS_BASE + '/classroom/apply/free.action'
        },
        body: body
      });
      if (res.status >= 400) throw new Error('查询失败（HTTP ' + res.status + '）');
      const rows = parseFreeRooms(res.body || '');
      rows.forEach(function (r, index) {
        const key = String(r.name || '') + '|' + String(r.building || '');
        let room = allRooms[key];
        if (!room) {
          room = {
            name: r.name,
            building: r.building,
            campus: r.campus,
            type: r.type,
            capacity: r.capacity,
            blocks: [],
            _order: null
          };
          allRooms[key] = room;
          order.push(key);
        }
        if (block.start === selectedBlock.start && room._order === null) room._order = index;
        if (room.blocks.indexOf(block.label) === -1) room.blocks.push(block.label);
      });
    }
    const list = [];
    order.forEach(function (key) {
      const room = allRooms[key];
      if (room.blocks.indexOf(selectedBlock.label) !== -1) list.push(room);
    });
    list.sort(function (a, b) {
      const ao = a._order === null ? 99999 : a._order;
      const bo = b._order === null ? 99999 : b._order;
      if (ao !== bo) return ao - bo;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
    S.campus.freeRooms = list.map(function (room) {
      return {
        name: room.name,
        building: room.building,
        campus: room.campus,
        type: room.type,
        capacity: room.capacity,
        blocks: room.blocks
      };
    });
    S.campus.freeParams = {
      date: params.date,
      building: params.building,
      period: String(selectedBlock.start),
      label: selectedBlock.label,
      version: 2
    };
    S.campus.freeAt = Date.now();
    writeCampusCache();
  } catch (e) {
    S.campus.freeError = e.message || '查询失败';
  } finally {
    S.campus.loadingFree = false;
    S.campus.freeStep = '';
    if (S.page === 'campus') render(true);
  }
}

/* =========================================================================
 * 设置与登录
 * ========================================================================= */

function openSettings() {
  refreshConfigSafe();
  const c = S.config;
  const eamsStatus = c.eamsUser
    ? ('已绑定 ' + c.eamsUser + (c.eamsSession ? ' · 登录态可用' : (c.eamsPassSaved ? ' · 密码已保存' : '')))
    : '未绑定';
  const cxStatus = c.chaoxingUser
    ? ('已绑定 ' + c.chaoxingUser + (c.chaoxingSession ? ' · 登录态可用' : (c.chaoxingPassSaved ? ' · 密码已保存' : '')))
    : '未绑定';

  const html = '<div class="sheet wide"><div class="sheet-handle"></div>' +
    '<div class="sheet-head"><div class="sheet-title">账号与设置</div>' +
    '<button class="icon-btn" onclick="closeOverlay()" aria-label="关闭">×</button></div>' +
    '<div class="sheet-body">' +

    '<div class="account-box">' +
    '<div class="account-title"><span>教务系统</span>' +
    '<span class="account-status ' + (c.eamsUser ? 'on' : 'off') + '">' + esc(eamsStatus) + '</span></div>' +
    '<div class="field"><label>学号</label>' +
    '<input id="set-eams-user" type="text" value="' + esc(c.eamsUser || '') +
    '" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="学号"></div>' +
    '<div class="field"><label>统一身份认证密码</label>' +
    '<input id="set-eams-pass" type="password" autocomplete="off" placeholder="学校统一身份认证密码"></div>' +
    '<div class="form-status" id="msg-eams"></div>' +
    '<div class="btn-row"><button class="btn primary" id="btn-login-eams" onclick="loginEamsFromSettings()">登录并同步</button>' +
    (c.eamsUser ? '<button class="btn danger small" onclick="logoutAccount(\'eams\')">退出教务</button>' : '') +
    '</div>' +
    '<div class="field-note">教务系统通过学校统一身份认证登录。初始密码通常为身份证后 6 位（有字母请大写）。密码保存在本机，优先使用 Android Keystore 加密，用于登录态过期后自动重登。</div>' +
    '</div>' +

    '<div class="account-box">' +
    '<div class="account-title"><span>学习通</span>' +
    '<span class="account-status ' + (c.chaoxingUser ? 'on' : 'off') + '">' + esc(cxStatus) + '</span></div>' +
    '<div class="field"><label>学习通绑定手机号</label>' +
    '<input id="set-cx-user" type="tel" inputmode="tel" value="' + esc(c.chaoxingUser || '') +
    '" autocomplete="off" placeholder="手机号"></div>' +
    '<div class="field"><label>学习通密码</label>' +
    '<input id="set-cx-pass" type="password" autocomplete="off" placeholder="学习通密码"></div>' +
    '<div class="form-status" id="msg-cx"></div>' +
    '<div class="btn-row"><button class="btn primary" id="btn-login-cx" onclick="loginCxFromSettings()">登录并同步</button>' +
    (c.chaoxingUser ? '<button class="btn danger small" onclick="logoutAccount(\'chaoxing\')">退出学习通</button>' : '') +
    '</div>' +
    '<div class="field-note">使用学习通绑定的手机号和密码。部分账号可能触发图形验证码或两步验证，遇到时请稍后重试。</div>' +
    '</div>' +

    '<div class="card" style="box-shadow:none;border:1px solid var(--line);padding:12px;margin-bottom:12px">' +
    '<div class="section-title" style="font-size:13px;margin-bottom:6px">官方入口</div>' +
    '<div class="link-list">' +
    '<button class="link-item" onclick="openExternal(\'https://jwxt.neuq.edu.cn/eams\')"><span>教务管理系统</span><span>›</span></button>' +
    '<button class="link-item" onclick="openExternal(\'https://i.chaoxing.com\')"><span>学习通</span><span>›</span></button>' +
    '<button class="link-item" onclick="openExternal(\'https://eone.neuq.edu.cn\')"><span>一网通办</span><span>›</span></button>' +
    '<button class="link-item" onclick="openExternal(\'https://ipgate.neuq.edu.cn:8800/login\')"><span>网络自助服务</span><span>›</span></button>' +
    '</div></div>' +

    '<div class="settings-footer">东秦校园 ' + APP_VERSION + ' · 东北大学秦皇岛分校<br>' +
    '数据来源：教务系统、学习通、学校官网。密码只保存在本机。</div>' +
    '</div></div>';

  showOverlay(html);
}

function setMsg(id, text, ok) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text || '';
  el.className = 'form-status' + (ok ? ' ok' : '');
}

async function loginEamsFromSettings() {
  const uEl = document.getElementById('set-eams-user');
  const pEl = document.getElementById('set-eams-pass');
  const btn = document.getElementById('btn-login-eams');
  if (!uEl || !pEl || !btn) return;
  const u = cleanText(uEl.value);
  const p = pEl.value || '';
  if (!u || !p) {
    setMsg('msg-eams', '请输入学号和密码');
    return;
  }
  btn.disabled = true;
  btn.textContent = '登录中…';
  setMsg('msg-eams', '');
  await pause(40);
  let res;
  try {
    res = JSON.parse(nativeCall('loginEams', u, p));
  } catch (e) {
    res = { ok: false, message: e.message || '登录失败' };
  }
  btn.disabled = false;
  btn.textContent = '登录并同步';
  if (!res.ok) {
    setMsg('msg-eams', res.message || '登录失败');
    return;
  }
  const oldUser = S.config.eamsUser || '';
  refreshConfigSafe();
  const changed = oldUser !== (S.config.eamsUser || '');
  closeOverlay();
  if (changed) {
    resetScheduleState();
    resetStudyState();
    clearCampusCard();
  }
  showToast('教务系统登录成功');
  S.page = 'schedule';
  render(false);
  refreshSchedule(true);
}

async function loginCxFromSettings() {
  const uEl = document.getElementById('set-cx-user');
  const pEl = document.getElementById('set-cx-pass');
  const btn = document.getElementById('btn-login-cx');
  if (!uEl || !pEl || !btn) return;
  const u = cleanText(uEl.value);
  const p = pEl.value || '';
  if (!u || !p) {
    setMsg('msg-cx', '请输入学习通手机号和密码');
    return;
  }
  btn.disabled = true;
  btn.textContent = '登录中…';
  setMsg('msg-cx', '');
  await pause(40);
  let res;
  try {
    res = JSON.parse(nativeCall('loginChaoxing', u, p));
  } catch (e) {
    res = { ok: false, message: e.message || '登录失败' };
  }
  btn.disabled = false;
  btn.textContent = '登录并同步';
  if (!res.ok) {
    setMsg('msg-cx', res.message || '登录失败');
    return;
  }
  const oldUser = S.config.chaoxingUser || '';
  refreshConfigSafe();
  const changed = oldUser !== (S.config.chaoxingUser || '');
  closeOverlay();
  if (changed) resetStudyState();
  showToast('学习通登录成功');
  S.page = 'study';
  render(false);
  refreshStudy(true);
}

function logoutAccount(system) {
  const label = system === 'eams' ? '教务系统' : '学习通';
  if (!window.confirm('退出' + label + '后需要重新输入账号密码，相关缓存会被清除。确定退出吗？')) return;
  try {
    nativeCall('logout', system);
  } catch (e) {
    showToast(e.message || '退出失败');
    return;
  }
  refreshConfigSafe();
  if (system === 'eams') {
    resetScheduleState();
    resetStudyState();
    clearCampusCard();
  } else {
    resetStudyState();
  }
  closeOverlay();
  showToast(label + '已退出');
  render(true);
}

/* =========================================================================
 * 启动
 * ========================================================================= */

function boot() {
  loadAllCaches();
  const o = document.getElementById('overlay');
  if (o) {
    o.addEventListener('click', function (e) {
      if (e.target === o) closeOverlay();
    });
  }
  S.page = 'schedule';
  render(false);
  maybeAutoSync(false);

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      maybeAutoSync(false);
      if (S.page === 'campus') render(true);
    }
  });
  setInterval(function () {
    if (!document.hidden) {
      maybeAutoSync(false);
      if (S.page === 'campus') {
        const before = S.campus.notifyGranted;
        readNotificationPermission();
        if (before !== S.campus.notifyGranted) render(true);
      }
    }
  }, 60000);
}

document.addEventListener('DOMContentLoaded', boot);
