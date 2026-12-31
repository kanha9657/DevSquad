/**
 * Simulated clock helper for Extension 07 (SLA escalation & demo checks).
 *
 * In normal operation it returns the real system time (`new Date()`).
 * During demo/tests, callers can set or advance a virtual offset so missed
 * deadlines can be verified deterministically without changing OS time.
 */

let simulatedTimeMs = null;

export const getNow = () => (simulatedTimeMs !== null ? new Date(simulatedTimeMs) : new Date());

export const isSimulated = () => simulatedTimeMs !== null;

export const setSimulatedTime = (dateInput) => {
  const parsed = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('Invalid simulated date/time value');
  }
  simulatedTimeMs = parsed.getTime();
  return getNow();
};

export const advanceSimulatedTime = ({ hours = 0, minutes = 0, days = 0 } = {}) => {
  const baseMs = simulatedTimeMs !== null ? simulatedTimeMs : Date.now();
  const deltaMs = (days * 24 * 60 + hours * 60 + minutes) * 60 * 1000;
  simulatedTimeMs = baseMs + deltaMs;
  return getNow();
};

export const resetSimulatedTime = () => {
  simulatedTimeMs = null;
  return getNow();
};
