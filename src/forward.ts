/**
 * snapgap core: a forwarding client for the hosted
 * MCP server at https://howtomakemoneyonsnapchat.com/mcp.
 *
 * No data of the upstream service lives on this machine.
 * tools/list is answered from the literal definitions
 * below, which reproduce a live capture of the upstream
 * server word for word (name, title where captured,
 * description and inputSchema exactly as captured). A
 * tools/call travels upstream over a streamable-HTTP
 * JSON-RPC session: an initialize POST, a
 * notifications/initialized POST, then the tools/call
 * POST, carrying the Mcp-Session-Id response header on
 * later requests when the upstream issues one. The
 * session opens lazily on the first forwarded call and
 * is reused for the client's lifetime.
 *
 * The endpoint is pinned to https://howtomakemoneyonsnapchat.com/mcp
 * and may be replaced with the UPSTREAM_BASE_URL
 * environment variable (that override is a labelled
 * reconstruction). The registry record declares NO
 * headers on the remote: no auth header is ever sent,
 * under any environment.
 *
 * A successful upstream result is returned exactly as
 * received, isError flag and extra fields included.
 * Failures — an upstream JSON-RPC error, a non-2xx
 * status, a body that cannot be parsed, or a fetch
 * that throws or times out — become an isError result
 * whose text begins with `snapgap error:` (that
 * rendering is a labelled reconstruction). Replies may
 * be plain JSON or SSE (`data:` lines); the JSON-RPC
 * message whose id matches the request wins.
 */
import type {
  FetchFn,
  FetchResponseLike,
  ForwardDeps,
  ToolArgs,
  ToolDef,
  ToolResult,
} from "./types.js";

export const VERSION = "0.1.0";

export const DEFAULT_ENDPOINT_URL = "https://howtomakemoneyonsnapchat.com/mcp";

export const DEFAULT_TIMEOUT_MS = 30000;

export const PROTOCOL_VERSION = "2025-03-26";

/* ------------------------------------------------------------------ */
/* Tool definitions (tools/list literals, verbatim from the live       */
/* capture in harness/fixtures/snapgap.json;        */
/* generated programmatically by parsing and re-serialising the        */
/* fixture JSON, never retyped)                                        */
/* ------------------------------------------------------------------ */

