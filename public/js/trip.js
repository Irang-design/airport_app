const sampleTrip = {
  traveler: '김영희',
  airline: '대한항공',
  flight: 'KE787',
  booking: 'ABC123',
  terminal: '인천공항 제2여객터미널',
  counter: 'D01-D12',
  departure: '2026년 12월 20일 09:30',
  gate: '253',
  arrivalCountry: 'JP',
  arrival: '후쿠오카 11:00 도착',
  phone: '아이폰',
  exit: '2번 출국장',
  queue: '대기 약 40명',
};

const arrivesInJapan = sampleTrip.arrivalCountry === 'JP';
const entryPreparationTitle = arrivesInJapan
  ? '일본 입국 QR 등록'
  : '도착 국가 입국 서류 확인하기';

const checklistItems = [
  '여권 유효기간 확인',
  'eSIM 설치',
  entryPreparationTitle,
  '여행자 보험 가입',
  '환전·트래블카드 준비',
];

const steps = [
  {
    group: '출발 전',
    title: '출발 전 준비 체크리스트',
    action: '준비한 항목을 하나씩 체크해 주세요.',
    details: '아직 준비하지 못한 항목은 비워 두세요. 다음 단계에서 eSIM 설치와 도착 국가 입국 준비 안내를 볼 수 있어요.',
    highlight: [`${sampleTrip.traveler} 님의 출발 일정`, sampleTrip.departure],
  },
  {
    group: '출발 전',
    title: 'eSIM 설치',
    action: '구매한 eSIM을 휴대폰에 추가하세요.',
    details: '판매처에서 받은 설치 안내를 열어 순서대로 따라 하세요. 설치를 마치면 도착 후 사용할 회선을 기억해 두세요.',
    highlight: ['사용하는 휴대폰', sampleTrip.phone],
  },
  {
    group: '출발 전',
    title: entryPreparationTitle,
    action: arrivesInJapan
      ? '일본 입국에 사용할 QR을 준비하세요.'
      : '도착 국가의 입국에 필요한 서류를 확인하세요.',
    details: arrivesInJapan
      ? 'Visit Japan Web에서 여행 정보를 등록하세요. 등록 후에는 도착해서 바로 열 수 있는지 확인해 두세요.'
      : '도착 국가의 공식 입국 안내에서 필요한 서류를 확인하세요. 준비한 서류는 도착해서 바로 꺼낼 수 있게 두세요.',
    highlight: ['도착 항공편', `${sampleTrip.flight} · ${sampleTrip.arrival}`],
  },
  {
    group: '공항에서',
    title: '터미널 찾기',
    action: '제2여객터미널 출발층으로 가세요.',
    details: '공항에 가는 버스나 열차의 목적지를 확인하세요. 도착하면 출발 안내 표지판을 따라가세요.',
    highlight: ['갈 터미널', sampleTrip.terminal],
  },
  {
    group: '공항에서',
    title: '체크인 카운터 찾기',
    action: '출발층에서 대한항공 카운터를 찾으세요.',
    details: '출발 안내 전광판에서 편명을 찾아 카운터 위치를 확인하세요. 여권을 꺼내기 쉬운 곳에 준비해 두세요.',
    highlight: [`${sampleTrip.airline} ${sampleTrip.flight} 체크인 카운터`, sampleTrip.counter],
  },
  {
    group: '공항에서',
    title: '셀프 체크인·백드랍',
    action: '탑승권을 받고 맡길 짐이 있으면 부치세요.',
    details: '키오스크에서 예약을 찾으세요. 셀프 수하물 위탁을 이용할 수 있는지 현장 안내에서 확인하고, 도움이 필요하면 항공사 직원에게 물어보세요.',
    highlight: ['키오스크에 입력할 예약번호', sampleTrip.booking],
  },
  {
    group: '공항에서',
    title: '출국장 선택',
    action: '추천 출국장을 확인하고 이동하세요.',
    details: '이동 전에 출국장 운영 여부와 현장 대기 줄을 확인하세요. 현장 안내 표지판을 따라 입구로 가세요.',
    highlight: ['추천 출국장', `${sampleTrip.exit} · ${sampleTrip.queue}`],
  },
  {
    group: '공항에서',
    title: '보안검색·출국심사',
    action: '보안검색을 받고 출국심사를 통과하세요.',
    details: '검색대에서는 직원 안내에 따라 짐을 준비하세요. 출국심사에서 필요한 여권은 꺼내기 쉬운 곳에 두세요.',
    highlight: ['손에 준비할 것', '여권과 탑승권'],
  },
  {
    group: '공항에서',
    title: '면세품 인도장',
    action: '찾을 면세품이 있으면 인도장으로 가세요.',
    details: '구매 내역에서 인도장 위치와 수령에 필요한 정보를 확인하세요. 찾을 물건이 없다면 다음 단계로 이동하세요.',
    highlight: ['구매 내역에서 확인할 것', '인도장 위치'],
  },
  {
    group: '공항에서',
    title: '탑승 게이트',
    action: '탑승 게이트로 이동하세요.',
    details: '탑승권과 출발 안내 전광판에서 최신 게이트와 탑승 시간을 확인하세요. 게이트에 도착하면 탑승 안내를 기다리세요.',
    highlight: [`${sampleTrip.flight} 탑승 게이트`, sampleTrip.gate],
  },
  {
    group: '도착해서',
    title: '도착 후 입국',
    action: '입국 안내 표지판을 따라가세요.',
    details: arrivesInJapan
      ? '여권과 준비한 입국 QR을 꺼낼 수 있게 해 두세요. 입국심사와 수하물 수령, 세관은 현장 안내에 따라 진행하세요.'
      : '여권과 준비한 입국 서류를 꺼낼 수 있게 해 두세요. 입국심사와 수하물 수령, 세관은 현장 안내에 따라 진행하세요.',
    highlight: ['도착 공항과 예정 시각', sampleTrip.arrival],
  },
  {
    group: '도착해서',
    title: 'eSIM 켜기',
    action: '여행용 eSIM을 켜고 데이터 연결을 확인하세요.',
    details: '아이폰 설정에서 셀룰러 메뉴를 열어 여행용 회선을 선택하세요. 데이터 사용 설정은 구매한 eSIM의 안내를 따르세요.',
    highlight: ['아이폰에서 열 메뉴', '설정 → 셀룰러'],
  },
];

