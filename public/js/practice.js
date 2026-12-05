function setupPractice({ getInfo, onComplete, onReturn }) {
  const dialog = document.querySelector('#practice-dialog');
  const heading = document.querySelector('#practice-title');
  const board = document.querySelector('#practice-board');
  const hint = document.querySelector('#practice-hint');
  const notes = document.querySelector('#practice-notes');
  const status = document.querySelector('#practice-status');
  const restart = document.querySelector('#practice-restart');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const checkinCount = 7;
  const bagDropCount = 6;
  let screens = [];
  let index = 0;
  let substep = false;
  let finished = false;
  let busy = false;
  let animationTimer;
  let opener;

  function practiceScreens(info) {
    const airline = info.airline || '연습 항공사';
    const choices = [...new Set(['대한항공', '아시아나항공', '제주항공', '진에어', '일본항공', airline])];
    return [
      {
        title: '항공사 고르기',
        tiles: choices.map((label) => [label, label === airline ? 'next' : null]),
        say: '탑승할 항공사 이름을 누르세요.',
        tip: '내 항공사가 화면에 없으면 카운터 직원에게 물어보세요.',
        warning: info.codeshare && '공동운항편은 키오스크가 안 될 수 있어요. 안 되면 항공사 카운터로 가세요.',
      },
      {
        title: '언어 고르기', tiles: [['한국어', 'next'], ['English', null]],
        say: '화면에서 한국어를 고르세요.',
        tip: '한국어를 선택하면 다음 안내도 한국어로 볼 수 있어요.',
      },
      {
        title: '예약 찾기', tiles: [['여권으로 찾기', 'next'], ['예약번호로 찾기', null]],
        say: '여권으로 찾기를 누르세요.',
        tip: '지원하는 기기에서는 여권을 스캔해 예약을 찾을 수 있어요.',
      },
      {
        title: '여권 올리기', hardware: 'scanner',
        say: '여권 사진면을 아래로 해서 화면 아래 스캐너에 올려 주세요.',
        tip: '기계에 표시된 여권 방향을 확인하세요.',
      },
      {
        title: '여정·좌석 확인', tiles: [['그대로 진행', 'next']],
        summary: [
          ['여행자', info.maskedTravelerName || '여행자'],
          ['편명', info.flightNumber || '연습 편명'],
          ['목적지', info.destination || '도착 도시'],
          ['연습 좌석', '18A'],
        ],
        say: '편명과 목적지를 확인하고, 좌석은 그대로 두셔도 돼요.',
        tip: '여정이 다르면 진행을 멈추고 항공사 직원에게 문의하세요.',
      },
      {
        title: '위험물 확인', tiles: [['확인했어요', 'next']],
        reminders: [
          '보조배터리는 1개당 160Wh 이하로 2개까지 휴대하세요. 부치는 짐에는 넣지 마세요.',
          '일반 라이터는 1개만 몸에 지니세요. 부치는 짐에 넣거나 토치 라이터를 가져가면 안 돼요.',
          '100mL가 넘는 용기의 물이나 화장품은 기내에 들고 탈 수 없어요.',
        ],
        say: '짐에 제한 물품이 있는지 확인하세요.',
        tip: '기내에 들고 갈 액체는 100mL 이하 용기에 담아 1L 투명 지퍼백에 넣으세요.',
      },
      {
        title: '탑승권 출력', hardware: 'slot', paper: '탑승권',
        say: '탑승권을 꼭 챙기세요. 부칠 짐이 있으면 셀프 백드랍으로 가세요.',
        tip: '탑승권의 편명과 탑승구를 확인하세요.',
      },
      {
        title: '탑승권과 여권 스캔', kind: 'scan-documents', hardware: 'scanner',
        say: () => substep ? '이번에는 여권 사진면을 스캐너에 대주세요.' : '탑승권 바코드를 스캐너에 대주세요.',
        tip: '안내에 따라 두 가지를 차례대로 스캔하세요.',
      },
      {
        title: '벨트 위에 짐 올리기', kind: 'load',
        say: '가방을 벨트 위에 눕혀서 한 번에 하나씩 올려 주세요.',
        tip: '끈이 긴 가방은 준비된 바구니에 넣으세요.',
      },
      {
        title: '수하물 규정 확인', kind: 'weigh', tiles: [['확인했어요', 'next']],
        say: '허용량을 넘으면 화면에 안내가 나와요. 그럴 땐 카운터로 가세요.',
        tip: '무료로 맡길 수 있는 무게는 항공권마다 달라요.',
      },
      {
        title: '수하물 태그 붙이기', kind: 'tag', paper: '수하물 태그',
        say: '태그를 그림 순서대로 붙여 보세요. 바코드가 잘 보이게 붙이세요.',
        tip: '붙인 태그가 떨어지지 않게 끝을 눌러 주세요.',
      },
      {
        title: '짐 보내기', kind: 'send', tiles: [['보내기', 'send']],
        say: '준비가 끝났다면 보내기를 누르세요.',
        tip: '벨트가 움직이는 동안 가방과 벨트에 손을 대지 마세요.',
      },
      {
        title: '확인증 받기', kind: 'receipt', hardware: 'slot', paper: '확인증',
        say: '작은 확인증이 나와요. 도착해서 짐을 찾을 때까지 보관하세요.',
        tip: '짐 검사가 끝날 때까지 현장 안내에 따라 근처에서 기다리세요.',
      },
    ];
  }

  function node(tag, parent, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    parent.append(element);
    return element;
  }

  function button(parent, label, action, className, spotlight = false) {
    const frame = spotlight ? node('div', parent, 'kiosk-spotlight') : parent;
    if (spotlight) {
      node('span', frame, 'kiosk-callout', '👆 여기를 누르세요').setAttribute('aria-hidden', 'true');
    }
    const control = node('button', frame, className, label);
    control.type = 'button';
    control.dataset.practiceAction = action || '';
    return control;
  }

  function hardware(parent, className, label, action) {
    const target = action
      ? button(parent, '', action, className, true)
      : node('div', parent, className);
    if (action) target.setAttribute('aria-label', label);
    else target.setAttribute('aria-hidden', 'true');
    return target;
  }

  function tagInstructions(parent) {
    const list = node('ol', parent, 'kiosk-tag-steps');
    for (const [kind, label] of [
      ['peel', '뒷면 스티커 떼기'], ['loop', '손잡이에 감기'], ['join', '끝끼리 붙이기'],
    ]) {
      const item = node('li', list);
      node('span', item, `kiosk-tag-diagram kiosk-tag-${kind}`).setAttribute('aria-hidden', 'true');
      node('span', item, '', label);
    }
  }

  function touchScreen(parent, screen, stepLabel) {
    const bezel = node('div', parent, 'kiosk-bezel');
    const touch = node('div', bezel, 'kiosk-touch');
    node('p', touch, 'kiosk-screen-counter', stepLabel);
    node('p', touch, 'kiosk-screen-title', screen.title);
    if (screen.summary) {
      const summary = node('dl', touch, 'kiosk-summary');
      for (const [key, value] of screen.summary) {
        node('dt', summary, '', key);
        node('dd', summary, '', value);
      }
    }
    if (screen.reminders) {
      const reminders = node('ul', touch, 'kiosk-reminders');
      for (const line of screen.reminders) node('li', reminders, '', line);
    }
    if (screen.kind === 'tag') tagInstructions(touch);
    const tiles = screen.kind === 'tag' && substep ? [['다 붙였어요', 'next']] : screen.tiles;
    if (tiles?.length) {
      const grid = node('div', touch, 'kiosk-tiles');
      for (const [label, intent] of tiles) button(grid, label, intent, 'kiosk-tile', Boolean(intent));
    }
    const nav = node('div', touch, 'kiosk-nav');
    button(nav, '이전', 'back', 'kiosk-nav-button').disabled = index === 0;
    button(nav, '취소', 'cancel', 'kiosk-nav-button');
  }

  function buildMachine(screen, stepLabel) {
    const bagDrop = index >= checkinCount;
    const machine = node('div', board, bagDrop ? 'kiosk-scene kiosk-scene-bag' : 'kiosk-scene');
    const body = node('div', machine, 'kiosk-body');
    touchScreen(body, screen, stepLabel);
    const lower = node('div', body, 'kiosk-lower');
    const scanAction = screen.hardware === 'scanner'
      ? screen.kind === 'scan-documents' && !substep ? 'scan-ticket' : 'scan-passport' : null;
    const scanner = hardware(lower, 'kiosk-scanner', scanAction === 'scan-ticket' ? '탑승권 바코드 스캔' : '여권 사진면을 스캐너에 올리기', scanAction);
    node('span', scanner, 'kiosk-light').setAttribute('aria-hidden', 'true');
    node('span', scanner, 'kiosk-scanner-label', '스캐너');
    node('span', scanner, 'kiosk-scan-object').setAttribute('aria-hidden', 'true');
    const printAction = screen.hardware === 'slot' ? bagDrop ? 'finish' : 'next' : null;
    const slot = hardware(lower, 'kiosk-slot', `${screen.paper || '인쇄물'} 챙기기`, printAction);
    node('span', slot, 'kiosk-slot-opening');
    node('span', slot, 'kiosk-slot-label', bagDrop ? screen.kind === 'receipt' ? '확인증 출력' : '태그 출력' : '탑승권 출력');
    if (screen.paper) {
      const paper = node('span', slot, 'kiosk-paper', screen.paper);
      node('span', paper, 'kiosk-barcode').setAttribute('aria-hidden', 'true');
    }
    if (bagDrop) {
      const platform = node('div', machine, 'kiosk-platform');
      const scale = node('div', platform, 'kiosk-scale');
      node('span', scale, 'kiosk-scale-label', '연습용 무게');
      const bagPresent = ['weigh', 'tag', 'send'].includes(screen.kind);
      node('span', scale, screen.kind === 'weigh' ? 'kiosk-digits kiosk-weighing' : 'kiosk-digits',
        bagPresent ? '18.4 kg' : '––.– kg');
      const beltAction = screen.kind === 'load' ? 'place-bag' : screen.kind === 'tag' && !substep ? 'attach-tag' : null;
      const belt = hardware(platform, 'kiosk-belt', beltAction === 'attach-tag' ? '가방 손잡이에 태그 붙이기' : '벨트 위에 가방 올리기', beltAction);
      node('span', belt, 'kiosk-belt-opening');
      const suitcase = node('span', belt, bagPresent ? 'kiosk-suitcase kiosk-bag-present' : 'kiosk-suitcase');
      if ((screen.kind === 'tag' && substep) || screen.kind === 'send') suitcase.classList.add('kiosk-tag-attached');
      node('span', belt, 'kiosk-belt-label', '수하물 벨트');
    }
    node('div', machine, 'kiosk-dim').setAttribute('aria-hidden', 'true');
  }

  function render({ preserveScroll = false } = {}) {
    const offset = dialog.scrollTop;
    board.replaceChildren();
    notes.replaceChildren();
    hint.textContent = '';
    status.textContent = '';
    heading.classList.toggle('visually-hidden', !finished);
    if (finished) {
      heading.textContent = '연습 완료!';
      node('p', board, '', '공항에서도 똑같이 하면 돼요. 막히면 언제든 [도와줘]를 누르세요.');
      button(board, '체크리스트로 돌아가기', 'return', 'next');
    } else {
      const screen = screens[index];
      const stepLabel = index < checkinCount
        ? `셀프 체크인 · ${index + 1}/${checkinCount}`
        : `셀프 백드랍 · ${index - checkinCount + 1}/${bagDropCount}`;
      heading.textContent = screen.title;
      buildMachine(screen, stepLabel);
      if (screen.warning) node('p', notes, 'highlight', screen.warning);
      node('p', notes, 'action', typeof screen.say === 'function' ? screen.say() : screen.say);
      node('p', notes, '', `실제 공항에서는 ${screen.tip}`);
    }
    heading.focus({ preventScroll: true });
    dialog.scrollTop = preserveScroll ? offset : 0;
  }

  function advance() {
    index++;
    substep = false;
    render();
  }

  function animatePart(control, className, callback) {
    busy = true;
    control.classList.add(className);
    animationTimer = setTimeout(() => {
      animationTimer = undefined;
      busy = false;
      if (dialog.open) callback();
    }, reducedMotion.matches ? 80 : 850);
  }

  function wrongPlace() {
    hint.textContent = '괜찮아요. 반짝이는 버튼을 눌러보세요.';
    if (!reducedMotion.matches) {
      board.animate?.([
        { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' },
      ], { duration: 230 });
    }
  }

  board.addEventListener('click', async (event) => {
    if (busy) return;
    const control = event.target.closest('button');
    switch (control?.dataset.practiceAction) {
      case 'next': advance(); break;
      case 'back':
        index--;
        substep = false;
        render();
        break;
      case 'cancel': dialog.close(); break;
      case 'scan-ticket':
        animatePart(control, 'kiosk-scanning-ticket', () => { substep = true; render({ preserveScroll: true }); });
        break;
      case 'scan-passport': animatePart(control, 'kiosk-scanning-passport', advance); break;
      case 'place-bag': animatePart(control, 'kiosk-loading', advance); break;
      case 'attach-tag':
        animatePart(control, 'kiosk-tagging', () => { substep = true; render({ preserveScroll: true }); });
        break;
      case 'send': animatePart(board.querySelector('.kiosk-belt'), 'kiosk-sending', advance); break;
      case 'finish':
      case 'return': {
        const returning = control.dataset.practiceAction === 'return';
        busy = true;
        if (!returning) status.textContent = '연습 완료를 저장하고 있어요…';
        const saved = await (returning ? onReturn() : onComplete());
        busy = false;
        if (!dialog.open) break;
        if (!saved) {
          status.textContent = returning ? '체크리스트를 열지 못했어요. 다시 눌러 주세요.'
            : '완료를 저장하지 못했어요. 다시 눌러 주세요.';
        } else if (returning) {
          dialog.close();
          document.querySelector('#step-title').focus();
        } else {
          finished = true;
          render();
        }
        break;
      }
      default: wrongPlace();
    }
  });

  function reset() {
    index = 0;
    substep = false;
    finished = false;
    screens = practiceScreens(getInfo());
    render();
  }

  restart.addEventListener('click', () => { if (!busy) reset(); });
  dialog.addEventListener('close', () => {
    if (animationTimer) {
      clearTimeout(animationTimer);
      animationTimer = undefined;
      busy = false;
    }
    if (opener?.isConnected && !opener.closest('[hidden]')) opener.focus();
  });
  return (control) => {
    if (dialog.open || busy) return;
    opener = control;
    dialog.showModal();
    reset();
  };
}
