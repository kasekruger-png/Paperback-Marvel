import {
    BadgeColor, Chapter, ChapterDetails, ChapterProviding, ContentRating,
    HomePageSectionsProviding, HomeSection, HomeSectionType, MangaProviding, PagedResults,
    PartialSourceManga, Request, SearchField, SearchRequest, SearchResultsProviding, SourceInfo, SourceIntents, SourceManga,
} from '@paperback/types'
import {
    API_URL, WEB_URL, ApiCategoryIssuesData, ApiCategorySeriesData, ApiEnvelope, ApiIssueSummary,
    ApiSeriesDetail, ApiSeriesIssuesData, ApiSeriesSummary, categoryIssuesUrl, categorySeriesUrl,
    formatIssueTitle, formatPeriod, imageUrl, issueWebUrl, makeUuidV4, mapSeriesStatus,
    parseIsoDate, parseIssueNumber, searchSeriesUrl, seriesDetailUrl, seriesIssuesUrl,
    seriesWebUrl, urlHost, viewerWebUrl,
} from './parser'

export const MarvelComicsInfo: SourceInfo = {
    version: '1.0.0',
    name: 'Marvel Comics',
    icon: 'icon.png',
    author: 'Cheese10',
    description: 'Catalog source for the new Marvel Comics platform (marvelcomicsapp.com, powered by WEBTOON). Browses series, issues, covers and creators. Reading requires the official Marvel Comics app/website with a signed-in account.',
    contentRating: ContentRating.MATURE,
    websiteBaseURL: WEB_URL,
    sourceTags: [{ text: 'Comics', type: BadgeColor.GREY }],
    intents: SourceIntents.MANGA_CHAPTERS | SourceIntents.HOMEPAGE_SECTIONS,
}

const READING_LIMITATION_NOTE =
    'In-app page reading is not available for this source: Marvel Comics App serves comic pages through an authenticated viewer API that requires a signed-in Marvel Comics account and active subscription. ' +
    'No authentication, subscription, or DRM protections are bypassed. Open the issue on the official Marvel Comics site or app to read.'

export class MarvelComics implements SearchResultsProviding, MangaProviding, ChapterProviding, HomePageSectionsProviding {
    // Paperback passes a cheerio instance when constructing the source; this JSON-only source does not need it.
    constructor(_cheerio?: unknown) {}

    private readonly deviceId = makeUuidV4()

