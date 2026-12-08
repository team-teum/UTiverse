import { type ReactNode, useEffect, useId, useRef } from "react";
import { useNavigate } from "react-router";
import { AssetImage } from "../../components/AssetImage";
import { TopBar } from "../../components/TopBar";
import { startTour } from "../tour/tourStore";
import glass from "./OnboardingGlass.module.css";
import { TitleScene } from "./TitleScene";
import styles from "./Tutorial.module.css";
import { useFinishTutorial } from "./useFinishTutorial";

// 튜토리얼 v3: 인트로는 한 장. 이어서 홈과 루미네 우주선에서 말풍선 두 개로 끝난다.
const INTRO = (
	<>
		안녕! 나는 티니야.
		<br />
		유T버스는 트랜스젠더와 젠더퀴어가{" "}
		<strong>안전하고 자유롭게 나를 표현할 수 있는 우주</strong>야. 여기선 애써
		숨기지 않아도 괜찮아!
	</>
);

export function Tutorial() {
	const navigate = useNavigate();
	const { finish, saving, error } = useFinishTutorial();

	return (
		<TutorialScene
			heading="튜토리얼: 티니의 인사"
			text={INTRO}
			action="우주 둘러보기"
			onAdvance={() => {
				startTour();
				navigate("/universe", { replace: true });
			}}
			onSkip={finish}
			saving={saving}
			error={error}
		/>
	);
}

function TutorialScene({
	heading,
	text,
	action,
	onAdvance,
	onSkip,
	saving,
	error,
}: {
	heading: string;
	text: ReactNode;
	action: string;
	onAdvance: () => void;
	onSkip?: () => void;
	saving: boolean;
	error: string | null;
}) {
	const title = useRef<HTMLHeadingElement>(null);
	const advanceId = useId();
	useEffect(() => title.current?.focus(), []);
	return (
		<section className={styles.screen}>
			<TitleScene dimmed />
			{/* 배경 탭도 같은 버튼을 작동시켜 키보드 초점은 한 곳만 둔다. */}
			{onSkip && !saving && (
				// biome-ignore lint/a11y/noLabelWithoutControl: The associated button already has visible text; this label only extends its pointer target.
				<label
					className={styles.tapArea}
					htmlFor={advanceId}
					aria-hidden="true"
				/>
			)}
			<div className={styles.top}>
				<TopBar locked />
			</div>
			<h1 className="sr-only" tabIndex={-1} ref={title}>
				{heading}
			</h1>
			{onSkip && (
				<button
					type="button"
					className={styles.skip}
					onClick={onSkip}
					disabled={saving}
				>
					튜토리얼 건너뛰기<span aria-hidden="true">&gt;</span>
				</button>
			)}
			<AssetImage
				assetKey="character.tiniTalk"
				alt=""
				className={styles.tini}
			/>
			<div className={`${styles.dialog} ${glass.surface}`}>
				<p className={styles.dialogText} aria-live="polite">
					{text}
				</p>
				{error && <p role="alert">{error}</p>}
				<button
					type="button"
					id={advanceId}
					aria-label={action}
					className={styles.advance}
					onClick={onAdvance}
					disabled={saving}
				>
					{action}
				</button>
			</div>
		</section>
	);
}
