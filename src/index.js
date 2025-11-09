export { createMemoryDistributor, scan, applyPatches, onDiff, getVectorClock, resizeMemory, destroy } from './memory-distributor.js';
export { createVectorClock, increment, update, compare, toJSON, fromJSON, clone } from './vector-clock.js';
export { createPatch, applyPatch, serializePatch, deserializePatch } from './patch.js';
export { fnv1a } from './hash.js';
