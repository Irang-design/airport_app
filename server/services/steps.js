const { steps: templates, messages, phones, entry, dutyFreeFloors } = require('../data/steps.json');
const { maps } = require('../data/airport-reference.json');

const timeFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric', month: 'long', day: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function generateSteps(trip, airportInfo = {}) {
  const phone = Object.hasOwn(phones, trip.phoneType) ? phones[trip.phoneType] : null;
  const japan = trip.arrivalCountry === 'JP';
  const departure = trip.departureAt ? new Date(trip.departureAt).getTime() : NaN;
  const hasDeparture = Number.isFinite(departure);
  const terminal = String(airportInfo.terminal ?? '').trim();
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
  const firstTerminal = /^(?:1|T1|P01|(?:인천(?:국제)?공항\s*)?제?\s*1\s*여객터미널)$/i.test(terminal);
  const secondTerminal = /^(?:2|T2|P03|(?:인천(?:국제)?공항\s*)?제?\s*2\s*여객터미널)$/i.test(terminal);
  const terminalKey = firstTerminal ? 'T1' : secondTerminal ? 'T2' : 'unknown';
  const mapUrl = maps[terminalKey];
  const conditions = {
    always: true,
    hasEsim: Boolean(phone),
    needsShuttle: firstTerminal && /^\d+$/.test(gate) && Number(gate) >= 101,
  };
  const values = {
    ...phone,
    ...(japan ? entry.japan : entry.other),
    travelerName: trip.travelerName,
    flightNumber: trip.flightNumber,
    operatingFlightNumber,
    codeshareNotice,
    codeshareCheckin: codeshareNotice ? messages.codeshareCheckin : '',
    checkinInstructions: bookingRef ? messages.checkinByReference : '',
    checkinHighlightLabel: bookingRef ? messages.checkinReferenceLabel : messages.checkinPassportLabel,
    checkinHighlightValue: bookingRef || messages.checkinByPassport,
    arrivalCity: trip.arrivalCity,
    departureDisplay: hasDeparture ? timeFormat.format(departure) : trip.departureDate ?? '',
    airportArrivalTarget: hasDeparture ? timeFormat.format(departure - 3 * 60 * 60 * 1000)
      : messages.airportArrivalTargetPending,
    terminal: terminal || reason,
    terminalAction: terminal ? messages.terminalKnown.replace('{terminal}', () => terminal) : messages.terminalUnknown,
    checkinCounter: String(airportInfo.checkinCounter ?? '').trim() || reason,
    gate: gate || reason,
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
  return templates.filter(({ condition }) => conditions[condition]).map((step) => ({
    id: step.id,
    phase: step.phase,
    title: fill(step.title),
    helpPhrase: fill(step.helpPhrase),
    say: fill(step.say),
    details: step.details.map(fill).filter(Boolean),
    highlight: renderHighlight(step.highlight),
    extraHighlight: renderHighlight(step.extraHighlight),
    ...(step.pickupByTerminal
      ? { floor: step.pickupByTerminal[terminalKey].floor }
      : step.floor && { floor: step.floor }),
    ...(step.phase === '공항에서' && mapUrl && { mapUrl }),
    ...(step.showDutyFreeFloors && { dutyFreeFloors: {
      lines: dutyFreeFloors[terminalKey], source: dutyFreeFloors.source,
    } }),
    ...(step.purchase && { purchase: {
      ...step.purchase,
      say: step.purchase.say.replace('{dutyFreePickupAction}', () => step.pickupByTerminal[terminalKey].say),
      details: [step.pickupByTerminal[terminalKey].location, ...step.purchase.details].filter(Boolean),
    } }),
    ...(step.checklist && {
      checklist: step.checklist.filter(({ condition }) => conditions[condition ?? 'always'])
        .map(({ id, label }) => ({ id, label: fill(label) })),
    }),
  }));
}

function presentStep(step, dutyFreePurchase) {
  return step?.purchase && dutyFreePurchase === true ? { ...step, ...step.purchase } : step;
}

module.exports = { generateSteps, presentStep };
