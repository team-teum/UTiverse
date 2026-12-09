import type { Session } from "@supabase/supabase-js";
import { type FormEvent, useEffect, useState } from "react";
import { getSupabaseClient } from "../../api/supabaseClient";
import styles from "./Admin.module.css";
import { AdminEvents } from "./AdminEvents";
import { AdminReports } from "./AdminReports";

// 화면에서는 아이디만 받는다. 실제 Auth 계정은 이 도메인의 이메일이다.
const ADMIN_EMAIL_DOMAIN = "utiverse.local";

type Gate =
	| { kind: "loading" }
	| { kind: "signedOut" }
	| { kind: "notAdmin" }
	| { kind: "admin"; session: Session };

/** /admin: 행사 관리와 신고 확인. 권한은 DB 함수가 확인하고, 이 화면은 결과만 보여 준다. */
export function Admin() {
	const [gate, setGate] = useState<Gate>({ kind: "loading" });
	const [tab, setTab] = useState<"events" | "reports">("events");

	useEffect(() => {
		document.title = "유T버스 관리자";
		let stopped = false;
		let unsubscribe: (() => void) | undefined;
		void (async () => {
			const client = await getSupabaseClient();
			const check = async (session: Session | null) => {
				if (!session) return setGate({ kind: "signedOut" });
				const { data, error } = await client.rpc("am_i_admin");
				if (stopped) return;
				setGate(
					!error && data ? { kind: "admin", session } : { kind: "notAdmin" },
				);
			};
			const { data } = client.auth.onAuthStateChange((event, session) => {
				// 토큰 갱신마다 다시 묻지 않는다.
				if (event === "TOKEN_REFRESHED") return;
				setTimeout(() => void check(session), 0);
			});
			unsubscribe = () => data.subscription.unsubscribe();
			if (stopped) unsubscribe();
		})();
		return () => {
			stopped = true;
			unsubscribe?.();
		};
	}, []);

	const signOut = async () => {
		const client = await getSupabaseClient();
		await client.auth.signOut({ scope: "local" });
	};

	if (gate.kind === "loading")
		return (
			<div className={styles.page}>
				<p className={styles.center}>불러오는 중…</p>
			</div>
		);
	if (gate.kind === "signedOut") return <Login />;
	if (gate.kind === "notAdmin")
		return (
			<div className={styles.page}>
				<div className={styles.loginBox}>
					<h1 className={styles.loginTitle}>유T버스 관리자</h1>
					<p>이 계정은 관리자 권한이 없어요.</p>
					<button
						type="button"
						className={styles.primary}
						onClick={() => void signOut()}
					>
						로그아웃
					</button>
				</div>
			</div>
		);

	return (
		<div className={styles.page}>
			<header className={styles.header}>
				<span className={styles.brand}>유T버스 관리자</span>
				<nav className={styles.nav} aria-label="관리 메뉴">
					<button
						type="button"
						className={styles.navItem}
						aria-current={tab === "events" ? "page" : undefined}
						onClick={() => setTab("events")}
					>
						행사 관리
					</button>
					<button
						type="button"
						className={styles.navItem}
						aria-current={tab === "reports" ? "page" : undefined}
						onClick={() => setTab("reports")}
					>
						신고 확인
					</button>
				</nav>
				<button
					type="button"
					className={styles.secondary}
					onClick={() => void signOut()}
				>
					로그아웃
				</button>
			</header>
			<main className={styles.main}>
				{tab === "events" ? <AdminEvents /> : <AdminReports />}
			</main>
		</div>
	);
}

function Login() {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		const id = String(form.get("id") ?? "").trim();
		const password = String(form.get("password") ?? "");
		if (!id || !password) return setError("아이디와 비밀번호를 넣어 주세요.");
		setBusy(true);
		setError("");
		const client = await getSupabaseClient();
		const { error } = await client.auth.signInWithPassword({
			email: id.includes("@") ? id : `${id}@${ADMIN_EMAIL_DOMAIN}`,
			password,
		});
		setBusy(false);
		if (error)
			setError(
				error.code === "invalid_credentials"
					? "아이디 또는 비밀번호가 맞지 않아요."
					: "로그인하지 못했어요. 잠시 뒤 다시 해 주세요.",
			);
	};

	return (
		<div className={styles.page}>
			<form className={styles.loginBox} onSubmit={(e) => void submit(e)}>
				<h1 className={styles.loginTitle}>유T버스 관리자</h1>
				<label className={styles.field}>
					<span>아이디</span>
					<input name="id" autoComplete="username" required />
				</label>
				<label className={styles.field}>
					<span>비밀번호</span>
					<input
						name="password"
						type="password"
						autoComplete="current-password"
						required
					/>
				</label>
				{error && (
					<p className={styles.error} role="alert">
						{error}
					</p>
				)}
				<button type="submit" className={styles.primary} disabled={busy}>
					{busy ? "로그인 중…" : "로그인"}
				</button>
			</form>
		</div>
	);
}
