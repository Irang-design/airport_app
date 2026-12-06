function helperInviteMessage({ helperName, travelerName, departureDate, arrivalCountry }, link) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(departureDate);
  const date = parts ? `${Number(parts[2])}월 ${Number(parts[3])}일 ` : '';
  const greeting = helperName ? `${helperName}님, ` : '';
  const trip = arrivalCountry === 'JP' ? '일본 여행' : '여행';
  return `${greeting}${travelerName}이에요. ${date}${trip} 때 공항에서 도움이 필요하면 이 화면으로 알려드릴게요. 미리 열어서 저장해 두세요: ${link}`;
}

function inviteSmsUrl(phone, message) {
  if (!/^\+?[0-9]{7,15}$/.test(phone ?? '')) return '';
  const apple = /iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return `sms:${phone}${apple ? '&' : '?'}body=${encodeURIComponent(message)}`;
}

async function shareLinkText(text) {
  if (typeof navigator.share !== 'function') return false;
  try {
    await navigator.share({ text });
    return true;
  } catch (error) {
    return error.name === 'AbortError';
  }
}
