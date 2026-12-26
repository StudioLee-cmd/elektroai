import React from 'react';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import Image from 'next/image';
import Link from 'next/link';
import type { IPost } from '@/utils/posts';
import { relatedSubjects, type RelatedSubjects } from '@/data/relatedSubjects';
import AiLabel, { aiLabelId } from '@/components/AiLabel';
import { isRealisticAi } from '@/utils/aiPicture';

// The article route moves an authored recommendation to the ending when it names another article on this site.
// The site's subject map ranks the fallback and the cards. The cards use distinct destinations and existing covers.
export const CARDS = 3;

const STOP = new Set(['voor', 'naar', 'over', 'door', 'deze', 'maar', 'niet', 'zijn', 'jouw', 'welke', 'wanneer', 'waarom',
    'zonder', 'tussen', 'hebben', 'kunnen', 'moet', 'moeten', 'wordt', 'worden', 'meer', 'minder', 'zelf', 'eerst', 'alle',
    'echt', 'goed', 'beter', 'werkt', 'doen', 'maak', 'maken', 'krijg', 'krijgen', 'zoals', 'waar', 'eerste', 'tweede', 'vaak',
    'elke', 'iedere', 'hoeveel', 'zodat', 'omdat', 'terwijl', 'welk', 'onze', 'jullie', 'heeft', 'gaat', 'komt', 'want',
    'waardoor', 'daarom', 'steeds', 'altijd', 'nooit', 'iets', 'niets', 'veel', 'weinig', 'even', 'daar', 'hier', 'gewoon',
    'soms', 'vooral', 'ieder', 'eigen', 'staat', 'geen', 'eens', 'alleen', 'andere', 'anders', 'dezelfde', 'waren']);

// Dutch joins words (kleur, kleuradvies, kleurkeuze; offerte, offerteproces): a word counts by its first five letters.
const stem = (word: string) => word.slice(0, 5);

function words(text: string): string[] {
    const plain = text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
    return plain.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w)).map(stem);
}

interface Subject { title: string[]; words: Set<string>; titleWords: Set<string>; tags: Set<string>; text: Map<string, number>; subjects: Set<string>; reach: Set<string> }
interface Library { common: number; wordSpread: Map<string, number>; tagSpread: Map<string, number>; of: Map<string, Subject> }

const libraries = new Map<string, Library>();

/** The subjects an article is read for: each subject of the map that names its cluster or the article itself and does
 *  not except it; none of those, its cluster (or, without one, nothing but the fill). */
export function subjectsOf(post: IPost, map: RelatedSubjects = relatedSubjects): Set<string> {
    const out = new Set<string>();
    Object.entries(map.subjects).forEach(([name, s]) => {
        if ((s.except || []).includes(post.slug)) return;
        if ((post.cluster && (s.clusters || []).includes(post.cluster)) || (s.articles || []).includes(post.slug)) out.add(name);
    });
    if (out.size === 0 && post.cluster) out.add(`cluster:${post.cluster}`);
    return out;
}

/** The subjects whose articles may show this one as a card: its own, and those that offer it (its own cards stay with its
 *  own subjects: "AI of kantoorpersoneel" may sit under the hiring articles while its cards stay on software). */
export function reachOf(post: IPost, map: RelatedSubjects = relatedSubjects): Set<string> {
    const out = subjectsOf(post, map);
    Object.entries(map.subjects).forEach(([name, s]) => {
        if (!(s.except || []).includes(post.slug) && (s.offered || []).includes(post.slug)) out.add(name);
    });
    return out;
}

