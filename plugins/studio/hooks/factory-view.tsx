// The factory as a person sees it: the clickable scene, and below it the story of
// the department they clicked, in the sessions' own words, or the work in the box they
// clicked. Used for the chat row and the pane.
import { atom, read, update } from 'claude-code'
import type { EngineInterface as Engine, RenderInput } from 'claude-code'

import type { Crate, Doc, Floor, Place, Preview, Station, Worker } from '../types'
import { readPreview } from './factory'
import { SIZE, boxesOn, countAt, describe, drawFloor, resting } from './factory-draw'
import { STATIONS, badge, clockTime, docsAt, reportsOn, stationOf, toGo, workedOn } from './factory-logic'

export const place = atom({ plugin: 'studio', key: 'place' } as const, null as Place | null, { shape: 'place-1' })
const ticket = atom({ plugin: 'studio', key: 'ticket' } as const, null as number | null, { shape: 'ticket-1' })
const preview = atom({ plugin: 'studio', key: 'preview' } as const, null as Preview | null, { shape: 'preview-2' })

/** Reads the work in the open box, if one is open. `isFirst`: it was just opened. */
export async function lookInside($: Engine, isFirst: boolean) {
  const n = await read($, ticket)
  if (n === null) return
  const found = await readPreview($, n, isFirst)
  // Shut, or another one opened, while git and GitHub answered.
  if ((await read($, ticket)) !== n) return
  if (JSON.stringify(found) !== JSON.stringify(await read($, preview))) await update($, preview, () => found)
}

/** Another project has other tickets under the same numbers. */
export async function shutBox($: Engine) {
  await update($, ticket, () => null)
}

/** Opens a box, or shuts it when it is the open one. */
async function openBox($: Engine, n: number) {
  const isOpen = (await read($, ticket)) === n
  await update($, place, () => null)
  await update($, ticket, () => (isOpen ? null : n))
  if (!isOpen) await lookInside($, true)
}

const PLACES: { id: Place; label: string }[] = [...STATIONS, { id: 'rest', label: 'Lounge' }]
const TICKETS_LISTED = 6
/** The boxes offered in the row under the scene; a department lists the rest. */
const BOXES_LISTED = 12

