const { dateInSeoul, listDepartures } = require('../server/services/airport');

const destinations = ['FUK', 'KIX', 'NRT', 'HND'];
const limit = 10;

async function findTestFlights() {
  const today = Date.parse(dateInSeoul());
  const flights = [];
  let failedQueries = 0;
  for (let offset = 0; offset <= 3 && flights.length < limit; offset++) {
    const date = new Date(today + offset * 86_400_000).toISOString().slice(0, 10);
    const results = await Promise.allSettled(
      destinations.map((airportCode) => listDepartures(date, { airportCode })),
    );
    for (const [index, result] of results.entries()) {
      if (result.status === 'rejected') {
        failedQueries++;
        console.warn(`${date} · 인천 → ${destinations[index]} · 여객기 예정 출발 00:00~24:00 · ${result.reason.message}`);
        continue;
      }
      const matches = result.value.filter((flight) => destinations.includes(flight.destinationCode))
        .sort((a, b) => a.departureTime.localeCompare(b.departureTime));
      // Keep the output useful across routes rather than filling it with the first destination.
      flights.push(...matches.slice(0, 3));
    }
  }

  const unique = new Map(flights.map((flight) => [`${flight.flightNumber} ${flight.departureDate}`, flight]));
  console.table(Array.from(unique.values())
    .sort((a, b) => `${a.departureDate} ${a.departureTime}`.localeCompare(`${b.departureDate} ${b.departureTime}`))
    .slice(0, limit)
    .map((flight) => ({
      편명: flight.flightNumber,
      출발일: flight.departureDate,
      '출발 시각': flight.departureTime || '확인 불가',
      도착지: flight.destinationCode,
      터미널: flight.terminal || '확인 불가',
      카운터: flight.checkinCounter || '확인 불가',
      게이트: flight.gate || '확인 불가',
    })));
  if (failedQueries) console.warn(`운항 정보 조회 ${failedQueries}건에 실패했어요.`);
  if (!unique.size) {
    console.error('조회 기간에 일본행 항공편을 확인할 수 없었어요.');
    process.exitCode = 1;
  }
}

findTestFlights().catch(() => {
  console.error('테스트 항공편을 조회하지 못했어요.');
  process.exitCode = 1;
});