/** Each article's subject, read once per set of articles (every article page of one build asks for the same set). */
function library(posts: IPost[]): Library {
    const key = posts.map((p) => p.slug).sort().join('|');
    const kept = libraries.get(key);
    if (kept) return kept;
    const count = (sets: Iterable<string>[]) => {
        const seen = new Map<string, number>();
        sets.forEach((s) => new Set(s).forEach((x) => seen.set(x, (seen.get(x) || 0) + 1)));
        return seen;
    };
    const raw = posts.map((p) => {
        const bag = new Map<string, number>();
        const add = (list: string[], weight: number) => list.forEach((w) => bag.set(w, (bag.get(w) || 0) + weight));
        const body = (p.content || '').replace(/\]\([^)]*\)|[#*>`|_\[\]-]/g, ' ');
        add(words(body), 1); add(words(p.title), 3); add(words(p.excerpt), 2); add(p.tags.flatMap(words), 2);
        return { post: p, bag, title: words(p.title), tags: new Set(p.tags.map((t) => stem(t.toLowerCase().trim())).filter(Boolean)) };
    });
    const textSpread = count(raw.map((r) => r.bag.keys()));
    const of = new Map<string, Subject>();
    raw.forEach((r) => {
        const text = new Map<string, number>();
        r.bag.forEach((n, w) => {
            const df = textSpread.get(w) || 1;
            if (df < posts.length) text.set(w, (1 + Math.log(n)) * Math.log(posts.length / df));
        });
        const norm = Math.sqrt(Array.from(text.values()).reduce((a, x) => a + x * x, 0)) || 1;
        text.forEach((x, w) => text.set(w, x / norm));
        of.set(r.post.slug, { title: r.title, words: new Set(words(`${r.post.title} ${r.post.excerpt}`)), titleWords: new Set(r.title), tags: r.tags, text, subjects: subjectsOf(r.post), reach: reachOf(r.post) });
    });
    const made = {
        common: Math.max(2, Math.floor(posts.length / 4)), of,
        wordSpread: count(Array.from(of.values()).map((s) => s.words)), tagSpread: count(Array.from(of.values()).map((s) => s.tags)),
    };
    libraries.set(key, made);
    return made;
}

/** Two articles the map keeps apart (read side by side and found off subject although they share a subject). */
function apart(a: IPost, b: IPost, map: RelatedSubjects = relatedSubjects): boolean {
    return (map.apart?.[a.slug] || []).includes(b.slug) || (map.apart?.[b.slug] || []).includes(a.slug);
}

/** True when the two articles share a subject (the cards stay within these while there are enough). */
export function onSubject(current: IPost, other: IPost, posts: IPost[]): boolean {
    const lib = library(posts.some((p) => p.slug === current.slug) ? posts : [current, ...posts]);
    const mine = lib.of.get(current.slug)!.subjects;
    return Array.from(lib.of.get(other.slug)?.reach || []).some((s) => mine.has(s));
}

/** Every other article a card may show: those on subject first, the same cluster first among them, then those that share
 *  a subject over those a subject only offers, then the one sharing more, then the closest. */
export function rankedRelated(current: IPost, posts: IPost[]): IPost[] {
    const lib = library(posts.some((p) => p.slug === current.slug) ? posts : [current, ...posts]);
    const mine = lib.of.get(current.slug)!;
    const hidden = new Set(relatedSubjects.noCard || []);
    const rare = (a: Set<string>, b: Set<string>, spread: Map<string, number>) =>
        Array.from(a).filter((x) => b.has(x) && (spread.get(x) || 0) <= lib.common).length;
    const close = (a: Map<string, number>, b: Map<string, number>) => Array.from(a).reduce((sum, [w, x]) => sum + x * (b.get(w) || 0), 0);
    return posts
        .filter((p) => p.slug !== current.slug && !hidden.has(p.slug) && !apart(current, p))
        .map((p) => {
            const theirs = lib.of.get(p.slug)!;
            const shared = Array.from(theirs.reach).filter((s) => mine.subjects.has(s)).length;
            return {
                post: p,
                subject: shared ? 1 : 0,
                own: Array.from(theirs.subjects).some((s) => mine.subjects.has(s)) ? 1 : 0,
                shared,
                cluster: p.cluster && p.cluster === current.cluster ? 1 : 0,
                score: 2 * rare(mine.tags, theirs.tags, lib.tagSpread)
                    + rare(mine.words, theirs.words, lib.wordSpread)
                    + rare(mine.titleWords, theirs.titleWords, lib.wordSpread)
                    + 6 * close(mine.text, theirs.text),
            };
        })
        .sort((a, b) => b.subject - a.subject || b.cluster - a.cluster || b.own - a.own || b.shared - a.shared || b.score - a.score
            || new Date(b.post.date).getTime() - new Date(a.post.date).getTime())
        .map((x) => x.post);
}

