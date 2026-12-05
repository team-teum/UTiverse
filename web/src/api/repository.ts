import { createSandboxRepository } from "./sandboxRepository";
import { createSupabaseRepository } from "./supabaseRepository";

export const usesSupabase = import.meta.env.USES_SUPABASE;

/** 앱에서 공유할 저장소 인스턴스를 한 곳에서 만든다. */
export const repo = usesSupabase
	? createSupabaseRepository()
	: createSandboxRepository();
