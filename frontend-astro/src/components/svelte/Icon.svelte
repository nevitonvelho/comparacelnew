<script lang="ts">

export let name: string; export let size = 20; let className = ''; export { className as class };
const paths: Record<string, string> = {
  battery: 'M2 7h17v10H2V7Zm20 3v4M6 10v4m4-4v4m4-4v4',
  image: 'M3 3h18v18H3V3Zm2 14 5-6 4 4 3-3 3 5M8 7h.01',
  search: 'm21 21-4.4-4.4M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z',
  compare: 'M3 7h16m-4-4 4 4-4 4M21 17H5m4-4-4 4 4 4',
  user: 'M20 21v-2a7 7 0 0 0-14 0v2M17 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
  chevron: 'm7 10 5 5 5-5',
  menu: 'M4 6h16M4 12h16M4 18h16',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  external: 'M14 3h7v7m0-7L10 14M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5',
  phone: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM10 5h4M11 19h2',
  laptop: 'M5 4h14v12H5V4ZM2 20l2-4h16l2 4H2Z',
  tv: 'M3 5h18v13H3V5ZM8 22h8m-4-4v4',
  headphones: 'M3 14v-3a9 9 0 0 1 18 0v3M3 12h3v9H3v-9Zm15 0h3v9h-3v-9Z',
  appliance: 'M5 2h14v20H5V2ZM5 7h14M8 4h.01M11 4h.01M17 14a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
  watch: 'M8 7h8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm0 0 1-5h6l1 5m-8 10 1 5h6l1-5m-4-7v3l2 1',
  game: 'M6 7h12a4 4 0 0 1 4 4v6a3 3 0 0 1-5 2l-3-3h-4l-3 3a3 3 0 0 1-5-2v-6a4 4 0 0 1 4-4ZM6 10v6m-3-3h6m7-2h.01m3 3h.01M12 7V3',
  home: 'm2 11 10-9 10 9M5 9v13h14V9M9 22v-8h6v8',
  chip: 'M7 7h10v10H7V7ZM10 10h4v4h-4v-4ZM9 2v5m6-5v5M9 17v5m6-5v5M2 9h5m-5 6h5m10-6h5m-5 6h5',
  car: 'm4 9 2-6h12l2 6M2 9h20v10H2V9ZM5 19v3m14-3v3M5 13h2m10 0h2',
  mouse: 'M12 2a7 7 0 0 0-7 7v6a7 7 0 0 0 14 0V9a7 7 0 0 0-7-7Zm0 0v7M5 9h14',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  shield: 'm12 2 9 4v6c0 6-9 10-9 10S3 18 3 12V6l9-4Zm-4 10 3 3 5-6',
  chart: 'M4 13h4v8H4v-8Zm6-5h4v13h-4V8Zm6-6h4v19h-4V2Z',
  tag: 'M20 13 11 22 2 13V2h11l9 9-2 2ZM7 7h.01',
  bag: 'M4 7h16l1 15H3L4 7Zm4 0V5a4 4 0 0 1 8 0v2',
  check: 'm5 12 4 4L19 6',
  sparkles: 'm12 2 2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7L12 2Z',
  close: 'm6 6 12 12M6 18 18 6',
};
</script>
<svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class={className}><path d={paths[name] ?? paths.sparkles} /></svg>