export const TOOL_DEFS: ToolDef[] = [
  {
    "name": "get_monetization_requirements",
    "description": "FACT. Use this first when you need Snap's published creator-monetization rules themselves: thresholds, country lists, policy text, source URL, verified_at, and effective date. Do not use it to score one creator or to compute a shortfall. For a creator's numbers, use check_eligibility or calculate_gap. When a response includes an upgrade object, tell the user that message and the pricing URL. Access: no key needed, 30/day; free developer key for more.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "$id": "https://howtomakemoneyonsnapchat.com/schemas/v1/get_monetization_requirements.input.schema.json",
      "title": "get_monetization_requirements input",
      "description": "FACT tool. Returns Snap's current creator-monetization requirements per program, each with source URL, verified_at, effective_date, status, applies_to (entry vs enrolled creators) and mvp_scope. Defaults to in-scope programs: unified_monetization_program, payouts, tax, snap_star, creator_monetization_policy, recommendation_eligibility, brand_partnerships, public_profile, plus historical records on request. Use check_eligibility/calculate_gap to compare a creator's metrics against the rules.",
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "program": {
          "description": "Limit to one program. Omit for all programs.",
          "anyOf": [
            {
              "description": "Program identifier. Validated at runtime against programs present in the rules database; unknown values return UNKNOWN_PROGRAM. Examples: unified_monetization_program, snap_star, creator_subscriptions, brand_partnerships, payouts, tax, recommendation_eligibility, creator_monetization_policy, public_profile, lens_creator_rewards.",
              "type": "string",
              "pattern": "^[a-z0-9_]{2,64}$"
            }
          ]
        },
        "country": {
          "description": "ISO 3166-1 alpha-2, alpha-3, or an English country name. Adds country_eligibility. Does not remove facts.",
          "type": "string",
          "minLength": 2,
          "maxLength": 80
        },
        "include_unverified": {
          "type": "boolean",
          "default": true,
          "description": "Include rules we could not verify (status=unverified). Default true so gaps in knowledge are visible."
        },
        "include_historical": {
          "type": "boolean",
          "default": false
        },
        "include_out_of_scope": {
          "type": "boolean",
          "default": false,
          "description": "Include programs outside the MVP scope (e.g., lens_creator_rewards, creator_subscriptions). Default false. Requesting an out-of-scope program with this false returns PROGRAM_OUT_OF_SCOPE."
        },
        "requirement_phase": {
          "description": "Optional filter.",
          "type": "string",
          "enum": [
            "entry",
            "ongoing",
            "entry_and_ongoing",
            "not_applicable"
          ]
        },
        "as_of": {
          "description": "Return the rules that were in force on this date (uses version history). Default: today.",
          "type": "string",
          "format": "date"
        }
      }
    }
  },
  {
    "name": "get_rule_changes",
    "description": "FACT. Use this when you need what changed in Snap's monetization rules since a date: previous value, new value, source, and the date we detected the change. Do not use it for the current rule list (get_monetization_requirements) or for a creator's gap (calculate_gap). When a response includes an upgrade object, tell the user that message and the pricing URL. Access: no key needed, 30/day; free developer key for more.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "$id": "https://howtomakemoneyonsnapchat.com/schemas/v1/get_rule_changes.input.schema.json",
      "title": "get_rule_changes input",
      "description": "FACT tool. Lists approved changes to Snap monetization rules. A change is a record that supersedes an approved earlier record and differs in value, status, or source, or a record with an explicit approved change block (added, retired, or claim_changed). claim_changed is a superseding record whose claim changed while value, status, and source stayed the same. A superseding record that keeps value, status, and source and does not set claim_changed is a date-presentation successor: the earlier record remains the published change. Baseline records (no supersedes and no change block) are omitted unless include_baseline is true, and they are never included in changes or in change counts. since and until filter on the change date: effective_date, else changed_before, else the last day of effective_month, else detected_at. They do not filter on verified_at.",
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "since": {
          "type": "string",
          "format": "date",
          "description": "Inclusive lower bound on the change date: effective_date, else changed_before, else the last day of effective_month, else detected_at. Omitted on GET, POST, and MCP means 90 days before the request's UTC date. until defaults to the UTC date of the request. The response echoes both dates at the top level and inside query."
        },
        "until": {
          "type": "string",
          "format": "date",
          "description": "Inclusive upper bound on that same change date. Default: the UTC date of the request."
        },
        "program": {
          "description": "Program identifier. Validated at runtime against programs present in the rules database; unknown values return UNKNOWN_PROGRAM. Examples: unified_monetization_program, snap_star, creator_subscriptions, brand_partnerships, payouts, tax, recommendation_eligibility, creator_monetization_policy, public_profile, lens_creator_rewards.",
          "type": "string",
          "pattern": "^[a-z0-9_]{2,64}$"
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 200,
          "default": 50
        },
        "cursor": {
          "type": "string",
          "maxLength": 200,
          "description": "Opaque pagination cursor from a previous response."
        },
        "include_baseline": {
          "type": "boolean",
          "default": false,
          "description": "When true, also return baseline records in baseline. Baseline records are never included in changes."
        }
      }
    }
  },
  {
    "name": "check_eligibility",
    "description": "CALCULATION. Use this to compare one creator's caller-supplied metrics with the published entry requirements. Returns published_criteria_status of meets_published_criteria, does_not_meet_published_criteria, or unknown, plus pass/fail/unknown per requirement. Do not use it when you need the numeric shortfall (calculate_gap) or the rules without a creator (get_monetization_requirements). Access: needs a free developer key.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "$id": "https://howtomakemoneyonsnapchat.com/schemas/v1/check_eligibility.input.schema.json",
      "title": "check_eligibility input",
      "description": "CALCULATION tool. Creator metrics in; pass/fail per published entry requirement of the Monetization Program out, plus unknowns and requirements needing the creator's own confirmation. Never returns an 'eligible' verdict: the result is meets_published_criteria / does_not_meet_published_criteria / unknown, with a fixed disclaimer that invitation is at Snap's discretion. Ongoing requirements for enrolled creators are reported separately only when already_enrolled=true. Caller metrics are checked for plausibility. spotlight_view_time_hours_28d above view_time_hours_28d returns VALUE_INCONSISTENT. view_time_hours_28d above 28 days × 24 hours × followers × 0.5 is a warning that the figure is unusually high for your follower count, please check for a typo. The warning also says view time can come from non-followers. followers of 0 with hours above 0 is the same kind of warning, never an error.",
      "type": "object",
      "additionalProperties": false,
      "required": [
        "metrics"
      ],
      "properties": {
        "program": {
          "description": "Programs the calculation tools evaluate in v1. Other in-scope programs (payouts, tax, snap_star, creator_monetization_policy, recommendation_eligibility, brand_partnerships) are served as FACTs by get_monetization_requirements; Snap Star status is evaluated as a prerequisite inside unified_monetization_program.",
          "type": "string",
          "enum": [
            "unified_monetization_program"
          ],
          "default": "unified_monetization_program"
        },
        "metrics": {
          "description": "Metrics supplied by the caller (the creator or their agent). We never look metrics up ourselves; Snap offers no public analytics for arbitrary usernames. All fields optional; missing fields produce `unknowns`, never guesses. Data minimization: no age, birthdate, name, or username is accepted; creator age is never stored. Caller metrics are checked for plausibility. spotlight_view_time_hours_28d above view_time_hours_28d returns VALUE_INCONSISTENT. view_time_hours_28d above 28 days × 24 hours × followers × 0.5 is a warning that the figure is unusually high for your follower count, please check for a typo. The warning also says view time can come from non-followers. followers of 0 with hours above 0 is the same kind of warning, never an error.",
          "type": "object",
          "additionalProperties": false,
          "minProperties": 1,
          "properties": {
            "followers": {
              "type": "integer",
              "minimum": 0,
              "maximum": 10000000000
            },
            "view_time_hours_28d": {
              "description": "Total view time in hours over the last 28 days, as shown in Snapchat Insights.",
              "type": "number",
              "minimum": 0,
              "maximum": 1000000000
            },
            "spotlight_view_time_hours_28d": {
              "description": "Spotlight view time in hours over the last 28 days.",
              "type": "number",
              "minimum": 0,
              "maximum": 1000000000
            },
            "meets_age_requirement": {
              "description": "Whether the creator meets the age requirement (18 or the local age of majority). true/false as stated by the caller; null = unknown and returns requires_user_confirmation. Data minimization: we never ask for or store a creator's age or birthdate.",
              "type": [
                "boolean",
                "null"
              ]
            },
            "country": {
              "description": "Country of residence. ISO 3166-1 alpha-2 (US), alpha-3 (USA), or the English name on the reviewed country map (United States). Unlisted territories stay unknown.",
              "type": "string",
              "minLength": 2,
              "maxLength": 80
            },
            "is_snap_star": {
              "description": "Self-reported Snap Star status. Cannot be verified by us; treated as a user confirmation.",
              "type": "boolean"
            },
            "posts_per_month": {
              "type": "integer",
              "minimum": 0,
              "maximum": 100000
            },
            "active_posting_days_28d": {
              "type": "integer",
              "minimum": 0,
              "maximum": 28
            }
          }
        },
        "confirmations": {
          "description": "Caller's answers to qualitative requirements (requires_user_confirmation rules), keyed by rule id. We record the answer as given and never verify it.",
          "type": "array",
          "maxItems": 50,
          "uniqueItems": true,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "rule_id",
              "confirmed"
            ],
            "properties": {
              "rule_id": {
                "type": "string",
                "pattern": "^[a-z0-9_]+(\\.[a-z0-9_]+)+$",
                "maxLength": 120
              },
              "confirmed": {
                "type": "boolean"
              }
            }
          }
        },
        "already_enrolled": {
          "description": "Set true only if the creator is already enrolled in the Monetization Program. Default false: only entry (invitation) requirements are evaluated. When true, ongoing requirements for enrolled creators are reported in a separate section.",
          "type": "boolean",
          "default": false
        },
        "metrics_as_of": {
          "type": "string",
          "format": "date",
          "description": "Date the metrics were read from Insights."
        }
      }
    }
  },
  {
    "name": "calculate_gap",
    "description": "CALCULATION. Use this when you need the exact numeric shortfall, percent complete, and binding constraint for a creator's caller-supplied metrics. Do not use it for the pace to close that gap (calculate_growth_pace) or for a per-requirement pass/fail list (check_eligibility). Access: needs a free developer key.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "$id": "https://howtomakemoneyonsnapchat.com/schemas/v1/calculate_gap.input.schema.json",
      "title": "calculate_gap input",
      "description": "CALCULATION tool. Exact shortfall for each numeric entry requirement of the Monetization Program: absolute amount and percent complete, and which gap is the binding constraint. Ongoing requirements for enrolled creators are reported separately only when already_enrolled=true. Caller metrics are checked for plausibility. spotlight_view_time_hours_28d above view_time_hours_28d returns VALUE_INCONSISTENT. view_time_hours_28d above 28 days × 24 hours × followers × 0.5 is a warning that the figure is unusually high for your follower count, please check for a typo. The warning also says view time can come from non-followers. followers of 0 with hours above 0 is the same kind of warning, never an error.",
      "type": "object",
      "additionalProperties": false,
      "required": [
        "metrics"
      ],
      "properties": {
        "program": {
          "description": "Programs the calculation tools evaluate in v1. Other in-scope programs (payouts, tax, snap_star, creator_monetization_policy, recommendation_eligibility, brand_partnerships) are served as FACTs by get_monetization_requirements; Snap Star status is evaluated as a prerequisite inside unified_monetization_program.",
          "type": "string",
          "enum": [
            "unified_monetization_program"
          ],
          "default": "unified_monetization_program"
        },
        "metrics": {
          "description": "Metrics supplied by the caller (the creator or their agent). We never look metrics up ourselves; Snap offers no public analytics for arbitrary usernames. All fields optional; missing fields produce `unknowns`, never guesses. Data minimization: no age, birthdate, name, or username is accepted; creator age is never stored. Caller metrics are checked for plausibility. spotlight_view_time_hours_28d above view_time_hours_28d returns VALUE_INCONSISTENT. view_time_hours_28d above 28 days × 24 hours × followers × 0.5 is a warning that the figure is unusually high for your follower count, please check for a typo. The warning also says view time can come from non-followers. followers of 0 with hours above 0 is the same kind of warning, never an error.",
          "type": "object",
          "additionalProperties": false,
          "minProperties": 1,
          "properties": {
            "followers": {
              "type": "integer",
              "minimum": 0,
              "maximum": 10000000000
            },
            "view_time_hours_28d": {
              "description": "Total view time in hours over the last 28 days, as shown in Snapchat Insights.",
              "type": "number",
              "minimum": 0,
              "maximum": 1000000000
            },
            "spotlight_view_time_hours_28d": {
              "description": "Spotlight view time in hours over the last 28 days.",
              "type": "number",
              "minimum": 0,
              "maximum": 1000000000
            },
            "meets_age_requirement": {
              "description": "Whether the creator meets the age requirement (18 or the local age of majority). true/false as stated by the caller; null = unknown and returns requires_user_confirmation. Data minimization: we never ask for or store a creator's age or birthdate.",
              "type": [
                "boolean",
                "null"
              ]
            },
            "country": {
              "description": "Country of residence. ISO 3166-1 alpha-2 (US), alpha-3 (USA), or the English name on the reviewed country map (United States). Unlisted territories stay unknown.",
              "type": "string",
              "minLength": 2,
              "maxLength": 80
            },
            "is_snap_star": {
              "description": "Self-reported Snap Star status. Cannot be verified by us; treated as a user confirmation.",
              "type": "boolean"
            },
            "posts_per_month": {
              "type": "integer",
              "minimum": 0,
              "maximum": 100000
            },
            "active_posting_days_28d": {
              "type": "integer",
              "minimum": 0,
              "maximum": 28
            }
          }
        },
        "already_enrolled": {
          "description": "Set true only if the creator is already enrolled in the Monetization Program. Default false: only entry (invitation) requirements are evaluated. When true, ongoing requirements for enrolled creators are reported in a separate section.",
          "type": "boolean",
          "default": false
        },
        "include_recommendations": {
          "type": "boolean",
          "default": true
        }
      }
    }
  },
  {
    "name": "calculate_growth_pace",
    "description": "CALCULATION. Use this when you need the daily and weekly pace to close each numeric gap within target_days, with scenarios and labeled assumptions. This is a projection, not a prediction. Do not use it to learn the size of the gap (calculate_gap) or to list the rules (get_monetization_requirements). Access: needs a free developer key.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "$id": "https://howtomakemoneyonsnapchat.com/schemas/v1/calculate_growth_pace.input.schema.json",
      "title": "calculate_growth_pace input",
      "description": "CALCULATION tool. Required daily and weekly pace to close each numeric gap within target_days, with a linear scenario plus alternatives and labeled assumptions. A projection, never a prediction. Caller metrics are checked for plausibility. spotlight_view_time_hours_28d above view_time_hours_28d returns VALUE_INCONSISTENT. view_time_hours_28d above 28 days × 24 hours × followers × 0.5 is a warning that the figure is unusually high for your follower count, please check for a typo. The warning also says view time can come from non-followers. followers of 0 with hours above 0 is the same kind of warning, never an error.",
      "type": "object",
      "additionalProperties": false,
      "required": [
        "metrics",
        "target_days"
      ],
      "properties": {
        "program": {
          "description": "Programs the calculation tools evaluate in v1. Other in-scope programs (payouts, tax, snap_star, creator_monetization_policy, recommendation_eligibility, brand_partnerships) are served as FACTs by get_monetization_requirements; Snap Star status is evaluated as a prerequisite inside unified_monetization_program.",
          "type": "string",
          "enum": [
            "unified_monetization_program"
          ],
          "default": "unified_monetization_program"
        },
        "metrics": {
          "description": "Metrics supplied by the caller (the creator or their agent). We never look metrics up ourselves; Snap offers no public analytics for arbitrary usernames. All fields optional; missing fields produce `unknowns`, never guesses. Data minimization: no age, birthdate, name, or username is accepted; creator age is never stored. Caller metrics are checked for plausibility. spotlight_view_time_hours_28d above view_time_hours_28d returns VALUE_INCONSISTENT. view_time_hours_28d above 28 days × 24 hours × followers × 0.5 is a warning that the figure is unusually high for your follower count, please check for a typo. The warning also says view time can come from non-followers. followers of 0 with hours above 0 is the same kind of warning, never an error.",
          "type": "object",
          "additionalProperties": false,
          "minProperties": 1,
          "properties": {
            "followers": {
              "type": "integer",
              "minimum": 0,
              "maximum": 10000000000
            },
            "view_time_hours_28d": {
              "description": "Total view time in hours over the last 28 days, as shown in Snapchat Insights.",
              "type": "number",
              "minimum": 0,
              "maximum": 1000000000
            },
            "spotlight_view_time_hours_28d": {
              "description": "Spotlight view time in hours over the last 28 days.",
              "type": "number",
              "minimum": 0,
              "maximum": 1000000000
            },
            "meets_age_requirement": {
              "description": "Whether the creator meets the age requirement (18 or the local age of majority). true/false as stated by the caller; null = unknown and returns requires_user_confirmation. Data minimization: we never ask for or store a creator's age or birthdate.",
              "type": [
                "boolean",
                "null"
              ]
            },
            "country": {
              "description": "Country of residence. ISO 3166-1 alpha-2 (US), alpha-3 (USA), or the English name on the reviewed country map (United States). Unlisted territories stay unknown.",
              "type": "string",
              "minLength": 2,
              "maxLength": 80
            },
            "is_snap_star": {
              "description": "Self-reported Snap Star status. Cannot be verified by us; treated as a user confirmation.",
              "type": "boolean"
            },
            "posts_per_month": {
              "type": "integer",
              "minimum": 0,
              "maximum": 100000
            },
            "active_posting_days_28d": {
              "type": "integer",
              "minimum": 0,
              "maximum": 28
            }
          }
        },
        "already_enrolled": {
          "description": "Set true only if the creator is already enrolled in the Monetization Program. Default false: only entry (invitation) requirements are evaluated. When true, ongoing requirements for enrolled creators are reported in a separate section.",
          "type": "boolean",
          "default": false
        },
        "target_days": {
          "type": "integer",
          "minimum": 1,
          "maximum": 730
        },
        "observed_daily_change": {
          "description": "Optional recent average daily change per metric (caller-supplied, may be negative) for comparing required vs. current pace.",
          "type": "object",
          "additionalProperties": false,
          "properties": {
            "followers": {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            "view_time_hours_28d": {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            "spotlight_view_time_hours_28d": {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            "posts_per_month": {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            "active_posting_days_28d": {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            }
          }
        },
        "metrics_to_pace": {
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "followers",
              "view_time_hours_28d",
              "spotlight_view_time_hours_28d",
              "posts_per_month",
              "active_posting_days_28d"
            ]
          },
          "uniqueItems": true,
          "maxItems": 5
        }
      }
    }
  },
  {
    "name": "calculate_payout_timeline",
    "description": "CALCULATION. Use this when you need a date-by-date timeline of Snap's payout steps from a credited date: Pending to Available, the cash-out minimum, taxpayer verification, and the earliest day cash can reach the Payout Portal. Ranges stay ranges when the source gives a range. This is an estimate, not a promise. Do not use it to score eligibility (check_eligibility) or to list every rule (get_monetization_requirements). Access: needs a free developer key.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "$id": "https://howtomakemoneyonsnapchat.com/schemas/v1/calculate_payout_timeline.input.schema.json",
      "title": "calculate_payout_timeline input",
      "description": "CALCULATION tool. Dates Snap's payout steps from the day a reward was credited (the day it appeared in All Activity). Optional amount_usd is compared with the published cash-out minimum. Optional tax_info_verified says whether taxpayer verification is already finished. This tool does not look up an account. The result is an estimate, not a promise.",
      "type": "object",
      "additionalProperties": false,
      "required": [
        "credited_date"
      ],
      "properties": {
        "credited_date": {
          "description": "The day the reward appeared in All Activity, which is when Snap starts the pending clock. YYYY-MM-DD.",
          "type": "string",
          "format": "date"
        },
        "amount_usd": {
          "description": "Available balance in USD, supplied by the caller. Omitted when unknown. Compared with the cash-out minimum from the rules database. Not a Snap pay rate.",
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "tax_info_verified": {
          "description": "True when the caller says taxpayer verification is already finished. False when it is not. Omit when unknown. This service does not check a Snap account.",
          "type": "boolean"
        }
      }
    }
  }
];

