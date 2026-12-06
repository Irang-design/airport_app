const helperToken = new URLSearchParams(window.location.search).get('k');
const helperUrl = helperToken && `/api/helpers/${encodeURIComponent(helperToken)}`;
const heading = document.querySelector('#helper-heading');
const dashboard = document.querySelector('#helper-dashboard');
const helperStatus = document.querySelector('#helper-status');
const requestsContainer = document.querySelector('#helper-requests');
const requestsSection = requestsContainer.closest('section');
const stepsContainer = document.querySelector('#helper-steps');
const trackFlight = document.querySelector('#track-flight');
const currentCardContainer = document.querySelector('#helper-current-card');
const helperJourneyList = document.querySelector('#helper-journey-list');
const enableNotifications = document.querySelector('#enable-helper-notifications');
const pageTitle = document.title;
const sentReplies = new Map();
let currentRequests = [];
let replyOptions = [];
let requestsKey;
let stepsKey;
let currentCardKey;
let journeyKey;
let refreshing = false;
let poll;
let nextFlightRefresh = 0;
let knownRequestIds;
let notificationRegistration;
let audioContext;
let notificationClientId;
let notificationInitialized = false;
const notificationPromptKey = 'airport-helper-notification-prompted';

function prepareAlertSound() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    audioContext ??= new Audio();
    if (audioContext.state === 'suspended') void audioContext.resume().catch(() => {});
  } catch {
    // The alert stays visible even if the browser blocks sound.
  }
}

function playAlertSound() {
  if (audioContext?.state !== 'running') return;
  const oscillator = audioContext.createOscillator();
  const volume = audioContext.createGain();
  const start = audioContext.currentTime;
  oscillator.frequency.value = 740;
  volume.gain.setValueAtTime(0.09, start);
  volume.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
  oscillator.connect(volume);
  volume.connect(audioContext.destination);
  oscillator.start(start);
  oscillator.stop(start + 0.25);
}

function initializeNotifications() {
  if (notificationInitialized || !window.Notification) return;
  notificationInitialized = true;
  if (navigator.serviceWorker) {
    notificationRegistration = navigator.serviceWorker.register('/helper-notifications.js?v=10i', { scope: '/helper.html' })
      .then(() => navigator.serviceWorker.ready).catch(() => null);
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'HELPER_CLIENT_ID') notificationClientId = event.data.clientId;
    });
    void notificationRegistration.then((registration) => registration?.active?.postMessage('HELPER_CLIENT_ID'));
  }
  if (window.Notification.permission === 'granted') {
    document.addEventListener('pointerdown', prepareAlertSound, { once: true });
    document.addEventListener('keydown', prepareAlertSound, { once: true });
  }
  if (window.Notification.permission !== 'default') return;
  try {
    if (window.localStorage.getItem(notificationPromptKey)) return;
  } catch {
    // The browser may limit storage in private mode.
  }
  enableNotifications.hidden = false;
  enableNotifications.addEventListener('click', async () => {
    enableNotifications.hidden = true;
    prepareAlertSound();
    try { window.localStorage.setItem(notificationPromptKey, '1'); } catch {}
    try { await window.Notification.requestPermission(); } catch {}
  }, { once: true });
}

async function alertNewRequests(requests) {
  const isPending = (request) => !request.processed && !request.replyCode && !sentReplies.has(request.id);
  const fresh = knownRequestIds ? requests.filter((request) => !knownRequestIds.has(request.id) && isPending(request)) : [];
  knownRequestIds ??= new Set();
  for (const { id } of requests) knownRequestIds.add(id);
  if (!fresh.length || window.Notification?.permission !== 'granted') return;

  playAlertSound();
  const title = '🔴 도움 요청';
  const body = fresh.length === 1
    ? `${fresh[0].stepNumber}단계(${fresh[0].stepTitle})에서 도움을 요청했어요.`
    : `새 도움 요청이 ${fresh.length}개 왔어요.`;
  const options = { body, tag: `airport-help-${fresh[0].id}`, data: { clientId: notificationClientId } };
  try {
    const registration = await notificationRegistration;
    if (registration) await registration.showNotification(title, options);
    else {
      const notification = new window.Notification(title, options);
      notification.onclick = () => { window.focus(); notification.close(); };
    }
  } catch {
    // Some browsers only support in-page alerts.
  }
}

