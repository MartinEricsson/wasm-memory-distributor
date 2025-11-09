/**
 * Utility functions for testing MemoryDistributor
 */

import { createMemoryDistributor as createDistributor, scan as scanFn, applyPatches as applyPatchesFn, getVectorClock as getVectorClockFn, destroy as destroyFn } from '../../src/index.js';

/**
 * Create a new memory buffer of specified size
 * @param {number} sizeInBytes - Size of buffer
 * @returns {ArrayBuffer} New buffer
 */
export function createBuffer(sizeInBytes) {
    return new ArrayBuffer(sizeInBytes);
}

/**
 * Fill a buffer with random data
 * @param {ArrayBuffer} buffer - Buffer to fill
 * @param {number} percentage - Percentage of buffer to fill (0-100)
 * @returns {Uint8Array} The view
 */
export function fillBufferRandom(buffer, percentage = 100) {
    const view = new Uint8Array(buffer);
    const bytesToFill = Math.floor(view.length * (percentage / 100));

    for (let i = 0; i < bytesToFill; i++) {
        view[i] = Math.floor(Math.random() * 256);
    }

    return view;
}

/**
 * Write specific data to a buffer at an offset
 * @param {ArrayBuffer|Uint8Array} buffer - Target buffer or view
 * @param {Uint8Array} data - Data to write
 * @param {number} offset - Offset to write at
 */
export function writeToBuffer(buffer, data, offset = 0) {
    let view = buffer;
    if (buffer instanceof ArrayBuffer) {
        view = new Uint8Array(buffer);
    }
    view.set(data, offset);
}

/**
 * Read data from buffer
 * @param {ArrayBuffer|Uint8Array} buffer - Source buffer or view
 * @param {number} offset - Offset to read from
 * @param {number} length - Number of bytes to read
 * @returns {Uint8Array} The data
 */
export function readFromBuffer(buffer, offset, length) {
    let view = buffer;
    if (buffer instanceof ArrayBuffer) {
        view = new Uint8Array(buffer);
    }
    return view.slice(offset, offset + length);
}

/**
 * Compare two buffers for equality
 * @param {ArrayBuffer|Uint8Array} buffer1 - First buffer
 * @param {ArrayBuffer|Uint8Array} buffer2 - Second buffer
 * @returns {boolean} True if buffers are identical
 */
export function compareBuffers(buffer1, buffer2) {
    let view1 = buffer1;
    let view2 = buffer2;

    if (buffer1 instanceof ArrayBuffer) {
        view1 = new Uint8Array(buffer1);
    }
    if (buffer2 instanceof ArrayBuffer) {
        view2 = new Uint8Array(buffer2);
    }

    if (view1.length !== view2.length) {
        return false;
    }

    for (let i = 0; i < view1.length; i++) {
        if (view1[i] !== view2[i]) {
            return false;
        }
    }

    return true;
}

/**
 * Get differences between two buffers
 * @param {ArrayBuffer} buffer1 - First buffer
 * @param {ArrayBuffer} buffer2 - Second buffer
 * @returns {Array} Array of { offset, expected, actual }
 */
export function getBufferDifferences(buffer1, buffer2) {
    const view1 = new Uint8Array(buffer1);
    const view2 = new Uint8Array(buffer2);
    const length = Math.min(view1.length, view2.length);
    const differences = [];

    for (let i = 0; i < length; i++) {
        if (view1[i] !== view2[i]) {
            differences.push({ offset: i, expected: view1[i], actual: view2[i] });
        }
    }

    if (buffer1.byteLength !== buffer2.byteLength) {
        differences.push({ offset: length, expected: buffer1.byteLength, actual: buffer2.byteLength });
    }

    return differences;
}

/**
 * Create a MemoryDistributor instance for testing
 * @param {string} peerId - Unique peer ID
 * @param {number} memorySize - Size in bytes
 * @param {object} config - Configuration options
 * @returns {object} State object with distributor and convenience methods
 */
export function createMemoryDistributor(peerId, memorySize, config = {}) {
    const buffer = createBuffer(memorySize);
    const view = new Uint8Array(buffer);
    const state = createDistributor(view, peerId, {
        pageSize: config.pageSize || 8192,
        scanInterval: config.scanInterval || 0, // disable auto-scan for tests
        ...config
    });

    // Add convenience methods for backward compatibility with tests
    state.scan = function () {
        const { patches } = scanFn(this);
        return patches;
    };

    state.applyPatches = function (patches) {
        return applyPatchesFn(this, patches);
    };

    state.getVectorClock = function () {
        return getVectorClockFn(this);
    };

    state.destroy = function () {
        return destroyFn(this);
    };

    return state;
}

