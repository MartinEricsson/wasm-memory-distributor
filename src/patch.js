// Simple binary diff/patch using sparse offset-value pairs or run-length encoding
export function createPatch(oldData, newData) {
  const changes = [];
  let runStart = -1;
  let runLength = 0;

  for (let i = 0; i < newData.length; i++) {
    if (oldData[i] !== newData[i]) {
      if (runStart === -1) {
        runStart = i;
        runLength = 1;
      } else if (i === runStart + runLength) {
        runLength++;
      } else {
        // Flush previous run
        changes.push({
          offset: runStart,
          data: Array.from(newData.slice(runStart, runStart + runLength))
        });
        runStart = i;
        runLength = 1;
      }
    }
  }

  // Flush last run
  if (runStart !== -1) {
    changes.push({
      offset: runStart,
      data: Array.from(newData.slice(runStart, runStart + runLength))
    });
  }

  return changes;
}

export function applyPatch(target, patch) {
  for (const change of patch) {
    for (let i = 0; i < change.data.length; i++) {
      target[change.offset + i] = change.data[i];
    }
  }
}

export function serializePatch(patchData) {
  return JSON.stringify(patchData);
}

export function deserializePatch(serialized) {
  return JSON.parse(serialized);
}
