function setupVisitJapan({ tripUrl, getInfo, openHelp, onComplete }) {
  const dialog = document.querySelector('#japan-guide-dialog');
  const title = document.querySelector('#japan-guide-title');
  const body = document.querySelector('#japan-guide-body');
  const actions = document.querySelector('#japan-guide-actions');
  const status = document.querySelector('#japan-guide-status');
  const fallback = document.querySelector('#japan-guide-fallback');
  const checked = new Set();
  let pending = Promise.resolve();
  let step = 0;
  let finished = false;
  let busy = false;
  let opener;
  const lodgingFields = [['name', '숙소 이름'], ['address', '숙소 주소'], ['phone', '숙소 전화번호']];

  function save(data) {
    const request = pending.then(async () => {
      const response = await fetch(`${tripUrl}/japan-guide`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      });
      if (!response.ok) throw new Error();
      return response.json();
    });
    pending = request.catch(() => {});
    return request;
  }

  function element(tag, parent, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }

  function button(parent, text, action, style = 'previous') {
    const control = element('button', parent, text);
    control.type = 'button';
    control.className = style;
    control.addEventListener('click', action);
    return control;
  }

  function copyRow(parent, label, value) {
    const row = element('div', parent);
    row.className = 'japan-copy-row';
    element('strong', row, label);
    element('p', row, value || '예약에서 확인해 주세요');
    if (value) {
      const copy = button(row, '복사', async () => {
        try {
          await navigator.clipboard.writeText(value);
          status.textContent = `${label}을 복사했어요.`;
        } catch {
          status.textContent = '복사하지 못했어요. 화면의 글자를 길게 눌러 복사해 주세요.';
        }
      });
      copy.setAttribute('aria-label', `${label} 복사`);
    }
  }

  function entryFields(info) {
    const card = element('section', body);
    card.className = 'share-card';
    element('h3', card, '이렇게 입력하세요');
    for (const [label, value] of [
      ['일본 도착 날짜', info.arrivalDate], ['항공사', info.airline],
      ['편명', info.flightNumber], ['도착 공항', info.arrivalAirport],
    ]) copyRow(card, label, value);
    if (info.codeshare) {
      element('p', card, `Visit Japan Web에는 실제로 운항하는 편명 ${info.flightNumber}을 입력하세요`).className = 'highlight';
    }
    const form = element('form', card);
    form.className = 'japan-guide-content';
    for (const [key, label] of lodgingFields) {
      const row = element('div', form);
      const fieldLabel = element('label', row, label);
      fieldLabel.htmlFor = `japan-lodging-${key}`;
      const input = element('input', row);
      input.id = fieldLabel.htmlFor;
      input.name = key;
      input.type = key === 'phone' ? 'tel' : 'text';
      input.maxLength = key === 'address' ? 350 : 120;
      input.value = info.lodging?.[key] ?? '';
      if (info.lodging?.[key]) copyRow(row, `저장된 ${label}`, info.lodging[key]);
    }
    const submit = element('button', form, '숙소 정보 저장');
    submit.className = 'previous';
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      submit.disabled = true;
      try {
        const data = await save({ lodging: Object.fromEntries(new FormData(form)) });
        info.lodging = data.lodging;
        if (dialog.open) {
          render();
          status.textContent = '숙소 정보를 저장했어요.';
        }
      } catch {
        status.textContent = '숙소 정보를 저장하지 못했어요. 다시 시도해 주세요.';
      } finally {
        busy = false;
        submit.disabled = false;
      }
    });
  }

  async function advance() {
    if (busy || finished) return;
    busy = true;
    try {
      const last = step === getInfo().steps.length;
      const result = await save(last ? { complete: true } : { step: step + 1 });
      if (last) onComplete(result.checklist);
      if (!dialog.open) return;
      if (last) finished = true;
      else step++;
      render();
    } catch {
      status.textContent = '진행 상태를 저장하지 못했어요. 다시 시도해 주세요.';
    } finally {
      busy = false;
    }
  }

  function render() {
    const info = getInfo();
    const current = info.steps[step - 1];
    body.replaceChildren();
    actions.replaceChildren();
    status.textContent = '';
    fallback.textContent = info.fallback;
    title.textContent = finished ? 'QR 준비 완료!' : current
      ? `${step}/${info.steps.length} ${current.title}` : '일본 입국 QR 따라 만들기';
    if (finished) {
      element('p', body, '일본 공항 입국심사대에서 여권과 함께 보여주세요.');
    } else {
      if (!current) {
        const supplies = element('fieldset', body);
        element('legend', supplies, '준비물 체크');
        info.supplies.forEach((item, index) => {
          const label = element('label', supplies);
          label.className = 'japan-supply';
          const input = element('input', label);
          input.type = 'checkbox';
          input.checked = checked.has(index);
          input.addEventListener('change', () => input.checked ? checked.add(index) : checked.delete(index));
          element('span', label, item);
        });
      } else {
        element('p', body, current.task).className = 'action';
        element('p', body, current.tip);
      }
      if (!current || current.showFields) entryFields(info);
      const link = element('a', actions, '공식 사이트 열기');
      link.className = 'setup-open';
      link.href = info.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      button(actions, current ? '다 했어요' : '따라 하기 시작', advance, 'next');
      if (current?.skip) button(actions, '건너뛰기', advance);
    }
    title.focus({ preventScroll: true });
    dialog.scrollTop = 0;
  }

  document.querySelector('#japan-guide-help').addEventListener('click', openHelp);
  dialog.addEventListener('close', () => {
    if (!finished) void save({ step: null }).catch(() => {});
    opener?.focus();
  });
  return (control) => {
    if (dialog.open || busy || !getInfo()) return;
    opener = control;
    step = 0;
    finished = false;
    dialog.showModal();
    render();
    void save({ step: 0 }).catch(() => {
      if (dialog.open) status.textContent = '도우미에게 현재 화면을 표시하지 못했어요.';
    });
  };
}
