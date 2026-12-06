const pool = require('../db');
const { DATA_GO_KR_SERVICE_KEY } = require('../config');

const API_BASE = 'https://apis.data.go.kr/';
const FLIGHT_PATH = 'B551177/statusOfAllFltDeOdp/getFltDeparturesDeOdp';
const GIMPO_FLIGHT_PATH = 'B551178/flight-search/info';
const TERMINALS = new Map([
  ['P01', '제1여객터미널'],
  ['P02', '제1여객터미널'], // Passengers departing from the concourse start at T1.
  ['P03', '제2여객터미널'],
]);
const CONGESTION_PATHS = new Map([
  ['제1여객터미널', 'B551177/statusOfDepartureCongestion/getDepartureCongestion'],
  ['제2여객터미널', 'B551177/statusOfDepartureCongestionT2/getDepartureCongestionT2'],
]);

const DAY = 86_400_000;
const MINUTE = 60_000;
const TOO_EARLY = { available: false, reason: '출발 6일 전부터 공항 정보를 불러와요' };
const GIMPO_TOO_EARLY = { available: false, reason: '김포공항 운항 정보는 출발 당일에 불러와요' };
const FLIGHT_UNAVAILABLE = { available: false, reason: '공항 정보를 불러오지 못했어요' };
const CONGESTION_UNAVAILABLE = { available: false, reason: '확인 불가' };
const pendingFlights = new Map();
const congestionCache = new Map();
const seoulDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
});
const seoulTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function dateInSeoul(date = new Date()) {
  return seoulDate.format(date);
}

function normalizeTerminal(value) {
  const code = String(value ?? '').trim();
  return TERMINALS.get(code.toUpperCase()) ?? code;
}

function normalizeFlightNumber(value) {
  return String(value ?? '').replace(/\s/g, '').toUpperCase();
}

function dayOffset(date, now) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const timestamp = Date.parse(date);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) return NaN;
  return (timestamp - Date.parse(dateInSeoul(now))) / DAY;
}

