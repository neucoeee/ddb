/* =========================================================
   도트라이프 - script.js
   -----------------------------------------------------------
   구성:
   1. 상수 / 설정값        -> 나중에 콘텐츠 추가 시 이 영역만 확장하면 됨
   2. 상태(state) 정의 & 로컬 저장
   3. 저장코드 인코딩/디코딩 (base64 JSON)
   4. 픽셀 캐릭터 캔버스 렌더러
   5. 화면 전환 / UI 바인딩
   6. 게임 액션 로직 (밥주기, 놀아주기 등)
   7. 초기 부팅
========================================================= */

/* =====================================================
   1. 상수 / 설정값
   ---------------------------------------------------
   새로운 아이템, 이벤트, 액션을 추가하고 싶다면
   이 섹션의 객체들을 확장하세요.
===================================================== */
const STORAGE_KEY = 'dotlife_save_v1';
const SAVE_CODE_PREFIX = 'DOTLIFE1:';

// 액션별 스탯 변화량 & 비용 (추후 조정/추가 용이하도록 분리)
const ACTIONS = {
  feed:  { label: '밥주기',   hunger: +30, mood: +5,  energy: 0,   clean: -5,  cost: 0,   cooldown: false },
  play:  { label: '놀아주기', hunger: -8,  mood: +25, energy: -15, clean: -10, cost: 0,   cooldown: false },
  sleep: { label: '재우기',   hunger: -5,  mood: +5,  energy: +40, clean: 0,   cost: 0,   cooldown: false },
  wash:  { label: '씻기기',   hunger: 0,   mood: +5,  energy: -5,  clean: +40, cost: 0,   cooldown: false },
  work:  { label: '알바하기', hunger: -15, mood: -10, energy: -20, clean: -5,  cost: 0,   cooldown: false, goldGain: 25 },
};

const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

// 랜덤 대사 (나중에 시즌/이벤트 문구 추가 가능)
const IDLE_LINES = [
  '오늘 기분이 좋아요!', '심심해요...', '배고파요~', '졸려요 zzz',
  '같이 놀아요!', '오늘 날씨 좋다~', '뭐하고 놀까?', '음... 심심하다',
];

/* =====================================================
   2. 상태(state) 정의 & 로컬 저장
===================================================== */
let state = null;

function createDefaultState({ name, gender, birthMonth, birthDay }) {
  return {
    version: 1,
    profile: {
      name: name || '플레이어',
      gender: gender,               // 'male' | 'female'
      birthMonth: birthMonth,
      birthDay: birthDay,
    },
    stats: {
      hunger: 90,
      mood: 90,
      energy: 90,
      clean: 90,
    },
    progress: {
      level: 1,
      exp: 0,
      gold: 100,
      day: 1,          // 게임 내 진행 일수 (연차 계산에 사용)
      year: 1,
      month: 1,
      dayOfMonth: 1,
      weekdayIndex: 0, // 0=월요일
    },
    inventory: [],       // 추후 아이템 시스템 확장 지점
    log: [],
    createdAt: Date.now(),
    lastSavedAt: Date.now(),
  };
}