    readonly requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 30000,
        interceptor: {
            interceptRequest: async (request: Request) => {
                const headers: Record<string, string> = { ...(request.headers ?? {}) }
                if (urlHost(request.url) === 'www.marvelcomicsapp.com') {
                    headers['D-Comics-Client-Platform'] = 'Web'
                    headers['D-Comics-Device-Name'] = 'Chrome'
                    headers['D-Comics-Timezone'] = 'America/New_York'
                    headers['Accept-Language'] = 'en'
                    headers['D-Comics-Device-Id'] = this.deviceId
                    headers['Accept'] = 'application/json'
                }
                request.headers = headers
                return request
            },
            interceptResponse: async response => response,
        },
    })

    private async fetchApiData<T>(url: string): Promise<T> {
        const response = await this.requestManager.schedule(App.createRequest({ url, method: 'GET' }), 1)
        if (response.status === 401 || response.status === 403) {
            throw new Error(`Marvel Comics rejected the anonymous catalog request (HTTP ${response.status}). Please retry later or visit ${WEB_URL} directly.`)
        }
        if (response.status !== 200) {
            let code = ''
            try {
                const errBody = (typeof response.data === 'string' ? JSON.parse(response.data) : response.data) as ApiEnvelope<unknown>
                if (errBody?.error?.code) code = ` (${errBody.error.code})`
            } catch { /* non-JSON error body */ }
            throw new Error(`Marvel Comics returned HTTP ${response.status}${code} for ${url}`)
        }
        const raw = response.data
        const body: ApiEnvelope<T> = (typeof raw === 'string' ? JSON.parse(raw) : raw) as ApiEnvelope<T>
        if (!body || body.success === false || body.data === undefined || body.data === null) {
            const code = body?.error?.code ? ` (${body.error.code})` : ''
            throw new Error(`Marvel Comics API returned an error${code} for ${url}`)
        }
        return body.data
    }

    private toPartialSeries(s: ApiSeriesSummary): PartialSourceManga {
        return App.createPartialSourceManga({
            mangaId: String(s.seriesId),
            title: (s.title ?? '').trim() || `Series ${s.seriesId}`,
            image: imageUrl(s.thumbnailUrl),
            subtitle: formatPeriod(s.publicationPeriod),
        })
    }

    private mapSeriesPage(data: ApiCategorySeriesData): PagedResults {
        const seen = new Set<string>()
        const results: PartialSourceManga[] = []
        for (const s of data.series ?? []) {
            if (!s || s.seriesId === undefined || s.seriesId === null) continue
            const id = String(s.seriesId)
            if (seen.has(id)) continue
            seen.add(id)
            results.push(this.toPartialSeries(s))
        }
        return App.createPagedResults({
            results,
            metadata: data.hasNext && data.cursor ? { cursor: data.cursor } : undefined,
        })
    }

    private mapIssueSeriesPage(data: ApiCategoryIssuesData): PagedResults {
        const seen = new Set<string>()
        const results: PartialSourceManga[] = []
        for (const issue of data.issues ?? []) {
            if (!issue || !issue.series || issue.series.seriesId === undefined || issue.series.seriesId === null) continue
            const id = String(issue.series.seriesId)
            if (seen.has(id)) continue
            seen.add(id)
            const num = (issue.issueNumber ?? '').replace(/^#/, '')
            results.push(App.createPartialSourceManga({
                mangaId: id,
                title: (issue.series.title || issue.title || `Series ${id}`).trim(),
                image: imageUrl(issue.thumbnailUrl),
                subtitle: num ? `Issue ${num}` : undefined,
            }))
        }
        return App.createPagedResults({
            results,
            metadata: data.hasNext && data.cursor ? { cursor: data.cursor } : undefined,
        })
    }

    getMangaShareUrl(mangaId: string): string {
        return seriesWebUrl(mangaId)
    }

    async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const d = await this.fetchApiData<ApiSeriesDetail>(seriesDetailUrl(mangaId))
        const creators = (d.creators ?? []).filter(c => typeof c === 'string' && c.trim())
        const formatLabel = d.viewerType === 'VERTICAL' ? 'Infinity Comic (Vertical)' : 'Page-Based Comic'
        const tags = [
            App.createTag({ id: `format.${d.viewerType === 'VERTICAL' ? 'vertical' : 'horizontal'}`, label: formatLabel }),
            App.createTag({ id: `status.${(d.status ?? 'unknown').toLowerCase()}`, label: mapSeriesStatus(d.status) }),
        ]
        const period = formatPeriod(d.publicationPeriod)
        if (period) tags.push(App.createTag({ id: `period.${period}`, label: `Published ${period}` }))

        const tagSections = [App.createTagSection({ id: 'info', label: 'Format & Status', tags })]
        if (creators.length) {
            tagSections.push(App.createTagSection({
                id: 'creators',
                label: 'Creators',
                tags: creators.slice(0, 30).map(c => App.createTag({
                    id: `creator.${c.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
                    label: c,
                })),
            }))
        }

        const author = creators.join(', ')
        return App.createSourceManga({
            id: mangaId,
            mangaInfo: App.createMangaInfo({
                titles: [(d.title ?? '').trim() || `Series ${mangaId}`],
                image: imageUrl(d.thumbnailUrl) || imageUrl(d.ogImageUrl),
                author,
                artist: author,
                status: mapSeriesStatus(d.status),
                desc: `${(d.description ?? '').trim()}\n\nNote: ${READING_LIMITATION_NOTE}`,
                tags: tagSections,
            }),
        })
    }

    async getChapters(mangaId: string): Promise<Chapter[]> {
        const raw: ApiIssueSummary[] = []
        const limit = 20
        let offset = 0
        for (let page = 0; page < 50; page++) {
            const data = await this.fetchApiData<ApiSeriesIssuesData>(seriesIssuesUrl(mangaId, offset, limit, 'NEWEST'))
            const batch = data.issues ?? []
            for (const it of batch) {
                if (it && it.issueId !== undefined && it.issueId !== null) raw.push(it)
            }
            offset += batch.length
            if (!data.hasNext || batch.length === 0) break
            if (data.totalCount !== undefined && offset >= data.totalCount) break
        }

        const seen = new Set<string>()
        const deduped: ApiIssueSummary[] = []
        for (const it of raw) {
            const id = String(it.issueId)
            if (seen.has(id)) continue
            seen.add(id)
            deduped.push(it)
        }

        // API returns NEWEST first; give newer issues higher sortingIndex values.
        return deduped.map((it, i) => App.createChapter({
            id: String(it.issueId),
            name: formatIssueTitle(it),
            chapNum: parseIssueNumber(it.issueNumber),
            sortingIndex: deduped.length - i,
            time: parseIsoDate(it.publicationDate),
        }))
    }

    async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        // Respect authentication, subscriptions and DRM. Never return fabricated or empty page lists.
        throw new Error(
            `Marvel Comics issue ${chapterId} cannot be read inside Paperback: the official viewer endpoint (${API_URL}/viewer/issues/${chapterId}) ` +
            `returns HTTP 401 (COM_0003) without a signed-in, subscribed Marvel Comics account, and protected pages are not extracted. ` +
            `Read this issue officially at ${viewerWebUrl(chapterId)} (issue info: ${issueWebUrl(chapterId)}; series page: ${this.getMangaShareUrl(mangaId)}).`,
        )
    }

    async getHomePageSections(cb: (section: HomeSection) => void): Promise<void> {
        const sections = [
            App.createHomeSection({ id: 'new_series', title: 'Newest Series', containsMoreItems: true, type: HomeSectionType.singleRowNormal, items: [] }),
            App.createHomeSection({ id: 'latest_releases', title: 'Latest Releases', containsMoreItems: true, type: HomeSectionType.singleRowNormal, items: [] }),
            App.createHomeSection({ id: 'browse_az', title: 'Browse Series (A-Z)', containsMoreItems: true, type: HomeSectionType.singleRowNormal, items: [] }),
        ]
        for (const s of sections) cb(s)

        const loaders: Array<Promise<void>> = [
            this.fetchApiData<ApiCategorySeriesData>(categorySeriesUrl()).then(d => {
                const p = this.mapSeriesPage(d)
                sections[0].items = p.results
                sections[0].containsMoreItems = Boolean(p.metadata)
                cb(sections[0])
            }).catch(() => undefined),
            this.fetchApiData<ApiCategoryIssuesData>(categoryIssuesUrl()).then(d => {
                const p = this.mapIssueSeriesPage(d)
                sections[1].items = p.results
                sections[1].containsMoreItems = Boolean(p.metadata)
                cb(sections[1])
            }).catch(() => undefined),
            this.fetchApiData<ApiCategorySeriesData>(categorySeriesUrl(undefined, 'A_TO_Z')).then(d => {
                const p = this.mapSeriesPage(d)
                sections[2].items = p.results
                sections[2].containsMoreItems = Boolean(p.metadata)
                cb(sections[2])
            }).catch(() => undefined),
        ]
        await Promise.all(loaders)
    }

    async getViewMoreItems(sectionId: string, metadata: { cursor?: string } | undefined): Promise<PagedResults> {
        const cursor = metadata?.cursor
        if (sectionId === 'new_series') {
            return this.mapSeriesPage(await this.fetchApiData<ApiCategorySeriesData>(categorySeriesUrl(cursor)))
        }
        if (sectionId === 'latest_releases') {
            return this.mapIssueSeriesPage(await this.fetchApiData<ApiCategoryIssuesData>(categoryIssuesUrl(cursor)))
        }
        if (sectionId === 'browse_az') {
            return this.mapSeriesPage(await this.fetchApiData<ApiCategorySeriesData>(categorySeriesUrl(cursor, 'A_TO_Z')))
        }
        throw new Error(`Unknown Marvel Comics home section: ${sectionId}`)
    }

    async getSearchFields(): Promise<SearchField[]> {
        return [App.createSearchField({ id: 'title', name: 'Title', placeholder: 'Search Marvel series' })]
    }

    async getSearchResults(request: SearchRequest, metadata: { offset?: number } | undefined): Promise<PagedResults> {
        const search = (request.title ?? '').trim()
        if (!search) return App.createPagedResults({ results: [], metadata: undefined })
        const offset = metadata?.offset ?? 0
        const limit = 20
        const data = await this.fetchApiData<{
            series?: ApiSeriesSummary[]
            hasNext?: boolean
            totalCount?: number
        }>(searchSeriesUrl(search, offset, limit))

        const seen = new Set<string>()
        const results: PartialSourceManga[] = []
        for (const s of data.series ?? []) {
            if (!s || s.seriesId === undefined || s.seriesId === null) continue
            const id = String(s.seriesId)
            if (seen.has(id)) continue
            seen.add(id)
            results.push(this.toPartialSeries(s))
        }

        // The backend windows search offsets by the requested limit (it may return fewer than 20
        // items per window). Advancing by the actual array length causes overlapping pages; advancing
        // by `limit` (0, 20, 40...) was verified live to return disjoint result sets.
        const nextOffset = offset + limit
        const hasNext = Boolean(data.hasNext) && (data.series ?? []).length > 0
        return App.createPagedResults({
            results,
            metadata: hasNext ? { offset: nextOffset } : undefined,
        })
    }
}
