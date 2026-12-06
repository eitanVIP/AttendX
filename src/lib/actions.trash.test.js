import { beforeEach, describe, expect, it, vi } from 'vitest'

// Stands in for Firestore (see actions.purchases.test.js): writes are recorded
// per batch, and reads come from a small fake cache/server.
const store = vi.hoisted(() => ({ ops: [], batches: [], autoId: 0, cache: {}, server: {}, serverReads: 0 }))

vi.mock('firebase/firestore', () => {
  const record = (op, ref, data) => store.ops.push({ op, path: ref.path, data })
  const snap = (data) => ({ exists: () => data !== undefined, data: () => data })
  return {
    addDoc: async (ref, data) => record('add', ref, data),
    collection: (_db, ...segments) => ({ path: segments.join('/'), isCollection: true }),
    deleteDoc: async (ref) => record('delete', ref),
    doc: (first, ...segments) =>
      first?.isCollection && segments.length === 0
        ? { path: `${first.path}/auto${++store.autoId}`, id: `auto${store.autoId}` }
        : { path: segments.join('/'), id: segments.at(-1) },
    getDoc: async (ref) => {
      store.serverReads++
      return snap(store.server[ref.path])
    },
    getDocFromCache: async (ref) => {
      if (!(ref.path in store.cache)) throw new Error('not cached')
      return snap(store.cache[ref.path])
    },
    getDocs: async () => ({ docs: [], empty: true }),
    query: (ref) => ref,
    setDoc: async (ref, data) => record('set', ref, data),
    updateDoc: async (ref, data) => record('update', ref, data),
    where: () => ({}),
    writeBatch: () => {
      const ops = []
      const batch = {
        set: (ref, data) => ops.push({ op: 'set', path: ref.path, data }),
        update: (ref, data) => ops.push({ op: 'update', path: ref.path, data }),
        delete: (ref) => ops.push({ op: 'delete', path: ref.path }),
        commit: async () => {
          store.ops.push(...ops)
        },
      }
      store.batches.push(ops)
      return batch
    },
  }
})

vi.mock('../firebase', () => ({ auth: { currentUser: { uid: 'u1', email: 'admin@example.test' } }, db: { __db: true } }))

const { deleteMatch, deleteMatches, deleteStudent, restoreFromTrash, restoreManyFromTrash } = await import('./actions')

const TEAM = 'team1'
const logLines = () => store.ops.filter((o) => o.path.startsWith(`teams/${TEAM}/log/`))
const trashCopies = () => store.ops.filter((o) => o.op === 'set' && o.path.startsWith(`teams/${TEAM}/trash/`))
const deletes = () => store.ops.filter((o) => o.op === 'delete')

beforeEach(() => {
  store.ops.length = 0
  store.batches.length = 0
  store.autoId = 0
  store.cache = {}
  store.server = {}
  store.serverReads = 0
})

describe('deleting into Recently deleted', () => {
  it('copies the stored document (not the page copy) and deletes it, with one log line', async () => {
    store.cache[`teams/${TEAM}/students/s1`] = { fullName: 'Dana', order: 3 }
    const entry = await deleteStudent(TEAM, { id: 's1', fullName: 'Dana', active: true, attendancePercent: 80 })
    expect(trashCopies()).toHaveLength(1)
    expect(trashCopies()[0].data).toMatchObject({ kind: 'student', label: 'Dana', originalId: 's1', data: { fullName: 'Dana', order: 3 } })
    expect(deletes().map((o) => o.path)).toEqual([`teams/${TEAM}/students/s1`])
    expect(logLines()).toHaveLength(1)
    expect(entry).toMatchObject({ kind: 'student', originalId: 's1', data: { fullName: 'Dana', order: 3 } })
  })

  it('reads from the device cache when it can, and from the server only when it must', async () => {
    store.cache[`teams/${TEAM}/matches/m1`] = { label: 'Q1' }
    await deleteMatch(TEAM, { id: 'm1', label: 'Q1' })
    expect(store.serverReads).toBe(0)

    store.server[`teams/${TEAM}/matches/m2`] = { label: 'Q2' }
    await deleteMatch(TEAM, { id: 'm2', label: 'Q2' })
    expect(store.serverReads).toBe(1)
    expect(trashCopies().map((o) => o.data.data)).toEqual([{ label: 'Q1' }, { label: 'Q2' }])
  })

  it('deletes nothing and returns null when the document is already gone', async () => {
    expect(await deleteMatch(TEAM, { id: 'gone', label: 'Q9' })).toBeNull()
    expect(store.ops).toEqual([])
  })

  it('deletes many matches in batches with a single log line', async () => {
    const matches = Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, label: `Q${i}` }))
    for (const m of matches) store.cache[`teams/${TEAM}/matches/${m.id}`] = { label: m.label }
    const entries = await deleteMatches(TEAM, matches, 'Qualifications')
    expect(entries).toHaveLength(20)
    expect(trashCopies()).toHaveLength(20)
    expect(deletes()).toHaveLength(20)
    expect(logLines()).toHaveLength(1)
    expect(logLines()[0].data.summary).toBe('Deleted 20 matches of Qualifications')
    expect(store.serverReads).toBe(0)
    // 41 writes in batches of at most 15, not one request per write.
    expect(store.batches.map((b) => b.length)).toEqual([15, 15, 11])
  })
})

describe('restoring from Recently deleted', () => {
  const entry = (id, kind, originalId, data) => ({ id, kind, originalId, label: originalId, data })

  it('puts one item back and removes its copy, in one batch', async () => {
    await restoreFromTrash(TEAM, entry('t1', 'task', 'k1', { title: 'Wire it', googleCalendarEventId: 'x' }))
    expect(store.batches).toHaveLength(1)
    expect(store.ops).toEqual([
      { op: 'set', path: `teams/${TEAM}/tasks/k1`, data: { title: 'Wire it' } },
      { op: 'delete', path: `teams/${TEAM}/trash/t1` },
      expect.objectContaining({ op: 'set', path: expect.stringMatching(`^teams/${TEAM}/log/`) }),
    ])
  })

  it('puts many back with a single log line', async () => {
    await restoreManyFromTrash(TEAM, [entry('t1', 'match', 'm1', { label: 'Q1' }), entry('t2', 'match', 'm2', { label: 'Q2' })])
    expect(store.ops.filter((o) => o.op === 'set' && o.path.includes('/matches/'))).toHaveLength(2)
    expect(logLines()).toHaveLength(1)
    expect(logLines()[0].data.summary).toBe('Restored 2 items from Recently deleted')
  })

  it('refuses an unknown kind before writing anything', () => {
    expect(() => restoreManyFromTrash(TEAM, [entry('t1', 'robot', 'r1', {})])).toThrow('Unknown kind')
    expect(store.ops).toEqual([])
  })
})
