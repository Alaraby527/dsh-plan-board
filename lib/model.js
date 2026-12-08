/**
 * Plan Board shared model: the two wire schemas, normalisation of what the model
 * writes, and the plain-text rendering the model reads back.
 *
 * Two things ride here, one projection each:
 *   - `planBoard`  — the standing shape of the task: stages in order, each with
 *                    what it hands the user and why it sits where it sits.
 *   - `projectBrief` — what is already true about the project right now.
 * @module dsh-plan-board/model
 */
import { z } from 'zod'

/** Whole-value shape version, bumped when a stored plan stops parsing. */
export const VERSION = 1

/** Step and stage states, in the order the UI cycles them. */
export const STATUSES = ['pending', 'active', 'done', 'blocked']

/** Brief item accents: neutral, milestone, danger, background. */
export const KINDS = ['ok', 'warn', 'risk', 'info']

/** Projection keys, and the discriminators inside `tool/result.meta`. */
export const PLAN_KEY = 'planBoard'
export const BRIEF_KEY = 'projectBrief'

/**
 * Status aliases the model reaches for: writing "in_progress" where a plan means
 * "active" is not an error worth a rejected call, so the enum accepts both and
 * `statusOf` folds them onto the four wire states.
 */
/** Status aliases the model reaches for, folded onto the four wire states. */
const STATUS_ALIASES = {
  'in_progress': 'active',
  'in-progress': 'active',
  'running': 'active',
  'doing': 'active',
  'completed': 'done',
  'complete': 'done',
  'finished': 'done',
  'todo': 'pending',
  'blocked_by_user': 'blocked'
}

const statusSchema = z.union([z.enum(STATUSES), z.enum(Object.keys(STATUS_ALIASES))])

const stepSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: statusSchema,
  output: z.string().optional()
})

const stageSchema = z.object({
  id: z.string(),
  short: z.string(),
  title: z.string(),
  status: statusSchema,
  why: z.string().optional(),
  output: z.string().optional(),
  steps: z.array(stepSchema)
})

/** A whole plan. `order` lists stage ids in execution order. */
export const planSchema = z.object({
  version: z.literal(VERSION),
  title: z.string(),
  oneLine: z.string(),
  stages: z.array(stageSchema),
  order: z.array(z.string()),
  updatedAt: z.number()
})

/** Plan projection: a whole plan, or null before the first write. */
export const planState = z.union([planSchema, z.null()])

const itemSchema = z.object({
  text: z.string(),
  kind: z.enum(KINDS).optional()
})

const sectionSchema = z.object({
  id: z.string(),
  title: z.string(),
  items: z.array(itemSchema)
})

/** What is already true about the project — the replacement for a static spec file. */
export const briefSchema = z.object({
  version: z.literal(VERSION),
  oneLine: z.string(),
  sections: z.array(sectionSchema),
  updatedAt: z.number()
})

/** Brief projection: a whole brief, or null before the first write. */
export const briefState = z.union([briefSchema, z.null()])

function text(value, fallback) {
  return typeof value === 'string' && value.trim() !== '' ? value : fallback
}

function statusOf(value) {
  if (STATUSES.includes(value)) return value
  return STATUS_ALIASES[value] ?? 'pending'
}

function optionalText(value) {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined
}

/**
 * Coerce what the model wrote into a whole plan: every id present, every status
 * known, and `order` guaranteed to be a permutation of the declared stage ids.
 * @param args - the raw tool arguments.
 * @returns the plan, ready for the projection and the store.
 */
export function normalizePlan(args) {
  const rawStages = Array.isArray(args?.stages) ? args.stages : []
  const stages = rawStages.map((stage, index) => {
    const id = text(stage?.id, `s${index + 1}`)
    const rawSteps = Array.isArray(stage?.steps) ? stage.steps : []
    return {
      id,
      short: text(stage?.short, `第${index + 1}步`),
      title: text(stage?.title, ''),
      status: statusOf(stage?.status),
      ...(optionalText(stage?.why) === undefined ? {} : { why: optionalText(stage.why) }),
      ...(optionalText(stage?.output) === undefined ? {} : { output: optionalText(stage.output) }),
      steps: rawSteps.map((step, stepIndex) => ({
        id: text(step?.id, `${id}.${stepIndex + 1}`),
        title: text(step?.title, ''),
        status: statusOf(step?.status),
        ...(optionalText(step?.output) === undefined ? {} : { output: optionalText(step.output) })
      }))
    }
  })
  const declared = stages.map((stage) => stage.id)
  const wanted = Array.isArray(args?.order) ? args.order.filter((id) => declared.includes(id)) : []
  const order = [...wanted, ...declared.filter((id) => !wanted.includes(id))]
  return {
    version: VERSION,
    title: text(args?.title, '未命名任务'),
    oneLine: text(args?.oneLine, ''),
    stages,
    order,
    updatedAt: Date.now()
  }
}