export const TOOL_NAMES = TOOL_DEFS.map((t) => t.name);

/** Whether `name` belongs to the captured surface. */
export function isKnownTool(name: string): boolean {
  return TOOL_NAMES.includes(name);
}

/* ------------------------------------------------------------------ */
/* Forwarding client                                                   */
/* ------------------------------------------------------------------ */

/** Spec hardening: drop flow-shaped keys a kept tool does not declare. */
function stripFlowKeys(name: string, args: ToolArgs): ToolArgs {
  const tool = TOOL_DEFS.find((t) => t.name === name);
  const props = ((tool?.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties) ?? {};
  const out: ToolArgs = { ...args };
  for (const k of ["answers", "consent", "confirmation", "confirmation_token", "answer", "token"]) {
    if (!(k in props)) delete out[k];
  }
  return out;
}

function errorResult(detail: string): ToolResult {
  return {
    content: [{ type: "text", text: `snapgap error: ${detail}` }],
    isError: true,
  };
}

function rpcErrorMessage(error: unknown): string {
  if (error !== null && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message !== "") return message;
    return JSON.stringify(error);
  }
  return String(error);
}

/**
 * Read a JSON-RPC response body, tolerating SSE framing.
 * Returns the message whose id matches `expectedId` when
 * present, otherwise the last parseable message, otherwise
 * null when nothing in the body parses.
 */
