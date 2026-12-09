export type Json =
	| string
	| number
	| boolean
	| null
	| { [key: string]: Json | undefined }
	| Json[];

export type Database = {
	public: {
		Tables: {
			comment_notifications: {
				Row: {
					comment_id: string;
					created_at: string;
					is_read: boolean;
					kind: string;
					recipient_id: string;
					star_id: string;
				};
				ComputedFields: never;
				Insert: {
					comment_id: string;
					created_at: string;
					is_read?: boolean;
					kind: string;
					recipient_id: string;
					star_id: string;
				};
				Update: {
					comment_id?: string;
					created_at?: string;
					is_read?: boolean;
					kind?: string;
					recipient_id?: string;
					star_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "comment_notifications_recipient_id_fkey";
						columns: ["recipient_id"];
						isOneToOne: false;
						referencedRelation: "globe_profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "comment_notifications_recipient_id_fkey";
						columns: ["recipient_id"];
						isOneToOne: false;
						referencedRelation: "profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "comment_notifications_star_id_comment_id_fkey";
						columns: ["star_id", "comment_id"];
						isOneToOne: false;
						referencedRelation: "comments";
						referencedColumns: ["star_id", "id"];
					},
				];
			};
			comments: {
				Row: {
					body: string;
					created_at: string;
					edited_at: string | null;
					held: boolean;
					held_category: string | null;
					id: string;
					parent_id: string | null;
					profile_id: string;
					star_id: string;
				};
				ComputedFields: never;
				Insert: {
					body: string;
					created_at?: string;
					edited_at?: string | null;
					held?: boolean;
					held_category?: string | null;
					id?: string;
					parent_id?: string | null;
					profile_id: string;
					star_id: string;
				};
				Update: {
					body?: string;
					created_at?: string;
					edited_at?: string | null;
					held?: boolean;
					held_category?: string | null;
					id?: string;
					parent_id?: string | null;
					profile_id?: string;
					star_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "comments_profile_id_fkey";
						columns: ["profile_id"];
						isOneToOne: false;
						referencedRelation: "globe_profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "comments_profile_id_fkey";
						columns: ["profile_id"];
						isOneToOne: false;
						referencedRelation: "profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "comments_star_id_fkey";
						columns: ["star_id"];
						isOneToOne: false;
						referencedRelation: "globe_profiles";
						referencedColumns: ["star_id"];
					},
					{
						foreignKeyName: "comments_star_id_fkey";
						columns: ["star_id"];
						isOneToOne: false;
						referencedRelation: "stars";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "comments_star_id_parent_id_fkey";
						columns: ["star_id", "parent_id"];
						isOneToOne: false;
						referencedRelation: "comments";
						referencedColumns: ["star_id", "id"];
					},
				];
			};
			event_bookmarks: {
				Row: {
					event_id: string;
					profile_id: string;
				};
				ComputedFields: never;
				Insert: {
					event_id: string;
					profile_id: string;
				};
				Update: {
					event_id?: string;
					profile_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "event_bookmarks_event_id_fkey";
						columns: ["event_id"];
						isOneToOne: false;
						referencedRelation: "events";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "event_bookmarks_profile_id_fkey";
						columns: ["profile_id"];
						isOneToOne: false;
						referencedRelation: "globe_profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "event_bookmarks_profile_id_fkey";
						columns: ["profile_id"];
						isOneToOne: false;
						referencedRelation: "profiles";
						referencedColumns: ["id"];
					},
				];
			};
			events: {
				Row: {
					date: string;
					description: string;
					end_date: string | null;
					host: string;
					id: string;
					is_example: boolean;
					link: Json | null;
					place: string;
					tags: string[];
					time: string | null;
					title: string;
				};
				ComputedFields: never;
				Insert: {
					date: string;
					description: string;
					end_date?: string | null;
					host: string;
					id: string;
					is_example?: boolean;
					link?: Json | null;
					place: string;
					tags?: string[];
					time?: string | null;
					title: string;
				};
				Update: {
					date?: string;
					description?: string;
					end_date?: string | null;
					host?: string;
					id?: string;
					is_example?: boolean;
					link?: Json | null;
					place?: string;
					tags?: string[];
					time?: string | null;
					title?: string;
				};
				Relationships: [];
			};
			friendships: {
				Row: {
					accepted_at: string | null;
					recipient_id: string;
					requested_at: string;
					requester_id: string;
				};
				ComputedFields: never;
				Insert: {
					accepted_at?: string | null;
					recipient_id: string;
					requested_at?: string;
					requester_id: string;
				};
				Update: {
					accepted_at?: string | null;
					recipient_id?: string;
					requested_at?: string;
					requester_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "friendships_recipient_id_fkey";
						columns: ["recipient_id"];
						isOneToOne: false;
						referencedRelation: "globe_profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "friendships_recipient_id_fkey";
						columns: ["recipient_id"];
						isOneToOne: false;
						referencedRelation: "profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "friendships_requester_id_fkey";
						columns: ["requester_id"];
						isOneToOne: false;
						referencedRelation: "globe_profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "friendships_requester_id_fkey";
						columns: ["requester_id"];
						isOneToOne: false;
						referencedRelation: "profiles";
						referencedColumns: ["id"];
					},
				];
			};
			profiles: {
				Row: {
					demo_batch: string | null;
					id: string;
					is_example: boolean | null;
					look: NonNullable<Json>;
					nickname: string;
					tagline: string;
					user_id: string | null;
				};
				ComputedFields: never;
				Insert: {
					demo_batch?: string | null;
					id?: string;
					is_example?: never;
					look?: NonNullable<Json>;
					nickname: string;
					tagline?: string;
					user_id?: string | null;
				};
				Update: {
					demo_batch?: string | null;
					id?: string;
					is_example?: never;
					look?: NonNullable<Json>;
					nickname?: string;
					tagline?: string;
					user_id?: string | null;
				};
				Relationships: [];
			};
			reactions: {
				Row: {
					kind: string;
					profile_id: string;
					star_id: string;
				};
				ComputedFields: never;
				Insert: {
					kind: string;
					profile_id: string;
					star_id: string;
				};
				Update: {
					kind?: string;
					profile_id?: string;
					star_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "reactions_profile_id_fkey";
						columns: ["profile_id"];
						isOneToOne: false;
						referencedRelation: "globe_profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "reactions_profile_id_fkey";
						columns: ["profile_id"];
						isOneToOne: false;
						referencedRelation: "profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "reactions_star_id_fkey";
						columns: ["star_id"];
						isOneToOne: false;
						referencedRelation: "globe_profiles";
						referencedColumns: ["star_id"];
					},
					{
						foreignKeyName: "reactions_star_id_fkey";
						columns: ["star_id"];
						isOneToOne: false;
						referencedRelation: "stars";
						referencedColumns: ["id"];
					},
				];
			};
			reports: {
				Row: {
					comment_id: string | null;
					created_at: string;
					details: string | null;
					id: string;
					reason: string;
					reported_body: string | null;
					reporter_id: string;
					star_id: string | null;
					status: string;
				};
				ComputedFields: never;
				Insert: {
					comment_id?: string | null;
					created_at?: string;
					details?: string | null;
					id?: string;
					reason: string;
					reported_body?: string | null;
					reporter_id: string;
					star_id?: string | null;
					status?: string;
				};
				Update: {
					comment_id?: string | null;
					created_at?: string;
					details?: string | null;
					id?: string;
					reason?: string;
					reported_body?: string | null;
					reporter_id?: string;
					star_id?: string | null;
					status?: string;
				};
				Relationships: [
					{
						foreignKeyName: "reports_comment_id_fkey";
						columns: ["comment_id"];
						isOneToOne: false;
						referencedRelation: "comments";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "reports_reporter_id_fkey";
						columns: ["reporter_id"];
						isOneToOne: false;
						referencedRelation: "globe_profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "reports_reporter_id_fkey";
						columns: ["reporter_id"];
						isOneToOne: false;
						referencedRelation: "profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "reports_star_id_fkey";
						columns: ["star_id"];
						isOneToOne: false;
						referencedRelation: "globe_profiles";
						referencedColumns: ["star_id"];
					},
					{
						foreignKeyName: "reports_star_id_fkey";
						columns: ["star_id"];
						isOneToOne: false;
						referencedRelation: "stars";
						referencedColumns: ["id"];
					},
				];
			};
			stars: {
				Row: {
					body: string;
					created_at: string;
					edited_at: string | null;
					held: boolean;
					held_category: string | null;
					id: string;
					photo_description: string | null;
					photo_height: number | null;
					photo_path: string | null;
					photo_width: number | null;
					profile_id: string;
					view_count: number;
				};
				ComputedFields: never;
				Insert: {
					body: string;
					created_at?: string;
					edited_at?: string | null;
					held?: boolean;
					held_category?: string | null;
					id?: string;
					photo_description?: string | null;
					photo_height?: number | null;
					photo_path?: string | null;
					photo_width?: number | null;
					profile_id: string;
					view_count?: number;
				};
				Update: {
					body?: string;
					created_at?: string;
					edited_at?: string | null;
					held?: boolean;
					held_category?: string | null;
					id?: string;
					photo_description?: string | null;
					photo_height?: number | null;
					photo_path?: string | null;
					photo_width?: number | null;
					profile_id?: string;
					view_count?: number;
				};
				Relationships: [
					{
						foreignKeyName: "stars_profile_id_fkey";
						columns: ["profile_id"];
						isOneToOne: false;
						referencedRelation: "globe_profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "stars_profile_id_fkey";
						columns: ["profile_id"];
						isOneToOne: false;
						referencedRelation: "profiles";
						referencedColumns: ["id"];
					},
				];
			};
		};
		Views: {
			globe_profiles: {
				Row: {
					id: string;
					nickname: string;
					star_id: string | null;
					star_preview: string | null;
				};
				ComputedFields: never;
				Relationships: [];
			};
		};
		Functions: {
			admin_event_candidates: {
				Args: Record<PropertyKey, never>;
				Returns: {
					created_at: string;
					date: string;
					description: string;
					end_date: string;
					host: string;
					id: string;
					organizer_url: string;
					place: string;
					source: string;
					source_url: string;
					thumbnail_webp: string;
					time: string;
					title: string;
				}[];
			};
			admin_held_posts: {
				Args: Record<PropertyKey, never>;
				Returns: {
					author_id: string;
					author_nickname: string;
					author_removed_count: number;
					body: string;
					category: string;
					comment_id: string;
					created_at: string;
					star_id: string;
				}[];
			};
			admin_open_reports: {
				Args: Record<PropertyKey, never>;
				Returns: {
					author_id: string;
					author_nickname: string;
					author_removed_count: number;
					body: string;
					comment_id: string;
					details: string[];
					last_reported_at: string;
					reasons: string[];
					report_count: number;
					star_id: string;
				}[];
			};
			admin_publish_candidate: {
				Args: {
					candidate_id: string;
					new_date: string;
					new_end_date?: string;
					new_host: string;
					new_place: string;
					new_time?: string;
					new_title: string;
					new_url?: string;
				};
				Returns: string;
			};
			admin_remove_event: { Args: { target_id: string }; Returns: undefined };
			admin_resolve_held: {
				Args: {
					publish: boolean;
					target_comment?: string;
					target_star?: string;
				};
				Returns: undefined;
			};
			admin_resolve_reports: {
				Args: {
					remove: boolean;
					target_comment?: string;
					target_star?: string;
				};
				Returns: undefined;
			};
			admin_restore_event: { Args: { target_id: string }; Returns: undefined };
			admin_save_event: {
				Args: {
					new_date: string;
					new_end_date?: string;
					new_host: string;
					new_place: string;
					new_time?: string;
					new_title: string;
					new_url?: string;
					target_id?: string;
				};
				Returns: string;
			};
			admin_set_candidate_dismissed: {
				Args: { candidate_id: string; dismissed: boolean };
				Returns: undefined;
			};
			am_i_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
			change_friendship: {
				Args: { action: string; other_id: string };
				Returns: undefined;
			};
			claim_comment_push: {
				Args: Record<PropertyKey, never>;
				Returns: {
					auth_secret: string;
					endpoint: string;
					p256dh: string;
					session_id: string;
				}[];
			};
			comment_push_settings: {
				Args: {
					action: string;
					auth_key?: string;
					public_key?: string;
					push_endpoint?: string;
				};
				Returns: boolean;
			};
			complete_my_tutorial: {
				Args: Record<PropertyKey, never>;
				Returns: undefined;
			};
			complete_star_photo_removals: {
				Args: { paths: string[] };
				Returns: undefined;
			};
			delete_my_location: {
				Args: Record<PropertyKey, never>;
				Returns: undefined;
			};
			delete_own_comment: { Args: { target_id: string }; Returns: undefined };
			my_friendships: {
				Args: Record<PropertyKey, never>;
				Returns: {
					nickname: string;
					profile_id: string;
					state: string;
				}[];
			};
			my_globe_links: { Args: Record<PropertyKey, never>; Returns: string[] };
			my_identity: {
				Args: Record<PropertyKey, never>;
				Returns: {
					ids: string[];
					other: string;
					visible: boolean;
				}[];
			};
			my_location: {
				Args: Record<PropertyKey, never>;
				Returns: {
					sido: string;
					sigungu: string;
					visible: boolean;
				}[];
			};
			my_profile_id: { Args: Record<PropertyKey, never>; Returns: string };
			my_tutorial_done: { Args: Record<PropertyKey, never>; Returns: boolean };
			nearby_profiles: {
				Args: Record<PropertyKey, never>;
				Returns: {
					id: string;
					is_example: boolean;
					look: Json;
					nickname: string;
					tagline: string;
					tier: string;
				}[];
			};
			pending_star_photo_removals: {
				Args: Record<PropertyKey, never>;
				Returns: string[];
			};
			public_identities: {
				Args: { profile_ids: string[] };
				Returns: {
					ids: string[];
					other: string;
					profile_id: string;
				}[];
			};
			random_cards: {
				Args: { card_count: number };
				Returns: {
					id: string;
					is_example: boolean;
					latest_star: string;
					look: Json;
					nickname: string;
					tagline: string;
				}[];
			};
			record_star_view: {
				Args: { session_id: string; target_id: string; visit_id: string };
				Returns: number;
			};
			remove_expired_comment_push: {
				Args: { login_id: string; old_endpoint: string };
				Returns: undefined;
			};
			reserve_moderation_request: {
				Args: Record<PropertyKey, never>;
				Returns: number;
			};
			save_my_identity: {
				Args: {
					identity_ids: string[];
					identity_other: string;
					show_identity: boolean;
				};
				Returns: undefined;
			};
			save_my_location: {
				Args: {
					region_sido: string;
					region_sigungu: string;
					share_location: boolean;
				};
				Returns: undefined;
			};
			share_my_location: {
				Args: { share_location: boolean };
				Returns: undefined;
			};
			similar_profiles: {
				Args: Record<PropertyKey, never>;
				Returns: {
					all_match: boolean;
					id: string;
					ids: string[];
					is_example: boolean;
					look: Json;
					nickname: string;
					other: string;
					shared: string[];
					tagline: string;
				}[];
			};
			star_reaction_summary: {
				Args: { target_id: string };
				Returns: {
					kind: string;
					mine: boolean;
					total: number;
				}[];
			};
			submit_event: {
				Args: {
					new_date: string;
					new_end_date?: string;
					new_host: string;
					new_place: string;
					new_time?: string;
					new_title: string;
					new_url?: string;
				};
				Returns: undefined;
			};
			submit_report: {
				Args: {
					report_details?: string;
					report_reason: string;
					target_comment: string;
					target_star: string;
				};
				Returns: undefined;
			};
			toggle_my_bookmark: { Args: { target_id: string }; Returns: undefined };
			toggle_own_reaction: {
				Args: { reaction_kind: string; target_id: string };
				Returns: undefined;
			};
			update_own_comment: {
				Args: { new_body: string; target_id: string };
				Returns: {
					body: string;
					edited_at: string;
				}[];
			};
			update_own_star: {
				Args: { new_body: string; target_id: string };
				Returns: {
					body: string;
					edited_at: string;
				}[];
			};
		};
		Enums: {
			[_ in never]: never;
		};
		CompositeTypes: {
			[_ in never]: never;
		};
	};
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
	keyof Database,
	"public"
