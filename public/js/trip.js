const group = document.querySelector('#group');
const airportBadge = document.querySelector('#airport-badge');
const progress = document.querySelector('#progress');
const progressText = document.querySelector('#progress-text');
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

const query = new URLSearchParams(window.location.search);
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
const checkboxes = new Map();

function buildChecklist(items) {
  for (const item of items) {
    if (item.action === 'practice') {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'previous checklist-practice';
      button.textContent = item.label;
      button.addEventListener('click', () => launchPractice(button));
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
      button.addEventListener('click', () => launchJapanGuide(button));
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

function renderStep() {
  const base = steps[currentStep - 1];
  const choosing = Boolean(base?.purchase && dutyFreePurchase !== true);
  const step = base?.purchase && dutyFreePurchase === true ? { ...base, ...base.purchase } : base;
  const activeGroup = journey.find(({ id }) => id === step?.group);
  const groupNumber = activeGroup?.steps.findIndex(({ number }) => number === currentStep) + 1;
  group.textContent = activeGroup ? `${activeGroup.icon} ${activeGroup.title}` : '완료';
  airportBadge.hidden = step?.phase !== '공항에서' || !airportName;
  airportBadge.textContent = airportName ? `✈️ ${airportName}` : '';
  progressText.textContent = activeGroup ? `· ${groupNumber}/${activeGroup.steps.length}` : '';
  progress.max = activeGroup?.steps.length ?? 1;
  progress.value = activeGroup ? groupNumber : 1;
  progress.setAttribute('aria-valuetext', activeGroup ? `${group.textContent} ${groupNumber}/${progress.max}` : '완료');
  title.textContent = step?.title ?? '여행 잘 다녀오세요!';
  mobileCheckinNotice.hidden = !step?.mobileCheckinNotice || checkedItems['mobile-checkin'] !== true;
  mobileCheckinNotice.textContent = step?.mobileCheckinNotice ?? '';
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
  dutyFreeFloors.hidden = !step?.dutyFreeFloors;
  dutyFreeFloors.replaceChildren(...(step?.dutyFreeFloors
    ? [...step.dutyFreeFloors.lines, `출처: ${step.dutyFreeFloors.source}`].map((line) => {
      const paragraph = document.createElement('p');
      paragraph.textContent = line;
      return paragraph;
    }) : []));
  previous.hidden = currentStep === 1;
  next.hidden = !step || choosing;
  help.hidden = !step;
  ask.hidden = !step;
}

function showStep() {
  overview.hidden = true;
  tripCard.hidden = false;
  controls.hidden = false;
  journeyButton.hidden = false;
  try { sessionStorage.setItem(`airport-journey:${token}`, '1'); } catch {}
  window.scrollTo(0, 0);
  title.focus({ preventScroll: true });
}

function showOverview() {
  renderJourney(journeyList, journey, currentStep, completedSteps, async (number) => {
    if (saving) return;
    if (number === currentStep || await saveProgress(number, checkedItems)) showStep();
  });
  tripCard.hidden = true;
  controls.hidden = true;
  journeyButton.hidden = true;
  overview.hidden = false;
  window.scrollTo(0, 0);
  overviewTitle.focus({ preventScroll: true });
}

async function saveProgress(stepNumber, checkState, { purchaseAnswer, completeStep = false } = {}) {
  if (saving) return false;
  saving = true;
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
    const flightAlert = document.querySelector('#flight-alert');
    flightAlert.textContent = trip.flightAlerts?.join(' ') ?? '';
    flightAlert.hidden = !flightAlert.textContent;
    buildChecklist(steps[0].checklist);
    renderStep();
    for (const id of ['progress-label', 'progress']) {
      document.getElementById(id).hidden = false;
    }
    let visited;
    try { visited = sessionStorage.getItem(`airport-journey:${token}`); } catch {}
    if (visited) showStep();
    else showOverview();
    startHelpReplies();
  } catch {
    title.textContent = '여행 정보를 불러올 수 없어요. 다시 시도해 주세요.';
  }
}

previous.addEventListener('click', () => saveProgress(currentStep - 1, checkedItems));
next.addEventListener('click', () => saveProgress(currentStep + 1, checkedItems, { completeStep: true }));
purchaseYes.addEventListener('click', () => saveProgress(currentStep, checkedItems, { purchaseAnswer: true }));
purchaseNo.addEventListener('click', () => saveProgress(currentStep + 1, checkedItems, { purchaseAnswer: false, completeStep: true }));
journeyButton.addEventListener('click', showOverview);
startJourney.addEventListener('click', showStep);
const launchPractice = setupPractice({
  getInfo: () => practiceInfo,
  onComplete: () => saveProgress(currentStep, { ...checkedItems, 'kiosk-practice': true }),
  onReturn: () => currentStep === 1 || saveProgress(1, checkedItems),
});
practiceButton.addEventListener('click', () => launchPractice(practiceButton));
const launchJapanGuide = setupVisitJapan({
  tripUrl, getInfo: () => japanGuideInfo, openHelp: () => help.click(),
  onComplete: (saved) => {
    checkedItems = saved;
    if (checkboxes.has('entry')) checkboxes.get('entry').checked = true;
  },
});
japanButton.addEventListener('click', () => launchJapanGuide(japanButton));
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

loadTrip();
