function setupPractice({ getInfo, onComplete, onReturn }) {
  const dialog = document.querySelector('#practice-dialog');
  const heading = document.querySelector('#practice-title');
  const count = document.querySelector('#practice-count');
  const board = document.querySelector('#practice-board');
  const hint = document.querySelector('#practice-hint');
  const notes = document.querySelector('#practice-notes');
  const status = document.querySelector('#practice-status');
  const restart = document.querySelector('#practice-restart');
  let index = 0;
  let korean = false;
  let finished = false;
  let busy = false;
  let opener;
  let screens = [];
  let animationTimer;

  const options = {
    language: { label: '한국어', action: 'language' },
    next: { label: '다음', action: 'next' },
  };

  function makeScreens(info) {
    const airlines = ['대한항공', '아시아나항공', '제주항공', '진에어', '일본항공'];
    const airline = info.airline || '연습 항공사';
    return [
      {
        title: '체크인 시작하기', say: '한국어를 선택하고 체크인 시작을 누르세요.',
        tip: '공항 안내판에서 탑승할 항공편의 항공사를 확인하세요.',
        warning: info.codeshare ? '공동운항편은 키오스크가 안 될 수 있어요. 안 되면 항공사 카운터로 가세요.' : '',
        buttons: () => korean
          ? [{ label: '체크인 시작', action: 'next' }]
          : [options.language, { label: 'English' }, { label: '체크인 시작' }],
      },
      {
        title: '항공사 고르기', say: '탑승할 항공사 이름을 눌러 주세요.',
        tip: '내 항공사가 화면에 없으면 항공사 카운터 직원에게 물어보세요.',
        buttons: [...new Set([...airlines, airline])].map((label) => ({ label, action: label === airline ? 'next' : null })),
      },
      {
        title: '여권 올리기', visual: 'passport',
        say: '여권 사진이 있는 면을 아래로 해서 스캐너에 올려주세요.',
        tip: '기계에 표시된 여권 방향을 확인하세요.',
        buttons: [{ label: '여권 올려놓기', action: 'next' }],
      },
      {
        title: '내 예약 확인하기', display: `${info.maskedTravelerName || '여행자'} · ${info.flightNumber || '연습 편명'}`,
        say: '이름과 편명을 확인한 뒤 맞으면 눌러 주세요.',
        tip: '정보가 다르면 진행을 멈추고 항공사 직원에게 문의하세요.',
        buttons: [{ label: '맞아요', action: 'next' }, { label: '다시 확인' }],
      },
      {
        title: '좌석 확인하기', say: '좌석은 그대로 두셔도 돼요.',
        tip: '좌석 변경 가능 여부는 항공사와 예약 조건에 따라 달라요.',
        buttons: [options.next],
      },
      {
        title: '짐에 넣으면 안 되는 물건 확인하기',
        display: [
          '보조배터리는 1개당 160Wh 이하로 2개까지 휴대할 수 있어요. 부치는 짐에 넣으면 안 돼요.',
          '일반 라이터는 1개만 몸에 지니세요. 부치는 짐에 넣거나 토치 라이터를 가져가면 안 돼요.',
          '100mL가 넘는 용기의 물이나 화장품은 기내에 들고 탈 수 없어요.',
        ],
        say: '내 짐에 해당하는 품목이 있는지 확인하세요.',
        tip: '기내에 들고 갈 액체는 100mL 이하 용기에 담아 1L 투명 지퍼백에 넣으세요.',
        buttons: [{ label: '확인했어요', action: 'next' }],
      },
      {
        title: '부칠 짐 개수 고르기', say: '공항에서 부칠 가방의 개수를 골라 보세요.',
        tip: '기내에 직접 들고 탈 가방은 부칠 짐에 포함하지 않아요.',
        buttons: [0, 1, 2].map((number) => ({ label: `${number}개`, action: 'next' })),
      },
      {
        title: '탑승권과 짐표 받기', visual: 'tickets',
        say: '탑승권과 짐표(수하물 태그)가 나와요. 둘 다 챙기세요.',
        tip: '부칠 짐이 없으면 짐표는 필요 없어요. 기계나 항공사에 따라 짐표는 짐을 부칠 때 받을 수도 있어요.',
        buttons: [{ label: '챙겼어요 · 셀프 백드랍 연습하기', action: 'next' }],
      },
      {
        title: '탑승권 스캔하기', visual: 'tickets',
        say: '탑승권 바코드를 스캐너에 대주세요.',
        tip: '기계에서 여권을 요청하면 여권 사진면도 스캔하세요.',
        buttons: [{ label: '탑승권 대기', action: 'next' }],
      },
      {
        title: '벨트 위에 짐 올리기', visual: 'suitcase',
        say: '가방을 바퀴가 위로 가게 눕혀서 벨트 위에 올려주세요. 손잡이는 넣어주세요.',
        tip: '가방은 한 번에 하나씩 올리고, 기계에 적힌 방향을 따르세요.',
        buttons: [{ label: '짐 올려놓기', action: 'next' }],
      },
      {
        title: '짐 무게 확인하기', display: '연습용 무게 18kg · 통과',
        say: '무게가 넘으면 화면에 안내가 나와요. 짐을 줄이거나 항공사 카운터로 가면 돼요.',
        tip: '무료로 부칠 수 있는 무게는 항공권마다 달라요.',
        buttons: [{ label: '확인했어요', action: 'next' }],
      },
      {
        title: '가방에 짐표 붙이기', visual: 'tag',
        say: '그림 순서대로 짐표를 붙여 보세요.',
        tip: '가방에 붙인 뒤 바코드가 잘 보이는지 확인하세요.',
        buttons: [{ label: '다 붙였어요', action: 'next' }],
      },
      {
        title: '짐 보내기', visual: 'belt', say: '확인했다면 보내기를 눌러 주세요.',
        tip: '벨트가 움직이는 동안 가방이나 벨트를 만지지 마세요.',
        buttons: [{ label: '보내기', action: 'belt' }],
      },
      {
        title: '짐표 영수증 챙기기', visual: 'receipt',
        say: '작은 짐표 영수증이 나와요. 짐을 찾을 때 필요하니 꼭 보관하세요.',
        tip: '짐을 부친 뒤 검사가 끝날 때까지 현장 안내에 따라 근처에서 기다리세요.',
        buttons: [{ label: '연습 완료하기', action: 'finish' }],
      },
    ];
  }

  function text(tag, value, parent, className) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = value;
    parent.append(element);
    return element;
  }

  function visual(name) {
    if (name === 'tag') {
      const illustrated = document.createElement('ol');
      illustrated.className = 'practice-tags';
      for (const [icon, label] of [
        ['🏷️', '짐표 뒷면 스티커 떼기'],
        ['🧳', '가방 손잡이에 감기'],
        ['🔗', '끝끼리 붙이기'],
      ]) {
        const item = document.createElement('li');
        text('span', icon, item, 'practice-icon').setAttribute('aria-hidden', 'true');
        text('span', label, item);
        illustrated.append(item);
      }
      board.append(illustrated);
    } else if (name) {
      const icons = { passport: '🛂', tickets: '🎫', suitcase: '🧳', belt: '🧳', receipt: '🧾' };
      const illustration = text('div', '', board, `practice-visual practice-visual-${name}`);
      text('span', icons[name], illustration);
      illustration.setAttribute('aria-hidden', 'true');
    }
  }

  function render() {
    board.replaceChildren();
    notes.replaceChildren();
    hint.textContent = '';
    status.textContent = '';
    restart.disabled = busy;
    if (finished) {
      heading.textContent = '연습 완료!';
      count.textContent = '';
      text('p', '공항에서도 똑같이 하면 돼요. 막히면 언제든 [도와줘]를 누르세요.', board);
      addButton(board, { label: '체크리스트로 돌아가기', action: 'return' });
    } else {
      const screen = screens[index];
      heading.textContent = screen.title;
      count.textContent = index < 8 ? `셀프 체크인 · ${index + 1}/8` : `셀프 백드랍 · ${index - 7}/6`;
      if (screen.warning) text('p', screen.warning, board, 'highlight');
      visual(screen.visual);
      for (const line of [screen.display].flat().filter(Boolean)) text('p', line, board);
      const buttons = document.createElement('div');
      buttons.className = 'practice-buttons';
      text('span', '👆 여기를 누르세요', buttons, 'practice-callout');
      for (const option of typeof screen.buttons === 'function' ? screen.buttons() : screen.buttons) {
        addButton(buttons, option);
      }
      board.append(buttons);
      text('p', screen.say, notes, 'action');
      text('p', `실제 공항에서는 ${screen.tip}`, notes);
    }
    heading.focus({ preventScroll: true });
    dialog.scrollTop = 0;
  }

  function addButton(parent, { label, action }) {
    const button = text('button', label, parent, action ? 'next practice-target' : 'previous');
    button.type = 'button';
    button.dataset.practiceAction = action || '';
  }

  function wrongPlace() {
    hint.textContent = '괜찮아요. 반짝이는 버튼을 눌러보세요.';
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      board.animate?.([
        { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' },
      ], { duration: 230 });
    }
  }

  board.addEventListener('click', async (event) => {
    if (busy) return;
    const action = event.target.closest('button')?.dataset.practiceAction;
    if (!action) return wrongPlace();
    if (action === 'return') {
      busy = true;
      const saved = await onReturn();
      busy = false;
      if (saved) dialog.close();
      else if (dialog.open) status.textContent = '체크리스트를 열지 못했어요. 다시 눌러 주세요.';
      return;
    }
    if (action === 'finish') {
      busy = true;
      status.textContent = '연습 완료를 저장하고 있어요…';
      const saved = await onComplete();
      busy = false;
      if (!dialog.open) return;
      if (!saved) {
        status.textContent = '완료를 저장하지 못했어요. 다시 눌러 주세요.';
        return;
      }
      finished = true;
    } else if (action === 'belt') {
      busy = true;
      board.querySelector('.practice-visual-belt').classList.add('practice-belt-moving');
      animationTimer = setTimeout(() => {
        animationTimer = undefined;
        busy = false;
        index++;
        if (dialog.open) render();
      }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 150 : 850);
      return;
    } else if (action === 'language') {
      korean = true;
    } else {
      index++;
    }
    render();
  });

  function reset() {
    index = 0;
    korean = false;
    finished = false;
    screens = makeScreens(getInfo());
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
  return (button) => {
    if (dialog.open || busy) return;
    opener = button;
    dialog.showModal();
    reset();
  };
}
