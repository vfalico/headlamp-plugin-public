import { Box, Button, FormControl, InputLabel, MenuItem, Select, Typography } from '@mui/material';
import React from 'react';

interface ProfilingControlsProps {
  nodes: any[];
  nodeName: string;
  setNodeName: (name: string) => void;
  duration: number;
  setDuration: (seconds: number) => void;
  isConnected: boolean;
  isProfiling: boolean;
  onStart: () => void;
  onStop: () => void;
}

export function ProfilingControls({
  nodes,
  nodeName,
  setNodeName,
  duration,
  setDuration,
  isConnected,
  isProfiling,
  onStart,
  onStop,
}: ProfilingControlsProps) {
  return (
    <Box display="flex" gap={2} flexWrap="wrap" alignItems="center" mb={2}>
      <FormControl size="small" sx={{ minWidth: 260 }}>
        <InputLabel id="gpu-node-label">Node</InputLabel>
        <Select
          labelId="gpu-node-label"
          label="Node"
          value={nodeName}
          onChange={e => setNodeName(String(e.target.value))}
        >
          {nodes.map((n: any) => {
            const name = n?.jsonData?.metadata?.name || n?.metadata?.name;
            if (!name) return null;
            return (
              <MenuItem value={name} key={name}>
                {name}
              </MenuItem>
            );
          })}
        </Select>
      </FormControl>

      <FormControl size="small" sx={{ minWidth: 140 }}>
        <InputLabel id="gpu-duration-label">Duration</InputLabel>
        <Select
          labelId="gpu-duration-label"
          label="Duration"
          value={String(duration)}
          onChange={e => setDuration(Number(e.target.value))}
        >
          <MenuItem value="10">10s</MenuItem>
          <MenuItem value="20">20s</MenuItem>
          <MenuItem value="30">30s</MenuItem>
          <MenuItem value="60">60s</MenuItem>
        </Select>
      </FormControl>

      <Button variant="contained" disabled={!isConnected || isProfiling} onClick={onStart}>
        Start Profiling
      </Button>
      <Button variant="outlined" disabled={!isProfiling} onClick={onStop}>
        Stop
      </Button>

      <Typography variant="body2" color={isConnected ? 'success.main' : 'error.main'}>
        {isConnected ? 'IG connection ready' : 'IG connection not ready'}
      </Typography>
    </Box>
  );
}
