const group = document.querySelector('#group');
const airportBadge = document.querySelector('#airport-badge');
const progress = document.querySelector('#progress');
const progressText = document.querySelector('#progress-text');
const progressLabel = document.querySelector('#progress-label');
const title = document.querySelector('#step-title');
const action = document.querySelector('#step-action');
const details = document.querySelector('#step-details');
const checklist = document.querySelector('#checklist');
const checklistContainer = document.querySelector('#checklist-items');
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');
const help = document.querySelector('#help');
const ask = document.querySelector('#trip-ask');
const status = document.querySelector('#save-status');
const purchaseChoice = document.querySelector('#duty-free-choice');
const purchaseYes = document.querySelector('#duty-free-yes');
const purchaseNo = document.querySelector('#duty-free-no');
const map = document.querySelector('#airport-map');
const mapLink = document.querySelector('#airport-map-link');
const mapFloor = document.querySelector('#airport-map-floor');
const airportDirections = document.querySelector('#airport-directions');
const kakaoDirections = document.querySelector('#kakao-directions');
const naverDirections = document.querySelector('#naver-directions');
const carDirections = document.querySelector('#car-directions');
const dutyFreeFloors = document.querySelector('#duty-free-floors');
const overview = document.querySelector('#journey-overview');
const overviewTitle = document.querySelector('#journey-title');
const journeyList = document.querySelector('#journey-list');
const journeyButton = document.querySelector('#show-journey');
const startJourney = document.querySelector('#start-journey');
const tripCard = document.querySelector('#trip-card');
const controls = document.querySelector('#controls');
const mobileCheckinNotice = document.querySelector('#mobile-checkin-notice');
const practiceButton = document.querySelector('#practice-launch');
const japanButton = document.querySelector('#japan-guide-launch');
const japanDialog = document.querySelector('#japan-guide-dialog');
const practiceDialog = document.querySelector('#practice-dialog');
const boundary = document.querySelector('#journey-boundary');
const transition = document.querySelector('#journey-transition');
const resendHelper = document.querySelector('#resend-helper-link');
const resendStatus = document.querySelector('#resend-helper-status');
const inviteDialog = document.querySelector('#helper-invite-dialog');
const inviteShare = document.querySelector('#resend-helper-share');
const inviteSms = document.querySelector('#resend-helper-sms');
const inviteAddress = document.querySelector('#resend-helper-address');
const inviteUrl = document.querySelector('#resend-helper-url');
const inviteStatus = document.querySelector('#helper-invite-status');
let inviteText = '';

const query = new URLSearchParams(window.location.search);
window.addEventListener('keydown', (event) => {
  if (event.key === 'Tab') document.documentElement.setAttribute('data-keyboard', '');
});
window.addEventListener('pointerdown', () => document.documentElement.removeAttribute('data-keyboard'));
const token = query.get('k');
const tripUrl = token && `/api/trips/${encodeURIComponent(token)}`;
let steps = [];
let currentStep = 1;
let canNotifyHelper = false;
let checkedItems = {};
let dutyFreePurchase = null;
let airportName = '';
let journey = [];
let completedSteps = [];
let practiceInfo = {};
let japanGuideInfo;
let practiceCheckmark;
let saving = false;
let saveFinished = Promise.resolve();
let navigationVersion = 0;
let navigationReady = false;
let transitionTimer;
let returnToChecklist = false;
const checkboxes = new Map();

function buildChecklist(items) {
  for (const item of items) {
    if (item.action === 'practice') {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'previous checklist-practice';
      button.textContent = item.label;
      button.addEventListener('click', () => openGuide('practice', button));
      practiceCheckmark = document.createElement('span');
      practiceCheckmark.textContent = ' ✅ 완료';
      practiceCheckmark.hidden = !checkedItems[item.id];
      button.append(practiceCheckmark);
      checklistContainer.append(button);
      continue;
    }
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = checkedItems[item.id] === true;
    checkbox.addEventListener('click', (event) => {
      if (saving) event.preventDefault();
    });
    checkbox.addEventListener('change', () => {
      saveProgress(currentStep, { ...checkedItems, [item.id]: checkbox.checked });
    });
    const text = document.createElement('span');
    text.textContent = item.label;
    label.append(checkbox, text);
    const row = document.createElement('div');
    row.append(label);
    if (item.id === 'entry' && japanGuideInfo) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'previous checklist-japan';
      button.textContent = '📱 따라 만들기';
      button.addEventListener('click', () => openGuide('japan', button));
      row.append(button);
    }
    if (item.details?.length) {
      const explanation = document.createElement('div');
      explanation.id = `checklist-${item.id}-details`;
      explanation.className = 'checklist-extra';
      for (const line of item.details) {
        const paragraph = document.createElement('p');
        paragraph.textContent = line;
        explanation.append(paragraph);
      }
      checkbox.setAttribute('aria-describedby', explanation.id);
      row.append(explanation);
    }
    checklistContainer.append(row);
    checkboxes.set(item.id, checkbox);
  }
}

