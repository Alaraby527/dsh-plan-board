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
    // Bumped whenever DICT_ZH / DICT_EN change. The host refuses to replace an
    // already-registered namespace, so a hot reload would otherwise keep serving
    // the old strings; a fresh namespace lets the new dictionary take over
    // without a page reload.
    const NS_VER = 'v3'
    const NS_KEY = `${NS}@${NS_VER}`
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
      'brief.one': '一句话',
      'brief.n': '{n} 条',
      'kind.ok': '可用',
      'kind.warn': '隐患',
      'kind.risk': '风险',
      'kind.info': '背景',
      'add.stage': '+ 阶段',
      'add.step': '+ 步骤',
      'apply': '应用',
      'reset': '放弃改动',
      'applied': '已应用 · 下一轮对话会带上这版',
      'short': '短名',
      'title.ph': '这一阶段要达成什么',
      'output.ph': '做完你手上会多出什么',
      'step.ph': '具体做什么',
      'edit.dirty': '已改 {n} 个阶段',
      'edit.clean': '还没有改动',
      'edit.applyHint': '把改动交给 AI，它会按你的版本继续',
      'edit.resetHint': '丢掉这次的修改，回到当前版本',
      'edit.empty': '编辑已关闭',
      'edit.begin': '开始编辑',
      'edit.up': '上移',
      'edit.down': '下移',
      'edit.del': '删掉',
      'edit.delStage': '删掉这个阶段',
      'edit.undo': '撤销删除',
      'edit.drag': '按住拖动排序',
      'edit.expand': '展开细节',
      'edit.collapse': '收起细节',
      'cycle': '切换状态：待办 → 进行中 → 完成 → 卡住',
      'count': '{done}/{total} 阶段',
      'live.working': '运行中',
      'live.idle': '已停下',
      'now': '现在',
      'now.stage': '第 {n} 阶段 · {short}',
      'now.doing': '正在做',
      'now.noPlan': '还没有计划',
      'now.head': '在流程开头',
      'now.after': '在「{title}」之后',
      'now.next': '下一个：{title}',
      'now.allDone': '全部阶段已完成',
      'todos': '任务',
      'expand': '展开计划板',
      'minimize': '收成一个点',
      'todos.more': '还有 {n} 项待办',
      'crew': '分工',
      'crew.root': '我',
      'crew.me': '主会话',
      'crew.member': '团队',
      'crew.child': '子 agent',
      'crew.doing': '正在做',
      'crew.role': '负责',
      'crew.me.role': '统筹、拆活、验收',
      'crew.none': '这个会话没有别的智能体——没开团队，也没派子 agent。',
      'crew.solo': '眼下只有主会话这一张卡；开了团队或派了子 agent，这里会多出对应的卡。',
      'crew.none.task': '还没派活',
      'crew.more': '还有 {n} 个 · 展开',
      'crew.less': '收起',
      'crew.state.active': '运行中',
      'crew.state.waiting': '待办',
      'crew.state.done': '已完成',
      'crew.state.idle': '待命',
      'crew.meter.task': '{done}/{total} 项',
      'crew.meter.stage': '{done}/{total} 阶段',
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
      'brief.one': 'In one line',
      'brief.n': '{n} items',
      'kind.ok': 'works',
      'kind.warn': 'fragile',
      'kind.risk': 'at risk',
      'kind.info': 'background',
      'add.stage': '+ Stage',
      'add.step': '+ Step',
      'apply': 'Apply',
      'reset': 'Discard changes',
      'applied': 'Applied · the next turn carries this version',
      'short': 'Short name',
      'title.ph': 'What this stage achieves',
      'output.ph': 'What you hold when it is done',
      'step.ph': 'What is done here',
      'edit.dirty': '{n} stages changed',
      'edit.clean': 'No changes yet',
      'edit.applyHint': 'Send these edits to the AI so it continues from your version',
      'edit.resetHint': 'Throw away these edits and go back to the current version',
      'edit.empty': 'Editing is closed',
      'edit.begin': 'Start editing',
      'edit.up': 'Move up',
      'edit.down': 'Move down',
      'edit.del': 'Remove',
      'edit.delStage': 'Remove this stage',
      'edit.undo': 'Undo remove',
      'edit.drag': 'Drag to reorder',
      'edit.expand': 'Show details',
      'edit.collapse': 'Hide details',
      'cycle': 'Cycle: pending → active → done → blocked',
      'count': '{done}/{total} stages',
      'live.working': 'Running',
      'live.idle': 'Idle',
      'now': 'Now',
      'now.stage': 'Stage {n} · {short}',
      'now.doing': 'Doing',
      'now.noPlan': 'No plan yet',
      'now.head': 'At the top of the flow',
      'now.after': 'After “{title}”',
      'now.next': 'Next: {title}',
      'now.allDone': 'All stages done',
      'todos': 'Tasks',
      'expand': 'Open the plan board',
      'minimize': 'Shrink to a dot',
      'todos.more': '{n} more tasks',
      'crew': 'Crew',
      'crew.root': 'me',
      'crew.me': 'lead',
      'crew.member': 'team',
      'crew.child': 'subagent',
      'crew.doing': 'working on',
      'crew.role': 'scope',
      'crew.me.role': 'plans, splits, reviews',
      'crew.none': 'No other agents in this session — no team, no subagents.',
      'crew.solo': 'Only the main session is on the board; a team or subagents add more cards.',
      'crew.none.task': 'no task yet',
      'crew.more': '{n} more · show',
      'crew.less': 'fold',
      'crew.state.active': 'working',
      'crew.state.waiting': 'queued',
      'crew.state.done': 'done',
      'crew.state.idle': 'idle',
      'crew.meter.task': '{done}/{total} tasks',
      'crew.meter.stage': '{done}/{total} stages',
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
.pb-now { display: flex; gap: 6px; align-items: baseline; margin: 8px 0 8px; padding: 4px 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; color: var(--dsw-alias-label-secondary); }
.pb-now b { color: var(--dsw-alias-label-primary); font-weight: 500; }
.pb-step-live { color: var(--dsw-alias-brand-primary); }
@keyframes pb-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .2; } }
.pb-caret { flex: 0 0 auto; order: 2; color: var(--dsw-alias-label-secondary); }
.pb-body { flex: 1 1 auto; border-top: 1px solid var(--dsw-alias-border-l1); overflow: auto; padding: 0 12px 12px; }
.pb-tabs { position: sticky; top: 0; z-index: 2; display: flex; gap: 4px; margin: 0 -12px 8px; padding: 6px 12px 4px; background: var(--dsw-alias-bg-layer-1); }
.pb-tab { padding: 2px 8px; border: 1px solid transparent; border-radius: 6px; background: none; color: var(--dsw-alias-label-secondary); font: inherit; cursor: pointer; }
.pb-tab[data-on="1"] { border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.pb-tab-badge { margin-left: 4px; color: var(--dsw-alias-state-error-primary); font-size: 10px; font-weight: 600; font-variant-numeric: tabular-nums; }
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
.pb-anchor .pb-node { cursor: default; }
.pb-anchor .pb-node-tasks { border-left-color: var(--dsw-alias-brand-primary); }
.pb-node-tag[data-kind="anchor"] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.pb-step-idle { color: var(--dsw-alias-label-secondary); }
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
.pb-brief { display: flex; flex-direction: column; gap: 8px; }
.pb-brief-one { padding: 6px 8px; border-left: 3px solid var(--dsw-alias-border-l2); border-radius: 6px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); }
.pb-brief-cap { display: block; margin-bottom: 1px; font-size: 10px; color: var(--dsw-alias-label-secondary); }
.pb-brief-one p { margin: 0; color: var(--dsw-alias-label-primary); font-weight: 500; }
.pb-tally { display: flex; flex-wrap: wrap; gap: 5px; }
.pb-tally-chip { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; font-size: 10px; color: var(--dsw-alias-label-secondary); }
.pb-tally-chip b { color: var(--dsw-alias-label-primary); font-weight: 600; font-variant-numeric: tabular-nums; }
.pb-tally-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.pb-tally-chip[data-kind="ok"] .pb-tally-dot { background: var(--dsw-alias-state-success-primary); }
.pb-tally-chip[data-kind="warn"] .pb-tally-dot { background: var(--dsw-alias-state-warn-primary); }
.pb-tally-chip[data-kind="risk"] .pb-tally-dot { background: var(--dsw-alias-state-error-primary); }
.pb-tally-chip[data-kind="risk"] { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, transparent); }
.pb-tally-chip[data-kind="risk"] b { color: var(--dsw-alias-state-error-primary); }
.pb-brief-list { display: flex; flex-direction: column; gap: 6px; }
.pb-bcard { padding: 5px 7px 6px; border: 1px solid var(--dsw-alias-border-l2); border-left-width: 4px; border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent); }
.pb-bcard[data-accent="warn"] { border-left-color: var(--dsw-alias-state-warn-primary); }
.pb-bcard[data-accent="risk"] { border-left-color: var(--dsw-alias-state-error-primary); }
.pb-bcard-head { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; width: 100%; margin: 0 0 3px; padding: 0; border: 0; background: none; color: inherit; font: inherit; font-size: 12px; font-weight: 600; text-align: left; cursor: pointer; }
.pb-bcard[data-open="0"] .pb-bcard-head { margin-bottom: 0; }
.pb-bcard-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pb-bcard-count { flex: 0 0 auto; font-size: 10px; font-weight: 400; color: var(--dsw-alias-label-secondary); }
.pb-bcard-caret { flex: 0 0 auto; color: var(--dsw-alias-label-secondary); font-size: 10px; }
.pb-item { display: flex; gap: 6px; padding: 2px 4px; border-radius: 5px; color: var(--dsw-alias-label-primary); }
.pb-item[data-kind="info"] { color: var(--dsw-alias-label-secondary); }
.pb-item[data-kind="warn"] { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent); }
.pb-item[data-kind="risk"] { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); }
.pb-item-text { flex: 1 1 auto; min-width: 0; }
.pb-lead { font-weight: 600; }
.pb-badge { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 14px; height: 14px; margin-top: 2px; border-radius: 4px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); color: var(--dsw-alias-label-primary); font-size: 9px; line-height: 1; }
.pb-item[data-kind="info"] .pb-badge { background: none; color: var(--dsw-alias-label-secondary); }
.pb-e { display: flex; flex-direction: column; gap: 4px; }
.pb-e-bar { position: sticky; top: 0; z-index: 3; display: flex; flex-direction: row; flex-wrap: nowrap; align-items: center; gap: 6px; width: 100%; box-sizing: border-box; margin: 0 -12px 4px; padding: 5px 12px; background: var(--dsw-alias-bg-layer-1); border-bottom: 1px solid var(--dsw-alias-border-l1); }
.pb-e-bar[data-undo="1"] { top: 34px; z-index: 2; }
.pb-e-dirty { flex: 0 1 auto; min-width: 0; font-size: 10px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pb-e-dirty[data-dirty="1"] { color: var(--dsw-alias-brand-primary); }
.pb-e-grow { flex: 1 1 auto; min-width: 0; }
.pb-e-btn { flex: 0 0 auto; padding: 1px 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: none; color: var(--dsw-alias-label-primary); font: inherit; font-size: 11px; white-space: nowrap; cursor: pointer; }
.pb-e-btn:hover { background: var(--dsw-alias-bg-layer-2); }
.pb-e-btn[data-primary="1"] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.pb-e-btn:disabled { opacity: .4; cursor: default; }
.pb-e-cards { display: flex; flex-direction: column; gap: 4px; width: 100%; box-sizing: border-box; }
.pb-e-card { display: block; width: 100%; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }
.pb-e-card[data-open="1"] { border-color: var(--dsw-alias-border-l2); }
.pb-e-card[data-drag="1"] { opacity: .45; }
.pb-e-line { display: flex; flex-direction: row; flex-wrap: nowrap; align-items: center; gap: 4px; width: 100%; box-sizing: border-box; padding: 3px 4px; }
.pb-e-grip { flex: 0 0 10px; width: 10px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1; text-align: center; cursor: grab; opacity: .5; user-select: none; }
.pb-e-grip:hover { opacity: 1; }
.pb-e-grip:active { cursor: grabbing; }
.pb-e-idx { flex: 0 0 auto; min-width: 12px; font-size: 10px; line-height: 1.4; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; text-align: right; }
.pb-e-dot { flex: 0 0 9px; width: 9px; height: 9px; padding: 0; border: 1.5px solid var(--dsw-alias-border-l2); border-radius: 50%; background: none; cursor: pointer; }
.pb-e-dot[data-status="active"] { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.pb-e-dot[data-status="done"] { background: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }
.pb-e-dot[data-status="blocked"] { background: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.pb-e-in { flex: 1 1 0; width: 0; min-width: 0; box-sizing: border-box; padding: 1px 5px; border: 1px solid transparent; border-radius: 5px; background: none; color: var(--dsw-alias-label-primary); font: inherit; }
.pb-e-in:hover { border-color: var(--dsw-alias-border-l2); }
.pb-e-in:focus { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-base); outline: none; }
.pb-e-short { flex: 0 0 52px; width: 52px; font-weight: 600; }
.pb-e-title { flex: 1 1 0; width: 0; }
.pb-e-title-text { flex: 1 1 0; width: 0; min-width: 0; box-sizing: border-box; padding: 1px 5px; border: 1px solid transparent; border-radius: 5px; background: none; color: inherit; font: inherit; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: text; }
.pb-e-title-text:hover { border-color: var(--dsw-alias-border-l2); }
.pb-e-twist { flex: 0 0 16px; width: 16px; padding: 0; border: none; background: none; color: var(--dsw-alias-label-secondary); font: inherit; line-height: 1; text-align: center; cursor: pointer; }
.pb-e-twist:hover { color: var(--dsw-alias-label-primary); }
.pb-e-detail { display: flex; flex-direction: column; flex-wrap: nowrap; gap: 3px; width: 100%; box-sizing: border-box; padding: 0 4px 5px 16px; }
.pb-e-field { display: flex; flex-direction: row; flex-wrap: nowrap; align-items: center; gap: 4px; width: 100%; box-sizing: border-box; }
.pb-e-label { flex: 0 0 auto; white-space: nowrap; font-size: 10px; color: var(--dsw-alias-label-secondary); }
.pb-e-steps { display: flex; flex-direction: column; gap: 1px; margin-top: 2px; width: 100%; box-sizing: border-box; }
.pb-e-step { display: flex; flex-direction: row; flex-wrap: nowrap; align-items: center; gap: 4px; width: 100%; box-sizing: border-box; }
.pb-e-del { flex: 0 0 14px; width: 14px; padding: 0; border: none; background: none; color: var(--dsw-alias-label-secondary); font: inherit; line-height: 1; text-align: center; cursor: pointer; opacity: 0; }
.pb-e-step:hover .pb-e-del { opacity: .7; }
.pb-e-del:hover { color: var(--dsw-alias-state-error-primary); opacity: 1; }
.pb-e-acts { display: flex; flex-direction: row; flex-wrap: wrap; align-items: center; gap: 10px; padding: 3px 4px 0 16px; }
.pb-e-act { flex: 0 0 auto; padding: 0; border: none; background: none; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 10px; white-space: nowrap; cursor: pointer; }
.pb-e-act:hover { color: var(--dsw-alias-label-primary); }
.pb-e-empty { margin: 12px 0 8px; text-align: center; }
.pb-e-act:disabled { opacity: .35; cursor: default; }
.pb-e-act[data-danger="1"]:hover { color: var(--dsw-alias-state-error-primary); }
.pb-e-add { flex: 0 0 auto; align-self: flex-start; padding: 1px 6px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 6px; background: none; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 10px; white-space: nowrap; cursor: pointer; }
.pb-e-add:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-label-secondary); }
.pb-e-addstage { flex: 0 0 auto; align-self: flex-start; margin-top: 2px; }
.pb-add-stage { margin-top: 2px; }
.pb-head { display: flex; align-items: stretch; }
.pb-bar { flex: 1 1 auto; min-width: 0; touch-action: none; cursor: grab; }
.pb[data-dragging="1"] .pb-bar { cursor: grabbing; }
.pb-min { flex: 0 0 auto; padding: 0 8px; border: none; border-left: 1px solid var(--dsw-alias-border-l1); background: none; color: var(--dsw-alias-label-secondary); font: inherit; line-height: 1; cursor: pointer; }
.pb-min:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.pb-dock { width: auto; min-width: 0; max-height: none; border: none; background: none; box-shadow: none; overflow: visible; touch-action: none; cursor: grab; }
.pb-dock-inner { display: flex; align-items: center; gap: 4px; padding: 4px 9px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 11px; line-height: 1.4; box-shadow: 0 6px 18px rgba(0, 0, 0, .16); }
.pb-dock:hover .pb-dock-inner { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.pb-map { display: flex; flex-direction: column; }
.pb-map-root { position: relative; padding: 6px 9px 7px; border: 1px solid var(--dsw-alias-brand-primary); border-radius: 9px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, transparent); }
.pb-map-root::after { content: ''; position: absolute; left: 4px; bottom: -8px; width: 1.5px; height: 8px; background: var(--dsw-alias-border-l2); }
.pb-map-top { display: flex; align-items: center; gap: 5px; }
.pb-map-name { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.pb-map-sub { margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.pb-map-tally { display: flex; flex-wrap: wrap; gap: 3px 9px; margin: 9px 0 0 2px; color: var(--dsw-alias-label-secondary); font-size: 10px; }
.pb-map-tally span { display: inline-flex; align-items: center; gap: 3px; }
.pb-map-tally i { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.pb-map-tally span[data-s="active"] i { background: var(--dsw-alias-brand-primary); }
.pb-map-tally span[data-s="done"] i { background: var(--dsw-alias-state-success-primary); }
.pb-map-tally span[data-s="waiting"] i { box-sizing: border-box; border: 1px solid var(--dsw-alias-label-secondary); background: none; }
.pb-tree { position: relative; margin: 7px 0 0; padding: 0 0 0 16px; list-style: none; }
.pb-tree::before { content: ''; position: absolute; left: 5px; top: 0; bottom: 10px; width: 1.5px; background: var(--dsw-alias-border-l2); }
.pb-tnode { position: relative; margin: 0 0 4px; }
.pb-tnode::before { content: ''; position: absolute; left: -11px; top: 8px; width: 11px; height: 10px; border-left: 1.5px solid var(--dsw-alias-border-l2); border-bottom: 1.5px solid var(--dsw-alias-border-l2); border-bottom-left-radius: 7px; }
.pb-tnode[data-status="active"]::before { border-color: var(--dsw-alias-brand-primary); }
.pb-tnode[data-status="done"]::before { border-color: var(--dsw-alias-state-success-primary); }
.pb-thead { display: flex; align-items: center; gap: 5px; }
.pb-thead-name { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.pb-tnode[data-status="done"] .pb-thead-name { color: var(--dsw-alias-label-secondary); font-weight: 500; }
.pb-tleaves { position: relative; margin: 1px 0 0 3px; padding-left: 11px; }
.pb-tleaves::before { content: ''; position: absolute; left: 2px; top: 0; bottom: 7px; width: 1px; background: var(--dsw-alias-border-l1); }
.pb-tleaf { position: relative; padding: 1px 0; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.45; }
.pb-tleaf::before { content: ''; position: absolute; left: -9px; top: 0; bottom: 50%; width: 8px; border-left: 1px solid var(--dsw-alias-border-l1); border-bottom: 1px solid var(--dsw-alias-border-l1); border-bottom-left-radius: 5px; }
.pb-tleaf b { color: var(--dsw-alias-label-primary); font-weight: 500; }
.pb-tleaf[data-live="1"] b { color: var(--dsw-alias-brand-primary); }
.pb-tleaf .pb-meter { margin: 1px 0 0; }
.pb-tmore { align-self: flex-start; margin: 1px 0 0 16px; padding: 1px 7px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 999px; background: none; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; cursor: pointer; }
.pb-tmore:hover { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.pb-crew-note { margin: 8px 0 0 2px; }
.pb-agent-tag { flex: 0 0 auto; padding: 0 5px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; font-size: 10px; color: var(--dsw-alias-label-secondary); }
.pb-agent-state { flex: 0 0 auto; margin-left: auto; font-size: 10px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.pb-agent-state[data-status="active"] { color: var(--dsw-alias-brand-primary); }
.pb-agent-state[data-status="done"] { color: var(--dsw-alias-state-success-primary); }
.pb-meter { display: flex; align-items: center; gap: 6px; margin-top: 5px; color: var(--dsw-alias-label-secondary); font-size: 10px; }
.pb-meter-track { flex: 1 1 auto; height: 4px; border-radius: 2px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 14%, transparent); overflow: hidden; }
.pb-meter-fill { display: block; height: 100%; border-radius: 2px; background: var(--dsw-alias-brand-primary); }
.pb-meter-fill[data-done="1"] { background: var(--dsw-alias-state-success-primary); }
.pb-meter-n { flex: 0 0 auto; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pb-notice { color: var(--dsw-alias-state-success-primary); }
.pb-muted { color: var(--dsw-alias-label-secondary); }
`

    function fill(template, params) {
      return String(template).replace(/\{(\w+)\}/g, (whole, key) =>
        params[key] === undefined ? whole : String(params[key]))
    }

    function bindText(t) {
      return (key, params) => {
        const translated = typeof t === 'function' ? t(key) : key
        // A hot-reloaded build can find its namespace still owned by a stale
        // dictionary; echoing the key back means "no entry", so the dictionaries
        // shipped in this build answer instead of raw `crew.summary` on screen.
        const text = translated === key ? (DICT_ZH[key] ?? DICT_EN[key] ?? key) : translated
        return params === undefined ? text : fill(text, params)
      }
    }

    function stagesInOrder(plan) {
      if (plan === null || !Array.isArray(plan.stages)) return []
      const byId = new Map(plan.stages.map((stage) => [stage.id, stage]))
      const ordered = (plan.order ?? []).map((id) => byId.get(id)).filter((stage) => stage !== undefined)
      return [...ordered, ...plan.stages.filter((stage) => !(plan.order ?? []).includes(stage.id))]
    }

    /**
     * The stage the task is standing in, or null when no stage is marked. The
     * conversation is never outside the plan: when nothing is marked active the
     * board anchors it to the boundary between the last finished step and the
     * next one (see `anchorOf`), and only an active stage carries live tasks.
     * When several are marked active, the earliest in order wins (going back to
     * stage 1 means stage 1 is where you stand).
     */
    function currentStage(plan) {
      const stages = stagesInOrder(plan)
      const active = stages.filter((stage) => stage.status === 'active')
      return active.length === 0 ? null : active[0]
    }

    /** A label short enough for a flow column. */
    function clamp(text, limit) {
      const value = typeof text === 'string' ? text.trim() : ''
      return value.length <= limit ? value : `${value.slice(0, limit - 1)}…`
    }

    /**
     * Where the conversation stands when no stage is active: always between the
     * last finished step and the next one — the work is inserted into the plan,
     * never outside it. Steps decide first, because that is the granularity the
     * user reads; a plan without steps falls back to its stages.
     * @param stages - ordered stages.
     * @returns `{through, after, next}`: the stage index the anchor follows
     * (-1 for the head of the flow), and the labels on either side of it.
     */
    function anchorOf(stages) {
      const flat = []
      for (let i = 0; i < stages.length; i++) {
        const steps = Array.isArray(stages[i].steps) ? stages[i].steps : []
        for (let j = 0; j < steps.length; j++) flat.push({ stage: stages[i], stageIndex: i, step: steps[j] })
      }
      if (flat.length === 0) {
        const done = stages.filter((stage) => stage.status === 'done')
        const after = done.length === 0 ? null : done[done.length - 1]
        const next = stages.find((stage) => stage.status !== 'done') ?? null
        return {
          through: after === null ? -1 : stages.indexOf(after),
          after: after === null ? null : after.short,
          next: next === null ? null : next.short
        }
      }
      let last = -1
      for (let i = flat.length - 1; i >= 0; i--) {
        if (flat[i].step.status === 'done') { last = i; break }
      }
      const after = last === -1 ? null : flat[last]
      const next = flat.slice(last + 1).find((entry) => entry.step.status !== 'done') ?? null
      return {
        through: after === null ? -1 : after.stageIndex,
        after: after === null ? null : after.step.title,
        next: next === null ? null : next.step.title
      }
    }

    function liveQueue(todos) {
      return todos.filter((todo) => todo?.status === 'in_progress')
        .concat(todos.filter((todo) => todo?.status === 'pending'))
    }

    function TaskList({ queue, tr }) {
      if (queue.length === 0) return null
      const shown = queue.slice(0, 4)
      const rest = queue.length - shown.length
      return h('ul', { className: 'pb-steps pb-node-tasks' },
        shown.map((todo, index) => h('li', { key: `${index}:${todo.status}:${todo.content}`, 'data-status': TODO_STATE[todo.status] ?? 'pending' },
          h(Dot, { status: TODO_STATE[todo.status] ?? 'pending' }),
          h('span', null, todo.content))),
        rest <= 0 ? null : h('li', { 'data-more': '1' },
          h('span', { className: 'pb-muted' }, tr('todos.more', { n: rest }))))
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
     * conversation is always somewhere in that flow: an active stage carries the
     * live tasks, and with no active stage the same list hangs off an anchor row
     * inserted between the last finished stage and the next one.
     */
    function FlowGraph({ stages, todos, current, tr, onEdit }) {
      const [focus, setFocus] = useState(current?.id ?? null)
      const queue = liveQueue(todos)
      const anchor = current === null && stages.length > 0 ? anchorOf(stages) : null
      const anchorRow = anchor === null ? null
        : h('li', { key: 'anchor', className: 'pb-row pb-anchor', 'data-status': 'active' },
          h('span', { className: 'pb-link', 'data-status': anchor.through === -1 ? 'pending' : 'done', 'aria-hidden': 'true' }),
          h('div', { className: 'pb-node', 'data-status': 'active' },
            h('span', { className: 'pb-node-idx' }, '·'),
            h(Dot, { status: 'active' }),
            h('span', { className: 'pb-node-text' },
              h('span', { className: 'pb-node-short' }, tr('now')),
              h('span', { className: 'pb-node-title' },
                anchor.after === null ? tr('now.head') : tr('now.after', { title: clamp(anchor.after, 22) }))),
            anchor.next === null ? null : h('span', { className: 'pb-node-tag', 'data-kind': 'anchor' },
              tr('now.next', { title: clamp(anchor.next, 10) }))),
          h(TaskList, { queue, tr }))
      const rows = []
      stages.forEach((stage, index) => {
        const previous = index === 0 ? null : stages[index - 1]
        const open = focus === stage.id
        const isCurrent = current !== null && current.id === stage.id
        rows.push(h('li', { key: stage.id, className: 'pb-row', 'data-status': stage.status },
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
            title: onEdit === undefined ? undefined : tr('edit'),
            onClick: () => setFocus(open ? null : stage.id),
            onDoubleClick: onEdit === undefined ? undefined : () => onEdit(stage.id)
          },
            h('span', { className: 'pb-node-idx' }, String(index + 1)),
            h(Dot, { status: stage.status }),
            h('span', { className: 'pb-node-text' },
              h('span', { className: 'pb-node-short' }, stage.short),
              h('span', { className: 'pb-node-title' }, stage.title)),
            stage.steps.length === 0 ? null : h('span', { className: 'pb-node-tag' }, `${stage.steps.filter((step) => step.status === 'done').length}/${stage.steps.length}`),
            isCurrent ? h('span', { className: 'pb-node-tag', 'data-kind': 'now' }, tr('now')) : null),
          open ? h('div', { className: 'pb-node-body' },
            stage.output === undefined ? null : h('p', { className: 'pb-line' },
              h('b', null, tr('output')), ' ', stage.output),
            stage.why === undefined ? null : h('p', { className: 'pb-line' },
              h('b', null, tr('why')), ' ', stage.why),
            stage.steps.length === 0 ? null : h('ul', { className: 'pb-steps' },
              stage.steps.map((step) => h('li', { key: step.id, 'data-status': step.status },
                h(Dot, { status: step.status }),
                h('span', null, step.title))))) : null,
          isCurrent ? h(TaskList, { queue, tr }) : null))
        if (anchor !== null && anchor.through === index) rows.push(anchorRow)
      })
      if (anchor !== null && anchor.through === -1) rows.unshift(anchorRow)
      return h('ol', { className: 'pb-flow' }, rows)
    }

    const TODO_STATE = { completed: 'done', in_progress: 'active', pending: 'pending' }

    /** A parent catalog label carries its team: `agent-teams:<team>:<member>`. */
    const TEAM_LABEL = /^agent-teams:([^:]+):([^:]+)$/

    /** Titles that restate the prompt envelope instead of describing the work. */
    const SCAFFOLD = /^(工作目录|Working directory|You are|你是|你的任务|Your task|任务[:：])/i

    /** The session title is the only trace of an assignment when an agent holds no card. */
    function roleFromTitle(title) {
      if (typeof title !== 'string') return undefined
      const line = title.split('\n')[0].trim()
      if (line.length < 6 || SCAFFOLD.test(line)) return undefined
      return line.length > 36 ? `${line.slice(0, 35)}…` : line
    }

    /** Cards are read in order of who is moving: running, queued, idle, finished. */
    const CREW_ORDER = { active: 0, waiting: 1, idle: 2, done: 3 }

    /**
     * The division of labour, answered per agent in the order the reader asks it:
     * what it is here for, what it is on right now, how far it got. The team
     * board is the only place a division of labour actually exists, so an agent
     * holding no card says exactly that instead of an empty `0/0` that looks
     * like data.
     * @param snapshot - probe payload.
     * @param byId - session summaries, for names and liveness.
     * @param tr - translator bound to the card's locale.
     * @param running - whether the parent session itself is running.
     */
    function crewOf(snapshot, byId, tr, running) {
      const catalog = Array.isArray(snapshot?.catalog) ? snapshot.catalog : []
      const tasks = Array.isArray(snapshot?.team?.tasks) ? snapshot.team.tasks : []
      const todos = Array.isArray(snapshot?.todos) ? snapshot.todos : []
      const board = tasks.filter((task) => task !== null && typeof task === 'object' && task.status !== 'deleted')
      const rowOf = (id) => (byId === null || byId === undefined ? undefined : byId[id])
      const mineOf = (id, name) => board.filter((task) => task.ownerId === id
        || (task.ownerId == null && typeof name === 'string' && task.ownerName === name))

      const lane = (id, entry) => {
        const row = rowOf(id)
        const mine = mineOf(id, entry?.name)
        const live = mine.find((task) => task.status === 'in_progress')
        const done = mine.filter((task) => task.status === 'completed').length
        const subjects = mine
          .map((task) => task.subject)
          .filter((subject) => typeof subject === 'string' && subject !== '')
        const team = typeof entry?.label === 'string' ? TEAM_LABEL.exec(entry.label) : null
        const name = entry?.name ?? (team === null ? undefined : team[2]) ?? row?.displayTitle ?? String(id)
        const isRunning = row?.running === true
        return {
          id: String(id),
          name: String(name),
          tag: team === null ? tr('crew.child') : tr('crew.member'),
          // A live card proves the agent is working even when the session row
          // has not caught up yet, so it outranks the liveness flag.
          state: isRunning || live !== undefined ? 'active'
            : mine.length > 0 && done === mine.length ? 'done'
              : mine.length > 0 ? 'waiting' : 'idle',
          running: isRunning,
          role: subjects.length > 0
            ? subjects.join('、')
            : (roleFromTitle(row?.displayTitle) ?? tr('crew.none.task')),
          doing: live === undefined ? undefined : live.subject,
          done,
          total: mine.length,
          meter: mine.length === 0 ? undefined : tr('crew.meter.task', { done, total: mine.length })
        }
      }

      // No catalog (older session, or children already gone): whoever owns a
      // card on the team board is still a real division of labour.
      const fromBoard = () => {
        const seen = new Map()
        for (const task of board) {
          const key = task.ownerId ?? task.ownerName
          if (key === undefined || key === null) continue
          if (!seen.has(key)) seen.set(key, { id: key, name: task.ownerName })
        }
        return [...seen.values()].map((entry) => lane(entry.id, entry))
      }

      const agents = (catalog.length > 0
        ? catalog.filter((entry) => entry.mode !== 'external').map((entry) => lane(entry.id, entry))
        : fromBoard())
        .sort((left, right) => (CREW_ORDER[left.state] ?? 9) - (CREW_ORDER[right.state] ?? 9))

      const stages = stagesInOrder(snapshot?.plan ?? null)
      const doneStages = stages.filter((stage) => stage.status === 'done').length
      const current = currentStage(snapshot?.plan ?? null)
      const doing = todos.find((todo) => todo?.status === 'in_progress')
      const doneTodos = todos.filter((todo) => todo?.status === 'completed').length
      const me = {
        id: 'me',
        name: tr('crew.root'),
        tag: tr('crew.me'),
        state: running ? 'active' : 'idle',
        running,
        role: tr('crew.me.role'),
        doing: typeof doing?.content === 'string' && doing.content !== ''
          ? doing.content
          : (current !== null && current !== undefined && current.status === 'active'
            ? tr('now.stage', { n: stages.indexOf(current) + 1, short: current.short })
            : undefined),
        done: doneStages,
        total: stages.length,
        meter: stages.length === 0 ? undefined : tr('crew.meter.stage', { done: doneStages, total: stages.length }),
        extra: todos.length === 0 ? undefined : tr('crew.meter.task', { done: doneTodos, total: todos.length })
      }

      return {
        me,
        agents,
        running: agents.filter((agent) => agent.running).length + (running ? 1 : 0)
      }
    }

    /** How many agent branches the map opens with before folding the rest. */
    const CREW_FOLD = 5

    /**
     * The crew as a mind map: the session is the root, every agent that actually
     * holds work is a branch off one trunk, and each branch carries its own
     * leaves — what it owns, what it is on, how far it got. An agent with nothing
     * assigned is not drawn at all: an empty branch is not a division of labour,
     * it is a list of things that have not happened yet.
     */
    function CrewBlock({ crew, tr }) {
      const { me, agents } = crew
      const [showAll, setShowAll] = useState(false)
      if (me === null && agents.length === 0) return h('p', { className: 'pb-muted' }, tr('crew.none'))

      // A branch earns its place by holding a card, or by being busy right now.
      const busy = agents.filter((agent) => agent.total > 0 || agent.running)
      const shown = showAll ? busy : busy.slice(0, CREW_FOLD)
      const hidden = busy.length - shown.length
      const tally = (state) => busy.filter((agent) => agent.state === state).length

      const leaf = (key, label, text, live) => h('div', {
        key,
        className: 'pb-tleaf',
        'data-live': live === true ? '1' : '0'
      }, label, ' ', h('b', null, text))

      const branch = (agent) => h('li', {
        key: agent.id,
        className: 'pb-tnode',
        'data-status': agent.state
      },
        h('div', { className: 'pb-thead' },
          h(Dot, { status: agent.state === 'active' ? 'active' : agent.state === 'done' ? 'done' : 'pending' }),
          h('span', { className: 'pb-thead-name' }, agent.name),
          agent.tag === undefined ? null : h('span', { className: 'pb-agent-tag' }, agent.tag),
          h('span', { className: 'pb-agent-state', 'data-status': agent.state },
            tr(`crew.state.${agent.state}`))),
        h('div', { className: 'pb-tleaves' },
          leaf('role', tr('crew.role'), agent.role, false),
          agent.doing === undefined || agent.doing === agent.role
            ? null
            : leaf('doing', tr('crew.doing'), agent.doing, agent.running),
          agent.meter === undefined ? null : h('div', { key: 'meter', className: 'pb-tleaf' },
            h('span', { className: 'pb-meter' },
              h('span', { className: 'pb-meter-track' },
                h('span', {
                  className: 'pb-meter-fill',
                  'data-done': agent.total > 0 && agent.done === agent.total ? '1' : '0',
                  style: { width: `${agent.total === 0 ? 0 : Math.round((agent.done / agent.total) * 100)}%` }
                })),
              h('span', { className: 'pb-meter-n' }, agent.meter),
              agent.extra === undefined ? null : h('span', { className: 'pb-meter-n' }, agent.extra)))))

      const root = me === null ? null : h('div', { className: 'pb-map-root' },
        h('div', { className: 'pb-map-top' },
          h(Dot, { status: me.running ? 'active' : 'pending' }),
          h('span', { className: 'pb-map-name' }, me.name),
          h('span', { className: 'pb-agent-tag' }, me.tag),
          h('span', { className: 'pb-agent-state', 'data-status': me.state }, tr(`crew.state.${me.state}`))),
        h('div', { className: 'pb-map-sub' },
          me.role,
          me.doing === undefined ? null : ` · ${tr('crew.doing')} ${me.doing}`,
          me.meter === undefined ? null : ` · ${me.meter}`))

      return h('div', { className: 'pb-map' },
        root,
        busy.length === 0
          ? h('p', { className: 'pb-muted pb-crew-note' }, tr('crew.solo'))
          : h('div', { className: 'pb-map-tally' },
            ['active', 'waiting', 'done', 'idle']
              .filter((state) => tally(state) > 0)
              .map((state) => h('span', { key: state, 'data-s': state },
                h('i'), tr(`crew.state.${state}`), ` ${tally(state)}`))),
        shown.length === 0 ? null : h('ul', { className: 'pb-tree' }, shown.map(branch)),
        hidden > 0
          ? h('button', { type: 'button', className: 'pb-tmore', onClick: () => setShowAll(true) },
            tr('crew.more', { n: hidden }))
          : null,
        showAll && busy.length > CREW_FOLD
          ? h('button', { type: 'button', className: 'pb-tmore', onClick: () => setShowAll(false) }, tr('crew.less'))
          : null)
    }

    /** Rail mark per fact kind: the column of badges is read before the text. */
    const KIND_MARK = { ok: '✓', warn: '!', risk: '✕', info: '·' }

    /** Tally order: what can bite first, then what is merely true. */
    const KIND_ORDER = ['risk', 'warn', 'ok', 'info']

    /** A fact earns a spot above the fold when it is fragile or already broken. */
    const isFlagged = (item) => item.kind === 'risk' || item.kind === 'warn'

    function briefTally(brief) {
      const tally = { ok: 0, warn: 0, risk: 0, info: 0, total: 0 }
      for (const section of brief === null ? [] : brief.sections) {
        for (const item of section.items) {
          tally[item.kind ?? 'info'] += 1
          tally.total += 1
        }
      }
      return tally
    }

    /**
     * Briefs overwhelmingly read `标签：正文`; bolding that label turns a wall of
     * sentences into a column of leads. A prefix longer than a dozen characters is
     * a clause rather than a label, and bold prose reads as a broken heading, so it
     * stays plain. The guards keep a URL or a path from turning into a bold `https`.
     */
    const LEAD = /^([^：:]{1,12})[：:]\s*(\S[\s\S]*)$/
    const SCHEME = /^(https?|ftp|file|mailto|data)$/i

    function itemText(text) {
      const plain = text.replace(/\*\*/g, '')
      const match = LEAD.exec(plain)
      if (match === null || SCHEME.test(match[1]) || match[2].charAt(0) === '/') return [plain]
      return [h('b', { className: 'pb-lead' }, match[1]), plain.charAt(match[1].length), match[2]]
    }

    /**
     * The brief read as a status board instead of as prose: the conclusion is the
     * headline, the kinds are counted before any sentence is read, and every fact
     * carries a rail mark. A section holding nothing fragile starts folded, because
     * the point of the tab is that whatever can bite is on screen without scrolling.
     */
    function BriefBlock({ brief, tr }) {
      // Only sections the user has touched live here, so a later publish keeps its
      // own defaults instead of inheriting a stale fold state.
      const [open, setOpen] = useState({})
      if (brief === null || (brief.oneLine === '' && brief.sections.length === 0)) {
        return h('p', { className: 'pb-muted' }, tr('brief.empty'))
      }
      const tally = briefTally(brief)
      const chips = KIND_ORDER
        .filter((kind) => tally[kind] > 0)
        .map((kind) => h('span', { key: kind, className: 'pb-tally-chip', 'data-kind': kind },
          h('span', { className: 'pb-tally-dot', 'aria-hidden': 'true' }),
          h('span', null, tr(`kind.${kind}`)),
          h('b', null, String(tally[kind]))))
      const sections = brief.sections.map((section) => {
        const kinds = section.items.map((item) => item.kind ?? 'info')
        const accent = kinds.includes('risk') ? 'risk' : kinds.includes('warn') ? 'warn' : 'none'
        const shown = open[section.id] ?? !section.items.some(isFlagged)
        const items = section.items.map((item, index) => {
          const kind = item.kind ?? 'info'
          return h('li', { key: `${section.id}.${index}`, className: 'pb-item', 'data-kind': kind },
            h('span', {
              className: 'pb-badge',
              title: tr(`kind.${kind}`),
              'aria-hidden': 'true'
            }, KIND_MARK[kind] ?? '·'),
            h('span', { className: 'pb-item-text' }, ...itemText(item.text)))
        })
        return h('section', {
          key: section.id,
          className: 'pb-bcard',
          'data-accent': accent,
          'data-open': shown ? '1' : '0'
        },
          h('button', {
            type: 'button',
            className: 'pb-bcard-head',
            'aria-expanded': shown ? 'true' : 'false',
            onClick: () => setOpen((prev) => ({ ...prev, [section.id]: !shown }))
          },
            h('span', { className: 'pb-bcard-title' }, section.title),
            h('span', { className: 'pb-bcard-count' }, tr('brief.n', { n: section.items.length })),
            h('span', { className: 'pb-bcard-caret', 'aria-hidden': 'true' }, shown ? '▾' : '▸')),
          shown ? h('ul', { className: 'pb-sections' }, items) : null)
      })
      return h('div', { className: 'pb-brief' },
        h('div', { className: 'pb-brief-one' },
          h('span', { className: 'pb-brief-cap' }, tr('brief.one')),
          h('p', null, brief.oneLine)),
        chips.length === 0 ? null : h('div', { className: 'pb-tally' }, chips),
        h('div', { className: 'pb-brief-list' }, sections))
    }

    function sameStage(a, b) {
      return a.short === b.short && a.title === b.title
        && (a.output ?? '') === (b.output ?? '') && (a.why ?? '') === (b.why ?? '')
        && a.status === b.status && a.steps.length === b.steps.length
        && a.steps.every((step, i) => step.title === b.steps[i].title && step.status === b.steps[i].status)
    }

    /**
     * Outline-style editor: one row per stage (drag to reorder, click the dot to
     * cycle status, type the title in place), details only for the card you open.
     * Hooks run before the null guard so cancelling and reopening never changes
     * the hook count.
     * @param props - draft, setter, translator, the stage to open, the model
     * version the draft started from, and the three bar actions.
     * @returns the editor, or null when there is no draft.
     */
    function Editor({ draft, setDraft, tr, focus, original, onApply, onReset }) {
      const stages = draft === null ? [] : draft.stages
      const source = original === null || original === undefined ? [] : original.stages
      const [openIds, setOpenIds] = useState(null)
      const [undo, setUndo] = useState(null)
      const [drag, setDrag] = useState(null)
      const [titleEditing, setTitleEditing] = useState(null)

      if (draft === null) {
        return h('div', { className: 'pb-e' },
          h('p', { className: 'pb-muted pb-e-empty' }, tr('edit.empty')),
          h('button', { type: 'button', className: 'pb-e-btn', 'data-primary': '1', onClick: onReset }, tr('edit.begin')))
      }

      const wanted = focus === null || focus === undefined ? null : stages.find((stage) => stage.id === focus)
      const base = wanted ?? stages.find((stage) => stage.status === 'active') ?? stages[0]
      const openList = openIds ?? (base === undefined ? [] : [base.id])

      const patchStage = (index, patch) => {
        setDraft((prev) => {
          if (prev === null) return prev
          const list = prev.stages.slice()
          list[index] = { ...list[index], ...patch }
          return { ...prev, stages: list }
        })
      }

      const patchStep = (stageIndex, stepIndex, patch) => {
        setDraft((prev) => {
          if (prev === null) return prev
          const list = prev.stages.slice()
          const steps = list[stageIndex].steps.slice()
          steps[stepIndex] = { ...steps[stepIndex], ...patch }
          list[stageIndex] = { ...list[stageIndex], steps }
          return { ...prev, stages: list }
        })
      }

      const moveStage = (from, to) => {
        if (from === to) return
        setDraft((prev) => {
          if (prev === null) return prev
          const list = prev.stages.slice()
          if (to < 0 || to >= list.length) return prev
          list.splice(to, 0, list.splice(from, 1)[0])
          return { ...prev, stages: list }
        })
      }

      const moveStep = (stageIndex, from, to) => {
        if (from === to) return
        setDraft((prev) => {
          if (prev === null) return prev
          const list = prev.stages.slice()
          const steps = list[stageIndex].steps.slice()
          if (to < 0 || to >= steps.length) return prev
          steps.splice(to, 0, steps.splice(from, 1)[0])
          list[stageIndex] = { ...list[stageIndex], steps }
          return { ...prev, stages: list }
        })
      }

      const removeStage = (index) => {
        const gone = stages[index]
        setUndo({ kind: 'stage', index, stage: gone })
        setDraft((prev) => prev === null ? prev : { ...prev, stages: prev.stages.filter((_, i) => i !== index) })
      }

      const removeStep = (stageIndex, stepIndex) => {
        const gone = stages[stageIndex].steps[stepIndex]
        setUndo({ kind: 'step', stageIndex, index: stepIndex, step: gone })
        setDraft((prev) => {
          if (prev === null) return prev
          const list = prev.stages.slice()
          const steps = list[stageIndex].steps.filter((_, i) => i !== stepIndex)
          list[stageIndex] = { ...list[stageIndex], steps }
          return { ...prev, stages: list }
        })
      }

      const undoRemove = () => {
        if (undo === null) return
        setDraft((prev) => {
          if (prev === null) return prev
          const list = prev.stages.slice()
          if (undo.kind === 'stage') list.splice(undo.index, 0, undo.stage)
          else {
            const steps = list[undo.stageIndex].steps.slice()
            steps.splice(undo.index, 0, undo.step)
            list[undo.stageIndex] = { ...list[undo.stageIndex], steps }
          }
          return { ...prev, stages: list }
        })
        setUndo(null)
      }

      const addStage = () => {
        const id = `s${Date.now().toString(36)}`
        const stage = { id, short: tr('stage.n', { n: stages.length + 1 }), title: '', status: 'pending', steps: [] }
        setDraft((prev) => prev === null ? prev : { ...prev, stages: [...prev.stages, stage] })
        setOpenIds([...openList, id])
      }

      const addStep = (stageIndex) => {
        setDraft((prev) => {
          if (prev === null) return prev
          const list = prev.stages.slice()
          const stage = list[stageIndex]
          const steps = [...stage.steps, { id: `${stage.id}.${stage.steps.length + 1}.${Date.now().toString(36)}`, title: '', status: 'pending' }]
          list[stageIndex] = { ...stage, steps }
          return { ...prev, stages: list }
        })
        setOpenIds(openList.indexOf(stages[stageIndex].id) >= 0 ? openList : [...openList, stages[stageIndex].id])
      }

      const toggleOpen = (id) => {
        setOpenIds(openList.indexOf(id) >= 0 ? openList.filter((each) => each !== id) : [...openList, id])
      }

      // Count by id, not by position: deleting one stage must say "1", not
      // "every stage after it moved".
      const before = new Map(source.map((stage) => [stage.id, stage]))
      const now = new Set(stages.map((stage) => stage.id))
      let changed = 0
      for (const stage of stages) {
        const was = before.get(stage.id)
        if (was === undefined || !sameStage(stage, was)) changed += 1
      }
      for (const stage of source) if (!now.has(stage.id)) changed += 1
      const dirty = changed > 0

      const grip = (kind, index, stageIndex) => h('span', {
        className: 'pb-e-grip',
        title: tr('edit.drag'),
        draggable: true,
        onDragStart: (event) => {
          setDrag({ kind, index, stageIndex })
          if (event.dataTransfer !== null && event.dataTransfer !== undefined) {
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', `${kind}:${index}`)
          }
        },
        onDragEnd: () => setDrag(null)
      }, '⠿')

      return h('div', { className: 'pb-e' },
        h('div', { className: 'pb-e-bar' },
          h('span', { className: 'pb-e-dirty', 'data-dirty': dirty ? '1' : '0' },
            dirty ? tr('edit.dirty', { n: changed }) : tr('edit.clean')),
          h('span', { className: 'pb-e-grow' }),
          dirty ? h('button', { type: 'button', className: 'pb-e-act', title: tr('edit.resetHint'), onClick: onReset }, tr('reset')) : null,
          h('button', { type: 'button', className: 'pb-e-btn', 'data-primary': '1', disabled: !dirty, title: tr('edit.applyHint'), onClick: onApply }, tr('apply'))),
        undo === null ? null : h('div', { className: 'pb-e-bar', 'data-undo': '1' },
          h('span', { className: 'pb-e-dirty' }, tr('edit.undo')),
          h('button', {
            type: 'button',
            className: 'pb-e-act',
            onClick: undoRemove
          }, `「${undo.kind === 'stage' ? undo.stage.short : undo.step.title || tr('add.step')}」`),
          h('span', { className: 'pb-e-grow' }),
          h('button', { type: 'button', className: 'pb-e-act', onClick: () => setUndo(null) }, '×')),
        h('div', { className: 'pb-e-cards' },
          stages.map((stage, index) => {
            const open = openList.indexOf(stage.id) >= 0
            return h('div', {
              key: stage.id,
              className: 'pb-e-card',
              'data-open': open ? '1' : '0',
              'data-status': stage.status,
              'data-drag': drag !== null && drag.kind === 'stage' && drag.index === index ? '1' : '0',
              onDragOver: (event) => {
                if (drag === null || drag.kind !== 'stage') return
                event.preventDefault()
                if (event.dataTransfer !== null && event.dataTransfer !== undefined) event.dataTransfer.dropEffect = 'move'
              },
              onDrop: (event) => {
                if (drag === null || drag.kind !== 'stage') return
                event.preventDefault()
                moveStage(drag.index, index)
                setDrag(null)
              }
            },
              h('div', { className: 'pb-e-line' },
                grip('stage', index, index),
                h('span', { className: 'pb-e-idx' }, String(index + 1)),
                h('button', {
                  type: 'button',
                  className: 'pb-e-dot',
                  'data-status': stage.status,
                  title: tr('cycle'),
                  onClick: () => patchStage(index, { status: NEXT[stage.status] ?? 'pending' })
                }),
                h('input', {
                  className: 'pb-e-in pb-e-short',
                  value: stage.short,
                  placeholder: tr('short'),
                  onChange: (event) => patchStage(index, { short: event.target.value })
                }),
                titleEditing === stage.id
                  ? h('input', {
                    className: 'pb-e-in pb-e-title',
                    value: stage.title,
                    placeholder: tr('title.ph'),
                    autoFocus: true,
                    onChange: (event) => patchStage(index, { title: event.target.value }),
                    onBlur: () => setTitleEditing(null),
                    onKeyDown: (event) => {
                      if (event.key === 'Enter' || event.key === 'Escape') setTitleEditing(null)
                    }
                  })
                  : h('button', {
                    type: 'button',
                    className: 'pb-e-title-text',
                    title: stage.title,
                    onClick: () => setTitleEditing(stage.id)
                  }, stage.title === '' ? tr('title.ph') : stage.title),
                h('button', {
                  type: 'button',
                  className: 'pb-e-twist',
                  title: open ? tr('edit.collapse') : tr('edit.expand'),
                  'aria-expanded': open ? 'true' : 'false',
                  onClick: () => toggleOpen(stage.id)
                }, open ? '⌃' : '⌄')),
              open ? h('div', { className: 'pb-e-detail' },
                h('label', { className: 'pb-e-field' },
                  h('span', { className: 'pb-e-label' }, tr('output')),
                  h('input', {
                    className: 'pb-e-in',
                    value: stage.output ?? '',
                    placeholder: tr('output.ph'),
                    onChange: (event) => patchStage(index, { output: event.target.value })
                  })),
                h('label', { className: 'pb-e-field' },
                  h('span', { className: 'pb-e-label' }, tr('why')),
                  h('input', {
                    className: 'pb-e-in',
                    value: stage.why ?? '',
                    placeholder: tr('why'),
                    onChange: (event) => patchStage(index, { why: event.target.value })
                  })),
                h('div', { className: 'pb-e-steps' },
                  stage.steps.map((step, stepIndex) => h('div', {
                    key: step.id,
                    className: 'pb-e-step',
                    'data-drag': drag !== null && drag.kind === 'step' && drag.index === stepIndex && drag.stageIndex === index ? '1' : '0',
                    onDragOver: (event) => {
                      if (drag === null || drag.kind !== 'step' || drag.stageIndex !== index) return
                      event.preventDefault()
                    },
                    onDrop: (event) => {
                      if (drag === null || drag.kind !== 'step' || drag.stageIndex !== index) return
                      event.preventDefault()
                      moveStep(index, drag.index, stepIndex)
                      setDrag(null)
                    }
                  },
                    grip('step', stepIndex, index),
                    h('span', { className: 'pb-e-idx' }, `${index + 1}.${stepIndex + 1}`),
                    h('button', {
                      type: 'button',
                      className: 'pb-e-dot',
                      'data-status': step.status,
                      title: tr('cycle'),
                      onClick: () => patchStep(index, stepIndex, { status: NEXT[step.status] ?? 'pending' })
                    }),
                    h('input', {
                      className: 'pb-e-in pb-e-title',
                      value: step.title,
                      placeholder: tr('step.ph'),
                      onChange: (event) => patchStep(index, stepIndex, { title: event.target.value })
                    }),
                    h('button', {
                      type: 'button',
                      className: 'pb-e-del',
                      title: tr('edit.del'),
                      onClick: () => removeStep(index, stepIndex)
                    }, '✕'))),
                  h('button', { type: 'button', className: 'pb-e-add', onClick: () => addStep(index) }, tr('add.step'))),
                h('div', { className: 'pb-e-acts' },
                  h('button', { type: 'button', className: 'pb-e-act', disabled: index === 0, onClick: () => moveStage(index, index - 1) }, tr('edit.up')),
                  h('button', { type: 'button', className: 'pb-e-act', disabled: index === stages.length - 1, onClick: () => moveStage(index, index + 1) }, tr('edit.down')),
                  h('span', { className: 'pb-e-grow' }),
                  h('button', { type: 'button', className: 'pb-e-act', 'data-danger': '1', onClick: () => removeStage(index) }, tr('edit.delStage')))) : null)
          }),
          h('button', { type: 'button', className: 'pb-e-add pb-e-addstage', onClick: addStage }, tr('add.stage'))))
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
      const [editFocus, setEditFocus] = useState(null)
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

      const crew = crewOf(snapshot, byId, tr, running)
      if (plan === null && brief === null && crew.agents.length === 0) return null

      const ordered = stagesInOrder(plan)
      const current = currentStage(plan)
      const anchor = current === null && ordered.length > 0 ? anchorOf(ordered) : null
      const headStatus = current !== null ? 'active'
        : ordered.length === 0 ? 'pending' : anchor.next === null ? 'done' : 'pending'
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

      const draftFromPlan = () => {
        if (plan === null) return null
        const source = clone(plan)
        const byId = new Map(source.stages.map((stage) => [stage.id, stage]))
        return { ...source, stages: ordered.map((stage) => byId.get(stage.id) ?? stage) }
      }

      const startEdit = (focusId) => {
        const next = draftFromPlan()
        if (next === null) return
        setDraft(next)
        setEditFocus(typeof focusId === 'string' ? focusId : null)
        setTab('edit')
        setMode('open')
      }

      const openEditor = (focusId) => {
        if (draft === null) { startEdit(focusId); return }
        if (typeof focusId === 'string') setEditFocus(focusId)
        setTab('edit')
        setMode('open')
      }

      const discardDraft = () => { setDraft(draftFromPlan()) }

      const applyDraft = () => {
        if (draft === null) return
        const next = {
          ...draft,
          order: draft.stages.map((stage) => stage.id),
          updatedAt: Date.now()
        }
        setStored((prev) => ({ ...(prev ?? {}), plan: next }))
        setDraft(null)
        setTab('progress')
        setNotice(tr('applied'))
        post({ plan: next })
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
            h(Dot, { status: headStatus }),
            h('span', null, plan === null ? '—' : `${tally.done}/${ordered.length}`)))
      }

      const briefRisk = briefTally(brief).risk
      const body = mode === 'open' ? h('div', { className: 'pb-body' },
        h('div', { className: 'pb-now' },
          h('b', null, tr('now')),
          current !== null
            ? h('span', null, tr('now.stage', { n: ordered.indexOf(current) + 1, short: current.short }))
            : plan === null || ordered.length === 0
              ? h('span', null, tr('now.noPlan'))
              : anchor.next === null
                ? h('span', null,
                  tr('now.allDone'),
                  anchor.after === null ? '' : ` · ${tr('now.after', { title: clamp(anchor.after, 18) })}`)
                : h('span', null,
                  anchor.after === null ? tr('now.head') : tr('now.after', { title: clamp(anchor.after, 18) }),
                  ' · ',
                  tr('now.next', { title: clamp(anchor.next, 18) })),
          h('span', { className: running ? 'pb-step-live' : 'pb-step-idle' },
            running ? ` · ${tr('now.doing')}：${live}` : ` · ${tr('live.idle')}`)),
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
          }, tr('brief'), briefRisk === 0 ? null : h('b', { className: 'pb-tab-badge' }, String(briefRisk))),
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
            onClick: () => openEditor(null)
          }, tr('edit')),
          notice === '' ? null : h('span', { className: 'pb-notice' }, notice)),
        tab === 'crew'
          ? h(CrewBlock, { crew, tr })
          : tab === 'brief'
          ? h(BriefBlock, { brief, tr })
          : tab === 'edit'
            ? h(Editor, {
              key: editFocus === null ? 'auto' : editFocus,
              draft,
              setDraft,
              tr,
              focus: editFocus,
              original: plan,
              onApply: applyDraft,
              onReset: discardDraft
            })
            : h('div', null,
              plan === null
                ? h('p', { className: 'pb-muted' }, tr('plan.empty'))
                : h(FlowGraph, { stages: ordered, todos, current, tr, onEdit: openEditor }),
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
            plan === null ? null : h(Dot, { status: headStatus }),
            h('span', { className: 'pb-one' }, plan === null
              ? brief === null ? tr('brief.empty') : brief.oneLine
              : plan.oneLine),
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
      if (typeof document !== 'undefined') {
        // Always upsert and overwrite. A hot-reloaded module keeps the style tag
        // from the first load, so skipping the write left the DOM on the old
        // stylesheet while the markup moved on — that mismatch is what makes a
        // half-applied update look like broken layout.
        const found = document.querySelector(`style[data-plugin="${STYLE_ID}"]`)
        const style = found === null ? document.createElement('style') : found
        if (found === null) {
          style.dataset.plugin = STYLE_ID
          style.dataset.pluginCss = `${STYLE_ID}/plan-board.css`
          document.head.appendChild(style)
        }
        if (style.textContent !== CSS) style.textContent = CSS
      }
      // A hot-reloaded instance can be applied while the previous one still owns
      // the namespace. Its dictionary is this same one, so the duplicate carries
      // no information — and letting it throw would leave the card unmounted.
      const registerLocale = (locale, dict) => {
        try {
          ctx.locale.register(NS_KEY, locale, dict)
        } catch (error) {
          if (!/already has locale/.test(String(error === null ? error : error.message))) throw error
        }
      }
      registerLocale('zh', DICT_ZH)
      registerLocale('en', DICT_EN)
      ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
        name: 'conversation.input.dock',
        id: 'plan-board-probe',
        order: 12,
        locale: NS_KEY
      }, PlanBoardProbe))
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'plan-board',
        order: 12,
        locale: NS_KEY
      }, PlanBoardNote))
    }

    return { inject, apply }
  }
})
