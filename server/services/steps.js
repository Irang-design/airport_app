const { steps: templates, messages, phones, entry, dutyFreeFloors, journeyGroups } = require('../data/steps.json');
const { maps, gimpo, terminalDestinations } = require('../data/airport-reference.json');

const timeFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'numeric', day: 'numeric', weekday: 'short',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
function formatTripDateTime(value, short = false) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return '';
  const parts = Object.fromEntries(timeFormat.formatToParts(date).map(({ type, value }) => [type, value]));
  const day = `${parts.month}월 ${parts.day}일 (${parts.weekday})`;
  const time = `${parts.hour}:${parts.minute}`;
  return short ? time : /^\d{4}-\d{2}-\d{2}$/.test(value) ? day : `${day} ${time}`;
}
const groupByStep = new Map(templates.map(({ id, group }) => [id, group]));
const groupsById = new Map(journeyGroups.map((group) => [group.id, group]));

function journeyTime(departureAt, minutesBefore, short = false) {
  if (!departureAt || minutesBefore == null) return null;
  const timestamp = new Date(departureAt).getTime();
  return Number.isFinite(timestamp) ? formatTripDateTime(timestamp - minutesBefore * 60_000, short) : null;
}

function journeyOverview(steps, departureAt) {
  return journeyGroups.map(({ id, icon, title, minutesBefore, timeLabel }) => ({
    id, icon, title, timeLabel,
    time: journeyTime(departureAt, minutesBefore, true),
    steps: steps.flatMap((step, index) => (step.group ?? groupByStep.get(step.id)) === id
      ? [{ id: step.id, title: step.title, number: index + 1 }] : []),
  }));
}

function incheonTerminalKey(terminal) {
  if (/^(?:1|T1|P01|(?:인천(?:국제)?공항\s*)?제?\s*1\s*여객터미널)$/i.test(terminal)) return 'T1';
  if (/^(?:2|T2|P03|(?:인천(?:국제)?공항\s*)?제?\s*2\s*여객터미널)$/i.test(terminal)) return 'T2';
  return 'unknown';
}

function departureAirportName(trip) {
  return trip.departureAirport === 'GMP' ? gimpo.name : '인천공항';
}

function departureTerminalName(trip, flight) {
  if (trip.departureAirport === 'GMP') return gimpo.terminal;
  const terminal = String(flight.terminal ?? '').trim();
  const key = incheonTerminalKey(terminal);
  if (key === 'T1') return '인천공항 제1여객터미널';
  if (key === 'T2') return '인천공항 제2여객터미널';
  if (!terminal || /^인천(?:국제)?공항/.test(terminal)) return terminal;
  return `인천공항 ${terminal}`;
}

