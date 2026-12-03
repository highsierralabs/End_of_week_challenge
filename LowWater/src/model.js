import { PHASES, ROUTES } from './contracts.js';

export const initial = () => ({ version: 1, phase: 'cover', index: 0, route: null });
export function stopAt(s) {
  return ['quay', s.route, 'school'][s.index];
}

export function restore(value) {
  if (!value || value.version !== 1 || !PHASES.includes(value.phase)) return initial();
  const { phase, index, route } = value;
  if (!Number.isInteger(index) || index < 0 || index > 2) return initial();
  if (index === 0 ? route !== null : !ROUTES.includes(route)) return initial();
  if ((phase === 'cover' || phase === 'fork') && index !== 0) return initial();
  if (['shore','ending'].includes(phase) && index !== 2) return initial();
  return { version: 1, phase, index, route };
}

export function impressions(s) {
  if (s.phase === 'cover') return [];
  const count = s.index + Number(['found', 'fork', 'shore', 'ending'].includes(s.phase));
  return ['quay', s.route, 'school'].slice(0, count);
}

export function advance(s, action) {
  const next = (phase, patch = {}) => ({ ...s, phase, ...patch });
  switch (s.phase) {
    case 'cover': return action === 'begin' ? next('arrival') : s;
    case 'arrival': return action === 'inspect' ? next('rubbing') : s;
    case 'rubbing': return action === 'impression' ? next('found') : s;
    case 'found':
      if (action !== 'continue') return s;
      if (s.index === 0) return next('fork');
      if (s.index === 1) return next('arrival', { index: 2 });
      return next('shore');
    case 'shore': return action === 'recognize' ? next('ending') : s;
    case 'fork':
      return ROUTES.includes(action) ? next('arrival', { index: 1, route: action }) : s;
    case 'ending':
      if (action === 'retrace') return { ...initial(), phase: 'fork' };
      if (action === 'restart') return initial();
  }
  return s;
}
