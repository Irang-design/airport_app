const sampleEmail = [
  '[샘플] 아시아나항공 예약 확인',
  '여행자 이름: 김영희',
  '예약번호 (PNR): ABC123',
  '가는 편: 아시아나항공 OZ132',
  '출발: 2026-12-06 06:10, 인천국제공항 (ICN)',
  '도착: 일본 후쿠오카 (FUK)',
].join('\n');

const bookingForm = document.querySelector('#booking-form');
const email = document.querySelector('#booking-email');
const sampleButton = document.querySelector('#insert-sample');
const parseButton = document.querySelector('#parse-booking');
const bookingStatus = document.querySelector('#booking-status');
const tripForm = document.querySelector('#trip-form');
const createButton = document.querySelector('#create-trip');
const tripStatus = document.querySelector('#trip-status');
const shareScreen = document.querySelector('#share-screen');
const shareStatus = document.querySelector('#share-status');
const reviewFields = document.querySelectorAll('#booking-fields input');
const countryChoices = tripForm.querySelectorAll('input[name="arrivalCountry"]');
const airportChoices = tripForm.querySelectorAll('input[name="departureAirport"]');
const flightField = document.getElementById('flightNumber');
const dateField = document.getElementById('departureDate');
const timeField = document.getElementById('departureTime');
const retryTimeButton = document.getElementById('retry-departure-time');
const timeStatus = document.getElementById('departure-time-status');
const airportSource = document.getElementById('departure-airport-source');
const photoMode = document.getElementById('choose-photo');
const textMode = document.getElementById('choose-text');
const photoPanel = document.getElementById('booking-photos');
const textPanel = document.getElementById('booking-text');
const imageInput = document.getElementById('booking-images');
const preview = document.getElementById('photo-previews');
const reselect = document.getElementById('reselect-photos');
const parsePhotos = document.getElementById('parse-photos');
const noPhotoBooking = '사진에서 예약 정보를 찾지 못했어요. 더 밝게 다시 찍거나, 글자 붙여넣기를 이용해 주세요.';
let previewUrls = [];
let fieldSources = {};
let timeLookupFailed = false;

async function postJson(url, data) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new Error(result?.error || '요청을 처리하지 못했어요. 다시 시도해 주세요.');
  }
  return result;
}

function showScreen(current, next, titleId) {
  current.hidden = true;
  next.hidden = false;
  window.scrollTo(0, 0);
  document.getElementById(titleId).focus({ preventScroll: true });
}

function showFieldHint(field) {
  const missing = !field.value.trim();
  const source = fieldSources[field.name];
  const confirmDate = source === 'inferred-year';
  const hint = document.getElementById(`${field.id}-hint`);
  const missingMessages = {
    bookingRef: '없어도 괜찮아요. 공항 키오스크에서 여권으로 체크인할 수 있어요',
    departureTime: '비워두셔도 돼요. 공항 운항 정보에서 자동으로 불러와요',
  };
  const missingMessage = missingMessages[field.name] ?? 'AI가 찾지 못했어요. 직접 입력해 주세요';
  hint.textContent = missing ? missingMessage : confirmDate ? '확인해 주세요'
      : source === 'airport' ? '공항 운항 정보로 채웠어요' : source === 'photo' ? '사진에서 읽음' : '';
  hint.hidden = !hint.textContent;
  field.classList.toggle('missing-value', missing || confirmDate);
  if (!hint.hidden) field.setAttribute('aria-describedby', hint.id);
  else field.removeAttribute('aria-describedby');
}

function normalizeFlightNumber(value) {
  return value.replace(/[\s-]+/g, '').toUpperCase();
}

function validateFlightNumber() {
  flightField.value = normalizeFlightNumber(flightField.value);
  const valid = /^(?:[A-Z][A-Z0-9]|[0-9][A-Z])[0-9]{1,4}$/.test(flightField.value);
  flightField.setCustomValidity(!flightField.value || valid ? '' : '편명을 확인해 주세요. 예: 7C1301');
  showFieldHint(flightField);
}

for (const field of reviewFields) {
  const hint = document.createElement('p');
  hint.id = `${field.id}-hint`;
  hint.className = 'missing-hint';
  hint.hidden = true;
  field.after(hint);
  field.addEventListener('input', () => {
    delete fieldSources[field.name];
    if (field === flightField || field === dateField || field === timeField) {
      timeStatus.textContent = '';
      retryTimeButton.hidden = !timeLookupFailed || Boolean(timeField.value);
    }
    if (field === flightField) flightField.setCustomValidity('');
    if ((field === flightField || field.name === 'departureDate') && fieldSources.departureTime === 'airport') {
      timeField.value = '';
      delete fieldSources.departureTime;
      showFieldHint(timeField);
    }
    showFieldHint(field);
  });
}
flightField.addEventListener('blur', validateFlightNumber);

function selectedDepartureAirport() {
  return Array.from(airportChoices).find((choice) => choice.checked)?.value;
}

