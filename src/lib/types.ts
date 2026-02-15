export interface Cinema {
	id: string;
	name: string;
	chain: string;
	address?: string;
	url: string;
}

export interface Screening {
	movieTitle: string;
	cinema: Cinema;
	hall?: string;
	startTime: Date;
	bookingUrl?: string;
	is3D?: boolean;
	isIMAX?: boolean;
	language?: string;
	subtitles?: string;
}

export interface Movie {
	title: string;
	originalTitle?: string;
	year?: number;
	posterUrl?: string;
	backdropUrl?: string;
	synopsis?: string;
	genres: string[];
	runtime?: number;
	tmdbRating?: number;
	tmdbId?: number;
	imdbId?: string;
	trailerUrl?: string;
	screenings: Screening[];
}

export interface DayOption {
	label: string;
	value: string; // YYYY-MM-DD
}
