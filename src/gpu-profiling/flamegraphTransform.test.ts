import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  IGProfileEntry,
  summarizeProfile,
  transformToFlamegraph,
} from './flamegraphTransform';

describe('transformToFlamegraph', () => {
  describe('empty/null input', () => {
    it('returns root node with correct name for empty array', () => {
      const r = transformToFlamegraph([]);
      expect(r.name).toBe('CUDA Memory Allocations');
    });

    it('returns root value 0 for empty array', () => {
      const r = transformToFlamegraph([]);
      expect(r.value).toBe(0);
    });

    it('returns no children for empty array', () => {
      const r = transformToFlamegraph([]);
      expect(r.children).toHaveLength(0);
    });

    it('handles null input gracefully', () => {
      const r = transformToFlamegraph(null as unknown as IGProfileEntry[]);
      expect(r.value).toBe(0);
      expect(r.children).toHaveLength(0);
    });
  });

  describe('single entry with flat fields', () => {
    const entry: IGProfileEntry = {
      'k8s.namespace': 'gpu-test',
      'k8s.podName': 'cuda-pod-1',
      'k8s.containerName': 'cuda-ct',
      'proc.comm': 'python3',
      count: 42,
      'ustack_raw.symbols': ['cuMemAlloc', 'train_step', 'main'],
    };

    it('root rollup value equals entry count', () => {
      const r = transformToFlamegraph([entry]);
      expect(r.value).toBe(42);
    });

    it('creates one pod child', () => {
      const r = transformToFlamegraph([entry]);
      expect(r.children).toHaveLength(1);
    });

    it('pod node name formatted correctly', () => {
      const r = transformToFlamegraph([entry]);
      expect(r.children[0].name).toBe('Pod: gpu-test/cuda-pod-1');
    });

    it('container node name formatted correctly', () => {
      const r = transformToFlamegraph([entry]);
      const container = r.children[0].children[0];
      expect(container.name).toBe('Container: cuda-ct');
    });

    it('process node name formatted correctly', () => {
      const r = transformToFlamegraph([entry]);
      const proc = r.children[0].children[0].children[0];
      expect(proc.name).toBe('Process: python3');
    });

    it('symbols are reversed (deepest frame at bottom of stack)', () => {
      const r = transformToFlamegraph([entry]);
      const proc = r.children[0].children[0].children[0];
      expect(proc.children[0].name).toBe('main');
    });

    it('leaf node accumulates count value', () => {
      const r = transformToFlamegraph([entry]);
      const proc = r.children[0].children[0].children[0];
      // reversed: main -> train_step -> cuMemAlloc
      const leaf = proc.children[0].children[0].children[0];
      expect(leaf.name).toBe('cuMemAlloc');
      expect(leaf.value).toBe(42);
    });
  });

  describe('zero-count entries', () => {
    const entry: IGProfileEntry = {
      'k8s.namespace': 'ns',
      'k8s.podName': 'p',
      'k8s.containerName': 'c',
      'proc.comm': 'x',
      count: 0,
      'ustack_raw.symbols': [],
    };

    it('count=0 entry ignored — root value = 0', () => {
      const r = transformToFlamegraph([entry]);
      expect(r.value).toBe(0);
    });

    it('count=0 entry — no children created', () => {
      const r = transformToFlamegraph([entry]);
      expect(r.children).toHaveLength(0);
    });
  });

  describe('empty symbols', () => {
    const entry: IGProfileEntry = {
      'k8s.namespace': 'ns',
      'k8s.podName': 'p',
      'k8s.containerName': 'c',
      'proc.comm': 'x',
      count: 7,
      'ustack_raw.symbols': [],
    };

    it('creates unknown-stack leaf', () => {
      const r = transformToFlamegraph([entry]);
      const proc = r.children[0].children[0].children[0];
      expect(proc.children[0].name).toBe('unknown-stack');
    });

    it('unknown-stack leaf has correct count value', () => {
      const r = transformToFlamegraph([entry]);
      const proc = r.children[0].children[0].children[0];
      expect(proc.children[0].value).toBe(7);
    });
  });

  describe('value accumulation for same stack', () => {
    const base = {
      'k8s.namespace': 'ns',
      'k8s.podName': 'p',
      'k8s.containerName': 'c',
      'proc.comm': 'x',
    };

    it('two entries same stack — values accumulate', () => {
      const entries: IGProfileEntry[] = [
        { ...base, count: 10, 'ustack_raw.symbols': ['A', 'B'] },
        { ...base, count: 20, 'ustack_raw.symbols': ['A', 'B'] },
      ];
      const r = transformToFlamegraph(entries);
      expect(r.value).toBe(30);
    });

    it('same stack leaf accumulates both counts to 30', () => {
      const entries: IGProfileEntry[] = [
        { ...base, count: 10, 'ustack_raw.symbols': ['A', 'B'] },
        { ...base, count: 20, 'ustack_raw.symbols': ['A', 'B'] },
      ];
      const r = transformToFlamegraph(entries);
      const proc = r.children[0].children[0].children[0];
      // reversed: B -> A (leaf)
      const leaf = proc.children[0].children[0];
      expect(leaf.value).toBe(30);
    });
  });

  describe('multiple pods create separate subtrees', () => {
    const entries: IGProfileEntry[] = [
      {
        'k8s.namespace': 'ns',
        'k8s.podName': 'pod-a',
        'k8s.containerName': 'c',
        'proc.comm': 'x',
        count: 5,
        'ustack_raw.symbols': ['F'],
      },
      {
        'k8s.namespace': 'ns',
        'k8s.podName': 'pod-b',
        'k8s.containerName': 'c',
        'proc.comm': 'x',
        count: 3,
        'ustack_raw.symbols': ['F'],
      },
    ];

    it('creates two pod subtrees', () => {
      const r = transformToFlamegraph(entries);
      expect(r.children).toHaveLength(2);
    });

    it('root value = sum of both pods', () => {
      const r = transformToFlamegraph(entries);
      expect(r.value).toBe(8);
    });

    it('children sorted by value descending', () => {
      const r = transformToFlamegraph(entries);
      expect(r.children[0].value).toBeGreaterThanOrEqual(r.children[1].value);
    });
  });

  describe('nested raw format', () => {
    it('extracts namespace from nested __raw k8s object', () => {
      const entry: IGProfileEntry = {
        __raw: {
          k8s: { namespace: 'nested-ns', podName: 'nested-pod', containerName: 'nested-c' },
          'proc.comm': 'sh',
          count: 15,
          'ustack_raw.symbols': ['Z'],
        },
      };
      const r = transformToFlamegraph([entry]);
      expect(r.children[0].name).toContain('nested-ns');
    });
  });

  describe('missing k8s fields use defaults', () => {
    it('uses default namespace and pod name', () => {
      const entry: IGProfileEntry = {
        count: 5,
        'ustack_raw.symbols': ['A'],
      };
      const r = transformToFlamegraph([entry]);
      expect(r.children[0].name).toBe('Pod: default/unknown-pod');
    });
  });

  describe('string symbol parsing (real IG format)', () => {
    it('parses IG string symbols with [N] prefixes from nested raw', () => {
      const entry: IGProfileEntry = {
        __raw: {
          k8s: { namespace: 'default', podName: 'cuda-test', containerName: 'cuda-test' },
          proc: { comm: 'cuda_driver_all' },
          count: 4294967296,
          ustack_raw: {
            symbols: '[0]_Z11alloc_largev; [1]main; [2][unknown:addr]; [3]_start; ',
          },
        },
      };
      const r = transformToFlamegraph([entry]);
      const proc = r.children[0].children[0].children[0];
      // reversed: _start -> [unknown:addr] -> main -> _Z11alloc_largev
      expect(proc.children[0].name).toBe('_start');
    });

    it('strips [N] prefix from each frame in string symbols', () => {
      const entry: IGProfileEntry = {
        __raw: {
          k8s: { namespace: 'default', podName: 'pod1', containerName: 'ct1' },
          proc: { comm: 'test' },
          count: 100,
          ustack_raw: {
            symbols: '[0]cuMemAlloc; [1]alloc_fn; [2]main; ',
          },
        },
      };
      const r = transformToFlamegraph([entry]);
      const proc = r.children[0].children[0].children[0];
      // reversed: main -> alloc_fn -> cuMemAlloc
      expect(proc.children[0].name).toBe('main');
      expect(proc.children[0].children[0].name).toBe('alloc_fn');
      expect(proc.children[0].children[0].children[0].name).toBe('cuMemAlloc');
    });

    it('handles flat string symbols from real IG data', () => {
      const entry: IGProfileEntry = {
        'k8s.namespace': 'default',
        'k8s.podName': 'cuda-test',
        'k8s.containerName': 'ct',
        'proc.comm': 'prog',
        count: 512,
        'ustack_raw.symbols': '[0]_Z16burst_phase_coolv; [1]main; ' as any,
      };
      const r = transformToFlamegraph([entry]);
      const proc = r.children[0].children[0].children[0];
      // reversed: main -> _Z16burst_phase_coolv
      expect(proc.children[0].name).toBe('main');
      expect(proc.children[0].children[0].name).toBe('_Z16burst_phase_coolv');
    });

    it('string symbols leaf gets correct allocation count', () => {
      const entry: IGProfileEntry = {
        __raw: {
          k8s: { namespace: 'ns', podName: 'p', containerName: 'c' },
          proc: { comm: 'x' },
          count: 999,
          ustack_raw: { symbols: '[0]funcA; [1]funcB; ' },
        },
      };
      const r = transformToFlamegraph([entry]);
      expect(r.value).toBe(999);
    });

    it('empty string symbols produces unknown-stack', () => {
      const entry: IGProfileEntry = {
        __raw: {
          k8s: { namespace: 'ns', podName: 'p', containerName: 'c' },
          proc: { comm: 'x' },
          count: 5,
          ustack_raw: { symbols: '' },
        },
      };
      const r = transformToFlamegraph([entry]);
      const proc = r.children[0].children[0].children[0];
      expect(proc.children[0].name).toBe('unknown-stack');
    });
  });
});

