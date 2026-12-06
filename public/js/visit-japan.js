function setupVisitJapan({ tripUrl, getInfo, openHelp, onComplete }) {
  const dialog = document.querySelector('#japan-guide-dialog');
  const title = document.querySelector('#japan-guide-title');
  const body = document.querySelector('#japan-guide-body');
  const actions = document.querySelector('#japan-guide-actions');
  const status = document.querySelector('#japan-guide-status');
  const fallback = document.querySelector('#japan-guide-fallback');
  const close = document.querySelector('#japan-guide-close');
  const checked = new Set();
  let pending = Promise.resolve();
  let step = 0;
  let finished = false;
  let busy = false;
  let opener;
  const lodgingFields = [
    ['name', '숙소 이름', 'Prince Hotel Tokyo'],
    ['address', '숙소 주소', '4-8-1 Shibakoen, Minato-ku, Tokyo'],
    ['phone', '숙소 전화번호', '+81-3-0000-0000'],
  ];
  const lodgingWarning = '영문이 아닌 글자가 있어요. Visit Japan Web에 그대로 넣으면 오류가 날 수 있어요.';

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

  function copyRow(parent, label, value, copyValue = value) {
    const row = element('div', parent);
    row.className = 'japan-copy-row';
    element('strong', row, label);
    element('p', row, value || '예약에서 확인해 주세요');
    if (copyValue) {
      const copy = button(row, '복사', async () => {
        try {
          await navigator.clipboard.writeText(copyValue);
          status.textContent = `${label}을 복사했어요.`;
        } catch {
          status.textContent = copyValue === value
            ? '복사하지 못했어요. 화면의 글자를 길게 눌러 복사해 주세요.'
            : `복사하지 못했어요. 이 값을 길게 눌러 복사해 주세요. ${copyValue}`;
        }
      });
      copy.setAttribute('aria-label', `${label} 복사`);
    }
  }

  async function requestLodging(endpoint, data) {
    const response = await fetch(`${tripUrl}/japan-guide/lodging-${endpoint}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  }

  function lodgingForm(container, info) {
    element('p', container, 'Visit Japan Web에는 영문으로 입력해요. 숙소 예약 확인서에 적힌 영문 이름과 주소를 넣는 게 가장 정확해요.');
    if (Object.keys(info.lodging ?? {}).length) {
      const saved = element('section', container);
      saved.className = 'share-card';
      for (const [key, label] of lodgingFields) copyRow(saved, label, info.lodging[key]);
      if (Object.values(info.lodging).some((value) => /[^A-Za-z0-9 .,'"+&/#():;!?@%_-]/.test(value))) {
        element('p', saved, lodgingWarning).className = 'highlight';
      }
      button(saved, '수정', () => {
        saved.remove();
        editLodging(container, info).focus();
      });
    } else {
      editLodging(container, info);
    }
  }

  function editLodging(container, info) {
    const form = element('form', container);
    const fields = element('fieldset', form);
    fields.className = 'japan-guide-content lodging-edit';
    const inputs = {};
    const notes = {};
    const photoPicker = element('input', fields);
    photoPicker.type = 'file';
    photoPicker.accept = 'image/*';
    photoPicker.multiple = true;
    photoPicker.hidden = true;
    button(fields, '📷 숙소 예약 화면 사진으로 넣기', () => photoPicker.click());
    for (const [key, label, placeholder] of lodgingFields) {
      const row = element('div', fields);
      const fieldLabel = element('label', row, label);
      fieldLabel.htmlFor = `japan-lodging-${key}`;
      const input = element('input', row);
      input.id = fieldLabel.htmlFor;
      input.name = key;
      input.type = key === 'phone' ? 'tel' : 'text';
      input.maxLength = key === 'address' ? 350 : 120;
      input.placeholder = `예) ${placeholder}`;
      input.value = info.lodging?.[key] ?? '';
      const hint = element('p', row, '사진에서 읽음');
      hint.className = 'highlight-note';
      hint.id = `${input.id}-source`;
      hint.hidden = true;
      input.setAttribute('aria-describedby', hint.id);
      inputs[key] = input;
      notes[key] = hint;
    }
    const readFields = () => Object.fromEntries(lodgingFields.map(([key]) => [key, inputs[key].value.trim()]));
    const formStatus = element('p', fields);
    formStatus.setAttribute('role', 'status');
    const comparison = element('section', fields);
    const cjk = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
    const convert = button(fields, '영문으로 바꾸기', async () => {
      const original = readFields();
      await withLodgingStatus('영문으로 바꾸고 있어요…', '영문으로 바꾸지 못했어요. 다시 시도해 주세요.', async () => {
        const result = await requestLodging('romanize', original);
        if (!dialog.open) return;
        const proposed = Object.fromEntries(lodgingFields.map(([key]) => [key, result[key] || original[key]]));
        comparison.replaceChildren();
        element('p', comparison, 'AI가 바꾼 영문이에요. 예약 확인서와 비교해서 다르면 고쳐 주세요.');
        const columns = element('div', comparison);
        columns.className = 'lodging-comparison';
        for (const [label, data] of [['원문', original], ['영문', proposed]]) {
          const column = element('div', columns);
          element('strong', column, label);
          for (const [key, fieldLabel] of lodgingFields) {
            element('p', column, `${fieldLabel} · ${data[key] || '—'}`);
          }
        }
        button(comparison, '이대로 쓰기', () => {
          for (const [key] of lodgingFields) {
            if (inputs[key].value !== proposed[key]) notes[key].hidden = true;
            inputs[key].value = proposed[key];
          }
          comparison.replaceChildren();
          updateConvert();
          inputs.name.focus();
        }, 'next');
        button(comparison, '직접 고치기', () => {
          comparison.replaceChildren();
          (cjk.test(inputs.name.value) ? inputs.name : inputs.address).focus();
        });
        formStatus.textContent = '';
      });
    });
    comparison.before(convert);
    function updateConvert() {
      convert.hidden = !cjk.test(inputs.name.value + inputs.address.value);
    }
    for (const [key] of lodgingFields) {
      inputs[key].addEventListener('input', () => {
        notes[key].hidden = true;
        comparison.replaceChildren();
        updateConvert();
      });
    }
    updateConvert();

    async function withLodgingStatus(message, failure, operation) {
      if (busy) return;
      busy = true;
      fields.disabled = true;
      formStatus.textContent = message;
      try {
        await operation();
      } catch {
        formStatus.textContent = failure;
      } finally {
        busy = false;
        fields.disabled = false;
      }
    }

    photoPicker.addEventListener('change', async () => {
      const files = Array.from(photoPicker.files);
      photoPicker.value = '';
      if (!files.length) return;
      if (files.length > 2) {
        formStatus.textContent = '숙소 예약 사진을 최대 2장까지 골라 주세요.';
        return;
      }
      await withLodgingStatus('사진을 읽고 있어요…', '숙소 정보를 읽지 못했어요. 더 밝게 다시 찍거나 직접 입력해 주세요.', async () => {
        const urls = files.map((file) => URL.createObjectURL(file));
        let images;
        try { images = await preparePhotos(urls); }
        finally { urls.forEach((url) => URL.revokeObjectURL(url)); }
        const result = await requestLodging('photos', { images });
        if (!dialog.open) return;
        if (!Object.values(result).some(Boolean)) throw new Error();
        comparison.replaceChildren();
        for (const [key] of lodgingFields) {
          inputs[key].value = result[key] ?? '';
          notes[key].hidden = !result[key];
        }
        updateConvert();
        formStatus.textContent = '사진에서 읽은 숙소 정보를 확인해 주세요.';
      });
    });

    const submit = element('button', fields, '숙소 정보 저장');
    submit.type = 'submit';
    submit.className = 'previous';
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (comparison.childElementCount) {
        formStatus.textContent = '영문 변환 결과를 먼저 확인해 주세요.';
        return;
      }
      await withLodgingStatus('숙소 정보를 저장하고 있어요…', '숙소 정보를 저장하지 못했어요. 다시 시도해 주세요.', async () => {
        const data = await save({ lodging: readFields() });
        info.lodging = data.lodging;
        if (dialog.open) {
          container.replaceChildren();
          lodgingForm(container, info);
          status.textContent = '숙소 정보를 저장했어요.';
          (container.querySelector('button') ?? title).focus();
        }
      });
    });
    return inputs.name;
  }

  function entryFields(info) {
    const card = element('section', body);
    card.className = 'share-card';
    element('h3', card, '이렇게 입력하세요');
    for (const [label, value, copyValue] of [
      ['일본 도착 날짜', displayJourneyDate(info.arrivalDate), info.arrivalDate ?? null], ['항공사', info.airline],
      ['편명', info.flightNumber],
    ]) copyRow(card, label, value, copyValue);
    const airportName = info.arrivalAirportName
      ? `${info.arrivalAirportName} (${info.arrivalAirport})`
      : info.arrivalAirport ? `${info.arrivalAirport} · 공항 이름은 예약에서 확인해 주세요` : null;
    copyRow(card, '도착 공항', airportName, info.arrivalAirportEnglishName ?? null);
    if (info.codeshare) {
      element('p', card, `Visit Japan Web에는 실제로 운항하는 편명 ${info.flightNumber}을 입력하세요`).className = 'highlight';
    }
    lodgingForm(element('section', card), info);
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
    close.hidden = !current && !finished;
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
      if (current?.showFields) entryFields(info);
      if (current) {
        const link = element('a', actions, '공식 사이트 열기');
        link.className = 'setup-open';
        link.href = info.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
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
