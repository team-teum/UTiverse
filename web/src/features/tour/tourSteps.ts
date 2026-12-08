// 튜토리얼 v3: 인트로 1장 뒤 홈과 예시 우주선 「루미」에서 말풍선 두 개로 끝난다.
// 나머지 화면 설명은 각 화면의 ? 도움말(HelpButton)이 맡는다.
// 이 파일은 순서와 진행 규칙만 담는다. 화면 표시는 TourGuide, 상태 보관은 tourStore.

/** 예시 우주선 「루미」. 샌드박스와 Supabase 예시 데이터가 같은 ID를 쓴다. */
export const LUMI_ID = "00000000-0000-4000-8000-000000010000";

/** 안내가 뜨는 화면. 각 화면이 useTourScreen으로 알린다. */
export type TourScreen = "universe" | "lumiShip";

export interface TourStep {
	id: string;
	/** 이 말풍선이 보일 수 있는 화면 */
	screen: TourScreen;
	text: string;
	/** 가리킬 요소 후보(CSS 선택자). 앞에서부터 처음 보이는 것을 가리킨다. 없으면 지시봉 없이 말풍선만 */
	target?: readonly string[];
	/** 분홍 별(글)·파란 별(댓글) 설명을 함께 보인다 */
	starLegend?: boolean;
	/** 「1 / 3」처럼 인트로부터 센 진행 표시 */
	progress?: string;
	/**
	 * 말풍선의 주 버튼. visit: 루미네 우주선으로 이동(도착하면 다음 단계),
	 * finish: 튜토리얼을 끝낸다.
	 */
	action: "visit" | "finish";
}

const lumiLabel = `[data-profile-id="${LUMI_ID}"]`;
/** 별자리의 글 별(분홍). 댓글 가지 별은 data-comment-id가 있다 */
const pinkStar =
	'[data-tour="constellation"] button[data-star-id]:not([data-comment-id])';

const PEOPLE =
	"반짝이는 별 하나하나가 다 유T버스에 사는 사람들이야! 드래그해서 우주를 돌려 보고, 이름을 누르면 그 사람 우주선에 놀러 갈 수 있어.";

export const TOUR_STEPS: readonly TourStep[] = [
	{
		id: "people",
		screen: "universe",
		target: [lumiLabel],
		text: PEOPLE,
		progress: "2 / 3",
		action: "visit",
	},
	{
		id: "stars",
		screen: "lumiShip",
		target: [pinkStar, '[data-tour="constellation"]'],
		text: "여긴 루미의 우주선이야!",
		starLegend: true,
		progress: "3 / 3",
		action: "finish",
	},
	// 예시 우주선이 없을 때 홈에서 끝낸다.
	{
		id: "peopleOnly",
		screen: "universe",
		text: PEOPLE,
		action: "finish",
	},
];

/** null이면 안내가 꺼져 있다(끝냈거나 시작하지 않음). */
export type TourState = { index: number } | null;

const indexOf = (id: string) => TOUR_STEPS.findIndex((step) => step.id === id);

export const TOUR_START: TourState = { index: 0 };

/** 루미네 우주선에 들어오면(이름을 직접 눌러도) 별 설명으로 넘어간다. */
export function enterScreen(
	state: TourState,
	screen: TourScreen | null,
): TourState {
	if (state && TOUR_STEPS[state.index].id === "people" && screen === "lumiShip")
		return { index: indexOf("stars") };
	return state;
}

/** 예시 우주선을 배포하지 않은 경우에는 홈 안내만 보이고 끝낸다. */
export function skipLumiChapter(state: TourState): TourState {
	if (!state || TOUR_STEPS[state.index].id !== "people") return state;
	return { index: indexOf("peopleOnly") };
}
