/** Fork: a booking event with this location gets its own video room for every booking. */
export const MEET_LOCATION = "Videollamada NimboxMail";

// The earlier name stays recognised so events saved with it keep creating rooms.
const NAMES = [MEET_LOCATION, "Videollamada Mailflare"].map((name) => name.toLowerCase());

export const isMeetLocation = (location: string) => NAMES.includes(location.trim().toLowerCase());