for (const choice of airportChoices) {
  choice.addEventListener('change', () => {
    airportSource.hidden = true;
    timeStatus.textContent = '';
    if (fieldSources.departureTime === 'airport') {
      timeField.value = '';
      delete fieldSources.departureTime;
      showFieldHint(timeField);
    }
    if (!timeField.value) {
      timeLookupFailed = Boolean(flightField.value && dateField.value);
      retryTimeButton.hidden = !timeLookupFailed;
    }
  });
}

retryTimeButton.addEventListener('click', async () => {
  validateFlightNumber();
  if (!flightField.reportValidity() || !dateField.reportValidity()) return;
  const flightNumber = flightField.value;
  const departureDate = dateField.value;
  const departureAirport = selectedDepartureAirport();
  if (!departureAirport) {
    timeStatus.textContent = '출발 공항을 먼저 선택해 주세요.';
    airportChoices[0].focus();
    return;
  }
  const inputsMatch = () => flightField.value === flightNumber
    && dateField.value === departureDate && selectedDepartureAirport() === departureAirport && !timeField.value;

  retryTimeButton.disabled = true;
  timeStatus.textContent = '출발 시각을 찾고 있어요…';
  try {
    const result = await postJson('/api/booking/departure-time', { flightNumber, departureDate, departureAirport });
    if (!inputsMatch()) return;
    if (result.departureTime) {
      timeField.value = result.departureTime;
      fieldSources.departureTime = 'airport';
      timeLookupFailed = false;
      showFieldHint(timeField);
      timeStatus.textContent = '';
      retryTimeButton.hidden = true;
      timeField.focus();
    } else {
      timeStatus.textContent = result.reason || '출발 시각을 찾지 못했어요.';
    }
  } catch {
    if (inputsMatch()) timeStatus.textContent = '출발 시각을 찾지 못했어요. 다시 시도해 주세요.';
  } finally {
    retryTimeButton.disabled = false;
  }
});

sampleButton.addEventListener('click', () => {
  email.value = sampleEmail;
  bookingStatus.textContent = '';
  email.focus();
});

function clearPhotos() {
  for (const url of previewUrls) URL.revokeObjectURL(url);
  previewUrls = [];
  preview.replaceChildren();
  imageInput.value = '';
  parsePhotos.disabled = true;
}

photoMode.addEventListener('click', () => {
  photoPanel.hidden = false;
  textPanel.hidden = true;
  email.disabled = true;
  bookingStatus.textContent = '';
  imageInput.click();
});
textMode.addEventListener('click', () => {
  clearPhotos();
  photoPanel.hidden = true;
  textPanel.hidden = false;
  email.disabled = false;
  bookingStatus.textContent = '';
  email.focus();
});
reselect.addEventListener('click', () => imageInput.click());
imageInput.addEventListener('change', () => {
  const files = Array.from(imageInput.files);
  for (const url of previewUrls) URL.revokeObjectURL(url);
  previewUrls = [];
  preview.replaceChildren();
  bookingStatus.textContent = '';
  if (files.length > 3) {
    clearPhotos();
    bookingStatus.textContent = '사진을 최대 3장까지 골라 주세요.';
    return;
  }
  files.forEach((file, index) => {
    const img = document.createElement('img');
    img.alt = `예약 사진 ${index + 1} 미리보기`;
    img.src = URL.createObjectURL(file);
    previewUrls.push(img.src);
    preview.append(img);
  });
  parsePhotos.disabled = !files.length;
});

async function preparePhotos() {
  const images = [];
  for (const url of previewUrls) {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: false });
    const originalSize = Math.max(image.naturalWidth, image.naturalHeight);
    try {
      for (let limit = 1600; limit >= 600; limit -= 200) {
        const scale = Math.min(1, limit / originalSize);
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const jpeg = canvas.toDataURL('image/jpeg', 0.8);
        if (jpeg.length <= 1_300_000) {
          images.push(jpeg);
          break;
        }
      }
    } finally {
      canvas.width = canvas.height = 0;
      image.removeAttribute('src');
    }
  }
  if (images.length !== previewUrls.length) throw new Error();
  return images;
}

bookingForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (parseButton.disabled) return;
  const usePhotos = !photoPanel.hidden;
  const text = email.value.trim();
  if (usePhotos && !previewUrls.length) return;
  if (!usePhotos && !text) {
    bookingStatus.textContent = '예약 확인 메일 내용을 붙여넣어 주세요.';
    email.focus();
    return;
  }
  parseButton.disabled = true;
  sampleButton.disabled = true;
  photoMode.disabled = textMode.disabled = reselect.disabled = imageInput.disabled = parsePhotos.disabled = true;
  email.readOnly = true;
  bookingStatus.textContent = usePhotos ? '사진을 읽고 있어요…' : '정리하고 있어요…';
  try {
    const booking = usePhotos
      ? await postJson('/api/booking/parse-photos', {
        images: await preparePhotos().catch(() => { throw new Error(noPhotoBooking); }),
      })
      : await postJson('/api/booking/parse', { text });
    fieldSources = booking.fieldSources ?? {};
    timeLookupFailed = booking.departureTimeLookupFailed === true;
    for (const field of reviewFields) {
      field.value = booking[field.name] ?? '';
      showFieldHint(field);
    }
    retryTimeButton.hidden = !timeLookupFailed || Boolean(timeField.value);
    for (const choice of countryChoices) {
      choice.checked = Boolean(booking.arrivalCountry)
        && choice.value === (booking.arrivalCountry === 'JP' ? 'JP' : 'ZZ');
    }
    for (const choice of airportChoices) choice.checked = choice.value === booking.departureAirport;
    airportSource.hidden = !booking.departureAirport || fieldSources.departureAirport !== 'photo';
    email.value = '';
    bookingStatus.textContent = '';
    showScreen(bookingForm, tripForm, 'review-title');
  } catch (error) {
    bookingStatus.textContent = error instanceof TypeError
      ? '연결이 끊겼어요. 다시 시도해 주세요.' : error.message;
  } finally {
    if (usePhotos) clearPhotos();
    parseButton.disabled = false;
    sampleButton.disabled = false;
    photoMode.disabled = textMode.disabled = reselect.disabled = imageInput.disabled = false;
    parsePhotos.disabled = !previewUrls.length;
    email.readOnly = false;
  }
});

const helperContact = document.getElementById('helperContact');
const helperPhoneError = document.getElementById('helper-phone-error');

function validateHelperPhone() {
  const number = helperContact.value.replace(/[ -]/g, '');
  const valid = !helperContact.value.trim() || /^(?:010[0-9]{7,8}|\+[0-9]{8,15})$/.test(number);
  helperPhoneError.hidden = valid;
  if (valid) helperContact.removeAttribute('aria-invalid');
  else helperContact.setAttribute('aria-invalid', 'true');
  return valid;
}

helperContact.addEventListener('input', () => {
  const value = helperContact.value.replace(/[^0-9+ -]/g, '');
  const number = value.replace(/[ -]/g, '');
  helperContact.value = /^010[0-9]{0,8}$/.test(number)
    ? [number.slice(0, 3), number.slice(3, number.length > 10 ? 7 : 6),
      number.slice(number.length > 10 ? 7 : 6)].filter(Boolean).join('-')
    : value;
  helperPhoneError.hidden = true;
  helperContact.removeAttribute('aria-invalid');
});
helperContact.addEventListener('blur', validateHelperPhone);

function makeLink(path, token) {
  const url = new URL(path, window.location.origin);
  url.searchParams.set('k', token);
  return url.href;
}

tripForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (createButton.disabled) return;
  if (!validateHelperPhone()) {
    helperContact.focus();
    return;
  }
  for (const field of reviewFields) {
    field.value = field.value.trim();
    showFieldHint(field);
  }
  validateFlightNumber();
  if (!tripForm.reportValidity()) return;

  const data = Object.fromEntries(Array.from(new FormData(tripForm), ([name, value]) => [name, value.trim()]));
  data.arrivalAirport = data.arrivalAirport.toUpperCase();
  if (data.departureAirport === 'GMP' && data.arrivalCountry !== 'JP') {
    tripStatus.textContent = '김포공항 출발 안내는 일본행 항공편을 지원해요.';
    countryChoices[0].focus();
    return;
  }
  createButton.disabled = true;
  tripStatus.textContent = '안내 링크를 만들고 있어요…';
  try {
    const { travelerToken, helperToken } = await postJson('/api/trips', data);
    const travelerLink = makeLink('/trip.html', travelerToken);
    document.getElementById('traveler-link').value = travelerLink;
    document.getElementById('open-trip').href = travelerLink;
    if (data.helperName || data.helperContact) {
      document.getElementById('helper-link').value = makeLink('/helper.html', helperToken);
      document.getElementById('helper-card').hidden = false;
    }
    showScreen(tripForm, shareScreen, 'share-title');
  } catch (error) {
    tripStatus.textContent = error instanceof TypeError
      ? '연결이 끊겼어요. 다시 시도해 주세요.' : error.message;
  } finally {
    createButton.disabled = false;
  }
});

async function copyLink(field) {
  try {
    await navigator.clipboard.writeText(field.value);
    shareStatus.textContent = '링크를 복사했어요.';
  } catch {
    field.focus();
    field.select();
    try {
      if (document.execCommand?.('copy')) {
        shareStatus.textContent = '링크를 복사했어요.';
        return;
      }
    } catch {
      // Keep the link selected for the browser's copy menu.
    }
    shareStatus.textContent = '링크를 선택했어요. 복사 메뉴를 눌러 주세요.';
  }
}

shareScreen.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-copy], button[data-share]');
  if (!button) return;
  const field = document.getElementById(button.dataset.copy || button.dataset.share);
  if (button.dataset.share && typeof navigator.share === 'function') {
    try {
      await navigator.share({ url: field.value });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  await copyLink(field);
});
