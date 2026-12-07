import { repo } from "../../api/repository";

// This is a handoff from a globe flight to its route, not a cache for revisits.
let nextId = 0;
let pending: ReturnType<typeof startReads> | undefined;

repo.subscribe(() => {
	pending = undefined;
});

function startReads(profileId: string) {
	const profile = repo.getProfile(profileId);
	const stars = repo.listStars(profileId);
	// The destination may not mount if the flight is interrupted.
	void profile.catch(() => {});
	void stars.catch(() => {});
	return { id: ++nextId, profileId, scope: repo.readScope(), profile, stars };
}

export function prepareShipVisit(profileId: string) {
	const visit = startReads(profileId);
	pending = visit;
	function discard() {
		if (pending === visit) pending = undefined;
	}
	window.setTimeout(discard, 3_000);
	return { id: visit.id, discard };
}

export function preparedShipVisit(profileId: string, id: number | undefined) {
	return pending &&
		pending.profileId === profileId &&
		pending.id === id &&
		pending.scope === repo.readScope()
		? pending
		: undefined;
}
