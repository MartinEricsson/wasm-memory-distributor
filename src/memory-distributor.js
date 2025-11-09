import { fnv1a } from './hash.js';
import { createVectorClock, increment, update, compare, toJSON, fromJSON } from './vector-clock.js';
import { createPatch, applyPatch } from './patch.js';

function createState(wasmMemory, peerId, config = {}) {
  const pageSize = config.pageSize || 8192;
  const scanInterval = config.scanInterval || 100;

  if (pageSize <= 0 || !Number.isInteger(pageSize)) {
    throw new Error('Page size must be a positive integer');
  }

  const buffer = wasmMemory.buffer;
  const memory = new Uint8Array(buffer);
  const pageCount = Math.ceil(memory.length / pageSize);

  // Initialize shadow hashes and copies
  const shadowHashes = new Array(pageCount);
  const shadowCopies = new Array(pageCount);

  for (let i = 0; i < pageCount; i++) {
    const start = i * pageSize;
    const end = Math.min(start + pageSize, memory.length);
    const page = memory.subarray(start, end);
    shadowHashes[i] = fnv1a(page);
    shadowCopies[i] = new Uint8Array(page);
  }

  return {
    peerId,
    pageSize,
    scanInterval,
    buffer,
    memory,
    pageCount,
    vectorClock: createVectorClock(peerId),
    shadowHashes,
    shadowCopies,
    diffCallbacks: [],
    scanTimer: null
  };
}

function getPage(state, pageIndex) {
  const start = pageIndex * state.pageSize;
  const end = Math.min(start + state.pageSize, state.memory.length);
  return state.memory.subarray(start, end);
}

function scan(state) {
  const patches = [];

  for (let i = 0; i < state.pageCount; i++) {
    const page = getPage(state, i);
    const currentHash = fnv1a(page);

    if (currentHash !== state.shadowHashes[i]) {
      const patchData = createPatch(state.shadowCopies[i], page);
      const newVectorClock = increment(state.vectorClock);

      const patch = {
        pageIndex: i,
        patchData: patchData,
        vectorClock: toJSON(newVectorClock),
        peerId: state.peerId
      };

      patches.push(patch);

      // Update shadow
      state.shadowHashes[i] = currentHash;
      state.shadowCopies[i] = new Uint8Array(page);

      // Update vector clock in state
      state.vectorClock = newVectorClock;
    }
  }

  return { state, patches };
}

function resolvePatchConflict(state, patch, incomingClock) {
  const localPeerId = state.peerId;
  const remotePeerId = patch.peerId;

  let shouldApply = false;

  if (remotePeerId > localPeerId) {
    shouldApply = true;
  } else if (remotePeerId === localPeerId) {
    // Same peer ID - use vector clock counters
    const localCounter = state.vectorClock.clock.get(localPeerId) || 0;
    const remoteCounter = incomingClock.clock.get(remotePeerId) || 0;
    shouldApply = remoteCounter > localCounter;
  }

  return shouldApply;
}

function applyPatchToState(state, patch) {
  const incomingClock = fromJSON(patch.vectorClock, state.peerId);
  const comparison = compare(state.vectorClock, incomingClock);

  // If incoming is descendant or equal, apply it
  if (comparison === -1 || comparison === 0) {
    const page = getPage(state, patch.pageIndex);
    applyPatch(page, patch.patchData);

    // Update our vector clock
    state.vectorClock = update(state.vectorClock, incomingClock);

    // Update shadow
    state.shadowHashes[patch.pageIndex] = fnv1a(page);
    state.shadowCopies[patch.pageIndex] = new Uint8Array(page);
  }
  // If concurrent (conflict), use deterministic resolution
  else if (comparison === null) {
    if (resolvePatchConflict(state, patch, incomingClock)) {
      const page = getPage(state, patch.pageIndex);
      applyPatch(page, patch.patchData);

      // Merge vector clocks
      state.vectorClock = update(state.vectorClock, incomingClock);

      // Update shadow
      state.shadowHashes[patch.pageIndex] = fnv1a(page);
      state.shadowCopies[patch.pageIndex] = new Uint8Array(page);
    }
  }
  // If we are ahead (comparison === 1), ignore the patch

  return state;
}

function applyPatches(state, patches) {
  for (const patch of patches) {
    applyPatchToState(state, patch);
  }
  return state;
}

function onDiff(state, callback) {
  if (typeof callback !== 'function') {
    throw new Error('Callback must be a function');
  }
  state.diffCallbacks.push(callback);
  return state;
}

function startAutoScan(state) {
  if (state.scanInterval > 0) {
    state.scanTimer = setInterval(() => {
      const { patches } = scan(state);
      if (patches.length > 0 && state.diffCallbacks.length > 0) {
        for (const callback of state.diffCallbacks) {
          callback(patches);
        }
      }
    }, state.scanInterval);
  }
  return state;
}

function getVectorClock(state) {
  return toJSON(state.vectorClock);
}

function resizeMemory(state, newBuffer) {
  state.buffer = newBuffer;
  state.memory = new Uint8Array(newBuffer);

  const newPageCount = Math.ceil(state.memory.length / state.pageSize);

  // Initialize new pages
  for (let i = state.pageCount; i < newPageCount; i++) {
    const page = getPage(state, i);
    state.shadowHashes[i] = fnv1a(page);
    state.shadowCopies[i] = new Uint8Array(page);
  }

  state.pageCount = newPageCount;
  return state;
}

function destroy(state) {
  if (state.scanTimer) {
    clearInterval(state.scanTimer);
    state.scanTimer = null;
  }
  state.diffCallbacks = [];
  return state;
}

export function createMemoryDistributor(wasmMemory, peerId, config = {}) {
  const state = createState(wasmMemory, peerId, config);
  return startAutoScan(state);
}

export { scan, applyPatches, onDiff, getVectorClock, resizeMemory, destroy };
