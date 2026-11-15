import { beforeEach, describe, expect, it, vi } from 'vitest'

// The tools reach for the browser in a few places; none of that is under test here.
vi.hoisted(() => {
  const mem = new Map<string, string>()
  Object.assign(globalThis, {
    localStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    },
  })
})
vi.mock('./text', () => {
  const plainText = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
  return { plainText, textLength: (h: string) => plainText(h).length, isBlankHtml: (h: string) => plainText(h) === '', looksLikeUrl: () => false, normalizeUrl: (s: string) => s }
})
vi.mock('./sync', () => ({ useSync: { getState: () => ({}), setState: () => {} } }))
vi.mock('./calendar', () => ({ importWeekMeetings: async () => {} }))
vi.mock('./components/Sidebar', () => ({ ACCENTS: [] }))

import { useStore } from './store'
import { TOOL_SPECS, clipOutput } from './webmcp'
import type { Block } from './types'

const call = async (name: string, args: Record<string, unknown> = {}) => String(await TOOL_SPECS.find((t) => t.name === name)!.execute(args))
const data = () => useStore.getState().data
const monday = () => data().week.days.mon.map((b) => b.text)
const page = (name: string) => data().lists.find((l) => l.name === name)!

beforeEach(async () => {
  const s = useStore.getState()
  // An empty planner, and an undo stack with nothing left over from the test before.
  s.replaceData({ ...data(), week: { ...data().week, days: { mon: [], tue: [], wed: [], thu: [], fri: [], weekend: [], notes: [] } }, lists: [], archive: [] })
  while ((await call('undo_last')).startsWith('"')) {
    /* drop actions the last test left behind */
  }
})

describe('undo_last', () => {
  it('takes back the right call once the undo stack is full', async () => {
    const s = useStore.getState()
    for (let i = 0; i < 60; i++) s.addBlock({ kind: 'day', day: 'mon' }, `by hand ${i}`, 'todo')
    expect(s.historyLength()).toBe(50)
    await call('add_item', { text: 'from the tool', where: 'Monday' })
    expect(monday()).toContain('from the tool')
    expect(await call('undo_last')).toMatch(/^Put back: Added "from the tool"/)
    expect(monday()).not.toContain('from the tool')
    expect(monday()).toHaveLength(60)
  })

  it('stops for hand-made changes, and refuses a call whose steps are gone', async () => {
    const s = useStore.getState()
    await call('add_item', { text: 'tool one', where: 'Monday' })
    s.addBlock({ kind: 'day', day: 'mon' }, 'by hand', 'todo')
    await expect(call('undo_last')).rejects.toThrow(/1 change made by hand since/)
    // A document from elsewhere clears the stack; the stack growing back must not look like the old call.
    s.replaceData({ ...data() })
    s.addBlock({ kind: 'day', day: 'mon' }, 'later 1', 'todo')
    s.addBlock({ kind: 'day', day: 'mon' }, 'later 2', 'todo')
    expect(await call('undo_last')).toMatch(/can no longer be put back/)
    expect(monday()).toEqual(['tool one', 'by hand', 'later 1', 'later 2'])
  })

  it('can take back what a failed call left behind', async () => {
    const s = useStore.getState()
    s.addList('Goals', 'doc', { items: [{ id: 'g1', type: 'goal', text: 'Ship' } as Block] })
    // The second item is bad, so the first must not land either.
    await expect(call('plan_goal', { goal: 'Ship', confirmed: true, items: [{ text: 'a', where: 'Monday' }, { text: 'b', where: 'Monday', estimate: 'soon' }] })).rejects.toThrow(/Item 2 \("b"\).*Nothing was added/)
    expect(monday()).toEqual([])
    expect(await call('undo_last')).toMatch(/^Nothing to put back/)
  })
})

describe('lookups leave the document alone', () => {
  it('get_items on a journal with no entry for today does not start one', async () => {
    const s = useStore.getState()
    s.addList('Gratitude Journal', 'journal', { entries: [] })
    const before = data()
    const depth = s.historyLength()
    await call('get_items', { where: 'Gratitude Journal' })
    await call('get_items', { where: 'Gratitude Journal', date: '2026-01-05' })
    await expect(call('complete_item', { item: 'nothing', where: 'Gratitude Journal' })).rejects.toThrow()
    expect(data()).toBe(before)
    expect(s.historyLength()).toBe(depth)
  })

  it('add_item still starts the entry it writes into, and add_items starts none when an item is bad', async () => {
    const s = useStore.getState()
    s.addList('Gratitude Journal', 'journal', { entries: [] })
    await expect(call('add_items', { items: [{ text: 'fine', where: 'Gratitude Journal' }, { text: 'bad', where: 'Monday', estimate: 'soon' }] })).rejects.toThrow(/Nothing was added/)
    expect(page('Gratitude Journal').entries).toEqual([])
    await call('add_item', { text: 'the sun', where: 'Gratitude Journal', date: '2026-01-05' })
    const entries = page('Gratitude Journal').entries!
    expect(entries).toHaveLength(1)
    expect(entries[0].date).toBe('2026-01-05')
    expect(entries[0].blocks.map((b) => b.text)).toContain('the sun')
  })

  it('rejects a day that does not exist', async () => {
    useStore.getState().addList('Roadmap', 'doc', { items: [] })
    await expect(call('get_items', { where: 'Roadmap', date: '2026-02-31' })).rejects.toThrow(/YYYY-MM-DD/)
  })
})