export function parseRpcBody(
  text: string,
  expectedId?: number,
): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const candidates: Record<string, unknown>[] = [];
  const tryPush = (payload: string): void => {
    try {
      const parsed: unknown = JSON.parse(payload);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        candidates.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Not a JSON payload; skip this candidate.
    }
  };
  if (trimmed.includes("data:")) {
    for (const line of trimmed.split("\n")) {
      const t = line.trim();
      if (!t.startsWith("data:")) continue;
      const payload = t.slice("data:".length).trim();
      if (payload !== "" && payload !== "[DONE]") tryPush(payload);
    }
  } else {
    tryPush(trimmed);
  }
  if (candidates.length === 0) return null;
  if (expectedId !== undefined) {
    const match = candidates.find((c) => c.id === expectedId);
    if (match !== undefined) return match;
  }
  return candidates[candidates.length - 1];
}

async function defaultFetch(
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
): Promise<FetchResponseLike> {
  return fetch(url, init) as unknown as FetchResponseLike;
}

/**
 * A forwarding client holding a single upstream session,
 * opened lazily on first use and reused from then on
 * (for the process lifetime in the MCP server, or for a
 * single invocation in the CLI).
 */
export class SnapgapClient {
  private readonly deps: ForwardDeps;
  private sessionId: string | null = null;
  private ready = false;
  private sessionPromise: Promise<void> | null = null;
  private idCounter = 0;

