import { cleanIdentity, type Identity, isIdentityId } from "../lib/identity";
import {
	AVATAR_TABS,
	isLookValue,
	type Look,
	SHIP_TABS,
	withLook,
} from "../pixel/look";
import type { Json, Tables } from "./database.types";
import {
	checkModeration,
	ModerationError,
	type ModerationInput,
} from "./moderation";
import {
	getSupabaseClient,
	STAR_PHOTO_BUCKET,
	signIn,
	signOut,
	signUp,
	watchSupabaseUser,
} from "./supabaseClient";
import { createSupabasePreferences } from "./supabasePreferences";
import {
	type Comment,
	type CommentNotification,
	type Friendship,
	type GlobeLinks,
	type GlobeSky,
	type Profile,
	REACTION_TYPES,
	type ReactionSummary,
	type Repository,
	type SimilarShip,
	STAR_FEED_PAGE_SIZE,
	type Star,
	type StarFeedItem,
	type StarSummary,
} from "./types";

const profileFields = "id,nickname,tagline,is_example,look";
const starSummaryFields = "id,profile_id,body,created_at,edited_at";
const starFields = `${starSummaryFields},photo_path,photo_width,photo_height,photo_description`;
const starFeedFields = `${starFields},view_count,comments(count)`;
const commentFields =
	"id,star_id,parent_id,body,created_at,edited_at,author:profiles!comments_profile_id_fkey(id,nickname)";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const READ_PAGE_SIZE = 500;

/** AI 검사 토큰을 저장 요청 헤더에 붙인다. 검사 서버에 닿지 못했으면 그대로 보낸다. */
function withModeration<
	Builder extends { setHeader(name: string, value: string): Builder },
>(builder: Builder, headers: Record<string, string>) {
	let result = builder;
	for (const [name, value] of Object.entries(headers))
		result = result.setHeader(name, value);
	return result;
}

// Pass the timestamp back verbatim: JavaScript dates lose sub-millisecond precision.
function chronologicalFilter(op: "gt" | "lt", createdAt: string, id: string) {
	return `created_at.${op}.${createdAt},and(created_at.eq.${createdAt},id.${op}.${id})`;
}

async function readChronologicalRows<
	Row extends { id: string; created_at: string },
>(
	loadPage: (
		after: string | null,
	) => PromiseLike<{ data: Row[] | null; error: unknown }>,
	message: string,
): Promise<Row[]> {
	const rows: Row[] = [];
	for (;;) {
		const last = rows.at(-1);
		const { data, error } = await loadPage(
			last ? chronologicalFilter("gt", last.created_at, last.id) : null,
		);
		if (error || !data) throw new Error(message);
		rows.push(...data);
		if (data.length < READ_PAGE_SIZE) return rows;
	}
}

type ProfileRow = Pick<
	Tables<"profiles">,
	"id" | "nickname" | "tagline" | "is_example"
> & { look: Json };
type StarRow = Pick<
	Tables<"stars">,
	| "id"
	| "profile_id"
	| "body"
	| "photo_path"
	| "photo_width"
	| "photo_height"
	| "photo_description"
	| "created_at"
	| "edited_at"
>;
type CommentRow = Pick<
	Tables<"comments">,
	"id" | "star_id" | "parent_id" | "body" | "created_at" | "edited_at"
> & { author: Comment["author"] };

// Profile rows are public, so only renderer-supported values enter the renderer.
const categories = [...AVATAR_TABS, ...SHIP_TABS].flatMap(
	(tab) => tab.categories,
);
function toProfile(row: ProfileRow): Profile {
	const look = withLook();
	const saved = row.look;
	if (saved && typeof saved === "object" && !Array.isArray(saved)) {
		for (const category of categories) {
			const value = saved[category.key];
			if (typeof value === "string" && isLookValue(category, value))
				look[category.key] = value;
		}
	}
	return {
		id: row.id,
		nickname: row.nickname,
		tagline: row.tagline,
		isExample: row.is_example ?? false,
		look,
		identity: null,
	};
}
function toPublicIdentity(row: {
	ids: string[];
	other: string;
}): Identity | null {
	const ids = row.ids.filter(isIdentityId);
	return ids.length ? { ids, other: row.other, visible: true } : null;
}
function toStarSummary(
	row: Pick<StarRow, "id" | "profile_id" | "body" | "created_at" | "edited_at">,
): StarSummary {
	return {
		id: row.id,
		profileId: row.profile_id,
		body: row.body,
		createdAt: row.created_at,
		editedAt: row.edited_at,
	};
}