/** A picture of nothing that keeps its shape at every width: it takes up room, or takes a click. */
const blank = (width: number, height: number, inside = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width * 10}" height="${height * 10}">${inside}</svg>`
/** The app counts a row as JSON, where a double quote takes two characters; inside the picture's own tag a single one does as well. */
const thrifty = (source: string) => {
  const start = source.indexOf('>')
  return source.slice(0, start) + source.slice(start).replace(/"/g, "'")
}
const percent = (part: number) => `${Math.round((100 * part) / SIZE.width)}%`
/** The strip that holds a box's button down at its height, at the scene's left edge: one percent wide. */
const STRIP = SIZE.width / 100

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const sentence = (note: string) => `${note[0]?.toUpperCase() ?? ''}${note.slice(1)}`

const workersAt = (id: Place, f: Floor) => (id === 'rest' ? resting(f) : f.workers.filter(w => stationOf(w, f) === id))

/** What a department's button says to someone who can't see the drawing. */
function buttonLabel(id: Place, f: Floor): string {
  const label = PLACES.find(p => p.id === id)?.label ?? id
  const here = workersAt(id, f).length
  if (id === 'rest') return `${label}: ${plural(here, 'session')}`
  return `${label}: ${plural(countAt(id, f), id === 'product' ? 'document' : 'ticket')}, ${plural(here, 'session')}`
}

/** What a session is on, from its own to-do list; its latest action where it keeps none. */
export function nowLine(w: Worker): string {
  const n = w.notes
  if (w.state === 'waiting') return `Needs you: ${w.waitingFor ?? 'waiting'}`
  if (w.state !== 'busy') return w.state === 'idle' ? 'Resting' : 'Status unknown'
  if (n?.step) return `Now: ${n.step} (step ${Math.min(n.done + 1, n.steps)} of ${n.steps})`
  return n?.doing ? `Now: ${n.doing}` : 'Working'
}

/** `Worked on #48 to #52, until 12:44`, from the branches a session was on. */
export function workedLine(w: Worker, now: Date): string | null {
  const spells = w.notes?.tickets ?? []
  if (spells.length === 0) return null
  const runs: [number, number][] = []
  for (const n of spells.map(t => t.number).sort((a, b) => a - b)) {
    const run = runs[runs.length - 1]
    if (run && n === run[1] + 1) run[1] = n
    else runs.push([n, n])
  }
  const until = spells.map(t => t.to).sort().at(-1) ?? ''
  return `Worked on ${runs.map(([a, b]) => (a === b ? `#${a}` : `#${a} to #${b}`)).join(', ')}, until ${clockTime(until, now)}`
}

/** The panel's empty line for a department with nothing in it. */
const EMPTY_HERE: Record<Place, string> = {
  product: 'No intents, designs or specs are being written.',
  queue: 'No tickets are waiting.',
  plan: 'No tickets are being planned.',
  build: 'No tickets are being built.',
  review: 'No pull requests are waiting for review.',
  ci: 'No pull requests have failing checks.',
  shipped: 'Nothing has shipped yet.',
  rest: 'Nobody is in the lounge.',
}

type Event = RenderInput<'CommandOutput'> | RenderInput<'Pane'>

export async function factoryTree(
  $: Engine,
  e: Event,
  f: Floor,
  where: 'chat' | 'pane' | 'glance',
  /** Which phase of the checklist this session is in, and what comes next. */
  phase: string | null,
  beside: () => void,
) {
  const { Box, Text, Button, Link, Code, Progress } = $.ui.resolve(e)
  const picked = await read($, place)
  const opened = await read($, ticket)
  const box = f.crates.find(c => c.number === opened)
  const pick = (id: Place) => async () => {
    await update($, ticket, () => null)
    await update($, place, was => (was === id ? null : id))
  }
  const letter = (w: Worker) => badge(f.workers.findIndex(x => x.id === w.id))
  const now = new Date()
  const waiting = f.workers.filter(w => w.state === 'waiting')

  // ---- The scene. The terminal has no Svg: it gets the same departments as text to press.
  let drawing
  if (e.surface === 'terminal') {
    drawing = (
      <Box flexDirection="column">
        {PLACES.map(({ id, label }) => {
          const crates = f.crates.filter(c => c.station === id).map(c => `#${c.number}`)
          const docs = id === 'product' ? docsAt(f).map(d => d.slug) : []
          const people = workersAt(id, f).map(letter)
          return (
            <Button key={`go-${id}`} plain dimColor={crates.length + docs.length + people.length === 0} onPress={pick(id)}>
              {picked === id ? '▾' : '▸'} {label.padEnd(11)} {[...docs, ...crates, ...people].join(' ')}
            </Button>
          )
        })}
      </Box>
    )
  } else {
    const { Svg } = $.ui.resolve(e)
    const tiles = drawFloor(f, picked)
    drawing = (
      <Box flexDirection="row" alignItems="flex-start" gap={0}>
        {[0, 1, 2, 3].map(column => (
          <Box flexDirection="column" width="25%" gap={0}>
            {tiles
              .filter(t => t.column === column)
              .map(t => (
                <Button key={`go-${t.key}`} label={buttonLabel(t.place, f)} plain onPress={pick(t.place)}>
                  <Svg source={thrifty(t.source)} alt={t.key === 'queue' ? describe(f) : buttonLabel(t.place, f)} />
                </Button>
              ))}
          </Box>
        ))}
        {/* A button over each box. Offsets can't be given in percent, so an empty picture as tall as the
            way down holds the button at its height, in a layer without a height of its own: the rest of
            the scene stays clickable. The other apps draw a button's words alone, so they get none. */}
        {e.surface === 'desktop' &&
          where !== 'glance' &&
          boxesOn(f, opened).map(b => (
            <Box position="absolute" top={0} left={0} width="100%" height={0} flexDirection="column" gap={0}>
              <Box width={percent(STRIP)} flexShrink={0}>
                <Svg source={blank(STRIP, b.y)} alt="" />
              </Box>
              <Box width="100%" flexShrink={0} height={0} gap={0} alignItems="flex-start">
                <Box width={percent(b.x)} flexShrink={0} />
                <Box width={percent(b.width)} flexShrink={0} flexDirection="column">
                  <Button key={`box-${b.number}`} label={`#${b.number} ${b.title}: see the work`} plain onPress={() => openBox($, b.number)}>
                    <Svg source={blank(b.width, b.height, b.inside)} alt={`#${b.number}`} />
                  </Button>
                </Box>
              </Box>
            </Box>
          ))}
      </Box>
    )
  }

  const links = (c: Crate) => (
    <Box gap={2}>
      {c.pr?.url && <Link href={c.pr.url} label={`Open PR #${c.pr.number}`} />}
      {c.url !== '' && <Link href={c.url} label={`Open issue #${c.number}`} />}
    </Box>
  )

  const opener = (w: Worker, label = 'Open this session') =>
    w.hostId !== null &&
    e.surface === 'desktop' && (
      <Box>
        <Button
          key={`open-${w.id}`}
          label={label}
          onPress={async () => {
            await $.process.run(['open', `claude://claude.ai/epitaxy/${w.hostId}`], { timeoutMs: 5_000 })
          }}
        />
      </Box>
    )

  // ---- One ticket: what it is, where it stands, who worked on it.
  const story = (c: Crate) => {
    const spells = workedOn(c.number, f)
    return (
      <Box flexDirection="column">
        <Button key={`work-${c.number}`} plain onPress={() => openBox($, c.number)}>
          <Text weight="semibold">
            #{c.number} {c.title}
          </Text>
        </Button>
        {(c.station !== 'shipped' || c.isMerged) && <Text dimColor>{c.note}</Text>}
        {spells.map(s => (
          <Text dimColor>
            Worked on by {s.worker.name}, {clockTime(s.from, now)} to {clockTime(s.to, now)}
          </Text>
        ))}
        {links(c)}
      </Box>
    )
  }

  // ---- One document in Product & Design. Its mockup is a page on this machine, which a Link can't open.
  const document = (d: Doc) => (
    <Box flexDirection="column">
      <Text weight="semibold">{d.slug}</Text>
      <Text dimColor>{sentence(d.note)}</Text>
      {d.mockup && e.surface === 'desktop' && (
        <Box>
          <Button
            key={`mockup-${d.slug}`}
            label="Open the mockup"
            onPress={async () => {
              await $.process.run(['open', d.mockup ?? ''], { timeoutMs: 5_000 })
            }}
          />
        </Box>
      )}
      {d.pr?.url && <Link href={d.pr.url} label={`Open PR #${d.pr.number}`} />}
    </Box>
  )

  // ---- One session: what it is on now.
  const session = (w: Worker) => {
    const last = picked === 'rest' ? w.notes?.reports.at(-1) : undefined
    const worked = picked === 'rest' ? workedLine(w, now) : null
    return (
      <Box flexDirection="column">
        <Text weight="semibold">
          {letter(w)} · {w.name}
        </Text>
        <Text color={w.state === 'waiting' ? 'warning' : undefined} dimColor={w.state === 'idle'}>
          {nowLine(w)}
        </Text>
        {w.state === 'busy' && w.notes?.step && w.notes.doing && <Text dimColor>Latest action: {w.notes.doing}</Text>}
        {worked !== null && <Text dimColor>{worked}</Text>}
        {last && (
          <Text>
            <Text dimColor>Reported {clockTime(last.at, now)}: </Text>
            {last.text}
          </Text>
        )}
        {opener(w)}
      </Box>
    )
  }

  const report = (r: { worker: Worker; at: string; text: string }) => (
    <Box flexDirection="column">
      <Text dimColor>
        {r.worker.name}, {clockTime(r.at, now)}
      </Text>
      <Text>{r.text}</Text>
    </Box>
  )

  // ---- The work in one box, in the order of the owner's questions; what does not exist is left out.
  const work = (c: Crate, p: Preview | null) => {
    const label = PLACES.find(x => x.id === c.station)?.label
    // Sessions can share a checkout: a resting one is here only if it worked on this ticket, whatever branch is out now.
    const people = f.workers.filter(w => w.ticket === c.number && (stationOf(w, f) !== null || w.notes?.tickets.some(t => t.number === c.number)))
    const isTeam = people.length > 1
    const planned = people.find(w => (w.notes?.steps ?? 0) > 0)?.notes
    const done = p?.criteria ?? (planned ? { done: planned.done, total: planned.steps } : null)
    const heading = (text: string) => <Text weight="semibold">{text}</Text>
    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="column">
          <Box justifyContent="space-between">
            <Text weight="bold" size="heading">
              #{c.number} {c.title}
            </Text>
            <Button key="shut" label="Close" plain dimColor onPress={() => update($, ticket, () => null)} />
          </Box>
          <Text dimColor>
            {label}
            {c.note === 'shipped' ? '' : `. ${sentence(c.note)}`}
          </Text>
        </Box>
        {p === null && <Text dimColor>Looking inside…</Text>}
        {p?.purpose && <Text>{p.purpose}</Text>}
        {done && <Progress label={p?.criteria ? 'Acceptance criteria' : "The session's steps"} value={done.done} max={done.total} valueText={`${done.done} of ${done.total}`} />}
        {people.length > 0 && (
          <Box flexDirection="column">
            {people.map(w => (
              <Box flexDirection="column">
                <Text color={w.state === 'waiting' ? 'warning' : undefined}>
                  {isTeam ? `${letter(w)} · ${w.name}. ` : ''}
                  {nowLine(w)}
                </Text>
                {w.state === 'busy' && w.notes?.step && w.notes.doing && <Text dimColor>Latest action: {w.notes.doing}</Text>}
              </Box>
            ))}
          </Box>
        )}
        {p !== null && p.files.length > 0 && (
          <Box flexDirection="column">
            {heading(p.against === null ? 'Changed in its PR' : `Changed against ${p.against}`)}
            {p.files.map(x => (
              <Text>
                {x.path} {x.isHidden ? <Text dimColor>changed</Text> : <Text color="success">+{x.added}</Text>}
                {!x.isHidden && <Text color="error"> −{x.removed}</Text>}
              </Text>
            ))}
            {p.more > 0 && <Text dimColor>and {p.more} more</Text>}
          </Box>
        )}
        {p !== null && (p.latest !== null || p.hidden.length > 0) && (
          <Box flexDirection="column">
            {p.latest && heading(`Latest change: ${p.latest.path}`)}
            {p.latest && <Code source={p.latest.diff} format="diff" path={p.latest.path} wrap="truncate-end" />}
            {p.hidden.length > 0 && <Text dimColor>{p.hidden.join(', ')} changed too. What is in {p.hidden.length > 1 ? 'them' : 'it'} is not shown.</Text>}
          </Box>
        )}
        {p !== null && p.commits.length > 0 && (
          <Box flexDirection="column">
            {heading('Last commits')}
            {p.commits.map(x => (
              <Text>
                <Text dimColor>{clockTime(x.at, now)}: </Text>
                {x.subject}
              </Text>
            ))}
          </Box>
        )}
        {p !== null && p.checks.length > 0 && (
          <Box flexDirection="column">
            {heading('Checks')}
            {p.checks.map(x => (
              <Text color={x.result === 'failed' ? 'error' : x.result === 'passed' ? 'success' : undefined}>
                {x.name}: {x.result}
              </Text>
            ))}
          </Box>
        )}
        {links(c)}
        {people.map(w => opener(w, isTeam ? `Open ${letter(w)} · ${w.name}` : undefined))}
      </Box>
    )
  }

  // ---- The panel under the scene: the open box, the clicked department's story, or everyone's one-liners.
  let panel
  if (box) {
    const p = await read($, preview)
    panel = work(box, p?.ticket === box.number ? p : null)
  } else if (picked !== null) {
    const crates = picked === 'rest' ? [] : f.crates.filter(c => c.station === (picked as Station))
    const people = workersAt(picked, f)
    const reports = reportsOn(crates.map(c => c.number), f)
    const total = picked === 'rest' ? people.length : countAt(picked, f)
    const left = picked === 'rest' || picked === 'product' ? 0 : total - Math.min(crates.length, TICKETS_LISTED)
    panel = (
      <Box flexDirection="column" gap={1}>
        <Box justifyContent="space-between">
          <Text weight="bold" size="heading">
            {PLACES.find(p => p.id === picked)?.label}
            {total > 0 ? ` · ${total}` : ''}
          </Text>
          <Button key="shut" label="Close" plain dimColor onPress={() => update($, place, () => null)} />
        </Box>
        {total === 0 && people.length === 0 && <Text dimColor>{EMPTY_HERE[picked]}</Text>}
        {people.map(session)}
        {picked === 'product' && docsAt(f).map(document)}
        {crates.slice(0, TICKETS_LISTED).map(story)}
        {left > 0 && <Text dimColor>and {left} more</Text>}
        {reports.length > 0 && <Text weight="semibold">What was reported about these tickets</Text>}
        {reports.map(report)}
      </Box>
    )
  } else {
    const active = f.workers.filter(w => w.state === 'busy')
    // The work nearest to done first: what waits in Intake must not push it off the list.
    const inside = STATIONS.toReversed().flatMap(s => f.crates.filter(c => c.station === s.id && (s.id !== 'shipped' || c.isMerged)))
    panel = (
      <Box flexDirection="column">
        {inside.length > 0 && (
          <Box gap={1} flexWrap="wrap">
            <Text dimColor>Look inside</Text>
            {inside.slice(0, BOXES_LISTED).map(c => (
              <Button key={`work-${c.number}`} label={`#${c.number}`} plain onPress={() => openBox($, c.number)} />
            ))}
            {inside.length > BOXES_LISTED && <Text dimColor>and {inside.length - BOXES_LISTED} more</Text>}
          </Box>
        )}
        {active.map(w => (
          <Text>
            {letter(w)} · {w.name}
            {w.ticket === null ? '' : ` on #${w.ticket}`}. {nowLine(w)}
          </Text>
        ))}
        <Text dimColor>Click a department to see the tickets there, who worked on them and what they reported. Click a box to see the work in it.</Text>
      </Box>
    )
  }

  return (
    <Box flexDirection="column" gap={1}>
      <Box flexDirection="column">
        <Text weight="bold">
          {f.project}
          {f.github === 'read' ? ` · ${f.shipped} shipped, ${toGo(f)} to go` : ''}
        </Text>
        {phase !== null && where !== 'glance' && <Text dimColor>{phase}</Text>}
      </Box>
      {waiting.length > 0 && (
        <Text color="warning" weight="bold">
          Needs you: {waiting.map(w => `${w.name} (${w.waitingFor ?? 'waiting'})`).join('; ')}
        </Text>
      )}
      {drawing}
      {e.surface !== 'terminal' && <Text dimColor>Lettered minions are real sessions; the manager and staff are not.</Text>}
      {where !== 'glance' && panel}
      {!f.isSessionsRead && <Text dimColor>Claude Code's session records couldn't be read, so no sessions are shown.</Text>}
      {f.isSessionsRead && f.workers.length === 0 && <Text dimColor>No sessions are open on this project.</Text>}
      {f.github === 'failed' && <Text dimColor>GitHub couldn't be read, so no tickets are shown.</Text>}
      {f.github === 'none' && (
        <Text dimColor>This project isn't on GitHub yet, so there are no tickets. Each issue you file there becomes a crate here.</Text>
      )}
      {where === 'chat' && (
        <Box>
          <Button key="beside" label="Keep it beside the chat" onPress={beside} />
        </Box>
      )}
    </Box>
  )
}
