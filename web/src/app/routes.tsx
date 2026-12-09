import {
	createBrowserRouter,
	createRoutesFromElements,
	Navigate,
	Route,
} from "react-router";
import { Bookmarks } from "../features/calendar/Bookmarks";
import { Calendar } from "../features/calendar/Calendar";
import { EventDetail } from "../features/calendar/EventDetail";
import { EventSubmit } from "../features/calendar/EventSubmit";
import { Explore } from "../features/explore/Explore";
import { Friends } from "../features/friends/Friends";
import { Notifications } from "../features/notifications/Notifications";
import { Title } from "../features/onboarding/Title";
import { Tutorial } from "../features/onboarding/Tutorial";
import { Settings } from "../features/settings/Settings";
import { MyShip } from "../features/ship/MyShip";
import { OtherShip } from "../features/ship/OtherShip";
import { Universe } from "../features/universe/Universe";
import { AppFrame } from "./AppFrame";

// 관리자 화면(/admin)은 PC용이라 앱 프레임 밖에 그리고, 앱 사용자는 받지 않게 따로 나눠 싣는다.
// 데이터 라우터를 쓰는 이유: 쓰던 글이 있을 때 뒤로가기·이동을 확인하는 useBlocker가 필요하다.
export const router = createBrowserRouter(
	createRoutesFromElements(
		<>
			<Route element={<AppFrame />}>
				<Route index element={<Title />} />
				<Route path="tutorial" element={<Tutorial />} />
				<Route path="universe" element={<Universe />} />
				<Route path="explore" element={<Explore />} />
				<Route path="calendar" element={<Calendar />} />
				<Route path="calendar/new" element={<EventSubmit />} />
				<Route path="calendar/:eventId" element={<EventDetail />} />
				<Route path="bookmarks" element={<Bookmarks />} />
				<Route path="notifications" element={<Notifications />} />
				<Route path="settings" element={<Settings />} />
				<Route path="me/friends" element={<Friends />} />
				<Route path="me/*" element={<MyShip />} />
				<Route path="ship/:profileId" element={<OtherShip />} />
				<Route path="*" element={<Navigate to="/universe" replace />} />
			</Route>
			<Route
				path="admin"
				lazy={() =>
					import("../features/admin/Admin").then(({ Admin }) => ({
						Component: Admin,
					}))
				}
			/>
		</>,
	),
);
