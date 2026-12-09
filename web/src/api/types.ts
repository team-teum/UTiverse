import type { Identity, IdentityId } from "../lib/identity";
import type { PreparedStarPhoto } from "../lib/starPhoto";
import type { Look } from "../pixel/look";

export const STAR_MAX_CHARS = 500;
export const COMMENT_MAX_CHARS = 200;

export const REACTION_TYPES = [
	"empathy",
	"cheer",
	"metoo",
	"hug",
	"sparkle",
] as const;
export type ReactionType = (typeof REACTION_TYPES)[number];

export interface GlobeLinks {
	viewerId: string | null;
	/** Other authors whose posts the viewer has commented on; empty for guests. */
	linkedIds: string[];
}

export interface GlobeSky extends GlobeLinks {
	/** Same ID-ordered roster for every viewer. */
	profiles: (Pick<Profile, "id" | "nickname"> & {
		latestStar: (Pick<Star, "id"> & { preview: string }) | null;
	})[];
}

export interface Profile {
	id: string;
	nickname: string;
	tagline: string;
	/** 팀이 준비한 예시 우주선이면 true. 시작 화면의 테스트용 집계에 사용한다. */
	isExample: boolean;
	/** 캐릭터·우주선 꾸미기 상태 (코드로 그리는 픽셀 아트의 재료) */
	look: Look;
	/** 정체성 태그. 다른 사람 프로필에는 본인이 보이기를 켠 경우에만 있다 */
	identity: Identity | null;
}

export interface StarSummary {
	id: string;
	profileId: string;
	body: string;
	createdAt: string;
	editedAt: string | null;
}

export interface Star extends StarSummary {
	/** 기존 사진에는 크기 정보가 없을 수 있다. */
	photo: {
		url: string;
		width: number | null;
		height: number | null;
		description: string | null;
	} | null;
}

/** The fields affected by a body edit; all other content metadata is unchanged. */
export type BodyEdit = Pick<Star, "body" | "editedAt">;

/** Feed pages exclude the cursor, and are always returned newest-first. */
export const STAR_FEED_PAGE_SIZE = 8;
export type StarFeedCursor = Pick<Star, "id" | "createdAt">;
export type StarFeedDirection = "newer" | "older";

export interface StarFeedItem extends Star {
	/** Includes replies. */
	commentCount: number;
	viewCount: number;
}

export interface StarFeedPage {
	stars: StarFeedItem[];
	hasMore: boolean;
}

export interface Comment {
	id: string;
	starId: string;
	/** 대댓글이면 부모 댓글 ID */
	parentId: string | null;
	author: Pick<Profile, "id" | "nickname">;
	body: string;
	createdAt: string;
	editedAt: string | null;
}

export interface CommentNotification {
	commentId: string;
	starId: string;
	starOwnerId: string;
	kind: "comment" | "reply";
	createdAt: string;
	isRead: boolean;
}

export interface ReactionSummary {
	counts: Record<ReactionType, number>;
	mine: ReactionType[];
}

/** 내 위치: 시·도와 시·군·구 이름만 (주소·좌표 없음) */
export interface MyLocation {
	sido: string;
	sigungu: string;
	/** 다른 사람의 주변 별 찾기에 표시할지 여부 (기본 꺼짐) */
	visible: boolean;
}

/** 거리 단계. 다른 사람의 지역명·거리·방향은 화면에 오지 않는다 */
export type DistanceTier = "sigungu" | "sido" | "nation";

export interface NearbyShip {
	profile: Profile;
	tier: DistanceTier;
}

/** 닮은 별 찾기: 내 정체성과 겹치는 우주선 */
export interface SimilarShip {
	profile: Profile;
	/** 겹치는 내 정체성 (1개 이상) */
	shared: IdentityId[];
	/** 내 정체성이 모두 겹치면 true (안쪽 궤도) */
	all: boolean;
}

export interface ExploreCard {
	profile: Profile;
	/** 가장 최근 별 한 줄 (없으면 null) */
	latestStar: string | null;
}

