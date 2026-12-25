/** Which phase a project is in; `phase` indexes PHASES in hooks/stage-logic.ts. */
export type Stage = {
  /** null when the project isn't on the studio flow. */
  phase: number | null
  feature: string | null
  evidence: string
  next: string
  isGithubChecked: boolean
}

/** What the stage pane draws: the project, its stage, when it was read. */
export type StageView = { project: string; stage: Stage; updatedAt: string }

/** The factory's departments, in the order work flows; `STATIONS` in hooks/factory-logic.ts has their names. */
export type Station = 'product' | 'queue' | 'plan' | 'build' | 'review' | 'ci' | 'shipped'

/** A ticket on the belt. `from` is where it stood before its latest move, for the slide. */
export type Crate = {
  number: number
  title: string
  station: Station
  from: Station | null
  note: string
  url: string
  pr: { number: number; url: string } | null
  /** Its PR is merged and its branch has nothing newer, but its issue is still open. */
  isMerged?: boolean
  /** Its issue was closed as done today. */
  isToday?: boolean
}

/** An intent, a design or a spec being written, in Product & Design until its planning PR is merged. */
export type Doc = {
  slug: string
  kind: 'intent' | 'design' | 'spec'
  /** Its mockup.html on this machine, to open. */
  mockup?: string
  note: string
  pr: { number: number; url: string } | null
  /** Its planning PR was merged just now: it is on its way out. */
  isLeaving?: boolean
}

/** What a session wrote about its own work (hooks/session_notes.py). */
export type Notes = {
  size: number
  /** The to-do step it is on, and how many of its steps are done. */
  step: string | null
  done: number
  steps: number
  /** Its latest action, in a few words. */
  doing: string | null
  /** The tickets whose branch it worked on, and from when to when. */
  tickets: { number: number; from: string; to: string }[]
  /** Its reports, oldest first, in its own words. */
  reports: { at: string; ticket: number | null; text: string }[]
}

/** What can be clicked: a department, or the lounge. */
export type Place = Station | 'rest'

/** A running Claude Code session on this project. */
export type Worker = {
  id: string
  name: string
  state: 'busy' | 'waiting' | 'idle' | 'unknown'
  waitingFor: string | null
  /** The desktop app's id for the session, to open it by. */
  hostId: string | null
  notes: Notes | null
  /** The open ticket whose branch the session's folder has checked out. */
  ticket: number | null
}

export type Floor = {
  project: string
  crates: Crate[]
  docs?: Doc[]
  /** The features whose spec is merged. */
  specs?: string[]
  shipped: number
  workers: Worker[]
  /** `none`: the project has no GitHub repository, so it can have no tickets. */
  github: 'read' | 'failed' | 'none'
  isSessionsRead: boolean
}

/** The work on one ticket, for the preview under the scene. Nothing in it is a secret: see hooks/factory-preview.ts. */
export type Preview = {
  ticket: number
  /** What the ticket is for, from its issue. */
  purpose: string | null
  /** Its plan's acceptance criteria. */
  criteria: { done: number; total: number } | null
  /** The branch the files are compared with: the one its PR builds on, or main. Null for the work of a merged PR. */
  against: string | null
  /** The largest changes, and how many files more. A hidden one is only named. */
  files: { path: string; added: number; removed: number; isHidden: boolean }[]
  more: number
  /** A piece of the newest change that may be shown, and the newer files that may not. */
  latest: { path: string; diff: string } | null
  hidden: string[]
  commits: { id: string; at: string; subject: string }[]
  checks: { name: string; result: 'passed' | 'failed' | 'running' | 'waiting' | 'skipped' }[]
}

declare module 'claude-code' {
  interface PluginState {
    studio: {
      /** null until a studio project is found for this session. */
      stage: Shaped<StageView | null>
      /** Project picked from tool calls when the session runs at the studio root. */
      project: Shaped<string | null>
      /** The factory view; null until /factory has read a project. */
      floor: Shaped<Floor | null>
      /** The part of the factory the person clicked. */
      place: Shaped<Place | null>
      /** The ticket whose box they clicked, and the work in it. */
      ticket: Shaped<number | null>
      preview: Shaped<Preview | null>
    }
  }
}
