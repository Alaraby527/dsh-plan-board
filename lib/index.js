/**
 * Plan Board host half.
 *
 * The one rule this plugin exists to enforce is that a plan the user cannot read
 * is a bad plan, so the shape is fixed rather than free-form:
 *   - a one-line conclusion, always,
 *   - stages in order, each carrying what the user HOLDS once it is done,
 *   - and a reason for every position in that order.
 *
 * Storage is deliberately two-sided. The authoritative copy rides
 * `tool/result.meta` and is folded by a session projection, so it replays from
 * the durable session log with no custom event type (an out-of-repo event type
 * is absent from this build's `KNOWN_SESSION_EVENT_TYPES`, and would make every
 * session that used this plugin unloadable). The user can also edit the plan
 * without going through the model, and that edit has no tool call to ride, so a
 * second copy is mirrored to `~/.dsh/plan-board/<sessionId>.json` through a
 * webServer route. The client shows whichever copy is newer.
 *
 * Named exports only: a stray `export default` would collapse the module through
 * the Loader's `unwrapExports` and drop `inject`.
 * @module dsh-plan-board
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { defineTool } from '@deepseek-ai/dsh-tools'
import {
  BRIEF_KEY,
  KINDS,
  PLAN_KEY,
  STATUSES,
  briefSchema,
  briefState,
  normalizeBrief,
  normalizePlan,
  planSchema,
  planState,
  renderBriefText,
  renderPlanText,
  summarizePlan
} from './model.js'

export const name = 'plan-board'
export const inject = ['tools']

/** Route the client posts user edits to. Same-origin only. */
const ROUTE_PATH = '/dsh-plan-board/state'

/** Where the user-edited mirror lives, one file per session. */
const STORE_DIR = join(homedir(), '.dsh', 'plan-board')

/** Session ids are used as file names, so they are checked, never trusted. */
const SAFE_SESSION = /^[A-Za-z0-9_-]{1,128}$/

const STEP_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', description: 'Stable id; omit to derive one from the position.' },
    title: {
      type: 'string',
      required: true,
      description: 'What is done in this step — an action, not a topic.'
    },
    status: {
      type: 'string',
      enum: [...STATUSES],
      description: 'pending (not started) | active (in progress) | done | blocked. Defaults to pending.'
    },
    output: { type: 'string', description: 'What the user is holding after this step, if it is a deliverable.' }
  }
}

const STAGE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', description: 'Stable id; omit to derive one from the position.' },
    short: {
      type: 'string',
      required: true,
      description: 'Two to five characters, shown as a chip on the always-visible bar, e.g. 需求澄清.'
    },
    title: {
      type: 'string',
      required: true,
      description: 'What this stage achieves, as one action sentence.'
    },
    status: {
      type: 'string',
      enum: [...STATUSES],
      description: 'pending | active | done | blocked. Exactly one stage is normally active.'
    },
    why: {
      type: 'string',
      description: 'Why this stage sits here — what breaks if it moves, or what it depends on.'
    },
    output: {
      type: 'string',
      description:
        'What the user HOLDS when this stage ends — a named artifact ("一张清单：我会什么、能拉谁、有几天"),'
        + ' never a state of mind ("了解了/确定了").'
    },
    steps: {
      type: 'array',
      description: 'The concrete steps inside this stage, in order.',
      items: STEP_SCHEMA
    }
  }
}

const ITEM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    text: { type: 'string', required: true, description: 'One fact about the project as it stands.' },
    kind: {
      type: 'string',
      enum: [...KINDS],
      description: 'ok (working) | warn (fragile) | risk (danger) | info (background).'
    }
  }
}

const SECTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', description: 'Stable id; omit to derive one.' },
    title: { type: 'string', required: true, description: 'Section heading, e.g. 现在能用的 / 隐患 / 撤销办法.' },
    items: { type: 'array', required: true, items: ITEM_SCHEMA }
  }
}

const PLAN_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: true,
  properties: {
    version: { type: 'integer', required: true },
    title: { type: 'string', required: true },
    oneLine: { type: 'string', required: true },
    stages: { type: 'array', required: true, items: STAGE_SCHEMA },
    order: { type: 'array', required: true, items: { type: 'string' } },
    updatedAt: { type: 'number', required: true }
  }
}

const BRIEF_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: true,
  properties: {
    version: { type: 'integer', required: true },
    oneLine: { type: 'string', required: true },
    sections: { type: 'array', required: true, items: SECTION_SCHEMA },
    updatedAt: { type: 'number', required: true }
  }
}

