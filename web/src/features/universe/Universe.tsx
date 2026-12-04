import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { repo } from "../../api/repository";
import { Toast } from "../../components/Toast";
import { useRepositoryData } from "../../hooks/useRepositoryData";
import { LUMI_ID } from "../tour/tourSteps";
import { skipUnavailableLumi, useTour, useTourScreen } from "../tour/tourStore";
import { takeNewTrails } from "./pendingTrails";
import styles from "./Universe.module.css";
import { UniverseGlobe } from "./UniverseGlobe";

export function Universe() {
	useTourScreen("universe");
	// 안내가 루미를 가리킬 때는 루미가 앞쪽에 오게 돌려 둔다.
	const tour = useTour();
	const focusProfileId =
		tour?.visible && tour.step.id === "visitLumi" ? LUMI_ID : undefined;
	const { key, state } = useLocation();
	const resumeView =
		(state as { resumeUniverse?: boolean } | null)?.resumeUniverse === true;
	const {
		data: sky,
		error,
		loading,
	} = useRepositoryData("globe-sky", () => repo.getGlobeSky());
	const [reveal, setReveal] = useState<{
		viewerId: string;
		entryKey: string;
		trails: ReturnType<typeof takeNewTrails>;
		phase: "offer" | "playing";
	} | null>(null);
	const clearReveal = useCallback(() => setReveal(null), []);
	const active =
		reveal &&
		reveal.viewerId === sky?.viewerId &&
		reveal.entryKey === key &&
		!tour
			? reveal
			: undefined;
	useLayoutEffect(() => {
		if (tour || loading || !sky?.viewerId) return;
		const trails = takeNewTrails(sky);
		if (trails.length)
			setReveal({
				viewerId: sky.viewerId,
				entryKey: key,
				trails,
				phase: "offer",
			});
	}, [key, loading, sky, tour]);

	useEffect(() => {
		if (active?.phase !== "playing") return;
		const timer = window.setTimeout(clearReveal, 2500);
		return () => window.clearTimeout(timer);
	}, [active, clearReveal]);

	const offer = active?.phase === "offer" ? active.trails : undefined;
	const playing = active?.phase === "playing" ? active.trails : undefined;

	const tourStep = tour?.step.id;
	useEffect(() => {
		if (
			tourStep &&
			sky &&
			!sky.profiles.some((profile) => profile.id === LUMI_ID)
		) {
			skipUnavailableLumi(sky.profiles.length === 0);
		}
	}, [sky, tourStep]);

	return (
		<section className={styles.screen} aria-labelledby="universe-heading">
			<h1 id="universe-heading" className="sr-only">
				우주
			</h1>
			<div className={styles.scene}>
				{error ? (
					<p role="alert">
						우주를 불러오지 못했어요. 잠시 후 새로고침해 주세요.
					</p>
				) : !sky ? (
					<p role="status">우주를 불러오는 중…</p>
				) : sky.profiles.length === 0 ? (
					<div>
						<p>아직 둘러볼 우주선이 없어요.</p>
						<Link
							className="button-secondary"
							data-tour="explore"
							to="/explore"
						>
							탐색하기
						</Link>
					</div>
				) : (
					<UniverseGlobe
						key={`${sky.viewerId}:${key}`}
						entryKey={`${sky.viewerId}:${key}`}
						{...sky}
						resumeView={resumeView}
						showRotationHint={!tour}
						showPostPreviews={!tour?.visible}
						autoRotate={!tour?.visible && !playing}
						focusProfileId={focusProfileId}
						revealTrails={playing}
					/>
				)}
			</div>
			<Toast
				message={
					offer?.length === 1
						? `${offer[0].nickname} 님의 별과 이어졌어요.`
						: offer
							? "새로운 별빛 자취가 생겼어요."
							: null
				}
				onDone={clearReveal}
				action={{
					label: "자취 보기",
					onSelect: () =>
						setReveal((current) =>
							current ? { ...current, phase: "playing" } : null,
						),
					returnFocus: () =>
						document
							.querySelector<HTMLElement>('[data-tour="globe-rotate"]')
							?.focus({ preventScroll: true }),
				}}
			/>
		</section>
	);
}