/**
 * Coerce what the model wrote into a whole brief.
 * @param args - the raw tool arguments.
 * @returns the brief, ready for the projection and the store.
 */
export function normalizeBrief(args) {
  const rawSections = Array.isArray(args?.sections) ? args.sections : []
  return {
    version: VERSION,
    oneLine: text(args?.oneLine, ''),
    sections: rawSections.map((section, index) => ({
      id: text(section?.id, `b${index + 1}`),
      title: text(section?.title, `第${index + 1}节`),
      items: (Array.isArray(section?.items) ? section.items : []).map((item) => ({
        text: text(item?.text, ''),
        ...(KINDS.includes(item?.kind) ? { kind: item.kind } : {})
      }))
    })),
    updatedAt: Date.now()
  }
}

/** Stages in execution order, tolerating a stale `order` list. */
export function orderedStages(plan) {
  const byId = new Map(plan.stages.map((stage) => [stage.id, stage]))
  const ordered = plan.order.map((id) => byId.get(id)).filter((stage) => stage !== undefined)
  const leftovers = plan.stages.filter((stage) => !plan.order.includes(stage.id))
  return [...ordered, ...leftovers]
}

/** Stage counts for the one-line progress readout. */
export function stageCounts(plan) {
  const counts = { pending: 0, active: 0, done: 0, blocked: 0 }
  for (const stage of plan.stages) counts[stage.status] += 1
  return counts
}

/** The stage the task is standing in: the first non-done one, else the last. */
export function currentStage(plan) {
  const stages = orderedStages(plan)
  const running = stages.find((stage) => stage.status === 'active')
  if (running !== undefined) return running
  const upcoming = stages.find((stage) => stage.status !== 'done')
  return upcoming ?? stages[stages.length - 1]
}

/**
 * One-line result message for `plan_board_set`.
 * @param plan - the plan that was published.
 * @returns a sentence naming the stage mix and the step count.
 */
export function summarizePlan(plan) {
  const counts = stageCounts(plan)
  const steps = plan.stages.reduce((total, stage) => total + stage.steps.length, 0)
  const stages = `${plan.stages.length} 个阶段`
    + `（${counts.done} 完成 / ${counts.active} 进行中 / ${counts.pending} 待办`
    + `${counts.blocked === 0 ? '' : ` / ${counts.blocked} 卡住`}）`
  return `PlanBoard「${plan.title}」已显示：${stages}，共 ${steps} 步。`
}

const MARKS = { pending: '[ ]', active: '[~]', done: '[x]', blocked: '[!]' }

/**
 * Render a plan as text — this is what the model reads when it calls
 * `plan_board_get` before revising a plan it no longer has in context.
 * @param plan - the plan to render.
 * @returns the plain-text plan.
 */
export function renderPlanText(plan) {
  const counts = stageCounts(plan)
  const lines = [`# ${plan.title}`, `一句话：${plan.oneLine}`, '', `## 阶段（${counts.done}/${plan.stages.length} 完成）`]
  orderedStages(plan).forEach((stage, index) => {
    lines.push(`${index + 1}. ${MARKS[stage.status]} ${stage.short} — ${stage.title}（${stage.id}）`)
    if (stage.output !== undefined) lines.push(`   做完拿到：${stage.output}`)
    if (stage.why !== undefined) lines.push(`   为什么在这：${stage.why}`)
    for (const step of stage.steps) {
      lines.push(`   ${MARKS[step.status]} ${step.title}${step.output === undefined ? '' : ` → ${step.output}`}`)
    }
  })
  if (plan.order.length > 1) {
    lines.push('', '## 顺序')
    lines.push(orderedStages(plan).map((stage) => stage.short).join(' → '))
  }
  return lines.join('\n')
}

/**
 * Render a brief as text.
 * @param brief - the brief to render.
 * @returns the plain-text brief.
 */
export function renderBriefText(brief) {
  const lines = ['# 项目现状', `一句话：${brief.oneLine}`]
  for (const section of brief.sections) {
    lines.push('', `## ${section.title}`)
    for (const item of section.items) {
      const mark = item.kind === undefined ? '-' : `- [${item.kind}]`
      lines.push(`${mark} ${item.text}`)
    }
  }
  return lines.join('\n')
}
