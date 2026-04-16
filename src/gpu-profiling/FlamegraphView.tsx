import { Box, Button, FormControlLabel, Switch, TextField, Typography } from '@mui/material';
import * as d3 from 'd3';
import flamegraph from 'd3-flame-graph';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlameNode, formatBytes } from './flamegraphTransform';

interface FlamegraphViewProps {
  data: FlameNode | null;
  height?: number;
}

export function FlamegraphView({ data, height = 20 }: FlamegraphViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const detailsRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<any>(null);
  const [search, setSearch] = useState('');
  const [inverted, setInverted] = useState(false);

  const hasData = useMemo(() => Boolean(data && data.children && data.children.length > 0), [data]);

  useEffect(() => {
    if (!containerRef.current || !data || !hasData) {
      return;
    }

    d3.select(containerRef.current).selectAll('*').remove();

    const width = containerRef.current.clientWidth || 1200;
    const fg = (flamegraph() as any)
      .width(width)
      .cellHeight(height)
      .transitionDuration(250)
      .minFrameSize(2)
      .inverted(inverted)
      .selfValue(false)
      .setLabelHandler((d: any) => {
        const bytes = Number(d?.data?.value || 0);
        return `${String(d?.data?.name || 'unknown')} (${formatBytes(bytes)})`;
      })
      .setColorMapper((d: any, originalColor: string) => {
        const name = String(d?.data?.name || '');
        if (name.startsWith('Pod:')) return '#4f6d9b';
        if (name.startsWith('Container:')) return '#2f8f83';
        if (name.startsWith('Process:')) return '#6e8f2f';
        if (name.startsWith('cuMem')) return '#b35353';
        return originalColor;
      });

    if (detailsRef.current) {
      fg.setDetailsElement(detailsRef.current);
    }

    d3.select(containerRef.current).datum(data).call(fg);
    chartRef.current = fg;

    return () => {
      if (containerRef.current) {
        d3.select(containerRef.current).selectAll('*').remove();
      }
    };
  }, [data, hasData, height, inverted]);

  useEffect(() => {
    if (!chartRef.current) return;
    if (!search) {
      chartRef.current.clear?.();
      return;
    }
    chartRef.current.search?.(search);
  }, [search]);

  if (!hasData) {
    return (
      <Box mt={2} p={2} border={1} borderColor="divider" borderRadius={1}>
        <Typography variant="body1">No CUDA allocations captured.</Typography>
        <Typography variant="body2" color="text.secondary">
          Run a CUDA workload (PyTorch/vLLM) and profile again.
        </Typography>
      </Box>
    );
  }

  return (
    <Box mt={2}>
      <Box display="flex" gap={2} alignItems="center" mb={1} flexWrap="wrap">
        <TextField
          size="small"
          label="Search frames"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <Button variant="outlined" onClick={() => chartRef.current?.resetZoom?.()}>
          Reset Zoom
        </Button>
        <FormControlLabel
          control={<Switch checked={inverted} onChange={e => setInverted(e.target.checked)} />}
          label="Icicle mode"
        />
      </Box>
      <Box
        ref={containerRef}
        sx={{
          width: '100%',
          overflowX: 'auto',
          '& .d3-flame-graph text': { fill: '#ffffff', fontSize: '12px' },
          '& .d3-flame-graph rect': { stroke: '#1e1e1e', strokeWidth: 0.3 },
        }}
      />
      <Box
        ref={detailsRef}
        mt={1}
        p={1}
        sx={{ fontFamily: 'monospace', bgcolor: 'background.paper', border: 1, borderColor: 'divider' }}
      >
        Hover frame to see details
      </Box>
    </Box>
  );
}
