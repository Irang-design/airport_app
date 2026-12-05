require('../server/config');

const baseUrl = process.argv[2] || `http://localhost:${process.env.PORT || 3000}`;

async function createSampleTrip() {
  const response = await fetch(new URL('/api/trips', baseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      travelerName: '김영희',
      flightNumber: 'KE787',
      bookingRef: 'ABC123',
      departureDate: '2026-12-20',
      departureTime: '09:30',
      arrivalCity: '후쿠오카',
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

createSampleTrip().catch((error) => {
  console.error('샘플 여행 생성 실패:', error.message);
  process.exitCode = 1;
});