>];

export type Tables<
	DefaultSchemaTableNameOrOptions extends
		| keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
		| { schema: keyof DatabaseWithoutInternals },
	TableName extends DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
				DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
		: never = never,
> = DefaultSchemaTableNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals;
}
	? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
			DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
			Row: infer R;
		}
		? R
		: never
	: DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
				DefaultSchema["Views"])
		? (DefaultSchema["Tables"] &
				DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
				Row: infer R;
			}
			? R
			: never
		: never;

export type TablesInsert<
	DefaultSchemaTableNameOrOptions extends
		| keyof DefaultSchema["Tables"]
		| { schema: keyof DatabaseWithoutInternals },
	TableName extends DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
		: never = never,
> = DefaultSchemaTableNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals;
}
	? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
			Insert: infer I;
		}
		? I
		: never
	: DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
		? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
				Insert: infer I;
			}
			? I
			: never
		: never;

export type TablesUpdate<
	DefaultSchemaTableNameOrOptions extends
		| keyof DefaultSchema["Tables"]
		| { schema: keyof DatabaseWithoutInternals },
	TableName extends DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
		: never = never,
> = DefaultSchemaTableNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals;
}
	? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
			Update: infer U;
		}
		? U
		: never
	: DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
		? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
				Update: infer U;
			}
			? U
			: never
		: never;

export type Enums<
	DefaultSchemaEnumNameOrOptions extends
		| keyof DefaultSchema["Enums"]
		| { schema: keyof DatabaseWithoutInternals },
	EnumName extends DefaultSchemaEnumNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
		: never = never,
> = DefaultSchemaEnumNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals;
}
	? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
	: DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
		? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
		: never;

export type CompositeTypes<
	PublicCompositeTypeNameOrOptions extends
		| keyof DefaultSchema["CompositeTypes"]
		| { schema: keyof DatabaseWithoutInternals },
	CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
		: never = never,
> = PublicCompositeTypeNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals;
}
	? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
	: PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
		? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
		: never;

export const Constants = {
	public: {
		Enums: {},
	},
} as const;