const group = document.querySelector('#group');
const progress = document.querySelector('#progress');
const progressText = document.querySelector('#progress-text');
const title = document.querySelector('#step-title');
const action = document.querySelector('#step-action');
const details = document.querySelector('#step-details');
const highlight = document.querySelector('#highlight');
const highlightLabel = document.querySelector('#highlight-label');
const highlightValue = document.querySelector('#highlight-value');
const checklist = document.querySelector('#checklist');
const checklistContainer = document.querySelector('#checklist-items');
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');
const help = document.querySelector('#help');
const helpDialog = document.querySelector('#help-dialog');

let currentStep = 0;

for (const item of checklistItems) {
  const label = document.createElement('label');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  const text = document.createElement('span');
  text.textContent = item;
  label.append(checkbox, text);
  checklistContainer.append(label);
}

function renderStep() {
  const step = steps[currentStep];
  const stepNumber = Math.min(currentStep + 1, steps.length);
  group.textContent = step?.group ?? '완료';
  progressText.textContent = `${stepNumber} / ${steps.length}단계`;
  progress.max = steps.length;
  progress.value = stepNumber;
  progress.setAttribute('aria-valuetext', progressText.textContent);
  title.textContent = step?.title ?? '여행 잘 다녀오세요!';
  action.textContent = step?.action ?? '';
  details.textContent = step?.details ?? '';
  action.hidden = !step;
  details.hidden = !step;
  checklist.hidden = currentStep !== 0;
  highlight.hidden = !step;
  highlightLabel.textContent = step?.highlight[0] ?? '';
  highlightValue.textContent = step?.highlight[1] ?? '';
  previous.hidden = currentStep === 0;
  next.hidden = !step;
}

function changeStep(offset) {
  currentStep = Math.max(0, Math.min(currentStep + offset, steps.length));
  renderStep();
  window.scrollTo(0, 0);
  title.focus({ preventScroll: true });
}

previous.addEventListener('click', () => changeStep(-1));
next.addEventListener('click', () => changeStep(1));
help.addEventListener('click', () => helpDialog.showModal());

renderStep();
