import { Table } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React, { useMemo } from 'react';
import { formatBytes, IGProfileEntry } from './flamegraphTransform';

interface Props {
  entries: IGProfileEntry[];
}

export function ProfileDataTable({ entries }: Props) {
  const rows = useMemo(() => {
    return (entries || []).map(e => {
      const raw = e.__raw || e;
      const namespace = raw?.k8s?.namespace || raw?.['k8s.namespace'] || 'default';
      const podName = raw?.k8s?.podName || raw?.['k8s.podName'] || 'unknown-pod';
      const containerName = raw?.k8s?.containerName || raw?.['k8s.containerName'] || 'unknown-container';
      const processName = raw?.proc?.comm || raw?.['proc.comm'] || 'unknown-process';
      const count = Number(raw?.count || 0);
      const symbols = raw?.ustack_raw?.symbols || raw?.['ustack_raw.symbols'] || [];
      const topFrame = Array.isArray(symbols) && symbols.length ? symbols[0] : 'unknown-frame';

      return {
        namespace,
        podName,
        containerName,
        processName,
        bytes: count,
        allocated: formatBytes(count),
        topFrame,
      };
    });
  }, [entries]);

  const columns = useMemo(
    () => [
      { header: 'Namespace', accessorKey: 'namespace' },
      { header: 'Pod', accessorKey: 'podName' },
      { header: 'Container', accessorKey: 'containerName' },
      { header: 'Process', accessorKey: 'processName' },
      { header: 'Allocated', accessorKey: 'allocated' },
      { header: 'Top stack frame', accessorKey: 'topFrame' },
    ],
    []
  );

  return <Table columns={columns as any} data={rows as any} loading={false} />;
}