/** Near twins: titles that open with the same uncommon word, or share half their uncommon words. */
function twins(a: IPost, b: IPost, lib: Library): boolean {
    const uncommon = (p: IPost) => (lib.of.get(p.slug)?.title || []).filter((w) => (lib.wordSpread.get(w) || 0) <= lib.common);
    const ta = uncommon(a), tb = uncommon(b);
    if (!ta.length || !tb.length) return false;
    const shared = new Set(ta.filter((w) => tb.includes(w))).size;
    return ta[0] === tb[0] || shared / Math.min(new Set(ta).size, new Set(tb).size) >= 0.5;
}

/** Prefer mapped peers, allowing near twins there before filling spare slots with the closest other articles. */
export function relatedPosts(current: IPost, posts: IPost[], count = CARDS, skip: string[] = [],
    available = (image: string) => Boolean(image?.trim())): IPost[] {
    const lib = library(posts.some((p) => p.slug === current.slug) ? posts : [current, ...posts]);
    const shown = posts.filter((p) => skip.includes(p.slug));
    const ranked = rankedRelated(current, posts).filter((p) => !skip.includes(p.slug) && available(p.image));
    const peers = ranked.filter((p) => onSubject(current, p, posts));
    const out: IPost[] = [];
    const take = (list: IPost[], allowTwins: boolean) => {
        for (const p of list) {
            if (out.length >= count) break;
            if (out.some((q) => q.slug === p.slug)) continue;
            if (!allowTwins && [...shown, ...out].some((q) => twins(p, q, lib))) continue;
            out.push(p);
        }
    };
    take(peers, false);
    take(peers, true);
    take(ranked, false);
    take(ranked, true);
    return out;
}

interface Recommendation { slug: string; title: string; paragraph?: string }

function articleSlug(href: string, siteUrl: string): string | undefined {
    try {
        const url = new URL(href.replace(/&amp;/g, '&'), siteUrl);
        const host = (value: URL) => value.host.replace(/^www\./, '');
        if (!['https:', 'http:'].includes(url.protocol) || host(url) !== host(new URL(siteUrl))) return;
        const match = url.pathname.match(/^\/blog\/([^/]+)\/?$/);
        return match ? decodeURIComponent(match[1]) : undefined;
    } catch {
        return undefined;
    }
}

const CALLOUT = /<(p|div|aside)\b[^>]*\sclass=(?:"[^"]*\blees-ook\b[^"]*"|'[^']*\blees-ook\b[^']*')[^>]*>([\s\S]*?)<\/\1>|<(p|div|aside)\b[^>]*>((?:[^<]|<(?!\/?(?:p|div|aside)\b))*)<\/\3>/gi;
const LEES_OOK = /^(\s*(?:<(?:a|strong|em|span|b|i)\b[^>]*>\s*)*)Lees(?:\s|&nbsp;)+ook\b/i;
const COLON = /^(?:\s*<\/(?:a|strong|em|span|b|i)>)*\s*:/i;
const LABEL_TEXT = new RegExp(String.raw`[\p{L}\p{N}]`, 'u');

