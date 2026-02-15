<script lang="ts">
	import '../app.css';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500&display=swap" rel="stylesheet" />
	<link rel="preconnect" href="https://image.tmdb.org" />
	<title>Bioguiden — Copenhagen Cinema Showtimes</title>
	<meta name="description" content="All Copenhagen cinema showtimes in one place." />
	<meta name="theme-color" content="#000000" />
</svelte:head>

<main class="mx-auto max-w-[128rem] px-4 pt-2 pb-4 sm:pt-4">
	{@render children()}
</main>
