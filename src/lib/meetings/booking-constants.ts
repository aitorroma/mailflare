/** Fork: a booking event with this location gets its own video room for every booking. */
export const MEET_LOCATION = "Videollamada Mailflare";

export const isMeetLocation = (location: string) => location.trim().toLowerCase() === MEET_LOCATION.toLowerCase();
