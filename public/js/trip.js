const group = document.querySelector('#group');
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

const query = new URLSearchParams(window.location.search);
const token = query.get('k');
const tripUrl = token && `/api/trips/${encodeURIComponent(token)}`;
let steps = [];
let currentStep = 1;
let canNotifyHelper = false;
let checkedItems = {};
let saving = false;
const checkboxes = new Map();

function buildChecklist(items) {
  for (const item of items) {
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
    checklistContainer.append(label);
    checkboxes.set(item.id, checkbox);
  }
}

function renderHighlight(id, value) {
  document.querySelector(`#${id}`).hidden = !value;
  document.querySelector(`#${id}-label`).textContent = value?.label ?? '';
  document.querySelector(`#${id}-value`).textContent = value?.value ?? '';
}

function renderStep() {
  const step = steps[currentStep - 1];
  const stepNumber = Math.min(currentStep, steps.length);
  group.textContent = step?.phase ?? '완료';
  progressText.textContent = `${stepNumber} / ${steps.length}단계`;
  progress.max = steps.length;
  progress.value = stepNumber;
  progress.setAttribute('aria-valuetext', progressText.textContent);
  title.textContent = step?.title ?? '여행 잘 다녀오세요!';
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
  previous.hidden = currentStep === 1;
  next.hidden = !step;
  help.hidden = !step;
  ask.hidden = !step;
}

async function saveProgress(stepNumber, checkState) {
  if (saving) return;
  saving = true;
  status.hidden = true;
  const changedStep = stepNumber !== currentStep;
  // Leave focus on the control while blocking a second save.
  previous.setAttribute('aria-disabled', 'true');
  next.setAttribute('aria-disabled', 'true');
  for (const box of checkboxes.values()) box.setAttribute('aria-disabled', 'true');
  try {
    const response = await fetch(`${tripUrl}/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentStep: stepNumber,
        currentStepId: steps[stepNumber - 1]?.id ?? 'complete',
        completedStepId: stepNumber === currentStep + 1 ? steps[currentStep - 1]?.id : undefined,
        checklist: checkState,
      }),
    });
    if (!response.ok) throw new Error();
    const saved = await response.json();
    currentStep = saved.currentStep;
    checkedItems = saved.checklist;
    if (changedStep) {
      renderStep();
      window.scrollTo(0, 0);
      title.focus({ preventScroll: true });
    }
  } catch {
    status.textContent = '진행 상태를 저장하지 못했어요. 다시 시도해 주세요.';
    status.hidden = false;
    status.focus();
  } finally {
    saving = false;
    previous.removeAttribute('aria-disabled');
    next.removeAttribute('aria-disabled');
    for (const [id, box] of checkboxes) {
      box.removeAttribute('aria-disabled');
      box.checked = checkedItems[id] === true;
    }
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
    ({ steps, currentStep, checklist: checkedItems, canNotifyHelper } = trip);
    const flightAlert = document.querySelector('#flight-alert');
    flightAlert.textContent = trip.flightAlerts?.join(' ') ?? '';
    flightAlert.hidden = !flightAlert.textContent;
    buildChecklist(steps[0].checklist);
    renderStep();
    for (const id of ['progress-label', 'progress', 'controls']) {
      document.getElementById(id).hidden = false;
    }
    startHelpReplies();
  } catch {
    title.textContent = '여행 정보를 불러올 수 없어요. 다시 시도해 주세요.';
  }
}

previous.addEventListener('click', () => saveProgress(currentStep - 1, checkedItems));
next.addEventListener('click', () => saveProgress(currentStep + 1, checkedItems));
const startHelpReplies = setupHelp({
  button: help,
  askButton: ask,
  tripUrl,
  getStep: () => steps[currentStep - 1],
  getStepById: (id) => steps.find((step) => step.id === id),
  getStepNumber: () => currentStep,
  canNotify: () => canNotifyHelper,
});

loadTrip();