describe('edit_item', () => {
  it('changes nothing when one field is bad', async () => {
    await call('add_item', { text: 'Standup', where: 'Monday' })
    await expect(call('edit_item', { item: 'Standup', text: 'Renamed', estimate: '1h', type: 'banana' })).rejects.toThrow(/Nothing was changed/)
    const b = data().week.days.mon[0]
    expect(b.text).toBe('Standup')
    expect(b.minutes).toBeUndefined()
  })

  it('only turns an item into the kinds it documents', async () => {
    await call('add_item', { text: 'Standup', where: 'Monday' })
    for (const type of ['calendar', 'goal', 'divider']) {
      await expect(call('edit_item', { item: 'Standup', type })).rejects.toThrow(/type must be one of/)
    }
    expect(data().week.days.mon[0].type).toBe('todo')
    await call('edit_item', { item: 'Standup', type: 'bullet' })
    expect(data().week.days.mon[0].type).toBe('bullet')
  })
})

describe('move_item', () => {
  it('places an item above another on a day of a page calendar', async () => {
    useStore.getState().addList('Roadmap', 'doc', { items: [] })
    await call('add_item', { text: 'Ship beta', where: 'Roadmap', date: '2026-11-20' })
    await call('add_item', { text: 'Write notes', where: 'Monday' })
    await call('move_item', { item: 'Write notes', to: 'Roadmap', date: '2026-11-20', before: 'Ship beta' })
    expect(page('Roadmap').schedule!['2026-11-20'].map((b) => b.text)).toEqual(['Write notes', 'Ship beta'])
  })

  it('adds no calendar when the anchor is not there', async () => {
    useStore.getState().addList('Roadmap', 'doc', { items: [] })
    await call('add_item', { text: 'Write notes', where: 'Monday' })
    await expect(call('move_item', { item: 'Write notes', to: 'Roadmap', date: '2026-11-20', before: 'Ship beta' })).rejects.toThrow(/Nothing was moved/)
    expect(page('Roadmap').items).toEqual([])
    expect(monday()).toEqual(['Write notes'])
  })
})

describe('finding an item', () => {
  it('reads a short query as text, not as the start of an id', async () => {
    const s = useStore.getState()
    s.insertBlocks({ kind: 'day', day: 'mon' }, undefined, [
      { id: 'ad0000aa', type: 'todo', text: 'Water the plants', done: false },
      { id: 'ffff0000', type: 'todo', text: 'Ad copy', done: false },
    ], undefined, false)
    expect(await call('complete_item', { item: 'ad' })).toMatch(/Checked off "Ad copy"/)
    expect(await call('complete_item', { item: 'ad0000' })).toMatch(/Checked off "Water the plants"/)
  })
})

describe('long answers', () => {
  it('cuts at a line and says what is missing', () => {
    const long = Array.from({ length: 80 }, (_, i) => `- line number ${i} with some words on it`).join('\n')
    const out = clipOutput(long)
    expect(out.length).toBeLessThanOrEqual(1400)
    const kept = out.split('\n').filter((l) => l.startsWith('- line')).length
    expect(out).toContain(`… cut here: ${80 - kept} more lines not shown.`)
    expect(clipOutput('short')).toBe('short')
  })

  it('accounts for every day of a week too full to list whole', async () => {
    const s = useStore.getState()
    for (const day of ['mon', 'tue', 'wed', 'thu', 'fri'] as const) {
      for (let i = 0; i < 9; i++) s.addBlock({ kind: 'day', day }, `${day} thing number ${i} to get done`, 'todo')
    }
    const out = clipOutput(await call('get_items'))
    expect(out.length).toBeLessThanOrEqual(1400)
    expect(out).not.toContain('cut here')
    for (const label of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Weekend', 'Notes']) expect(out).toContain(label)
    expect(out).toMatch(/9 items, 9 open; get_items with where: "/)
  })
})

describe('annotations', () => {
  it('flags the tools that hand back imported meeting titles', () => {
    for (const name of ['get_items', 'search', 'prep_meetings', 'get_review', 'get_stale']) {
      expect(TOOL_SPECS.find((t) => t.name === name)!.annotations?.untrustedContentHint, name).toBe(true)
    }
  })

  it('keeps descriptions within the size agents are given', () => {
    for (const t of TOOL_SPECS) expect(t.description.length, t.name).toBeLessThanOrEqual(500)
  })
})
