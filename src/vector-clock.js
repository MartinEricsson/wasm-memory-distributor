export function createVectorClock(peerId) {
  return {
    clock: new Map([[peerId, 0]]),
    peerId
  };
}

export function increment(vectorClock) {
  const newClock = clone(vectorClock);
  const current = newClock.clock.get(newClock.peerId) || 0;
  newClock.clock.set(newClock.peerId, current + 1);
  return newClock;
}

export function update(vectorClock, otherClock) {
  const newClock = clone(vectorClock);
  const otherClockMap = otherClock.clock instanceof Map ? otherClock.clock : otherClock;
  for (const [peerId, counter] of otherClockMap.entries()) {
    const current = newClock.clock.get(peerId) || 0;
    newClock.clock.set(peerId, Math.max(current, counter));
  }
  return newClock;
}

export function compare(vectorClock, otherClock) {
  let isGreater = false;
  let isLess = false;

  const otherClockMap = otherClock.clock instanceof Map ? otherClock.clock : otherClock;
  const allPeers = new Set([...vectorClock.clock.keys(), ...otherClockMap.keys()]);

  for (const peerId of allPeers) {
    const thisCount = vectorClock.clock.get(peerId) || 0;
    const otherCount = otherClockMap.get(peerId) || 0;

    if (thisCount > otherCount) {
      isGreater = true;
    } else if (thisCount < otherCount) {
      isLess = true;
    }
  }

  if (isGreater && !isLess) return 1;
  if (isLess && !isGreater) return -1;
  if (!isGreater && !isLess) return 0;
  return null; // concurrent
}

export function toJSON(vectorClock) {
  return Array.from(vectorClock.clock.entries()).map(([peerId, counter]) => ({
    peerId,
    counter
  }));
}

export function fromJSON(data, currentPeerId) {
  const vectorClock = createVectorClock(currentPeerId);
  vectorClock.clock.clear();
  for (const { peerId, counter } of data) {
    vectorClock.clock.set(peerId, counter);
  }
  return vectorClock;
}

export function clone(vectorClock) {
  return {
    clock: new Map(vectorClock.clock),
    peerId: vectorClock.peerId
  };
}
