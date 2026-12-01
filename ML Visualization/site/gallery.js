(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  const lessons = window.ML_LESSONS;
  const cards = document.getElementById('cards');
  const make = (tag, text, cls) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (cls) element.className = cls;
    return element;
  };
  function render() {
    const query = document.getElementById('topic-search').value.trim().toLowerCase();
    const selected = lessons.filter(lesson => (lesson.label + ' ' + lesson.focus).toLowerCase().includes(query));
    cards.replaceChildren();
    for (const lesson of selected) {
      const card = make('article', '', 'card'); card.dataset.lesson = lesson.id;
      const preview = make('a', '', 'preview'); preview.href = new URL(lesson.path, base);
      preview.setAttribute('aria-label', 'Open ' + lesson.label);
      const image = make('img'); image.src = new URL(lesson.image, base); image.alt = lesson.label + ' diagram'; image.loading = 'lazy';
      preview.append(image); card.append(preview);
      const body = make('div', '', 'card-body');
      body.append(make('span', String(lessons.indexOf(lesson) + 1).padStart(2, '0'), 'lesson-number'), make('h2', lesson.label), make('p', lesson.focus, 'focus'));
      const open = make('a', 'Open diagram', 'open-diagram'); open.href = preview.href;
      body.append(open); card.append(body); cards.append(card);
    }
    document.getElementById('count').textContent = selected.length + ' diagrams';
    document.body.dataset.ready = 'true';
  }
  document.getElementById('topic-search').addEventListener('input', render);
  render();
})();