function readApiResponse(body) {
  try {
    const data = JSON.parse(body);
    const payload = data?.response;
    const header = payload?.header ?? data?.OpenAPI_ServiceResponse?.cmmMsgHeader ?? data?.cmmMsgHeader;
    return {
      payload,
      code: header?.resultCode ?? header?.returnReasonCode,
      message: header?.returnAuthMsg ?? header?.resultMsg ?? header?.errMsg,
    };
  } catch {
    return {
      code: body.match(/<(?:returnReasonCode|resultCode)>\s*([^<>]+?)\s*<\//)?.[1],
      message: body.match(/<(?:returnAuthMsg|resultMsg|errMsg)>\s*([^<>]+?)\s*<\//)?.[1],
    };
  }
}

function logApiError(path, code, message, status) {
  const dailyLimit = /^0*22$/.test(code)
    || [code, message].some((value) => /\bLIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS(?:_ERROR)?\b/.test(value ?? ''));
  // Only log a code or the HTTP status. The upstream message may contain credentials.
  const safeCode = /^(?!0+$)(?:\d{1,4}|[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)$/.test(code)
    && code.length <= 80 && code !== DATA_GO_KR_SERVICE_KEY?.trim() ? code : '';
  const operation = path.split('/').at(-1);
  const errorCode = dailyLimit ? safeCode || 'LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS'
    : safeCode || (status >= 400 ? `HTTP ${status}` : '응답 코드 없음');
  console.warn(`공공데이터 API ${operation} 오류 코드: ${errorCode}${dailyLimit ? ' · 오늘 API 호출 한도를 다 썼어요' : ''}`);
}

async function requestRows(path, parameters, retryTimeout = false) {
  try {
    const key = DATA_GO_KR_SERVICE_KEY?.trim();
    if (!key) throw new Error();
    const url = new URL(path, API_BASE);
    url.search = new URLSearchParams({
      serviceKey: decodeURIComponent(key), type: 'json', pageNo: '1', ...parameters,
    });
    for (let attempt = 0; ; attempt++) {
      const signal = AbortSignal.timeout(6500);
      try {
        const response = await fetch(url, { signal, redirect: 'error' });
        const { payload, code: rawCode, message } = readApiResponse(await response.text());
        const code = String(rawCode ?? '').trim();
        if (!response.ok || !payload || !/^0+$/.test(code)) {
          logApiError(path, code, message, response.status);
          if ([408, 504].includes(response.status) || /^0*5$/.test(code)) {
            throw new DOMException('', 'TimeoutError');
          }
          throw new Error();
        }
        const items = payload.body?.items;
        const rows = items?.item ?? items;
        return Array.isArray(rows) ? rows : rows && typeof rows === 'object' ? [rows] : [];
      } catch (error) {
        const timedOut = signal.aborted || error.name === 'TimeoutError'
          || /TIMEOUT|^ETIMEDOUT$/.test(error.cause?.code ?? '');
        if (retryTimeout && timedOut && attempt === 0) continue;
        if (timedOut) throw new DOMException('', 'TimeoutError');
        throw error;
      }
    }
  } catch (error) {
    // Gateway errors and request URLs may contain the service key.
    throw new Error(error.name === 'TimeoutError' ? '응답 시간 초과' : '공항 API 요청 실패');
  }
}

function explicitArrivalDate(row) {
  const raw = String(row.arrivalDateTime ?? row.arrivalDate ?? '').trim();
  const compact = /^(\d{4})(\d{2})(\d{2})(?:\d{4}(?:\d{2})?)?$/.exec(raw);
  const date = compact ? compact.slice(1).join('-') : /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/.exec(raw)?.[1];
  return date && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date ? date : '';
}

function formatFlight(row) {
  const schedule = row.scheduleDateTime ?? row.scheduleDatetime;
  const scheduled = String(schedule ?? '').match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(?:\d{2})?$/);
  const status = String(row.remark ?? '').trim();
  const gate = String(row.gateNumber ?? '').trim();
  const counter = String(row.chkinRange ?? '').trim();
  return {
    available: true,
    flightNumber: normalizeFlightNumber(row.flightId),
    masterFlightNumber: normalizeFlightNumber(row.masterFlightId),
    airline: String(row.airline ?? '').trim(),
    departureDate: scheduled ? `${scheduled[1]}-${scheduled[2]}-${scheduled[3]}` : '',
    arrivalDate: explicitArrivalDate(row),
    departureTime: scheduled ? `${scheduled[4]}:${scheduled[5]}` : '',
    destinationCode: String(row.airportCode ?? '').trim().toUpperCase(),
    terminal: normalizeTerminal(row.terminalId),
    checkinCounter: /^[A-Z](?:\s+[A-Z])+$/i.test(counter)
      ? `${counter.toUpperCase().split(/\s+/).join('·')} 구역`
      : counter,
    gate,
    status,
    delayed: /지연|delay/i.test(status),
    gateChanged: /(?:탑승구|탑승\s*게이트|게이트)\s*변경|gate\s*chang/i.test(status),
  };
}

async function listDepartures(date, filter) {
  const rows = await requestRows(FLIGHT_PATH, {
    numOfRows: '100',
    searchdtCode: 'S',
    searchDate: date.replaceAll('-', ''),
    searchFrom: '0000',
    searchTo: '2400',
    passengerOrCargo: 'P',
    ...filter,
  }, true);
  return rows.map(formatFlight).filter((flight) => flight.flightNumber && flight.departureDate === date);
}

function gimpoTime(value) {
  const time = String(value ?? '').trim().replace(':', '');
  if (!/^\d{1,4}$/.test(time)) return '';
  const hhmm = time.padStart(4, '0');
  return /^(?:[01]\d|2[0-3])[0-5]\d$/.test(hhmm) ? `${hhmm.slice(0, 2)}:${hhmm.slice(2)}` : '';
}

async function listGimpoDepartures(flightNumber, date = dateInSeoul()) {
  const flight = normalizeFlightNumber(flightNumber);
  if (!flight || date !== dateInSeoul()) return [];
  const rows = await requestRows(GIMPO_FLIGHT_PATH, {
    schLineType: 'I', schIOType: 'O', schAirCode: 'GMP',
    schStTime: '0000', schEdTime: '2359', schFln: flight, numOfRows: '10',
  }, true);
  // The response has times but no service date. Do not assume a date across midnight.
  if (date !== dateInSeoul()) return [];
  return rows.filter((row) => row?.airport === 'GMP' && row.io === 'O'
    && ['국제', 'I'].includes(row.line) && normalizeFlightNumber(row.airFln) === flight)
    .map((row) => {
      const description = `${row.rmkKor ?? ''} ${row.rmkEng ?? ''}`;
      const delayed = /지연|\bDLY\b|DELAY/i.test(description);
      const cancelled = /결항|\bCNL\b|CANCEL/i.test(description);
      return {
        available: true,
        departureAirport: 'GMP',
        flightNumber: flight,
        masterFlightNumber: '',
        departureDate: date,
        arrivalDate: explicitArrivalDate(row),
        departureTime: gimpoTime(row.std),
        estimatedDepartureTime: gimpoTime(row.etd),
        destinationCode: String(row.city ?? '').trim().toUpperCase(),
        destinationName: String(row.arrivedKor ?? '').trim(),
        airline: String(row.airlineKorean || row.airlineEnglish || '').trim(),
        terminal: '김포공항 국제선 청사',
        gate: String(row.gate ?? '').trim(),
        checkinCounter: String(row.counter ?? row.checkinCounter ?? row.chkinRange ?? '').trim(),
        status: cancelled ? '결항' : delayed ? '지연' : String(row.rmkKor ?? '').trim(),
        delayed, cancelled,
        gateChanged: /(?:탑승구|게이트)\s*변경|gate\s*chang/i.test(description),
      };
    });
}

async function readFlightCache(flightNumber, date, departureAirport) {
  try {
    const result = await pool?.query(`
      SELECT flight_data, fetched_at >= now() - interval '5 minutes' AS fresh
      FROM airport_flight_cache WHERE flight_number = $1 AND departure_date = $2 AND departure_airport = $3
    `, [flightNumber, date, departureAirport]);
    return result?.rows[0];
  } catch {
    console.warn('운항 정보 캐시를 읽지 못했어요.');
    return undefined;
  }
}

async function getCachedFlightInfo(flightNumber, date, departureAirport = 'ICN') {
  const cached = await readFlightCache(normalizeFlightNumber(flightNumber), date, departureAirport);
  if (departureAirport === 'GMP' && (!cached?.fresh || date !== dateInSeoul())) return FLIGHT_UNAVAILABLE;
  const flight = cached?.flight_data?.result;
  return flight?.available ? flight : FLIGHT_UNAVAILABLE;
}

async function readFlight(flightNumber, date, retryMissingTime, departureAirport) {
  const cached = await readFlightCache(flightNumber, date, departureAirport);
  const cachedFlight = cached?.flight_data?.result;
  if (cached?.fresh && cachedFlight?.available === true
    && Object.hasOwn(cachedFlight, 'masterFlightNumber')
    && (!retryMissingTime || cachedFlight.departureTime || cached.flight_data.retriedMissingTime)) return cachedFlight;

  const previousGate = cached?.flight_data?.lastKnownGate;
  let result = FLIGHT_UNAVAILABLE;
  let complete = false;
  try {
    const flights = departureAirport === 'GMP'
      ? await listGimpoDepartures(flightNumber, date) : await listDepartures(date, { flightId: flightNumber });
    const match = flights.find((flight) => flight.flightNumber === flightNumber);
    if (match) {
      result = { ...match, departureAirport };
      complete = true;
      const master = match.masterFlightNumber;
      if (master && master !== flightNumber) {
        let operatingFlight = flights.find((flight) => flight.flightNumber === master);
        if (!operatingFlight) {
          const candidates = await listDepartures(date, { flightId: master }).catch(() => []);
          operatingFlight = candidates.find((flight) => flight.flightNumber === master);
        }
        complete = Boolean(operatingFlight);
        result = {
          ...result,
          operatingAirline: operatingFlight?.airline ?? '',
          arrivalDate: operatingFlight?.arrivalDate || match.arrivalDate,
          terminal: operatingFlight?.terminal ?? '',
          checkinCounter: operatingFlight?.checkinCounter ?? '',
          gate: operatingFlight?.gate ?? '',
          status: operatingFlight?.status || match.status,
          delayed: operatingFlight?.delayed || match.delayed,
          gateChanged: operatingFlight?.gateChanged || match.gateChanged,
        };
      }
      result.gateChanged ||= Boolean(previousGate && result.gate && previousGate !== result.gate);
    }
  } catch {
    // An unavailable airport service must not block the travel cards.
  }

  if (!complete) return result;

  try {
    await pool?.query(`
      INSERT INTO airport_flight_cache (flight_number, departure_date, flight_data, departure_airport)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (departure_airport, flight_number, departure_date)
      DO UPDATE SET flight_data = EXCLUDED.flight_data, fetched_at = EXCLUDED.fetched_at
    `, [flightNumber, date, JSON.stringify({
      result,
      lastKnownGate: result.gate || previousGate,
      retriedMissingTime: retryMissingTime,
    }), departureAirport]);
  } catch {
    console.warn('운항 정보 캐시를 저장하지 못했어요.');
  }
  return result;
}

async function getFlightInfo(flightNumber, departureDate, now = new Date(), {
  retryMissingTime = false, departureAirport = 'ICN',
} = {}) {
  if (departureAirport === 'GMP') {
    const today = dateInSeoul();
    if (departureDate !== today) return departureDate > today ? GIMPO_TOO_EARLY : FLIGHT_UNAVAILABLE;
  }
  const offset = departureAirport === 'GMP' ? 0 : dayOffset(departureDate, now);
  if (offset > 6) return TOO_EARLY;
  const normalized = normalizeFlightNumber(flightNumber);
  if (!normalized || !Number.isFinite(offset) || offset < -3) return FLIGHT_UNAVAILABLE;
  const key = `${departureAirport}:${normalized}:${departureDate}`;
  if (!pendingFlights.has(key)) {
    pendingFlights.set(key, readFlight(normalized, departureDate, retryMissingTime, departureAirport)
      .finally(() => pendingFlights.delete(key)));
  }
  return pendingFlights.get(key);
}

function isOperating(hours, now) {
  const schedule = String(hours ?? '').trim();
  if (/^(?:24\s*시간|24H)$/i.test(schedule)) return true;
  const match = schedule.match(/^(\d{2}:\d{2})\s*[~～–-]\s*(\d{2}:\d{2})$/);
  if (!match) return false;
  const [, opens, closes] = match;
  return opens <= closes ? opens <= now && now < closes : opens <= now || now < closes;
}

function rankDepartureExits(terminal, rows, now) {
  try {
    const t1 = terminal === '제1여객터미널';
    const localTime = seoulTime.format(now);
    const lanes = new Map();
    for (const row of rows) {
      if (row.terminalId && normalizeTerminal(row.terminalId) !== terminal) continue;
      const id = String(row.gateId ?? '').trim().toUpperCase();
      const match = id.match(t1 ? /^DG([1-6])_[EW]$/ : /^DG([12])_[A-D]$/);
      if (!match || (t1 && id === 'DG2_E')) continue; // T1 documentation marks this lane as Smart Pass only.
      const waiting = String(row.waitLength ?? '').trim();
      if (!/^\d+$/.test(waiting) || !isOperating(row.operatingTime, localTime)) continue;
      // The T1 guide identifies DG1_E as the east lane of exit 2.
      const exitNumber = t1 && id === 'DG1_E' ? 2 : Number(match[1]);
      const observedAt = String(row.occurtime ?? '');
      if (!lanes.has(id) || observedAt > lanes.get(id).observedAt) {
        lanes.set(id, { exitNumber, waiting: Number(waiting), observedAt });
      }
    }
    const totals = new Map();
    for (const { exitNumber, waiting } of lanes.values()) {
      totals.set(exitNumber, (totals.get(exitNumber) ?? 0) + waiting);
    }
    const exits = Array.from(totals, ([exitNumber, waiting]) => ({ exitNumber, waiting }))
      .sort((a, b) => a.waiting - b.waiting || a.exitNumber - b.exitNumber);
    return exits.length ? { available: true, exits, recommendedExit: exits[0] } : CONGESTION_UNAVAILABLE;
  } catch {
    return CONGESTION_UNAVAILABLE;
  }
}

async function getDepartureCongestion(value, now = new Date()) {
  const terminal = normalizeTerminal(value);
  const path = CONGESTION_PATHS.get(terminal);
  if (!path) return CONGESTION_UNAVAILABLE;
  let cached = congestionCache.get(terminal);
  if (!cached || Date.now() >= cached.expiresAt) {
    const entry = { expiresAt: Infinity };
    entry.rows = requestRows(path, {
      numOfRows: '30',
      ...(terminal === '제1여객터미널' && { terminalId: 'P01' }),
    }).catch(() => []).finally(() => { entry.expiresAt = Date.now() + MINUTE; });
    congestionCache.set(terminal, entry);
    cached = entry;
  }
  return rankDepartureExits(terminal, await cached.rows, now);
}

module.exports = { dateInSeoul, getFlightInfo, getCachedFlightInfo, getDepartureCongestion, listDepartures, listGimpoDepartures };