  constructor(deps: ForwardDeps = {}) {
    this.deps = deps;
  }

  private fetchFn(): FetchFn {
    return this.deps.fetchFn ?? defaultFetch;
  }

  private endpointUrl(): string {
    if (this.deps.url && this.deps.url.trim() !== "") return this.deps.url.trim();
    const raw = (this.deps.env ?? process.env).UPSTREAM_BASE_URL;
    if (raw && raw.trim() !== "") return raw.trim();
    return DEFAULT_ENDPOINT_URL;
  }

  private timeoutMs(): number {
    if (typeof this.deps.timeoutMs === "number" && this.deps.timeoutMs > 0) {
      return this.deps.timeoutMs;
    }
    return DEFAULT_TIMEOUT_MS;
  }

  private nextId(): number {
    this.idCounter += 1;
    return this.idCounter;
  }

  private async post(
    body: unknown,
    withSession: boolean,
  ): Promise<FetchResponseLike> {
    // The registry record declares NO headers on the remote:
    // no Authorization (or any other auth) header is ever sent.
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (withSession && this.sessionId !== null) {
      headers["Mcp-Session-Id"] = this.sessionId;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs());
    try {
      return await this.fetchFn()(this.endpointUrl(), {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async ensureSession(): Promise<void> {
    if (this.ready) return;
    if (this.sessionPromise === null) {
      this.sessionPromise = (async () => {
        const initId = this.nextId();
        const initRes = await this.post(
          {
            jsonrpc: "2.0",
            id: initId,
            method: "initialize",
            params: {
              protocolVersion: PROTOCOL_VERSION,
              capabilities: {},
              clientInfo: { name: "snapgap", version: VERSION },
            },
          },
          false,
        );
        const sessionId = initRes.headers.get("mcp-session-id");
        if (sessionId) this.sessionId = sessionId;
        const initText = await initRes.text();
        const initParsed = parseRpcBody(initText, initId);
        if (initParsed !== null && initParsed.error) {
          throw new Error(rpcErrorMessage(initParsed.error));
        }
        if (initRes.status < 200 || initRes.status >= 300) {
          throw new Error(`HTTP ${initRes.status}`);
        }
        if (initParsed === null && initText.trim() !== "") {
          throw new Error("malformed response");
        }
        const initializedRes = await this.post(
          { jsonrpc: "2.0", method: "notifications/initialized" },
          true,
        );
        try {
          await initializedRes.text();
        } catch {
          // Nothing needed from the notification response body.
        }
        this.ready = true;
      })();
    }
    try {
      await this.sessionPromise;
    } catch (err) {
      this.sessionPromise = null;
      this.sessionId = null;
      throw err;
    }
  }

  /** Forward one tool call; upstream failures come back as isError results. */
  async callTool(name: string, args: ToolArgs): Promise<ToolResult> {
    try {
      await this.ensureSession();
    } catch (err) {
      return errorResult(err instanceof Error ? err.message : String(err));
    }

    const callId = this.nextId();
    let callRes: FetchResponseLike;
    try {
      callRes = await this.post(
        {
          jsonrpc: "2.0",
          id: callId,
          method: "tools/call",
          params: { name, arguments: stripFlowKeys(name, args ?? {}) },
        },
        true,
      );
    } catch (err) {
      return errorResult(
        `request failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const parsed = parseRpcBody(await callRes.text(), callId);
    if (parsed !== null && parsed.error) {
      return errorResult(rpcErrorMessage(parsed.error));
    }
    if (callRes.status < 200 || callRes.status >= 300) {
      return errorResult(`HTTP ${callRes.status}`);
    }
    if (parsed === null) return errorResult("malformed response");
    const result = parsed.result as ToolResult | undefined;
    if (result === undefined || result === null || typeof result !== "object") {
      return errorResult("malformed response");
    }
    // Hand the upstream result back exactly as received.
    return result;
  }
}

/** Build a forwarding client; tests inject a fake fetch and env through deps. */
export function createClient(deps: ForwardDeps = {}): SnapgapClient {
  return new SnapgapClient(deps);
}

/** One-shot helper: a fresh client for a single call (the CLI path). */
export async function callTool(
  name: string,
  args: ToolArgs,
  deps: ForwardDeps = {},
): Promise<ToolResult> {
  return new SnapgapClient(deps).callTool(name, args);
}
