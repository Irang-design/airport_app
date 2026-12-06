let sampleBooking;
let sampleEmail = '';
let isDemo = false;

function tomorrowInKorea(now = new Date()) {
  const koreaDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const { year, month, day } = Object.fromEntries(koreaDate.formatToParts(now).map(({ type, value }) => [type, value]));
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day) + 1)).toISOString().slice(0, 10);
}

const bookingForm = document.querySelector('#booking-form');
const welcome = document.querySelector('#welcome');
const backToWelcome = document.querySelector('#back-to-welcome');
const email = document.querySelector('#booking-email');
const sampleButton = document.querySelector('#insert-sample');
const sampleOption = document.querySelector('#sample-option');
const sampleLoaded = document.querySelector('#sample-loaded');
const clearSampleButton = document.querySelector('#clear-sample');
let photoModeBeforeSample = true;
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
const arrivalDateField = document.getElementById('arrivalDate');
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
const photoActions = document.getElementById('photo-actions');
const photoReviewNote = document.getElementById('photo-review-note');
const noPhotoBooking = '사진에서 예약 정보를 찾지 못했어요. 더 밝게 다시 찍거나, 글자 붙여넣기를 이용해 주세요.';
let previewUrls = [];
let fieldSources = {};
let timeLookupFailed = false;
let preparingForFamily = false;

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
  const optional = !field.required;
  const missingMessage = optional ? '비워둬도 괜찮아요' : 'AI가 찾지 못했어요. 직접 입력해 주세요';
  hint.textContent = missing ? missingMessage : confirmDate ? '확인해 주세요'
      : source === 'airport' ? '공항 운항 정보로 채웠어요' : source === 'photo' ? '사진에서 읽음'
      : source === 'same-day' ? '보통 출발한 날 도착해요' : '';
  hint.classList.toggle('neutral-hint', (optional && missing) || source === 'same-day');
  hint.hidden = !hint.textContent;
  field.classList.toggle('missing-value', (missing && !optional) || confirmDate);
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
    if (field === dateField && (fieldSources.arrivalDate === 'same-day' || !arrivalDateField.value)) {
      arrivalDateField.value = field.value;
      fieldSources.arrivalDate = 'same-day';
      showFieldHint(arrivalDateField);
    }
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
  photoModeBeforeSample = !photoPanel.hidden;
  selectBookingMode(false);
  const date = tomorrowInKorea();
  sampleBooking = {
    travelerName: '김영희', bookingRef: 'ABC123', airline: '아시아나항공', flightNumber: 'OZ132',
    departureDate: date, departureTime: '06:10', departureAirport: 'ICN',
    arrivalDate: date, arrivalCountry: 'JP', arrivalCity: '후쿠오카', arrivalAirport: 'FUK',
  };
  sampleEmail = [
    '[예시] 아시아나항공 예약 확인',
    `여행자 이름: ${sampleBooking.travelerName}`,
    `예약번호 (PNR): ${sampleBooking.bookingRef}`,
    `가는 편: ${sampleBooking.airline} ${sampleBooking.flightNumber}`,
    `출발: ${date} ${sampleBooking.departureTime}, 인천국제공항 (ICN)`,
    `도착: ${date} 07:40, 일본 후쿠오카 (FUK)`,
  ].join('\n');
  email.value = sampleEmail;
  sampleOption.hidden = true;
  sampleLoaded.hidden = false;
  bookingStatus.textContent = '';
  email.focus();
});

function resetSample() {
  sampleBooking = undefined;
  sampleEmail = '';
  sampleOption.hidden = false;
  sampleLoaded.hidden = true;
}

clearSampleButton.addEventListener('click', () => {
  email.value = '';
  resetSample();
  selectBookingMode(photoModeBeforeSample);
  (photoModeBeforeSample ? photoMode : email).focus();
});

function clearPhotos() {
  for (const url of previewUrls) URL.revokeObjectURL(url);
  previewUrls = [];
  preview.replaceChildren();
  imageInput.value = '';
  updatePhotoActions();
}

function updatePhotoActions() {
  const hasPhotos = previewUrls.length > 0;
  photoActions.hidden = photoReviewNote.hidden = !hasPhotos;
  parsePhotos.disabled = !hasPhotos;
  photoMode.className = !photoPanel.hidden && !hasPhotos ? 'next' : 'previous';
}

function selectBookingMode(photos) {
  photoPanel.hidden = !photos;
  textPanel.hidden = photos;
  email.disabled = photos;
  photoMode.setAttribute('aria-pressed', String(photos));
  textMode.setAttribute('aria-pressed', String(!photos));
  bookingStatus.textContent = '';
  if (photos) updatePhotoActions();
  else clearPhotos();
}

