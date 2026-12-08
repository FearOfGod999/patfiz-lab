'use strict';

const main = document.querySelector('#content');
const modal = document.querySelector('#modal');
const passMark = 70;
const bankRevision = 4;
const quizletSource = ['https://quizlet.com/ru/753389509/пвб-иммунодефициты-и-опухоли-flash-cards/', 'Quizlet'];
const questions = new Map(bank.questions.map(question => [question.id, question]));
const cases = new Map(bank.cases.map(item => [item.id, item]));
const sessionSizes = [10, 30, questions.size];
const storageKey = 'patfiz-lab-v1';
let cache;
try { cache = JSON.parse(localStorage.getItem(storageKey)); } catch { cache = null; }
const savedSize = cache?.settings?.size;
const restoredSize = Number.isInteger(savedSize) ? Math.min(savedSize, questions.size) : null;
const state = {
  settings: { size: validSessionSize(restoredSize) ? restoredSize : sessionSizes[0] },
  attempt: restoreAttempt(cache?.attempt),
  best: cache?.best ?? null,
  learned: new Set(cache?.learned ?? []),
  review: 'all',
  caseFilter: 'all',
  search: '',
  deck: [],
  revealed: false,
};

function restoreAttempt(attempt) {
  if (!attempt) return null;
  if (!attempt.entries.some(entry => entry.id === 27) && !attempt.original?.some(entry => entry.id === 27)) return attempt;

  // Both ATM questions used the same answer letters. Keep one item in saved attempts,
  // preferring an answer explicitly given to the retained question.
  const retainedId = id => id === 27 ? 67 : id;
  function mergeEntries(entries) {
    const merged = new Map();
    for (const entry of entries) {
      const id = retainedId(entry.id);
      const previous = merged.get(id);
      if (!previous || (entry.answer != null && (previous.answer == null || entry.id === 67))) {
        merged.set(id, { ...entry, id });
      }
    }
    return [...merged.values()];
  }
  const entries = mergeEntries(attempt.entries);
  const currentId = retainedId(attempt.entries[attempt.index].id);
  const index = entries.findIndex(entry => entry.id === currentId);
  return { ...attempt, entries, index, original: attempt.original ? mergeEntries(attempt.original) : attempt.original };
}

