function renderJourney(container, groups, currentStep, completedSteps, onSelect) {
  const completed = new Set(completedSteps);
  container.replaceChildren(...groups.map((group) => {
    const here = group.steps.some(({ number }) => number === currentStep);
    const done = group.steps.length && group.steps.every(({ id }) => completed.has(id));
    const item = document.createElement('li');
    item.className = here ? 'journey-here' : done ? 'journey-done' : 'journey-upcoming';
    const card = document.createElement(onSelect ? 'button' : 'div');
    card.className = 'journey-node';
    if (onSelect) {
      card.type = 'button';
      card.addEventListener('click', () => onSelect(group.steps[0].number));
    }
    if (here) card.setAttribute('aria-current', 'step');
    const name = document.createElement('strong');
    name.textContent = `${group.icon} ${group.title}`;
    card.append(name);
    if (here || done) {
      const status = document.createElement('span');
      status.className = 'journey-state';
      status.textContent = here ? '📍 지금 여기' : '✅ 완료';
      card.append(status);
    }
    const steps = document.createElement('span');
    steps.className = 'journey-details';
    steps.textContent = group.steps.map(({ title }) => title).join(' → ');
    card.append(steps);
    if (group.time) {
      const time = document.createElement('span');
      time.className = 'journey-time';
      time.textContent = `${group.timeLabel} ${group.time}`;
      card.append(time);
    }
    item.append(card);
    return item;
  }));
}
