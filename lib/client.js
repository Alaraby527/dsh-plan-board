/**
 * Plan Board client half: one always-visible bar above the composer, expanding
 * into the whole plan, and an editor that lets the user reorder or reword the
 * plan without asking the model to do it.
 *
 * The bar is deliberately one thin row: the one-line conclusion plus the stage
 * chips, because the user asked to be able to tell "where am I, what is left"
 * without opening anything. Everything else is one click down.
 *
 * Two data sources, merged by `updatedAt`: the `planBoard` / `projectBrief`
 * session projections (what the model published) and the user-edited mirror in
 * `~/.dsh/plan-board/`. An edit the user makes here has no tool call behind it,
 * so it cannot ride the projection; it is POSTed instead and wins by timestamp.
 * @module dsh-plan-board/client
 */
window.__ModuleLoader__.load({
  id: 'dsh-plan-board',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef } = React

    const PLAN_KEY = 'planBoard'
    const BRIEF_KEY = 'projectBrief'
    const NS = 'plan-board'
    const ROUTE = '/dsh-plan-board/state'
    const STYLE_ID = 'dsh-plan-board'
    const POS_KEY = 'dsh-plan-board:pos'

    const STATUSES = ['pending', 'active', 'done', 'blocked']
    const MARK = { pending: '○', active: '●', done: '✓', blocked: '!' }
    const NEXT = { pending: 'active', active: 'done', done: 'blocked', blocked: 'pending' }

    const DICT_ZH = {
      'label': '计划板',
      'progress': '进度',
      'brief': '现状',
      'edit': '编辑',
      'output': '做完拿到',
      'why': '为什么在这',
      'order': '顺序',
      'plan.empty': '还没有计划',
      'brief.empty': '还没有项目现状',
      'add.stage': '+ 阶段',
      'add.step': '+ 步骤',
      'apply': '应用',
      'cancel': '取消',
      'reset': '恢复 AI 版',
      'applied': '已应用 · 下一轮对话会带上这版',
      'short': '短名',
      'title.ph': '这一阶段要达成什么',
      'output.ph': '做完你手上会多出什么',
      'step.ph': '具体做什么',
      'cycle': '切换状态：待办 → 进行中 → 完成 → 卡住',
      'count': '{done}/{total} 阶段',
      'live.working': '运行中',
      'live.idle': '已停下',
      'now': '现在',
      'now.stage': '第 {n} 阶段 · {short}',
      'now.doing': '正在做',
      'now.none': '没有进行中的任务',
      'todos': '任务',
      'expand': '展开计划板',
      'minimize': '收成一个点',
      'todos.more': '还有 {n} 项待办',
      'crew': '分工',
      'crew.root': '我',
      'crew.doing': '正在做',
      'crew.none': '还没有分身——这个会话没开团队模式，也没有子 agent。',
      'crew.idle': '待命',
      'crew.done': '已完成',
      'todos.empty': '还没有任务清单',
      'todo.n': '{n} 项',
      'stage.n': '第 {n} 阶段',
      'steps.n': '{n} 步'
    }

    const DICT_EN = {
      'label': 'Plan board',
      'progress': 'Progress',
      'brief': 'State',
      'edit': 'Edit',
      'output': 'You end up with',
      'why': 'Why here',
      'order': 'Order',
      'plan.empty': 'No plan yet',
      'brief.empty': 'No project brief yet',
      'add.stage': '+ Stage',
      'add.step': '+ Step',
      'apply': 'Apply',
      'cancel': 'Cancel',
      'reset': 'Restore the model version',
      'applied': 'Applied · the next turn carries this version',
      'short': 'Short name',
      'title.ph': 'What this stage achieves',
      'output.ph': 'What you hold when it is done',
      'step.ph': 'What is done here',
      'cycle': 'Cycle: pending → active → done → blocked',
      'count': '{done}/{total} stages',
      'live.working': 'Running',
      'live.idle': 'Idle',
      'now': 'Now',
      'now.stage': 'Stage {n} · {short}',
      'now.doing': 'Doing',
      'now.none': 'Nothing in progress',
      'todos': 'Tasks',
      'expand': 'Open the plan board',
      'minimize': 'Shrink to a dot',
      'todos.more': '{n} more tasks',
      'crew': 'Crew',
      'crew.root': 'me',
      'crew.doing': 'working on',
      'crew.none': 'No crew yet — no team mode, no subagents in this session.',
      'crew.idle': 'idle',
      'crew.done': 'done',
      'todos.empty': 'No task list yet',
      'todo.n': '{n} items',
      'stage.n': 'Stage {n}',
      'steps.n': '{n} steps'
    }

    const CSS = `
[data-testid="todo-panel"] { display: none !important; }
.pb { position: fixed; right: 20px; bottom: 96px; z-index: 40; display: flex; flex-direction: column; width: 330px; max-height: min(64vh, 660px); border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.6; overflow: hidden; box-shadow: 0 12px 32px rgba(0, 0, 0, .14); }
.pb[data-mode="open"] { max-height: min(74vh, 740px); }
.pb-bar { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 8px; width: 100%; padding: 10px 12px 9px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.pb-bar:hover { background: var(--dsw-alias-bg-layer-2); }
.pb-one { flex: 1 1 62%; min-width: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.pb-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; flex: 1 1 100%; order: 4; }
.pb-chip { display: inline-flex; align-items: center; gap: 3px; height: 18px; padding: 0 6px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; color: var(--dsw-alias-label-secondary); font-size: 11px; white-space: nowrap; }
.pb-chip[data-status="done"] { border-color: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); }
.pb-chip[data-status="active"] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.pb-chip[data-status="blocked"] { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
.pb-count { flex: 0 0 auto; order: 5; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.pb-live { display: inline-flex; align-items: center; gap: 5px; flex: 1 1 100%; order: 3; font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.pb-live[data-running="1"] { color: var(--dsw-alias-brand-primary); }
.pb-live[data-wait="1"] { color: var(--dsw-alias-state-warn-primary); }
.pb-live-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.pb-live-text { max-width: 190px; overflow: hidden; text-overflow: ellipsis; }
.pb-live[data-running="1"] .pb-live-dot { background: var(--dsw-alias-brand-primary); animation: pb-pulse 1.1s ease-in-out infinite; }
.pb-live[data-wait="1"] .pb-live-dot { background: var(--dsw-alias-state-warn-primary); }
.pb-now { display: flex; gap: 6px; align-items: baseline; margin: 0 0 8px; padding: 4px 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; color: var(--dsw-alias-label-secondary); }
.pb-now b { color: var(--dsw-alias-label-primary); font-weight: 500; }
.pb-step-live { color: var(--dsw-alias-brand-primary); }
@keyframes pb-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .2; } }
.pb-caret { flex: 0 0 auto; order: 2; color: var(--dsw-alias-label-secondary); }
.pb-body { flex: 1 1 auto; border-top: 1px solid var(--dsw-alias-border-l1); overflow: auto; padding: 8px 12px 12px; }
.pb-tabs { display: flex; gap: 4px; margin-bottom: 8px; }
.pb-tab { padding: 2px 8px; border: 1px solid transparent; border-radius: 6px; background: none; color: var(--dsw-alias-label-secondary); font: inherit; cursor: pointer; }
.pb-tab[data-on="1"] { border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.pb-tab:disabled { opacity: .45; cursor: default; }
.pb-stages, .pb-steps, .pb-sections { list-style: none; margin: 0; padding: 0; }
.pb-spine { display: flex; align-items: center; flex: 1 1 auto; order: 4; min-width: 0; }
.pb-spine-cell { display: inline-flex; align-items: center; flex: 1 1 auto; min-width: 0; }
.pb-spine-cell:last-child { flex: 0 0 auto; }
.pb-spine-dot { width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid var(--dsw-alias-border-l2); background: transparent; flex: 0 0 auto; }
.pb-spine-line { flex: 1 1 auto; height: 1px; margin: 0 2px; background: var(--dsw-alias-border-l2); }
.pb-spine-cell[data-status="done"] .pb-spine-dot { background: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }
.pb-spine-cell[data-status="done"] .pb-spine-line { background: var(--dsw-alias-state-success-primary); }
.pb-spine-cell[data-status="active"] .pb-spine-dot { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); animation: pb-pulse 1.4s ease-in-out infinite; }
.pb-spine-cell[data-status="active"] .pb-spine-line { background: linear-gradient(90deg, var(--dsw-alias-brand-primary), var(--dsw-alias-border-l2)); }
.pb-spine-cell[data-status="blocked"] .pb-spine-dot { background: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.pb-flow { list-style: none; margin: 0; padding: 0; }
.pb-row { padding-bottom: 2px; }
.pb-row:last-child { padding-bottom: 0; }
.pb-link { display: block; width: 1.5px; height: 9px; margin-left: 15px; background: var(--dsw-alias-border-l2); }
.pb-link[data-status="done"] { background: var(--dsw-alias-state-success-primary); }
.pb-node { display: flex; align-items: center; gap: 6px; width: 100%; padding: 5px 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.pb-node:hover { background: var(--dsw-alias-bg-layer-2); }
.pb-node[data-status="done"] { opacity: .72; }
.pb-node[data-status="active"] { border-color: var(--dsw-alias-brand-primary); }
.pb-node[data-status="blocked"] { border-color: var(--dsw-alias-state-error-primary); }
.pb-node[data-focus="1"] { background: var(--dsw-alias-bg-layer-2); }
.pb-node-idx { flex: 0 0 auto; font-size: 10px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.pb-node-text { display: flex; flex-direction: column; flex: 1 1 auto; min-width: 0; }
.pb-node-short { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pb-node-title { font-size: 11px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pb-node-tag { flex: 0 0 auto; padding: 0 5px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; font-size: 10px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.pb-node-tag[data-kind="now"] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.pb-node-body { margin: 4px 0 0 15px; padding: 2px 0 2px 8px; border-left: 1px dashed var(--dsw-alias-border-l2); }
.pb-node-tasks { margin: 3px 0 0 15px; padding-left: 8px; border-left: 1px dashed var(--dsw-alias-brand-primary); }
.pb-stage { padding: 6px 0; border-top: 1px dashed var(--dsw-alias-border-l1); }
.pb-stage:first-child { border-top: 0; }
.pb-stage-head { display: flex; align-items: baseline; gap: 6px; }
.pb-idx { color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.pb-stage-short { font-weight: 600; }
.pb-stage-title { color: var(--dsw-alias-label-secondary); }
.pb-line { margin: 2px 0 0 0; color: var(--dsw-alias-label-secondary); }
.pb-line b { color: var(--dsw-alias-label-primary); font-weight: 500; }
.pb-steps { margin: 4px 0 0 14px; }
.pb-steps li { display: flex; gap: 6px; padding: 1px 0; color: var(--dsw-alias-label-secondary); }
.pb-steps li[data-status="done"] { text-decoration: line-through; }
.pb-step-out { color: var(--dsw-alias-label-secondary); }
.pb-dot { flex: 0 0 auto; width: 10px; text-align: center; color: var(--dsw-alias-state-idle-primary); }
.pb-dot[data-status="active"] { color: var(--dsw-alias-brand-primary); }
.pb-dot[data-status="done"] { color: var(--dsw-alias-state-success-primary); }
.pb-dot[data-status="blocked"] { color: var(--dsw-alias-state-error-primary); }
.pb-foot { margin-top: 8px; padding-top: 6px; border-top: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); }
.pb-section + .pb-section { margin-top: 8px; }
.pb-section h4 { margin: 0 0 2px; font-size: 12px; font-weight: 600; }
.pb-item { display: flex; gap: 6px; color: var(--dsw-alias-label-secondary); }
.pb-item[data-kind="warn"] { color: var(--dsw-alias-state-warn-primary); }
.pb-item[data-kind="risk"] { color: var(--dsw-alias-state-error-primary); }
.pb-item[data-kind="ok"] { color: var(--dsw-alias-state-success-primary); }
.pb-edit { display: flex; flex-direction: column; gap: 6px; }
.pb-edit-bar { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.pb-btn { padding: 2px 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: none; color: var(--dsw-alias-label-primary); font: inherit; cursor: pointer; }
.pb-btn:hover { background: var(--dsw-alias-bg-layer-2); }
.pb-btn[data-primary="1"] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.pb-btn:disabled { opacity: .45; cursor: default; }
.pb-row { display: flex; flex-direction: column; gap: 4px; padding: 6px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; }
.pb-row-head { display: flex; gap: 4px; align-items: center; }
.pb-in { flex: 1 1 auto; min-width: 0; box-sizing: border-box; padding: 2px 6px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 5px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; }
.pb-in-short { flex: 0 0 92px; }
.pb-mini { padding: 0 5px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 5px; background: none; color: var(--dsw-alias-label-secondary); font: inherit; cursor: pointer; }
.pb-mini:hover { background: var(--dsw-alias-bg-layer-2); }
.pb-head { display: flex; align-items: stretch; }
.pb-bar { flex: 1 1 auto; min-width: 0; touch-action: none; cursor: grab; }
.pb[data-dragging="1"] .pb-bar { cursor: grabbing; }
.pb-min { flex: 0 0 auto; padding: 0 8px; border: none; border-left: 1px solid var(--dsw-alias-border-l1); background: none; color: var(--dsw-alias-label-tertiary); font: inherit; line-height: 1; cursor: pointer; }
.pb-min:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.pb-dock { width: auto; min-width: 0; max-height: none; border: none; background: none; box-shadow: none; overflow: visible; touch-action: none; cursor: grab; }
.pb-dock-inner { display: flex; align-items: center; gap: 4px; padding: 4px 9px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 11px; line-height: 1.4; box-shadow: 0 6px 18px rgba(0, 0, 0, .16); }
.pb-dock:hover .pb-dock-inner { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.pb-crew-root { display: flex; align-items: center; gap: 6px; padding: 4px 0 6px 4px; color: var(--dsw-alias-label-primary); }
.pb-crew-root b { font-weight: 600; }
.pb-crew .pb-row { position: relative; }
.pb-crew .pb-node { padding: 4px 6px; }
.pb-crew .pb-node-title { font-weight: 500; }
.pb-crew-note { padding-left: 4px; }
.pb-notice { color: var(--dsw-alias-state-success-primary); }
.pb-muted { color: var(--dsw-alias-label-secondary); }
`

    function fill(template, params) {
      return String(template).replace(/\{(\w+)\}/g, (whole, key) =>
        params[key] === undefined ? whole : String(params[key]))
    }

    function bindText(t) {
      return (key, params) => {
        const text = typeof t === 'function' ? t(key) : key
        return params === undefined ? text : fill(text, params)
      }
    }

    function stagesInOrder(plan) {
      if (plan === null || !Array.isArray(plan.stages)) return []
      const byId = new Map(plan.stages.map((stage) => [stage.id, stage]))
      const ordered = (plan.order ?? []).map((id) => byId.get(id)).filter((stage) => stage !== undefined)
      return [...ordered, ...plan.stages.filter((stage) => !(plan.order ?? []).includes(stage.id))]
    }

    function currentStage(plan) {
      const stages = stagesInOrder(plan)
      return stages.find((stage) => stage.status === 'active')
        ?? stages.find((stage) => stage.status !== 'done')
        ?? stages[stages.length - 1]
        ?? null
    }

    function counts(plan) {
      const result = { pending: 0, active: 0, done: 0, blocked: 0 }
      for (const stage of stagesInOrder(plan)) result[stage.status] = (result[stage.status] ?? 0) + 1
      return result
    }

    function newer(left, right) {
      const leftTime = typeof left?.updatedAt === 'number' ? left.updatedAt : 0
      const rightTime = typeof right?.updatedAt === 'number' ? right.updatedAt : 0
      if (left == null) return right ?? null
      if (right == null) return left
      return leftTime >= rightTime ? left : right
    }

    function clone(value) {
      return value == null ? null : JSON.parse(JSON.stringify(value))
    }

    function Dot({ status }) {
      return h('span', { className: 'pb-dot', 'data-status': status ?? 'pending', 'aria-hidden': 'true' }, MARK[status] ?? '○')
    }

    /**
     * The plan as a flow: stages hang off one vertical spine in order, so the
     * shape of the work and the position inside it are the same picture. The
     * running task list attaches to the stage that is running, which is what
     * folds task management into the flow instead of beside it.
     */
    function FlowGraph({ stages, todos, current, tr }) {
      const [focus, setFocus] = useState(current?.id ?? null)
      return h('ol', { className: 'pb-flow' },
        stages.map((stage, index) => {
          const previous = index === 0 ? null : stages[index - 1]
          const open = focus === stage.id
          return h('li', { key: stage.id, className: 'pb-row', 'data-status': stage.status },
            previous === null ? null : h('span', {
              className: 'pb-link',
              'data-status': previous.status,
              'aria-hidden': 'true'
            }),
            h('button', {
              type: 'button',
              className: 'pb-node',
              'data-status': stage.status,
              'data-focus': open ? '1' : '0',
              'aria-expanded': open ? 'true' : 'false',
              onClick: () => setFocus(open ? null : stage.id)
            },
              h('span', { className: 'pb-node-idx' }, String(index + 1)),
              h(Dot, { status: stage.status }),
              h('span', { className: 'pb-node-text' },
                h('span', { className: 'pb-node-short' }, stage.short),
                h('span', { className: 'pb-node-title' }, stage.title)),
              stage.steps.length === 0 ? null : h('span', { className: 'pb-node-tag' }, `${stage.steps.filter((step) => step.status === 'done').length}/${stage.steps.length}`),
              stage.status === 'active' ? h('span', { className: 'pb-node-tag', 'data-kind': 'now' }, tr('now')) : null),
            open ? h('div', { className: 'pb-node-body' },
              stage.output === undefined ? null : h('p', { className: 'pb-line' },
                h('b', null, tr('output')), ' ', stage.output),
              stage.why === undefined ? null : h('p', { className: 'pb-line' },
                h('b', null, tr('why')), ' ', stage.why),
              stage.steps.length === 0 ? null : h('ul', { className: 'pb-steps' },
                stage.steps.map((step) => h('li', { key: step.id, 'data-status': step.status },
                  h(Dot, { status: step.status }),
                  h('span', null, step.title))))) : null,
            stage.status !== 'active' ? null : (() => {
              const queue = todos.filter((todo) => todo.status === 'in_progress')
                .concat(todos.filter((todo) => todo.status === 'pending'))
              if (queue.length === 0) return null
              const shown = queue.slice(0, 4)
              const rest = queue.length - shown.length
              return h('ul', { className: 'pb-steps pb-node-tasks' },
                shown.map((todo) => h('li', { key: `${todo.status}:${todo.content}`, 'data-status': TODO_STATE[todo.status] ?? 'pending' },
                  h(Dot, { status: TODO_STATE[todo.status] ?? 'pending' }),
                  h('span', null, todo.content))),
                rest <= 0 ? null : h('li', { 'data-more': '1' },
                  h('span', { className: 'pb-muted' }, tr('todos.more', { n: rest }))))
            })())
        }))
    }

    const TODO_STATE = { completed: 'done', in_progress: 'active', pending: 'pending' }

    /**
     * Who is doing what: the parent's subagent catalog crossed with the team
     * board, so each agent gets its own lane with progress and its live task.
     */
    function crewOf(snapshot, byId) {
      const catalog = Array.isArray(snapshot.catalog) ? snapshot.catalog : []
      const tasks = Array.isArray(snapshot.team?.tasks) ? snapshot.team.tasks : []
      const visible = tasks.filter((task) => task.status !== 'deleted')
      const rowOf = (id) => (byId === null || byId === undefined ? undefined : byId[id])

      const lane = (id, entry) => {
        const row = rowOf(id)
        const mine = visible.filter((task) => task.ownerId === id)
        const done = mine.filter((task) => task.status === 'completed').length
        const live = mine.find((task) => task.status === 'in_progress')
        return {
          id,
          name: entry?.name ?? entry?.label ?? row?.displayTitle ?? String(id),
          running: row?.running === true,
          done,
          total: mine.length,
          pending: mine.filter((task) => task.status === 'pending').length,
          now: live === undefined ? undefined : live.subject
        }
      }

      if (catalog.length > 0) {
        return catalog
          .filter((entry) => entry.mode !== 'external')
          .map((entry) => lane(entry.id, entry))
      }

      // No catalog (older session, or a team whose children are gone): fall back
      // to whoever owns a task on the board.
      const seen = new Map()
      for (const task of visible) {
        const key = task.ownerId ?? task.ownerName
        if (key === undefined || key === null) continue
        if (!seen.has(key)) seen.set(key, { id: key, name: task.ownerName ?? String(key) })
      }
      return [...seen.values()].map((entry) => lane(entry.id, entry))
    }

    function CrewBlock({ crew, todos, tr }) {
      const total = crew.reduce((sum, agent) => sum + agent.total, 0)
      const done = crew.reduce((sum, agent) => sum + agent.done, 0)
      if (crew.length === 0) {
        return h('div', { className: 'pb-crew-note' },
          h('p', { className: 'pb-muted' }, tr('crew.none')),
          todos.length === 0 ? null : h('p', { className: 'pb-muted' }, tr('todos.more', { n: todos.length })))
      }
      const rows = crew.map((agent) => {
        const status = agent.running ? 'active'
          : agent.total > 0 && agent.done === agent.total ? 'done'
            : agent.pending > 0 ? 'blocked' : 'pending'
        return h('li', {
          key: String(agent.id),
          className: 'pb-row',
          'data-status': agent.running ? 'active' : 'pending',
          'data-crew': String(agent.id)
        },
          h('span', { className: 'pb-link' }),
          h('div', { className: 'pb-node' },
            h(Dot, { status }),
            h('span', { className: 'pb-node-text' },
              h('span', { className: 'pb-node-title' }, agent.name)),
            h('span', { className: 'pb-node-tag' }, `${agent.done}/${agent.total}`),
            agent.running ? h('span', { className: 'pb-node-tag', 'data-kind': 'now' }, tr('crew.doing')) : null),
          agent.now === undefined ? null : h('ul', { className: 'pb-steps pb-node-tasks' },
            h('li', { 'data-status': 'active' }, h('span', null, agent.now))))
      })
      return h('div', { className: 'pb-crew' },
        h('div', { className: 'pb-crew-root' },
          h(Dot, { status: done === total && total > 0 ? 'done' : 'active' }),
          h('b', null, tr('crew.root')),
          h('span', { className: 'pb-muted' }, ` ${done}/${total}`)),
        h('ol', { className: 'pb-flow pb-crew-list' }, rows))
    }

    function BriefBlock({ brief, tr }) {
      if (brief === null) return h('p', { className: 'pb-muted' }, tr('brief.empty'))
      const sections = brief.sections.map((section) => {
        const items = section.items.map((item, index) => h('li', {
          key: `${section.id}.${index}`,
          className: 'pb-item',
          'data-kind': item.kind ?? 'info'
        }, h('span', null, '·'), h('span', null, item.text)))
        return h('li', { key: section.id, className: 'pb-section' },
          h('h4', null, section.title),
          h('ul', { className: 'pb-sections' }, items))
      })
      return h('div', null,
        h('p', { className: 'pb-line' }, h('b', null, tr('brief')), ' ', brief.oneLine),
        h('ul', { className: 'pb-sections', style: { marginTop: '6px' } }, sections))
    }

    function Editor({ draft, setDraft, tr, onApply, onCancel, onReset }) {
      if (draft === null) return null

      const patchStage = (index, patch) => {
        setDraft((prev) => {
          if (prev === null) return prev
          const stages = prev.stages.slice()
          stages[index] = { ...stages[index], ...patch }
          return { ...prev, stages }
        })
      }

      const moveStage = (index, delta) => {
        setDraft((prev) => {
          if (prev === null) return prev
          const target = index + delta
          if (target < 0 || target >= prev.stages.length) return prev
          const stages = prev.stages.slice()
          const moved = stages[index]
          stages[index] = stages[target]
          stages[target] = moved
          return { ...prev, stages }
        })
      }

      const removeStage = (index) => {
        setDraft((prev) => prev === null ? prev : { ...prev, stages: prev.stages.filter((_, i) => i !== index) })
      }

      const addStage = () => {
        setDraft((prev) => {
          if (prev === null) return prev
          const id = `s${Date.now().toString(36)}`
          return {
            ...prev,
            stages: [...prev.stages, { id, short: tr('stage.n', { n: prev.stages.length + 1 }), title: '', status: 'pending', steps: [] }]
          }
        })
      }

      const patchStep = (stageIndex, stepIndex, patch) => {
        setDraft((prev) => {
          if (prev === null) return prev
          const stages = prev.stages.slice()
          const steps = stages[stageIndex].steps.slice()
          steps[stepIndex] = { ...steps[stepIndex], ...patch }
          stages[stageIndex] = { ...stages[stageIndex], steps }
          return { ...prev, stages }
        })
      }

      const addStep = (stageIndex) => {
        setDraft((prev) => {
          if (prev === null) return prev
          const stages = prev.stages.slice()
          const stage = stages[stageIndex]
          const steps = [...stage.steps, { id: `${stage.id}.${stage.steps.length + 1}.${Date.now().toString(36)}`, title: '', status: 'pending' }]
          stages[stageIndex] = { ...stage, steps }
          return { ...prev, stages }
        })
      }

      const removeStep = (stageIndex, stepIndex) => {
        setDraft((prev) => {
          if (prev === null) return prev
          const stages = prev.stages.slice()
          const stage = stages[stageIndex]
          stages[stageIndex] = { ...stage, steps: stage.steps.filter((_, i) => i !== stepIndex) }
          return { ...prev, stages }
        })
      }

      const moveStep = (stageIndex, stepIndex, delta) => {
        setDraft((prev) => {
          if (prev === null) return prev
          const stages = prev.stages.slice()
          const stage = stages[stageIndex]
          const target = stepIndex + delta
          if (target < 0 || target >= stage.steps.length) return prev
          const steps = stage.steps.slice()
          const moved = steps[stepIndex]
          steps[stepIndex] = steps[target]
          steps[target] = moved
          stages[stageIndex] = { ...stage, steps }
          return { ...prev, stages }
        })
      }

      return h('div', { className: 'pb-edit' },
        h('div', { className: 'pb-edit-bar' },
          h('button', { type: 'button', className: 'pb-btn', onClick: addStage }, tr('add.stage')),
          h('button', { type: 'button', className: 'pb-btn', 'data-primary': '1', onClick: onApply }, tr('apply')),
          h('button', { type: 'button', className: 'pb-btn', onClick: onCancel }, tr('cancel')),
          h('button', { type: 'button', className: 'pb-btn', onClick: onReset }, tr('reset'))),
        draft.stages.map((stage, index) => h('div', { key: stage.id, className: 'pb-row' },
          h('div', { className: 'pb-row-head' },
            h('button', { type: 'button', className: 'pb-mini', title: '↑', onClick: () => moveStage(index, -1) }, '↑'),
            h('button', { type: 'button', className: 'pb-mini', title: '↓', onClick: () => moveStage(index, 1) }, '↓'),
            h('button', { type: 'button', className: 'pb-mini', title: '✕', onClick: () => removeStage(index) }, '✕'),
            h('button', {
              type: 'button',
              className: 'pb-mini',
              title: tr('cycle'),
              onClick: () => patchStage(index, { status: NEXT[stage.status] ?? 'pending' })
            }, `${MARK[stage.status] ?? '○'} ${stage.status}`),
            h('input', {
              className: 'pb-in pb-in-short',
              value: stage.short,
              placeholder: tr('short'),
              onChange: (event) => patchStage(index, { short: event.target.value })
            }),
            h('input', {
              className: 'pb-in',
              value: stage.title,
              placeholder: tr('title.ph'),
              onChange: (event) => patchStage(index, { title: event.target.value })
            })),
          h('input', {
            className: 'pb-in',
            value: stage.output ?? '',
            placeholder: tr('output.ph'),
            onChange: (event) => patchStage(index, { output: event.target.value })
          }),
          h('input', {
            className: 'pb-in',
            value: stage.why ?? '',
            placeholder: tr('why'),
            onChange: (event) => patchStage(index, { why: event.target.value })
          }),
          stage.steps.map((step, stepIndex) => h('div', { key: step.id, className: 'pb-row-head' },
            h('button', { type: 'button', className: 'pb-mini', title: '↑', onClick: () => moveStep(index, stepIndex, -1) }, '↑'),
            h('button', { type: 'button', className: 'pb-mini', title: '↓', onClick: () => moveStep(index, stepIndex, 1) }, '↓'),
            h('button', { type: 'button', className: 'pb-mini', title: '✕', onClick: () => removeStep(index, stepIndex) }, '✕'),
            h('button', {
              type: 'button',
              className: 'pb-mini',
              title: tr('cycle'),
              onClick: () => patchStep(index, stepIndex, { status: NEXT[step.status] ?? 'pending' })
            }, MARK[step.status] ?? '○'),
            h('input', {
              className: 'pb-in',
              value: step.title,
              placeholder: tr('step.ph'),
              onChange: (event) => patchStep(index, stepIndex, { title: event.target.value })
            }))),
          h('button', { type: 'button', className: 'pb-mini', onClick: () => addStep(index) }, tr('add.step')))))
    }

    /**
     * The docked bar. `useProjection` and `sessionId` come from the slot's
     * standard props; `t` from the `locale` namespace declared at registration.
     * @param props - slot props.
     * @returns the bar, or null before anything has been published.
     */
    /**
     * Session state handed from the dock (the only slot that can read session
     * projections) to the floating note. Deliberately a plain module store
     * instead of context: `shell.overlay` renders outside every session scope.
     */
    const probeStore = {
      value: { sessionId: undefined, plan: null, brief: null, todos: [], team: null, catalog: null },
      listeners: new Set()
    }

    function publishProbe(next) {
      const previous = probeStore.value
      if (previous.sessionId === next.sessionId && previous.plan === next.plan
        && previous.brief === next.brief && previous.todos === next.todos
        && previous.team === next.team && previous.catalog === next.catalog) return
      probeStore.value = next
      for (const listener of probeStore.listeners) listener()
    }

    function useProbeValue() {
      const [, force] = useState(0)
      useEffect(() => {
        const listener = () => force((value) => value + 1)
        probeStore.listeners.add(listener)
        return () => { probeStore.listeners.delete(listener) }
      }, [])
      return probeStore.value
    }

    /** Invisible dock occupant: it exists only to read what the note cannot. */
    function PlanBoardProbe({ useProjection, sessionId }) {
      const plan = useProjection(PLAN_KEY) ?? null
      const brief = useProjection(BRIEF_KEY) ?? null
      const todos = useProjection('todos') ?? []
      const team = useProjection('agentTeam') ?? null
      const catalog = useProjection('subagentCatalog') ?? null
      useEffect(() => {
        publishProbe({ sessionId, plan, brief, todos, team, catalog })
      }, [sessionId, plan, brief, todos, team, catalog])
      return null
    }

    /** The sticky note itself, mounted once at the app overlay. */
    function PlanBoardNote({ useSessionStatus, useSessions, t }) {
      const probe = useProbeValue()
      const byId = useSessions((state) => state.byId)
      const running = useSessionStatus((snapshot) =>
        (typeof probe.sessionId === 'string' && snapshot instanceof Map
          ? snapshot.get(probe.sessionId)?.running === true
          : false))
      return h(PlanBoardPanel, { sessionId: probe.sessionId, snapshot: probe, running, byId, t })
    }

    function readPos() {
      try {
        const raw = window.localStorage.getItem(POS_KEY)
        if (raw === null) return null
        const pos = JSON.parse(raw)
        return typeof pos?.x === 'number' && typeof pos?.y === 'number' ? pos : null
      } catch {
        return null
      }
    }

    function PlanBoardPanel({ sessionId, snapshot, running, byId, t }) {
      const projectedPlan = snapshot.plan ?? null
      const projectedBrief = snapshot.brief ?? null
      const todos = snapshot.todos ?? []
      const [stored, setStored] = useState(null)
      // Three sizes: the flow itself, a quiet bar, and a dot that is simply out of the way.
      const [mode, setMode] = useState('open')
      const [pos, setPos] = useState(readPos)
      const [dragging, setDragging] = useState(false)
      const [tab, setTab] = useState('progress')
      const [draft, setDraft] = useState(null)
      const [notice, setNotice] = useState('')
      const skipClick = useRef(false)

      const tr = bindText(t)
      const plan = newer(projectedPlan, stored?.plan ?? null)
      const brief = newer(projectedBrief, stored?.brief ?? null)

      useEffect(() => {
        if (typeof sessionId !== 'string' || sessionId === '') return undefined
        let live = true
        setStored(null)
        const load = () => {
          fetch(`${ROUTE}?session=${encodeURIComponent(sessionId)}`, { credentials: 'same-origin' })
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
              if (live && data !== null && typeof data === 'object') setStored(data)
            })
            .catch(() => {})
        }
        load()
        const timer = setInterval(load, 4000)
        return () => { live = false; clearInterval(timer) }
      }, [sessionId])

      useEffect(() => {
        if (notice === '') return undefined
        const timer = setTimeout(() => setNotice(''), 4000)
        return () => clearTimeout(timer)
      }, [notice])

      const crew = crewOf(snapshot, byId)
      if (plan === null && brief === null && crew.length === 0) return null

      const ordered = stagesInOrder(plan)
      const current = currentStage(plan)
      const tally = counts(plan)
      // The plan says where the task stands; the todo list says what is being
      // done right now. The running ones hang off the running stage below.
      const doing = todos.find((todo) => todo?.status === 'in_progress')
      const live = running
        ? (typeof doing?.content === 'string' && doing.content !== '' ? doing.content : tr('live.working'))
        : tr('live.idle')
      const frame = pos === null
        ? undefined
        : { left: `${pos.x}px`, top: `${pos.y}px`, right: 'auto', bottom: 'auto' }

      const remember = (next) => {
        try { window.localStorage.setItem(POS_KEY, JSON.stringify(next)) } catch { /* private mode */ }
        setPos(next)
      }

      // The bar doubles as the drag handle: a press that does not travel still
      // toggles, a press that travels moves the card and must not toggle.
      const beginDrag = (event) => {
        if (event.button !== 0) return
        const host = event.currentTarget.closest('.pb')
        if (host === null) return
        const rect = host.getBoundingClientRect()
        const start = {
          x: event.clientX,
          y: event.clientY,
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          moved: false
        }
        let latest = null
        const move = (ev) => {
          const dx = ev.clientX - start.x
          const dy = ev.clientY - start.y
          if (!start.moved && Math.abs(dx) + Math.abs(dy) < 4) return
          start.moved = true
          setDragging(true)
          latest = {
            x: Math.round(Math.max(6, Math.min(start.left + dx, window.innerWidth - start.width - 6))),
            y: Math.round(Math.max(6, Math.min(start.top + dy, window.innerHeight - Math.min(start.height, 160) - 6)))
          }
          setPos(latest)
        }
        const up = () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
          setDragging(false)
          if (!start.moved) return
          skipClick.current = true
          if (latest !== null) remember(latest)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
      }

      const swallow = () => {
        if (!skipClick.current) return false
        skipClick.current = false
        return true
      }

      const post = (patch) => {
        if (typeof sessionId !== 'string' || sessionId === '') return
        fetch(ROUTE, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ session: sessionId, ...patch })
        }).catch(() => {})
      }

      const startEdit = () => {
        if (plan === null) return
        setDraft(clone(plan))
        setTab('edit')
        setMode('open')
      }

      const applyDraft = () => {
        if (draft === null) return
        const next = {
          ...draft,
          order: draft.stages.map((stage) => stage.id),
          updatedAt: Date.now()
        }
        setStored((prev) => ({ ...(prev ?? {}), plan: next }))
        setDraft(null)
        setNotice(tr('applied'))
        post({ plan: next })
      }

      const resetToModel = () => {
        setStored((prev) => ({ ...(prev ?? {}), plan: null }))
        setDraft(null)
        post({ plan: null })
        setNotice('')
      }

      if (mode === 'dot') {
        return h('button', {
          type: 'button',
          className: 'pb pb-dock',
          style: frame,
          'data-plan-board': '1',
          'data-mode': 'dot',
          title: plan === null ? tr('brief.empty') : plan.oneLine,
          'aria-label': tr('expand'),
          onPointerDown: beginDrag,
          onClick: () => {
            if (swallow()) return
            setMode('open')
          }
        },
          h('span', { className: 'pb-dock-inner' },
            h(Dot, { status: current?.status ?? 'pending' }),
            h('span', null, plan === null ? '—' : `${tally.done}/${ordered.length}`)))
      }

      const body = mode === 'open' ? h('div', { className: 'pb-body' },
        h('div', { className: 'pb-now' },
          h('b', null, tr('now')),
          h('span', null, current === null
            ? tr('now.none')
            : tr('now.stage', { n: ordered.indexOf(current) + 1, short: current.short })),
          running ? h('span', { className: 'pb-step-live' }, `· ${tr('now.doing')}：${live}`) : null),
        h('div', { className: 'pb-tabs' },
          h('button', {
            type: 'button',
            className: 'pb-tab',
            'data-on': tab === 'progress' ? '1' : '0',
            onClick: () => setTab('progress')
          }, tr('progress')),
          h('button', {
            type: 'button',
            className: 'pb-tab',
            'data-on': tab === 'brief' ? '1' : '0',
            onClick: () => setTab('brief')
          }, tr('brief')),
          h('button', {
            type: 'button',
            className: 'pb-tab',
            'data-on': tab === 'crew' ? '1' : '0',
            onClick: () => setTab('crew')
          }, tr('crew')),
          h('button', {
            type: 'button',
            className: 'pb-tab',
            'data-on': tab === 'edit' ? '1' : '0',
            disabled: plan === null,
            onClick: startEdit
          }, tr('edit')),
          notice === '' ? null : h('span', { className: 'pb-notice' }, notice)),
        tab === 'crew'
          ? h(CrewBlock, { crew, todos, tr })
          : tab === 'brief'
          ? h(BriefBlock, { brief, tr })
          : tab === 'edit'
            ? h(Editor, { draft, setDraft, tr, onApply: applyDraft, onCancel: () => setDraft(null), onReset: resetToModel })
            : h('div', null,
              plan === null
                ? h('p', { className: 'pb-muted' }, tr('plan.empty'))
                : h(FlowGraph, { stages: ordered, todos, current, tr }),
              plan === null || ordered.length < 2 ? null : h('div', { className: 'pb-foot' },
                h('b', null, tr('order')), ' ',
                ordered.map((stage, index) => h('span', { key: stage.id },
                  index === 0 ? '' : ' → ',
                  h('span', { style: { color: 'var(--dsw-alias-label-primary)' } }, stage.short))))))
        : null

      return h('section', {
        className: 'pb',
        style: frame,
        'data-plan-board': '1',
        'data-mode': mode,
        'data-dragging': dragging ? '1' : '0'
      },
        h('div', { className: 'pb-head' },
          h('button', {
            type: 'button',
            className: 'pb-bar',
            'aria-expanded': mode === 'open' ? 'true' : 'false',
            onPointerDown: beginDrag,
            onClick: () => {
              if (swallow()) return
              setMode((value) => (value === 'open' ? 'bar' : 'open'))
            }
          },
            plan === null ? null : h(Dot, { status: current?.status }),
            h('span', { className: 'pb-one' }, plan === null ? tr('brief.empty') : plan.oneLine),
            h('span', { className: 'pb-live', 'data-running': running ? '1' : '0', title: live },
              h('span', { className: 'pb-live-dot' }),
              h('span', { className: 'pb-live-text' }, live)),
            h('span', { className: 'pb-spine', title: ordered.map((stage) => stage.short).join(' → ') },
              ordered.map((stage, index) => h('span', {
                key: stage.id,
                className: 'pb-spine-cell',
                'data-status': stage.status
              },
                h('span', { className: 'pb-spine-dot' }),
                index === ordered.length - 1 ? null : h('span', { className: 'pb-spine-line', 'data-status': stage.status })))),
            plan === null ? null : h('span', { className: 'pb-count' }, tr('count', { done: tally.done, total: ordered.length })),
            h('span', { className: 'pb-caret' }, mode === 'open' ? '▾' : '▴')),
          h('button', {
            type: 'button',
            className: 'pb-min',
            title: tr('minimize'),
            'aria-label': tr('minimize'),
            onClick: () => setMode('dot')
          }, '▫')),
        body)
    }

    const inject = ['slots', 'locale']

    function apply(ctx) {
      if (typeof document !== 'undefined' && document.querySelector(`style[data-plugin="${STYLE_ID}"]`) === null) {
        const style = document.createElement('style')
        style.dataset.plugin = STYLE_ID
        style.dataset.pluginCss = `${STYLE_ID}/plan-board.css`
        style.textContent = CSS
        document.head.appendChild(style)
      }
      ctx.locale.register(NS, 'zh', DICT_ZH)
      ctx.locale.register(NS, 'en', DICT_EN)
      ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
        name: 'conversation.input.dock',
        id: 'plan-board-probe',
        order: 12,
        locale: NS
      }, PlanBoardProbe))
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'plan-board',
        order: 12,
        locale: NS
      }, PlanBoardNote))
    }

    return { inject, apply }
  }
})
