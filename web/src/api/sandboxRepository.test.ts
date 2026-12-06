import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ModerationError } from "./moderation.ts";
import { createSandboxRepository } from "./sandboxRepository.ts";
import { STAR_FEED_PAGE_SIZE } from "./types.ts";

describe("sandbox repository", () => {
	it("keeps the globe slots and shows one private link per author I comment on", async () => {
		const repo = createSandboxRepository();
		const before = await repo.getGlobeSky();
		assert.equal(before.viewerId, null);
		await repo.signUp({
			email: "sky@example.com",
			password: "pass123456",
			nickname: "별",
		});
		const ownStar = await repo.createStar("내 별");
		await repo.createComment(ownStar.id, "내 글에 댓글");
		assert.deepEqual((await repo.getGlobeLinks()).linkedIds, []);
		const [neighbor] = await repo.listNearbyPreviewProfiles();
		const [star] = await repo.listStars(neighbor.id);
		const first = await repo.createComment(star.id, "반가워요");
		assert.deepEqual(await repo.getGlobeLinks(), {
			viewerId: ownStar.profileId,
			linkedIds: [neighbor.id],
		});
		const reply = await repo.createComment(star.id, "답글", first.id);
		const after = await repo.getGlobeSky();
		assert.deepEqual(
			after.profiles.map((p) => p.id),
			before.profiles.map((p) => p.id),
		);
		assert.equal(after.viewerId, (await repo.getMyProfile()).id);
		assert.deepEqual(after.linkedIds, [neighbor.id]);
		await repo.signOut();
		const guest = await repo.getGlobeSky();
		assert.equal(guest.viewerId, null);
		assert.deepEqual(guest.linkedIds, []);
		assert.deepEqual(await repo.getGlobeLinks(), {
			viewerId: null,
			linkedIds: [],
		});
		await repo.signIn({ email: "sky@example.com", password: "pass123456" });
		await repo.deleteComment(first.id);
		assert.deepEqual((await repo.getGlobeSky()).linkedIds, [neighbor.id]);
		await repo.deleteComment(reply.id);
		assert.deepEqual((await repo.getGlobeLinks()).linkedIds, []);
	});
	it("keeps empty profiles on the globe and previews their latest post once they write", async (t) => {
		const repo = createSandboxRepository();
		await repo.signUp({
			email: "preview@example.com",
			password: "pass123456",
			nickname: "미리 보기",
		});
		const { id } = await repo.getMyProfile();
		const globeProfile = async () =>
			(await repo.getGlobeSky()).profiles.find((profile) => profile.id === id);
		assert.equal((await globeProfile())?.latestStar, null);

		t.mock.timers.enable({ apis: ["Date"] });
		const first = await repo.createStar("첫 번째 별\n두 번째 줄");
		assert.deepEqual((await globeProfile())?.latestStar, {
			id: first.id,
			preview: "첫 번째 별",
		});
		t.mock.timers.tick(1_000);
		const second = await repo.createStar("더 최근에 쓴 별");
		assert.deepEqual((await globeProfile())?.latestStar, {
			id: second.id,
			preview: "더 최근에 쓴 별",
		});
		await repo.deleteStar(second.id);
		assert.equal((await globeProfile())?.latestStar?.id, first.id);
		await repo.deleteStar(first.id);
		assert.equal((await globeProfile())?.latestStar, null);
	});

	it("counts guest reads once per feed visit and allows later revisits", async (t) => {
		t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
		const repo = createSandboxRepository();
		const [author] = await repo.listNearbyPreviewProfiles();
		const [first, second] = await repo.listStars(author.id);
		assert.equal((await repo.getStar(first.id))?.viewCount, 0);
		assert.equal(await repo.recordStarView(first.id, "visit-1", "tab-1"), 1);
		assert.equal(await repo.recordStarView(second.id, "visit-1", "tab-1"), 1);
		assert.equal(await repo.recordStarView(first.id, "too-fast", "tab-1"), 1);
		assert.equal(await repo.recordStarView(first.id, "visit-2", "tab-2"), 2);
		t.mock.timers.tick(60_000);
		assert.equal(await repo.recordStarView(first.id, "visit-1", "tab-1"), 2);
		assert.equal(await repo.recordStarView(first.id, "visit-3", "tab-1"), 3);
		assert.equal((await repo.getStar(first.id))?.viewCount, 3);
		await assert.rejects(() =>
			repo.recordStarView("missing", "visit-1", "tab-1"),
		);
	});

	it("leaves the profile and subscriptions untouched when a patch is rejected", async (t) => {
		const repo = createSandboxRepository();
		const before = await repo.getMyProfile();
		const listener = t.mock.fn();
		repo.subscribe(listener);

		await assert.rejects(
			repo.updateMyProfile({ nickname: "새 이름", tagline: "별".repeat(41) }),
			Error,
		);

		assert.deepEqual(await repo.getMyProfile(), before);
		assert.equal(listener.mock.callCount(), 0);
	});

	it("notifies after committing and stops notifying unsubscribed listeners", async (t) => {
		const repo = createSandboxRepository();
		const listener = t.mock.fn(() => repo.getMyProfile());
		const unsubscribe = repo.subscribe(listener);

		await repo.updateMyProfile({ nickname: "  새 이름  " });
		assert.equal(listener.mock.callCount(), 1);
		assert.equal((await listener.mock.calls[0].result)?.nickname, "새 이름");

		unsubscribe();
		await repo.updateMyProfile({ nickname: "다른 이름" });
		assert.equal(listener.mock.callCount(), 1);
	});

	it("returns detached profile and star snapshots", async () => {
		const repo = createSandboxRepository();
		const profile = await repo.getMyProfile();
		const hull = profile.look.hull;
		profile.look.hull = "changed outside the repository";

		const star = await repo.createStar("  첫 별  ");
		const stars = await repo.listStars(profile.id);
		stars[0].body = "changed outside the repository";

		assert.equal((await repo.getMyProfile()).look.hull, hull);
		assert.equal((await repo.getStar(star.id))?.body, "첫 별");
	});

	it("pages from a post in both directions without gaps, even at the same timestamp", async (t) => {
		t.mock.timers.enable({
			apis: ["Date"],
			now: new Date("2026-12-01T00:00:00Z"),
		});
		const repo = createSandboxRepository();
		const { id } = await repo.getMyProfile();
		const posts = await Promise.all(
			Array.from({ length: 4 * STAR_FEED_PAGE_SIZE + 1 }, (_, i) =>
				repo.createStar(`별 ${i + 1}`),
			),
		);
		const sorted = posts
			.map((star) => ({ ...star, commentCount: 0, viewCount: 0 }))
			.sort((a, b) => b.id.localeCompare(a.id));
		const anchor = sorted[2 * STAR_FEED_PAGE_SIZE];
		for (const direction of ["newer", "older"] as const) {
			const newer = direction === "newer";
			const page = await repo.listStarFeedPage(id, anchor, direction);
			assert.equal(page.stars.length, STAR_FEED_PAGE_SIZE);
			assert.equal(page.hasMore, true);
			const cursor = newer ? page.stars[0] : page.stars.at(-1);
			assert(cursor);
			const last = await repo.listStarFeedPage(id, cursor, direction);
			assert.equal(last.hasMore, false);
			assert.deepEqual(
				newer ? [...last.stars, ...page.stars] : [...page.stars, ...last.stars],
				newer
					? sorted.slice(0, 2 * STAR_FEED_PAGE_SIZE)
					: sorted.slice(2 * STAR_FEED_PAGE_SIZE + 1),
			);
		}
		assert.deepEqual(await repo.listStarFeedPage(id, sorted[0], "newer"), {
			stars: [],
			hasMore: false,
		});
	});

	it("includes comments and replies in feed counts and reflects deletion", async () => {
		const repo = createSandboxRepository();
		const first = await repo.createStar("첫 별");
		const next = await repo.createStar("다음 별");
		const comment = await repo.createComment(first.id, "첫 댓글");
		const reply = await repo.createComment(first.id, "답글", comment.id);
		assert.deepEqual(await repo.listConstellationComments([next.id]), []);
		assert.deepEqual(await repo.listConstellationComments([first.id]), [
			comment,
			reply,
		]);
		assert.equal((await repo.getStar(first.id))?.commentCount, 2);
		const direction =
			first.createdAt < next.createdAt ||
			(first.createdAt === next.createdAt &&
				first.id.localeCompare(next.id) < 0)
				? "older"
				: "newer";
		const page = await repo.listStarFeedPage(first.profileId, next, direction);
		assert.equal(
			page.stars.find((star) => star.id === first.id)?.commentCount,
			2,
		);
		await repo.deleteComment(comment.id);
		assert.equal((await repo.getStar(first.id))?.commentCount, 1);
		assert.equal((await repo.getStar(next.id))?.commentCount, 0);
	});

	it("keeps writes and notifications local to one instance", async (t) => {
		const repo = createSandboxRepository();
		const fresh = createSandboxRepository();
		const listener = t.mock.fn();
		fresh.subscribe(listener);

		const star = await repo.createStar("첫 별");
		await repo.completeTutorial();

		assert.equal(await fresh.getStar(star.id), null);
		assert.equal(await fresh.isTutorialDone(), false);
		assert.equal(listener.mock.callCount(), 0);
	});

	it("rejects replies to comments on a different star", async (t) => {
		const repo = createSandboxRepository();
		const first = await repo.createStar("첫 별");
		const second = await repo.createStar("둘째 별");
		const parent = await repo.createComment(first.id, "안녕");
		const listener = t.mock.fn();
		repo.subscribe(listener);

		await assert.rejects(
			repo.createComment(second.id, "답글", parent.id),
			Error,
		);
		assert.deepEqual(await repo.listComments(second.id), []);
		assert.equal(listener.mock.callCount(), 0);
	});

	it("keeps replies when a comment is deleted, but removes them with the star", async () => {
		const repo = createSandboxRepository();
		const star = await repo.createStar("첫 별");
		const parent = await repo.createComment(star.id, "안녕");
		const reply = await repo.createComment(star.id, "답글", parent.id);
		await repo.toggleReaction(star.id, "empathy");

		await repo.deleteComment(parent.id);
		assert.deepEqual(await repo.listComments(star.id), [
			{ ...reply, parentId: null },
		]);
		assert.deepEqual((await repo.getReactions(star.id)).mine, ["empathy"]);

		await repo.deleteStar(star.id);
		assert.equal(await repo.getStar(star.id), null);
		assert.deepEqual(await repo.listComments(star.id), []);
		assert.equal((await repo.getReactions(star.id)).counts.empathy, 0);
	});

	it("checks that a reported star or comment still exists", async () => {
		const repo = createSandboxRepository();
		const star = await repo.createStar("신고 테스트");
		const comment = await repo.createComment(star.id, "테스트 댓글");
		const starTarget = { kind: "star", id: star.id } as const;
		const commentTarget = { kind: "comment", id: comment.id } as const;

		const report = { reason: "스팸", details: null } as const;
		await repo.report(starTarget, report);
		await repo.report(commentTarget, report);
		await repo.deleteComment(comment.id);
		await assert.rejects(repo.report(commentTarget, report), Error);
		await repo.deleteStar(star.id);
		await assert.rejects(repo.report(starTarget, report), Error);
	});

	it("bookmarks only existing events and can remove them again", async () => {
		const repo = createSandboxRepository();
		const eventId = "tdor-2026";

		await assert.rejects(repo.toggleBookmark("missing"), Error);
		assert.equal(await repo.isBookmarked("missing"), false);

		await repo.toggleBookmark(eventId);
		const bookmarked = await repo.listBookmarkedEvents();
		assert.deepEqual(
			bookmarked.map(({ id }) => id),
			[eventId],
		);

		await repo.toggleBookmark(eventId);
		assert.equal(await repo.isBookmarked(eventId), false);
		assert.deepEqual(await repo.listBookmarkedEvents(), []);
	});

	it("keeps my hidden identity for me and rejects invalid identities", async () => {
		const repo = createSandboxRepository();
		const me = await repo.updateMyIdentity({
			ids: ["trans-woman", "agender", "demiboy", "other"],
			other: "  별빛  ",
			visible: false,
		});
		assert.deepEqual(me.identity, {
			ids: ["trans-woman", "agender", "demiboy", "other"],
			other: "별빛",
			visible: false,
		});

		await assert.rejects(
			repo.updateMyIdentity({
				ids: ["exploring", "agender"],
				other: "",
				visible: true,
			}),
			/탐색 중일 때/,
		);
		await assert.rejects(
			repo.updateMyIdentity({ ids: ["other"], other: "  ", visible: true }),
			/나를 부르는 말/,
		);
		assert.deepEqual((await repo.getMyProfile()).identity, me.identity);
	});

	it("shows other people's identity only when they chose to show it", async () => {
		const repo = createSandboxRepository();
		const { profiles } = await repo.getGlobeSky();
		const me = await repo.getMyProfile();
		const identities = await repo.getPublicIdentities(
			profiles.filter(({ id }) => id !== me.id).map(({ id }) => id),
		);
		assert.ok(identities.size > 0);
		for (const identity of identities.values())
			assert.equal(identity.visible, true);
	});

	it("keeps identities out of cached draws and reads current public choices separately", async () => {
		const repo = createSandboxRepository();
		const draw = await repo.exploreRandom(4);
		assert.equal(draw.length, 4);
		assert.ok(draw.every(({ profile }) => profile.identity === null));

		const { id } = await repo.getMyProfile();
		const identity = { ids: ["agender"] as const, other: "" };
		await repo.updateMyIdentity({
			...identity,
			ids: [...identity.ids],
			visible: true,
		});
		assert.deepEqual((await repo.getPublicIdentities([id])).get(id), {
			...identity,
			visible: true,
		});
		await repo.updateMyIdentity({
			...identity,
			ids: [...identity.ids],
			visible: false,
		});
		assert.equal((await repo.getPublicIdentities([id])).has(id), false);
	});

	it("finds similar ships by exact identity items only", async () => {
		const repo = createSandboxRepository();
		assert.deepEqual(await repo.exploreSimilar(), []);
		await repo.updateMyIdentity({
			ids: ["trans-woman", "nonbinary"],
			other: "",
			visible: false,
		});
		const ships = await repo.exploreSimilar();
		assert.ok(ships.length > 0);
		for (const ship of ships) {
			assert.ok(ship.shared.length > 0);
			assert.equal(ship.all, ship.shared.length === 2);
			// 트랜스 남성·트랜스젠더는 트랜스 여성과 같은 것으로 치지 않는다
			assert.ok(
				!ship.shared.some((id) => id === "trans-man" || id === "transgender"),
			);
			assert.equal(ship.profile.identity?.visible, true);
		}
	});
	it("rejects sandbox moderation test phrases without saving", async () => {
		const repo = createSandboxRepository();
		await repo.signUp({
			email: "mod@example.com",
			password: "pass123456",
			nickname: "검사",
		});
		const me = await repo.getMyProfile();
		assert.ok(me);
		const before = await repo.listStars(me.id);
		await assert.rejects(
			repo.createStar("안녕 #거절테스트"),
			(error) =>
				error instanceof ModerationError &&
				error.outcome === "rejected" &&
				error.category === "identity_hate",
		);
		await assert.rejects(
			repo.createStar("안녕 #확인테스트"),
			(error) =>
				error instanceof ModerationError && error.outcome === "pending",
		);
		assert.deepEqual(await repo.listStars(me.id), before);

		const star = await repo.createStar("원래 글");
		const comment = await repo.createComment(star.id, "원래 댓글");
		const reply = await repo.createComment(star.id, "답글", comment.id);
		await assert.rejects(
			repo.updateStar(star.id, "#거절테스트"),
			ModerationError,
		);
		await assert.rejects(
			repo.updateComment(comment.id, "#확인테스트"),
			ModerationError,
		);
		assert.equal((await repo.getStar(star.id))?.body, star.body);
		assert.deepEqual(await repo.listComments(star.id), [comment, reply]);
		const edit = await repo.updateStar(star.id, " 고친 글 ");
		assert.ok(edit.editedAt);
		assert.equal((await repo.getStar(star.id))?.body, "고친 글");
		assert.equal((await repo.getStar(star.id))?.createdAt, star.createdAt);
		const commentEdit = await repo.updateComment(comment.id, "고친 댓글");
		assert.deepEqual(await repo.listComments(star.id), [
			{ ...comment, ...commentEdit },
			reply,
		]);
	});
});