const iconPaths = {
  tests: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 9h6m-6 4h6m-6 4h3"/>',
  cases: '<path d="M3 8a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 14h6m-3-3v6"/>',
  cards: '<rect x="6" y="8" width="14" height="12" rx="2"/><path d="M4 16V6a2 2 0 0 1 2-2h11m-7 9h6m-6 3h4"/>',
  right: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  left: '<path d="M20 12H5m6 6-6-6 6-6"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  shuffle: '<path d="M3 7h3c4 0 6 10 10 10h4m-3-3 3 3-3 3M3 17h3c1.2 0 2.2-.9 3.2-2.2m4.6-5.6C14.8 7.9 15.8 7 17 7h3m-3-3 3 3-3 3"/>',
  sliders: '<path d="M4 7h4m4 0h8M4 17h8m4 0h4"/><circle cx="10" cy="7" r="2"/><circle cx="14" cy="17" r="2"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  repeat: '<path d="M20 10a8 8 0 1 0-1.6 7.7M20 4v6h-6"/>',
  eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
};
function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name]}</svg>`;
}
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
function save() {
  const { settings, attempt, best, learned } = state;
  try { localStorage.setItem(storageKey, JSON.stringify({ settings, attempt, best, learned: [...learned] })); } catch { /* The current session remains usable. */ }
}
function shuffled(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
function plural(count, forms) {
  if (count % 100 >= 11 && count % 100 <= 14) return forms[2];
  if (count % 10 === 1) return forms[0];
  if (count % 10 >= 2 && count % 10 <= 4) return forms[1];
  return forms[2];
}
const questionNoun = count => plural(count, ['вопрос', 'вопроса', 'вопросов']);
const taskNoun = count => plural(count, ['задача', 'задачи', 'задач']);
const cardNoun = count => plural(count, ['карточка', 'карточки', 'карточек']);
function position(current, total) {
  return `${String(current).padStart(2, '0')} <span>/</span> ${String(total).padStart(2, '0')}`;
}
function route() {
  if (location.hash === '#tests/review') return { tab: 'tests', review: true };
  const match = /^#(tests|cases|cards)(?:\/(\d+))?$/.exec(location.hash);
  return { tab: match?.[1] ?? 'tests', id: Number(match?.[2]) || null };
}
function announce(text) { document.querySelector('#announcement').textContent = text; }
function setView(html, { focus = false, animate = true } = {}) {
  main.innerHTML = `<div class="screen${animate ? ' enter' : ''}">${html}</div>`;
  if (focus) main.querySelector('[data-focus]')?.focus({ preventScroll: true });
}
function goTop() { window.scrollTo({ top: 0, behavior: 'instant' }); }
function updateView(focus = false) {
  const { tab, id, review } = route();
  document.querySelectorAll('[data-tab]').forEach(link => {
    if (link.dataset.tab === tab) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (tab === 'cases') return id && cases.has(id) ? renderCase(cases.get(id), focus) : renderCases(focus);
  if (tab === 'cards') {
    resetDeck(id);
    return renderCard(focus);
  }
  if (state.attempt?.done) return review ? renderReview(focus) : renderResult(focus);
  if (review) history.replaceState(null, '', '#tests');
  if (state.attempt) return renderQuiz(focus);
  return renderHome(focus);
}
function validSessionSize(size) {
  return Number.isInteger(size) && size >= 1 && size <= questions.size;
}
function renderHome(focus = false) {
  const { size } = state.settings;
  const custom = !sessionSizes.includes(size);
  setView(`
    <section class="hero" aria-labelledby="page-title">
      <div class="hero-image" aria-hidden="true"></div><div class="hero-frame" aria-hidden="true"></div>
      <div class="hero-content">
        <p class="hero-topic">Иммунодефициты и опухолевый рост</p>
        <h1 id="page-title" data-focus tabindex="-1">Патофизиология<br><span>на практике</span></h1>
        <p class="hero-text">Проверьте себя на тестах, разберите клинические задачи и повторите механизмы перед модулем.</p>
        <div class="hero-meta" aria-label="Содержание и проходной балл">
          <span><b>${questions.size}</b> вопросов</span><span><b>${cases.size}</b> задач</span><span><b>${passMark}/100</b> порог</span>
        </div>
      </div>
    </section>
    <div class="home-grid">
      <section class="panel setup" aria-labelledby="setup-title">
        <div class="panel-title"><span class="tile">${icon('sliders')}</span><div><h2 id="setup-title">Настройте тест</h2><p>Вопросы из ${sourceLink(quizletSource)} и PDF «3 Патфиз»</p></div></div>
        <form id="settings">
          <fieldset class="size-set"><legend>Количество вопросов</legend><div class="segment">
            ${sessionSizes.map(count => `<label><input type="radio" name="size" value="${count}" ${size === count ? 'checked' : ''}><span>${count === questions.size ? `Весь банк <b>${count}</b>` : count}</span></label>`).join('')}
            <label><input type="radio" name="size" value="custom" ${custom ? 'checked' : ''}><span>Своё</span></label>
          </div>
          <div class="custom-size" ${custom ? '' : 'hidden'}>
            <label for="custom-size">Своё количество</label>
            <div class="custom-size-field"><input type="number" id="custom-size" name="customSize" inputmode="numeric" min="1" max="${questions.size}" step="1" required aria-describedby="size-range" ${custom ? `value="${size}"` : 'disabled'}><span id="size-range">От 1 до ${questions.size}</span></div>
          </div></fieldset>
          <p class="shuffle-note">${icon('shuffle')} Вопросы и варианты ответов перемешиваются при каждом запуске.</p>
          <div class="setup-footer"><button type="submit" class="button primary">Начать тест ${icon('right')}</button>${state.best == null ? '' : `<span class="muted best">Лучший балл <strong>${state.best}/100</strong></span>`}</div>
        </form>
      </section>
      <aside class="study-links" aria-labelledby="study-title">
        <h2 id="study-title">Разобрать и запомнить</h2>
        <a class="study-link" href="#cases"><span class="tile violet">${icon('cases')}</span><span><strong>Ситуационные задачи</strong><small>${cases.size} задач с решениями</small></span>${icon('chevron')}</a>
        <a class="study-link" href="#cards"><span class="tile amber">${icon('cards')}</span><span><strong>Карточки механизмов</strong><small>${state.learned.size ? `Запомнили ${state.learned.size} из ${flashcards.length}` : `${flashcards.length} ${cardNoun(flashcards.length)} для повторения`}</small></span>${icon('chevron')}</a>
      </aside>
    </div>`, { focus });
}
function startAttempt({ ids = null, retry = false, original = null } = {}) {
  const pool = ids ?? [...questions.keys()];
  const order = shuffled(pool);
  const selected = ids ? order : order.slice(0, state.settings.size);
  state.attempt = {
    entries: selected.map(id => ({
      id,
      options: shuffled(questions.get(id).options.map(option => option.key)),
      answer: null,
    })),
    index: 0,
    revision: bankRevision,
    retry,
    original,
    done: false,
  };
  save();
  renderQuiz(true);
  goTop();
}
function renderQuiz(focus = false) {
  const { entries, index } = state.attempt;
  const entry = entries[index];
  const question = questions.get(entry.id);
  const answered = entries.filter(item => item.answer !== null).length;
  const last = index === entries.length - 1;
  const navigator = main.querySelector('.question-jump');
  const expanded = navigator?.open;
  const scroll = navigator?.querySelector('.question-grid').scrollTop ?? 0;
  setView(`
    <div class="quiz-top"><button class="text-button" data-action="ask-reset">${icon('left')} Настройки теста</button><button class="button quiet" data-action="ask-finish">Завершить тест</button></div>
    <div class="exam-grid">
      <section class="panel exam-panel" aria-labelledby="question-title">
        <div class="exam-meta"><span class="muted">Вопрос</span><b class="counter">${position(index + 1, entries.length)}</b></div>
        ${state.attempt.revision !== bankRevision ? '<p class="revision-note">Банк обновлён. Ответы проверяются по актуальным ключам.</p>' : ''}
        <h1 id="question-title" class="question-title" data-focus tabindex="-1">${escapeHTML(question.prompt)}</h1>
        <div class="answer-list" aria-label="Варианты ответа">
          ${entry.options.map(key => {
            const option = question.options.find(item => item.key === key);
            const selected = key === entry.answer;
            const status = entry.checked && (key === question.key ? 'correct' : selected ? 'wrong' : '');
            return `<button class="answer${status ? ` answer-${status}` : ''}" data-answer="${key}" aria-pressed="${selected}" ${entry.checked ? 'disabled' : ''}><span class="answer-letter">${escapeHTML(option.label)}</span><span>${escapeHTML(option.text)}${status ? `<small class="answer-status">${status === 'correct' ? 'Ответ по ключу' : 'Ваш выбор'}</small>` : ''}</span><span class="answer-mark">${icon(status === 'wrong' ? 'close' : 'check')}</span></button>`;
          }).join('')}
        </div>
        ${entry.checked ? renderFeedback(entry, question) : ''}
        <div class="exam-controls"><button class="button quiet" data-action="previous" ${index === 0 ? 'disabled' : ''}>${icon('left')} Назад</button>
          <button class="button primary" data-action="next">${entry.checked ? (last ? 'К результатам' : 'Следующий вопрос') : 'Дальше'} ${icon('right')}</button></div>
      </section>
      <aside class="panel progress-panel" aria-label="Прогресс теста">
        <div class="progress-head"><strong>Прогресс</strong><span id="answered-count">${answered} / ${entries.length}</span></div>
        <progress id="quiz-progress" value="${answered}" max="${entries.length}" aria-label="Дано ответов"></progress>
        <details class="question-jump" ${expanded ? 'open' : ''}><summary>Все вопросы ${icon('down')}</summary>
          <div class="question-legend"><span class="correct">${icon('check')} Верно</span><span class="wrong">${icon('close')} Ошибка</span></div>
          <div class="question-grid">${entries.map((item, i) => {
            const status = questionJumpStatus(item);
            return `<button aria-label="${questionJumpLabel(i, status)}" ${i === index ? 'aria-current="step"' : ''} data-status="${status}" data-question="${i}">${i + 1}${status === 'correct' || status === 'wrong' ? icon(status === 'correct' ? 'check' : 'close') : ''}</button>`;
          }).join('')}</div>
        </details>
      </aside>
    </div>`, { focus });
  if (expanded) {
    const grid = main.querySelector('.question-grid');
    grid.scrollTop = scroll;
    const bounds = grid.getBoundingClientRect();
    const current = grid.querySelector('[aria-current]').getBoundingClientRect();
    if (current.top < bounds.top) grid.scrollTop += current.top - bounds.top;
    if (current.bottom > bounds.bottom) grid.scrollTop += current.bottom - bounds.bottom;
  }
}
function questionJumpStatus(entry) {
  return entry.checked ? answerStatus(entry) : entry.answer === null ? 'unanswered' : 'pending';
}
function questionJumpLabel(index, status) {
  const label = { ...reviewLabels, unanswered: 'Ещё без ответа', pending: 'Ответ выбран, проверка впереди' };
  return `Вопрос ${index + 1}. ${label[status]}`;
}
function renderFeedback(entry, question) {
  const status = answerStatus(entry);
  return `<div class="quiz-feedback ${status}" role="region" aria-labelledby="feedback-title" tabindex="-1" id="quiz-feedback"><div class="feedback-title" id="feedback-title">${icon(status === 'correct' ? 'check' : status === 'wrong' ? 'close' : 'tests')} ${reviewLabels[status]}</div>${renderExplanation(question)}</div>`;
}
function nextQuestion() {
  const { entries, index } = state.attempt;
  const entry = entries[index];
  if (entry.checked) {
    if (index === entries.length - 1) return askFinish();
    return moveQuestion(index + 1);
  }
  entry.checked = true;
  save();
  renderQuiz();
  const feedback = document.querySelector('#quiz-feedback');
  feedback.focus({ preventScroll: true });
  feedback.scrollIntoView({ block: 'nearest' });
}
function selectAnswer(key) {
  const { entries, index } = state.attempt;
  const entry = entries[index];
  if (entry.checked) return;
  entry.answer = entry.answer === key ? null : key;
  main.querySelectorAll('[data-answer]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.answer === entry.answer)));
  const answered = entries.filter(item => item.answer !== null).length;
  document.querySelector('#answered-count').textContent = `${answered} / ${entries.length}`;
  document.querySelector('#quiz-progress').value = answered;
  const questionButton = main.querySelector(`[data-question="${index}"]`);
  const status = questionJumpStatus(entry);
  questionButton.dataset.status = status;
  questionButton.setAttribute('aria-label', questionJumpLabel(index, status));
  save();
}
function moveQuestion(index) {
  const attempt = state.attempt;
  if (index < 0 || index >= attempt.entries.length || index === attempt.index) return;
  attempt.index = index;
  save();
  renderQuiz(true);
  goTop();
}
function evaluation() {
  const entries = state.attempt.entries;
  const correct = entries.filter(entry => answerStatus(entry) === 'correct').length;
  const total = entries.length;
  const score = Math.floor((correct * 100) / total);
  return { correct, total, score, passed: correct * 100 >= passMark * total };
}
function finishAttempt() {
  if (modal.open) modal.close();
  const result = evaluation();
  state.attempt.done = true;
  if (!state.attempt.retry) state.best = Math.max(state.best ?? 0, result.score);
  state.review = 'all';
  save();
  renderResult(true);
  goTop();
  if (!result.passed) showFailure(result.score);
}
function renderResult(focus = false) {
  const { correct, total, score, passed } = evaluation();
  const minimum = Math.ceil(total * passMark / 100);
  const hasMistakes = mistakeIds().length > 0;
  setView(`
    <section class="panel result ${passed ? 'passed' : 'failed'}" aria-labelledby="result-title">
      <div class="result-copy"><div class="result-status">${icon(passed ? 'check' : 'close')} ${passed ? 'Порог достигнут' : 'Ниже проходного'}</div>
        <h1 id="result-title" data-focus tabindex="-1">${passed ? 'Тест сдан' : 'Тест не сдан'}</h1>
        <p>${correct} из ${total} ответов верны. Для зачёта нужно не менее ${minimum}.</p>
        ${state.attempt.revision !== bankRevision ? '<p class="revision-note">Результат рассчитан по актуальным ключам.</p>' : ''}
        <div class="result-actions">
          <a class="button primary" href="#tests/review">${icon('tests')} Посмотреть ответы</a>
          <button class="button quiet" data-action="retry-mistakes" ${hasMistakes ? '' : 'disabled aria-describedby="no-mistakes"'}>${icon('repeat')} Повторить ошибки</button>
          <button class="button quiet" data-action="restart-attempt">Пройти тест заново ${icon('right')}</button>
          <button class="text-button" data-action="reset">${icon('left')} На главную</button>
        </div>
        ${hasMistakes ? '' : '<p class="result-note" id="no-mistakes">Неверных ответов для повторения нет.</p>'}
      </div><div class="result-number" aria-label="${score} баллов из 100"><b>${score}</b><span>/ 100</span></div>
    </section>`, { focus });
}
const reviewLabels = { correct: 'Верно', wrong: 'Неверно', skipped: 'Без ответа' };
const reviewFilters = { all: 'Все', correct: 'Верные', wrong: 'Ошибки', skipped: 'Без ответа' };
function answerStatus(entry) {
  if (entry.answer === null) return 'skipped';
  return questions.get(entry.id).key === entry.answer ? 'correct' : 'wrong';
}
function mistakeIds() {
  return state.attempt.entries.filter(entry => answerStatus(entry) === 'wrong').map(entry => entry.id);
}
function renderExplanation(question) {
  const text = answerExplanations[question.id];
  const note = sourceNotes[question.id];
  return `<div class="answer-explanation">${note ? `<p class="source-note"><strong>Примечание к ключу</strong> ${escapeHTML(note)}</p>` : ''}<p>${escapeHTML(text)}</p>${sourceLink(explanationReferences[question.id])}</div>`;
}
function sourceLink(reference) {
  if (!reference) return '';
  const [url, label] = reference;
  return `<a href="${escapeHTML(url)}" target="_blank" rel="noopener">${escapeHTML(label)}</a>`;
}
function renderReview(focus = false) {
  const { correct, total, score } = evaluation();
  const skipped = state.attempt.entries.filter(entry => entry.answer === null).length;
  const counts = { all: total, correct, wrong: total - correct - skipped, skipped };
  setView(`<section class="result-review" aria-labelledby="review-title">
    <a class="text-button back" href="#tests">${icon('left')} К результату</a>
    <div class="section-intro"><h1 id="review-title" data-focus tabindex="-1">Разбор ответов</h1><p>${score}/100 баллов. Верных ответов ${correct} из ${total}. Откройте вопрос, чтобы увидеть ответ и объяснение.</p>${state.attempt.revision !== bankRevision ? '<p>Эта попытка начата до обновления. В разборе показаны актуальные формулировки и ключи.</p>' : ''}</div>
    <div class="filters review-filters" aria-label="Показывать ответы">${Object.entries(reviewFilters).map(([value, label]) => `<button class="chip" data-review="${value}" aria-pressed="${state.review === value}">${label} <b>${counts[value]}</b></button>`).join('')}</div>
    <div id="review-list"></div>
    </section>`, { focus });
  refreshReview();
}
function refreshReview() {
  const rows = state.attempt.entries.map((entry, i) => {
    const question = questions.get(entry.id);
    const status = answerStatus(entry);
    if (state.review !== 'all' && state.review !== status) return '';
    const answer = question.options.find(option => option.key === entry.answer)?.text;
    const key = question.options.find(option => option.key === question.key);
    return `<details class="review-item"><summary><span class="review-mark ${status}">${icon(status === 'correct' ? 'check' : status === 'wrong' ? 'close' : 'tests')}</span><span class="review-question"><span class="review-verdict ${status}">${reviewLabels[status]}</span><span><b>${i + 1}.</b> ${escapeHTML(question.prompt)}</span>${answer ? `<small><strong>Ваш ответ</strong> ${escapeHTML(answer)}</small>` : ''}</span>${icon('down')}</summary>
      <div class="review-detail"><p><strong>Ответ по ключу ${escapeHTML(key.label)}</strong> ${escapeHTML(key.text)}</p>${renderExplanation(question)}</div></details>`;
  }).join('');
  document.querySelector('#review-list').innerHTML = rows || '<p class="empty">В этой категории нет вопросов.</p>';
}

const kinds = { all: 'Все темы', tumor: 'Опухолевый рост', immune: 'Иммунодефициты' };
function renderCases(focus = false) {
  setView(`<section class="section-intro"><h1 data-focus tabindex="-1">Ситуационные задачи</h1><p>${cases.size} клинических задач из 15 билетов. Сначала сформулируйте ответ, затем откройте решение.</p></section>
    <div class="library-tools"><div class="filters" aria-label="Тема задачи">${Object.entries(kinds).map(([id, label]) => `<button class="chip" data-filter="${id}" aria-pressed="${state.caseFilter === id}">${label}</button>`).join('')}</div>
    <label class="search">${icon('search')}<span class="sr-only">Поиск по задачам</span><input id="case-search" type="search" placeholder="Поиск по задачам" value="${escapeHTML(state.search)}"></label></div>
    <div id="library-count" class="library-count" role="status"></div><div id="case-list" class="case-list"></div>`, { focus });
  refreshCases();
}
function refreshCases() {
  const query = state.search.toLocaleLowerCase('ru').trim();
  const items = bank.cases.filter(item => (state.caseFilter === 'all' || item.kind === state.caseFilter)
    && `${item.title} ${item.condition.join(' ')} билет ${item.ticket}`.toLocaleLowerCase('ru').includes(query));
  document.querySelector('#library-count').textContent = `${items.length} ${taskNoun(items.length)}`;
  document.querySelector('#case-list').innerHTML = items.map(item => `<a class="case-row" href="#cases/${item.id}">
      <span class="tile ${item.kind === 'tumor' ? 'violet' : ''}">${icon(item.kind === 'tumor' ? 'cases' : 'tests')}</span>
      <span class="case-name"><strong>${escapeHTML(item.title)}</strong><small>${kinds[item.kind]}</small></span>
      <span class="ticket">Билет ${String(item.ticket).padStart(2, '0')}</span>${icon('chevron')}</a>`).join('') || '<p class="empty">Ничего не найдено. Попробуйте другой запрос или выберите все темы.</p>';
}
function renderCase(item, focus = false) {
  setView(`<article class="case-detail">
    <a class="text-button back" href="#cases">${icon('left')} Все задачи</a>
    <header class="section-intro"><div class="case-meta"><span class="ticket">Билет ${String(item.ticket).padStart(2, '0')}</span><span>${kinds[item.kind]}</span></div><h1 data-focus tabindex="-1">${escapeHTML(item.title)}</h1></header>
    <div class="panel case-story"><h2>Условие</h2>${item.condition.map(p => `<p>${escapeHTML(p)}</p>`).join('')}
      <h2>Вопросы к задаче</h2><ol>${item.prompts.map(p => `<li>${escapeHTML(p)}</li>`).join('')}</ol>
    </div>
    <details class="panel solution"><summary>${icon('eye')}<span class="closed-label">Открыть решение</span><span class="open-label">Скрыть решение</span>${icon('down')}</summary><div class="solution-copy">${item.solution.map(p => `<p>${escapeHTML(p)}</p>`).join('')}${sourceLink(item.reference)}</div></details>
    <a class="button quiet next-card-link" href="#cards/${item.id}">${icon('cards')} К карточке механизма ${icon('right')}</a>
    </article>`, { focus });
}
function resetDeck(selectedId = null) {
  state.deck = flashcards.map(([id]) => id).filter(id => !state.learned.has(id));
  if (selectedId && flashcards.some(([id]) => id === selectedId)) {
    state.deck = [selectedId, ...state.deck.filter(id => id !== selectedId)];
  }
  state.revealed = false;
}
function renderCardDirectory(current, open) {
  const tickets = new Map();
  for (const [id] of flashcards) {
    const item = cases.get(id);
    if (!tickets.has(item.ticket)) tickets.set(item.ticket, []);
    tickets.get(item.ticket).push(item);
  }
  return `<details class="panel card-directory" ${open ? 'open' : ''}>
    <summary><span>Все карточки</span><strong>${flashcards.length}</strong>${icon('down')}</summary>
    <nav class="card-directory-list" aria-label="Карточки по билетам">
      ${[...tickets].map(([ticket, items]) => `<section class="card-ticket" aria-labelledby="card-ticket-${ticket}">
        <h2 id="card-ticket-${ticket}">Билет ${String(ticket).padStart(2, '0')}</h2>
        ${items.map(item => `<a class="card-topic" href="#cards/${item.id}" ${item.id === current ? 'aria-current="true"' : ''}>
          <span>${escapeHTML(item.title)}</span>
          ${state.learned.has(item.id) ? `<span class="card-topic-learned">${icon('check')}<span class="sr-only">Изучена</span></span>` : ''}
        </a>`).join('')}
      </section>`).join('')}
    </nav>
  </details>`;
}
function renderCard(focus = false, animate = true) {
  const current = state.deck[0];
  const card = flashcards.find(([id]) => id === current);
  const learned = state.learned.size;
  const directory = main.querySelector('.card-directory');
  const open = directory?.open ?? matchMedia('(min-width: 861px)').matches;
  const scroll = directory?.querySelector('.card-directory-list').scrollTop ?? 0;
  const direct = Boolean(card && route().id);
  setView(`<div class="card-layout"><section class="section-intro card-intro"><h1 ${direct ? '' : 'data-focus'} tabindex="-1">Карточки механизмов</h1><p>Вспомните цепочку причин и следствий, откройте ответ и отметьте, что получилось.</p></section>
    <div class="card-workspace">${renderCardDirectory(current, open)}<div class="card-practice">
    <div class="deck-progress"><span>Запомнили <strong>${learned} из ${flashcards.length}</strong></span><progress aria-label="Запомнили карточек" value="${learned}" max="${flashcards.length}"></progress></div>
    ${card ? `<section class="panel flashcard" aria-labelledby="card-question"><div class="flashcard-top"><span class="tile amber">${icon('cards')}</span><span>${kinds[cases.get(current).kind]} <span class="card-breadcrumb">· Билет ${String(cases.get(current).ticket).padStart(2, '0')}</span></span></div>
      <h2 id="card-question" ${direct ? 'data-focus' : ''} tabindex="-1">${escapeHTML(card[1])}</h2>
      ${state.revealed ? `<div class="card-reveal" id="card-answer" tabindex="-1"><div class="card-reasoning"><h3>Как рассуждать</h3><p>${escapeHTML(cardReasoning[current])}</p></div><ol class="mechanism">${card[2].map(step => `<li>${escapeHTML(step)}</li>`).join('')}</ol>
      <div class="flashcard-actions"><button class="button quiet" data-action="again">${icon('repeat')} Ещё раз</button><button class="button primary" data-action="learned">${icon('check')} Запомнил</button></div><a class="text-button card-case-link" href="#cases/${current}">Разбор задачи ${icon('right')}</a></div>`
        : `<div class="flashcard-actions"><button class="button primary" data-action="reveal">${icon('eye')} Показать механизм</button>${state.deck.length > 1 ? `<button class="text-button" data-action="skip">Следующая ${icon('right')}</button>` : ''}</div>`}
    </section>` : `<section class="panel flashcard deck-done"><span class="tile">${icon('check')}</span><h2>Все карточки пройдены</h2><p>Можно повторить весь набор ещё раз.</p><button class="button primary" data-action="reset-deck">${icon('repeat')} Повторить все</button></section>`}</div></div></div>`, { focus, animate });
  if (open) {
    const list = main.querySelector('.card-directory-list');
    list.scrollTop = scroll;
    const active = list.querySelector('[aria-current]');
    if (active && (focus || directory?.querySelector('[aria-current]')?.hash !== active.hash)) {
      const bounds = list.getBoundingClientRect();
      const row = active.getBoundingClientRect();
      if (row.top < bounds.top) list.scrollTop += row.top - bounds.top - 10;
      if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom + 10;
    }
  }
}
function rateCard(action) {
  const current = state.deck.shift();
  if (action === 'learned') state.learned.add(current);
  else {
    if (action === 'again') state.learned.delete(current);
    if (!state.learned.has(current)) state.deck.push(current);
  }
  state.revealed = false;
  if (route().id) history.replaceState(null, '', '#cards');
  save();
  renderCard();
  main.querySelector('#card-question, [data-action="reset-deck"]')?.focus({ preventScroll: true });
}

function showDialog(content, kind = '') {
  modal.className = kind;
  modal.innerHTML = content;
  modal.showModal();
}
function confirmAction(title, body, text, action) {
  showDialog(`<h2 id="modal-title">${title}</h2><p>${body}</p><div class="modal-actions"><button class="button quiet" data-action="close-modal" autofocus>Отмена</button><button class="button primary" data-action="${action}">${text}</button></div>`);
}
function showFailure(score) {
  const skull = '<svg class="skull" viewBox="0 0 96 96" fill="none" aria-hidden="true"><path d="M48 9c-21 0-35 15-35 34 0 15 7 23 19 29v12h32V72c12-6 19-14 19-29C83 24 69 9 48 9Z" fill="#260b11" stroke="currentColor" stroke-width="2.6"/><path d="M23 41c3-8 15-7 20-1 5 7-3 15-11 13-6-1-11-6-9-12Zm50 0c-3-8-15-7-20-1-5 7 3 15 11 13 6-1 11-6 9-12Z" fill="currentColor"/><path d="m48 52-5 11h10l-5-11Z" fill="currentColor"/><path d="M40 75v8m8-8v8m8-8v8M17 53l8 5m54-5-8 5M33 21l8 5-4 5m23-12-5 8 6 4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M24 13H13v11m59-11h11v11M24 84H13V73m59 11h11V73" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5"/></svg>';
  showDialog(`<div class="alarm-scan" aria-hidden="true"></div><div class="alarm-art">${skull}</div><div class="alarm-content"><p class="alarm-score">${score}/100 · Порог ${passMark}/100</p><h2 id="modal-title">Вы опозорили кафедру.</h2><p>Фарида Ибрагимовна в вас разочарована. Вас отправят на допсессию, а после — расстреляют вопросами.</p><div class="alarm-actions"><button class="button alarm-button" data-action="close-modal" autofocus>К результату ${icon('right')}</button><button class="text-button" data-action="review-answers">Посмотреть ответы</button></div></div>`, 'alarm');
}
function resetAttempt() {
  if (modal.open) modal.close();
  state.attempt = null;
  save();
  renderHome(true);
  goTop();
}
function askFinish() {
  const remaining = state.attempt.entries.filter(entry => entry.answer === null).length;
  if (!remaining) return finishAttempt();
  confirmAction('Завершить тест?', `Без ответа ${remaining} ${questionNoun(remaining)}. За них вы получите 0 баллов.`, 'Завершить', 'finish');
}

const actions = {
  'ask-reset': () => confirmAction('Вернуться к настройкам?', 'Текущая попытка будет удалена.', 'К настройкам', 'reset'),
  reset: resetAttempt,
  'ask-finish': askFinish,
  finish: finishAttempt,
  'close-modal': () => modal.close(),
  'review-answers': () => { modal.close(); location.hash = '#tests/review'; },
  next: nextQuestion,
  previous: () => moveQuestion(state.attempt.index - 1),
  'retry-mistakes': () => {
    const ids = mistakeIds();
    if (!ids.length) return;
    const original = state.attempt.original ?? state.attempt.entries.map(({ id }) => ({ id }));
    startAttempt({ ids, retry: true, original });
  },
  'restart-attempt': () => {
    const { entries, original, retry } = state.attempt;
    const ids = (original ?? entries).map(({ id }) => id);
    startAttempt({ ids, retry: !original && retry });
  },
  reveal: () => {
    state.revealed = true;
    renderCard(false, false);
    document.querySelector('#card-answer').focus({ preventScroll: true });
    announce('Механизм открыт');
  },
  learned: () => rateCard('learned'),
  again: () => rateCard('again'),
  skip: () => rateCard('skip'),
  'reset-deck': () => {
    state.learned.clear();
    save();
    resetDeck();
    renderCard(true);
  },
};

document.querySelectorAll('[data-tab]').forEach(link => link.insertAdjacentHTML('afterbegin', icon(link.dataset.tab)));
document.addEventListener('click', event => {
  const cardLink = event.target.closest('.card-topic');
  if (cardLink && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    const compact = matchMedia('(max-width: 860px)').matches;
    if (compact) cardLink.closest('.card-directory').open = false;
    if (cardLink.hash === location.hash) {
      const heading = main.querySelector('#card-question');
      heading?.focus({ preventScroll: true });
      if (compact) heading?.scrollIntoView({ block: 'nearest' });
    }
  }
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  const { action, filter, review, answer, question } = button.dataset;
  if (action) actions[action]?.();
  if (answer) selectAnswer(answer);
  if (question !== undefined) moveQuestion(Number(question));
  if (filter || review) {
    const attribute = filter ? 'filter' : 'review';
    main.querySelectorAll(`[data-${attribute}]`).forEach(control => control.setAttribute('aria-pressed', String(control === button)));
    if (filter) {
      state.caseFilter = filter;
      refreshCases();
    } else {
      state.review = review;
      refreshReview();
    }
  }
});
main.addEventListener('submit', event => {
  if (event.target.id !== 'settings') return;
  event.preventDefault();
  const size = readSessionSize(event.target);
  if (!validSessionSize(size)) return;
  state.settings.size = size;
  startAttempt();
});
function readSessionSize(form) {
  const { size, customSize } = form.elements;
  return size.value === 'custom' ? customSize.valueAsNumber : Number(size.value);
}
main.addEventListener('change', event => {
  const form = event.target.closest('#settings');
  if (!form) return;
  const custom = form.elements.size.value === 'custom';
  form.querySelector('.custom-size').hidden = !custom;
  form.elements.customSize.disabled = !custom;
  const size = readSessionSize(form);
  if (!validSessionSize(size)) return;
  state.settings.size = size;
  save();
});
main.addEventListener('input', event => {
  if (event.target.id !== 'case-search') return;
  state.search = event.target.value;
  refreshCases();
});
window.addEventListener('hashchange', () => {
  if (location.hash === '#content') return;
  if (modal.open) modal.close();
  updateView(true);
  goTop();
});
document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  main.focus();
});
updateView();
