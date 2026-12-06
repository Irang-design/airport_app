function setupHelp({ button, askButton, tripUrl, getStep, getStepById, getStepNumber, canNotify }) {
  const dialog = document.querySelector('#help-dialog');
  const title = document.querySelector('#help-title');
  const menu = document.querySelector('#help-menu');
  const content = document.querySelector('#help-content');
  const status = document.querySelector('#help-status');
  const notify = menu.querySelector('[data-help="notify"]');
  const replyBanner = document.querySelector('#help-reply');
  const replyMessage = document.querySelector('#help-reply-message');
  const replyStaff = document.querySelector('#help-reply-staff');
  const replySeen = document.querySelector('#help-reply-seen');
  const replyStatus = document.querySelector('#help-reply-status');
  const waiting = document.querySelector('#help-waiting');
  const seenReplies = new Set();
  let replyState = { waiting: false, replies: [] };
  let visibleReply;
  let checkingReplies = false;
  let followupCheck = false;
  let dialogOpener = button;
  let mode = 'menu';
  let view = 0;
  let wakeLock;
  let wakeLockRequest;
  let notifying = false;

  function openView(name, heading) {
    mode = name;
    view++;
    title.textContent = heading;
    menu.hidden = name !== 'menu';
    content.hidden = name === 'menu';
    dialog.classList.toggle('staff-dialog', name === 'staff');
    content.replaceChildren();
    status.textContent = '';
    title.focus();
    return view;
  }

  async function keepScreenAwake() {
    if (!navigator.wakeLock || document.visibilityState !== 'visible'
      || mode !== 'staff' || !dialog.open || (wakeLock && !wakeLock.released) || wakeLockRequest) return;
    const requestedView = view;
    try {
      wakeLockRequest = navigator.wakeLock.request('screen');
      const lock = await wakeLockRequest;
      if (view !== requestedView || !dialog.open) await lock.release();
      else wakeLock = lock;
    } catch {
      // Some browsers or battery modes restrict Wake Lock.
    } finally {
      wakeLockRequest = null;
    }
  }

  function paragraph(text, parent = content) {
    const item = document.createElement('p');
    item.textContent = text;
    parent.append(item);
    return item;
  }

  function callLink(text, number, parent = content) {
    if (!/^\+?[0-9-]+$/.test(number ?? '')) return;
    const link = document.createElement('a');
    link.className = 'setup-open';
    link.href = `tel:${number}`;
    link.textContent = text;
    parent.append(link);
  }

  function smsLink(number, token, stepTitle) {
    if (!/^\+?\d{7,15}$/.test(number ?? '') || !/^[A-Za-z0-9_-]{43}$/.test(token ?? '')) return;
    const helperLink = new URL('/helper.html', window.location.origin);
    helperLink.searchParams.set('k', token);
    const text = `도와줘! 지금 ${stepTitle} 단계에서 막혔어. 내 화면 보기: ${helperLink.href}`;
    const appleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const link = document.createElement('a');
    link.className = 'setup-open';
    link.classList.add('primary-link');
    link.href = `sms:${number}${appleMobile ? '&' : '?'}body=${encodeURIComponent(text)}`;
    link.textContent = '💬 문자로 알리기';
    content.append(link);
  }

  async function showStaff(step) {
    const staffView = openView('staff', '직원에게 보여주기');
    const korean = paragraph(step.help.korean);
    korean.lang = 'ko';
    void keepScreenAwake();
    if (!step.help.needsJapanese) return;
    try {
      const response = await fetch(`${tripUrl}/help/${encodeURIComponent(step.id)}/translation`, { method: 'POST' });
      if (!response.ok) return;
      const translated = await response.json();
      if (view === staffView && dialog.open && translated.japanese) {
        const japanese = document.createElement('p');
        japanese.lang = 'ja';
        japanese.textContent = translated.japanese;
        korean.textContent = translated.korean;
        content.prepend(japanese);
      }
    } catch {
      // The Korean card is ready immediately and stays visible on failure.
    }
  }

  function showOfficial(step) {
    openView('official', '공식 도움 받기');
    for (const item of step.help.official) {
      const card = document.createElement('section');
      card.className = 'share-card';
      paragraph(item.text, card);
      if (item.phone) {
        paragraph(item.phone, card);
        callLink('전화 걸기', item.phone, card);
      }
      if (item.checkedOn || item.source) {
        const source = paragraph(item.checkedOn ? `확인 날짜 ${item.checkedOn}` : '', card);
        source.className = 'help-source';
        if (item.source) {
          const link = document.createElement('a');
          link.href = item.source;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = '공식 출처';
          if (item.checkedOn) source.append(' · ');
          source.append(link);
        }
      }
      content.append(card);
    }
  }

  function showAi() {
    const askView = openView('ai', 'AI에게 물어보기');
    content.append(document.querySelector('#ask-guide-template').content.cloneNode(true));
    const form = content.querySelector('form');
    const question = form.querySelector('textarea');
    const submit = form.querySelector('.ask-submit');
    const retry = form.querySelector('.ask-retry');
    const waitingForAnswer = form.querySelector('.ask-status');
    const answerBox = form.querySelector('.ask-answer');
    const examples = form.querySelectorAll('.ask-examples button');
    for (const example of examples) {
      example.addEventListener('click', () => {
        question.value = example.textContent.trim();
        question.focus();
      });
    }
    retry.addEventListener('click', () => form.requestSubmit());
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const text = question.value.trim();
      if (!text || submit.disabled) return;
      submit.disabled = true;
      question.readOnly = true;
      for (const example of examples) example.disabled = true;
      retry.hidden = true;
      answerBox.hidden = true;
      answerBox.replaceChildren();
      waitingForAnswer.textContent = '찾아보고 있어요…';

      try {
        const response = await fetch(`${tripUrl}/ask`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: text }),
        });
        if (!response.ok) throw new Error();
        const answer = await response.json();
        if (view !== askView || !dialog.open) return;
        for (const line of answer.lines) paragraph(line, answerBox);
        if (answer.sources.length) {
          const sources = document.createElement('ul');
          sources.className = 'ask-sources';
          sources.setAttribute('aria-label', '출처');
          for (const source of answer.sources) {
            const item = document.createElement('li');
            item.textContent = `${source.title} · ${source.organizations.join(', ')} · 확인 날짜 ${source.verifiedOn}`;
            sources.append(item);
          }
          answerBox.append(sources);
        }
        answerBox.hidden = false;
        waitingForAnswer.textContent = '';
      } catch {
        if (view !== askView || !dialog.open) return;
        waitingForAnswer.textContent = '답을 불러오지 못했어요.';
        retry.hidden = false;
      } finally {
        submit.disabled = false;
        question.readOnly = false;
        for (const example of examples) example.disabled = false;
      }
    });
  }

  async function notifyHelper(step, stepNumber) {
    if (notifying) return;
    notifying = true;
    const notifyView = openView('notify', '도와줄 사람에게 알리기');
    status.textContent = '도움 요청을 보내고 있어요…';
    try {
      const response = await fetch(`${tripUrl}/help-requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stepId: step.id, stepNumber }),
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      replyState = { ...replyState, waiting: true, helperName: result.helperName };
      renderReplies();
      void refreshReplies(true);
      if (view !== notifyView || !dialog.open) return;
      status.textContent = waitingMessage(result.helperName);
      smsLink(result.phone, result.smsHelperToken, step.title);
      if (result.phone) callLink('📞 전화하기', result.phone);
    } catch {
      if (view === notifyView && dialog.open) {
        status.textContent = '도움 요청을 보내지 못했어요. 닫고 다시 시도해 주세요.';
      }
    } finally {
      notifying = false;
    }
  }

  function waitingMessage(name) {
    return `${name ? `${name}님에게` : '도우미에게'} 알렸어요. 답장을 기다리고 있어요`;
  }

  function renderReplies() {
    const nextReply = replyState.replies.find(({ id }) => !seenReplies.has(id));
    waiting.hidden = !replyState.waiting;
    const pendingMessage = replyState.waiting ? waitingMessage(replyState.helperName) : '';
    if (waiting.textContent !== pendingMessage) waiting.textContent = pendingMessage;
    if (visibleReply?.id !== nextReply?.id) {
      replyStatus.textContent = '';
      if (nextReply && mode === 'notify' && dialog.open) dialog.close();
    }
    visibleReply = nextReply;
    replyBanner.hidden = !nextReply;
    const sender = replyState.helperName ? `${replyState.helperName}님이` : '도우미가';
    const messages = {
      call: '곧 전화할 거예요',
      staff: '직원에게 이 화면을 보여주래요',
      continue: '잘하고 있대요. 다음 단계로 가세요',
    };
    const message = nextReply ? `${sender} ${messages[nextReply.code] ?? nextReply.text}` : '';
    if (replyMessage.textContent !== message) replyMessage.textContent = message;
    replyStaff.hidden = nextReply?.code !== 'staff' || !(getStepById(nextReply.stepId) ?? getStep())?.help;
  }

  async function refreshReplies(afterSend = false) {
    if (checkingReplies) {
      followupCheck ||= afterSend;
      return;
    }
    checkingReplies = true;
    try {
      const response = await fetch(`${tripUrl}/help-requests`);
      if (response.ok) {
        const result = await response.json();
        if (!followupCheck) {
          replyState = result;
          renderReplies();
        }
      }
    } catch {
      // Leave the most recent status visible until the next check.
    } finally {
      checkingReplies = false;
      if (followupCheck) {
        followupCheck = false;
        void refreshReplies();
      }
    }
  }

  replySeen.addEventListener('click', async () => {
    if (!visibleReply || replySeen.disabled) return;
    const { id } = visibleReply;
    replySeen.disabled = true;
    try {
      const response = await fetch(`${tripUrl}/help-requests/${encodeURIComponent(id)}/seen`, { method: 'POST' });
      if (!response.ok) throw new Error();
      const restoreFocus = document.activeElement === replySeen;
      seenReplies.add(id);
      renderReplies();
      if (restoreFocus && !visibleReply) document.querySelector('#step-title').focus();
    } catch {
      replyStatus.textContent = '답장을 확인 처리하지 못했어요. 다시 시도해 주세요.';
    } finally {
      replySeen.disabled = false;
    }
  });

  replyStaff.addEventListener('click', () => {
    const step = getStepById(visibleReply?.stepId) ?? getStep();
    if (!step?.help || dialog.open) return;
    dialogOpener = replyStaff;
    dialog.showModal();
    void showStaff(step);
  });

  button.addEventListener('click', () => {
    if (!getStep()?.help) return;
    dialogOpener = button;
    notify.hidden = !canNotify();
    dialog.showModal();
    openView('menu', '도와줘');
  });
  askButton.addEventListener('click', () => {
    dialogOpener = askButton;
    dialog.showModal();
    showAi();
  });
  menu.addEventListener('click', (event) => {
    const option = event.target.closest('button[data-help]')?.dataset.help;
    const step = getStep();
    if (!step?.help) return;
    if (option === 'staff') void showStaff(step);
    if (option === 'ai') showAi();
    if (option === 'official') showOfficial(step);
    if (option === 'notify' && canNotify()) void notifyHelper(step, getStepNumber());
  });
  dialog.addEventListener('close', () => {
    view++;
    mode = 'menu';
    wakeLock?.release().catch(() => {});
    wakeLock = null;
    if (!dialogOpener.hidden) dialogOpener.focus();
  });
  document.addEventListener('visibilitychange', keepScreenAwake);

  return () => {
    if (!canNotify()) return;
    void refreshReplies();
    setInterval(refreshReplies, 15_000);
  };
}