// The trigger lives in the description, because some presets give the model a
// persona that suppresses system-prompt sections entirely.
const SET_PLAN_DESCRIPTION = [
  'Publish the plan for the task you are working on, in the shape the user can actually read.',
  'CALL THIS BEFORE STARTING ANY MULTI-STEP TASK, and again whenever the plan changes — a stage moves to',
  'active or done, a step is discovered, the order changes, or the user rejects part of it.',
  'This does NOT replace your own todo list: the todo list is what you are doing right now, this is the',
  'standing shape of the whole task that the user reads at a glance.',
  'Send the ENTIRE plan every call — it replaces the previous one (there are no partial updates).',
  'Going back is normal: when requirements change and the work returns to an earlier stage, mark that',
  'stage active and set the later stages back to pending (or keep them done if their output still holds).',
  'When the current work belongs to no stage yet, the board still places it between the last finished step',
  'and the next one — the conversation never falls out of the flow; add or rewrite a stage once the new',
  'direction is clear.',
  'Steps under a stage are the moving part of the plan: once a stage is actually underway, write down its',
  'concrete steps — one finishable action each — mark exactly the one you are on active, and turn it done',
  'the moment it lands. A board of stage names without steps is a status sheet, not a plan; with steps the',
  'user can see what you are doing right now.',
  'Rules that make a plan readable, in order of importance:',
  '1. `oneLine` states what the task is FOR and what done looks like, in one sentence.',
  '2. Every stage carries `output` — the named artifact the user holds afterwards. Never write 了解了,',
  '   确定了, 分析完成; write the thing itself.',
  '3. Every stage carries `why` — why it sits at that position in the order.',
  '4. `short` is two to five characters; the bar shows only these.',
  '5. Write everything in the language the user is speaking.',
  'Do not invent stages to look thorough: three or four is usually right, and the reader is the person',
  'who has to agree with the order.'
].join(' ')

const PROMPT_TEXT = [
  'A Plan Board display surface is available through `plan_board_set`. It renders as a floating card in the',
  'bottom-right corner of the conversation: stages drawn as a vertical flow graph, the run of live tasks',
  'pinned under the current stage, and tabs for the plan, the brief, tasks and the order. The user can edit',
  'the order, rewrite stages, remove or add them there and press 应用 to send the edit back to you.',
  'Use `plan_board_set` for any multi-step task, before you start, and update it whenever the plan moves.',
  'A plan of stage names alone is a status sheet: when a stage is underway, spell out its steps and keep',
  'the one you are on marked active, so the card shows what is happening now.',
  'Read the current plan with `plan_board_get` before revising it. When the user edits the plan, the next',
  'turn carries the edited plan in your context — treat the edit as the user\'s decision, not as a rendering',
  'artifact. Keep `projectBrief` current with `brief_set`: it is what is true about the project right now,',
  'so it is what a fresh reader needs before the plan makes sense.'
].join(' ')

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function sessionIdOf(session) {
  const id = session?.id
  return typeof id === 'string' && SAFE_SESSION.test(id) ? id : undefined
}

