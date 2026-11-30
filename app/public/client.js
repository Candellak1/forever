const el = id => document.getElementById(id);
const names = { 1: 'Луна', 2: 'Солнце' };
const time = new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit' });
let session = null;

async function api(path, body) {
  const request = body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  };
  let response;
  try {
    response = await fetch('/api/' + path, { ...request, signal: AbortSignal.timeout(10000) });
  } catch {
    throw new Error('Связь с домом прервалась. Попробуй ещё раз.');
  }
  const value = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(value.error || 'Дом пока недоступен. Попробуй ещё раз.');
    error.status = response.status;
    throw error;
  }
  return value;
}

function signedOut(message = '') {
  session = null;
  el('entrance').hidden = false;
  el('space').hidden = true;
  el('reconnect').hidden = true;
  el('login').hidden = false;
  el('entryStatus').textContent = message;
  el('messages').replaceChildren();
  el('body').value = '';
  el('chatStatus').textContent = '';
  el('spaceStatus').textContent = '';
  updateComposer();
}

function showRoom() {
  if (!session) return;
  const chat = location.hash === '#chat';
  el('home').hidden = chat;
  el('chat').hidden = !chat;
  document.querySelectorAll('nav a').forEach(link => {
    if (link.hash === (chat ? '#chat' : '#home')) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (chat) {
    el('chatTitle').focus({ preventScroll: true });
    scrollToBottom();
    sync();
  }
}

function signedIn(member) {
  session = { member, first: 0, last: 0, loaded: false, fetching: false, pending: null, sending: false };
  const partner = names[member === 1 ? 2 : 1];
  el('entrance').hidden = true;
  el('space').hidden = false;
  el('memberName').textContent = names[member];
  el('memberMark').textContent = names[member][0];
  el('partner').textContent = partner;
  el('partnerMark').textContent = partner[0];
  el('empty').textContent = 'Загружаем переписку…';
  el('empty').hidden = false;
  el('older').hidden = true;
  updateComposer();
  showRoom();
}

function scrollToBottom() {
  const history = el('history');
  history.scrollTop = history.scrollHeight;
}

function renderMessage(message, member) {
  const item = document.createElement('li');
  item.className = message.author === member ? 'message mine' : 'message';
  const author = document.createElement('span');
  author.className = 'sr-only';
  author.textContent = names[message.author];
  const body = document.createElement('p');
  body.textContent = message.body;
  const stamp = document.createElement('time');
  stamp.dateTime = message.created_at;
  const date = new Date(message.created_at);
  stamp.textContent = date.toDateString() === new Date().toDateString() ? time.format(date) :
    date.toLocaleDateString('ru', { day: 'numeric', month: 'short' }) + ' ' + time.format(date);
  item.append(author, body, stamp);
  return item;
}

async function sync() {
  const state = session;
  if (!state || state.fetching || document.hidden || el('chat').hidden) return;
  state.fetching = true;
  try {
    let count;
    do {
      const wasLoaded = state.loaded;
      const { messages } = await api('messages' + (wasLoaded ? '?after=' + state.last : ''));
      if (state !== session) return;
      const history = el('history');
      const nearBottom = history.scrollHeight - history.scrollTop - history.clientHeight < 100;
      for (const message of messages) el('messages').append(renderMessage(message, state.member));
      if (messages.length) {
        state.first ||= messages[0].position;
        state.last = messages.at(-1).position;
      }
      state.loaded = true;
      el('empty').textContent = 'Напиши первое сообщение.';
      el('empty').hidden = Boolean(state.first);
      el('older').hidden = state.first <= 1;
      if (nearBottom || !wasLoaded) scrollToBottom();
      count = messages.length;
    } while (count === 50 && !el('chat').hidden && !document.hidden);
    if (!state.pending && !state.sending) el('chatStatus').textContent = '';
  } catch (error) {
    if (state !== session) return;
    if (error.status === 401) signedOut('Сессия закончилась. Войди снова.');
    else if (!state.pending) el('chatStatus').textContent = error.message;
  } finally { state.fetching = false; }
}

function updateComposer() {
  el('body').disabled = Boolean(session?.pending);
  el('send').disabled = Boolean(session?.sending);
  el('send').textContent = session?.pending ? 'Повторить' : 'Отправить';
}

el('login').onsubmit = async event => {
  event.preventDefault();
  const button = el('login').querySelector('button');
  button.disabled = true;
  try {
    const { member } = await api('login', {
      member: Number(el('member').value), code: el('code').value.trim(),
    });
    el('code').value = '';
    signedIn(member);
  } catch (error) {
    el('entryStatus').textContent = error.message;
  } finally { button.disabled = false; }
};

el('compose').onsubmit = async event => {
  event.preventDefault();
  const state = session;
  if (!state || state.sending) return;
  const body = el('body').value.trim();
  if (!state.pending && !body) return;
  state.pending ||= { operation: crypto.randomUUID(), body };
  state.sending = true;
  updateComposer();
  el('chatStatus').textContent = 'Отправляем…';
  try {
    await api('messages', state.pending);
    if (state !== session) return;
    state.pending = null;
    el('body').value = '';
    el('chatStatus').textContent = 'Сообщение сохранено.';
    scrollToBottom();
    sync();
  } catch (error) {
    if (state !== session) return;
    if (error.status === 401) signedOut('Сессия закончилась. Войди снова.');
    else {
      if ([400, 409, 413].includes(error.status)) state.pending = null;
      el('chatStatus').textContent = error.message;
    }
  } finally {
    state.sending = false;
    if (state === session) updateComposer();
  }
};

el('older').onclick = async () => {
  const state = session;
  el('older').disabled = true;
  try {
    const { messages } = await api('messages?before=' + state.first);
    if (state !== session) return;
    const history = el('history');
    const height = history.scrollHeight;
    el('messages').prepend(...messages.map(message => renderMessage(message, state.member)));
    if (messages.length) state.first = messages[0].position;
    el('older').hidden = !messages.length || state.first <= 1;
    history.scrollTop += history.scrollHeight - height;
  } catch (error) {
    if (state !== session) return;
    if (error.status === 401) signedOut('Сессия закончилась. Войди снова.');
    else el('chatStatus').textContent = error.message;
  } finally { el('older').disabled = false; }
};

el('logout').onclick = async () => {
  el('logout').disabled = true;
  try {
    await api('logout', {});
    history.replaceState(null, '', '/');
    signedOut();
  } catch (error) {
    if (error.status === 401) signedOut();
    else el('spaceStatus').textContent = error.message;
  } finally { el('logout').disabled = false; }
};

el('reconnect').onclick = () => location.reload();
window.addEventListener('hashchange', showRoom);
window.addEventListener('online', sync);
document.addEventListener('visibilitychange', sync);
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
setInterval(sync, 2200);

api('session').then(({ member }) => signedIn(member)).catch(error => {
  if (error.status === 401) signedOut();
  else {
    el('entryStatus').textContent = error.message;
    el('reconnect').hidden = false;
  }
});
