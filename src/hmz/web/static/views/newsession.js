// The start form, `New session`, as a chat app opens a new session: a plain heading in the bar,
// the chats that wait on their person listed in the middle, and the box docked at the foot of the
// page, which Enter sends to start what it starts. Under the box, at its left, what the session
// is of and what it runs: `Folder`, and `Flow` -- none, which starts a chat, or a flow, which
// starts an epic of it. With none, `Environment` follows them, where the chat works -- this
// computer, a new worktree of the folder, or a runtime saved here and the directory there -- and
// at the right how it runs: the model that answers it, starting from the chat agent that
// workspace remembers, and what it may touch. With a flow, `Setup` follows them, which opens and
// shuts the panel beside the form, `Flow setup` (views/flowsetup.js), where everything the epic
// is set up with stands, each change written down for the folder a moment after it is made, and
// over the box the daemon says what it makes of it (`flows.check`), asked a moment after each
// change. Picking an epic up again is the same form, on its flow. Once started, a chat is never
// made an epic, nor an epic a chat (Sections 3.8 of protocol/web/web.md). Which hmz serves it,
// the daemon, is the whole page's, picked at the foot of the sidebar and never here.

import { call, daemon, given, hash, poll } from '../api.js'
import { NO_WORKTREE, chatRow, inRepository, pathOf } from '../chats.js'
import { covered, focusing, go, stays } from '../app.js'
import { checker } from '../checked.js'
import { environmentChip, folderChip } from '../chips/environment.js'
import { flowPicker } from '../flow-picker.js'
import { modelChip } from '../chips/model.js'
import { composer } from '../composer.js'
import { NO_FOLDER, dismissing, nextSteps, stepKey } from '../desk.js'
import { fill, h, headline, icon, iconButton, problem } from '../dom.js'
import { t } from '../i18n.js'
import { markOf, waitsOn } from '../epic.js'
import { permissionChip } from '../chips/permission.js'
import { usageChip } from '../chips/usage.js'
import { ask, chatAsk } from '../held.js'
import { readBackends, where } from '../pickers.js'
import { firstWorkspace, folderFiles, goneNote, goneSaid, missing, unplaced, workspacePicker, workspaces } from '../places.js'
import { bar, choice, dragged, keep, kept, section, sidePanel } from '../shell.js'
import { flowSetup } from './flowsetup.js'

/** Where a flow is installed from: Flows, which is of no folder, on its flowverses. */
const flowsAt = () => hash('/flows?tab=verses')

