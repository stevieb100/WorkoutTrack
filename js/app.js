import { watchAuth, loginWithGoogle, logoutUser } from './auth.js';
import { loadUserState, saveExercisesAndRoutine, logWorkoutSession } from './db.js';
import { alertRestComplete } from './notify.js';

let currentUser = null;
let state = { exercises: [], history: [], nextRoutine: 'A' };
let activeSets = {};
let timerInterval = null;
let timerSeconds = 0;

const els = {
  authBtn: document.getElementById('auth-btn'),
  syncStatus: document.getElementById('sync-status'),
  routineSelect: document.getElementById('routine-select'),
  exerciseList: document.getElementById('exercise-list'),
  manageList: document.getElementById('manage-list'),
  historyList: document.getElementById('history-list'),
  finishBtn: document.getElementById('finish-workout-btn'),
  addForm: document.getElementById('add-exercise-form'),
  exportBtn: document.getElementById('export-btn'),
  importInput: document.getElementById('import-input'),
  timerBar: document.getElementById('timer-bar'),
  timerText: document.getElementById('timer-text'),
  timerAdd: document.getElementById('timer-add'),
  timerSkip: document.getElementById('timer-skip')
};

function initServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function setupNavigation() {
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.target).classList.add('active');
    });
  });
}

function startTimer(seconds = 90) {
  clearInterval(timerInterval);
  timerSeconds = seconds;
  els.timerBar.classList.remove('hidden');
  updateTimerDisplay();

  timerInterval = setInterval(() => {
    timerSeconds -= 1;
    if (timerSeconds <= 0) {
      clearInterval(timerInterval);
      els.timerBar.classList.add('hidden');
      alertRestComplete();
      return;
    }
    updateTimerDisplay();
  }, 1000);
}

function updateTimerDisplay() {
  const mins = String(Math.floor(timerSeconds / 60)).padStart(2, '0');
  const secs = String(timerSeconds % 60).padStart(2, '0');
  els.timerText.textContent = `Rest: ${mins}:${secs}`;
}

function getRoutines() {
  const set = new Set(['A', 'B', ...state.exercises.map((e) => e.routine)]);
  return Array.from(set).sort();
}

function renderRoutineSelector() {
  const routines = getRoutines();
  const current = els.routineSelect.value || state.nextRoutine;
  els.routineSelect.innerHTML = routines
    .map((r) => `<option value="${r}" ${r === current ? 'selected' : ''}>Workout ${r}</option>`)
    .join('');
}

function renderWorkoutView() {
  const selectedRoutine = els.routineSelect.value || state.nextRoutine;
  const items = state.exercises.filter((e) => e.routine === selectedRoutine);

  els.exerciseList.innerHTML = '';
  items.forEach((ex) => {
    if (!activeSets[ex.id] || activeSets[ex.id].length !== ex.sets) {
      activeSets[ex.id] = Array(ex.sets).fill(null);
    }

    const card = document.createElement('div');
    card.className = 'card';

    const header = document.createElement('div');
    header.className = 'card-header';
    header.innerHTML = `
      <div>
        <div class="card-title">${ex.name}</div>
        <div class="card-meta">${ex.sets} × ${ex.reps} (+${ex.increment} kg)</div>
      </div>
      <div class="weight-adjust">
        <button class="btn-small" data-adj="-2.5">-2.5</button>
        <strong>${ex.weight} kg</strong>
        <button class="btn-small" data-adj="2.5">+2.5</button>
      </div>
    `;

    header.querySelectorAll('[data-adj]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        ex.weight = Math.max(0, ex.weight + parseFloat(btn.dataset.adj));
        await saveExercisesAndRoutine(currentUser?.uid, state.exercises, state.nextRoutine, state.history);
        renderWorkoutView();
        renderManageView();
      });
    });

    const setsRow = document.createElement('div');
    setsRow.className = 'sets-row';

    activeSets[ex.id].forEach((val, idx) => {
      const btn = document.createElement('button');
      btn.className = 'set-btn';
      if (val === ex.reps) btn.classList.add('completed');
      else if (val !== null) btn.classList.add('partial');

      btn.textContent = val === null ? ex.reps : val;
      btn.addEventListener('click', () => {
        if (val === null) activeSets[ex.id][idx] = ex.reps;
        else if (val > 0) activeSets[ex.id][idx] = val - 1;
        else activeSets[ex.id][idx] = null;

        if (activeSets[ex.id][idx] !== null) {
          startTimer(activeSets[ex.id][idx] === ex.reps ? 90 : 180);
        }
        renderWorkoutView();
      });
      setsRow.appendChild(btn);
    });

    card.append(header, setsRow);
    els.exerciseList.appendChild(card);
  });
}

