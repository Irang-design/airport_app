require('../server/config');
const pool = require('../server/db');
const { getFlightInfo } = require('../server/services/airport');

let [flightNumber, departureDate, baseUrl, customBaseUrl] = process.argv.slice(2);
const departureAirport = ['ICN', 'GMP'].includes(baseUrl) ? baseUrl : 'ICN';
if (['ICN', 'GMP'].includes(baseUrl)) baseUrl = customBaseUrl;
if (/^https?:\/\//i.test(flightNumber ?? '')) {
  baseUrl = flightNumber;
  flightNumber = undefined;
}
const isCustomFlight = Boolean(flightNumber || departureDate);
flightNumber ??= 'KE787';
departureDate ??= '2026-12-20';
baseUrl ??= `http://localhost:${process.env.PORT || 3000}`;
const destinations = new Map([
  ['FUK', '후쿠오카'], ['KIX', '오사카'], ['NRT', '도쿄'], ['HND', '도쿄'],
]);

async function createSampleTrip() {
  const flight = isCustomFlight
    ? await getFlightInfo(flightNumber, departureDate, undefined, { departureAirport }) : null;
  if (isCustomFlight && !flight?.available) {
    console.warn(departureAirport === 'GMP'
      ? '운항 정보가 없어 김포 출발 시각은 비워 두고 샘플 도착 도시를 사용해요.'
      : '운항 정보를 확인하지 못해 샘플 출발 시각과 도착 도시를 사용해요.');
  }
  const response = await fetch(new URL('/api/trips', baseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      travelerName: '김영희',
      flightNumber,
      bookingRef: 'ABC123',
      departureDate,
      departureAirport,
      departureTime: flight?.departureTime || (departureAirport === 'GMP' ? '' : '09:30'),
      arrivalCity: destinations.get(flight?.destinationCode) || flight?.destinationName || flight?.destinationCode
        || (departureAirport === 'GMP' ? '도쿄' : '후쿠오카'),
      arrivalCountry: 'JP',
      phoneType: 'iphone',
    }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '샘플 여행을 만들 수 없어요.');
  const travelerUrl = new URL('/trip.html', baseUrl);
  travelerUrl.searchParams.set('k', result.travelerToken);
  console.log(`여행자 링크: ${travelerUrl.href}`);
}

createSampleTrip()
  .catch((error) => {
    console.error('샘플 여행 생성 실패:', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool?.end());