function toStar(row: StarRow, photoUrl?: string): Star {
	return {
		...toStarSummary(row),
		photo: photoUrl
			? {
					url: photoUrl,
					width: row.photo_width,
					height: row.photo_height,
					description: row.photo_description,
				}
			: null,
	};
}
function toStarFeedItem(
	row: StarRow & { view_count: number; comments: { count: number }[] },
	photoUrl?: string,
): StarFeedItem {
	return {
		...toStar(row, photoUrl),
		commentCount: row.comments[0]?.count ?? 0,
		viewCount: row.view_count,
	};
}
function toComment(row: CommentRow): Comment {
	return {
		id: row.id,
		starId: row.star_id,
		parentId: row.parent_id,
		body: row.body,
		createdAt: row.created_at,
		editedAt: row.edited_at,
		author: row.author,
	};
}

/** Shared local/hosted Supabase repository. */
export function createSupabaseRepository(): Repository {
	let swipePending = true;
	let scope = 0;
	let previous: string | null | undefined;
	const listeners = new Set<() => void>();
	const notify = () => {
		for (const listener of listeners) {
			try {
				listener();
			} catch (error) {
				globalThis.reportError(error);
			}
		}
	};
	watchSupabaseUser((id) => {
		if (id === previous) return;
		swipePending = true;
		previous = id;
		scope += 1;
		notify();
	}, notify);

	async function getSession() {
		const client = await getSupabaseClient();
		const { data, error } = await client.auth.getSession();
		if (error) throw new Error("로그인 상태를 확인하지 못했어요.");
		return data.session ? { email: data.session.user.email ?? "" } : null;
	}
	async function myId() {
		if (!(await getSession())) return null;
		const client = await getSupabaseClient();
		const { data, error } = await client.rpc("my_profile_id");
		if (error || typeof data !== "string")
			throw new Error("내 프로필을 불러오지 못했어요.");
		return data;
	}
	/** 저장 전에 AI 검사를 받는다. 토큰이 있으면 저장 요청 헤더에 붙인다. */
	async function moderate(input: ModerationInput) {
		const client = await getSupabaseClient();
		const { data } = await client.auth.getSession();
		const accessToken = data.session?.access_token;
		const result = accessToken
			? await checkModeration(input, accessToken)
			: null;
		return {
			verdict: result?.verdict ?? "allow",
			category: result?.category ?? null,
			headers: result?.token
				? { "x-utiverse-moderation": result.token }
				: ({} as Record<string, string>),
		};
	}
	/** 고친 글이 걸리면 저장하지 않고 고쳐 쓰라고 안내한다. */
	async function moderateEdit(surface: "star" | "comment", text: string) {
		const check = await moderate({ surface, text });
		if (check.verdict !== "allow")
			throw new ModerationError("rejected", check.category);
		return check.headers;
	}
	async function requireId() {
		const id = await myId();
		if (!id) throw new Error("로그인한 뒤 다시 시도해 주세요.");
		return id;
	}
	async function getPublicIdentities(profileIds: string[]) {
		const found = new Map<string, Identity>();
		if (profileIds.length === 0) return found;
		const client = await getSupabaseClient();
		const { data, error } = await client.rpc("public_identities", {
			profile_ids: profileIds,
		});
		if (error) return found;
		for (const row of data) {
			const identity = toPublicIdentity(row);
			if (identity) found.set(row.profile_id, identity);
		}
		return found;
	}
	async function getOwnIdentity(): Promise<Identity | null> {
		const client = await getSupabaseClient();
		const { data, error } = await client.rpc("my_identity");
		if (error) throw new Error("내 정체성 정보를 불러오지 못했어요.");
		const row = data[0];
		return row
			? {
					ids: row.ids.filter(isIdentityId),
					other: row.other,
					visible: row.visible ?? false,
				}
			: null;
	}
	/** 다른 사람의 깃발은 읽지 못해도 표시만 생략한다. 내 정체성은 편집에 필요하다. */
	async function withIdentities(profiles: Profile[]): Promise<Profile[]> {
		if (profiles.length === 0) return profiles;
		const mine = await myId();
		const others = profiles.filter((p) => p.id !== mine).map((p) => p.id);
		const found = await getPublicIdentities(others);
		if (mine && profiles.some((p) => p.id === mine)) {
			const identity = await getOwnIdentity();
			if (identity) found.set(mine, identity);
		}
		return profiles.map((p) => ({ ...p, identity: found.get(p.id) ?? null }));
	}
	async function saveIdentity(identity: Identity) {
		const clean = cleanIdentity(identity);
		const client = await getSupabaseClient();
		const { error } = await client.rpc("save_my_identity", {
			identity_ids: clean.ids,
			identity_other: clean.other,
			show_identity: clean.visible,
		});
		if (error) throw new Error("정체성을 저장하지 못했어요.");
		return clean;
	}
	async function readProfile(id: string) {
		if (!uuid.test(id)) return null;
		const client = await getSupabaseClient();
		const { data, error } = await client
			.from("profiles")
			.select(profileFields)
			.eq("id", id)
			.maybeSingle();
		if (error) throw new Error("프로필을 불러오지 못했어요.");
		return data ? toProfile(data) : null;
	}
	async function getMyProfile() {
		const id = await myId();
		if (!id) return null;
		const profile = await readProfile(id);
		return profile && { ...profile, identity: await getOwnIdentity() };
	}
	async function updateProfile(
		id: string,
		values: { nickname?: string; tagline?: string; look?: Look },
		identity: Identity | null,
		headers: Record<string, string> = {},
	) {
		const client = await getSupabaseClient();
		let query = client
			.from("profiles")
			.update({ ...values, look: values.look && { ...values.look } })
			.eq("id", id)
			.select(profileFields);
		query = withModeration(query, headers);
		const { data, error } = await query.single();
		if (error) throw new Error("프로필을 저장하지 못했어요.");
		notify();
		return { ...toProfile(data), identity };
	}
	async function getGlobeLinks(): Promise<GlobeLinks> {
		const viewerId = await myId();
		if (!viewerId) return { viewerId, linkedIds: [] };
		const client = await getSupabaseClient();
		const { data, error } = await client.rpc("my_globe_links");
		if (error) throw new Error("별빛 자취를 불러오지 못했어요.");
		return { viewerId, linkedIds: data ?? [] };
	}
	async function globeRoster() {
		const client = await getSupabaseClient();
		const roster: GlobeSky["profiles"] = [];
		// Keyset pagination keeps the shared roster independent of the API row cap.
		for (;;) {
			const query = client
				.from("globe_profiles")
				.select("id,nickname,star_id,star_preview")
				.order("id")
				.limit(500);
			const last = roster.at(-1);
			const { data, error } = await (last ? query.gt("id", last.id) : query);
			if (error) throw new Error("우주를 불러오지 못했어요.");
			for (const { id, nickname, star_id, star_preview } of data) {
				roster.push({
					id,
					nickname,
					latestStar:
						star_id !== null && star_preview !== null
							? { id: star_id, preview: star_preview }
							: null,
				});
			}
			if (data.length < 500) return roster;
		}
	}
	async function signStarPhotos(rows: readonly StarRow[]) {
		const paths = [...new Set(rows.flatMap((row) => row.photo_path ?? []))];
		const urls = new Map<string | null, string>();
		if (paths.length) {
			const client = await getSupabaseClient();
			const { data } = await client.storage
				.from(STAR_PHOTO_BUCKET)
				.createSignedUrls(paths, 3600);
			for (const item of data ?? []) {
				if (!item.error && item.signedUrl) urls.set(item.path, item.signedUrl);
			}
		}
		return urls;
	}

	async function listStars(profileId: string) {
		if (!uuid.test(profileId)) return [];
		const client = await getSupabaseClient();
		const rows = await readChronologicalRows((after) => {
			const query = client
				.from("stars")
				.select(starSummaryFields)
				.eq("profile_id", profileId)
				.order("created_at")
				.order("id")
				.limit(READ_PAGE_SIZE);
			return after ? query.or(after) : query;
		}, "별을 불러오지 못했어요.");
		return rows.map(toStarSummary);
	}
	async function listCommentsForStars(starIds: readonly string[]) {
		if (starIds.length === 0 || starIds.some((id) => !uuid.test(id))) return [];
		const client = await getSupabaseClient();
		const rows = await readChronologicalRows((after) => {
			const query = client
				.from("comments")
				.select(commentFields)
				.in("star_id", starIds)
				.order("created_at")
				.order("id")
				.limit(READ_PAGE_SIZE);
			return after ? query.or(after) : query;
		}, "댓글을 불러오지 못했어요.");
		return rows.map(toComment);
	}
	async function getStar(id: string) {
		if (!uuid.test(id)) return null;
		const client = await getSupabaseClient();
		const { data, error } = await client
			.from("stars")
			.select(starFeedFields)
			.eq("id", id)
			.maybeSingle();
		if (error) throw new Error("별을 불러오지 못했어요.");
		if (!data) return null;
		return toStarFeedItem(
			data,
			(await signStarPhotos([data])).get(data.photo_path),
		);
	}

	return {
		getSession,
		async signUp({ identity, nickname, ...credentials }) {
			const clean = identity ? cleanIdentity(identity) : null;
			await signUp(credentials);
			const saveNickname = async () => {
				const id = await requireId();
				const name = nickname.trim();
				const check = await moderate({
					surface: "profile",
					nickname: name,
					tagline: "",
				});
				if (check.verdict !== "allow") throw new Error("Nickname rejected");
				await updateProfile(id, { nickname: name }, null, check.headers);
			};
			const [nameResult, identityResult] = await Promise.allSettled([
				saveNickname(),
				clean?.ids.length ? saveIdentity(clean) : undefined,
			]);
			notify();
			return {
				nicknameSaved: nameResult.status === "fulfilled",
				identitySaved: identityResult.status === "fulfilled",
			};
		},
		async updateMyIdentity(identity) {
			const me = await readProfile(await requireId());
			if (!me) throw new Error("프로필을 찾지 못했어요.");
			const saved = await saveIdentity(identity);
			notify();
			return { ...me, identity: saved };
		},
		signIn: signIn,
		signOut: signOut,
		getMyProfile,
		getProfile: readProfile,
		async countExampleProfiles() {
			const client = await getSupabaseClient();
			const { count, error } = await client
				.from("profiles")
				.select("id", { count: "exact", head: true })
				.eq("is_example", true);
			if (error || count === null)
				throw new Error("예시 이웃 수를 불러오지 못했어요.");
			return count;
		},
		async listNearbyPreviewProfiles() {
			const id = await myId();
			const client = await getSupabaseClient();
			const query = client
				.from("profiles")
				.select(profileFields)
				.order("id")
				.limit(5);
			const { data, error } = await (id ? query.neq("id", id) : query);
			if (error) throw new Error("우주선을 불러오지 못했어요.");
			return data.map(toProfile);
		},
		async listFriendships() {
			if (!(await myId())) return [];
			const client = await getSupabaseClient();
			const rows: Friendship[] = [];
			for (let offset = 0; ; offset += READ_PAGE_SIZE) {
				const { data, error } = await client
					.rpc("my_friendships")
					.range(offset, offset + READ_PAGE_SIZE - 1);
				if (error) throw error;
				for (const { profile_id, nickname, state } of data) {
					if (
						state !== "incoming" &&
						state !== "outgoing" &&
						state !== "friend"
					)
						throw new Error("Unknown friendship state");
					rows.push({ profileId: profile_id, nickname, state });
				}
				if (data.length < READ_PAGE_SIZE) return rows;
			}
		},
		async changeFriendship(profileId, action) {
			const client = await getSupabaseClient();
			const { error } = await client.rpc("change_friendship", {
				other_id: profileId,
				action,
			});
			if (error) throw error;
			notify();
		},
		async getGlobeSky() {
			const [profiles, links] = await Promise.all([
				globeRoster(),
				getGlobeLinks(),
			]);
			return { profiles, ...links };
		},
		listStars,
		async listStarFeedPage(profileId, cursor, direction) {
			if (!uuid.test(profileId) || !uuid.test(cursor.id))
				return { stars: [], hasMore: false };
			const client = await getSupabaseClient();
			const newer = direction === "newer";
			const op = newer ? "gt" : "lt";
			const { data, error } = await client
				.from("stars")
				.select(starFeedFields)
				.eq("profile_id", profileId)
				.or(chronologicalFilter(op, cursor.createdAt, cursor.id))
				.order("created_at", { ascending: newer })
				.order("id", { ascending: newer })
				.limit(STAR_FEED_PAGE_SIZE + 1);
			if (error) throw new Error("별을 불러오지 못했어요.");
			const page = data.slice(0, STAR_FEED_PAGE_SIZE);
			const urls = await signStarPhotos(page);
			const items = page.map((row) =>
				toStarFeedItem(row, urls.get(row.photo_path)),
			);
			return {
				stars: newer ? items.reverse() : items,
				hasMore: data.length > items.length,
			};
		},
		getStar,
		async recordStarView(starId, visitId, sessionId) {
			const client = await getSupabaseClient();
			const { data, error } = await client.rpc("record_star_view", {
				target_id: starId,
				visit_id: visitId,
				session_id: sessionId,
			});
			if (error || data === null)
				throw new Error("조회수를 반영하지 못했어요.");
			return data;
		},
		async updateMyProfile(patch, expectedId) {
			const nickname = patch.nickname?.trim();
			const tagline = patch.tagline?.trim();
			if (
				nickname !== undefined &&
				(nickname.length < 1 || nickname.length > 12)
			)
				throw new Error("닉네임은 1~12자로 써 주세요.");
			if (tagline !== undefined && tagline.length > 40)
				throw new Error("한 줄 소개는 40자까지예요.");
			const id = await requireId();
			if (expectedId && id !== expectedId)
				throw new Error("계정이 바뀌었어요. 다시 시도해 주세요.");
			if (nickname === undefined && tagline === undefined) {
				const current = await getMyProfile();
				if (current && current.id !== id)
					throw new Error("계정이 바뀌었어요. 다시 시도해 주세요.");
				if (current) return current;
				throw new Error("프로필을 찾지 못했어요.");
			}
			const current =
				nickname === undefined || tagline === undefined
					? await readProfile(id)
					: null;
			const check = await moderate({
				surface: "profile",
				nickname: nickname ?? current?.nickname ?? "",
				tagline: tagline ?? current?.tagline ?? "",
			});
			if (check.verdict === "reject")
				throw new Error(
					"닉네임이나 한 줄 소개에 쓸 수 없는 표현이 있는 것 같아요. 고쳐서 다시 저장해 주세요.",
				);
			return updateProfile(
				id,
				{ nickname, tagline },
				await getOwnIdentity(),
				check.headers,
			);
		},
		async updateMyLook(patch, expectedId) {
			const me = await getMyProfile();
			if (!me || (expectedId && me.id !== expectedId))
				throw new Error("로그인 상태를 확인해 주세요.");
			return updateProfile(
				me.id,
				{ look: { ...me.look, ...patch } },
				me.identity,
			);
		},
		async exploreSimilar() {
			if (!(await getSession())) return [];
			const client = await getSupabaseClient();
			const { data, error } = await client.rpc("similar_profiles");
			if (error) throw new Error("닮은 별을 불러오지 못했어요.");
			const result: SimilarShip[] = [];
			for (const row of data) {
				const identity = toPublicIdentity(row);
				const shared = row.shared.filter(isIdentityId);
				if (identity && shared.length)
					result.push({
						profile: { ...toProfile(row), identity },
						shared,
						all: row.all_match,
					});
			}
			return result;
		},
		async exploreRandom(count) {
			const client = await getSupabaseClient();
			const { data, error } = await client.rpc("random_cards", {
				card_count: count,
			});
			if (error) throw new Error("우주선을 불러오지 못했어요.");
			return data.map((row) => ({
				profile: toProfile(row),
				latestStar: row.latest_star,
			}));
		},
		getPublicIdentities,
		async createStar(body, photo) {
			const id = await requireId();
			const check = await moderate({ surface: "star", text: body.trim() });
			const client = await getSupabaseClient();
			const photos = client.storage.from(STAR_PHOTO_BUCKET);
			let photoPath: string | null = null;
			if (photo) {
				photoPath = `${id}/${crypto.randomUUID()}.${photo.format}`;
				const { error } = await photos.upload(photoPath, photo.blob, {
					contentType: `image/${photo.format}`,
					upsert: false,
				});
				if (error) throw new Error("사진을 올리지 못했어요.");
			}
			let insert = client
				.from("stars")
				.insert({
					profile_id: id,
					body: body.trim(),
					photo_path: photoPath,
					photo_width: photo?.width ?? null,
					photo_height: photo?.height ?? null,
					photo_description: photo?.description.trim() || null,
				})
				.select(starFields);
			insert = withModeration(insert, check.headers);
			const { data, error } = await insert.single();
			if (error) {
				if (photoPath) await photos.remove([photoPath]);
				throw new Error("별을 저장하지 못했어요.");
			}
			notify();
			if (check.verdict === "hold")
				throw new ModerationError("pending", check.category);
			return toStar(data, (await signStarPhotos([data])).get(data.photo_path));
		},
		async updateStar(id, body) {
			const headers = await moderateEdit("star", body.trim());
			const client = await getSupabaseClient();
			let update = client.rpc("update_own_star", {
				target_id: id,
				new_body: body.trim(),
			});
			update = withModeration(update, headers);
			const { data, error } = await update.single();
			if (error) throw new Error("별을 수정하지 못했어요.");
			notify();
			return { body: data.body, editedAt: data.edited_at };
		},
		async deleteStar(id) {
			const client = await getSupabaseClient();
			const { data, error } = await client
				.from("stars")
				.delete()
				.eq("id", id)
				.select("id,photo_path")
				.maybeSingle();
			if (error || !data) throw new Error("별을 지우지 못했어요.");
			// 별은 이미 지워졌다. 사진 정리에 실패해도 사용자에게는 성공으로 둔다.
			if (data.photo_path)
				await client.storage
					.from(STAR_PHOTO_BUCKET)
					.remove([data.photo_path])
					.catch(() => undefined);
			notify();
		},
		listComments: (starId) => listCommentsForStars([starId]),
		listConstellationComments: listCommentsForStars,
		async createComment(starId, body, parentId = null) {
			const id = await requireId();
			const check = await moderate({ surface: "comment", text: body.trim() });
			const client = await getSupabaseClient();
			let insert = client
				.from("comments")
				.insert({
					profile_id: id,
					star_id: starId,
					parent_id: parentId,
					body: body.trim(),
				})
				.select(commentFields);
			insert = withModeration(insert, check.headers);
			const { data, error } = await insert.single();
			if (error) throw new Error("댓글을 저장하지 못했어요.");
			notify();
			if (check.verdict === "hold")
				throw new ModerationError("pending", check.category);
			return toComment(data);
		},
		async updateComment(id, body) {
			const headers = await moderateEdit("comment", body.trim());
			const client = await getSupabaseClient();
			let update = client.rpc("update_own_comment", {
				target_id: id,
				new_body: body.trim(),
			});
			update = withModeration(update, headers);
			const { data, error } = await update.single();
			if (error) throw new Error("댓글을 수정하지 못했어요.");
			notify();
			return { body: data.body, editedAt: data.edited_at };
		},
		async deleteComment(id) {
			const client = await getSupabaseClient();
			const { error } = await client.rpc("delete_own_comment", {
				target_id: id,
			});
			if (error) throw new Error("댓글을 지우지 못했어요.");
			notify();
		},
		async listCommentNotifications() {
			if (!(await getSession())) return [];
			const client = await getSupabaseClient();
			const { data, error } = await client
				.from("comment_notifications")
				.select(
					"comment_id,star_id,kind,created_at,is_read,comment:comments!inner(star:stars!inner(profile_id))",
				)
				.order("created_at", { ascending: false })
				.order("comment_id", { ascending: false })
				.limit(50);
			if (error) throw new Error("알림을 불러오지 못했어요.");
			return data.map((row): CommentNotification => {
				if (row.kind !== "comment" && row.kind !== "reply")
					throw new Error("알림을 불러오지 못했어요.");
				return {
					commentId: row.comment_id,
					starId: row.star_id,
					starOwnerId: row.comment.star.profile_id,
					kind: row.kind,
					createdAt: row.created_at,
					isRead: row.is_read,
				};
			});
		},
		async markCommentNotificationsRead(commentIds) {
			if (!commentIds.length) return;
			const client = await getSupabaseClient();
			const { error } = await client
				.from("comment_notifications")
				.update({ is_read: true })
				.in("comment_id", commentIds);
			if (error) throw new Error("알림을 읽음으로 표시하지 못했어요.");
			notify();
		},
		async getReactions(id) {
			const client = await getSupabaseClient();
			const { data, error } = await client.rpc("star_reaction_summary", {
				target_id: id,
			});
			if (error) throw new Error("반응을 불러오지 못했어요.");
			const result: ReactionSummary = {
				counts: { empathy: 0, cheer: 0, metoo: 0, hug: 0, sparkle: 0 },
				mine: [],
			};
			for (const kind of REACTION_TYPES) {
				const row = data.find((row) => row.kind === kind);
				if (row) result.counts[kind] = row.total;
				if (row?.mine) result.mine.push(kind);
			}
			return result;
		},
		async toggleReaction(id, type) {
			const client = await getSupabaseClient();
			const { error } = await client.rpc("toggle_own_reaction", {
				target_id: id,
				reaction_kind: type,
			});
			if (error) throw new Error("로그인 상태를 확인한 뒤 다시 시도해 주세요.");
			notify();
		},
		...createSupabasePreferences({ getSession, notify }),
		async takeSwipeHint() {
			const pending = swipePending;
			swipePending = false;
			return pending;
		},
		async requestSwipeHint() {
			swipePending = true;
		},
		async exploreNearby() {
			if (!(await getSession())) return [];
			const client = await getSupabaseClient();
			const { data, error } = await client.rpc("nearby_profiles");
			if (error?.message === "NEARBY_RATE_LIMIT")
				throw new Error("잠시 뒤에 주변 별을 다시 찾아 주세요.");
			if (error) throw new Error("주변 별을 불러오지 못했어요.");
			const profiles = await withIdentities(data.map(toProfile));
			return data.map(({ tier }, i) => {
				if (tier !== "sigungu" && tier !== "sido" && tier !== "nation")
					throw new Error("주변 별을 불러오지 못했어요.");
				return { profile: profiles[i], tier };
			});
		},
		readScope: () => scope,
		subscribe(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
}
