// Offline tests for Marvel Comics (marvelcomicsapp.com). Uses real captured API payloads; no network.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
require('@paperback/runtime-polyfills')
const { MarvelComics } = require('../tmp/MarvelComics/MarvelComics')
const parser = require('../tmp/MarvelComics/parser')

const fx = name => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8'))
const cat1 = fx('cat-series-p1.json')
const cat2 = fx('cat-series-p2.json')
const catIssues = fx('cat-issues-p1.json')
const seriesDetail = fx('series-detail.json')
const issuesP1 = fx('series-issues-p1.json')
const big1 = fx('series-issues-big-p1.json')
const big2 = fx('series-issues-big-p2.json')
const multiMeta = fx('multipage-series.json')
const search1 = fx('search-p1.json')
const search2 = fx('search-p2.json')
const viewer401 = fx('viewer-401.json')

async function main() {
    const savedURL = globalThis.URL
    const savedUSP = globalThis.URLSearchParams
    globalThis.URL = undefined
    globalThis.URLSearchParams = undefined
    try {
        // Parser helpers must work without URL / URLSearchParams (JavaScriptCore on iOS).
        assert.equal(parser.urlHost('https://www.marvelcomicsapp.com:443/api/v1/series/1'), 'www.marvelcomicsapp.com')
        assert.match(parser.makeUuidV4(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
        assert.equal(parser.imageUrl('javascript:alert(1)'), '')
        assert.equal(parser.imageUrl('data:image/png;base64,AAAA'), '')
        assert.equal(parser.mapSeriesStatus('COMPLETED'), 'Completed')
        assert.equal(parser.mapSeriesStatus('ONGOING'), 'Ongoing')
        assert.equal(parser.parseIssueNumber('#12'), 12)
        assert.ok(!parser.searchSeriesUrl('bat man', 0, 20).includes('bat man'))

        const src = new MarvelComics()

        // Request interceptor checks (reassign headers for Swift bridge, anonymous public headers only).
        const intercepted = await src.requestManager.interceptor.interceptRequest({
            url: parser.seriesDetailUrl(5039), method: 'GET', headers: { 'X-Test': '1' },
        })
        assert.equal(intercepted.headers['X-Test'], '1')
        assert.equal(intercepted.headers['D-Comics-Client-Platform'], 'Web')
        assert.match(intercepted.headers['D-Comics-Device-Id'], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
        assert.equal(intercepted.headers.Cookie, undefined)
        assert.equal(intercepted.headers['D-Comics-Token'], undefined)
        assert.equal(intercepted.headers.traceparent, undefined)
        assert.equal(intercepted.headers['User-Agent'], undefined)
        const cdnReq = await src.requestManager.interceptor.interceptRequest({
            url: 'https://dcp-ops-phinf.pstatic.net/cover.jpg', method: 'GET', headers: {},
        })
        assert.equal(cdnReq.headers['D-Comics-Device-Id'], undefined)

        let failMode = null
        src.requestManager.schedule = async (req) => {
            const r = await src.requestManager.interceptor.interceptRequest({ ...req, headers: { ...(req.headers || {}) } })
            assert.ok(r.headers['D-Comics-Device-Id'], 'device header attached on API request')
            const u = new URLShimParse(r.url)
            if (failMode === '400') return { status: 400, data: JSON.stringify({ success: false, error: { code: 'COM_0002' } }) }
            if (failMode === '401') return { status: 401, data: JSON.stringify(viewer401) }
            if (u.path === '/api/v1/explore/categories/series') {
                if (u.params.sort === 'A_TO_Z') return ok(cat1)
                return ok(u.params.cursor ? cat2 : cat1)
            }
            if (u.path === '/api/v1/explore/categories/issues') return ok(catIssues)
            if (u.path === '/api/v1/series/5039') return ok(seriesDetail)
            if (u.path === '/api/v1/series/5039/issues') return ok(issuesP1)
            if (u.path === `/api/v1/series/${multiMeta.seriesId}/issues`) {
                return ok(u.params.offset === '0' ? big1 : big2)
            }
            if (u.path === '/api/v1/explore/search/series') {
                return ok(u.params.offset === '0' ? search1 : search2)
            }
            throw new Error(`Unexpected mock URL: ${r.url}`)
        }
        function ok(env) { return { status: 200, data: JSON.stringify(env) } }
        function URLShimParse(u) {
            // Pure string parser so tests never depend on global URL.
            const [pathPart, queryPart] = u.split('?')
            const params = {}
            if (queryPart) for (const kv of queryPart.split('&')) {
                const i = kv.indexOf('=')
                params[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1))
            }
            const pathIdx = pathPart.indexOf('/api/')
            return { path: pathPart.slice(pathIdx), params }
        }

        // 1. Home sections + pagination
        const seenStates = []
        await src.getHomePageSections(s => { seenStates.push({ id: s.id, count: s.items.length }) })
        assert.ok(seenStates.length >= 3, 'initial blank callbacks emitted')
        const moreSeries = await src.getViewMoreItems('new_series', { cursor: cat1.data.cursor })
        assert.ok(moreSeries.results.length > 0)
        const p1Ids = new Set(cat1.data.series.map(x => String(x.seriesId)))
        assert.ok(moreSeries.results.every(x => !p1Ids.has(x.mangaId)), 'page 2 cursor returns distinct series')
        assert.ok(moreSeries.metadata && moreSeries.metadata.cursor, 'cursor metadata carried forward')

        const latest = await src.getViewMoreItems('latest_releases', undefined)
        assert.ok(latest.results.length > 0)
        assert.equal(new Set(latest.results.map(x => x.mangaId)).size, latest.results.length, 'latest releases deduped per page')
        const az = await src.getViewMoreItems('browse_az', undefined)
        assert.ok(az.results.length > 0)
        await assert.rejects(() => src.getViewMoreItems('bogus', undefined), /Unknown Marvel Comics home section/)

        // 2. Details
        const details = await src.getMangaDetails('5039')
        assert.equal(details.id, '5039')
        assert.equal(details.mangaInfo.titles[0], seriesDetail.data.title)
        assert.ok(details.mangaInfo.image.startsWith('https://'))
        assert.ok(details.mangaInfo.author.includes('Saladin Ahmed'))
        assert.equal(details.mangaInfo.status, 'Ongoing')
        assert.ok(details.mangaInfo.desc.includes('official Marvel Comics'))
        assert.ok(details.mangaInfo.tags.length >= 1)
        assert.equal(src.getMangaShareUrl('5039'), 'https://www.marvelcomicsapp.com/series/5039')

        // 3. Multi-page chapters (real 26-issue series captured across two offsets)
        const chapters = await src.getChapters(String(multiMeta.seriesId))
        assert.equal(chapters.length, big1.data.totalCount)
        assert.equal(new Set(chapters.map(c => c.id)).size, chapters.length, 'chapter IDs unique')
        assert.equal(chapters[0].id, String(big1.data.issues[0].issueId))
        assert.equal(chapters[chapters.length - 1].id, String(big2.data.issues[big2.data.issues.length - 1].issueId))
        assert.ok(chapters.every(c => c.chapNum > 0 && c.time instanceof Date))

        // 4. Search pagination advances by window limit (20, not returned count)
        const sPage1 = await src.getSearchResults({ title: 'spider' }, undefined)
        assert.equal(sPage1.results.length, search1.data.series.length)
        assert.equal(sPage1.metadata.offset, 20)
        const sPage2 = await src.getSearchResults({ title: 'spider' }, sPage1.metadata)
        assert.equal(sPage2.results.length, search2.data.series.length)
        if (sPage2.metadata) assert.equal(sPage2.metadata.offset, 40)
        const s1Ids = new Set(sPage1.results.map(x => x.mangaId))
        assert.ok(sPage2.results.every(x => !s1Ids.has(x.mangaId)), 'search pages have no overlap')
        const empty = await src.getSearchResults({ title: '   ' }, undefined)
        assert.deepEqual(empty.results, [])

        // 5. API error envelopes and HTTP errors surface cleanly
        failMode = '400'
        await assert.rejects(() => src.getMangaDetails('5039'), /COM_0002/)
        failMode = '401'
        await assert.rejects(() => src.getMangaDetails('5039'), /HTTP 401/)
        failMode = null

        // 6. Reading limitation is explicit and never returns empty/fabricated pages
        await assert.rejects(
            () => src.getChapterDetails('5039', String(issuesP1.data.issues[0].issueId)),
            err => err.message.includes('COM_0003') && err.message.includes('https://www.marvelcomicsapp.com/viewer/'),
        )

        console.log('PASS offline Marvel Comics tests (JSCore-safe globals, headers, pagination, details, multi-page chapters, search, errors, reader limitation)')
    } finally {
        globalThis.URL = savedURL
        globalThis.URLSearchParams = savedUSP
    }
}

main().catch(err => { console.error(err); process.exit(1) })