export function mount(root, { query }) {
  // Where it works: the workspace the address names, or none -- a directory of its own made as
  // it starts, offered the agent and the flows remembered where `hmz web` started.
  let scratch = query.get('scratch') === '1'
  let workspace = scratch ? '' : query.get('workspace') || ''
  /** The epic picked up again, by its name, until another flow or none is picked. */
  let resume = query.get('resume') || ''
  const place = workspacePicker(scratch ? null : workspace, (path) => {
    scratch = path === null
    workspace = path || ''
    // An epic picked up again is of its own folder: another gives it up.
    resume = ''
    run = null
    load('', flowName)
    // Gone since, or back: the form says so, or reads what the folder remembers again.
  }, { none: true, hosted: true, went: (lost) => !scratch && lost !== gone && load('', flowName) })
  const permission = permissionChip({ up: true })
  // Where a chat works: this computer, in the folder itself, until another is picked -- a new
  // git worktree of the folder, as a chat app's session may, not on offer with no folder, nor in
  // one known to be no git repository; or a runtime saved here, and the directory there.
  let env = { backend: 'local', provider: '', workdir: '', worktree: false }
  /** Why a worktree is not on offer, or '' where it is. */
  let unoffered = ''
  const environment = environmentChip({
    now: () => env,
    home: () => (scratch ? '' : workspace),
    pick: (to) => {
      env = { worktree: false, ...to }
    },
    worktree: () => unoffered,
    // The folder of this computer is the picker beside it.
    folders: false,
  })
  /** Says whether a worktree is on offer, and why not where it is not. */
  const offered = (why) => {
    unoffered = why
    if (why && env.worktree) env = { ...env, worktree: false }
    environment.again()
  }
  offered(scratch ? NO_WORKTREE.none : '')
  // Before it starts there is no catalogue to complete from: `@` names a file of the folder.
  // One of no folder works in a directory made as it starts, which holds nothing to name yet.
  const files = folderFiles(() => (scratch ? '' : workspace))
  // What the folder has used, where a chat begun says what it has (Section 3.8.22 of protocol/web/web.md).
  const usage = usageChip({ hmz: 'new-usage', tip: t('What this folder has used'), workspace: () => (scratch ? '' : workspace || '') })

  /** The flow picked, by its name: '' for none, which starts a chat. */
  let flowName = query.get('flow') || ''
  const flow = flowPicker({ rows: (close) => flowRows(close) })
  // The panel of what the flow picked is set up with, opened and shut from under the box.
  const setupButton = h('button', { class: 'chip-btn desk-chip setup-toggle', type: 'button', 'data-hmz': 'setup', 'aria-label': t('Setup'), hidden: true }, icon('panel'), h('span', { class: 'chip-value' }, t('Setup')))
  const panel = sidePanel(t('Flow setup'), { key: 'hmz-flow-panel', hmz: 'flow-setup', told: (open) => setupButton.setAttribute('aria-pressed', String(open && Boolean(flowName))) })
  setupButton.addEventListener('click', () => panel.set(panel.node.hidden))
  // Not drawn until a flow is picked, whatever this browser last left it as.
  panel.node.hidden = true

  const box = composer({
    placeholder: t('Message'),
    label: t('First message'),
    busy: t('Starting…'),
    // An epic may be started with nothing typed; a chat with its first message.
    empty: () => Boolean(flowName),
    submit: (text) => (flowName ? startEpic(text) : startChat(text)),
    complete: files.complete,
    // So Add offers the files alone: what `/`, `$` and `!` start is the host's to say.
    desk: { add: ['files'], able: () => (scratch || !workspace ? NO_FOLDER : ''), left: [folderChip(place).node, flow.node, setupButton, environment.node], right: [permission.node, usage.node] },
  })
  box.node.dataset.hmz = 'start'
  // Over the box: what the daemon says of the epic as it is set up.
  const checkSaid = h('div', { class: 'new-check-said', 'data-hmz': 'new-check', 'aria-live': 'polite' })
  const checks = checker(
    (params) => call('flows.check', params, { behind: true }),
    (said) => fill(checkSaid, said ? h('p', { class: said.refused ? 'error' : 'note' }, said.text) : null),
  )
  const steps = h('section', { class: 'next-steps', 'aria-label': t('Next steps'), 'data-hmz': 'next-steps', hidden: true })
  const top = bar({ title: t('New session') })
  const heading = top.querySelector('h1')

  // The panel: what the flow is for, where each environment role works, and the rest of what it
  // is set up with -- and, at its foot, whether what it holds is written down for the folder. Of no
  // folder nothing is written.
  const about = h('p', { class: 'greeting-about' })
  const resumed = h('div', { class: 'resumed' })
  const rooms = h('div', { class: 'setup-rows setup-envs' })
  const rest = h('div', { class: 'form' })
  // Where each environment role works, first; a flow with none has nothing to say of it.
  const rooming = h('section', { class: 'option-group', 'data-hmz': 'setup-environment', hidden: true }, h('h3', {}, t('Environment')), rooms)
  const options = h('div', { class: 'options', 'data-hmz': 'options' }, rooming, rest)
  // Any change the person makes to the set-up has it checked again, and written down, a moment later.
  for (const kind of ['input', 'change'])
    options.addEventListener(kind, () => {
      check()
      saveSoon()
    })
  // A choice picked from a menu of the panel -- a role's nous on its picker -- is a change too.
  options.addEventListener('click', (event) => {
    // A row that only goes to another level of the menu picks nothing.
    const row = event.target instanceof Element ? event.target.closest('[role=menuitem], [role=menuitemradio]') : null
    if (row && !row.classList.contains('step') && !row.classList.contains('step-back')) saveSoon()
  })
  /** How long the panel is left unchanged before what it holds is written down, in milliseconds. */
  const SAVES = 600
  /** The writing down still to come of what was last changed, if any. */
  let saveTimer = 0
  const saving = h('p', { class: 'setup-saved', role: 'status', 'data-hmz': 'setup-saved', hidden: true })
  // Headed by its name in a row as high as the bar, as a chat's pane is; what scrolls under it, and at the foot whether it is written down.
  fill(panel.body, dragged(h('h2', { class: 'pane-title', 'data-hmz': 'pane-title' }, t('Flow setup')), 'deep', 'wide'), h('div', { class: 'panel-pane setup-pane' }, about, resumed, options), h('div', { class: 'setup-foot' }, saving))

  fill(
    root,
    h(
      'div',
      { class: 'view view-new view-desk view-session', 'data-hmz': 'new-session' },
      top,
      h('div', { class: 'desk-body' }, steps),
      h('div', { class: 'dock desk-dock' }, h('div', { class: 'new-check' }, checkSaid), box.node),
      panel.node,
    ),
  )

  // The chats of this daemon that wait on their person, each opened by its row, and dismissed
  // from the list in this browser until it asks again.
  let chats = []
  /** What each host runs, which says what a chat going waits on. */
  let running = []
  const DISMISSED = 'hmz-next-dismissed'
  const dismissed = () => {
    try {
      return JSON.parse(kept(DISMISSED, '[]')) || []
    } catch {
      return []
    }
  }
  // What a chat waits on: what its host lists, or what this browser holds it owing once it lists none.
  const waits = (run) => waitsOn(run.name, run.asking || [])
  const keyOf = (run) => `${daemon()} ${stepKey(run, waits(run))}`
  function drawSteps() {
    const waiting = nextSteps(
      chats.map((one) => chatRow(one, running)),
      () => true,
      (run) => markOf(run.how, { chat: true, turn: run.turn, asked: run.asking || [], epic: run.name }),
      dismissed().filter((one) => one.startsWith(`${daemon()} `)).map((one) => one.slice(daemon().length + 1)),
      waits,
    )
    steps.hidden = !waiting.length
    // The list alone, as a chat app draws it: what it is is said to whoever cannot see it.
    fill(
      steps,
      h(
        'ul',
        {},
        waiting.map((run) =>
          h(
            'li',
            { class: 'next-step', 'data-hmz': 'next-step', 'data-epic': run.name },
            h('a', { href: hash(pathOf(run)), title: run.task }, h('span', { class: 'dot waiting', role: 'img', 'aria-label': t('Waiting') }), h('span', { class: 'next-title' }, headline(run.task)), h('span', { class: 'next-state' }, t('Asked a question'))),
            iconButton('close', t('Dismiss'), {
              'data-hmz': 'next-dismiss',
              onclick: () => {
                keep(DISMISSED, JSON.stringify(dismissing(dismissed(), keyOf(run))))
                drawSteps()
              },
            }),
          ),
        ),
      ),
    )
  }
  // As many as `chat.list` answers at once: a chat waits while a host holds it, or was left lately.
  const unlisted = poll('chat.list', { limit: 200 }, 4000, (answer) => {
    if (!answer) return
    chats = answer.chats || []
    drawSteps()
  })
  const unheld = poll('hosts.running', {}, 4000, (answer) => {
    if (!answer) return
    running = answer.running
    drawSteps()
  })
  // Looked at in its own view, a chat waits on nobody any more.
  window.addEventListener('hmz:seen', drawSteps)

  /** The picker the assistant's agent is picked from, as drawn last, if any. */
  let picker = null
  /** Which workspace was read last: one read after another was picked draws nothing. */
  let loading = ''
  /** Whether the directory of the folder picked is gone: nothing is read of it, and nothing started in it. */
  let gone = false
  /** The flows on offer in the workspace picked, and whether they have been read yet. */
  let flows = []
  let flowsRead = false
  let backends = { clis: {}, installable: {}, envs: ['local'] }
  let runtimes = []
  /** The backup targets there are, and those a new epic goes to. */
  let backup = { targets: [], defaults: [] }
  /** The flow picked, as `flows.get` answers it, once read. */
  let picked = null
  /** The epic picked up again, as `runs.get` answers it, once read. */
  let run = null
  /** What the flow picked is set up with, as the panel draws it. */
  let setup = null
  /** Whether the set-up drawn is that of the flow and workspace picked, and so may be checked. */
  let drawn = false
  /** What a copy made is set up with, by the copy's name, until it is drawn. */
  let carried = null
  /** Which flow was chosen last: one read after another was chosen draws nothing. */
  let choosing = ''

  /** The menu of `Flow`: none, the flows on offer by where each comes from, copying one here, and where one is installed. */
  function flowRows(close) {
    const whose = {}
    for (const one of flows) (whose[one.whose] ||= []).push(one)
    const copy = copyable() ? choice({ label: t('Copy here'), about: t('copies the flow into this workspace to edit it'), glyph: 'copy', act: () => copyHere(flowName), close }) : null
    if (copy) copy.dataset.hmz = 'flow-copy'
    const none = choice({ label: t('None'), about: t('starts a chat'), chosen: !flowName, act: () => pick(''), close })
    none.dataset.hmz = 'flow-none'
    // Opened before the folder's flows are read: said so, and made anew once they are.
    const unread = !flowsRead ? h('p', { class: 'popover-lede', role: 'status', 'data-hmz': 'flows-reading' }, t('Reading flows…')) : null
    return [
      none,
      unread,
      unread || flows.length ? null : h('p', { class: 'popover-lede', 'data-hmz': 'no-flow' }, t('No flow installed yet.')),
      Object.entries(whose).map(([from, list]) => [section(from), list.map((one) => choice({ label: one.name, about: one.about, chosen: flowName === one.name, act: () => pick(one.name), close }))]),
      copy,
      h('hr'),
      choice({ label: t('Open Flows'), glyph: 'flows', href: flowsAt(), close }),
    ]
  }

  /**
   * Whether the flow picked can be copied into the folder picked: a new epic, not one picked up
   * again; the folder read and there; and the flow not already its own.
   */
  const copyable = () => Boolean(picked && flowName && !resume && !scratch && workspace && !gone && !options.hasAttribute('aria-busy') && !flows.some((one) => one.whose === 'local' && one.name === picked.name))

  /** Picks a flow from the menu, or none: the panel opens on a flow, and an epic picked up is given up. */
  function pick(name) {
    if (name === flowName && !resume) return
    resume = ''
    run = null
    if (!name) {
      choose('')
      return
    }
    choose(name, null).then(() => flowName === name && panel.open())
  }

  /** Says which kind of session the form starts: the pickers and the panel of a chat, or of a flow. */
  function mode() {
    const epic = Boolean(flowName)
    flow.set(flowName)
    heading.textContent = resume ? t('Resume {name}', { name: resume }) : t('New session')
    setupButton.hidden = !epic
    environment.node.hidden = epic
    permission.node.hidden = epic
    if (picker) picker.node.hidden = epic
    box.text.placeholder = !epic ? t('Message') : resume ? t('Describe the task') : t('What should {name} do?', { name: flowName })
    box.text.setAttribute('aria-label', epic ? t('Task') : t('First message'))
    box.node.classList.toggle('starts-epic', epic)
    if (!epic) {
      panel.node.hidden = true
      setupButton.setAttribute('aria-pressed', 'false')
    }
    // The address of a dialog opened over it is the dialog's own.
    if (!covered()) stays({ workspace: scratch ? '' : workspace, scratch: scratch ? '1' : '', flow: flowName, resume })
  }

  /** Reads what a workspace offers -- the chat agent it remembers, its flows -- and opens the flow asked for, or none. */
  async function load(agent, wanted) {
    const mine = (loading = scratch ? 'none' : workspace || 'here')
    // Asked for now: what takes the focus while this is read keeps it.
    const focus = focusing()
    fill(box.said)
    files.clear()
    picker?.node.classList.add('stale')
    reading(true)
    // Another folder's flows are not this one's: read again, as an open menu says.
    flowsRead = false
    flow.again()
    try {
      const ran = resume ? await call('runs.get', { name: resume }) : null
      if (mine !== loading) return
      if (ran && !workspace) {
        scratch = false
        workspace = ran.workspace
        place.set(workspace)
      }
      // Never one that went: the first that is there, which the control then names.
      if (!workspace) {
        workspace = await firstWorkspace()
        if (!scratch) place.set(workspace)
      }
      // One the address named, or picked and gone since, stays picked and is said to be gone,
      // rather than swapped for a folder nobody asked for. Unread, the daemon says so itself.
      gone = !scratch && missing(workspace, await workspaces().catch(() => null))
      if (mine !== loading) return
      if (gone) {
        offered(NO_WORKTREE.none)
        flows = []
        flowsRead = true
        flow.again()
        choosing = ''
        picked = null
        undrawn()
        reading(false)
        mode()
        fill(box.said, goneNote(workspace))
        return
      }
      offered(scratch ? NO_WORKTREE.none : '')
      // Told apart from what the agent is read by: a folder no repository is found over offers none.
      if (!scratch)
        inRepository((at) => call('paths.list', { at }), workspace).then((found) => {
          if (mine === loading && found === false) offered(NO_WORKTREE.plain)
        })
      const [settings, found, installed, saved, daemonSettings] = await Promise.all([
        call('settings.get', { workspace }).catch(() => null),
        call('flows.list', { workspace }).catch(() => ({ flows: [] })),
        readBackends(workspace),
        call('runtimes.list').catch(() => ({ runtimes: [] })),
        call('settings.get').catch(() => null),
      ])
      if (mine !== loading) return
      flows = found.flows || []
      flowsRead = true
      flow.again()
      backends = installed
      runtimes = saved.runtimes || []
      // Unread, nothing is picked and the epic goes where the defaults say.
      backup = daemonSettings ? daemonSettings.backup : { targets: [], defaults: [] }
      draw(agent || (settings && settings.chat) || (picker ? picker.value() : ''))
      // A flow not on offer there is none: the form starts a chat.
      const name = (ran && ran.flow) || (flows.some((one) => one.name === wanted) ? wanted : '')
      if (!name) resume = ''
      reading(false)
      await choose(name, ran, focus)
    } catch (error) {
      if (mine !== loading) return
      reading(false)
      // Nothing more is coming: the menu says none is on offer rather than go on reading.
      flowsRead = true
      flow.again()
      fill(box.said, problem(error))
    } finally {
      if (mine === loading) picker?.node.classList.remove('stale')
    }
  }
  load(query.get('agent') || '', flowName)

  /** Draws the picker of a chat's agent, under the box at its right, before what it may touch. */
  function draw(agent) {
    const was = picker
    was?.leave()
    picker = modelChip('assistant', agent)
    if (was) was.node.replaceWith(picker.node)
    else box.tray.prepend(picker.node)
    picker.node.hidden = Boolean(flowName)
  }

  /** Says the flow drawn is being read again, rather than leave the last one standing as if current. */
  function reading(on) {
    unchecked()
    fill(about, on ? h('span', { class: 'loading', role: 'status' }, t('Reading…')) : picked ? picked.description || '' : '')
    options.classList.toggle('stale', on)
    options.toggleAttribute('aria-busy', on)
  }

  /** Picks a flow, or none, reading it and drawing what it is set up with in the panel. */
  async function choose(name, ran = run, focus = focusing()) {
    choosing = name
    flowName = name
    run = ran
    const at = workspace
    if (!name) {
      picked = null
      undrawn()
      mode()
      focus(box.text)
      return
    }
    mode()
    // Where the address names the flow, the panel is as this browser last left it.
    if (panel.node.hidden && !setup) panel.keptAs('hmz-flow-panel', true)
    reading(true)
    let read
    try {
      read = await call('flows.get', { name, workspace })
    } catch (error) {
      if (choosing !== name) return
      reading(false)
      fill(box.said, problem(error))
      return
    }
    // Another flow, or another workspace's, was chosen while this one was read.
    if (choosing !== name || at !== workspace) return
    picked = read
    reading(false)
    fill(resumed, ran ? h('p', { class: 'note' }, t('Picks up {name}, carrying on from where it stopped.', { name: ran.name })) : null)
    undrawn()
    setup = flowSetup(picked, {
      ran,
      kept: carried && carried.name === picked.name ? carried.kept : picked.remembered,
      backends,
      runtimes,
      backup,
      folder: scratch ? '' : workspace,
      changed: () => check(),
    })
    fill(rooms, setup.envs)
    rooming.hidden = !setup.envs.length
    fill(rest, setup.parts)
    saySaved('')
    drawn = true
    check()
    if (ran && !box.text.value) {
      box.text.value = ran.task
      box.text.dispatchEvent(new Event('input'))
    }
    // Typed into next -- but not from under a dialog opened over it, out of what is typed there,
    // nor out of Ai-chan's drawer beside it, nor out of what took the focus while this was read.
    focus(box.text)
  }

  /** Draws nothing of a flow's set-up. */
  function undrawn() {
    setup?.leave()
    setup = null
    fill(rooms)
    rooming.hidden = true
    fill(rest)
    fill(resumed)
  }

  /** Says nothing of a check, and asks none, until the form is drawn again. */
  function unchecked() {
    drawn = false
    checks.stop()
    fill(checkSaid)
    clearTimeout(saveTimer)
    saySaved('')
  }

  /** Has the daemon check the epic as the form now holds it; one the form cannot yet read is not asked. */
  function check() {
    if (!drawn || !picked || !setup || gone) return
    let said
    try {
      said = setup.gather()
    } catch {
      checks.stop()
      fill(checkSaid)
      return
    }
    checks.changed({ workspace, flow: picked.name, ...said, resume: run ? run.at : false })
  }

  /** Says at the panel's foot whether what it holds is written down: `''` says nothing. */
  function saySaved(text, refused = false) {
    saving.hidden = !text
    saving.textContent = text
    saving.classList.toggle('error', refused)
  }

  /** Writes down what the panel holds a moment after the person last changed it. */
  function saveSoon() {
    clearTimeout(saveTimer)
    // Of no folder nothing is written: its set-up is its own epic's alone.
    if (!picked || !setup || gone || scratch) return
    saySaved(t('Saving…'))
    saveTimer = setTimeout(() => {
      saveTimer = 0
      save()
    }, SAVES)
  }

  /**
   * Writes down what the panel holds as what the workspace runs the flow with, starting nothing.
   * What the daemon would refuse to write -- a role with no agent, a budget with no limit, a
   * param left blank -- is not asked: it is written once it is whole.
   */
  async function save() {
    if (!picked || !setup || gone || scratch) return
    const mine = setup
    let read
    try {
      read = setup.read()
    } catch {
      saySaved(t('Saved once the setup is complete.'))
      return
    }
    try {
      await call('flows.setup', { workspace, flow: picked.name, ...read })
      // Another flow, or another workspace's, drawn since says nothing of this one.
      if (mine !== setup) return
      mine.saved(read)
      saySaved(t('Saved for this folder.'))
    } catch (error) {
      if (mine === setup) saySaved(error instanceof Error ? error.message : String(error), true)
    }
  }

  /**
   * Copies the flow picked into the folder's own flows, where it is edited and from then on is
   * what its name names: the copy is then picked, and where it was written said over the box.
   */
  async function copyHere(name) {
    // What the menu was opened on, still picked and still to be copied.
    if (!copyable() || picked.name !== name) return
    const at = workspace
    // The copy is set up as the form is, where it is whole, else as the flow last was.
    let kept = null
    try {
      kept = setup && setup.read()
    } catch {
      kept = null
    }
    kept ||= { ...picked.remembered }
    fill(box.said)
    let answer
    try {
      answer = await call('flows.fork', given({ flow: name, workspace: at }))
    } catch (error) {
      if (at === workspace && choosing === name) fill(box.said, problem(error))
      return
    }
    // Another folder or flow was picked meanwhile: that one stays.
    if (at !== workspace || choosing !== name) return
    // The copy is the folder's own, under the name the flow had in its flowverse.
    const bare = name.replace(/^.*\//, '')
    const copy = `@local/${bare}`
    carried = { name: copy, kept }
    flows = (await call('flows.list', { workspace }).catch(() => ({ flows }))).flows || flows
    await choose(copy, null)
    carried = null
    if (at !== workspace || !picked || picked.name !== copy) return
    fill(box.said, h('p', { class: 'note', role: 'status', 'data-hmz': 'flow-copied' }, t('Copied to {path}; edit it there, and {name} now names the copy.', { path: answer.at, name: bare })))
  }

  async function startChat(task) {
    if (gone) throw new Error(goneSaid(workspace))
    const agent = picker ? picker.value() : ''
    if (!agent) {
      picker?.open()
      throw new Error(t('Pick a nous for the chat.'))
    }
    // A new chat's own host, beside every epic here; the agent is remembered for the next.
    // In a runtime, the directory picked there; one saved with its own is named alone.
    const there = env.backend === 'local' ? '' : where(env)
    const started = await chatAsk(workspace, 'start', { agent, task, permission: permission.value(), worktree: env.worktree && !unoffered, ...(there ? { env: there } : {}), remember: !scratch, scratch }).catch((error) => {
      throw unplaced(error, workspace)
    })
    go(`/live?${new URLSearchParams(given({ workspace: started.workspace, slot: started.slot }))}`)
  }

  async function startEpic(task) {
    if (gone) throw new Error(goneSaid(workspace))
    if (!picked || !setup) throw new Error(t('Pick a flow first.'))
    let read
    try {
      read = setup.read()
    } catch (error) {
      // What is missing is set in the panel: it opens there.
      panel.open()
      error.mend?.()
      throw error
    }
    // The answer says which host the epic went to, which the page follows.
    const started = await ask(workspace, 'start', { flow: picked.name, task, ...read, resume: run ? run.at : false, ...(scratch ? { scratch } : {}) }).catch((error) => {
      throw unplaced(error, workspace)
    })
    go(`/live?${new URLSearchParams(given({ workspace: started.workspace, slot: started.slot }))}`)
  }

  // Back from making an account or a runtime, the pickers offer it.
  const back = () => {
    if (!location.hash.startsWith(hash('/settings'))) readBackends(workspace).catch(() => {})
  }
  window.addEventListener('hashchange', back)
  /** Writes down now a change still to be written down: leaving the view, or the page, keeps it. */
  const flush = () => {
    if (!saveTimer) return
    clearTimeout(saveTimer)
    saveTimer = 0
    save()
  }
  window.addEventListener('pagehide', flush)
  return () => {
    flush()
    window.removeEventListener('pagehide', flush)
    // Left, what is still being read draws nothing -- above all, it never puts its flow in the
    // address of the view the page went on to.
    loading = null
    choosing = null
    checks.stop()
    unlisted()
    unheld()
    window.removeEventListener('hmz:seen', drawSteps)
    window.removeEventListener('hashchange', back)
    place.leave()
    picker?.leave()
    setup?.leave()
  }
}
