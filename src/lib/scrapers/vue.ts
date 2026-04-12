import type { Cinema, Screening } from '../types.js';
import { copenhagenOffset } from '../utils.js';

const BASE_URL = 'https://www.biografenvue.dk';
const USER_AGENT =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// Vue Fisketorvet (Copenhagen) only
const THEATER: Cinema = {
	id: 'vue-G029U',
	name: 'Vue Fisketorvet',
	chain: 'Vue',
	address: 'Kalvebod Brygge 59, 1560 København V',
	url: 'https://www.biografenvue.dk/vores-biografer/g029u-vue-fisketorvet/'
};

const THEATER_ID = 'G029U';

interface VueShowtime {
	id: string;
	startsAt: string;
	tags: string[];
	isExpired: boolean;
	data: {
		ticketing?: Array<{
			urls: string[];
			type: string;
			provider: string;
		}>;
	};
}

interface VueScheduleResponse {
	[theaterId: string]: {
		schedule: {
			[movieId: string]: {
				[date: string]: VueShowtime[];
			};
		};
	};
}

interface VueMovie {
	id: string;
	title: string;
	originalTitle?: string;
	runtime?: number;
	genres?: string;
	locale?: {
		title?: string;
	};
}

function formatDate(d: Date): string {
	return d.toISOString().slice(0, 10);
}

async function vueFetch<T>(path: string, params: Record<string, string | string[]>): Promise<T> {
	const url = new URL(path, BASE_URL);
	for (const [key, value] of Object.entries(params)) {
		if (Array.isArray(value)) {
			for (const v of value) {
				url.searchParams.append(key, v);
			}
		} else {
			url.searchParams.set(key, value);
		}
	}

	const res = await fetch(url.toString(), {
		headers: {
			'User-Agent': USER_AGENT,
			Referer: `${BASE_URL}/`,
			Accept: 'application/json'
		}
	});
	if (!res.ok) throw new Error(`Vue API ${path}: HTTP ${res.status}`);
	return res.json();
}

async function fetchSchedule(from: string, to: string): Promise<VueScheduleResponse> {
	const data = await vueFetch<VueScheduleResponse | null>(
		'/api/gatsby-source-boxofficeapi/schedule',
		{
			theaters: JSON.stringify({ id: THEATER_ID, timeZone: 'Europe/Copenhagen' }),
			from,
			to
		}
	);
	return data || {};
}

async function fetchMovies(ids: string[]): Promise<Map<string, VueMovie>> {
	const map = new Map<string, VueMovie>();
	if (ids.length === 0) return map;

	// API supports batch fetching with repeated ids= params, max ~50 per request
	const batchSize = 50;
	for (let i = 0; i < ids.length; i += batchSize) {
		const batch = ids.slice(i, i + batchSize);
		const movies = await vueFetch<VueMovie[]>('/api/gatsby-source-boxofficeapi/movies', {
			ids: batch,
			basic: 'false'
		});
		if (movies) {
			for (const movie of movies) {
				map.set(movie.id, movie);
			}
		}
	}

	return map;
}

function parseShowtimeTags(tags: string[]): {
	is3D: boolean;
	isIMAX: boolean;
	language?: string;
	subtitles?: string;
} {
	let is3D = false;
	let isIMAX = false;
	let language: string | undefined;
	let subtitles: string | undefined;

	for (const tag of tags) {
		switch (tag) {
			case 'Format.Projection.3d':
				is3D = true;
				break;
			case 'Format.Projection.Imax':
				isIMAX = true;
				break;
			case 'Localization.Language.Danish':
				language = 'Danish';
				break;
			case 'Localization.Version.Original':
				if (!language) language = 'Original';
				break;
			case 'Localization.Subtitle.Danish':
				subtitles = 'Danish';
				break;
		}
	}

	return { is3D, isIMAX, language, subtitles };
}

function getBookingUrl(showtime: VueShowtime): string | undefined {
	const ticketing = showtime.data?.ticketing;
	if (!ticketing) return undefined;

	// Prefer the default (non-relay) desktop ticketing URL
	const defaultEntry = ticketing.find((t) => t.type === 'DESKTOP' && t.provider === 'default');
	return defaultEntry?.urls?.[0] || ticketing[0]?.urls?.[0] || undefined;
}

export async function getShowtimes(): Promise<Screening[]> {
	console.log('Vue: Fetching showtimes...');

	const now = new Date();
	const from = formatDate(now);
	const toDate = new Date(now);
	toDate.setDate(toDate.getDate() + 7);
	const to = formatDate(toDate);

	// Fetch schedule and movie details in parallel (schedule first to know which movies)
	const scheduleData = await fetchSchedule(from, to);
	const theaterSchedule = scheduleData[THEATER_ID];

	if (!theaterSchedule?.schedule) {
		console.log('Vue: No schedule data returned');
		return [];
	}

	const movieIds = Object.keys(theaterSchedule.schedule);
	const movies = await fetchMovies(movieIds);

	const screenings: Screening[] = [];

	for (const [movieId, dates] of Object.entries(theaterSchedule.schedule)) {
		const movie = movies.get(movieId);
		const movieTitle = movie?.locale?.title || movie?.title || `Vue Movie #${movieId}`;

		for (const [_date, showtimes] of Object.entries(dates)) {
			for (const showtime of showtimes) {
				if (showtime.isExpired) continue;

				// startsAt is local Copenhagen time like "2026-04-12T21:00:00"
				const naive = new Date(showtime.startsAt + 'Z');
				const offset = copenhagenOffset(naive);
				const startTime = new Date(showtime.startsAt + offset);

				if (isNaN(startTime.getTime())) continue;

				const { is3D, isIMAX, language, subtitles } = parseShowtimeTags(showtime.tags);
				const bookingUrl = getBookingUrl(showtime);

				screenings.push({
					movieTitle,
					cinema: THEATER,
					startTime,
					bookingUrl,
					is3D,
					isIMAX,
					language,
					subtitles
				});
			}
		}
	}

	console.log(`Vue: Got ${screenings.length} screenings`);
	return screenings;
}
