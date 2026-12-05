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
const pageTitle = document.title;
const clock = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const schedule = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const sentReplies = new Map();
let currentRequests = [];
let replyOptions = [];
let requestsKey;
let stepsKey;
let currentCardKey;
let refreshing = false;
let poll;
let nextFlightRefresh = 0;

function setText(id, value) {
  const node = document.getElementById(id);
  if (node.textContent !== value) node.textContent = value;
}

function renderRequests(requests) {
  currentRequests = requests.map((request) => request.replyCode
    ? request : { ...request, ...sentReplies.get(request.id) });
  const key = JSON.stringify(currentRequests);
  const pending = currentRequests.filter((request) => !request.processed && !request.replyCode).length;
  document.title = pending ? `(${pending}) ${pageTitle}` : pageTitle;
  if (key === requestsKey) return;
  requestsKey = key;
  requestsSection.hidden = !currentRequests.length;
  requestsContainer.replaceChildren(...currentRequests.map(({ id, stepNumber, stepTitle, createdAt, replyCode, replyText, processed }) => {
    const card = document.createElement('article');
    const handled = processed || Boolean(replyCode);
    card.className = handled ? 'share-card' : 'helper-request';
    const text = document.createElement('p');
    text.textContent = `${clock.format(new Date(createdAt))} · ${stepNumber}단계(${stepTitle})에서 도움 요청`;
    card.append(text);
    if (handled) {
      const status = document.createElement('p');
      status.textContent = replyText ? `처리됨 · ${replyText}` : '처리됨';
      card.append(status);
      return card;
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
  }));
}

function renderCurrentCard(card) {
  const key = JSON.stringify(card);
  if (key === currentCardKey) return;
  currentCardKey = key;
  currentCardContainer.replaceChildren();
  const title = document.createElement('h3');
  title.textContent = card?.title ?? '여행 잘 다녀오세요!';
  currentCardContainer.append(title);
  if (!card) return;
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
  const step = data.steps[data.currentStep - 1];
  setText('helper-heading', step
    ? `${data.travelerName}님은 지금 ${data.currentStep}단계(${step.title}) 진행 중`
    : `${data.travelerName}님이 모든 단계를 마쳤어요`);
  const flight = data.flight;
  setText('flight-number', flight.flightNumber === flight.operatingFlightNumber
    ? flight.flightNumber : `${flight.flightNumber} · 실제 운항편 ${flight.operatingFlightNumber}`);
  setText('flight-departure', flight.departureAt
    ? schedule.format(new Date(flight.departureAt)) : `${flight.departureDate} · 시각 확인 중`);
  setText('flight-terminal', flight.terminal || '확인 중');
  setText('flight-gate', flight.gate || '확인 중');
  setText('flight-status', flight.status || '확인 중');
  trackFlight.href = `https://www.flightradar24.com/data/flights/${encodeURIComponent(flight.operatingFlightNumber)}`;
  replyOptions = data.replyOptions;
  renderRequests(data.requests);
  renderCurrentCard(data.currentCard);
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
    if (!Object.hasOwn(data, 'currentCard') || !Array.isArray(data.replyOptions) || data.replyOptions.length !== 3) {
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