function saveToLocalStorage() {
  state.lastSavedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadFromLocalStorage() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

/* =====================================================
   3. 저장코드 인코딩 / 디코딩
   ---------------------------------------------------
   JSON -> UTF-8 안전 base64 문자열로 인코딩하여
   사용자가 복사/붙여넣기 할 수 있는 텍스트 코드로 변환.
===================================================== */
function encodeSaveCode(dataObj) {
  const json = JSON.stringify(dataObj);
  const b64 = btoa(unescape(encodeURIComponent(json)));
  // 가독성을 위해 4자리씩 하이픈으로 구분
  const chunked = b64.match(/.{1,4}/g).join('-');
  return SAVE_CODE_PREFIX + chunked;
}

function decodeSaveCode(code) {
  if (!code) return null;
  const trimmed = code.trim();
  if (!trimmed.startsWith(SAVE_CODE_PREFIX)) return null;
  const b64 = trimmed.slice(SAVE_CODE_PREFIX.length).replace(/-/g, '');
  try {
    const json = decodeURIComponent(escape(atob(b64)));
    const obj = JSON.parse(json);
    if (!obj || !obj.profile || !obj.stats || !obj.progress) return null;
    return obj;
  } catch (e) {
    return null;
  }
}

/* =====================================================
   4. 픽셀 캐릭터 캔버스 렌더러
   ---------------------------------------------------
   16x16 그리드를 8배 확대하여 128x128 캔버스에 그림.
   성별 + 기분/청결 상태에 따라 살짝 다른 표정/색을 그림.
   나중에 의상/헤어 아이템을 추가하려면 drawCharacter 내부에
   레이어를 더 추가하면 됨.
===================================================== */
const canvas = document.getElementById('char-canvas');
const ctx = canvas.getContext('2d');
const PIXEL = 8; // 확대 배율 (16 * 8 = 128)

function px(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x * PIXEL, y * PIXEL, w * PIXEL, h * PIXEL);
}

function drawCharacter() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;

  const gender = state.profile.gender;
  const mood = state.stats.mood;
  const clean = state.stats.clean;
  const energy = state.stats.energy;

  const skin = '#ffd9b3';
  const skinShade = '#e8b98a';
  const hairColor = gender === 'female' ? '#4a3a2a' : '#2c2320';
  const outfit = gender === 'female' ? '#e8749b' : '#4fa3d6';
  const outfitShade = gender === 'female' ? '#c95a80' : '#3a82ad';

  // ---- 몸통 (옷) ----
  px(5, 9, 6, 5, outfit);
  px(5, 13, 6, 1, outfitShade);
  px(4, 10, 1, 3, outfit);
  px(11, 10, 1, 3, outfit);

  // ---- 다리 ----
  px(5, 14, 2, 2, '#3a3450');
  px(9, 14, 2, 2, '#3a3450');

  // ---- 목 ----
  px(6, 8, 4, 1, skinShade);

  // ---- 얼굴 (바닥) ----
  px(4, 3, 8, 5, skin);
  px(4, 7, 8, 1, skinShade);

  // ---- 머리카락 ----
  if (gender === 'female') {
    px(3, 1, 10, 3, hairColor);
    px(3, 4, 2, 5, hairColor);   // 옆머리 길게
    px(11, 4, 2, 5, hairColor);
    px(4, 2, 8, 1, '#5c4a35');   // 하이라이트
  } else {
    px(3, 1, 10, 2, hairColor);
    px(3, 3, 1, 1, hairColor);
    px(12, 3, 1, 1, hairColor);
  }

  // ---- 눈 (기분에 따라 변화) ----
  if (mood < 25) {
    // 우는 눈 (X 형태 느낌으로 처진 눈)
    px(6, 5, 1, 1, '#3a2a2a');
    px(9, 5, 1, 1, '#3a2a2a');
    px(6, 6, 1, 1, '#6ec6f0'); // 눈물
    px(9, 6, 1, 1, '#6ec6f0');
  } else if (energy < 20) {
    // 졸린 눈 (감은 눈, 가로줄)
    px(6, 5, 2, 1, '#3a2a2a');
    px(9, 5, 2, 1, '#3a2a2a');
  } else if (mood > 75) {
    // 웃는 눈 (^ ^)
    px(6, 5, 1, 1, '#2a1f1f');
    px(6, 4, 1, 1, '#2a1f1f');
    px(9, 5, 1, 1, '#2a1f1f');
    px(9, 4, 1, 1, '#2a1f1f');
  } else {
    // 기본 눈
    px(6, 5, 1, 2, '#2a1f1f');
    px(9, 5, 1, 2, '#2a1f1f');
  }

  // ---- 입 ----
  if (mood < 25) {
    px(6, 7, 4, 1, '#a85050'); // 찡그림 표시용 단순 선
  } else if (mood > 75) {
    px(6, 7, 1, 1, '#c96a5a');
    px(7, 7, 2, 1, '#c96a5a');
    px(9, 7, 1, 1, '#c96a5a');
  } else {
    px(7, 7, 2, 1, '#c96a5a');
  }

  // ---- 청결 낮음: 먼지 이펙트 ----
  if (clean < 25) {
    ctx.fillStyle = 'rgba(120,100,60,0.55)';
    ctx.fillRect(2 * PIXEL, 10 * PIXEL, 1 * PIXEL, 1 * PIXEL);
    ctx.fillRect(13 * PIXEL, 9 * PIXEL, 1 * PIXEL, 1 * PIXEL);
    ctx.fillRect(3 * PIXEL, 12 * PIXEL, 1 * PIXEL, 1 * PIXEL);
  }

  // ---- 팔 ----
  px(3, 10, 1, 2, skin);
  px(12, 10, 1, 2, skin);
}