async function readStore(sessionId) {
  const id = sessionIdOf({ id: sessionId })
  if (id === undefined) return {}
  try {
    const parsed = JSON.parse(await readFile(join(STORE_DIR, `${id}.json`), 'utf8'))
    return isPlainObject(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

async function writeStore(sessionId, patch) {
  const id = sessionIdOf({ id: sessionId })
  if (id === undefined) throw new Error('plan-board: invalid session id')
  await mkdir(STORE_DIR, { recursive: true })
  const current = await readStore(id)
  await writeFile(join(STORE_DIR, `${id}.json`), JSON.stringify({ ...current, ...patch }), 'utf8')
}

function currentValue(ctx, session, key) {
  const projections = ctx.get('sessionProjections')
  if (projections === undefined) return null
  return projections.snapshot(session).values[key] ?? null
}

/**
 * Cordis plugin body loaded by the loader entry in `config/cordis.patch.yml`.
 * @param ctx - registrant context carrying the tool registry.
 * @param config - the loader entry's config block.
 */
export function apply(ctx, config = {}) {
  const promptSection = config.promptSection !== false

  // Whole-value folds: both tools send their complete value in presentation
  // meta, so last write wins and replay needs no extra vocabulary.
  ctx.inject(['sessionProjections'], (projectionCtx) => {
    projectionCtx.sessionProjections.register({
      key: PLAN_KEY,
      stateSchema: planState,
      init: () => null,
      apply: (state, event) => {
        if (event.type !== 'tool/result') return state
        const meta = event.data?.meta
        if (!isPlainObject(meta)) return state
        const next = meta[PLAN_KEY]
        return next === undefined ? state : next
      },
      wire: { viewSchema: planState, view: (state) => state },
      stateVersion: 1
    })
    projectionCtx.sessionProjections.register({
      key: BRIEF_KEY,
      stateSchema: briefState,
      init: () => null,
      apply: (state, event) => {
        if (event.type !== 'tool/result') return state
        const meta = event.data?.meta
        if (!isPlainObject(meta)) return state
        const next = meta[BRIEF_KEY]
        return next === undefined ? state : next
      },
      wire: { viewSchema: briefState, view: (state) => state },
      stateVersion: 1
    })
  })

  if (promptSection) {
    ctx.inject(['systemPrompt'], (promptCtx) => {
      promptCtx.systemPrompt.section({ name: 'tool:plan-board', order: 91, text: PROMPT_TEXT })
    })
  }

  // The user edits the plan in the browser; that write has no tool call behind
  // it, so it lands in a file instead and the client merges by `updatedAt`.
  ctx.inject(['webServer'], (webCtx) => {
    const dispose = webCtx.webServer.register({
      kind: 'exact',
      path: ROUTE_PATH,
      resource: async (request) => {
        const url = new URL(request.url)
        if (request.method === 'GET') {
          const stored = await readStore(url.searchParams.get('session') ?? '')
          return Response.json(stored)
        }
        if (request.method !== 'POST') {
          return new Response('method not allowed', { status: 405 })
        }
        let body
        try {
          body = await request.json()
        } catch {
          return new Response('invalid json', { status: 400 })
        }
        const sessionId = typeof body?.session === 'string' ? body.session : ''
        if (!SAFE_SESSION.test(sessionId)) {
          return new Response('invalid session', { status: 400 })
        }
        const patch = {}
        if (body.plan !== undefined) {
          if (body.plan === null) {
            patch.plan = null
          } else {
            const parsed = planSchema.safeParse(body.plan)
            if (!parsed.success) return new Response('invalid plan', { status: 400 })
            patch.plan = parsed.data
          }
        }
        if (body.brief !== undefined) {
          if (body.brief === null) {
            patch.brief = null
          } else {
            const parsed = briefSchema.safeParse(body.brief)
            if (!parsed.success) return new Response('invalid brief', { status: 400 })
            patch.brief = parsed.data
          }
        }
        if (Object.keys(patch).length === 0) {
          return new Response('nothing to write', { status: 400 })
        }
        try {
          await writeStore(sessionId, patch)
        } catch (error) {
          return new Response(`write failed: ${error.message}`, { status: 500 })
        }
        return Response.json({ ok: true })
      }
    })
    webCtx.effect(() => dispose, 'dsh-plan-board: /dsh-plan-board/state')
  })

  ctx.tools.register(defineTool({
    name: 'plan_board_set',
    description: SET_PLAN_DESCRIPTION,
    parameters: {
      title: { type: 'string', required: true, description: 'The task\'s name, shown first on the bar.' },
      oneLine: {
        type: 'string',
        required: true,
        description: 'One sentence: what this task is for, and what done looks like.'
      },
      stages: {
        type: 'array',
        required: true,
        description: 'The COMPLETE ordered list of stages, replacing any previous plan.',
        items: STAGE_SCHEMA
      },
      order: {
        type: 'array',
        description: 'Stage ids in execution order. Omit to use the order the stages were sent in.',
        items: { type: 'string' }
      }
    },
    output: {
      schema: PLAN_OUTPUT_SCHEMA,
      render: (_args, value) => [{ type: 'text', text: summarizePlan(value) }],
      presentationMeta: (_args, value) => ({ [PLAN_KEY]: value })
    },
    async execute(args, exec) {
      const plan = normalizePlan(args)
      const sessionId = sessionIdOf(exec.agent?.session)
      if (sessionId !== undefined) {
        try {
          await writeStore(sessionId, { plan })
        } catch {
          // The projection is authoritative; a mirror write failure must not
          // fail the tool call the user is watching.
        }
      }
      return plan
    },
    presentCall: (args) => ({
      card: 'generic',
      title: typeof args?.title === 'string' ? `PlanBoard: ${args.title}` : 'Update PlanBoard',
      kind: 'other',
      rawInput: args
    })
  }))

  ctx.tools.register(defineTool({
    name: 'plan_board_get',
    description:
      'Read back the plan currently displayed for this session, as text. `plan_board_set` replaces the whole '
      + 'plan, so read first when you no longer have it in context. The text reflects the user\'s edits too.',
    parameters: {},
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          present: { type: 'boolean', required: true },
          text: { type: 'string', required: true }
        }
      },
      render: (_args, value) => [{ type: 'text', text: value.text }]
    },
    async execute(_args, exec) {
      const session = exec.agent?.session
      if (session === undefined) throw new Error('plan_board_get requires an owning agent session')
      const sessionId = sessionIdOf(session)
      const projected = currentValue(ctx, session, PLAN_KEY)
      const stored = sessionId === undefined ? {} : await readStore(sessionId)
      const candidates = [projected, isPlainObject(stored.plan) ? stored.plan : null]
        .filter((plan) => plan !== null)
        .sort((left, right) => (left.updatedAt ?? 0) - (right.updatedAt ?? 0))
      const plan = candidates[candidates.length - 1]
      return plan === undefined || plan === null
        ? { present: false, text: 'No PlanBoard has been published in this session yet.' }
        : { present: true, text: renderPlanText(plan) }
    },
    presentCall: () => ({ card: 'generic', title: 'Read PlanBoard', kind: 'other', rawInput: {} })
  }))

  ctx.tools.register(defineTool({
    name: 'brief_set',
    description: [
      'Publish what is TRUE ABOUT THE PROJECT RIGHT NOW, as a short document the user reads before the plan.',
      'CALL THIS at the start of a project, after finishing a stage that changed what is true (new dependency,',
      'removed component, changed decision), and whenever the user asks what the current state is.',
      'This is the replacement for a static spec file: it must keep up with reality, or it becomes a lie the',
      'next reader trusts.',
      'Shape: `oneLine` says where the project stands in one sentence; `sections` group facts under headings',
      'like 现在能用的 / 这次改了什么 / 隐患 / 撤销办法. Mark fragility with kind: warn, danger with risk,',
      'milestones with ok, background with info. Send the ENTIRE brief every call. Write in the user\'s language.'
    ].join(' '),
    parameters: {
      oneLine: { type: 'string', required: true, description: 'One sentence: where this project stands right now.' },
      sections: {
        type: 'array',
        required: true,
        description: 'The COMPLETE set of sections, replacing any previous brief.',
        items: SECTION_SCHEMA
      }
    },
    output: {
      schema: BRIEF_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `PlanBoard 现状已更新：${value.sections.length} 节，共 `
          + `${value.sections.reduce((total, section) => total + section.items.length, 0)} 条。`
      }],
      presentationMeta: (_args, value) => ({ [BRIEF_KEY]: value })
    },
    async execute(args, exec) {
      const brief = normalizeBrief(args)
      const sessionId = sessionIdOf(exec.agent?.session)
      if (sessionId !== undefined) {
        try {
          await writeStore(sessionId, { brief })
        } catch {
          // Same as plan_board_set: the projection is authoritative.
        }
      }
      return brief
    },
    presentCall: () => ({ card: 'generic', title: 'Update PlanBoard brief', kind: 'other', rawInput: {} })
  }))

  ctx.tools.register(defineTool({
    name: 'brief_get',
    description: 'Read back the project brief currently displayed for this session, as text.',
    parameters: {},
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          present: { type: 'boolean', required: true },
          text: { type: 'string', required: true }
        }
      },
      render: (_args, value) => [{ type: 'text', text: value.text }]
    },
    async execute(_args, exec) {
      const session = exec.agent?.session
      if (session === undefined) throw new Error('brief_get requires an owning agent session')
      const sessionId = sessionIdOf(session)
      const projected = currentValue(ctx, session, BRIEF_KEY)
      const stored = sessionId === undefined ? {} : await readStore(sessionId)
      const candidates = [projected, isPlainObject(stored.brief) ? stored.brief : null]
        .filter((brief) => brief !== null)
        .sort((left, right) => (left.updatedAt ?? 0) - (right.updatedAt ?? 0))
      const brief = candidates[candidates.length - 1]
      return brief === undefined || brief === null
        ? { present: false, text: 'No project brief has been published in this session yet.' }
        : { present: true, text: renderBriefText(brief) }
    },
    presentCall: () => ({ card: 'generic', title: 'Read PlanBoard brief', kind: 'other', rawInput: {} })
  }))
}