function generateSteps(trip, airportInfo = {}) {
  const phone = Object.hasOwn(phones, trip.phoneType) ? phones[trip.phoneType] : null;
  const japan = trip.arrivalCountry === 'JP';
  const departure = trip.departureAt ? new Date(trip.departureAt).getTime() : NaN;
  const hasDeparture = Number.isFinite(departure);
  const departureAirport = trip.departureAirport ?? 'ICN';
  const isGimpo = departureAirport === 'GMP';
  const terminal = departureTerminalName(trip, airportInfo);
  const gate = String(airportInfo.gate ?? '').trim();
  const bookingRef = trip.bookingRef?.trim();
  const reason = airportInfo.reason ?? (airportInfo.available
    ? messages.airportLookupFailed : messages.airportUnavailable);
  const congestion = airportInfo.congestion;
  const recommendation = congestion?.recommendedExit;
  const operatingFlightNumber = airportInfo.masterFlightNumber || trip.flightNumber;
  const operatingAirline = airportInfo.operatingAirline;
  const codeshareTemplate = operatingAirline ? messages.codeshareNotice : messages.codeshareUnknownAirline;
  const codeshareNotice = operatingFlightNumber !== trip.flightNumber
    ? codeshareTemplate.replaceAll('{operatingAirline}', () => operatingAirline)
      .replace('{operatingFlightNumber}', () => operatingFlightNumber)
    : '';
  const recommendedExit = recommendation
    ? messages.exitRecommendation.replace('{exitNumber}', recommendation.exitNumber).replace('{waiting}', recommendation.waiting)
    : congestion?.pending ? messages.exitPending : messages.exitUnavailable;
  const terminalKey = isGimpo ? 'GMP' : incheonTerminalKey(String(airportInfo.terminal ?? '').trim());
  const mapUrl = isGimpo ? gimpo.map : maps[terminalKey];
  const locationFallback = isGimpo ? messages.gimpoMonitor : reason;
  const conditions = {
    always: true,
    hasEsim: Boolean(phone),
    needsShuttle: terminalKey === 'T1' && /^\d+$/.test(gate) && Number(gate) >= 101,
  };
  const values = {
    ...phone,
    ...(japan ? entry.japan : entry.other),
    travelerName: trip.travelerName,
    flightNumber: trip.flightNumber,
    operatingFlightNumber,
    codeshareNotice,
    codeshareCheckin: codeshareNotice ? messages.codeshareCheckin : '',
    mobileCodeshare: !codeshareNotice ? '' : operatingAirline
      ? `모바일 체크인은 실제로 운항하는 항공사(${operatingAirline}) 앱에서 해야 해요.`
      : `모바일 체크인은 실제 운항편(${operatingFlightNumber})의 항공사 앱에서 해야 해요.`,
    checkinInstructions: bookingRef ? messages.checkinByReference : '',
    checkinHighlightLabel: bookingRef ? messages.checkinReferenceLabel : messages.checkinPassportLabel,
    checkinHighlightValue: bookingRef || messages.checkinByPassport,
    arrivalCity: trip.arrivalCity,
    departureDisplay: formatTripDateTime(hasDeparture ? departure : trip.departureDate),
    airportArrivalTarget: journeyTime(trip.departureAt, groupsById.get('airport').minutesBefore)
      ?? messages.airportArrivalTargetPending,
    terminal: terminal || `인천공항 · ${reason}`,
    terminalAction: terminal ? messages.terminalKnown.replace('{terminal}', () => terminal) : messages.terminalUnknown,
    checkinCounter: String(airportInfo.checkinCounter ?? '').trim() || locationFallback,
    gate: gate || locationFallback,
    helpGatePhrase: gate ? messages.helpGate.replace('{gate}', () => gate) : messages.helpGateUnknown,
    helpTerminalPhrase: terminal
      ? messages.helpTerminal.replace('{terminal}', () => terminal) : messages.helpTerminalUnknown,
    recommendedExit,
    exitNote: recommendation ? messages.exitNote : '',
    exitAction: recommendation ? messages.exitKnown : messages.exitUnknown,
    preparationTopics: phone ? messages.preparationWithEsim : messages.preparationWithoutEsim,
    esimWarning: messages.esimWarning,
  };

  const fill = (text) => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
  const renderHighlight = (item) => {
    const value = item && fill(item.value);
    const note = item?.note && fill(item.note);
    return value ? { label: fill(item.label), value, ...(note && { note }) } : null;
  };
  return templates
    .filter(({ condition, onlyAirport }) => conditions[condition] && (!onlyAirport || onlyAirport === departureAirport))
    .map((step) => isGimpo ? { ...step, ...step.gimpo } : step).map((step) => ({
    id: step.id,
    phase: step.phase,
    group: step.group,
    title: fill(step.title),
    helpPhrase: fill(step.helpPhrase),
    say: fill(step.say),
    details: [...step.details, step.terminalTips?.[terminalKey]].filter(Boolean).map(fill).filter(Boolean),
    ...(step.id === 'terminal' && terminalDestinations[terminalKey] && {
      directionDestination: terminalDestinations[terminalKey],
    }),
    highlight: renderHighlight(step.highlight),
    extraHighlight: renderHighlight(step.extraHighlight),
    ...(step.id === 'boarding-gate' && terminalKey === 'T1' && /^(?:10[1-9]|11\d|12\d|13[0-2])$/.test(gate)
      && { shuttleNotice: messages.shuttleNotice }),
    ...(step.practice && { practice: true }),
    ...(step.mobileCheckin && { mobileCheckinNotice: messages.mobileCheckinNotice }),
    ...(!isGimpo && (step.pickupByTerminal
      ? { floor: step.pickupByTerminal[terminalKey].floor }
      : step.floor && { floor: step.floor })),
    ...(step.phase === '공항에서' && mapUrl && { mapUrl }),
    ...(!isGimpo && step.showDutyFreeFloors && { dutyFreeFloors: {
      lines: dutyFreeFloors[terminalKey], source: dutyFreeFloors.source,
    } }),
    ...(step.purchase && { purchase: {
      ...step.purchase,
      say: step.purchase.say.replace('{dutyFreePickupAction}', () => step.pickupByTerminal[terminalKey].say),
      details: step.pickupByTerminal[terminalKey].details
        ?? [step.pickupByTerminal[terminalKey].location, ...step.purchase.details].filter(Boolean),
    } }),
    ...(step.checklist && {
      checklist: step.checklist.filter(({ condition }) => conditions[condition ?? 'always'])
        .map(({ id, label, action, details }) => ({
          id, label: fill(label),
          ...(action && { action }),
          ...(details && { details: details.map(fill).filter(Boolean) }),
        })),
    }),
  }));
}

function presentStep(step, dutyFreePurchase) {
  return step?.purchase && dutyFreePurchase === true ? { ...step, ...step.purchase } : step;
}

module.exports = { generateSteps, presentStep, departureAirportName, departureTerminalName, journeyOverview, formatTripDateTime };
