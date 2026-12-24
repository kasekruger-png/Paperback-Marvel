// Live integration tests against https://www.marvelcomicsapp.com (public anonymous catalog API).
const assert = require('node:assert/strict')
require('@paperback/runtime-polyfills')
const { MarvelComics } = require('../tmp/MarvelComics/MarvelComics')
const parser = require('../tmp/MarvelComics/parser')

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function fetchWithRetry(url, headers) {
    let lastErr
    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            const res = await fetch(url, { headers })
            if (res.status >= 500 && attempt < 3) { await sleep(800 * attempt); continue }
            return res
        } catch (err) {
            lastErr = err
            if (attempt < 3) await sleep(800 * attempt)
        }
    }
    throw lastErr
}

async function main() {
    const src = new MarvelComics()
    src.requestManager.schedule = async (req) => {
        const r = await src.requestManager.interceptor.interceptRequest({ ...req, headers: { ...(req.headers || {}) } })
        const res = await fetchWithRetry(r.url, r.headers)
        const data = await res.text()
        return { status: res.status, data }
    }

    // 1. Browse (cursor pagination, page 1 vs page 2)
    const p1 = await src.getViewMoreItems('new_series', undefined)
    assert.ok(p1.results.length >= 5, 'browse page 1 returns series')
    assert.ok(p1.metadata && p1.metadata.cursor, 'browse page 1 exposes next cursor')
    const p2 = await src.getViewMoreItems('new_series', p1.metadata)
    assert.ok(p2.results.length > 0, 'browse page 2 returns series')
    const p1Ids = new Set(p1.results.map(x => x.mangaId))
    const overlap = p2.results.filter(x => p1Ids.has(x.mangaId)).length
    assert.ok(overlap < p2.results.length / 2, 'browse pages are predominantly distinct')
    console.log(`PASS live browse pagination (page 1: ${p1.results.length}, page 2: ${p2.results.length}, overlap: ${overlap})`)

    // 2. Home sections (all three populated with live data)
    let finalSections = {}
    await src.getHomePageSections(s => { finalSections[s.id] = { count: s.items.length, more: s.containsMoreItems } })
    for (const id of ['new_series', 'latest_releases', 'browse_az']) {
        assert.ok(finalSections[id] && finalSections[id].count > 0, `home section ${id} populated`)
    }
    console.log('PASS live home sections', JSON.stringify(finalSections))

    // 3. Latest releases view-more
    const latest = await src.getViewMoreItems('latest_releases', undefined)
    assert.ok(latest.results.length > 0)
    assert.equal(new Set(latest.results.map(x => x.mangaId)).size, latest.results.length)
    console.log(`PASS live latest releases (${latest.results.length} unique series)`)

    // 4. Details + share URL + cover image delivery on public CDN
    const targetId = p1.results[0].mangaId
    const details = await src.getMangaDetails(targetId)
    assert.ok(details.mangaInfo.titles[0])
    assert.ok(details.mangaInfo.image.startsWith('https://'))
    assert.ok(details.mangaInfo.status.length > 0)
    assert.equal(src.getMangaShareUrl(targetId), `https://www.marvelcomicsapp.com/series/${targetId}`)
    const imgRes = await fetchWithRetry(details.mangaInfo.image, {})
    assert.equal(imgRes.status, 200)
    const contentType = imgRes.headers.get('content-type') || ''
    assert.ok(contentType.startsWith('image/'), `cover content-type is image/* (${contentType})`)
    const buf = Buffer.from(await imgRes.arrayBuffer())
    assert.ok(buf.length > 1000, 'cover image has non-trivial bytes')
    console.log(`PASS live details and cover delivery (${details.mangaInfo.titles[0]}, ${buf.length} bytes, ${contentType})`)

    // 5. Chapters (dynamic series + multi-page historical series)
    const dynChapters = await src.getChapters(targetId)
    assert.ok(dynChapters.length >= 1)
    assert.equal(new Set(dynChapters.map(c => c.id)).size, dynChapters.length)

    const multiMeta = require('./fixtures/multipage-series.json')
    const multiChapters = await src.getChapters(String(multiMeta.seriesId))
    assert.equal(new Set(multiChapters.map(c => c.id)).size, multiChapters.length)
    assert.ok(multiChapters.length >= 21, `multi-page series returns all offsets (${multiChapters.length})`)
    console.log(`PASS live issue listings (dynamic series: ${dynChapters.length}; multi-page ${multiMeta.seriesId}: ${multiChapters.length})`)

    // 6. Search + second search page via actual offset
    const s1 = await src.getSearchResults({ title: 'spider' }, undefined)
    assert.ok(s1.results.length > 0)
    if (s1.metadata) {
        const seenIds = new Set(s1.results.map(x => x.mangaId))
        let meta = s1.metadata
        for (let page = 2; page <= 4 && meta; page++) {
            const sp = await src.getSearchResults({ title: 'spider' }, meta)
            assert.ok(sp.results.every(x => !seenIds.has(x.mangaId)), `live search page ${page} has no overlap with earlier pages`)
            for (const r of sp.results) seenIds.add(r.mangaId)
            meta = sp.metadata
        }
    }
    console.log(`PASS live search (${s1.results.length} results on page 1${s1.metadata ? `, next offset ${s1.metadata.offset}` : ''})`)

    // 7. Reading access restriction respected (clear error, official link, never fabricated pages)
    await assert.rejects(
        () => src.getChapterDetails(targetId, dynChapters[0].id),
        err => err.message.includes('COM_0003') && err.message.includes('https://www.marvelcomicsapp.com/viewer/'),
    )
    console.log('PASS reading restriction reported cleanly (no DRM/auth bypass attempted)')
    console.log('ALL LIVE MARVEL TESTS PASSED')
}

main().catch(err => { console.error(err); process.exit(1) })
