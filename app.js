(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const KEYS = { users: 'projectmotive_users', session: 'projectmotive_session', tasks: 'projectmotive_tasks' };
  const categories = ['Study', 'Gym', 'Running', 'Diet', 'Personal'];
  const categoryClasses = { Study: 'study', Gym: 'gym', Running: 'running', Diet: 'diet', Personal: 'personal' };
  const state = {
    user: null,
    tasks: [],
    page: 'overview',
    category: null,
    filter: 'all',
    period: 'week',
    search: '',
    editingId: null,
    authMode: 'signin',
    timerSeconds: 25 * 60,
    timerTotal: 25 * 60,
    timerInterval: null,
    timerRunning: false,
    toastTimeout: null
  };

  const safeParse = (value, fallback) => {
    try { return value ? JSON.parse(value) : fallback; } catch { return fallback; }
  };
  const localToday = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  const dateFromOffset = (offset) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };
  const formatDate = (dateString, options = { month: 'short', day: 'numeric' }) => {
    const date = new Date(`${dateString}T12:00:00`);
    return Number.isNaN(date.getTime()) ? dateString : new Intl.DateTimeFormat(undefined, options).format(date);
  };
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const loadTasks = () => {
    const stored = safeParse(localStorage.getItem(`${KEYS.tasks}:${encodeURIComponent(state.user?.email || '')}`), []);
    return Array.isArray(stored) ? stored.filter((task) => task && typeof task.id === 'string' && typeof task.title === 'string') : [];
  };
  const saveTasks = () => localStorage.setItem(`${KEYS.tasks}:${encodeURIComponent(state.user?.email || '')}`, JSON.stringify(state.tasks));
  const loadUsers = () => {
    const users = safeParse(localStorage.getItem(KEYS.users), {});
    return users && typeof users === 'object' && !Array.isArray(users) ? users : {};
  };
  const makeId = () => globalThis.crypto?.randomUUID?.() || `task-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const taskIsOnDate = (task, date) => task.date === date;
  const taskDone = (task) => Boolean(task.completed);

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(state.toastTimeout);
    state.toastTimeout = setTimeout(() => toast.classList.remove('show'), 2600);
  }

  async function passwordDigest(password, salt) {
    if (!globalThis.crypto?.subtle) throw new Error('Secure password storage is unavailable in this browser context. Open this site on localhost or HTTPS.');
    if (salt && !/^[0-9a-f]{32}$/i.test(salt)) throw new Error('This profile’s password data is invalid. Please create a new profile.');
    const saltBytes = salt
      ? Uint8Array.from(salt.match(/.{1,2}/g) || [], (byte) => Number.parseInt(byte, 16))
      : crypto.getRandomValues(new Uint8Array(16));
    if (saltBytes.length !== 16 || [...saltBytes].some(Number.isNaN)) throw new Error('This profile’s password data is invalid. Please create a new profile.');
    const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const digest = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltBytes, iterations: 210000, hash: 'SHA-256' }, keyMaterial, 256);
    const saltHex = [...saltBytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    return { digest: [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join(''), salt: saltHex };
  }

  function showAuth() {
    $('#auth-screen').classList.remove('hidden');
    $('#app-shell').classList.add('hidden');
  }

  function showApp() {
    const users = loadUsers();
    const email = sessionStorage.getItem(KEYS.session);
    state.user = email ? users[email] : null;
    if (!state.user) {
      showAuth();
      return;
    }
    $('#auth-screen').classList.add('hidden');
    $('#app-shell').classList.remove('hidden');
    state.tasks = loadTasks();
    $('#profile-name').textContent = state.user?.name || 'Your profile';
    $('#profile-avatar').textContent = (state.user?.name || 'P').trim().charAt(0).toUpperCase();
    const now = new Date();
    $('#today-label').textContent = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(now);
    $('#welcome-date').textContent = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(now).toUpperCase();
    const hour = now.getHours();
    const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    $('#welcome-title').innerHTML = `${greeting}${state.user?.name ? `, ${escapeHtml(state.user.name.split(' ')[0])}` : ''}<span class="title-period">.</span>`;
    renderAll();
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    const signup = mode === 'signup';
    $('#auth-title').innerHTML = signup ? 'Make a little<br />room for <span>you.</span>' : 'Good things take<br />a little <span>planning.</span>';
    $('#name-label').classList.toggle('hidden', !signup);
    $('#auth-name').classList.toggle('hidden', !signup);
    $('#auth-name').required = signup;
    $('#auth-name').autocomplete = signup ? 'name' : 'off';
    $('#auth-password').autocomplete = signup ? 'new-password' : 'current-password';
    $('#auth-submit').innerHTML = signup ? 'Create my space <span aria-hidden="true">→</span>' : 'Sign in <span aria-hidden="true">→</span>';
    $('#auth-switch-text').textContent = signup ? 'Already have a space?' : 'New to ProjectMotive?';
    $('#auth-switch').textContent = signup ? 'Sign in' : 'Create an account';
    $('#auth-error').textContent = '';
  }

  function renderAll() {
    renderToday();
    renderAllTasks();
    renderOverviewChart();
    renderPillars();
    renderProgress();
    updateCount();
  }

  function taskTag(category) {
    const safeCategory = categories.includes(category) ? category : 'Personal';
    return `<span class="task-tag"><i class="category-dot ${categoryClasses[safeCategory]}"></i>${escapeHtml(safeCategory)}</span>`;
  }

  function taskRow(task, large = false) {
    const done = taskDone(task);
    const timeLabel = task.time ? new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(`2000-01-01T${task.time}`)) : '';
    return `<div class="task-row ${done ? 'completed' : ''}" data-task-id="${escapeHtml(task.id)}">
      <button class="task-check ${done ? 'checked' : ''}" data-action="toggle" aria-label="${done ? 'Mark incomplete' : 'Mark complete'}: ${escapeHtml(task.title)}">${done ? '✓' : ''}</button>
      <div class="task-row-main"><div class="task-row-title">${escapeHtml(task.title)}</div>${large && task.notes ? `<div class="task-notes-inline">${escapeHtml(task.notes)}</div>` : ''}<div class="task-row-meta">${large ? taskTag(task.category) : `<span class="task-tag"><i class="category-dot ${categoryClasses[categories.includes(task.category) ? task.category : 'Personal']}"></i>${escapeHtml(categories.includes(task.category) ? task.category : 'Personal')}</span>`}${timeLabel ? `<span class="task-time">${escapeHtml(timeLabel)}</span>` : ''}${task.duration ? `<span class="task-time">· ${escapeHtml(task.duration)} min</span>` : ''}</div></div>
      ${large ? `<span class="task-date-side">${escapeHtml(formatDate(task.date, { month: 'short', day: 'numeric', year: 'numeric' }))}</span>` : ''}
      <div class="task-actions"><button data-action="edit" aria-label="Edit task">✎</button><button data-action="delete" aria-label="Delete task">×</button></div>
    </div>`;
  }

  function renderToday() {
    const todayTasks = state.tasks.filter((task) => taskIsOnDate(task, localToday())).sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
    const done = todayTasks.filter(taskDone).length;
    $('#today-progress-label').textContent = `${done} of ${todayTasks.length} done`;
    $('#today-progress-bar').style.width = todayTasks.length ? `${Math.round(done / todayTasks.length * 100)}%` : '0%';
    $('#today-task-list').innerHTML = todayTasks.length
      ? todayTasks.slice(0, 4).map((task) => taskRow(task)).join('')
      : '<div class="empty-state"><strong>A little room to breathe.</strong>Add a task when you’re ready.</div>';
    const weekStart = getWeekStart();
    const weekEnd = addDays(weekStart, 6);
    $('#week-complete').textContent = state.tasks.filter((task) => task.completed && task.date >= weekStart && task.date <= weekEnd).length;
  }

  function renderAllTasks() {
    const filtered = state.tasks.filter((task) => {
      if (state.category && task.category !== state.category) return false;
      if (state.filter === 'active' && task.completed) return false;
      if (state.filter === 'completed' && !task.completed) return false;
      const search = state.search.toLowerCase();
      if (search && !`${task.title} ${task.notes || ''} ${task.category}`.toLowerCase().includes(search)) return false;
      return true;
    }).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99:99').localeCompare(b.time || '99:99'));
    $('#all-task-list').innerHTML = filtered.length ? filtered.map((task) => taskRow(task, true)).join('')
      : `<div class="empty-state"><strong>${state.search ? 'No matching tasks.' : state.filter === 'completed' ? 'Nothing completed just yet.' : 'Your plan starts here.'}</strong>${state.search ? 'Try another search.' : 'Add a task to give your day a little direction.'}</div>`;
    $('#tasks-heading').innerHTML = `${state.category ? escapeHtml(state.category) : 'All your tasks'}<span class="title-period">.</span>`;
  }

  function getWeekStart() {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    const day = (date.getDay() + 6) % 7;
    date.setDate(date.getDate() - day);
    return localDateString(date);
  }
  function localDateString(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  function addDays(dateString, days) {
    const date = new Date(`${dateString}T12:00:00`);
    date.setDate(date.getDate() + days);
    return localDateString(date);
  }
  function taskCountsByDate(dates) {
    return dates.map((date) => state.tasks.filter((task) => task.date === date && task.completed).length);
  }
  function chartMarkup(dates, counts, month = false) {
    const max = Math.max(1, ...counts);
    const today = localToday();
    return dates.map((date, index) => {
      const height = counts[index] ? Math.max(8, counts[index] / max * 100) : 4;
      let label;
      if (month) label = index === 0 || index % 7 === 0 || index === dates.length - 1 ? date.slice(-2).replace(/^0/, '') : '';
      else label = new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(new Date(`${date}T12:00:00`)).slice(0, 2);
      return `<div class="chart-day ${date === today ? 'today' : ''}" title="${escapeHtml(formatDate(date))}: ${counts[index]} completed"><span class="chart-day-count">${month ? '' : counts[index] || ''}</span><div class="chart-bar-wrap"><div class="chart-bar" style="height:${height}%"></div></div><span class="chart-day-label">${escapeHtml(label)}</span></div>`;
    }).join('');
  }

  function renderOverviewChart() {
    const dates = Array.from({ length: 7 }, (_, index) => addDays(getWeekStart(), index));
    const counts = taskCountsByDate(dates);
    $('#week-chart').innerHTML = chartMarkup(dates, counts);
    $('#weekly-total').textContent = `${counts.reduce((sum, count) => sum + count, 0)} completed this week`;
  }

  function renderPillars() {
    const today = localToday();
    $('#pillar-list').innerHTML = categories.map((category) => {
      const tasks = state.tasks.filter((task) => task.category === category && task.date <= today);
      const complete = tasks.filter(taskDone).length;
      const percent = tasks.length ? Math.round(complete / tasks.length * 100) : 0;
      return `<div class="pillar-row"><i class="category-dot ${categoryClasses[category]}"></i><span class="pillar-name">${category}</span><span class="pillar-mini-track"><span style="width:${percent}%"></span></span><span class="pillar-count">${complete}/${tasks.length}</span></div>`;
    }).join('');
  }

  function renderProgress() {
    let dates;
    if (state.period === 'week') {
      dates = Array.from({ length: 7 }, (_, index) => addDays(getWeekStart(), index));
    } else {
      const now = new Date();
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      dates = Array.from({ length: daysInMonth }, (_, index) => localDateString(new Date(firstDay.getFullYear(), firstDay.getMonth(), index + 1)));
    }
    const counts = taskCountsByDate(dates);
    const total = counts.reduce((sum, count) => sum + count, 0);
    const rangeTasks = state.tasks.filter((task) => dates.includes(task.date));
    const completed = rangeTasks.filter(taskDone).length;
    const rate = rangeTasks.length ? Math.round(completed / rangeTasks.length * 100) : 0;
    const activeDays = counts.filter((count) => count > 0).length;
    const best = Math.max(0, ...counts);
    $('#stats-grid').innerHTML = [
      ['Tasks completed', completed, 'little wins, all counted'],
      ['Completion rate', `${rate}%`, `${rangeTasks.length} tasks planned`],
      ['Days you showed up', activeDays, `out of ${dates.length} days`],
      ['Best day', best, 'tasks completed in one day']
    ].map(([label, value, note]) => `<div class="stat-card"><div class="stat-label">${label}</div><div class="stat-value">${value}</div><div class="stat-note">${note}</div></div>`).join('');
    $('#report-eyebrow').textContent = state.period === 'week' ? 'YOUR WEEK, IN MOTION' : 'YOUR MONTH, IN MOTION';
    $('#report-title').textContent = state.period === 'week' ? 'A week of showing up' : 'A month of showing up';
    $('#report-chart').classList.toggle('month-chart', state.period === 'month');
    $('#report-chart').innerHTML = chartMarkup(dates, counts, state.period === 'month');
    $('#report-total').textContent = `${total} completed ${state.period === 'week' ? 'this week' : 'this month'}`;
    $('#category-progress-list').innerHTML = categories.map((category) => {
      const tasks = rangeTasks.filter((task) => task.category === category);
      const done = tasks.filter(taskDone).length;
      const percent = tasks.length ? Math.round(done / tasks.length * 100) : 0;
      return `<div class="category-progress-row"><div class="category-progress-label"><i class="category-dot ${categoryClasses[category]}"></i>${category}</div><div class="category-progress-track"><span style="width:${percent}%"></span></div><div class="category-progress-count">${done} of ${tasks.length} done</div></div>`;
    }).join('');
  }

  function updateCount() {
    $('#task-count').textContent = state.tasks.filter((task) => !task.completed).length;
  }

  function setPage(page) {
    state.page = page;
    state.category = null;
    $$('.page').forEach((section) => section.classList.toggle('active-page', section.id === `page-${page}`));
    $$('.nav-link').forEach((button) => button.classList.toggle('active', button.dataset.page === page));
    $$('.category-link').forEach((button) => button.classList.remove('active'));
    $('#breadcrumb-current').textContent = page === 'overview' ? 'Overview' : page === 'tasks' ? 'All tasks' : 'Progress';
    $('#sidebar').classList.remove('open');
    if (page === 'tasks') renderAllTasks();
  }

  function openTasksForCategory(category) {
    state.category = category;
    state.page = 'tasks';
    $$('.page').forEach((section) => section.classList.toggle('active-page', section.id === 'page-tasks'));
    $$('.nav-link').forEach((button) => button.classList.remove('active'));
    $$('.category-link').forEach((button) => button.classList.toggle('active', button.dataset.category === category));
    $('#breadcrumb-current').textContent = category;
    $('#sidebar').classList.remove('open');
    renderAllTasks();
  }

  function openTaskModal(task = null) {
    state.editingId = task?.id || null;
    $('#modal-title').textContent = task ? 'Edit your task' : 'Add a task';
    $('#modal-save').innerHTML = task ? 'Save changes <span>→</span>' : 'Add to my plan <span>→</span>';
    $('#task-title').value = task?.title || '';
    $('#task-notes').value = task?.notes || '';
    $('#task-category').value = categories.includes(task?.category) ? task.category : 'Study';
    $('#task-date').value = task?.date || localToday();
    $('#task-time').value = task?.time || '';
    $('#task-duration').value = task?.duration || '';
    $('#task-form-error').textContent = '';
    $('#task-modal').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    setTimeout(() => $('#task-title').focus(), 30);
  }

  function closeTaskModal() {
    $('#task-modal').classList.add('hidden');
    document.body.style.overflow = '';
    state.editingId = null;
  }

  function handleTaskAction(event) {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const row = button.closest('[data-task-id]');
    const task = state.tasks.find((item) => item.id === row?.dataset.taskId);
    if (!task) return;
    if (button.dataset.action === 'toggle') {
      task.completed = !task.completed;
      task.completedAt = task.completed ? new Date().toISOString() : null;
      saveTasks();
      renderAll();
      showToast(task.completed ? 'Nice work. That’s one step forward.' : 'Task moved back to your plan.');
    } else if (button.dataset.action === 'edit') {
      openTaskModal(task);
    } else if (button.dataset.action === 'delete') {
      state.tasks = state.tasks.filter((item) => item.id !== task.id);
      saveTasks();
      renderAll();
      showToast('Task removed from your plan.');
    }
  }

  function updateTimer() {
    const minutes = Math.floor(state.timerSeconds / 60).toString().padStart(2, '0');
    const seconds = (state.timerSeconds % 60).toString().padStart(2, '0');
    $('#timer-display').textContent = `${minutes}:${seconds}`;
    const ratio = state.timerSeconds / state.timerTotal;
    $('#timer-progress').style.strokeDashoffset = `${446.1 * (1 - ratio)}`;
    $('#timer-status').textContent = state.timerRunning ? 'YOU’RE IN YOUR FOCUS' : state.timerSeconds === 0 ? 'LOVELY WORK — YOU DID IT' : 'READY WHEN YOU ARE';
    $('#timer-toggle').textContent = state.timerRunning ? 'Pause session' : state.timerSeconds === 0 ? 'Start again' : 'Start focus';
  }

  function setTimerDuration(minutes) {
    clearInterval(state.timerInterval);
    state.timerRunning = false;
    state.timerTotal = minutes * 60;
    state.timerSeconds = state.timerTotal;
    $$('.duration-option').forEach((button) => button.classList.toggle('selected', Number(button.dataset.minutes) === minutes));
    updateTimer();
  }

  function bindEvents() {
    $('#auth-switch').addEventListener('click', () => setAuthMode(state.authMode === 'signin' ? 'signup' : 'signin'));
    $('#auth-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const email = $('#auth-email').value.trim().toLowerCase();
      const password = $('#auth-password').value;
      const name = $('#auth-name').value.trim();
      const error = $('#auth-error');
      error.textContent = '';
      try {
        const users = loadUsers();
        if (state.authMode === 'signup') {
          if (!name) { error.textContent = 'Please enter your name.'; return; }
          if (users[email]) { error.textContent = 'An account with that email already exists on this device. Sign in instead.'; return; }
          const { digest, salt } = await passwordDigest(password);
          const user = { name, email, passwordDigest: digest, passwordSalt: salt };
          users[email] = user;
          localStorage.setItem(KEYS.users, JSON.stringify(users));
          sessionStorage.setItem(KEYS.session, email);
          state.user = user;
          state.tasks = loadTasks();
          saveTasks();
          showApp();
          showToast(`Welcome in, ${name.split(' ')[0]}.`);
        } else {
          const existing = users[email];
          const { digest } = existing?.passwordSalt ? await passwordDigest(password, existing.passwordSalt) : { digest: '' };
          if (!existing || existing.email !== email || existing.passwordDigest !== digest) {
            error.textContent = 'That email and password don’t match a profile on this device.';
            return;
          }
          sessionStorage.setItem(KEYS.session, email);
          showApp();
        }
      } catch (err) {
        error.textContent = err instanceof Error ? err.message : 'Could not set up your profile.';
      }
    });
    $$('.nav-link').forEach((button) => button.addEventListener('click', () => setPage(button.dataset.page)));
    $$('.category-link').forEach((button) => button.addEventListener('click', () => openTasksForCategory(button.dataset.category)));
    $$('[data-go]').forEach((button) => button.addEventListener('click', () => setPage(button.dataset.go)));
    ['#top-add-task', '#tasks-add-task', '#inline-add-task', '#sidebar-add-task'].forEach((selector) => $(selector).addEventListener('click', () => openTaskModal()));
    $('#modal-close').addEventListener('click', closeTaskModal);
    $('#modal-cancel').addEventListener('click', closeTaskModal);
    $('#task-modal').addEventListener('click', (event) => { if (event.target === $('#task-modal')) closeTaskModal(); });
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !$('#task-modal').classList.contains('hidden')) closeTaskModal(); });
    $('#task-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const title = String(form.get('title') || '').trim();
      const date = String(form.get('date') || '');
      if (!title || !date) { $('#task-form-error').textContent = 'Add a task name and choose a date to continue.'; return; }
      const editing = Boolean(state.editingId);
      if (editing) {
        const task = state.tasks.find((item) => item.id === state.editingId);
        if (!task) { $('#task-form-error').textContent = 'This task is no longer in your plan. Please close and try again.'; return; }
        Object.assign(task, { title, notes: String(form.get('notes') || '').trim(), category: String(form.get('category')), date, time: String(form.get('time') || ''), duration: String(form.get('duration') || '') });
      } else {
        state.tasks.push({ id: makeId(), title, notes: String(form.get('notes') || '').trim(), category: String(form.get('category')), date, time: String(form.get('time') || ''), duration: String(form.get('duration') || ''), completed: false, createdAt: new Date().toISOString() });
      }
      saveTasks();
      closeTaskModal();
      renderAll();
      showToast(editing ? 'Your changes are saved.' : 'Added to your plan. You’ve got this.');
    });
    $('#today-task-list').addEventListener('click', handleTaskAction);
    $('#all-task-list').addEventListener('click', handleTaskAction);
    $$('.filter-tab').forEach((button) => button.addEventListener('click', () => {
      state.filter = button.dataset.filter;
      $$('.filter-tab').forEach((tab) => tab.classList.toggle('active', tab === button));
      renderAllTasks();
    }));
    $('#task-search').addEventListener('input', (event) => { state.search = event.target.value; renderAllTasks(); });
    $$('.period-option').forEach((button) => button.addEventListener('click', () => {
      state.period = button.dataset.period;
      $$('.period-option').forEach((option) => option.classList.toggle('active', option === button));
      renderProgress();
    }));
    $('#timer-toggle').addEventListener('click', () => {
      if (state.timerRunning) {
        clearInterval(state.timerInterval);
        state.timerRunning = false;
      } else {
        if (state.timerSeconds === 0) state.timerSeconds = state.timerTotal;
        state.timerRunning = true;
        state.timerInterval = setInterval(() => {
          state.timerSeconds = Math.max(0, state.timerSeconds - 1);
          if (state.timerSeconds === 0) {
            clearInterval(state.timerInterval);
            state.timerRunning = false;
            showToast('Focus session complete. Take a moment to celebrate.');
          }
          updateTimer();
        }, 1000);
      }
      updateTimer();
    });
    $('#timer-reset').addEventListener('click', () => setTimerDuration(state.timerTotal / 60));
    $$('.duration-option').forEach((button) => button.addEventListener('click', () => setTimerDuration(Number(button.dataset.minutes))));
    $('#mobile-menu').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
    $('#profile-button').addEventListener('click', () => {
      const confirmed = window.confirm('Sign out of this device? Your saved tasks will stay here for next time.');
      if (confirmed) { sessionStorage.removeItem(KEYS.session); showAuth(); setAuthMode('signin'); $('#auth-form').reset(); }
    });
  }

  bindEvents();
  updateTimer();
  if (sessionStorage.getItem(KEYS.session) && loadUsers()[sessionStorage.getItem(KEYS.session)]) showApp();
  else showAuth();
})();
