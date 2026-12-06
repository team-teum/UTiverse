import type { GlobeSky } from "../../api/types.ts";

// Private, one-time home feedback after accepting a friend request in this tab.
const pending = new Map<string, Set<string>>();

export function queueNewTrail(viewerId: string, friendId: string) {
	const friends = pending.get(viewerId) ?? new Set<string>();
	friends.add(friendId);
	pending.set(viewerId, friends);
}

/** Only reveal trails that still exist in the freshly loaded home roster. */
export function takeNewTrails({ viewerId, linkedIds, profiles }: GlobeSky) {
	const friends = viewerId ? pending.get(viewerId) : undefined;
	if (!viewerId || !friends) return [];
	pending.delete(viewerId);
	return [...friends].flatMap((id) => {
		const profile =
			linkedIds.includes(id) && profiles.find((profile) => profile.id === id);
		return profile ? [profile] : [];
	});
}
