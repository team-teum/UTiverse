import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { repo, usesSupabase } from "../../api/repository";
import { useRepositoryData } from "../../hooks/useRepositoryData";
import glass from "./OnboardingGlass.module.css";
import styles from "./Title.module.css";
import { TitleScene } from "./TitleScene";

export function Title() {
	return usesSupabase ? <SupabaseEntry /> : <Welcome />;
}

function SupabaseEntry() {
	const { data: session, loading } = useRepositoryData("session", () =>
		repo.getSession(),
	);
	if (session) return <Navigate to="/universe" replace />;
	if (loading) return <p role="status">로그인 상태를 확인하고 있어요.</p>;
	return <Welcome />;
}

/** 비로그인 시작 화면: 튜토리얼을 본 적 있으면 우주로 간다. */
function Welcome() {
	const navigate = useNavigate();
	const [error, setError] = useState(false);
	const { data: exampleCount = 0 } = useRepositoryData(
		"profiles:example-count",
		() => repo.countExampleProfiles(),
	);

	async function start() {
		setError(false);
		try {
			const done = await repo.isTutorialDone();
			navigate(done ? "/universe" : "/tutorial");
		} catch {
			setError(true);
		}
	}

	return (
		<>
			<h1 className="sr-only">유T버스</h1>
			<button
				className={styles.start}
				type="button"
				aria-label="시작하기"
				onClick={start}
			>
				<TitleScene />
				<span className={styles.desktopCopy} aria-hidden="true">
					<span className={styles.tagline}>우리가 우리일 수 있는 곳</span>
					<span className={styles.prompt}>화면을 클릭해서 시작하기</span>
				</span>
			</button>
			<div className={`${styles.notice} ${glass.surface}`}>
				<strong>
					{import.meta.env.HOSTED_SUPABASE
						? "유T버스에 오신 걸 환영해요."
						: "테스트 모드예요."}
				</strong>
				<p>
					{import.meta.env.HOSTED_SUPABASE
						? "가입하지 않아도 이웃의 별을 읽을 수 있어요. 글과 댓글은 모두에게 보여요."
						: usesSupabase
							? "로컬 서버에 글과 댓글이 저장돼요. 테스트 내용만 남겨 주세요."
							: "글과 댓글은 나만 볼 수 있고, 새로고침하면 사라져요."}
				</p>
				{error && <p role="alert">시작하지 못했어요. 다시 눌러 주세요.</p>}
				{exampleCount > 0 && (
					<p className={styles.count}>{exampleCount}명이 함께하고 있어요.</p>
				)}
			</div>
		</>
	);
}