function renderManageView() {
  els.manageList.innerHTML = '';
  state.exercises.forEach((ex) => {
    const card = document.createElement('div');
    card.className = 'card card-header';
    card.innerHTML = `
      <div>
        <div class="card-title">${ex.name} (Workout ${ex.routine})</div>
        <div class="card-meta">${ex.sets}×${ex.reps} @ ${ex.weight} kg • +${ex.increment} kg</div>
      </div>
      <button class="btn-danger">Remove</button>
    `;
    card.querySelector('.btn-danger').addEventListener('click', async () => {
      state.exercises = state.exercises.filter((item) => item.id !== ex.id);
      await saveExercisesAndRoutine(currentUser?.uid, state.exercises, state.nextRoutine, state.history);
      renderAll();
    });
    els.manageList.appendChild(card);
  });
}

function renderHistoryView() {
  els.historyList.innerHTML = '';
  if (!state.history.length) {
    els.historyList.innerHTML = '<div class="card card-meta">No workouts logged yet.</div>';
    return;
  }

  state.history.forEach((entry) => {
    const card = document.createElement('div');
    card.className = 'card';
    const dateStr = new Date(entry.timestamp).toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    });
    const lines = entry.results
      .map((r) => `${r.name}: ${r.weight} kg (${r.reps.join('/')}) ${r.progressed ? '↑' : ''}`)
      .join('<br>');

    card.innerHTML = `
      <div class="card-header">
        <span class="card-title">Workout ${entry.routine}</span>
        <span class="card-meta">${dateStr}</span>
      </div>
      <div class="card-meta">${lines}</div>
    `;
    els.historyList.appendChild(card);
  });
}

function renderAll() {
  renderRoutineSelector();
  renderWorkoutView();
  renderManageView();
  renderHistoryView();
}

async function handleFinishWorkout() {
  const selectedRoutine = els.routineSelect.value;
  const items = state.exercises.filter((e) => e.routine === selectedRoutine);
  if (!items.length) return;

  const results = items.map((ex) => {
    const logged = (activeSets[ex.id] || []).map((v) => (v === null ? 0 : v));
    const allHit = logged.length === ex.sets && logged.every((r) => r >= ex.reps);
    const usedWeight = ex.weight;

    if (allHit) {
      ex.weight = Number((ex.weight + ex.increment).toFixed(2));
    }

    return {
      name: ex.name,
      weight: usedWeight,
      reps: logged,
      progressed: allHit
    };
  });

  const routines = getRoutines();
  const nextIdx = (routines.indexOf(selectedRoutine) + 1) % routines.length;
  state.nextRoutine = routines[nextIdx];

  const session = {
    timestamp: Date.now(),
    routine: selectedRoutine,
    results
  };

  activeSets = {};
  clearInterval(timerInterval);
  els.timerBar.classList.add('hidden');

  state.history = await logWorkoutSession(
    currentUser?.uid,
    session,
    state.exercises,
    state.nextRoutine,
    state.history
  );
  els.routineSelect.value = state.nextRoutine;
  renderAll();
}

function bindEvents() {
  els.routineSelect.addEventListener('change', renderWorkoutView);
  els.finishBtn.addEventListener('click', handleFinishWorkout);

  els.timerAdd.addEventListener('click', () => {
    timerSeconds += 30;
    updateTimerDisplay();
  });

  els.timerSkip.addEventListener('click', () => {
    clearInterval(timerInterval);
    els.timerBar.classList.add('hidden');
  });

  els.addForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const newEx = {
      id: `${Date.now()}`,
      name: document.getElementById('ex-name').value.trim(),
      routine: document.getElementById('ex-routine').value,
      sets: parseInt(document.getElementById('ex-sets').value, 10),
      reps: parseInt(document.getElementById('ex-reps').value, 10),
      weight: parseFloat(document.getElementById('ex-weight').value),
      increment: parseFloat(document.getElementById('ex-inc').value)
    };
    state.exercises.push(newEx);
    await saveExercisesAndRoutine(currentUser?.uid, state.exercises, state.nextRoutine, state.history);
    els.addForm.reset();
    renderAll();
  });

  els.exportBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `workouttrack-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  els.importInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed.exercises)) {
      state.exercises = parsed.exercises;
      state.nextRoutine = parsed.nextRoutine || 'A';
      state.history = Array.isArray(parsed.history) ? parsed.history : [];
      await saveExercisesAndRoutine(currentUser?.uid, state.exercises, state.nextRoutine, state.history);
      renderAll();
    }
  });

  els.authBtn.addEventListener('click', async () => {
    if (currentUser) await logoutUser();
    else await loginWithGoogle();
  });
}

watchAuth(async (user) => {
  currentUser = user;
  if (user) {
    els.authBtn.textContent = 'Sign Out';
    els.syncStatus.textContent = 'Synced';
    els.syncStatus.classList.add('synced');
  } else {
    els.authBtn.textContent = 'Sign In';
    els.syncStatus.textContent = 'Local';
    els.syncStatus.classList.remove('synced');
  }
  state = await loadUserState(user?.uid);
  els.routineSelect.value = state.nextRoutine;
  renderAll();
});

initServiceWorker();
setupNavigation();
bindEvents();
