import { AssetImage } from "../../components/AssetImage";
import styles from "./TitleScene.module.css";

/** 시작 화면 그림 두 가지. 한 번 불러온 동안에는 같은 그림을 유지한다. */
const variant = Math.random() < 0.5 ? "together" : "wish";

/**
 * Figma 「유T버스 시작화면1·2」(68:709, 68:713)의 장면.
 * 튜토리얼 인트로·아웃트로에서는 같은 장면을 검은 바탕 위 40% 불투명도로 깐다.
 */
export function TitleScene({ dimmed = false }: { dimmed?: boolean }) {
	return (
		<div
			className={`${styles.scene} ${dimmed ? styles.dimmed : ""}`}
			aria-hidden="true"
		>
			<p className={styles.tagline}>
				젠더노소 그 누구도 외롭지 않은 우리의 우주
			</p>
			<AssetImage assetKey="brand.wordmark" alt="" className={styles.logo} />
			<AssetImage
				assetKey={
					variant === "together" ? "brand.titleArt" : "brand.titleArtAlt"
				}
				alt=""
				className={`${styles.art} ${
					variant === "together" ? styles.together : styles.wish
				}`}
				fetchPriority={dimmed ? undefined : "high"}
			/>
			{!dimmed && <p className={styles.prompt}>화면을 클릭해서 시작하기</p>}
		</div>
	);
}
