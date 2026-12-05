const { generateSteps } = require('./steps');
const { getFlightInfo, getCachedFlightInfo } = require('./airport');

function readTripFlight(trip, now) {
  return getFlightInfo(trip.flightNumber, trip.departureDate, now, { departureAirport: trip.departureAirport });
}

function readCachedTripFlight(trip) {
  return getCachedFlightInfo(trip.flightNumber, trip.departureDate, trip.departureAirport);
}

function effectiveDeparture(trip, flight) {
  if (trip.departureAt) return trip.departureAt;
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(flight.departureTime ?? '')) return null;
  return new Date(`${trip.departureDate}T${flight.departureTime}:00+09:00`);
}

function currentStepNumber(trip, steps) {
  const id = trip.currentStepId ?? (generateSteps(trip)[trip.currentStep - 1]?.id ?? 'complete');
  const index = steps.findIndex((step) => step.id === id);
  if (index >= 0) return index + 1;
  if (id === 'shuttle-train') {
    return steps.findIndex((step) => step.id === 'boarding-gate') + 1;
  }
  return steps.length + 1;
}

function flightIdentity(trip, flight) {
  const operatingFlightNumber = flight.masterFlightNumber || trip.flightNumber;
  const airline = operatingFlightNumber === trip.flightNumber
    ? flight.airline || trip.airline
    : flight.operatingAirline;
  return { operatingFlightNumber, airline: airline || '' };
}

module.exports = { effectiveDeparture, currentStepNumber, flightIdentity, readTripFlight, readCachedTripFlight };
