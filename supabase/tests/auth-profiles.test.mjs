import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
	moderationToken,
	profileContent,
} from "../../web/worker/moderation.mjs";

// API calls and operator SQL must target the same disposable Docker stack.
const projectId = process.env.SUPABASE_LOCAL_PROJECT_ID ?? "utiverse-auth-dev";
const port = Number(
	execFileSync(
		"docker",
		[
			"inspect",
			"--format",
			'{{(index (index .NetworkSettings.Ports "8000/tcp") 0).HostPort}}',
			`supabase_kong_${projectId}`,
		],
		{ encoding: "utf8" },
	).trim(),
);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const url = `http://127.0.0.1:${port}`;
const key = process.env.SUPABASE_LOCAL_PUBLISHABLE_KEY;
assert.ok(
	key?.startsWith("sb_publishable_"),
	"Set SUPABASE_LOCAL_PUBLISHABLE_KEY to the local publishable key (not an admin key).",
);

async function request(
	path,
	{ method = "GET", body, token, headers = {} } = {},
) {
	const response = await fetch(`${url}${path}`, {
		method,
		redirect: "error",
		headers: {
			apikey: key,
			"Content-Type": "application/json",
			Prefer: "return=representation",
			...(token && { Authorization: `Bearer ${token}` }),
			...headers,
		},
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	const text = await response.text();
	return { status: response.status, data: text ? JSON.parse(text) : null };
}

async function expectStatus(status, path, options) {
	const result = await request(path, options);
	// Don't dump request bodies or Auth responses: they may contain credentials.
	assert.equal(
		result.status,
		status,
		`${options?.method ?? "GET"} ${path}: HTTP ${result.status}`,
	);
	return result.data;
}

async function expectPermissionDenied(path, options) {
	const result = await request(path, options);
	assert.ok(
		[401, 403].includes(result.status),
		`Expected permission denial: ${path} returned ${result.status}`,
	);
	assert.equal(result.data.code, "42501");
}

const profiles = "/rest/v1/profiles";
const columns = "id,nickname,tagline";
const profileById = (id) => `${profiles}?id=eq.${id}&select=${columns}`;
const ownId = (token) =>
	expectStatus(200, "/rest/v1/rpc/my_profile_id", {
		method: "POST",
		body: {},
		token,
	});

async function signUp(nickname, claimedUserId, { setNickname = true } = {}) {
	const credentials = {
		email: `profile-${randomUUID()}@example.com`,
		password: randomUUID(),
	};
	const session = await expectStatus(200, "/auth/v1/signup", {
		method: "POST",
		body: { ...credentials, data: { nickname, user_id: claimedUserId } },
	});
	assert.ok(session.user.id && session.access_token && session.refresh_token);
	const profileId = await ownId(session.access_token);
	assert.equal((await expectStatus(200, profileById(profileId)))[0].nickname, "여행자");
	if (setNickname) await expectStatus(200, profileById(profileId), {
		method: "PATCH", body: { nickname: nickname.trim() }, token: session.access_token,
	});
	return { credentials, session, profileId };
}

test("local email Auth persists profiles and enforces profile grants and ownership", async () => {
	const a = await signUp("  여행자 A  ");
	const b = await signUp("여행자 B", a.session.user.id);
	assert.ok(a.profileId && b.profileId);
	assert.notEqual(a.profileId, a.session.user.id);
	assert.notEqual(a.profileId, b.profileId);

	const aPath = profileById(a.profileId);
	const bPath = profileById(b.profileId);
	const displayA = { id: a.profileId, nickname: "여행자 A", tagline: "" };
	const displayB = { id: b.profileId, nickname: "여행자 B", tagline: "" };
	assert.deepEqual(await expectStatus(200, aPath), [displayA]);
	assert.deepEqual(
		await expectStatus(200, bPath, { token: a.session.access_token }),
		[displayB],
	);

	for (const token of [
		undefined,
		a.session.access_token,
		b.session.access_token,
	]) {
		await expectPermissionDenied(`${profiles}?select=user_id`, { token });
	}

	const patch = (body, token) => ({ method: "PATCH", body, token });
	await expectPermissionDenied(aPath, patch({ tagline: "익명 수정" }));
	await expectPermissionDenied(
		aPath,
		patch({ user_id: b.session.user.id }, a.session.access_token),
	);
	await expectPermissionDenied(`${profiles}?select=${columns}`, {
		method: "POST",
		body: { nickname: "위조" },
		token: a.session.access_token,
	});
	await expectPermissionDenied(aPath, {
		method: "DELETE",
		token: a.session.access_token,
	});

	for (const [target, token] of [
		[aPath, b.session.access_token],
		[bPath, a.session.access_token],
	]) {
		// RLS hides the target from UPDATE: PostgREST succeeds but changes zero rows.
		assert.deepEqual(
			await expectStatus(200, target, patch({ tagline: "남의 소개" }, token)),
			[],
		);
	}
	assert.deepEqual(await expectStatus(200, aPath), [displayA]);
	assert.deepEqual(await expectStatus(200, bPath), [displayB]);
	assert.deepEqual(
		await expectStatus(
			200,
			bPath,
			patch({ tagline: "B의 소개" }, b.session.access_token),
		),
		[{ ...displayB, tagline: "B의 소개" }],
	);

	const updated = { ...displayA, nickname: "새 이름", tagline: "내 소개" };
	assert.deepEqual(
		await expectStatus(
			200,
			aPath,
			patch(
				{ nickname: updated.nickname, tagline: updated.tagline },
				a.session.access_token,
			),
		),
		[updated],
	);
	const invalid = await expectStatus(
		400,
		aPath,
		patch({ nickname: "별".repeat(13) }, a.session.access_token),
	);
	assert.equal(invalid.code, "23514");
	assert.deepEqual(await expectStatus(200, aPath), [updated]);

	const refreshed = await expectStatus(
		200,
		"/auth/v1/token?grant_type=refresh_token",
		{
			method: "POST",
			body: { refresh_token: a.session.refresh_token },
		},
	);
	assert.equal(await ownId(refreshed.access_token), a.profileId);
	await expectStatus(204, "/auth/v1/logout", {
		method: "POST",
		token: refreshed.access_token,
	});
	await expectPermissionDenied(aPath, patch({ tagline: "로그아웃 후 수정" }));

	const signedIn = await expectStatus(
		200,
		"/auth/v1/token?grant_type=password",
		{
			method: "POST",
			body: a.credentials,
		},
	);
	assert.equal(signedIn.user.id, a.session.user.id);
	assert.equal(await ownId(signedIn.access_token), a.profileId);
	assert.deepEqual(
		await expectStatus(200, aPath, { token: signedIn.access_token }),
		[updated],
	);

	const newPassword = randomUUID();
	const updatePassword = (body) => ({
		method: "PUT",
		body,
		token: signedIn.access_token,
	});
	const missing = await expectStatus(
		400,
		"/auth/v1/user",
		updatePassword({ password: newPassword }),
	);
	assert.equal(missing.error_code, "current_password_required");
	const wrong = await expectStatus(
		400,
		"/auth/v1/user",
		updatePassword({ password: newPassword, current_password: randomUUID() }),
	);
	assert.equal(wrong.error_code, "current_password_invalid");
	await expectStatus(
		200,
		"/auth/v1/user",
		updatePassword({
			password: newPassword,
			current_password: a.credentials.password,
		}),
	);
	await expectStatus(400, "/auth/v1/token?grant_type=password", {
		method: "POST",
		body: a.credentials,
	});
	const afterPasswordChange = await expectStatus(
		200,
		"/auth/v1/token?grant_type=password",
		{
			method: "POST",
			body: { ...a.credentials, password: newPassword },
		},
	);
	assert.equal(await ownId(afterPasswordChange.access_token), a.profileId);
});

test("friendships are private and only accepted requests connect both skies", async () => {
	const a = await signUp("별 A"),
		b = await signUp("별 B"),
		c = await signUp("별 C");
	const post = (user, body) => ({
		method: "POST",
		body,
		token: user.session.access_token,
	});
	const path = "/rest/v1/rpc/my_globe_links";
	const links = (user) => expectStatus(200, path, post(user, {}));
	const star = async (user) =>
		(
			await expectStatus(
				201,
				"/rest/v1/stars",
				post(user, { profile_id: user.profileId, body: "별" }),
			)
		)[0].id;
	const comment = async (user, star_id) =>
		(
			await expectStatus(
				201,
				"/rest/v1/comments",
				post(user, { profile_id: user.profileId, star_id, body: "댓글" }),
			)
		)[0].id;
	const changePath = "/rest/v1/rpc/change_friendship";
	const rowsPath = "/rest/v1/friendships";
	const listPath = "/rest/v1/rpc/my_friendships";
	const change = (user, other, action, status = 204) =>
		expectStatus(
			status,
			changePath,
			post(user, { other_id: other.profileId, action }),
		);
	const list = (user) => expectStatus(200, listPath, post(user, {}));
	await expectPermissionDenied(path, { method: "POST", body: {} });
	await expectPermissionDenied(changePath, {
		method: "POST",
		body: { other_id: b.profileId, action: "request" },
	});
	await expectPermissionDenied(rowsPath);
	await expectPermissionDenied(
		rowsPath,
		post(a, { requester_id: a.profileId, recipient_id: b.profileId }),
	);
	await change(a, a, "request", 400);
	await comment(a, await star(b));
	assert.deepEqual(await links(a), []);

	await change(a, b, "request");
	await expectPermissionDenied(`${rowsPath}?requester_id=eq.${a.profileId}`, {
		method: "PATCH",
		token: a.session.access_token,
		body: { accepted_at: new Date().toISOString() },
	});
	await change(b, a, "request"); // A crossed request does not accept.
	assert.deepEqual(await list(a), [
		{ profile_id: b.profileId, nickname: "별 B", state: "outgoing" },
	]);
	assert.deepEqual(await list(b), [
		{ profile_id: a.profileId, nickname: "별 A", state: "incoming" },
	]);
	assert.deepEqual(await list(c), []);
	assert.deepEqual(
		await expectStatus(200, rowsPath, { token: c.session.access_token }),
		[],
	);
	assert.deepEqual(await links(a), []);
	assert.deepEqual(await links(b), []);
	await change(a, b, "accept", 400);
	await change(c, a, "accept", 400);
	await change(a, b, "cancel");
	assert.deepEqual(await list(b), []);
	await change(a, b, "request");
	await change(b, a, "decline");
	assert.deepEqual(await list(a), []);

	await change(a, b, "request");
	await change(b, a, "accept");
	await change(a, b, "cancel"); // A stale pending action cannot remove a friendship.
	assert.deepEqual(await links(a), [b.profileId]);
	assert.deepEqual(await links(b), [a.profileId]);
	assert.deepEqual(await links(c), []);
	assert.equal((await list(a))[0].state, "friend");
	await change(b, a, "remove");
	assert.deepEqual(await links(a), []);
	assert.deepEqual(await links(b), []);
});

test("shared content has stable demo links and enforces ownership under two sessions", async () => {
	const demo = await expectStatus(
		200,
		`${profiles}?select=id,nickname,is_example&is_example=eq.true`,
	);
	assert.equal(demo.length, 10);
	const demoId = "00000000-0000-4000-8000-000000010000";
	const demoStar = "00000000-0000-4000-8000-000000010001";
	assert.ok(demo.some(({ id }) => id === demoId));
	const stars = "/rest/v1/stars";
	const comments = "/rest/v1/comments";
	const post = (body, token) => ({ method: "POST", body, token });
	const allDemoStars = await expectStatus(200, `${stars}?select=id`);
	assert.ok(allDemoStars.some(({ id }) => id === demoStar));
	await expectPermissionDenied(`${profiles}?select=demo_batch`);

	const a = await signUp("작성자 A");
	const b = await signUp("작성자 B");
	const ta = a.session.access_token;
	const tb = b.session.access_token;
	const createStar = (profile_id, token) =>
		post({ profile_id, body: "테스트 글" }, token);
	await expectPermissionDenied(stars, createStar(a.profileId));
	await expectPermissionDenied(stars, createStar(demoId, ta));
	await expectPermissionDenied(stars, createStar(a.profileId, tb));
	const [first] = await expectStatus(201, stars, createStar(a.profileId, ta));
	const [second] = await expectStatus(201, stars, createStar(b.profileId, tb));
	// 사진 경로는 자기 폴더(<profile_id>/<uuid>.webp)만 붙일 수 있다.
	const photo = (folder) => `${folder}/${crypto.randomUUID()}.webp`;
	await expectStatus(
		400,
		stars,
		post(
			{ profile_id: a.profileId, body: "사진", photo_path: photo(b.profileId) },
			ta,
		),
	);
	await expectStatus(
		400,
		stars,
		post({ profile_id: a.profileId, body: "사진", photo_path: "../x.png" }, ta),
	);
	const [withPhoto] = await expectStatus(
		201,
		stars,
		post(
			{ profile_id: a.profileId, body: "사진", photo_path: photo(a.profileId) },
			ta,
		),
	);
	assert.match(withPhoto.photo_path, new RegExp(`^${a.profileId}/`));
	assert.equal(withPhoto.photo_width, null);
	assert.equal(withPhoto.photo_height, null);
	const photoStar = {
		profile_id: a.profileId,
		body: "크기를 저장한 사진",
		photo_path: photo(a.profileId).replace(/\.webp$/, ".jpeg"),
		photo_description: "밤하늘에 뜬 별 세 개",
		photo_width: 640,
		photo_height: 1600,
	};
	for (const invalid of [
		{ photo_width: null },
		{ photo_height: 0 },
		{ photo_width: 1601 },
		{ photo_path: null },
		{ photo_path: null, photo_width: null, photo_height: null },
		{ photo_description: "가".repeat(201) },
		{ photo_path: photo(a.profileId).replace(/\.webp$/, ".png") },
	]) {
		const error = await expectStatus(
			400,
			stars,
			post({ ...photoStar, ...invalid }, ta),
		);
		assert.equal(error.code, "23514");
	}
	const [sizedPhoto] = await expectStatus(201, stars, post(photoStar, ta));
	assert.deepEqual(
		await expectStatus(
			200,
			`${stars}?id=eq.${sizedPhoto.id}&select=photo_width,photo_height,photo_description`,
		),
		[
			{
				photo_width: photoStar.photo_width,
				photo_height: photoStar.photo_height,
				photo_description: photoStar.photo_description,
			},
		],
	);
	assert.deepEqual(await expectStatus(200, `${stars}?id=eq.${first.id}`), [
		first,
	]);
	assert.deepEqual(
		await expectStatus(200, `${stars}?id=eq.${first.id}`, {
			method: "DELETE",
			token: tb,
		}),
		[],
	);

	for (const [path, values, field, max, method] of [
		[profileById(a.profileId), {}, "nickname", 12, "PATCH"],
		[stars, { profile_id: a.profileId }, "body", 500, "POST"],
		[
			comments,
			{ profile_id: a.profileId, star_id: first.id },
			"body",
			200,
			"POST",
		],
	]) {
		for (const value of ["\t\n\u3000\ufeff", "x" + " ".repeat(max)]) {
			assert.equal(
				(
					await expectStatus(400, path, {
						method,
						token: ta,
						body: { ...values, [field]: value },
					})
				).code,
				"23514",
			);
		}
	}
	for (const token of [undefined, ta]) {
		const cards = await expectStatus(
			200,
			"/rest/v1/rpc/random_cards",
			post({ card_count: 99 }, token),
		);
		assert.equal(new Set(cards.map((c) => c.id)).size, 4);
		assert.equal(cards.length, 4);
		for (const card of cards) {
			if (token) assert.notEqual(card.id, a.profileId);
			const [latest] = await expectStatus(
				200,
				`${stars}?select=body&profile_id=eq.${card.id}&order=created_at.desc,id.desc&limit=1`,
			);
			assert.equal(card.latest_star, latest?.body.split("\n")[0] ?? null);
		}
	}
	const reply = (profile_id, star_id, parent_id, token) =>
		post({ profile_id, star_id, parent_id, body: "테스트 댓글" }, token);
	const [parent] = await expectStatus(
		201,
		comments,
		reply(a.profileId, first.id, null, ta),
	);
	await expectPermissionDenied(
		comments,
		reply(a.profileId, first.id, null, tb),
	);
	const wrongStar = await expectStatus(
		409,
		comments,
		reply(b.profileId, second.id, parent.id, tb),
	);
	assert.equal(wrongStar.code, "23503");
	const [child] = await expectStatus(
		201,
		comments,
		reply(b.profileId, first.id, parent.id, tb),
	);

	const deleteComment = "/rest/v1/rpc/delete_own_comment";
	await expectPermissionDenied(
		deleteComment,
		post({ target_id: parent.id }, tb),
	);
	await expectStatus(204, deleteComment, post({ target_id: parent.id }, ta));
	assert.deepEqual(await expectStatus(200, `${comments}?id=eq.${child.id}`), [
		{ ...child, parent_id: null },
	]);

	const toggle = "/rest/v1/rpc/toggle_own_reaction";
	const toggleBody = { target_id: first.id, reaction_kind: "empathy" };
	await expectStatus(204, toggle, post(toggleBody, ta));
	await expectPermissionDenied("/rest/v1/reactions?select=profile_id", {
		token: tb,
	});
	const summary = "/rest/v1/rpc/star_reaction_summary";
	assert.deepEqual(
		await expectStatus(200, summary, post({ target_id: first.id }, ta)),
		[{ kind: "empathy", total: 1, mine: true }],
	);
	assert.deepEqual(
		await expectStatus(200, summary, post({ target_id: first.id }, tb)),
		[{ kind: "empathy", total: 1, mine: false }],
	);
	await expectStatus(200, `${stars}?id=eq.${first.id}`, {
		method: "DELETE",
		token: ta,
	});
	assert.deepEqual(
		await expectStatus(200, `${comments}?id=eq.${child.id}`),
		[],
	);
	assert.deepEqual(
		await expectStatus(200, summary, post({ target_id: first.id })),
		[],
	);
});

function localOperator(sql) {
	return execFileSync(
		"docker",
		[
			"exec",
			`supabase_db_${projectId}`,
			"psql",
			"-U",
			"postgres",
			"-d",
			"postgres",
			"-XAt",
			"-v",
			"ON_ERROR_STOP=1",
			"-c",
			sql,
		],
		{ encoding: "utf8" },
	).trim();
}

test("browser roles cannot execute public security definers or use the private schema", async () => {
	assert.equal(
		localOperator(`select p.oid::regprocedure
			from pg_catalog.pg_proc p
			where p.pronamespace = 'public'::regnamespace and p.prosecdef
			and (has_function_privilege('anon', p.oid, 'EXECUTE')
				or has_function_privilege('authenticated', p.oid, 'EXECUTE'))`),
		"",
	);
	assert.equal(
		localOperator(`select exists (select 1 from unnest(array['anon', 'authenticated']) as roles(role_name)
			where has_schema_privilege(role_name, 'private', 'USAGE'))`),
		"f",
	);
	const response = await fetch(`${url}/rest/v1/rpc/public_identities`, {
		method: "POST",
		headers: {
			apikey: key,
			"Content-Type": "application/json",
			"Content-Profile": "private",
		},
		body: JSON.stringify({ profile_ids: [] }),
	});
	assert.equal(response.status, 406);
	assert.equal((await response.json()).code, "PGRST106");
});

test("guest views deduplicate retries, protect the counter, and keep totals after expiry", async (t) => {
	const owner = await signUp("조회수 검사");
	const token = owner.session.access_token;
	t.after(() =>
		localOperator(
			`delete from auth.users where id = '${owner.session.user.id}'`,
		),
	);
	const [star] = await expectStatus(201, "/rest/v1/stars", {
		method: "POST",
		body: { profile_id: owner.profileId, body: "조회수 검사 글" },
		token,
	});
	const view = (visitId, sessionId) =>
		expectStatus(200, "/rest/v1/rpc/record_star_view", {
			method: "POST",
			body: { target_id: star.id, visit_id: visitId, session_id: sessionId },
		});
	const starPath = `/rest/v1/stars?id=eq.${star.id}&select=view_count`;
	const visitId = randomUUID();
	const sessionId = randomUUID();
	assert.equal(await view(visitId, sessionId), 1);
	assert.equal(await view(visitId, randomUUID()), 1);
	assert.equal(await view(randomUUID(), sessionId), 1);
	for (const viewer of [undefined, token]) {
		await expectPermissionDenied(starPath, {
			method: "PATCH",
			body: { view_count: 100 },
			token: viewer,
		});
	}
	assert.equal(
		localOperator(
			`select has_table_privilege('anon', 'private.star_view_visits', 'select') or has_table_privilege('authenticated', 'private.star_view_visits', 'select')`,
		),
		"f",
	);

	localOperator(
		`update private.star_view_visits set viewed_at = now() - interval '2 minutes' where star_id = '${star.id}'`,
	);
	// Exercise the scheduled cleanup itself without waiting a minute in CI.
	localOperator(
		localOperator(
			"select command from cron.job where jobname = 'expire-star-view-visits'",
		),
	);
	assert.equal(
		localOperator(
			`select count(*) from private.star_view_visits where star_id = '${star.id}'`,
		),
		"0",
	);
	assert.deepEqual(await expectStatus(200, starPath), [{ view_count: 1 }]);
	assert.equal(await view(randomUUID(), sessionId), 2);
});

test("body edits are author-only and preserve relationships and private report evidence", async (t) => {
	const owner = await signUp("별 작성자");
	const neighbor = await signUp("댓글 작성자");
	const ownerToken = owner.session.access_token;
	const neighborToken = neighbor.session.access_token;
	t.after(() =>
		localOperator(
			`delete from auth.users where id in ('${owner.session.user.id}', '${neighbor.session.user.id}')`,
		),
	);
	const [star] = await expectStatus(201, "/rest/v1/stars", {
		method: "POST",
		body: { profile_id: owner.profileId, body: "신고할 별" },
		token: ownerToken,
	});
	const [comment] = await expectStatus(201, "/rest/v1/comments", {
		method: "POST",
		body: {
			profile_id: neighbor.profileId,
			star_id: star.id,
			body: "신고할 댓글",
		},
		token: neighborToken,
	});
	const [reply] = await expectStatus(201, "/rest/v1/comments", {
		method: "POST",
		body: {
			profile_id: owner.profileId,
			star_id: star.id,
			parent_id: comment.id,
			body: "남길 답글",
		},
		token: ownerToken,
	});
	const report = (targetStar, targetComment, token) =>
		expectStatus(204, "/rest/v1/rpc/submit_report", {
			method: "POST",
			body: {
				target_star: targetStar,
				target_comment: targetComment,
				report_reason: "기타",
			},
			token,
		});
	await report(star.id, null, neighborToken);
	await report(null, comment.id, ownerToken);
	const notificationPath = `/rest/v1/comment_notifications?star_id=eq.${star.id}&select=comment_id,created_at`;
	const notifications = await expectStatus(200, notificationPath, {
		token: ownerToken,
	});
	assert.equal(notifications.length, 1);

	for (const [kind, item, author, stranger, limit] of [
		["star", star, ownerToken, neighborToken, 500],
		["comment", comment, neighborToken, ownerToken, 200],
	]) {
		const rpc = `/rest/v1/rpc/update_own_${kind}`;
		const edit = (newBody, token) => ({
			method: "POST",
			body: { target_id: item.id, new_body: newBody },
			token,
		});
		const path = `/rest/v1/${kind}s?id=eq.${item.id}`;
		for (const token of [undefined, stranger])
			await expectPermissionDenied(rpc, edit("다른 사람이 수정", token));
		await expectPermissionDenied(path, {
			method: "PATCH",
			body: { body: "직접 수정" },
			token: author,
		});
		await expectStatus(400, rpc, edit(" \n ", author));
		await expectStatus(400, rpc, edit("별".repeat(limit + 1), author));
		assert.deepEqual(await expectStatus(200, path), [item]);
		const [editResult] = await expectStatus(
			200,
			rpc,
			edit("  바뀐 본문  ", author),
		);
		assert.equal(editResult.body, "바뀐 본문");
		assert.ok(Number.isFinite(Date.parse(editResult.edited_at)));
		assert.deepEqual(await expectStatus(200, path), [
			{ ...item, ...editResult },
		]);
		assert.deepEqual(await expectStatus(200, rpc, edit("바뀐 본문", author)), [
			editResult,
		]);
	}
	assert.deepEqual(
		await expectStatus(200, `/rest/v1/comments?id=eq.${reply.id}`),
		[reply],
	);
	assert.deepEqual(
		await expectStatus(200, notificationPath, { token: ownerToken }),
		notifications,
	);
	await report(star.id, null, neighborToken);
	await expectPermissionDenied("/rest/v1/reports?select=reported_body", {
		token: neighborToken,
	});
	assert.deepEqual(
		JSON.parse(
			localOperator(
				`select jsonb_agg(reported_body order by reported_body) from public.reports where star_id = '${star.id}' or comment_id = '${comment.id}'`,
			),
		),
		["신고할 댓글", "신고할 별"],
	);
});

test("identity selection saves every option and still honors visibility and validation", async (t) => {
	const owner = await signUp("정체성 선택 검사");
	const token = owner.session.access_token;
	t.after(() =>
		localOperator(
			`delete from auth.users where id = '${owner.session.user.id}'`,
		),
	);
	const ids = [
		"trans-woman",
		"trans-man",
		"transgender",
		"nonbinary",
		"genderfluid",
		"agender",
		"demigirl",
		"demiboy",
		"androgyne",
		"neutrois",
		"other",
	];
	const save = (status, ids, visible) =>
		expectStatus(status, "/rest/v1/rpc/save_my_identity", {
			method: "POST",
			token,
			body: {
				identity_ids: ids,
				identity_other: "별빛",
				show_identity: visible,
			},
		});
	const publicIdentity = () =>
		expectStatus(200, "/rest/v1/rpc/public_identities", {
			method: "POST",
			body: { profile_ids: [owner.profileId] },
		});
	await save(204, ids, false);
	assert.deepEqual(
		await expectStatus(200, "/rest/v1/rpc/my_identity", { token }),
		[{ ids, other: "별빛", visible: false }],
	);
	assert.deepEqual(await publicIdentity(), []);
	await save(400, [...ids, "exploring"], true);
	await save(400, [...ids, "unknown"], true);
	await save(400, [...ids, "other"], true);
	assert.deepEqual(await publicIdentity(), []);
	await save(204, ids, true);
	assert.deepEqual(await publicIdentity(), [
		{ profile_id: owner.profileId, ids, other: "별빛" },
	]);
});

test("similar discovery matches custom labels before limiting results", async (t) => {
	const mine = await signUp("닮은 별 검사 A");
	const neighbor = await signUp("닮은 별 검사 B");
	const ta = mine.session.access_token;
	const tb = neighbor.session.access_token;
	const suffix = randomUUID().slice(0, 8);
	const label = `Å${suffix}`;
	const rpc = (name) => `/rest/v1/rpc/${name}`;
	const post = (body, token) => ({ method: "POST", body, token });
	const similar = () =>
		expectStatus(200, rpc("similar_profiles"), post({}, ta));
	const save = (identity_ids, identity_other, show_identity, token) =>
		expectStatus(
			204,
			rpc("save_my_identity"),
			post({ identity_ids, identity_other, show_identity }, token),
		);

	await expectPermissionDenied(rpc("similar_profiles"), post({}));
	assert.deepEqual(await similar(), []);
	await save(["other", "nonbinary"], label, false, ta);
	await save(["other", "nonbinary"], `  ${label.toLowerCase()}  `, false, tb);
	assert.ok(!(await similar()).some(({ id }) => id === neighbor.profileId));
	await save(["other", "nonbinary"], label.toLowerCase(), true, tb);
	const matched = (await similar()).find(({ id }) => id === neighbor.profileId);
	assert.deepEqual(matched?.shared, ["other", "nonbinary"]);
	assert.equal(matched.all_match, true);
	await save(["other", "nonbinary"], "다른 말", true, tb);
	const partial = (await similar()).find(({ id }) => id === neighbor.profileId);
	assert.deepEqual(partial?.shared, ["nonbinary"]);
	assert.equal(partial.all_match, false);
	await save(["other", "nonbinary", "demiboy"], label, false, ta);
	await save(["agender", "neutrois", "demiboy"], "", true, tb);
	const thirdChoice = (await similar()).find(
		({ id }) => id === neighbor.profileId,
	);
	assert.deepEqual(thirdChoice?.shared, ["demiboy"]);
	assert.equal(thirdChoice.all_match, false);

	await save(["other"], label, false, ta);
	assert.deepEqual(await similar(), []);
	const fixtureName = `검사${suffix}`;
	t.after(() =>
		localOperator(
			`delete from public.profiles where demo_batch = '${fixtureName}'`,
		),
	);
	localOperator(`
		with fixtures as (
			insert into public.profiles(nickname, demo_batch)
			select '${fixtureName}', '${fixtureName}' from generate_series(1, 130)
			returning id
		)
		insert into private.profile_identities(profile_id, ids, other, visible)
		select id, array['other'], case when row_number() over (order by id) <= 65
			then '${label}' else '다른 말' end, true
		from fixtures
	`);
	const results = await similar();
	assert.equal(results.length, 60);
	assert.ok(
		results.every(
			({ id, other, shared, all_match }) =>
				id !== mine.profileId &&
				other === label &&
				shared.length === 1 &&
				shared[0] === "other" &&
				all_match,
		),
	);
});

test("remaining features persist privately and local operators can review, suspend and delete accounts", async () => {
	const a = await signUp("운영 검사 A");
	const b = await signUp("운영 검사 B");
	const ta = a.session.access_token;
	const tb = b.session.access_token;
	for (const id of [a.profileId, b.profileId, a.session.user.id])
		assert.match(id, /^[a-f0-9-]{36}$/);
	const rpc = (name) => `/rest/v1/rpc/${name}`;
	const post = (body, token) => ({ method: "POST", body, token });
	const region = {
		region_sido: "인천광역시",
		region_sigungu: "연수구",
		share_location: true,
	};
	await expectPermissionDenied(rpc("save_my_location"), post(region));
	await expectStatus(
		204,
		rpc("save_my_location"),
		post({ ...region, share_location: false }, ta),
	);
	await expectStatus(204, rpc("save_my_location"), post(region, tb));
	assert.deepEqual(await expectStatus(200, rpc("my_location"), post({}, ta)), [
		{ sido: "인천광역시", sigungu: "연수구", visible: false },
	]);
	const nearbyA = await expectStatus(200, rpc("nearby_profiles"), post({}, ta));
	const neighborB = nearbyA.find(({ id }) => id === b.profileId);
	assert.equal(neighborB.tier, "sigungu");
	assert.deepEqual(Object.keys(neighborB).sort(), [
		"id",
		"is_example",
		"look",
		"nickname",
		"tagline",
		"tier",
	]);
	const nearbyB = await expectStatus(200, rpc("nearby_profiles"), post({}, tb));
	assert.ok(!nearbyB.some(({ id }) => id === a.profileId));
	await expectStatus(404, "/rest/v1/profile_locations", { token: tb });
	await expectStatus(
		400,
		rpc("save_my_location"),
		post({ ...region, region_sigungu: "없는 지역" }, ta),
	);
	await expectStatus(
		204,
		rpc("share_my_location"),
		post({ share_location: true }, ta),
	);
	await expectStatus(204, rpc("delete_my_location"), post({}, ta));
	assert.deepEqual(
		await expectStatus(200, rpc("my_location"), post({}, ta)),
		[],
	);
	assert.equal(
		localOperator(
			`select count(*) from private.profile_locations where profile_id = '${a.profileId}'`,
		),
		"0",
	);
	await expectStatus(
		204,
		rpc("save_my_location"),
		post({ ...region, region_sigungu: "남동구" }, ta),
	);
	await expectStatus(204, rpc("save_my_location"), post(region, ta));
	let budgetHit = false;
	for (let i = 0; i < 24; i++) {
		const result = await request(rpc("nearby_profiles"), post({}, ta));
		if (result.data.message === "NEARBY_RATE_LIMIT") {
			budgetHit = true;
			break;
		}
		assert.equal(result.status, 200);
	}
	assert.ok(budgetHit);

	const event = "tdor-2026";
	assert.equal(
		(await expectStatus(200, `/rest/v1/events?id=eq.${event}`))[0].id,
		event,
	);
	await expectPermissionDenied(
		rpc("toggle_my_bookmark"),
		post({ target_id: event }),
	);
	await expectStatus(
		204,
		rpc("toggle_my_bookmark"),
		post({ target_id: event }, ta),
	);
	const bookmark = "/rest/v1/event_bookmarks?select=event_id";
	assert.deepEqual(await expectStatus(200, bookmark, { token: ta }), [
		{ event_id: event },
	]);
	assert.deepEqual(await expectStatus(200, bookmark, { token: tb }), []);
	await expectStatus(
		204,
		rpc("toggle_my_bookmark"),
		post({ target_id: event }, ta),
	);
	assert.deepEqual(await expectStatus(200, bookmark, { token: ta }), []);
	await expectStatus(
		204,
		rpc("toggle_my_bookmark"),
		post({ target_id: event }, ta),
	);
	await expectStatus(204, rpc("complete_my_tutorial"), post({}, ta));
	assert.equal(
		await expectStatus(200, rpc("my_tutorial_done"), post({}, ta)),
		true,
	);
	assert.equal(
		await expectStatus(200, rpc("my_tutorial_done"), post({}, tb)),
		false,
	);

	const [starA] = await expectStatus(
		201,
		"/rest/v1/stars",
		post({ profile_id: a.profileId, body: "삭제 검사" }, ta),
	);
	const [starB] = await expectStatus(
		201,
		"/rest/v1/stars",
		post({ profile_id: b.profileId, body: "보존 검사" }, tb),
	);
	const [comment] = await expectStatus(
		201,
		"/rest/v1/comments",
		post(
			{ profile_id: a.profileId, star_id: starB.id, body: "삭제될 댓글" },
			ta,
		),
	);
	await expectStatus(
		204,
		rpc("toggle_own_reaction"),
		post({ target_id: starB.id, reaction_kind: "cheer" }, ta),
	);
	const report = {
		target_star: starB.id,
		target_comment: null,
		report_reason: "성적 괴롭힘·그루밍",
		report_details: "  신고 맥락을 적었어요. \n",
	};
	await expectPermissionDenied(rpc("submit_report"), post(report));
	await expectStatus(
		400,
		rpc("submit_report"),
		post({ ...report, report_reason: "등록되지 않은 사유" }, ta),
	);
	await expectStatus(
		400,
		rpc("submit_report"),
		post({ ...report, report_details: "글".repeat(501) }, ta),
	);
	await expectStatus(204, rpc("submit_report"), post(report, ta));
	await expectStatus(
		204,
		rpc("submit_report"),
		post({ ...report, report_details: "두 번째 신고" }, ta),
	);
	const reportPath = "/rest/v1/reports?select=id,status,reason";
	const reports = await expectStatus(200, reportPath, { token: ta });
	assert.equal(reports.length, 1);
	const [{ id: reportId, reason }] = reports;
	assert.match(reportId, /^[a-f0-9-]{36}$/);
	assert.equal(reason, report.report_reason);
	assert.deepEqual(await expectStatus(200, reportPath, { token: tb }), []);
	for (const token of [ta, tb]) {
		await expectPermissionDenied(
			`/rest/v1/reports?id=eq.${reportId}&select=details`,
			{ token },
		);
	}
	assert.equal(
		localOperator(
			`select details from public.reports where id = '${reportId}'`,
		),
		"신고 맥락을 적었어요.",
	);
	await expectPermissionDenied(
		`/rest/v1/reports?id=eq.${reportId}&select=id,status`,
		{ method: "PATCH", body: { status: "resolved" }, token: ta },
	);
	localOperator(
		`update public.reports set status = 'resolved' where id = '${reportId}'`,
	);
	assert.equal(
		(await expectStatus(200, reportPath, { token: ta }))[0].status,
		"resolved",
	);

	// Use the same access token issued before suspension.
	localOperator(
		`insert into private.account_controls(profile_id) values ('${a.profileId}')`,
	);
	assert.equal(
		localOperator(
			`select visible from private.profile_locations where profile_id = '${a.profileId}'`,
		),
		"f",
	);
	assert.ok(
		!(await expectStatus(200, rpc("nearby_profiles"), post({}, tb))).some(
			(row) => row.id === a.profileId,
		),
	);
	await expectPermissionDenied(
		rpc("share_my_location"),
		post({ share_location: true }, ta),
	);
	await expectPermissionDenied(profileById(a.profileId), {
		method: "PATCH",
		body: { nickname: "차단" },
		token: ta,
	});
	await expectPermissionDenied(
		"/rest/v1/stars",
		post({ profile_id: a.profileId, body: "차단" }, ta),
	);
	await expectPermissionDenied(
		rpc("delete_own_comment"),
		post({ target_id: comment.id }, ta),
	);
	await expectPermissionDenied(
		rpc("update_own_star"),
		post({ target_id: starA.id, new_body: "차단" }, ta),
	);
	await expectPermissionDenied(
		rpc("update_own_comment"),
		post({ target_id: comment.id, new_body: "차단" }, ta),
	);
	await expectPermissionDenied(
		rpc("toggle_own_reaction"),
		post({ target_id: starB.id, reaction_kind: "cheer" }, ta),
	);
	await expectPermissionDenied(rpc("nearby_profiles"), post({}, ta));
	await expectPermissionDenied(
		rpc("toggle_my_bookmark"),
		post({ target_id: event }, ta),
	);
	await expectPermissionDenied(rpc("complete_my_tutorial"), post({}, ta));
	await expectPermissionDenied(rpc("submit_report"), post(report, ta));
	assert.deepEqual(await expectStatus(200, bookmark, { token: ta }), [
		{ event_id: event },
	]);

	localOperator(
		`update private.account_controls set suspended = false where profile_id = '${a.profileId}'`,
	);
	assert.equal(
		localOperator(
			`select visible from private.profile_locations where profile_id = '${a.profileId}'`,
		),
		"f",
	);
	localOperator(`delete from auth.users where id = '${a.session.user.id}'`);
	assert.deepEqual(await expectStatus(200, profileById(a.profileId)), []);
	assert.deepEqual(
		await expectStatus(200, `/rest/v1/stars?id=eq.${starA.id}`),
		[],
	);
	assert.deepEqual(
		await expectStatus(200, `/rest/v1/comments?id=eq.${comment.id}`),
		[],
	);
	assert.equal(
		(await expectStatus(200, `/rest/v1/stars?id=eq.${starB.id}`)).length,
		1,
	);
	for (const table of [
		"private.profile_locations",
		"private.tutorial_progress",
		"private.account_controls",
		"private.nearby_calls",
		"public.event_bookmarks",
		"public.reactions",
	]) {
		assert.equal(
			localOperator(
				`select count(*) from ${table} where profile_id = '${a.profileId}'`,
			),
			"0",
		);
	}
	assert.equal(
		localOperator(
			`select count(*) from public.reports where id = '${reportId}'`,
		),
		"0",
	);
});

test("comment notifications go to the right accounts and are private", async () => {
	const owner = await signUp("별 주인");
	const guest = await signUp("방문자");
	const other = await signUp("다른 여행자");
	const token = (account) => account.session.access_token;
	const write = (path, account, body) =>
		expectStatus(201, path, { method: "POST", token: token(account), body });
	const [star] = await write("/rest/v1/stars", owner, {
		profile_id: owner.profileId,
		body: "새 별",
	});
	const add = async (account, parent_id = null) => {
		const [comment] = await write("/rest/v1/comments", account, {
			profile_id: account.profileId,
			star_id: star.id,
			parent_id,
			body: "비공개 알림에 본문을 복사하지 않아요",
		});
		return comment.id;
	};
	const inbox = "/rest/v1/comment_notifications";
	const params = new URLSearchParams({
		select:
			"recipient_id,comment_id,star_id,kind,created_at,is_read,comment:comments!inner(star:stars!inner(profile_id))",
		order: "created_at,comment_id",
	});
	const readInbox = `${inbox}?${params}`;
	const list = (account) =>
		expectStatus(200, readInbox, { token: token(account) });
	const row = (account, commentId, kind) => ({
		recipient_id: account.profileId,
		comment_id: commentId,
		star_id: star.id,
		comment: { star: { profile_id: owner.profileId } },
		kind,
		is_read: false,
	});
	const withoutDate = (items) =>
		items.map(({ created_at, ...data }) => {
			assert.ok(Number.isFinite(Date.parse(created_at)));
			return data;
		});
	const settings = "/rest/v1/rpc/comment_push_settings";
	const claim = "/rest/v1/rpc/claim_comment_push";
	const pushSettings = (account, action, fields = {}) => ({
		method: "POST",
		token: token(account),
		body: { action, ...fields },
	});
	const subscription = (name) => ({
		push_endpoint: `https://web.push.apple.com/${name}-${randomUUID()}`,
		public_key: `B${"a".repeat(86)}`,
		auth_key: "b".repeat(22),
	});
	const ownerDevice = subscription("owner");
	const guestDevice = subscription("guest");
	await expectPermissionDenied(settings, {
		method: "POST",
		body: { action: "status" },
	});
	await expectPermissionDenied(claim, {
		method: "POST",
		token: token(owner),
		body: {},
	});
	assert.equal(
		await expectStatus(200, settings, pushSettings(owner, "status")),
		false,
	);
	await expectStatus(
		400,
		settings,
		pushSettings(owner, "enable", {
			...ownerDevice,
			push_endpoint: "https://web.push.apple.com.invalid/endpoint",
		}),
	);
	assert.equal(
		await expectStatus(
			200,
			settings,
			pushSettings(owner, "enable", ownerDevice),
		),
		true,
	);
	await expectStatus(409, settings, pushSettings(other, "enable", ownerDevice));
	assert.equal(
		await expectStatus(
			200,
			settings,
			pushSettings(guest, "enable", guestDevice),
		),
		true,
	);
	assert.equal(
		await expectStatus(200, settings, pushSettings(other, "disable")),
		false,
	);
	assert.equal(
		await expectStatus(200, settings, pushSettings(owner, "status")),
		true,
	);
	const ownComment = await add(owner);
	assert.deepEqual(await list(owner), []);
	const first = await add(guest);
	const reply = await add(owner, first);
	const both = await add(other, first);
	const deduped = await add(other, ownComment);
	assert.deepEqual(withoutDate(await list(owner)), [
		row(owner, first, "comment"),
		row(owner, both, "comment"),
		row(owner, deduped, "reply"),
	]);
	assert.deepEqual(withoutDate(await list(guest)), [
		row(guest, reply, "reply"),
		row(guest, both, "reply"),
	]);
	assert.deepEqual(await list(other), []);
	await expectPermissionDenied(readInbox);
	await expectPermissionDenied(inbox, {
		method: "POST",
		token: token(owner),
		body: {
			recipient_id: owner.profileId,
			comment_id: reply,
			star_id: star.id,
			kind: "reply",
		},
	});
	const target = `${inbox}?comment_id=eq.${both}`;
	const patch = (account, body) => ({
		method: "PATCH",
		token: token(account),
		body,
	});
	assert.deepEqual(
		await expectStatus(200, target, patch(other, { is_read: true })),
		[],
	);
	await expectPermissionDenied(
		target,
		patch(guest, { recipient_id: other.profileId }),
	);
	await expectStatus(200, target, patch(guest, { is_read: true }));
	assert.equal(
		(await list(guest)).find((item) => item.comment_id === both)?.is_read,
		true,
	);
	assert.equal(
		(await list(owner)).find((item) => item.comment_id === both)?.is_read,
		false,
	);
	await expectStatus(204, "/rest/v1/rpc/delete_own_comment", {
		method: "POST",
		token: token(other),
		body: { target_id: both },
	});
	assert.ok(!(await list(owner)).some((item) => item.comment_id === both));
	assert.ok(!(await list(guest)).some((item) => item.comment_id === both));

	// Advance fixtures past the dispatch delay without sleeping or touching other accounts.
	localOperator(`update private.comment_push_devices set checked_at = now() - interval '1 minute'
		where recipient_id in ('${owner.profileId}', '${guest.profileId}');
		update public.comment_notifications set created_at = now() - interval '30 seconds'
		where star_id = '${star.id}';`);
	const claimed = () =>
		localOperator(`set role service_role;
		select endpoint from public.claim_comment_push() order by endpoint;`)
			.split("\n")
			.filter((line) => line.startsWith("https://"));
	assert.deepEqual(claimed(), [
		guestDevice.push_endpoint,
		ownerDevice.push_endpoint,
	]);
	assert.deepEqual(claimed(), []);
	assert.equal(
		await expectStatus(200, settings, pushSettings(owner, "disable")),
		false,
	);
	await expectStatus(204, "/auth/v1/logout?scope=local", {
		method: "POST",
		token: token(guest),
	});
	assert.equal(
		localOperator(`select count(*) from private.comment_push_devices
		where recipient_id in ('${owner.profileId}', '${guest.profileId}')`),
		"0",
	);
});

test("only registered admins review event candidates and reports", async (t) => {
	const admin = await signUp("관리 검사");
	const member = await signUp("일반 검사");
	t.after(() =>
		localOperator(
			`delete from auth.users where id in ('${admin.session.user.id}', '${member.session.user.id}');
			delete from private.event_candidates where source_url like 'https://example.com/admin-test/%';
			delete from private.removed_events where source_url like 'https://example.com/admin-test/%'`,
		),
	);
	localOperator(
		`insert into private.admins (user_id) values ('${admin.session.user.id}')`,
	);
	const ta = admin.session.access_token;
	const tm = member.session.access_token;
	const rpc = (name) => `/rest/v1/rpc/${name}`;
	const post = (body, token) => ({ method: "POST", body, token });
	const tag = randomUUID();
	const sourceUrl = `https://example.com/admin-test/${tag}`;
	const candidateId = localOperator(
		`insert into private.event_candidates (source, source_url, title, host)
		values ('crawler', '${sourceUrl}', '관리 검사 행사', '검사 단체') returning id`,
	).split("\n")[0];

	assert.equal(await expectStatus(200, rpc("am_i_admin"), post({}, tm)), false);
	assert.equal(await expectStatus(200, rpc("am_i_admin"), post({}, ta)), true);
	for (const name of ["admin_event_candidates", "admin_open_reports"]) {
		await expectPermissionDenied(rpc(name), post({}));
		await expectPermissionDenied(rpc(name), post({}, tm));
	}
	await expectPermissionDenied(
		rpc("admin_remove_event"),
		post({ target_id: "chingusai-677012" }, tm),
	);

	const pending = await expectStatus(
		200,
		rpc("admin_event_candidates"),
		post({}, ta),
	);
	assert.ok(pending.some(({ id }) => id === candidateId));
	const publish = {
		candidate_id: candidateId,
		new_title: "관리 검사 행사",
		new_date: null,
		new_time: "오후 2:00",
		new_place: "서울",
		new_host: "검사 단체",
		new_url: sourceUrl,
	};
	// 날짜 없는 후보는 날짜를 넣어야 올릴 수 있다.
	await expectStatus(400, rpc("admin_publish_candidate"), post(publish, ta));
	const eventId = await expectStatus(
		200,
		rpc("admin_publish_candidate"),
		post({ ...publish, new_date: "2099-01-02" }, ta),
	);
	const [published] = await expectStatus(
		200,
		`/rest/v1/events?id=eq.${eventId}&select=title,date,time,link`,
	);
	assert.deepEqual(published, {
		title: "관리 검사 행사",
		date: "2099-01-02",
		time: "오후 2:00",
		link: { label: "행사 공지 보기", url: sourceUrl },
	});

	// 내린 행사는 같은 원문으로 다시 넣어도 생기지 않고, 되돌리면 다시 보인다.
	await expectStatus(
		204,
		rpc("admin_remove_event"),
		post({ target_id: eventId }, ta),
	);
	localOperator(
		`insert into public.events (id, title, date, place, host, description, link)
		values ('crawler-again-${tag}', '다시 찾은 행사', '2099-01-02', '', '검사 단체', '',
			jsonb_build_object('url', '${sourceUrl}'))`,
	);
	assert.equal(
		localOperator(
			`select count(*) from public.events where link ->> 'url' = '${sourceUrl}'`,
		),
		"0",
	);
	await expectStatus(
		204,
		rpc("admin_restore_event"),
		post({ target_id: eventId }, ta),
	);
	assert.equal(
		(await expectStatus(200, `/rest/v1/events?id=eq.${eventId}&select=id`))
			.length,
		1,
	);
	await expectStatus(
		204,
		rpc("admin_remove_event"),
		post({ target_id: eventId }, ta),
	);

	// 신고: 「문제없음」은 글을 남기고, 「글 지우기」는 글을 지우고 기록을 남긴다.
	const [star] = await expectStatus(201, "/rest/v1/stars", {
		method: "POST",
		body: { profile_id: member.profileId, body: "신고될 관리 검사 글" },
		token: tm,
	});
	const report = (reason) =>
		post(
			{
				target_star: star.id,
				target_comment: null,
				report_reason: reason,
				report_details: null,
			},
			ta,
		);
	await expectStatus(204, rpc("submit_report"), report("스팸"));
	const [open] = (
		await expectStatus(200, rpc("admin_open_reports"), post({}, ta))
	).filter((row) => row.star_id === star.id);
	assert.equal(open.report_count, 1);
	assert.equal(open.author_id, member.profileId);
	assert.equal(open.body, "신고될 관리 검사 글");
	const resolve = (remove) =>
		post({ target_star: star.id, target_comment: null, remove }, ta);
	await expectStatus(204, rpc("admin_resolve_reports"), resolve(false));
	assert.ok(
		!(await expectStatus(200, rpc("admin_open_reports"), post({}, ta))).some(
			(row) => row.star_id === star.id,
		),
	);
	await expectPermissionDenied(
		rpc("admin_resolve_reports"),
		post({ target_star: star.id, target_comment: null, remove: true }, tm),
	);
	await expectStatus(204, rpc("admin_resolve_reports"), resolve(true));
	assert.deepEqual(
		await expectStatus(200, `/rest/v1/stars?id=eq.${star.id}&select=id`),
		[],
	);
	assert.equal(
		localOperator(
			`select count(*) from private.moderation_removals where profile_id = '${member.profileId}'`,
		),
		"1",
	);
});

test("members can suggest events that wait for an admin", async (t) => {
	const member = await signUp("행사 알리기 검사");
	const sharedUrl = `https://example.com/suggest/${randomUUID()}`;
	t.after(() =>
		localOperator(
			`delete from private.event_candidates where submitted_by = '${member.profileId}' or source_url = '${sharedUrl}';
			delete from auth.users where id = '${member.session.user.id}'`,
		),
	);
	const rpc = "/rest/v1/rpc/submit_event";
	const event = (n) => ({
		new_title: `알리기 검사 ${n}`,
		new_date: "2099-03-04",
		new_place: "서울",
		new_host: "검사 모임",
		new_url: n === 1 ? sharedUrl : `https://example.com/suggest/${randomUUID()}`,
	});
	const post = (body, token) => ({ method: "POST", body, token });
	await expectPermissionDenied(rpc, post(event(0)));
	await expectStatus(
		400,
		rpc,
		post({ ...event(0), new_date: "2000-01-01" }, member.session.access_token),
	);
	await expectStatus(
		400,
		rpc,
		post(
			{ ...event(0), new_url: "javascript:alert(1)" },
			member.session.access_token,
		),
	);
	for (const n of [1, 2, 3, 4, 5])
		await expectStatus(204, rpc, post(event(n), member.session.access_token));
	localOperator(`insert into private.event_candidates (source, source_url, title, host)
		values ('crawler', '${sharedUrl}', '공식 행사 후보', '검사 모임')
		on conflict (source, source_url) do nothing`);
	assert.equal(localOperator(`select count(*) from private.event_candidates where source_url = '${sharedUrl}'`), "2");
	await expectStatus(400, rpc, post(event(6), member.session.access_token));
	assert.equal(
		localOperator(
			`select count(*) from private.event_candidates
			where submitted_by = '${member.profileId}' and source = 'community' and status = 'pending'`,
		),
		"5",
	);
	// 확인 전에는 공개 캘린더에 보이지 않는다.
	assert.deepEqual(
		await expectStatus(
			200,
			"/rest/v1/events?title=like.알리기 검사*&select=id",
		),
		[],
	);
});

test("moderation reserves at most 12 model calls per minute and 120 per hour per account", async (t) => {
	const a = await signUp("검사 한도 A");
	const b = await signUp("검사 한도 B");
	t.after(() => localOperator(
		`delete from auth.users where id in ('${a.session.user.id}', '${b.session.user.id}')`,
	));
	const path = "/rest/v1/rpc/reserve_moderation_request";
	const post = (token) => ({ method: "POST", body: {}, token });
	const reserve = (user) => expectStatus(200, path, post(user.session.access_token));
	await expectPermissionDenied(path, post());

	const burst = await Promise.all(Array.from({ length: 16 }, () => reserve(a)));
	assert.equal(burst.filter((delay) => delay === 0).length, 12);
	assert.ok(burst.every((delay) => delay >= 0 && delay <= 60));
	assert.equal(await reserve(b), 0);

	localOperator(`update private.moderation_request_windows set attempts = array(
		select now() - interval '30 minutes' + n * interval '1 second' from generate_series(1, 119) n
	) || (now() - interval '2 hours') where user_id = '${a.session.user.id}'`);
	assert.equal(await reserve(a), 0);
	const delay = await reserve(a);
	assert.ok(delay > 60 && delay <= 3600);
	assert.equal(await reserve(b), 0);
});

test("AI moderation tokens gate writes, hide held posts and let admins resolve them", async (t) => {
	const author = await signUp("검사 작성자");
	const reader = await signUp("검사 독자");
	const admin = await signUp("검사 관리자");
	const key = randomUUID() + randomUUID();
	localOperator(
		`insert into private.moderation_keys (key) values ('${key}');
		insert into private.admins (user_id) values ('${admin.session.user.id}')`,
	);
	t.after(() =>
		localOperator(
			`delete from private.moderation_keys where key = '${key}';
			delete from private.moderation_removals where profile_id = '${author.profileId}';
			delete from auth.users where id in ('${author.session.user.id}',
				'${reader.session.user.id}', '${admin.session.user.id}')`,
		),
	);
	const ta = author.session.access_token;
	const tr = reader.session.access_token;
	const sign = (surface, content, verdict = "allow", options = {}) =>
		moderationToken({
			key,
			userId: author.session.user.id,
			surface,
			content,
			verdict,
			category: verdict === "hold" ? "harassment" : null,
			...options,
		}).then((token) => ({ "x-utiverse-moderation": token }));
	const insert = (table, row, headers) => ({
		method: "POST",
		body: { profile_id: author.profileId, ...row },
		token: ta,
		headers,
	});
	const rpc = (name) => `/rest/v1/rpc/${name}`;
	const post = (body, token, headers) => ({
		method: "POST",
		body,
		token,
		headers,
	});

	// 토큰이 없거나, 다른 글·사람·용도·키의 토큰이거나, 만료되면 저장하지 않는다.
	const body = "오늘 처음으로\n 이름을 불렸다";
	for (const headers of [
		undefined,
		await sign("star", "다른 글"),
		await sign("comment", body),
		await sign("star", body, "allow", { userId: reader.session.user.id }),
		await sign("star", body, "allow", { key: randomUUID() + randomUUID() }),
		await sign("star", body, "allow", { now: Date.now() - 3_600_000 }),
		await sign("star", body, "reject"),
	])
		await expectStatus(
			400,
			"/rest/v1/stars",
			insert("stars", { body }, headers),
		);

	// 공백 차이는 같은 글로 본다(브라우저 trim과 DB btrim이 달라도 된다).
	const [allowed] = await expectStatus(
		201,
		"/rest/v1/stars?select=id,held",
		insert(
			"stars",
			{ body },
			await sign("star", ` ${body.replace(" ", "")}\t`),
		),
	);
	assert.equal(allowed.held, false);

	const photoPath = `${author.profileId}/${randomUUID()}.webp`;
	t.after(() => localOperator(`delete from private.star_photo_removals where path = '${photoPath}'`));
	const [held] = await expectStatus(
		201,
		"/rest/v1/stars?select=id,held,held_category",
		insert("stars", { body: "걸릴 글", photo_path: photoPath }, await sign("star", "걸릴 글", "hold")),
	);
	assert.deepEqual(
		{ held: held.held, category: held.held_category },
		{ held: true, category: "harassment" },
	);
	const visible = (token) =>
		expectStatus(200, `/rest/v1/stars?id=eq.${held.id}&select=id`, { token });
	assert.equal((await visible(ta)).length, 1);
	assert.equal((await visible(tr)).length, 0);
	assert.equal((await visible()).length, 0);

	// 고친 글이 걸리면 저장하지 않는다.
	const edit = async (verdict) =>
		request(
			rpc("update_own_star"),
			post(
				{ target_id: allowed.id, new_body: "고친 글" },
				ta,
				await sign("star", "고친 글", verdict),
			),
		);
	assert.equal((await edit("hold")).data.code, "UT002");
	assert.equal((await edit("allow")).status, 200);

	// 보류 댓글은 알림을 만들지 않고, 공개할 때 만든다.
	const reply = await signUp("검사 댓글 상대", undefined, { setNickname: false });
	t.after(() =>
		localOperator(
			`delete from auth.users where id = '${reply.session.user.id}'`,
		),
	);
	const [readerStar] = await expectStatus(201, "/rest/v1/stars?select=id", {
		method: "POST",
		body: { profile_id: reply.profileId, body: "댓글 받을 별" },
		token: reply.session.access_token,
		headers: await moderationToken({
			key,
			userId: reply.session.user.id,
			surface: "star",
			content: "댓글 받을 별",
			verdict: "allow",
			category: null,
		}).then((token) => ({ "x-utiverse-moderation": token })),
	});
	const [comment] = await expectStatus(
		201,
		"/rest/v1/comments?select=id,held",
		insert(
			"comments",
			{ star_id: readerStar.id, body: "걸릴 댓글" },
			await sign("comment", "걸릴 댓글", "hold"),
		),
	);
	assert.equal(comment.held, true);
	const notifications = () =>
		localOperator(
			`select count(*) from public.comment_notifications where comment_id = '${comment.id}'`,
		);
	assert.equal(notifications(), "0");

	// 관리자만 목록을 보고 공개하거나 지운다.
	await expectPermissionDenied(rpc("admin_held_posts"), post({}, ta));
	const list = await expectStatus(
		200,
		rpc("admin_held_posts"),
		post({}, admin.session.access_token),
	);
	assert.deepEqual(
		list
			.filter((row) => row.author_id === author.profileId)
			.map((row) => [row.star_id ?? row.comment_id, row.category]),
		[
			[held.id, "harassment"],
			[comment.id, "harassment"],
		],
	);
	await expectPermissionDenied(
		rpc("admin_resolve_held"),
		post({ publish: true, target_comment: comment.id }, ta),
	);
	await expectStatus(
		204,
		rpc("admin_resolve_held"),
		post(
			{ publish: true, target_comment: comment.id },
			admin.session.access_token,
		),
	);
	assert.equal(notifications(), "1");
	assert.equal(
		(
			await expectStatus(
				200,
				`/rest/v1/comments?id=eq.${comment.id}&select=id`,
				{
					token: tr,
				},
			)
		).length,
		1,
	);
	await expectStatus(
		204,
		rpc("admin_resolve_held"),
		post({ publish: false, target_star: held.id }, admin.session.access_token),
	);
	assert.equal((await visible(ta)).length, 0);
	assert.equal(localOperator(`select count(*) from private.star_photo_removals where path = '${photoPath}'`), "1");
	await expectPermissionDenied(rpc("pending_star_photo_removals"), post({}, ta));
	await expectPermissionDenied(rpc("complete_star_photo_removals"), post({ paths: [photoPath] }, ta));
	assert.equal(
		localOperator(
			`select reasons[1] from private.moderation_removals where profile_id = '${author.profileId}'`,
		),
		"AI: harassment",
	);

	// 닉네임·한 줄 소개는 허용 토큰이 있어야 바뀐다. 모양만 바꾸는 것은 검사하지 않는다.
	const profile = profileById(author.profileId);
	const patch = (headers) => ({
		method: "PATCH",
		body: { nickname: "새 이름", tagline: "안녕" },
		token: ta,
		headers,
	});
	await expectStatus(400, profile, patch());
	await expectStatus(
		400,
		profile,
		patch(await sign("profile", profileContent("새 이름", "안녕"), "hold")),
	);
	await expectStatus(
		200,
		profile,
		patch(await sign("profile", profileContent("새 이름", "안녕"))),
	);
	await expectStatus(200, profile, {
		method: "PATCH",
		body: { look: {} },
		token: ta,
	});
});