describe('summarizeProfile', () => {
  const entries: IGProfileEntry[] = [
    {
      'k8s.namespace': 'ns',
      'k8s.podName': 'p1',
      'k8s.containerName': 'c1',
      'proc.comm': 'x',
      count: 100,
      'ustack_raw.symbols': ['F1'],
    },
    {
      'k8s.namespace': 'ns',
      'k8s.podName': 'p1',
      'k8s.containerName': 'c2',
      'proc.comm': 'y',
      count: 50,
      'ustack_raw.symbols': ['F2'],
    },
    {
      'k8s.namespace': 'ns',
      'k8s.podName': 'p2',
      'k8s.containerName': 'c3',
      'proc.comm': 'z',
      count: 200,
      'ustack_raw.symbols': ['F3'],
    },
  ];

  it('totalBytes = sum of all counts', () => {
    const s = summarizeProfile(entries);
    expect(s.totalBytes).toBe(350);
  });

  it('uniqueStacks = number of entries', () => {
    const s = summarizeProfile(entries);
    expect(s.uniqueStacks).toBe(3);
  });

  it('podCount = number of unique pods', () => {
    const s = summarizeProfile(entries);
    expect(s.podCount).toBe(2);
  });

  it('containerCount = number of unique containers', () => {
    const s = summarizeProfile(entries);
    expect(s.containerCount).toBe(3);
  });

  it('topAllocators sorted by bytes descending', () => {
    const s = summarizeProfile(entries);
    expect(s.topAllocators[0].bytes).toBeGreaterThanOrEqual(s.topAllocators[1].bytes);
  });

  it('handles null input — zero stats', () => {
    const s = summarizeProfile(null as unknown as IGProfileEntry[]);
    expect(s.totalBytes).toBe(0);
    expect(s.uniqueStacks).toBe(0);
  });
});

describe('formatBytes', () => {
  it('returns "0 B" for zero', () => {
    expect(formatBytes(0)).toBe('0 B');
  });

  it('formats 1024 as KiB', () => {
    expect(formatBytes(1024)).toBe('1.00 KiB');
  });

  it('formats 1048576 as MiB', () => {
    expect(formatBytes(1048576)).toBe('1.00 MiB');
  });

  it('formats 500 as bytes', () => {
    expect(formatBytes(500)).toBe('500 B');
  });

  it('formats 1073741824 as GiB', () => {
    expect(formatBytes(1073741824)).toBe('1.00 GiB');
  });
});