document.querySelector('#welcome-start').addEventListener('click', (event) => {
  event.preventDefault();
  const title = document.querySelector('#prepare-title');
  title.focus({ preventScroll: true });
  document.querySelector('#prepare-role').scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    block: 'start',
  });
});
for (const [selector, family] of [['#prepare-self', false], ['#prepare-family', true]]) {
  document.querySelector(selector).addEventListener('click', () => {
    preparingForFamily = family;
    document.querySelector('#booking-title').textContent = family ? '가족의 예약 화면을 올려주세요' : '예약 화면을 올려주세요';
    selectBookingMode(true);
    showScreen(welcome, bookingForm, 'booking-title');
  });
}
backToWelcome.addEventListener('click', () => {
  clearPhotos();
  email.value = '';
  resetSample();
  showScreen(bookingForm, welcome, 'welcome-title');
});

photoMode.addEventListener('click', () => {
  selectBookingMode(true);
  imageInput.click();
});
textMode.addEventListener('click', () => {
  selectBookingMode(false);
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
  updatePhotoActions();
});

bookingForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (parseButton.disabled) return;
  const usePhotos = !photoPanel.hidden;
  const text = email.value.trim();
  const usingSample = !usePhotos && Boolean(sampleBooking) && text === sampleEmail;
  if (usePhotos && !previewUrls.length) return;
  if (!usePhotos && !text) {
    bookingStatus.textContent = '예약 확인 메일 내용을 붙여넣어 주세요.';
    email.focus();
    return;
  }
  parseButton.disabled = true;
  backToWelcome.disabled = true;
  sampleButton.disabled = true;
  clearSampleButton.disabled = true;
  photoMode.disabled = textMode.disabled = reselect.disabled = imageInput.disabled = parsePhotos.disabled = true;
  email.readOnly = true;
  bookingStatus.textContent = usePhotos ? '사진을 읽고 있어요…' : '정리하고 있어요…';
  try {
    const booking = usingSample ? sampleBooking : usePhotos
      ? await postJson('/api/booking/parse-photos', {
        images: await preparePhotos(previewUrls).catch(() => { throw new Error(noPhotoBooking); }),
      })
      : await postJson('/api/booking/parse', { text });
    isDemo = usingSample;
    document.getElementById('review-demo-badge').hidden = !isDemo;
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
    configureHelperFields();
    showScreen(bookingForm, tripForm, 'review-title');
  } catch (error) {
    bookingStatus.textContent = error instanceof TypeError
      ? '연결이 끊겼어요. 다시 시도해 주세요.' : error.message;
  } finally {
    if (usePhotos) clearPhotos();
    parseButton.disabled = false;
    backToWelcome.disabled = false;
    sampleButton.disabled = false;
    clearSampleButton.disabled = false;
    photoMode.disabled = textMode.disabled = reselect.disabled = imageInput.disabled = false;
    parsePhotos.disabled = !previewUrls.length;
    email.readOnly = false;
  }
});

const helperContact = document.getElementById('helperContact');
const helperName = document.getElementById('helperName');
const helperPhoneError = document.getElementById('helper-phone-error');
const helperGroup = document.getElementById('setup-helper-group');
const familyShareButton = document.getElementById('family-share-button');
const familySms = document.getElementById('family-sms');
const familyMessage = document.getElementById('family-share-message');
const familyHelperStatus = document.getElementById('family-helper-status');
const helperLinkField = document.getElementById('helper-link');
let helperShareMessage = '';
let helperInvite = '';
const helperInviteButton = document.getElementById('send-helper-invite');
const helperInviteSms = document.getElementById('helper-invite-sms');