export const REPORT_REASONS = [
	"괴롭힘·혐오",
	"성적 괴롭힘·그루밍",
	"개인정보 노출",
	"위협·폭력 조장",
	"스팸",
	"기타",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export interface ReportInput {
	reason: ReportReason;
	details: string | null;
}
export type ReportTarget =
	| { kind: "star"; id: string }
	| { kind: "comment"; id: string };

export interface CommunityEvent {
	id: string;
	title: string;
	/** YYYY-MM-DD (한국 시간) */
	date: string;
	/** 여러 날 행사의 마지막 날 */
	endDate?: string;
	/** "오후 2시" 같은 표시용 시간. 종일이면 없음 */
	time?: string;
	place: string;
	host: string;
	description: string;
	tags: string[];
	/** A reviewed announcement with an organizer URL uses the compact linked layout. */
	link?: { label: string; url: string; organizerUrl?: string };
	/** Publisher-generated image data; never an external URL. */
	thumbnailUrl?: `data:image/webp;base64,${string}`;
	/** 실제 일정이 확인되지 않은 행사 → '예시' 배지 */
	isExample: boolean;
}

/** 참가자가 알리는 행사. 관리자가 확인한 뒤에 캘린더에 올라간다. */
export interface EventSubmission {
	title: string;
	/** YYYY-MM-DD (한국 시간) */
	date: string;
	time: string | null;
	place: string;
	host: string;
	/** http(s) 안내 링크 */
	url: string | null;
}

/** 샌드박스 계정: 메모리에만 있고 새로고침하면 사라진다. 실제 DB 모드는 Supabase Auth */
export interface Session {
	email: string;
}

/**
 * 반환값은 독립된 스냅샷이다. 중첩된 값까지 저장소와 참조를 공유하지 않는다.
 * 쓰기가 거절되면 저장소 상태는 그대로이며 변경 알림도 보내지 않는다.
 * 실패는 Promise 거절로 알린다. 오류 문구는 분기 조건으로 쓰지 않는다.
 */
export type FriendState = "incoming" | "outgoing" | "friend";
export type FriendAction =
	| "request"
	| "accept"
	| "decline"
	| "cancel"
	| "remove";

export interface Friendship {
	profileId: string;
	nickname: string;
	state: FriendState;
}

export interface Repository {
	listFriendships(): Promise<Friendship[]>;
	changeFriendship(profileId: string, action: FriendAction): Promise<void>;
	getMyProfile(): Promise<Profile | null>;
	/** 기본 프로필만 읽는다. 정체성은 별도 조회하며 없는 프로필은 null이다. */
	getProfile(profileId: string): Promise<Profile | null>;
	/** 나를 뺀 우주선 목록. 우주의 점 하나가 프로필 하나에 대응한다. */
	countExampleProfiles(): Promise<number>;
	listNearbyPreviewProfiles(): Promise<Profile[]>;
	getGlobeSky(): Promise<GlobeSky>;
	/** 오래된 순 */
	listStars(profileId: string): Promise<StarSummary[]>;
	listStarFeedPage(
		profileId: string,
		cursor: StarFeedCursor,
		direction: StarFeedDirection,
	): Promise<StarFeedPage>;
	/** 없는 별은 null */
	getStar(starId: string): Promise<StarFeedItem | null>;
	/** Returns the total, including when a duplicate or rapid reopen is ignored. */
	recordStarView(
		starId: string,
		visitId: string,
		sessionId: string,
	): Promise<number>;
	/**
	 * 앞뒤 공백을 빼고 1~500자(코드 포인트)가 아니면 거절한다.
	 * photo는 prepareStarPhoto로 다시 인코딩한 사진. 별 저장에 실패하면 올린 사진도 지운다.
	 */
	createStar(
		body: string,
		photo?: PreparedStarPhoto & { description: string },
	): Promise<Star>;
	updateStar(starId: string, body: string): Promise<BodyEdit>;
	/** 없거나 내 별이 아니면 거절한다. 삭제하면 댓글과 반응도 함께 지운다. */
	deleteStar(starId: string): Promise<void>;
	/** 시간순 */
	listComments(starId: string): Promise<Comment[]>;
	/** 별이 없거나 부모 댓글이 같은 별에 없거나, 다듬은 본문이 1~200자가 아니면 거절한다. */
	createComment(
		starId: string,
		body: string,
		parentId?: string | null,
	): Promise<Comment>;
	updateComment(commentId: string, body: string): Promise<BodyEdit>;
	/** 현재 별자리 장에 있는 글들의 댓글·대댓글만, 오래된 순 */
	listConstellationComments(starIds: readonly string[]): Promise<Comment[]>;
	/** 없는 댓글은 무시하고, 남의 댓글 삭제는 거절한다. 답글은 지운 댓글의 부모 또는 별에 붙인다. */
	deleteComment(commentId: string): Promise<void>;
	/** Newest first, at most 50, scoped to the signed-in profile. */
	listCommentNotifications(): Promise<CommentNotification[]>;
	markCommentNotificationsRead(commentIds: string[]): Promise<void>;
	getReactions(starId: string): Promise<ReactionSummary>;
	toggleReaction(starId: string, type: ReactionType): Promise<void>;
	/** 튜토리얼을 끝까지 봤거나 건너뛰었는지 (샌드박스: 메모리, 새로고침하면 초기화) */
	isTutorialDone(): Promise<boolean>;
	completeTutorial(): Promise<void>;
	/** 대기 중인 MY 스와이프 안내가 있으면 true를 반환하고 대기 상태를 해제한다. */
	takeSwipeHint(): Promise<boolean>;
	requestSwipeHint(): Promise<void>;
	updateMyLook(patch: Partial<Look>, expectedId?: string): Promise<Profile>;
	getSession(): Promise<Session | null>;
	/** 계정 생성 이후의 프로필 저장 실패는 가입 실패와 구분한다. */
	signUp(input: {
		email: string;
		password: string;
		nickname: string;
		identity?: Identity;
	}): Promise<{ nicknameSaved: boolean; identitySaved: boolean }>;
	signIn(input: { email: string; password: string }): Promise<void>;
	signOut(): Promise<void>;
	/** 지정한 필드만 공백을 다듬어 저장한다. 닉네임은 1~12자, 소개는 40자 이하다. */
	updateMyProfile(
		patch: { nickname?: string; tagline?: string },
		expectedId?: string,
	): Promise<Profile>;
	/** 정체성을 통째로 바꾼다. 규칙(lib/identity cleanIdentity)에 맞지 않으면 거절한다. */
	updateMyIdentity(identity: Identity): Promise<Profile>;
	/**
	 * 닮은 별 찾기: 보이기를 켠 다른 우주선 중 내 정체성과 하나 이상 같은 것 전부(최대 60).
	 * 내 정체성은 숨겨 둬도 비교에 쓴다. 내 정체성이 없으면 빈 배열.
	 */
	exploreSimilar(): Promise<SimilarShip[]>;
	/** 탐색 기록에 보관하는 무작위 카드. 정체성은 포함하지 않는다. */
	exploreRandom(count: number): Promise<ExploreCard[]>;
	/** 현재 보이기로 한 정체성만. 숨긴 값은 본인 ID를 넘겨도 제외한다. */
	getPublicIdentities(profileIds: string[]): Promise<Map<string, Identity>>;
	getMyLocation(): Promise<MyLocation | null>;
	setMyLocation(location: MyLocation): Promise<void>;
	deleteMyLocation(): Promise<void>;
	setLocationVisibility(visible: boolean): Promise<void>;
	/** 위치를 공개한 우주선의 거리 단계만. 내 위치가 없으면 빈 배열 */
	exploreNearby(): Promise<NearbyShip[]>;
	/** 샌드박스는 실제로 접수하지 않는다 */
	report(target: ReportTarget, input: ReportInput): Promise<void>;
	/** 해당 월(YYYY-MM)의 행사, 날짜순 */
	listEvents(month: string): Promise<CommunityEvent[]>;
	getEvent(eventId: string): Promise<CommunityEvent | null>;
	listBookmarkedEvents(): Promise<CommunityEvent[]>;
	/** 없는 행사는 false */
	isBookmarked(eventId: string): Promise<boolean>;
	/** 없는 행사는 거절한다. */
	toggleBookmark(eventId: string): Promise<void>;
	/** 관리자 확인 목록으로 보낸다. 같은 안내 링크가 이미 있으면 조용히 넘어간다. */
	submitEvent(input: EventSubmission): Promise<void>;
	/** 화면 데이터 변경이 반영된 뒤 listener를 부른다. 반환값은 구독 해제 함수다. */
	subscribe(listener: () => void): () => void;
	/** 계정 전환 시 이전 계정의 조회 결과를 재사용하지 않는다. */
	readScope(): number;
}