function renderHighlight(id, value) {
  document.querySelector(`#${id}`).hidden = !value;
  document.querySelector(`#${id}-label`).textContent = value?.label ?? '';
  document.querySelector(`#${id}-value`).textContent = value?.value ?? '';
}

function renderDirections(destination) {
  airportDirections.hidden = !destination;
  if (!destination) {
    for (const link of [kakaoDirections, naverDirections, carDirections]) link.removeAttribute('href');
    delete naverDirections.dataset.appUrl;
    return;
  }

  const { name, latitude, longitude } = destination;
  const encodedName = encodeURIComponent(name);
  kakaoDirections.href = `https://map.kakao.com/link/to/${encodedName},${latitude},${longitude}`;
  // NAVER web directions use Web Mercator meters, unlike the app scheme.
  const radius = 6378137;
  const x = radius * longitude * Math.PI / 180;
  const y = radius * Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360));
  const web = `https://map.naver.com/p/directions/-/${x},${y},${encodedName},0,PLACE_POI/-`;
  naverDirections.href = `${web}/transit`;
  carDirections.href = `${web}/car`;
  naverDirections.dataset.appUrl = `nmap://route/public?dlat=${latitude}&dlng=${longitude}&dname=${encodedName}&appname=${encodeURIComponent(window.location.hostname)}`;
}

