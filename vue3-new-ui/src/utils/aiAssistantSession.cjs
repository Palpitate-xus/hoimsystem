const CONTEXT_KEYS = [
  "title",
  "featureKeys",
  "initialFeature",
  "patientId",
  "encounterRef",
  "pharmaceuticalId",
  "rcaEventId",
  "rcaExpectedPatientId",
  "initialInput",
];

// Keep explicit null/undefined source bindings: JSON cloning would drop them.
function cloneValue(value, seen = new WeakMap()) {
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return seen.get(value);
  const copy = Array.isArray(value) ? [] : {};
  seen.set(value, copy);
  for (const key of Object.keys(value)) {
    Object.defineProperty(copy, key, {
      value: cloneValue(value[key], seen),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return copy;
}

function cloneAssistantContext(context = {}) {
  const copy = {};
  for (const key of CONTEXT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(context, key)) copy[key] = cloneValue(context[key]);
  }
  return copy;
}

function sameAssistantContext(left, right, seen = new WeakMap()) {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  if (seen.has(left)) return seen.get(left) === right;
  seen.set(left, right);
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(right, key) &&
        sameAssistantContext(left[key], right[key], seen)
    )
  );
}

function createAssistantSession(onChange = () => {}) {
  let state = { context: null, generation: 0, minimized: false, expanded: false };
  function update(patch) {
    state = { ...state, ...patch };
    onChange(state);
    return state;
  }
  return {
    get state() {
      return state;
    },
    open(context = {}) {
      return update({
        context: cloneAssistantContext(context),
        generation: state.generation + 1,
        minimized: false,
      }).generation;
    },
    close() {
      update({
        context: null,
        generation: state.generation + 1,
        minimized: false,
        expanded: false,
      });
    },
    invalidate(generation) {
      if (generation === state.generation) this.close();
    },
    minimize() {
      if (state.context) update({ minimized: true });
    },
    restore() {
      if (state.context) update({ minimized: false });
    },
    toggleExpanded() {
      if (state.context) update({ expanded: !state.expanded });
    },
  };
}

module.exports = { cloneAssistantContext, sameAssistantContext, createAssistantSession };