/* =====================================================
   5. 화면 전환 / UI 바인딩
===================================================== */
const screens = {
  setup: document.getElementById('screen-setup'),
  game: document.getElementById('screen-game'),
};

function showScreen(name) {
  Object.values(screens).forEach(s => s.classList.remove('active'));
  screens[name].classList.add('active');
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.add('hidden'), 1800);
}

function showSpeech(msg) {
  const bubble = document.getElementById('speech-bubble');
  bubble.textContent = msg;
  bubble.classList.remove('hidden');
  clearTimeout(showSpeech._t);
  showSpeech._t = setTimeout(() => bubble.classList.add('hidden'), 2200);
}

function addLog(msg, isEvent = false) {
  state.log.push({ msg, isEvent, t: Date.now() });
  if (state.log.length > 40) state.log = state.log.slice(-40);
  renderLog();
}

function renderLog() {
  const list = document.getElementById('log-list');
  list.innerHTML = '';
  const recent = state.log.slice(-20);
  for (const entry of recent) {
    const div = document.createElement('div');
    div.className = 'log-entry' + (entry.isEvent ? ' event' : '');
    div.textContent = entry.msg;
    list.appendChild(div);
  }
}

/* ---------- 셋업 화면 로직 ---------- */
let setupData = { name: '', gender: null, birthMonth: null, birthDay: null };

function initSetupScreen() {
  const monthSelect = document.getElementById('input-month');
  const daySelect = document.getElementById('input-day');

  for (let m = 1; m <= 12; m++) {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = m;
    monthSelect.appendChild(opt);
  }
  function fillDays(month) {
    daySelect.innerHTML = '';
    const daysInMonth = [31,29,31,30,31,30,31,31,30,31,30,31][month - 1];
    for (let d = 1; d <= daysInMonth; d++) {
      const opt = document.createElement('option');
      opt.value = d;
      opt.textContent = d;
      daySelect.appendChild(opt);
    }
  }
  fillDays(1);
  monthSelect.addEventListener('change', () => {
    fillDays(parseInt(monthSelect.value, 10));
    setupData.birthMonth = parseInt(monthSelect.value, 10);
    setupData.birthDay = parseInt(daySelect.value, 10);
    validateSetup();
  });
  daySelect.addEventListener('change', () => {
    setupData.birthDay = parseInt(daySelect.value, 10);
    validateSetup();
  });
  setupData.birthMonth = 1;
  setupData.birthDay = 1;

  document.getElementById('input-name').addEventListener('input', (e) => {
    setupData.name = e.target.value.trim();
    validateSetup();
  });

  document.querySelectorAll('.choice-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.choice-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      setupData.gender = btn.dataset.gender;
      validateSetup();
    });
  });

  document.getElementById('btn-start-game').addEventListener('click', () => {
    state = createDefaultState({
      name: setupData.name || '플레이어',
      gender: setupData.gender,
      birthMonth: setupData.birthMonth,
      birthDay: setupData.birthDay,
    });
    addLog(`${state.profile.name}(이)가 새로운 하루를 시작합니다!`, true);
    saveToLocalStorage();
    enterGame();
  });

  document.getElementById('btn-open-load').addEventListener('click', () => {
    openModal('modal-load');
  });
}