function setText(id, value) {
  const node = document.getElementById(id);
  if (node.textContent !== value) node.textContent = value;
}

function renderRequests(requests) {
  currentRequests = requests.map((request) => request.replyCode
    ? request : { ...request, ...sentReplies.get(request.id) });
  const key = JSON.stringify(currentRequests);
  const pending = currentRequests.filter((request) => !request.processed && !request.replyCode).length;
  document.title = pending ? '🔴 도움 요청' : pageTitle;
  if (key === requestsKey) return;
  requestsKey = key;
  requestsSection.hidden = !currentRequests.length;
  const archived = document.createElement('details');
  archived.className = 'helper-archive';
  archived.open = requestsContainer.querySelector('.helper-archive')?.open ?? false;
  const archiveTitle = document.createElement('summary');
  archiveTitle.textContent = `처리된 요청 (${currentRequests.length - pending}건)`;
  archived.append(archiveTitle);
  const activeCards = currentRequests.flatMap(({ id, stepNumber, stepTitle, createdAt, replyCode, replyText, processed }) => {
    const card = document.createElement('article');
    const handled = processed || Boolean(replyCode);
    card.className = handled ? 'share-card' : 'helper-request';
    const text = document.createElement('p');
    text.textContent = `${displayJourneyDate(createdAt)} · ${stepNumber}단계(${stepTitle})에서 도움 요청`;
    card.append(text);
    if (handled) {
      const status = document.createElement('p');
      status.textContent = replyText ? `처리됨 · ${replyText}` : '처리됨';
      card.append(status);
      archived.append(card);
      return [];
    }

    const actions = document.createElement('div');
    actions.className = 'help-menu';
    for (const option of replyOptions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'previous';
      button.textContent = option.label;
      button.addEventListener('click', async () => {
        for (const action of actions.children) action.disabled = true;
        try {
          const response = await fetch(`${helperUrl}/requests/${encodeURIComponent(id)}/reply`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: option.code }),
          });
          if (response.status === 409) {
            void refresh();
          } else if (!response.ok) {
            throw new Error();
          } else {
            const restoreFocus = document.activeElement === button;
            sentReplies.set(id, { replyCode: option.code, replyText: option.text });
            renderRequests(currentRequests);
            if (restoreFocus) document.getElementById('requests-title').focus();
            void refresh();
          }
        } catch {
          helperStatus.textContent = '답장을 보내지 못했어요. 다시 시도해 주세요.';
        } finally {
          for (const action of actions.children) action.disabled = false;
        }
      });
      actions.append(button);
    }
    card.append(actions);
    return card;
  });
  requestsContainer.replaceChildren(...activeCards, ...(pending < currentRequests.length ? [archived] : []));
}

function renderCurrentCard(card, japanGuideStatus) {
  const key = JSON.stringify([card, japanGuideStatus]);
  if (key === currentCardKey) return;
  currentCardKey = key;
  currentCardContainer.replaceChildren();
  const title = document.createElement('h3');
  title.textContent = card?.title ?? '여행 잘 다녀오세요!';
  currentCardContainer.append(title);
  if (japanGuideStatus) {
    const guide = document.createElement('p');
    guide.className = 'highlight';
    guide.textContent = japanGuideStatus;
    currentCardContainer.append(guide);
  }
  if (!card) return;
  if (card.mobileCheckinNotice) {
    const notice = document.createElement('p');
    notice.className = 'highlight';
    notice.textContent = card.mobileCheckinNotice;
    currentCardContainer.append(notice);
  }
  const action = document.createElement('p');
  action.className = 'action';
  action.textContent = card.say;
  currentCardContainer.append(action);
  for (const highlight of [card.highlight, card.extraHighlight]) {
    if (!highlight) continue;
    const box = document.createElement('div');
    box.className = 'highlight';
    const label = document.createElement('p');
    label.textContent = highlight.label;
    const value = document.createElement('p');
    value.className = 'helper-highlight-value';
    value.textContent = highlight.value;
    box.append(label, value);
    if (highlight.note) {
      const note = document.createElement('p');
      note.className = 'highlight-note';
      note.textContent = highlight.note;
      box.append(note);
    }
    currentCardContainer.append(box);
  }
}

