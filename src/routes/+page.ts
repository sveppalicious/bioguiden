import moviesData from '$lib/data/movies.json';

export function load() {
	return {
		movies: moviesData.movies as any[],
		cinemas: moviesData.cinemas as string[],
		generatedAt: moviesData.generatedAt
	};
}