function validateSetup() {
  const ok = setupData.name.length > 0 && setupData.gender && setupData.birthMonth && setupData.birthDay;
  document.getElementById('btn-start-game').disabled = !ok;
}

/* ---------- 모달 공통 ---------- */
function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}
function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}
document.querySelectorAll('.modal-close').forEach(btn => {
  btn.addEventListener('click', (e) => {
    e.target.closest('.modal-overlay').classList.add('hidden');
  });
});

/* =====================================================
   6. 게임 액션 로직
===================================================== */
function clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, v));
}

function applyAction(actionKey) {
  const action = ACTIONS[actionKey];
  if (!action) return;

  if (action.cost && state.progress.gold < action.cost) {
    showToast('골드가 부족해요!');
    return;
  }

  state.stats.hunger = clamp(state.stats.hunger + action.hunger);
  state.stats.mood   = clamp(state.stats.mood + action.mood);
  state.stats.energy = clamp(state.stats.energy + action.energy);
  state.stats.clean  = clamp(state.stats.clean + action.clean);

  if (action.cost) state.progress.gold -= action.cost;
  if (action.goldGain) {
    state.progress.gold += action.goldGain;
    showToast(`+${action.goldGain}G 획득!`);
  }

  addExp(10);
  addLog(`${action.label}을(를) 했어요.`);
  showSpeech(pick(IDLE_LINES));
  saveToLocalStorage();
  renderAll();
}

