// Simple FNV-1a hash implementation for fast, non-cryptographic hashing
export function fnv1a(data) {
  let hash = 2166136261;
  for (let i = 0; i < data.length; i++) {
    hash ^= data[i];
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