function configureHelperFields() {
  helperName.required = helperContact.required = preparingForFamily;
  document.getElementById('setup-helper-title').textContent = preparingForFamily ? '도와줄 사람(나)' : '도와줄 사람';
  document.getElementById('setup-helper-optional').hidden = preparingForFamily;
  document.getElementById('setup-helper-name-label').textContent = preparingForFamily ? '이름' : '이름 (선택)';
  document.getElementById('setup-helper-phone-label').textContent = preparingForFamily ? '휴대폰 번호' : '휴대폰 번호 (선택)';
  if (preparingForFamily) document.getElementById('review-title').after(helperGroup);
  else createButton.before(helperGroup);
}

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
  helperName.value = helperName.value.trim();
  helperContact.value = helperContact.value.trim();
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
    const { travelerToken, helperToken } = await postJson('/api/trips', { ...data, isDemo });
    document.getElementById('share-demo-badge').hidden = !isDemo;
    const travelerLink = makeLink('/trip.html', travelerToken);
    document.getElementById('traveler-link').value = travelerLink;
    document.getElementById('open-trip').href = travelerLink;
    if (data.helperName || data.helperContact) {
      helperLinkField.value = makeLink('/helper.html', helperToken);
      document.getElementById('helper-card').hidden = false;
    }
    if (preparingForFamily) {
      document.getElementById('share-title').textContent = '✅ 안내 링크가 만들어졌어요';
      document.getElementById('family-share').hidden = false;
      document.getElementById('self-share').hidden = true;
      document.getElementById('open-trip').hidden = true;
      document.getElementById('family-helper').hidden = false;
      document.getElementById('self-helper-actions').hidden = true;
      document.getElementById('open-helper').href = helperLinkField.value;
      helperShareMessage = `차근차근 공항 - ${data.travelerName}님 도우미 화면: ${helperLinkField.value}`;
      document.getElementById('family-helper-link').append(document.getElementById('helper-link-fields'));
      const travelerFields = document.getElementById('traveler-link-fields');
      travelerFields.hidden = true;
      document.getElementById('family-preview').append(travelerFields);
      familyMessage.textContent = `${data.travelerName}님, 공항 안내 링크예요. 여행 날 이 링크를 열고 한 단계씩 따라가세요: ${travelerLink}`;
      const appleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent)
        || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      familySms.href = `sms:${appleMobile ? '&' : '?'}body=${encodeURIComponent(familyMessage.textContent)}`;
      familyShareButton.hidden = typeof navigator.share !== 'function';
      familySms.hidden = !familyShareButton.hidden;
    } else {
      document.getElementById('self-traveler-link').append(document.getElementById('traveler-link-fields'));
      const hasHelper = Boolean(data.helperName || data.helperContact);
      document.getElementById('no-helper-note').hidden = hasHelper;
      if (hasHelper) {
        document.getElementById('self-helper-actions').hidden = false;
        document.getElementById('self-helper-link').append(document.getElementById('helper-link-fields'));
        const recipient = data.helperName ? `${data.helperName}님` : '도와줄 사람';
        document.getElementById('helper-invite-description').textContent =
          `${recipient}에게 이 링크를 보내면, 내가 [도와줘]를 눌렀을 때 바로 확인하고 답할 수 있어요.`;
        helperInviteButton.textContent = `💬 ${recipient}에게 보내기`;
        helperInvite = helperInviteMessage(data, helperLinkField.value);
        const sms = inviteSmsUrl(data.helperContact.replace(/[ -]/g, ''), helperInvite);
        if (sms) helperInviteSms.href = sms;
        if (sms && typeof navigator.share !== 'function') {
          helperInviteSms.textContent = helperInviteButton.textContent;
          helperInviteSms.classList.add('primary-link');
          helperInviteSms.hidden = false;
          helperInviteButton.hidden = true;
        }
      }
    }
    showScreen(tripForm, shareScreen, 'share-title');
  } catch (error) {
    tripStatus.textContent = error instanceof TypeError
      ? '연결이 끊겼어요. 다시 시도해 주세요.' : error.message;
  } finally {
    createButton.disabled = false;
  }
});

familyShareButton.addEventListener('click', async () => {
  try {
    await navigator.share({ text: familyMessage.textContent });
  } catch (error) {
    if (error.name === 'AbortError') return;
    familyShareButton.hidden = true;
    familySms.hidden = false;
    familySms.focus();
  }
});

async function copyLink(field, status = shareStatus, copied = '링크를 복사했어요.') {
  try {
    await navigator.clipboard.writeText(field.value);
    status.textContent = copied;
  } catch {
    const disclosure = field.closest('details');
    if (disclosure) disclosure.open = true;
    field.closest('.setup-section').hidden = false;
    field.focus();
    field.select();
    try {
      if (document.execCommand?.('copy')) {
        status.textContent = copied;
        return;
      }
    } catch {
      // Keep the link selected for the browser's copy menu.
    }
    status.textContent = '링크를 선택했어요. 복사 메뉴를 눌러 주세요.';
  }
}

document.getElementById('send-helper-to-self').addEventListener('click', async () => {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text: helperShareMessage });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  await copyLink(helperLinkField, familyHelperStatus, "링크를 복사했어요. 카톡 '나와의 채팅'에 붙여넣어 두세요");
});

helperInviteButton.addEventListener('click', async () => {
  if (await shareLinkText(helperInvite)) return;
  if (helperInviteSms.hasAttribute('href')) {
    helperInviteButton.hidden = true;
    helperInviteSms.classList.add('primary-link');
    helperInviteSms.hidden = false;
    helperInviteSms.focus();
  } else {
    await copyLink(helperLinkField);
  }
});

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
