// Plan Keeper's session state, kept across a /reload-plugins (the active plan
// also lasts with the transcript: a resume or a fork brings it back, a /clear
// does not): the active plan file and why it is the active one, the session's
// task list as the task-list tools last left it, the completed steps already
// held against the plan, the completed steps that named no single item of it,
// and what the person chose for this chat (the band hidden, tracking stopped)
// with the last tick's time, the finished task list the closing note last went
// out for, and for the row of a list with no plan its intro and whether it went
// (listGone); the goal prompt that titles a generated plan (carried: it came
// over a /clear; brief: another session or a terminal start sent it; fresh: the
// chat has had no prompt yet); and the plan items a newer task list left out
// (said: Claude was told; cleared: a chat after a /clear was told too), for undo.
// The goal and these items last with the transcript like the plan.
// A step's since: when the update_plan call that set it running came in.
export type PlanKeeperPlan = { path: string; why: 'named' | 'written' | 'folder' | 'generated' | 'handoff' } | null
export type PlanKeeperTasks = { id?: string; text: string; status: string; since?: number }[]
export type PlanKeeperStarted = boolean // set at every SessionStart, never kept with the transcript
export type PlanKeeperUsed = string[]
export type PlanKeeperUnmatched = string[]
export type PlanKeeperGoal = { text: string; carried: boolean; brief: boolean; fresh: boolean }
export type PlanKeeperRemoved = { path: string; items: string[]; said: boolean; cleared?: boolean }[]
export type PlanKeeperPrefs = { hidden: boolean; off: boolean; tickedAt: number; noted: string; intro: string; listGone: boolean }

declare module 'claude-code' {
  interface PluginState {
    'plan-keeper': { plan: PlanKeeperPlan; tasks: PlanKeeperTasks; used: PlanKeeperUsed; unmatched: PlanKeeperUnmatched; prefs: PlanKeeperPrefs; started: PlanKeeperStarted; goal: PlanKeeperGoal; removed: PlanKeeperRemoved }
  }
}
