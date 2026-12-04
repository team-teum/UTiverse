import type { GlobeLinks, GlobeSky } from "../../api/types.ts";

// Private, one-time home feedback for a successful comment in this tab.
const pending = new Map<string, Set<string>>();

export function queueNewTrail(
	before: GlobeLinks | null,
	authorId: string,
	ownerId: string,
) {
	if (
		before?.viewerId !== authorId ||
		authorId === ownerId ||
		before.linkedIds.includes(ownerId)
	)
		return;
	const owners = pending.get(authorId) ?? new Set<string>();
	owners.add(ownerId);
	pending.set(authorId, owners);
}

/** Only reveal trails that still exist in the freshly loaded home roster. */
export function takeNewTrails({ viewerId, linkedIds, profiles }: GlobeSky) {
	const owners = viewerId ? pending.get(viewerId) : undefined;
	if (!viewerId || !owners) return [];
	pending.delete(viewerId);
	return [...owners].flatMap((id) => {
		const profile =
			linkedIds.includes(id) && profiles.find((profile) => profile.id === id);
		return profile ? [profile] : [];
	});
}