function addExp(amount) {
  state.progress.exp += amount;
  const needed = state.progress.level * 50;
  if (state.progress.exp >= needed) {
    state.progress.exp -= needed;
    state.progress.level += 1;
    addLog(`레벨 업! Lv.${state.progress.level}이 되었어요.`, true);
    showToast(`레벨 업! Lv.${state.progress.level}`);
  }
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function goToNextDay() {
  // 자연 감소
  state.stats.hunger = clamp(state.stats.hunger - 15);
  state.stats.mood   = clamp(state.stats.mood - 10);
  state.stats.energy = clamp(state.stats.energy - 10);
  state.stats.clean  = clamp(state.stats.clean - 15);

  state.progress.day += 1;
  state.progress.dayOfMonth += 1;
  state.progress.weekdayIndex = (state.progress.weekdayIndex + 1) % 7;

  const daysInMonth = [31,29,31,30,31,30,31,31,30,31,30,31][state.progress.month - 1];
  if (state.progress.dayOfMonth > daysInMonth) {
    state.progress.dayOfMonth = 1;
    state.progress.month += 1;
    if (state.progress.month > 12) {
      state.progress.month = 1;
      state.progress.year += 1;
      addLog(`${state.progress.year}년차가 시작되었어요!`, true);
    }
  }

  // 생일 체크
  if (state.progress.month === state.profile.birthMonth && state.progress.dayOfMonth === state.profile.birthDay) {
    addLog('🎉 생일 축하해요!', true);
    showToast('🎂 생일 축하합니다!');
    state.progress.gold += 50;
    state.stats.mood = 100;
  }

  // 스탯 위험 경고
  if (state.stats.hunger < 20) addLog('배가 많이 고파요...');
  if (state.stats.energy < 20) addLog('너무 졸려요...');
  if (state.stats.clean < 20) addLog('몸이 더러워요...');
  if (state.stats.mood < 20) addLog('기분이 안 좋아요...');

  addLog(`${state.progress.year}년 ${state.progress.month}월 ${state.progress.dayOfMonth}일이 되었어요.`);
  saveToLocalStorage();
  renderAll();
}

/* =====================================================
   7. 렌더링 (게임 화면 갱신)
===================================================== */
function renderAll() {
  document.getElementById('hud-name').textContent = state.profile.name;
  const age = state.progress.year; // 진행 연차 = 나이 증가 방식(단순화)
  document.getElementById('hud-age').textContent = `${age}세`;
  document.getElementById('hud-date').textContent =
    `${state.progress.year}년차 ${state.progress.month}월 ${state.progress.dayOfMonth}일`;
  document.getElementById('hud-weekday').textContent = `(${WEEKDAYS[state.progress.weekdayIndex]})`;

  document.getElementById('bar-hunger').style.width = state.stats.hunger + '%';
  document.getElementById('bar-mood').style.width = state.stats.mood + '%';
  document.getElementById('bar-energy').style.width = state.stats.energy + '%';
  document.getElementById('bar-clean').style.width = state.stats.clean + '%';

  document.getElementById('val-hunger').textContent = state.stats.hunger;
  document.getElementById('val-mood').textContent = state.stats.mood;
  document.getElementById('val-energy').textContent = state.stats.energy;
  document.getElementById('val-clean').textContent = state.stats.clean;

  document.getElementById('hud-gold').textContent = state.progress.gold;
  document.getElementById('hud-level').textContent = state.progress.level;

  drawCharacter();
  renderLog();
}

function enterGame() {
  showScreen('game');
  renderAll();
}

/* =====================================================
   액션 버튼 / 상단 메뉴 바인딩
===================================================== */
document.querySelectorAll('.action-btn').forEach(btn => {
  btn.addEventListener('click', () => applyAction(btn.dataset.action));
});

document.getElementById('btn-next-day').addEventListener('click', goToNextDay);

document.getElementById('btn-menu-save').addEventListener('click', () => {
  const code = encodeSaveCode(state);
  document.getElementById('save-code-output').value = code;
  openModal('modal-save');
});

document.getElementById('btn-copy-code').addEventListener('click', () => {
  const textarea = document.getElementById('save-code-output');
  textarea.select();
  navigator.clipboard.writeText(textarea.value).then(() => {
    showToast('코드가 복사되었어요!');
  }).catch(() => {
    document.execCommand('copy');
    showToast('코드가 복사되었어요!');
  });
});

document.getElementById('btn-menu-settings').addEventListener('click', () => {
  document.getElementById('info-content').innerHTML = `
    <b>이름</b> ${state.profile.name}<br>
    <b>성별</b> ${state.profile.gender === 'male' ? '남자' : '여자'}<br>
    <b>생일</b> ${state.profile.birthMonth}월 ${state.profile.birthDay}일<br>
    <b>시작일</b> ${new Date(state.createdAt).toLocaleDateString('ko-KR')}<br>
    <b>마지막 저장</b> ${new Date(state.lastSavedAt).toLocaleString('ko-KR')}
  `;
  openModal('modal-info');
});

document.getElementById('btn-reset-game').addEventListener('click', () => {
  if (confirm('정말 처음부터 다시 시작할까요? 현재 진행 상황은 사라집니다. (저장코드로 백업을 권장해요)')) {
    localStorage.removeItem(STORAGE_KEY);
    location.reload();
  }
});

/* ---------- 저장코드 불러오기 ---------- */
document.getElementById('btn-confirm-load').addEventListener('click', () => {
  const input = document.getElementById('load-code-input').value;
  const decoded = decodeSaveCode(input);
  const errorEl = document.getElementById('load-error');
  if (!decoded) {
    errorEl.classList.remove('hidden');
    return;
  }
  errorEl.classList.add('hidden');
  state = decoded;
  saveToLocalStorage();
  closeModal('modal-load');
  showToast('불러오기 완료!');
  enterGame();
});

/* =====================================================
   자동 대사 (주기적으로 랜덤 스피치 버블 표시)
===================================================== */
setInterval(() => {
  if (screens.game.classList.contains('active') && Math.random() < 0.4) {
    showSpeech(pick(IDLE_LINES));
  }
}, 9000);

/* =====================================================
   초기 부팅
===================================================== */
function boot() {
  initSetupScreen();
  const saved = loadFromLocalStorage();
  if (saved && saved.profile && saved.stats) {
    state = saved;
    enterGame();
  } else {
    showScreen('setup');
  }
}

boot();
