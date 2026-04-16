import { Loader, SectionBox } from '@kinvolk/headlamp-plugin/lib/components/common';
import K8s from '@kinvolk/headlamp-plugin/lib/k8s';
import { Alert, Box, Tab, Tabs, Typography } from '@mui/material';
import React, { useMemo, useState } from 'react';
import { isIGInstalled } from '../gadgets/conn';
import { FlamegraphView } from './FlamegraphView';
import { ProfileDataTable } from './ProfileDataTable';
import { ProfileSummaryCards } from './ProfileSummaryCards';
import { ProfilingControls } from './ProfilingControls';
import { useProfileCuda } from './useProfileCuda';

export function GPUProfilingPage() {
  const [nodes] = K8s.ResourceClasses.Node.useList();
  const [pods] = K8s.ResourceClasses.Pod.useList();
  const [duration, setDuration] = useState(30);
  const [tab, setTab] = useState(0);

  const firstNode = useMemo(() => nodes?.[0]?.jsonData?.metadata?.name || '', [nodes]);
  const [nodeName, setNodeName] = useState('');
  React.useEffect(() => {
    if (!nodeName && firstNode) {
      setNodeName(firstNode);
    }
  }, [nodeName, firstNode]);

  // All hooks called unconditionally before any early returns (React Rules of Hooks)
  const profiler = useProfileCuda(nodeName || null, pods as any[] | null);
  const isProfiling = profiler.status === 'profiling';

  if (nodes === null || pods === null) {
    return <Loader title="Loading GPU profiling" />;
  }

  if (!isIGInstalled(pods)) {
    return (
      <SectionBox title="GPU Profiling">
        <Alert severity="warning">Inspektor Gadget is not installed or not running.</Alert>
      </SectionBox>
    );
  }

  return (
    <SectionBox
      title={
        <Box>
          <Typography variant="h5">GPU Profiling (profile_cuda)</Typography>
          <Typography variant="body2" color="text.secondary">
            Traces CUDA memory allocations via IG uprobes and renders interactive flamegraphs.
          </Typography>
        </Box>
      }
    >
      <ProfilingControls
        nodes={nodes as any[]}
        nodeName={nodeName}
        setNodeName={setNodeName}
        duration={duration}
        setDuration={setDuration}
        isConnected={profiler.isConnected}
        isProfiling={isProfiling}
        onStart={() => profiler.startProfiling(duration)}
        onStop={profiler.stopProfiling}
      />

      {profiler.status === 'profiling' && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Profiling in progress... {profiler.elapsed}s / {duration}s
        </Alert>
      )}

      {profiler.status === 'error' && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {profiler.error}
        </Alert>
      )}

      <ProfileSummaryCards summary={profiler.summary} />

      <Box>
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab label="Flamegraph" />
          <Tab label="Table" />
        </Tabs>
      </Box>

      {tab === 0 && <FlamegraphView data={profiler.flamegraph} />}
      {tab === 1 && <ProfileDataTable entries={profiler.rawEntries} />}
    </SectionBox>
  );
}
