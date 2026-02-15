import type { Cinema, Screening } from '../types.js';

const API_URL =
	'https://bio.ebillet.dk/systemnative/export.asmx/GetEventsALLJson?Key=RGVubmUgdG9rZW4gZ2l2ZXIgYWRnYW5nIHRpbCBhbGxlIGZvcmVzdGlsbGluZ2Vy&Debug=0&ForceLoad=0&prettyJSON=0&GetCasheLoadTimes=0&movieId=0';

// Copenhagen-area cinemas from the ebillet system
const COPENHAGEN_CINEMAS: Record<number, { name: string; chain: string; address: string }> = {
	108: { name: 'Grand Teatret', chain: 'Grand Teatret', address: 'Mikkel Bryggers Gade 8, København K' },
	141: { name: 'Empire Bio', chain: 'Empire Bio', address: 'Guldbergsgade 29F, København N' },
	156: { name: 'Cinemateket', chain: 'DFI', address: 'Gothersgade 55, København K' },
	162: { name: 'CinemaxX København', chain: 'CinemaxX', address: 'Kalvebod Brygge 57, København V' },
	167: { name: 'Gloria', chain: 'Gloria', address: 'Rådhuspladsen 59, København V' },
	214: { name: 'Vester Vov Vov', chain: 'Vester Vov Vov', address: 'Absalonsgade 5, København V' },
	112: { name: 'Kulturium Biograf', chain: 'Kulturium', address: 'Ishøj Østergade 28, Ishøj' },
	115: { name: 'Bibliografen', chain: 'Bibliografen', address: 'Bagsværd Hovedgade 116, Bagsværd' },
	131: { name: 'Gentofte Kino', chain: 'Gentofte Kino', address: 'Gentoftegade 16, Gentofte' },
	165: { name: 'Viften', chain: 'Viften', address: 'Rødovre Centrum 201, Rødovre' }
};

interface EbilletEvent {
	_no: number;
	_movieNo: number;
	_organizerNo: number;
	_locationNo: number;
	name: string | null;
	movieBaseName: { name: string; _addOnName: string } | null;
	dateTime: string;
	duration: string;
	webEnable: {
		_show: number;
		buyPeriod?: { link: string | null };
	};
}

interface EbilletOrganizer {
	_no: number;
	name: string;
	address: string;
	city: string;
	region: string;
}

interface EbilletMovie {
	_no: number;
	name: string;
	originalName: string;
	genre: string;
	length: string;
	synopsis: string;
}

interface EbilletLocation {
	_no: number;
	_organizerNo: number;
	name: string;
}

let cachedData: { events: EbilletEvent[]; movies: Map<number, EbilletMovie>; locations: Map<string, string>; timestamp: number } | null = null;
const CACHE_TTL = 10 * 60 * 1000;

async function fetchEbilletData() {
	if (cachedData && Date.now() - cachedData.timestamp < CACHE_TTL) {
		return cachedData;
	}

	console.log('Ebillet: Fetching API data...');
	const res = await fetch(API_URL, {
		headers: { 'User-Agent': 'Bioguiden/1.0 (cinema showtime aggregator)' }
	});
	if (!res.ok) throw new Error(`Ebillet API: HTTP ${res.status}`);

	const data = await res.json();

	// Build movie lookup
	const movies = new Map<number, EbilletMovie>();
	for (const movie of data.movies || []) {
		movies.set(movie._no, movie);
	}

	// Build location lookup (key: "orgNo-locNo")
	const locations = new Map<string, string>();
	for (const loc of data.locations || []) {
		locations.set(`${loc._organizerNo}-${loc._no}`, loc.name);
	}

	const events: EbilletEvent[] = data.events || [];

	cachedData = { events, movies, locations, timestamp: Date.now() };
	return cachedData;
}

function makeCinema(orgNo: number): Cinema | null {
	const info = COPENHAGEN_CINEMAS[orgNo];
	if (!info) return null;
	return {
		id: `ebillet-${orgNo}`,
		name: info.name,
		chain: info.chain,
		address: info.address,
		url: `https://flow.ebillet.dk/?org=${orgNo}`
	};
}

export async function getShowtimes(): Promise<Screening[]> {
	const { events, movies, locations } = await fetchEbilletData();

	const copenhagenOrgNos = new Set(Object.keys(COPENHAGEN_CINEMAS).map(Number));
	const screenings: Screening[] = [];

	for (const event of events) {
		if (!copenhagenOrgNos.has(event._organizerNo)) continue;
		if (!event.webEnable?._show) continue;

		const cinema = makeCinema(event._organizerNo);
		if (!cinema) continue;

		const movie = movies.get(event._movieNo);
		const movieName =
			event.movieBaseName?.name ||
			movie?.name ||
			event.name ||
			'Unknown';

		if (!movieName || movieName === 'Unknown' || movieName === 'Særforestilling') continue;

		// Clean up movie name (remove addon like " - Med dansk tale")
		const addOnName = event.movieBaseName?._addOnName || '';
		const cleanTitle = movieName.trim();

		const startTime = new Date(event.dateTime);
		if (isNaN(startTime.getTime())) continue;

		const hall = locations.get(`${event._organizerNo}-${event._locationNo}`);
		const bookingUrl = event.webEnable?.buyPeriod?.link || undefined;

		// Parse language from addon name
		const language = addOnName.includes('dansk tale')
			? 'Danish'
			: addOnName.includes('engelsk tale') || addOnName.includes('English')
				? 'English'
				: undefined;

		screenings.push({
			movieTitle: cleanTitle,
			cinema,
			hall: hall || undefined,
			startTime,
			bookingUrl,
			language
		});
	}

	console.log(`Ebillet: Got ${screenings.length} Copenhagen screenings`);
	return screenings;
}
