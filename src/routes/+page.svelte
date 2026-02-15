<script lang="ts">
	import type { PageData } from './$types.js';

	let { data }: { data: PageData } = $props();

	let selectedMovie = $state<(typeof data.movies)[number] | null>(null);

	// Client-side filtering state
	let selectedDate = $state(todayStr());
	let selectedCinema = $state('');

	function copenhagenDate(d: Date): string {
		return d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Copenhagen' });
	}

	function todayStr(): string {
		return copenhagenDate(new Date());
	}

	function getDayOptions() {
		const options: { label: string; value: string }[] = [];
		const now = new Date();
		for (let i = 0; i < 5; i++) {
			const date = new Date(now);
			date.setDate(now.getDate() + i);
			const dateStr = copenhagenDate(date);
			let label: string;
			if (i === 0) label = 'Today';
			else if (i === 1) label = 'Tomorrow';
			else label = date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
			options.push({ label, value: dateStr });
		}
		return options;
	}

	const dayOptions = getDayOptions();

	const GRACE_MS = 15 * 60 * 1000;

	let filteredMovies = $derived.by(() => {
		const now = Date.now();
		return data.movies
			.map((movie) => {
				let filtered = movie.screenings;

				filtered = filtered.filter((s: any) => copenhagenDate(new Date(s.startTime)) === selectedDate);
				filtered = filtered.filter((s: any) => new Date(s.startTime).getTime() + GRACE_MS > now);

				if (selectedCinema) {
					filtered = filtered.filter((s: any) => s.cinema.name === selectedCinema);
				}

				if (filtered.length === 0) return null;
				return { ...movie, screenings: filtered };
			})
			.filter((m): m is NonNullable<typeof m> => m !== null);
	});

	// Day selector sliding pill
	let dayButtons: HTMLButtonElement[] = $state([]);
	let pillStyle = $state('');
	let pillReady = $state(false);

	function updatePill() {
		const idx = dayOptions.findIndex((d) => d.value === selectedDate);
		const btn = dayButtons[idx];
		if (btn) {
			pillStyle = `width:${btn.offsetWidth}px;left:${btn.offsetLeft}px`;
			if (!pillReady) setTimeout(() => (pillReady = true), 50);
		}
	}

	$effect(() => {
		dayButtons;
		selectedDate;
		updatePill();
	});

	function formatTime(iso: string): string {
		return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
	}

	function groupByCinema(screenings: any[]) {
		const map = new Map<string, any[]>();
		for (const s of screenings) {
			const n = s.cinema.name;
			if (!map.has(n)) map.set(n, []);
			map.get(n)!.push(s);
		}
		for (const [, list] of map) {
			list.sort((a: any, b: any) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
		}
		return map;
	}

	function closeModal() {
		selectedMovie = null;
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') closeModal();
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- Header (desktop) -->
<div class="hidden sm:my-8 sm:block">
	<h1
		class="mb-4 text-center text-5xl tracking-tight"
		style="font-family: 'Space Grotesk', sans-serif;"
	>
		Bioguiden 🍿
	</h1>

	<!-- Cinema filter pills -->
	<div class="mb-5 flex flex-wrap justify-center gap-1.5 md:gap-2">
		<button
			class="rounded-md px-3 py-1.5 text-sm font-medium transition-all duration-200 ease-out focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-neutral-900 {!selectedCinema ? 'bg-neutral-800/30 text-white shadow-sm' : 'bg-neutral-800/60 text-neutral-400 hover:bg-neutral-700/80 hover:text-neutral-200'}"
			onclick={() => (selectedCinema = '')}
		>
			All Cinemas
		</button>
		{#each data.cinemas as cinema}
			<button
				class="rounded-md px-3 py-1.5 text-sm font-medium transition-all duration-200 ease-out focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-neutral-900 {selectedCinema === cinema ? 'bg-neutral-800/30 text-white shadow-sm' : 'bg-neutral-800/60 text-neutral-400 hover:bg-neutral-700/80 hover:text-neutral-200'}"
				onclick={() => (selectedCinema = cinema)}
			>
				{cinema}
			</button>
		{/each}
	</div>

	<!-- Day selector (desktop) -->
	<div class="flex justify-center">
		<div class="relative flex items-center rounded-full bg-neutral-800 p-1">
			<div
				class="absolute h-[calc(100%-10px)] rounded-full bg-white shadow-sm {pillReady ? 'transition-all duration-300 ease-out' : ''}"
				style={pillStyle}
			></div>
			{#each dayOptions as day, i}
				<button
					bind:this={dayButtons[i]}
					class="relative z-10 rounded-full px-3 py-1.5 text-sm font-medium transition-colors duration-200 {selectedDate === day.value ? 'text-neutral-900' : 'text-neutral-400 hover:text-neutral-200'}"
					onclick={() => (selectedDate = day.value)}
				>
					{day.label}
				</button>
			{/each}
		</div>
	</div>
</div>

<!-- Movie poster grid -->
{#if filteredMovies.length === 0}
	<div class="flex flex-col items-center justify-center py-16 text-center">
		<p class="text-lg text-neutral-400">No showings found</p>
		<p class="mt-1 text-sm text-neutral-500">Try a different day or cinema</p>
	</div>
{:else}
	<div
		class="-mx-1 mb-24 grid grid-cols-[repeat(auto-fill,minmax(min(9rem,100%),2fr))] gap-4 sm:mx-0 sm:mb-8 sm:grid-cols-[repeat(auto-fill,minmax(min(12rem,100%),2fr))] sm:gap-6 sm:pt-4"
	>
		{#each filteredMovies as movie}
			<div
				role="button"
				tabindex="0"
				class="group block aspect-2/3 w-full cursor-pointer touch-manipulation overflow-visible rounded-lg bg-neutral-900 [@media(hover:hover)]:hover:z-50"
				onclick={() => (selectedMovie = movie)}
				onkeydown={(e) => { if (e.key === 'Enter') selectedMovie = movie; }}
			>
				{#if movie.posterUrl}
					<img
						src={movie.posterUrl}
						alt={movie.title}
						loading="lazy"
						class="pointer-events-none h-full w-full rounded-lg object-cover [@media(hover:hover)]:transition-transform [@media(hover:hover)]:duration-300 [@media(hover:hover)]:ease-out [@media(hover:hover)]:group-hover:scale-[1.02]"
					/>
				{:else}
					<div
						class="flex h-full w-full items-center justify-center rounded-lg bg-neutral-900 p-3 text-center text-sm text-neutral-500"
					>
						{movie.title}
					</div>
				{/if}
			</div>
		{/each}
	</div>
{/if}

<!-- Mobile bottom bar -->
<div class="fixed inset-x-0 bottom-0 z-40 w-full px-4 pb-4 sm:hidden">
	<!-- Cinema select -->
	<div class="relative mb-2">
		<select
			class="w-full appearance-none rounded-full border border-neutral-700/50 bg-neutral-900/95 py-2 pr-8 pl-4 text-center text-sm text-neutral-100 shadow-lg backdrop-blur-sm focus:outline-none"
			value={selectedCinema}
			onchange={(e) => (selectedCinema = (e.target as HTMLSelectElement).value)}
		>
			<option value="" class="bg-neutral-800 text-white">All Cinemas</option>
			{#each data.cinemas as cinema}
				<option value={cinema} class="bg-neutral-800 text-white">{cinema}</option>
			{/each}
		</select>
		<svg class="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-neutral-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
		</svg>
	</div>

	<!-- Day selector (mobile) -->
	<div class="relative flex items-center rounded-full bg-neutral-800/90 p-1 shadow-md">
		<div
			class="absolute h-[calc(100%-10px)] rounded-full bg-white shadow-sm {pillReady ? 'transition-all duration-300 ease-out' : ''}"
			style={pillStyle}
		></div>
		{#each dayOptions as day, i}
			<button
				bind:this={dayButtons[i]}
				class="relative z-10 flex-1 rounded-full px-2 py-1.5 text-xs font-medium transition-colors duration-200 {selectedDate === day.value ? 'text-neutral-900' : 'text-neutral-400 hover:text-neutral-200'}"
				onclick={() => (selectedDate = day.value)}
			>
				{day.label}
			</button>
		{/each}
	</div>
</div>

<!-- Movie detail modal -->
{#if selectedMovie}
	<div class="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/95 p-4 sm:items-center sm:p-8" role="dialog">
		<!-- Backdrop -->
		<button class="absolute inset-0 cursor-default" onclick={closeModal} aria-label="Close modal"></button>

		<!-- Close button -->
		<button
			class="absolute top-4 right-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
			onclick={closeModal}
		>
			<svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
			</svg>
		</button>

		<!-- Content -->
		<div class="relative z-10 w-full max-w-4xl">
			<div class="grid gap-6 md:grid-cols-[280px_1fr] md:gap-8 lg:grid-cols-[360px_1fr]">
				<!-- Poster -->
				<div class="mx-auto w-48 sm:w-full">
					{#if selectedMovie.posterUrl}
						<img
							src={selectedMovie.posterUrl}
							alt={selectedMovie.title}
							class="w-full rounded-lg"
						/>
					{/if}
				</div>

				<!-- Info -->
				<div>
					<h2 class="text-2xl font-bold text-balance text-white md:text-3xl">
						{selectedMovie.title}
					</h2>

					<!-- Meta -->
					<div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-neutral-500">
						{#if selectedMovie.year}
							<span>{selectedMovie.year}</span>
							<span>·</span>
						{/if}
						{#if selectedMovie.runtime}
							<span>{selectedMovie.runtime} min</span>
							<span>·</span>
						{/if}
						{#if selectedMovie.genres.length > 0}
							<span>{selectedMovie.genres.join(', ')}</span>
						{/if}
						{#if selectedMovie.tmdbRating}
							<span>·</span>
							<span class="inline-flex items-center gap-1">
								<svg class="h-3.5 w-3.5 text-yellow-400" fill="currentColor" viewBox="0 0 20 20">
									<path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
								</svg>
								{selectedMovie.tmdbRating.toFixed(1)}
							</span>
						{/if}
					</div>

					<!-- Trailer -->
					{#if selectedMovie.trailerUrl}
						<a
							href={selectedMovie.trailerUrl}
							target="_blank"
							rel="noopener noreferrer"
							class="mt-3 inline-flex items-center gap-1.5 text-sm text-neutral-400 transition-colors hover:text-white"
						>
							<svg class="h-4 w-4" fill="currentColor" viewBox="0 0 20 20">
								<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clip-rule="evenodd" />
							</svg>
							Watch trailer
						</a>
					{/if}

					<!-- Synopsis -->
					{#if selectedMovie.synopsis}
						<p class="mt-4 text-sm leading-relaxed text-neutral-400 md:text-base">
							{selectedMovie.synopsis}
						</p>
					{/if}

					<!-- Showtimes -->
					<div class="mt-6">
						<div class="flex flex-col gap-3">
							{#each [...groupByCinema(selectedMovie.screenings)] as [cinemaName, screenings]}
								<div class="flex flex-col gap-1.5 md:grid md:grid-cols-[auto_1fr] md:items-baseline md:gap-x-3">
									<span class="text-sm font-medium text-neutral-300">{cinemaName}</span>
									<div class="flex flex-wrap gap-1.5">
										{#each screenings as s}
											<a
												href={s.bookingUrl || '#'}
												target="_blank"
												rel="noopener noreferrer"
												class="relative rounded bg-neutral-800 px-2 py-1.5 text-sm tabular-nums text-neutral-400 transition-colors hover:bg-neutral-700 hover:text-white"
											>
												{formatTime(s.startTime)}
												{#if s.isIMAX}
													<span class="absolute -top-1.5 -right-1.5 rounded bg-red-600 px-1 text-[8px] font-bold text-white">IMAX</span>
												{/if}
												{#if s.is3D}
													<span class="absolute -top-1.5 -right-1.5 rounded bg-blue-600 px-1 text-[8px] font-bold text-white">3D</span>
												{/if}
											</a>
										{/each}
									</div>
								</div>
							{/each}
						</div>
					</div>
				</div>
			</div>

			<!-- TMDB attribution -->
			<div class="mt-8 text-center text-[10px] text-neutral-600">
				<a href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer">
					<img src="https://www.themoviedb.org/assets/2/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg" alt="TMDB" class="mx-auto mb-1 h-3 opacity-40" />
				</a>
				This website uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.
			</div>
		</div>
	</div>
{/if}