function renderDashboard(data) {
  document.getElementById('helper-demo-badge').hidden = data.isDemo !== true;
  const step = data.steps[data.currentStep - 1];
  setText('helper-heading', step
    ? `${data.travelerName}님은 지금 ${data.currentStep}단계(${step.title}) 진행 중`
    : `${data.travelerName}님이 모든 단계를 마쳤어요`);
  const flight = data.flight;
  setText('flight-number', flight.flightNumber === flight.operatingFlightNumber
    ? flight.flightNumber : `${flight.flightNumber} · 실제 운항편 ${flight.operatingFlightNumber}`);
  setText('flight-departure', flight.departureAt
    ? displayJourneyDate(flight.departureAt) : `${displayJourneyDate(flight.departureDate)} · 시각 확인 중`);
  setText('flight-estimated', flight.estimatedDepartureTime || '');
  for (const id of ['flight-estimated-label', 'flight-estimated']) {
    document.getElementById(id).hidden = !flight.estimatedDepartureTime;
  }
  setText('flight-terminal', flight.terminal || `${flight.airportName} · 터미널 확인 중`);
  setText('flight-counter', flight.checkinCounter || flight.locationFallback);
  setText('flight-gate', flight.gate || flight.locationFallback);
  setText('flight-status', flight.status || '확인 중');
  trackFlight.href = `https://www.flightradar24.com/data/flights/${encodeURIComponent(flight.operatingFlightNumber)}`;
  replyOptions = data.replyOptions;
  initializeNotifications();
  renderRequests(data.requests);
  void alertNewRequests(data.requests);
  renderCurrentCard(data.currentCard, data.japanGuideStatus);
  const journeyState = JSON.stringify([data.journey, data.currentStep, data.completedSteps]);
  if (journeyState !== journeyKey) {
    journeyKey = journeyState;
    renderJourney(helperJourneyList, data.journey, data.currentStep, data.completedSteps);
  }
  const key = JSON.stringify(data.steps);
  if (key !== stepsKey) {
    stepsKey = key;
    stepsContainer.replaceChildren(...data.steps.map(({ title, status }) => {
      const item = document.createElement('li');
      item.textContent = title;
      if (status === 'current') item.setAttribute('aria-current', 'step');
      if (status !== 'upcoming') {
        const label = document.createElement('strong');
        label.textContent = status === 'complete' ? '완료' : '진행 중';
        item.append(' ', label);
      }
      return item;
    }));
  }
  dashboard.hidden = false;
}

async function refresh() {
  if (refreshing) return;
  refreshing = true;
  const now = Date.now();
  const refreshFlight = now >= nextFlightRefresh;
  if (refreshFlight) nextFlightRefresh = now + 5 * 60 * 1000;
  try {
    const response = await fetch(refreshFlight ? helperUrl : `${helperUrl}?cached=1`);
    if (response.status === 404) {
      clearInterval(poll);
      heading.textContent = '여행 정보를 찾을 수 없어요.';
      dashboard.hidden = true;
      document.title = pageTitle;
      return;
    }
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (!Object.hasOwn(data, 'currentCard') || !Array.isArray(data.replyOptions) || data.replyOptions.length !== 3
      || !Array.isArray(data.journey) || !Array.isArray(data.completedSteps)) {
      helperStatus.textContent = '서버의 도우미 화면 정보가 최신 버전과 맞지 않아요.';
      return;
    }
    renderDashboard(data);
    helperStatus.textContent = '';
  } catch {
    helperStatus.textContent = '여행 정보를 불러오지 못했어요. 잠시 후 다시 시도해요.';
  } finally {
    refreshing = false;
  }
}

if (helperUrl) {
  poll = setInterval(refresh, 15_000);
  void refresh();
} else {
  heading.textContent = '여행 정보를 찾을 수 없어요.';
}