function hasLinkText(html: string): boolean {
    const text = html.replace(LEES_OOK, '$1').replace(COLON, '')
        .replace(/<!--[\s\S]*?-->|<[^>]*>/g, '')
        .replace(/&(?:nbsp|#160|#xa0|#8203|#x200b);|[\s\u200b\u200c\u200d\ufeff]/gi, '');
    return LABEL_TEXT.test(text);
}

/** Move one authored callout into the shared ending and keep other references in the prose. */
export function prepareArticleEnding(current: IPost, posts: IPost[], html: string, siteUrl: string): {
    contentHtml: string; recommendation: Recommendation | null;
} {
    const callouts = [];
    for (const match of html.matchAll(CALLOUT)) {
        const [, legacy, legacyBody, tag, inlineBody] = match;
        let body = legacy
            ? legacyBody.match(/^\s*<p(?:\s[^>]*)?>([\s\S]*?)<\/p>\s*$/i)?.[1] ?? legacyBody
            : inlineBody;
        const label = body.match(LEES_OOK)?.[0];
        if (!label || (!legacy && !COLON.test(body.slice(label.length)))) continue;
        const links = [...body.matchAll(/(<a\b[^>]*\shref=(["'])(.*?)\2[^>]*>)([\s\S]*?)<\/a>/gi)];
        const slug = links.length === 1 ? articleSlug(links[0][3], siteUrl) : undefined;
        const target = slug && posts.find((p) => p.slug === slug && p.slug !== current.slug);
        const readable = target && hasLinkText(links[0][4]);
        if (target && !readable) {
            const title = target.title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            const [anchor, opening, , , description] = links[0];
            const wrappedLabel = LEES_OOK.test(description);
            body = body.replace(anchor, () => `${opening}${wrappedLabel ? description + ' ' : ''}${title}</a>`);
        }
        if (!COLON.test(body.slice(label.length))) body = body.slice(0, label.length) + ':' + body.slice(label.length);
        callouts.push({ start: match.index, end: match.index + match[0].length, target, readable, body,
            obsolete: Boolean(legacy && slug && !target),
            opening: !legacy && tag === 'p' ? match[0].slice(0, match[0].indexOf('>') + 1) : '<p>' });
    }

    const selected = callouts.find((callout) => callout.readable) ?? callouts.find((callout) => callout.target);
    let offset = 0;
    let contentHtml = '';
    for (const callout of callouts) {
        contentHtml += html.slice(offset, callout.start);
        if (callout !== selected && !callout.obsolete) {
            contentHtml += callout.opening + callout.body.replace(LEES_OOK, '$1Meer informatie') + '</p>';
        }
        offset = callout.end;
    }
    contentHtml = (contentHtml + html.slice(offset))
        .replace(/<div class="container">\s*<div class="row justify-content-center">\s*<div class="col-lg-10 col-xl-8 mx-auto">\s*<\/div>\s*<\/div>\s*<\/div>/g, '');
    const recommendation = selected?.target
        ? { slug: selected.target.slug, title: selected.target.title, paragraph: selected.body }
        : rankedRelated(current, posts)[0] ?? null;
    return { contentHtml, recommendation };
}

export default function ArticleRelated({ current, posts, recommendation }: {
    current: IPost; posts: IPost[]; recommendation: Recommendation | null;
}) {
    const related = relatedPosts(current, posts, CARDS, recommendation ? [recommendation.slug] : [], (image) =>
        /^\/(?!\/)[^?#]+$/.test(image || '') && !image.split('/').includes('..')
        && Boolean(statSync(join(process.cwd(), 'public', image), { throwIfNoEntry: false })?.isFile()));
    return (
        <div className="mt-12">
            {recommendation && (
                <aside data-read-also className="rounded-r-xl border-l-4 border-[var(--secondary)] bg-[var(--card-background)] px-5 py-4 text-[var(--foreground)] [overflow-wrap:anywhere] [&_a]:font-semibold [&_a]:underline [&_a]:underline-offset-4">
                    {recommendation.paragraph
                        ? <p dangerouslySetInnerHTML={{ __html: recommendation.paragraph }} />
                        : <p><strong>Lees ook:</strong>{' '}<Link href={`/blog/${encodeURIComponent(recommendation.slug)}`}>{recommendation.title}</Link></p>}
                </aside>
            )}
            {related.length > 0 && (
                <section data-related-articles aria-labelledby="related-articles-title" className="mt-8">
                    <h2 id="related-articles-title" className="mb-5 text-2xl font-bold text-[var(--foreground)]">
                        Gerelateerde artikelen
                    </h2>
                    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {related.map((p) => (
                            <li key={p.slug}>
                                <Link
                                    href={`/blog/${encodeURIComponent(p.slug)}`}
                                    className="group flex h-full flex-col rounded-2xl border border-[var(--card-border)] bg-[var(--card-background)] overflow-hidden transition-all duration-300 hover:border-[var(--secondary)] hover:shadow-lg hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--secondary)]"
                                >
                                    <span className="relative block w-full aspect-[16/9] shrink-0 overflow-hidden">
                                        <Image src={p.image} alt="" aria-describedby={isRealisticAi(p.image) ? aiLabelId(p.image, 'verder-') : undefined} fill sizes="(min-width: 1024px) 250px, (min-width: 640px) 50vw, 100vw"
                                            className="object-cover" />
                                        {isRealisticAi(p.image) && <AiLabel id={aiLabelId(p.image, 'verder-')} />}
                                    </span>
                                    <span className="flex min-w-0 flex-1 flex-col gap-2 p-4">
                                        <span className="block font-semibold leading-snug text-[var(--foreground)] group-hover:text-[var(--secondary)] transition-colors [overflow-wrap:anywhere]">{p.title}</span>
                                        <span className="mt-auto pt-1 text-sm font-semibold text-[var(--secondary)]" aria-hidden="true">Lees meer →</span>
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
}
