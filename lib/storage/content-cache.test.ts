import test from 'ava'
import sinon from 'sinon'
import { loadNeighbours, withContentCache } from './content-cache'
import { Content, Storage } from './types'

const content = (key: string) => ({ title: key }) as Content

const createCachedStorage = (
  getContent: (key: string) => Promise<Content | null>,
  max?: number
) => {
  const load = sinon.spy(getContent)
  const storage = withContentCache(
    { getContent: load } as unknown as Storage,
    max
  )
  return { load, storage, loadedKeys: () => load.args.map(([key]) => key) }
}

test('#withContentCache shares a request in flight and drops the least recently read article', async (t) => {
  const { storage, loadedKeys } = createCachedStorage(
    async (key) => content(key),
    2
  )
  const [first, second] = await Promise.all([
    storage.getContent('a'),
    storage.getContent('a')
  ])
  t.is(first, second)
  t.deepEqual(loadedKeys(), ['a'])

  await storage.getContent('b')
  await storage.getContent('a')
  await storage.getContent('c')
  await storage.getContent('a')
  t.deepEqual(loadedKeys(), ['a', 'b', 'c'])
  await storage.getContent('b')
  t.deepEqual(loadedKeys(), ['a', 'b', 'c', 'b'])
})

test('#withContentCache asks again for an article that failed or was missing', async (t) => {
  const answers = [
    () => Promise.reject(new Error('offline')),
    () => Promise.resolve(null),
    () => Promise.resolve(content('a'))
  ]
  const { storage, load } = createCachedStorage(() => answers.shift()!())

  await t.throwsAsync(storage.getContent('a'), { message: 'offline' })
  t.is(await storage.getContent('a'), null as unknown as Content)
  t.is((await storage.getContent('a')).title, 'a')
  t.is((await storage.getContent('a')).title, 'a')
  t.is(load.callCount, 3)
})

test('#loadNeighbours loads the next, then the previous article, after the open one', async (t) => {
  const entries = ['a', 'b', 'c', 'd'].map((key) => ({ key }))
  const loadAround = async (openKey: string) => {
    let loading = 0
    const { storage, loadedKeys } = createCachedStorage(async (key) => {
      t.is(++loading, 1, 'one request at a time')
      await new Promise((resolve) => setImmediate(resolve))
      loading--
      return content(key)
    })
    await loadNeighbours(storage, entries, openKey, () => true)
    return loadedKeys()
  }

  t.deepEqual(await loadAround('b'), ['b', 'c', 'a'])
  t.deepEqual(await loadAround('a'), ['a', 'b'])
  t.deepEqual(await loadAround('d'), ['d', 'c'])
  // A deep link can open an article the list has not loaded
  t.deepEqual(await loadAround('elsewhere'), [])
})

test('#loadNeighbours stops when the reader moved on, and swallows failures', async (t) => {
  const entries = ['a', 'b', 'c'].map((key) => ({ key }))

  const moved = createCachedStorage(async (key) => content(key))
  await loadNeighbours(
    moved.storage,
    entries,
    'b',
    () => !moved.loadedKeys().includes('c')
  )
  t.deepEqual(moved.loadedKeys(), ['b', 'c'])

  const offline = createCachedStorage(() =>
    Promise.reject(new Error('offline'))
  )
  await t.notThrowsAsync(
    loadNeighbours(offline.storage, entries, 'b', () => true)
  )
  t.deepEqual(offline.loadedKeys(), ['b'])

  const nextIsGone = createCachedStorage(async (key) => {
    if (key === 'c') throw new Error('not found')
    return content(key)
  })
  await loadNeighbours(nextIsGone.storage, entries, 'b', () => true)
  t.deepEqual(nextIsGone.loadedKeys(), ['b', 'c', 'a'])
})
