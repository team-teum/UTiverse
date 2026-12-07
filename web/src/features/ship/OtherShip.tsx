import {
	Link,
	useLocation,
	useNavigate,
	useNavigationType,
	useParams,
} from "react-router-dom";
import { repo } from "../../api/repository";
import { useRepositoryData } from "../../hooks/useRepositoryData";
import { FriendRequest } from "../friends/Friends";
import { preparedShipVisit } from "./prepareShipVisit";
import { ShipPage } from "./ShipPage";
import styles from "./ShipPage.module.css";

/** S09 남의 우주선 (/ship/:profileId) */
export function OtherShip() {
	const { profileId = "" } = useParams();
	const navigate = useNavigate();
	const { state } = useLocation();
	const arrival = state as {
		fromUniverse?: boolean;
		arrivedByFlight?: boolean;
		fromExplore?: boolean;
		preparedVisitId?: number;
	} | null;
	const fromUniverse =
		useNavigationType() === "PUSH" && arrival?.fromUniverse === true;
	const preparedId = fromUniverse ? arrival?.preparedVisitId : undefined;
	const {
		data: profile,
		error: profileError,
		loading,
	} = useRepositoryData(
		`profile:${profileId}`,
		() =>
			preparedShipVisit(profileId, preparedId)?.profile.catch(() =>
				repo.getProfile(profileId),
			) ?? repo.getProfile(profileId),
	);
	const { data: stars, error: starsError } = useRepositoryData(
		`stars:${profileId}`,
		() =>
			preparedShipVisit(profileId, preparedId)?.stars.catch(() =>
				repo.listStars(profileId),
			) ?? repo.listStars(profileId),
	);
	const { data: me } = useRepositoryData("me", () => repo.getMyProfile());
	const showPublicIdentity = Boolean(profile && me?.id !== profile.id);
	const { data: identity } = useRepositoryData(
		`ship-public-identity:${showPublicIdentity ? profileId : ""}`,
		async () =>
			showPublicIdentity
				? ((await repo.getPublicIdentities([profileId])).get(profileId) ?? null)
				: null,
	);

	if (profileError !== undefined) {
		return (
			<p className="screen-message" role="alert">
				우주선을 불러오지 못했어요.
			</p>
		);
	}
	if (loading && profile === undefined) {
		return (
			<p className="screen-message" role="status">
				불러오는 중…
			</p>
		);
	}
	if (!profile) {
		return (
			<section className="scaffold-screen">
				<h1>우주선을 찾을 수 없어요</h1>
				<p>
					<Link to="/universe">우주로 돌아가기</Link>
				</p>
			</section>
		);
	}
	return (
		<ShipPage
			key={profile.id}
			profile={{
				...profile,
				identity: me?.id === profile.id ? me.identity : (identity ?? null),
			}}
			myProfileId={me?.id ?? ""}
			stars={stars}
			starsError={starsError}
			profileAction={
				me && me.id !== profile.id ? (
					profile.isExample ? (
						<p className={styles.profileNote}>
							예시 우주선에는 친구 신청을 보낼 수 없어요.
						</p>
					) : (
						<FriendRequest
							key={me.id}
							viewerId={me.id}
							profileId={profile.id}
						/>
					)
				) : undefined
			}
			focusHeadingOnMount={fromUniverse || arrival?.fromExplore === true}
			animateArrival={fromUniverse && arrival?.arrivedByFlight === true}
			onBack={() => {
				// 앱 안에서 왔으면 그 화면으로, 링크로 바로 들어왔으면 우주로
				const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
				if (idx > 0) navigate(-1);
				else navigate("/universe");
			}}
		/>
	);
}