/**
 * Create multiple synchronized peers
 * @param {number} peerCount - Number of peers to create
 * @param {number} memorySize - Memory size for each peer
 * @param {object} config - Configuration options
 * @returns {Array<MemoryDistributor>} Array of peer instances
 */
export function createPeers(peerCount, memorySize, config = {}) {
    const peers = [];
    for (let i = 0; i < peerCount; i++) {
        const peerId = `peer-${i}`;
        peers.push(createMemoryDistributor(peerId, memorySize, config));
    }
    return peers;
}

/**
 * Get a copy of a buffer for comparison
 * @param {ArrayBuffer|Uint8Array} buffer - Buffer to copy
 * @returns {ArrayBuffer} Copy of buffer
 */
export function copyBuffer(buffer) {
    let view = buffer;
    if (buffer instanceof ArrayBuffer) {
        view = new Uint8Array(buffer);
    }
    const copy = new ArrayBuffer(view.byteLength);
    new Uint8Array(copy).set(view);
    return copy;
}

/**
 * Time a function execution
 * @param {Function} fn - Function to time
 * @returns {object} { result, duration }
 */
export function time(fn) {
    const start = performance.now();
    const result = fn();
    const duration = performance.now() - start;
    return { result, duration };
}

/**
 * Time an async function execution
 * @param {Function} fn - Async function to time
 * @returns {Promise<object>} { result, duration }
 */
export async function timeAsync(fn) {
    const start = performance.now();
    const result = await fn();
    const duration = performance.now() - start;
    return { result, duration };
}

/**
 * Run a function multiple times and collect timing statistics
 * @param {Function} fn - Function to run
 * @param {number} iterations - Number of times to run
 * @param {Function} onProgress - Optional callback for progress updates
 * @returns {object} Statistics { min, max, avg, iterations }
 */
export function timingStats(fn, iterations, onProgress = null) {
    const times = [];

    for (let i = 0; i < iterations; i++) {
        const { duration } = time(fn);
        times.push(duration);

        if (onProgress && iterations > 100) {
            onProgress(i + 1, iterations);
        }
    }

    const min = Math.min(...times);
    const max = Math.max(...times);
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    const stdDev = Math.sqrt(times.reduce((a, t) => a + (t - avg) ** 2, 0) / times.length);

    return { min, max, avg, stdDev, iterations };
}

/**
 * Generate random test data
 * @param {number} size - Size in bytes
 * @returns {Uint8Array} Random data
 */
export function generateRandomData(size) {
    const data = new Uint8Array(size);
    for (let i = 0; i < size; i++) {
        data[i] = Math.floor(Math.random() * 256);
    }
    return data;
}

/**
 * Format bytes to human-readable format
 * @param {number} bytes - Number of bytes
 * @returns {string} Formatted string
 */
export function formatBytes(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${Math.round((bytes / k ** i) * 100) / 100} ${sizes[i]}`;
}

/**
 * Format milliseconds to readable format
 * @param {number} ms - Milliseconds
 * @returns {string} Formatted string
 */
export function formatDuration(ms) {
    if (ms < 1) return `${(ms * 1000).toFixed(2)} µs`;
    if (ms < 1000) return `${ms.toFixed(2)} ms`;
    return `${(ms / 1000).toFixed(2)} s`;
}

/**
 * Create a test result object
 * @param {string} name - Test name
 * @param {boolean} passed - Whether test passed
 * @param {any} details - Additional details
 * @returns {object} Result object
 */
export function createTestResult(name, passed, details = {}) {
    return {
        name,
        passed,
        timestamp: new Date().toISOString(),
        details
    };
}

/**
 * Memory usage snapshot
 * @returns {object} Memory usage stats
 */
export function getMemoryUsage() {
    if (typeof process !== 'undefined' && process.memoryUsage) {
        const usage = process.memoryUsage();
        return {
            heapUsed: usage.heapUsed,
            heapTotal: usage.heapTotal,
            rss: usage.rss,
            external: usage.external
        };
    }
    return {};
}

/**
 * Garbage collection if available
 */
export function forceGarbageCollection() {
    if (global.gc) {
        global.gc();
    }
}
