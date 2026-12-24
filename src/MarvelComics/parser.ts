export const API_URL = 'https://www.marvelcomicsapp.com/api/v1'
export const WEB_URL = 'https://www.marvelcomicsapp.com'

export interface PublicationPeriod {
    startYear?: number
    endYear?: number
    ongoing?: boolean
}

export interface ApiSeriesSummary {
    seriesId: number
    title: string
    publicationPeriod?: PublicationPeriod
    badges?: string[]
    issueCount?: number
    viewerType?: string
    thumbnailUrl?: string
}

export interface ApiCategorySeriesData {
    series?: ApiSeriesSummary[]
    hasNext?: boolean
    cursor?: string | null
}

export interface ApiIssueSummary {
    issueId: number
    issueNumber?: string
    title?: string
    viewerType?: string
    thumbnailUrl?: string
    publicationDate?: string
    series?: {
        seriesId: number
        title?: string
        startYear?: number
    }
}

export interface ApiCategoryIssuesData {
    issues?: ApiIssueSummary[]
    hasNext?: boolean
    cursor?: string | null
}

export interface ApiSeriesIssuesData {
    issues?: ApiIssueSummary[]
    totalCount?: number
    offset?: number
    limit?: number
    hasNext?: boolean
}

export interface ApiSeriesDetail {
    seriesId: number
    title: string
    publicationPeriod?: PublicationPeriod
    description?: string
    issueCount?: number
    status?: string
    viewerType?: string
    thumbnailUrl?: string
    ogImageUrl?: string
    creators?: string[]
}

export interface ApiEnvelope<T> {
    success?: boolean
    data?: T
    error?: { code?: string; message?: string } | null
}

/** RFC4122 v4 UUID built with pure JS (no crypto / URL globals required). */
export function makeUuidV4(): string {
    const hex = '0123456789abcdef'
    let out = ''
    for (let i = 0; i < 36; i++) {
        if (i === 8 || i === 13 || i === 18 || i === 23) out += '-'
        else if (i === 14) out += '4'
        else if (i === 19) out += hex[(Math.random() * 4 | 0) + 8]
        else out += hex[Math.floor(Math.random() * 16)]
    }
    return out
}

export function urlHost(url: string): string {
    const m = /^https?:\/\/([^/?#]+)/i.exec(url || '')
    if (!m) return ''
    return m[1].split(':')[0].toLowerCase()
}

export function query(pairs: Array<[string, string]>): string {
    return pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')
}

export function seriesDetailUrl(id: string | number): string {
    return `${API_URL}/series/${encodeURIComponent(String(id))}`
}

export function seriesIssuesUrl(id: string | number, offset: number, limit = 20, sort: 'NEWEST' | 'OLDEST' = 'NEWEST'): string {
    return `${API_URL}/series/${encodeURIComponent(String(id))}/issues?${query([['offset', String(offset)], ['limit', String(limit)], ['sort', sort]])}`
}

export function issueDetailUrl(id: string | number): string {
    return `${API_URL}/issues/${encodeURIComponent(String(id))}`
}

export function categorySeriesUrl(cursor?: string | null, sort?: 'A_TO_Z'): string {
    const pairs: Array<[string, string]> = []
    if (cursor) pairs.push(['cursor', cursor])
    if (sort) pairs.push(['sort', sort])
    const qs = query(pairs)
    return `${API_URL}/explore/categories/series${qs ? `?${qs}` : ''}`
}

export function categoryIssuesUrl(cursor?: string | null): string {
    const pairs: Array<[string, string]> = []
    if (cursor) pairs.push(['cursor', cursor])
    const qs = query(pairs)
    return `${API_URL}/explore/categories/issues${qs ? `?${qs}` : ''}`
}

export function searchSeriesUrl(search: string, offset: number, limit = 20): string {
    return `${API_URL}/explore/search/series?${query([['query', search], ['offset', String(offset)], ['limit', String(limit)]])}`
}

export function issueWebUrl(id: string | number): string {
    return `${WEB_URL}/issues/${encodeURIComponent(String(id))}`
}

export function viewerWebUrl(id: string | number): string {
    return `${WEB_URL}/viewer/${encodeURIComponent(String(id))}`
}

export function seriesWebUrl(id: string | number): string {
    return `${WEB_URL}/series/${encodeURIComponent(String(id))}`
}

export function imageUrl(value?: string | null): string {
    if (!value || typeof value !== 'string') return ''
    const v = value.trim()
    return /^https?:\/\//i.test(v) ? v : ''
}

export function mapSeriesStatus(status?: string): string {
    switch ((status ?? '').toUpperCase()) {
        case 'COMPLETED': return 'Completed'
        case 'ONGOING': return 'Ongoing'
        case 'HIATUS': return 'On Hiatus'
        default: return 'Unknown'
    }
}

export function parseIssueNumber(issueNumber?: string): number {
    if (!issueNumber) return 0
    const n = parseFloat(String(issueNumber).replace(/^#/, '').trim())
    return Number.isFinite(n) ? n : 0
}

export function formatIssueTitle(issue: ApiIssueSummary): string {
    const title = (issue.title ?? '').trim() || 'Issue'
    const num = (issue.issueNumber ?? '').trim()
    if (!num) return title
    return title.includes(num) ? title : `${title} ${num}`
}

export function parseIsoDate(value?: string): Date {
    if (!value) return new Date(0)
    const raw = value.length === 10 ? `${value}T00:00:00Z` : value
    const d = new Date(raw)
    return isNaN(d.getTime()) ? new Date(0) : d
}

export function formatPeriod(period?: PublicationPeriod): string | undefined {
    if (!period || typeof period.startYear !== 'number') return undefined
    if (period.endYear && period.endYear !== period.startYear) return `${period.startYear}-${period.endYear}`
    if (period.endYear === period.startYear) return `${period.startYear}`
    return period.ongoing ? `${period.startYear}-` : `${period.startYear}`
}
