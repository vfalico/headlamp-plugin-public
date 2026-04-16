export interface IGProfileEntry {
  'k8s.namespace'?: string;
  'k8s.podName'?: string;
  'k8s.containerName'?: string;
  'proc.comm'?: string;
  count?: number;
  'ustack_raw.symbols'?: string[] | string;
  __raw?: any;
}

export interface FlameNode {
  name: string;
  value: number;
  children: FlameNode[];
}

/**
 * Parse IG symbol strings like "[0]_Z11alloc_largev; [1]main; [2][unknown:...];"
 * into an array of cleaned frame names: ["_Z11alloc_largev", "main", "[unknown:...]"]
 */
function parseSymbolString(symbolStr: string): string[] {
  if (!symbolStr || typeof symbolStr !== 'string') return [];
  return symbolStr
    .split('; ')
    .map(s => s.trim())
    .filter(s => s.length > 0)
    .map(s => s.replace(/^\[\d+\]/, ''));  // strip [N] prefix
}

function normalizeEntry(entry: IGProfileEntry): Required<IGProfileEntry> {
  const raw = entry.__raw || entry;
  const ns = raw?.k8s?.namespace || raw?.['k8s.namespace'] || entry['k8s.namespace'] || 'default';
  const pod = raw?.k8s?.podName || raw?.['k8s.podName'] || entry['k8s.podName'] || 'unknown-pod';
  const container =
    raw?.k8s?.containerName ||
    raw?.['k8s.containerName'] ||
    entry['k8s.containerName'] ||
    'unknown-container';
  const proc = raw?.proc?.comm || raw?.['proc.comm'] || entry['proc.comm'] || 'unknown-process';
  const count = Number(raw?.count ?? entry.count ?? 0) || 0;

  // Handle symbols: can be an array, a string (from real IG data), or missing
  const symbolsFromNested = raw?.ustack_raw?.symbols;
  const symbolsFromFlat = raw?.['ustack_raw.symbols'] || entry['ustack_raw.symbols'];
  let symbols: string[];

  if (Array.isArray(symbolsFromNested)) {
    symbols = symbolsFromNested;
  } else if (typeof symbolsFromNested === 'string') {
    symbols = parseSymbolString(symbolsFromNested);
  } else if (Array.isArray(symbolsFromFlat)) {
    symbols = symbolsFromFlat;
  } else if (typeof symbolsFromFlat === 'string') {
    symbols = parseSymbolString(symbolsFromFlat);
  } else {
    symbols = [];
  }

  return {
    'k8s.namespace': ns,
    'k8s.podName': pod,
    'k8s.containerName': container,
    'proc.comm': proc,
    count,
    'ustack_raw.symbols': symbols,
    __raw: raw,
  };
}

function getOrCreateChild(node: FlameNode, name: string): FlameNode {
  let child = node.children.find(c => c.name === name);
  if (!child) {
    child = { name, value: 0, children: [] };
    node.children.push(child);
  }
  return child;
}

export function transformToFlamegraph(entries: IGProfileEntry[]): FlameNode {
  const root: FlameNode = { name: 'CUDA Memory Allocations', value: 0, children: [] };

  for (const rawEntry of entries || []) {
    const entry = normalizeEntry(rawEntry);
    if (entry.count <= 0) continue;

    const podNode = getOrCreateChild(root, `Pod: ${entry['k8s.namespace']}/${entry['k8s.podName']}`);
    const containerNode = getOrCreateChild(podNode, `Container: ${entry['k8s.containerName']}`);
    const procNode = getOrCreateChild(containerNode, `Process: ${entry['proc.comm']}`);

    const symbols = [...(entry['ustack_raw.symbols'] as string[] || [])].reverse();
    let current = procNode;

    if (symbols.length === 0) {
      const leaf = getOrCreateChild(current, 'unknown-stack');
      leaf.value += entry.count;
      continue;
    }

    for (const frame of symbols) {
      const safeFrame = String(frame || 'unknown-frame');
      current = getOrCreateChild(current, safeFrame);
    }

    current.value += entry.count;
  }

  rollupValues(root);
  sortTree(root);
  return root;
}

function rollupValues(node: FlameNode): number {
  let total = node.value || 0;
  for (const child of node.children) {
    total += rollupValues(child);
  }
  node.value = total;
  return total;
}

function sortTree(node: FlameNode): void {
  node.children.sort((a, b) => b.value - a.value);
  node.children.forEach(sortTree);
}

export function summarizeProfile(entries: IGProfileEntry[]) {
  const normalized = (entries || []).map(normalizeEntry);
  const totalBytes = normalized.reduce((sum, e) => sum + (e.count || 0), 0);
  const uniqueStacks = normalized.length;
  const podCount = new Set(normalized.map(e => `${e['k8s.namespace']}/${e['k8s.podName']}`)).size;
  const containerCount = new Set(normalized.map(e => e['k8s.containerName'])).size;

  const topAllocators = normalized
    .slice()
    .sort((a, b) => (b.count || 0) - (a.count || 0))
    .slice(0, 10)
    .map(e => ({
      pod: `${e['k8s.namespace']}/${e['k8s.podName']}`,
      container: e['k8s.containerName'],
      process: e['proc.comm'],
      bytes: e.count || 0,
      topFrame: ((e['ustack_raw.symbols'] as string[]) || [])[0] || 'unknown',
    }));

  return { totalBytes, uniqueStacks, podCount, containerCount, topAllocators };
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  const rounded = value >= 100 ? value.toFixed(0) : value.toFixed(2);
  return `${rounded} ${units[idx]}`;
}
