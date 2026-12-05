const { steps: templates, messages, phones, entry } = require('../data/steps.json');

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
  const firstTerminal = /^(?:1|T1|(?:인천(?:국제)?공항\s*)?제?\s*1\s*여객터미널)$/i.test(terminal);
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
    bookingRef: trip.bookingRef,
    arrivalCity: trip.arrivalCity,
    departureDisplay: hasDeparture ? timeFormat.format(departure) : '',
    airportArrivalTarget: hasDeparture ? timeFormat.format(departure - 3 * 60 * 60 * 1000) : '',
    terminal: terminal || messages.airportUnavailable,
    terminalAction: terminal ? messages.terminalKnown.replace('{terminal}', () => terminal) : messages.terminalUnknown,
    checkinCounter: String(airportInfo.checkinCounter ?? '').trim() || messages.airportUnavailable,
    gate: gate || messages.airportUnavailable,
    recommendedExit: airportInfo.recommendedExit ?? '',
    exitAction: airportInfo.recommendedExit ? messages.exitKnown : messages.exitUnknown,
    preparationTopics: phone ? messages.preparationWithEsim : messages.preparationWithoutEsim,
    esimWarning: messages.esimWarning,
  };

  const fill = (text) => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
  const renderHighlight = (item) => {
    const value = item && fill(item.value);
    return value ? { label: fill(item.label), value } : null;
  };
  return templates.filter(({ condition }) => conditions[condition]).map((step) => ({
    id: step.id,
    phase: step.phase,
    title: fill(step.title),
    say: fill(step.say),
    details: step.details.map(fill).filter(Boolean),
    highlight: renderHighlight(step.highlight),
    extraHighlight: renderHighlight(step.extraHighlight),
    ...(step.checklist && {
      checklist: step.checklist.filter(({ condition }) => conditions[condition ?? 'always'])
        .map(({ id, label }) => ({ id, label: fill(label) })),
    }),
  }));
}

module.exports = { generateSteps };
