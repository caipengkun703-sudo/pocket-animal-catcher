<script setup lang="ts">
defineProps<{ name: string }>();
const paths: Record<string, string> = {
  home: 'M3 10.5 12 3l9 7.5M5.5 9.5V21h5v-6h3v6h5V9.5',
  levels: 'm3 8 9-5 9 5-9 5-9-5Zm0 4.5 9 5 9-5M3 17l9 5 9-5',
  animals: 'M7 13c-1 1-3.5 3.5-2 6 1.5 2.2 4.8.3 7 .3s5.5 1.9 7-.3c1.5-2.5-1-5-2-6-2.5-3.4-7.5-3.4-10 0ZM4 7c-2 0-2 4.3.5 4.3S6.5 7 4 7Zm5-4c-2.5 0-2 5 .5 5S11.5 3 9 3Zm6 0c-2.5 0-3 5-.5 5S17.5 3 15 3Zm5 4c-2.5 0-3 4.3-.5 4.3S22.5 7 20 7Z',
  players: 'M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM4 21v-2a8 8 0 0 1 16 0v2',
  operations: 'M3 7h8m4 0h6M3 17h3m4 0h11M11 4v6h4V4Zm-5 10v6h4v-6Z',
  analytics: 'M3 3v17h18M7 15l4-5 4 2 5-7',
  system: 'M12 2 3.5 5.5v6c0 4.4 3.5 7.9 8.5 10.5 5-2.6 8.5-6.1 8.5-10.5v-6L12 2Zm-4 10 2.5 2.5 5-5',
  arrow: 'm8.5 5 7 7-7 7', exit: 'M10 4H4v16h6m4-12 4 4-4 4m-5-4h10',
  refresh: 'M20 5v5h-5M4.5 10a8 8 0 0 1 13.8-4.2L20 8m-.5 6a8 8 0 0 1-13.8 4.2L4 16m0 3v-5h5',
  menu: 'M3 6h18M3 12h18M3 18h18',
  book: 'M3 4h6c2 0 3 1 3 2v15c0-2-1-3-3-3H3V4Zm9 2c0-1 1-2 3-2h6v14h-6c-2 0-3 1-3 3',
  database: 'M3.5 6v12c0 5 17 5 17 0V6M3.5 6c0-5 17-5 17 0s-17 5-17 0Zm0 6c0 5 17 5 17 0',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-5v5l3 2',
  folder: 'M3 6h6l2 2h10v12H3V6Z'
};
</script>
<template><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="paths[name]"/></svg></template>
