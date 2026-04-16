import { Card, CardContent, Grid, Typography } from '@mui/material';
import React from 'react';
import { formatBytes } from './flamegraphTransform';

interface ProfileSummaryCardsProps {
  summary: {
    totalBytes: number;
    uniqueStacks: number;
    podCount: number;
    containerCount: number;
  };
}

function Item({ label, value }: { label: string; value: string | number }) {
  return (
    <Card variant="outlined" sx={{ height: '100%' }}>
      <CardContent>
        <Typography variant="overline" color="text.secondary">
          {label}
        </Typography>
        <Typography variant="h6">{value}</Typography>
      </CardContent>
    </Card>
  );
}

export function ProfileSummaryCards({ summary }: ProfileSummaryCardsProps) {
  return (
    <Grid container spacing={2} mt={0.5} mb={1.5}>
      <Grid item xs={12} md={3}>
        <Item label="Total allocated" value={formatBytes(summary.totalBytes)} />
      </Grid>
      <Grid item xs={12} md={3}>
        <Item label="Unique stacks" value={summary.uniqueStacks} />
      </Grid>
      <Grid item xs={12} md={3}>
        <Item label="Pods" value={summary.podCount} />
      </Grid>
      <Grid item xs={12} md={3}>
        <Item label="Containers" value={summary.containerCount} />
      </Grid>
    </Grid>
  );
}