let cancelNaverFallback;
naverDirections.addEventListener('click', (event) => {
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const appUrl = naverDirections.dataset.appUrl;
  if (!appUrl || !isMobile || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

  event.preventDefault();
  cancelNaverFallback?.();
  const webUrl = naverDirections.href;
  const timer = window.setTimeout(() => {
    cleanup();
    if (!document.hidden) window.location.assign(webUrl);
  }, 1500);
  function cleanup() {
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', cleanup);
    cancelNaverFallback = undefined;
  }
  function onVisibilityChange() {
    if (document.hidden) cleanup();
  }
  cancelNaverFallback = cleanup;
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', cleanup);
  try {
    window.location.assign(appUrl);
  } catch {
    cleanup();
    window.location.assign(webUrl);
  }
});

function renderStep() {
  const base = steps[currentStep - 1];
  const choosing = Boolean(base?.purchase && dutyFreePurchase !== true);
  const step = base?.purchase && dutyFreePurchase === true ? { ...base, ...base.purchase } : base;
  const activeGroup = journey.find(({ id }) => id === step?.group);
  const groupNumber = activeGroup?.steps.findIndex(({ number }) => number === currentStep) + 1;
  group.textContent = activeGroup ? `${activeGroup.icon} ${activeGroup.title}` : '완료';
  airportBadge.hidden = step?.phase !== '공항에서' || !airportName;
  airportBadge.textContent = airportName ? `✈️ ${airportName}` : '';
  progressText.textContent = activeGroup ? `${groupNumber}/${activeGroup.steps.length}` : '';
  progress.max = activeGroup?.steps.length ?? 1;
  progress.value = activeGroup ? groupNumber : 1;
  progress.setAttribute('aria-valuetext', activeGroup ? `${group.textContent} ${groupNumber}/${progress.max}` : '완료');
  title.textContent = step?.title ?? '여행 잘 다녀오세요!';
  mobileCheckinNotice.hidden = !step?.mobileCheckinNotice || checkedItems['mobile-checkin'] !== true;
  mobileCheckinNotice.textContent = step?.mobileCheckinNotice ?? '';
  const shuttleNotice = document.querySelector('#shuttle-notice');
  shuttleNotice.hidden = !step?.shuttleNotice;
  shuttleNotice.textContent = step?.shuttleNotice ?? '';
  practiceButton.hidden = !step?.practice;
  japanButton.hidden = !japanGuideInfo || step?.id !== 'entry-preparation';
  action.textContent = step?.say ?? '';
  details.replaceChildren(...(step?.details ?? []).map((line) => {
    const paragraph = document.createElement('p');
    paragraph.textContent = line;
    return paragraph;
  }));
  action.hidden = !step;
  details.hidden = !step;
  checklist.hidden = !step?.checklist?.length;
  renderHighlight('highlight', step?.highlight);
  renderHighlight('extra-highlight', step?.extraHighlight);
  const note = document.querySelector('#highlight-note');
  note.textContent = step?.highlight?.note ?? '';
  note.hidden = !step?.highlight?.note;
  purchaseChoice.hidden = !choosing;
  map.hidden = !step?.mapUrl;
  if (step?.mapUrl) mapLink.href = step.mapUrl;
  else mapLink.removeAttribute('href');
  mapFloor.hidden = !step?.floor;
  mapFloor.textContent = step?.floor ? `지도 위쪽에서 ${step.floor}를 선택하세요` : '';
  renderDirections(step?.directionDestination);
  dutyFreeFloors.hidden = !step?.dutyFreeFloors;
  dutyFreeFloors.replaceChildren(...(step?.dutyFreeFloors
    ? [...step.dutyFreeFloors.lines, `출처: ${step.dutyFreeFloors.source}`].map((line) => {
      const paragraph = document.createElement('p');
      paragraph.textContent = line;
      return paragraph;
    }) : []));
  next.hidden = !step || choosing;
  help.hidden = !step;
  ask.hidden = !step;
}

function showStep() {
  overview.hidden = true;
  tripCard.hidden = false;
  controls.hidden = false;
  journeyButton.hidden = false;
  progressLabel.hidden = false;
  progress.hidden = false;
  previous.hidden = currentStep === 1 && history.state?.entryStep !== 1;
  try { sessionStorage.setItem(`airport-journey:${token}`, '1'); } catch {}
  window.scrollTo(0, 0);
  title.focus({ preventScroll: true });
}

function showOverview() {
  renderJourney(journeyList, journey, currentStep, completedSteps, (number) => {
    void navigateStep(number, { entryStep: number });
  });
  tripCard.hidden = true;
  controls.hidden = true;
  journeyButton.hidden = true;
  progressLabel.hidden = true;
  progress.hidden = true;
  overview.hidden = false;
  window.scrollTo(0, 0);
  overviewTitle.focus({ preventScroll: true });
}

function goToOverview() {
  const depth = history.state?.depth ?? 0;
  if (depth > 0) history.go(-depth);
  else showOverview();
}

function groupForStep(number) {
  return journey.find(({ id }) => id === steps[number - 1]?.group);
}

async function navigateStep(number, { entryStep = history.state?.entryStep, completeStep = false, purchaseAnswer } = {}) {
  if (saving) return;
  const version = navigationVersion;
  const priorGroup = groupForStep(currentStep);
  if (number !== currentStep && !await saveProgress(number, checkedItems, { completeStep, purchaseAnswer })) return;
  if (version !== navigationVersion) return;
  history.pushState({ tripJourney: true, depth: (history.state?.depth ?? 0) + 1, step: currentStep, entryStep }, '');
  showStep();
  const followingGroup = groupForStep(currentStep);
  if (completeStep && priorGroup && followingGroup && priorGroup !== followingGroup) {
    document.querySelector('#journey-transition-title').textContent =
      `✅ ${priorGroup.title} 끝! 다음은 ${followingGroup.title}이에요`;
    transition.showModal();
    transitionTimer = setTimeout(() => transition.close(), 1500);
  }
}

transition.addEventListener('close', () => {
  clearTimeout(transitionTimer);
  if (!tripCard.hidden) title.focus({ preventScroll: true });
});

window.addEventListener('popstate', async ({ state }) => {
  if (!navigationReady) return;
  const version = ++navigationVersion;
  for (const dialog of [boundary, transition, practiceDialog, japanDialog]) {
    if (dialog.open) dialog.close();
  }
  await saveFinished;
  if (version !== navigationVersion) return;
  if (!state?.step) {
    returnToChecklist = false;
    showOverview();
    return;
  }
  const requested = returnToChecklist ? 1 : state.step;
  returnToChecklist = false;
  const number = Math.min(Math.max(requested, 1), steps.length + 1);
  if (number !== currentStep) await saveProgress(number, checkedItems);
  if (version !== navigationVersion) return;
  if (state.step !== currentStep) {
    history.replaceState({ ...state, step: currentStep, entryStep: undefined }, '');
  }
  showStep();
  if (state.overlay) openGuide(state.overlay, title, false);
});

async function saveProgress(stepNumber, checkState, { purchaseAnswer, completeStep = false } = {}) {
  if (saving) return false;
  saving = true;
  let finishSave;
  saveFinished = new Promise((resolve) => { finishSave = resolve; });
  status.hidden = true;
  const changedStep = stepNumber !== currentStep;
  // Leave focus on the control while blocking a second save.
  previous.setAttribute('aria-disabled', 'true');
  next.setAttribute('aria-disabled', 'true');
  purchaseYes.setAttribute('aria-disabled', 'true');
  purchaseNo.setAttribute('aria-disabled', 'true');
  for (const box of checkboxes.values()) box.setAttribute('aria-disabled', 'true');
  try {
    const response = await fetch(`${tripUrl}/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentStep: stepNumber,
        currentStepId: steps[stepNumber - 1]?.id ?? 'complete',
        completedStepId: completeStep ? steps[currentStep - 1]?.id : undefined,
        checklist: checkState,
        dutyFreePurchase: purchaseAnswer,
      }),
    });
    if (!response.ok) throw new Error();
    const saved = await response.json();
    currentStep = saved.currentStep;
    checkedItems = saved.checklist;
    dutyFreePurchase = saved.dutyFreePurchase;
    completedSteps = saved.completedSteps;
    if (changedStep || purchaseAnswer !== undefined) {
      renderStep();
      window.scrollTo(0, 0);
      if (!tripCard.hidden && !document.querySelector('#practice-dialog').open) title.focus({ preventScroll: true });
    }
    return true;
  } catch {
    status.textContent = '진행 상태를 저장하지 못했어요. 다시 시도해 주세요.';
    status.hidden = false;
    if (!document.querySelector('#practice-dialog').open) status.focus();
    return false;
  } finally {
    saving = false;
    finishSave();
    previous.removeAttribute('aria-disabled');
    next.removeAttribute('aria-disabled');
    purchaseYes.removeAttribute('aria-disabled');
    purchaseNo.removeAttribute('aria-disabled');
    for (const [id, box] of checkboxes) {
      box.removeAttribute('aria-disabled');
      box.checked = checkedItems[id] === true;
    }
    if (practiceCheckmark) practiceCheckmark.hidden = checkedItems['kiosk-practice'] !== true;
  }
}

async function loadTrip() {
  const notFound = '여행 정보를 찾을 수 없어요';
  if (!tripUrl) {
    title.textContent = notFound;
    return;
  }

  try {
    const now = query.get('now');
    const response = await fetch(now ? `${tripUrl}?now=${encodeURIComponent(now)}` : tripUrl);
    if (response.status === 404) {
      title.textContent = notFound;
      return;
    }
    if (!response.ok) throw new Error();
    const trip = await response.json();
    ({
      steps, currentStep, checklist: checkedItems, canNotifyHelper, dutyFreePurchase, airportName,
      journey, completedSteps, practice: practiceInfo,
    } = trip);
    japanGuideInfo = trip.japanGuide;
    document.getElementById('trip-demo-badge').hidden = trip.isDemo !== true;
    resendHelper.hidden = !canNotifyHelper;
    const journeyDate = document.querySelector('#journey-date');
    journeyDate.textContent = trip.journeyDate ?? '';
    journeyDate.hidden = !trip.journeyDate;
    const flightAlert = document.querySelector('#flight-alert');
    flightAlert.textContent = trip.flightAlerts?.join(' ') ?? '';
    flightAlert.hidden = !flightAlert.textContent;
    buildChecklist(steps[0].checklist);
    renderStep();
    let visited;
    try { visited = sessionStorage.getItem(`airport-journey:${token}`); } catch {}
    const savedNavigation = history.state;
    navigationReady = true;
    if (savedNavigation?.tripJourney && savedNavigation.step) {
      history.replaceState({ ...savedNavigation, step: currentStep, overlay: undefined }, '');
      showStep();
    } else {
      history.replaceState({ tripJourney: true, depth: 0 }, '');
      if (visited && !savedNavigation?.tripJourney) void navigateStep(currentStep);
      else showOverview();
    }
    startHelpReplies();
  } catch {
    title.textContent = '여행 정보를 불러올 수 없어요. 다시 시도해 주세요.';
  }
}

previous.addEventListener('click', () => {
  if (saving) return;
  if (history.state?.entryStep === currentStep) {
    goToOverview();
    return;
  }
  const preceding = groupForStep(currentStep - 1);
  const active = groupForStep(currentStep);
  if (active && preceding && preceding !== active) {
    document.querySelector('#journey-boundary-title').textContent = `${preceding.title}로 돌아갈까요?`;
    boundary.showModal();
    return;
  }
  void navigateStep(currentStep - 1);
});
document.querySelector('#return-group').addEventListener('click', () => {
  boundary.close();
  void navigateStep(currentStep - 1);
});
document.querySelector('#return-overview').addEventListener('click', () => {
  boundary.close();
  goToOverview();
});
next.addEventListener('click', () => navigateStep(currentStep + 1, { completeStep: true }));
purchaseYes.addEventListener('click', () => saveProgress(currentStep, checkedItems, { purchaseAnswer: true }));
purchaseNo.addEventListener('click', () => navigateStep(currentStep + 1, { purchaseAnswer: false, completeStep: true }));
journeyButton.addEventListener('click', goToOverview);
startJourney.addEventListener('click', () => navigateStep(currentStep, { entryStep: null }));
const launchPractice = setupPractice({
  getInfo: () => practiceInfo,
  onComplete: () => saveProgress(currentStep, { ...checkedItems, 'kiosk-practice': true }),
  onReturn: async () => {
    const saved = currentStep === 1 || await saveProgress(1, checkedItems);
    returnToChecklist = saved && practiceDialog.open;
    return saved;
  },
});
practiceButton.addEventListener('click', () => openGuide('practice', practiceButton));
const launchJapanGuide = setupVisitJapan({
  tripUrl, getInfo: () => japanGuideInfo, openHelp: () => help.click(),
  onComplete: (saved) => {
    checkedItems = saved;
    if (checkboxes.has('entry')) checkboxes.get('entry').checked = true;
  },
});
japanButton.addEventListener('click', () => openGuide('japan', japanButton));
function openGuide(kind, control, record = true) {
  const dialog = kind === 'practice' ? practiceDialog : japanDialog;
  const launch = kind === 'practice' ? launchPractice : launchJapanGuide;
  launch(control);
  if (record && dialog.open) {
    const state = history.state;
    history.pushState({ ...state, depth: state.depth + 1, overlay: kind }, '');
  }
}
for (const [kind, dialog] of [['practice', practiceDialog], ['japan', japanDialog]]) {
  dialog.addEventListener('close', () => {
    if (history.state?.overlay === kind) history.back();
  });
}
function helpStepNumber() {
  return japanDialog.open ? steps.findIndex((step) => step.id === 'entry-preparation') + 1 : currentStep;
}
const startHelpReplies = setupHelp({
  button: help,
  askButton: ask,
  tripUrl,
  getStep: () => steps[helpStepNumber() - 1],
  getStepById: (id) => steps.find((step) => step.id === id),
  getStepNumber: helpStepNumber,
  canNotify: () => canNotifyHelper,
});

resendHelper.addEventListener('click', async () => {
  resendHelper.disabled = true;
  resendStatus.textContent = '';
  try {
    const response = await fetch(`${tripUrl}/helper-link`, { method: 'POST' });
    if (!response.ok) throw new Error();
    const helper = await response.json();
    const link = new URL('/helper.html', window.location.origin);
    link.searchParams.set('k', helper.token);
    inviteUrl.textContent = link.href;
    inviteText = helperInviteMessage(helper, link.href);
    const sms = inviteSmsUrl(helper.phone, inviteText);
    if (sms) inviteSms.href = sms;
    else inviteSms.removeAttribute('href');
    inviteShare.hidden = typeof navigator.share !== 'function';
    inviteSms.hidden = !sms || !inviteShare.hidden;
    inviteAddress.open = false;
    inviteStatus.textContent = '';
    inviteDialog.showModal();
  } catch {
    resendStatus.textContent = '도우미 링크를 불러오지 못했어요. 다시 시도해 주세요.';
  } finally {
    resendHelper.disabled = false;
  }
});
inviteShare.addEventListener('click', async () => {
  if (await shareLinkText(inviteText)) return;
  inviteShare.hidden = true;
  if (inviteSms.hasAttribute('href')) {
    inviteSms.hidden = false;
    inviteSms.focus();
  } else {
    document.querySelector('#resend-helper-copy').focus();
  }
});
document.querySelector('#resend-helper-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(inviteUrl.textContent);
    inviteStatus.textContent = '링크를 복사했어요.';
  } catch {
    inviteAddress.open = true;
    inviteStatus.textContent = '아래 링크를 길게 눌러 복사해 주세요.';
  }
});

loadTrip();
