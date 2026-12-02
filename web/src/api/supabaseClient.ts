import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database as GeneratedDatabase } from "./database.types";

// Function arguments have no nullability metadata. Exactly one report target is null.
type PublicSchema = GeneratedDatabase["public"];
type ReportRpc = PublicSchema["Functions"]["submit_report"];
type ReportArgs = ReportRpc["Args"];
export type Database = Omit<GeneratedDatabase, "public"> & {
	public: Omit<PublicSchema, "Functions"> & {
		Functions: Omit<PublicSchema["Functions"], "submit_report"> & {
			submit_report: Omit<ReportRpc, "Args"> & {
				Args: Omit<ReportArgs, "target_star" | "target_comment"> &
					(
						| { target_star: ReportArgs["target_star"]; target_comment: null }
						| {
								target_star: null;
								target_comment: ReportArgs["target_comment"];
						  }
					);
			};
		};
	};
};

const hosted = import.meta.env.HOSTED_SUPABASE;
const origin = hosted
	? import.meta.env.VITE_SUPABASE_URL
	: "http://127.0.0.1:54321";
let pendingClient: Promise<SupabaseClient<Database>> | undefined;

export function getPreviewClient() {
	const key = hosted
		? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
		: import.meta.env.VITE_SUPABASE_LOCAL_PUBLISHABLE_KEY;
	if (!key?.startsWith("sb_publishable_")) {
		throw new Error("로컬 Supabase 공개 키와 설정을 확인해 주세요.");
	}
	pendingClient ??= import("@supabase/supabase-js").then(({ createClient }) =>
		createClient<Database>(origin, key, {
			auth: {
				storageKey: hosted
					? `utiverse-${new URL(origin).hostname}`
					: "utiverse-local-account-preview",
				detectSessionInUrl: false,
			},
		}),
	);
	return pendingClient;
}

type Credentials = { email: string; password: string };

export async function signUpPreview({
	email,
	password,
	nickname,
}: Credentials & { nickname: string }) {
	const client = await getPreviewClient();
	const { data, error } = await client.auth.signUp({
		email: email.trim(),
		password,
		options: { data: { nickname: nickname.trim() } },
	});
	if (error)
		throw new Error("가입하지 못했어요. 입력을 확인하거나 로그인해 주세요.");
	if (!data.session) throw new Error("이메일 확인을 마친 뒤 로그인해 주세요.");
}

export async function signInPreview({ email, password }: Credentials) {
	const client = await getPreviewClient();
	const { error } = await client.auth.signInWithPassword({
		email: email.trim(),
		password,
	});
	if (error?.code === "invalid_credentials")
		throw new Error("이메일 또는 비밀번호가 맞지 않아요.");
	if (error?.code === "email_not_confirmed")
		throw new Error("이메일 확인을 마친 뒤 로그인해 주세요.");
	if (error)
		throw new Error("로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
}

export async function signOutPreview() {
	const client = await getPreviewClient();
	const { error } = await client.auth.signOut({ scope: "local" });
	if (error) throw new Error("로그아웃하지 못했어요. 다시 시도해 주세요.");
}

export function watchPreviewUser(
	onUser: (userId: string | null) => void,
	onError: () => void,
) {
	// The app owns one client and observer for the lifetime of the page.
	void (async () => {
		try {
			const client = await getPreviewClient();
			// Do not call the SDK from its synchronous auth event callback.
			client.auth.onAuthStateChange((_event, session) => {
				onUser(session?.user.id ?? null);
			});
		} catch {
			onError();
		}
	})();
}
