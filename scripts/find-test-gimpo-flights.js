const { dateInSeoul, listGimpoDepartures } = require('../server/services/airport');
const arrivals = require('../server/data/arrival-airports.json');

const japaneseAirports = new Set(arrivals.filter(({ country }) => country === 'JP').map(({ code }) => code));
const candidates = ['JL90', 'NH862', 'KE2101', 'OZ1085'];

async function findGimpoFlights() {
  const args = process.argv.slice(2);
  const supplied = args.map((value) => value.replace(/[\s-]+/g, '').toUpperCase());
  if (supplied.some((value) => !/^(?:[A-Z][A-Z0-9]|[0-9][A-Z])[0-9]{1,4}$/.test(value))) {
    throw new Error('편명을 확인해 주세요. 예: JL90');
  }
  const flightNumbers = [...new Set(supplied.length ? supplied : candidates)];
  const today = dateInSeoul();
  console.log(`${today} 김포공항 당일 국제선 출발 조회`);
  const rows = [];
  for (const flightNumber of flightNumbers) {
    try {
      const flights = await listGimpoDepartures(flightNumber, today);
      const matches = flights.filter(({ destinationCode }) => japaneseAirports.has(destinationCode));
      if (!matches.length) console.log(`${flightNumber}: 오늘 김포 출발 일본행 응답 없음`);
      rows.push(...matches);
    } catch (error) {
      console.warn(`${flightNumber}: ${error.message}`);
    }
  }
  if (!rows.length) {
    console.error('김포공항 출발 안내에서 오늘의 일본행 편명을 확인한 뒤 인자로 넣어 주세요.');
    process.exitCode = 1;
    return;
  }
  console.table(rows.map((flight) => ({
    편명: flight.flightNumber,
    항공사: flight.airline,
    도착지: `${flight.destinationCode} ${flight.destinationName}`.trim(),
    예정: flight.departureTime || '미제공',
    변경: flight.estimatedDepartureTime || '미제공',
    상태: flight.status || '미제공',
    터미널: flight.terminal,
    카운터: flight.checkinCounter || '미제공',
    탑승구: flight.gate || '미제공',
  })));
}

findGimpoFlights().catch((error) => {
  console.error('김포 운항 정보 조회 실패:', error.message);
  process.exitCode = 1;
});
