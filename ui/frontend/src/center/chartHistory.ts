export type HistoryState<T> = {
  past: T[];
  present: T;
  future: T[];
};

export function createHistory<T>(present: T): HistoryState<T> {
  return { past: [], present, future: [] };
}

export function pushHistory<T>(state: HistoryState<T>, next: T, limit = 40): HistoryState<T> {
  const past = [...state.past, state.present];
  if (past.length > limit) past.shift();
  return { past, present: next, future: [] };
}

export function undoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (!state.past.length) return state;
  const present = state.past[state.past.length - 1] as T;
  return {
    past: state.past.slice(0, -1),
    present,
    future: [state.present, ...state.future],
  };
}

export function redoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (!state.future.length) return state;
  const [present, ...future] = state.future;
  return {
    past: [...state.past, state.present],
    present: present as T,
    future,
  };
}

export function cloneSnapshot<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
