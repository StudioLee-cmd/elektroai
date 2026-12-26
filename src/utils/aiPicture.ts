// Northstar own-site template (clusters/seo/own-sites/template): which picture shows the AI label. The picture says it
// itself: its maker writes the standard AI mark into the file (clusters/media/ai_label.py), with the look it has. This is
// read when the site is built, so a new article needs nothing extra.
import { readFileSync } from 'fs';
import { join } from 'path';
import { aiLabelId } from '@/components/AiLabel';

const read = new Map<string, boolean>();

export function isRealisticAi(src?: string): boolean {
    const path = (src || '').split(/[?#]/)[0];
    if (!path.startsWith('/') || path.startsWith('//') || path.split('/').includes('..')) return false;
    const known = read.get(path);
    if (known !== undefined) return known;
    let bytes = '';
    try {
        bytes = readFileSync(join(process.cwd(), 'public', decodeURIComponent(path)), 'latin1');
    } catch {
        // a picture that is not there shows nothing, so there is nothing to say about it
    }
    const drawn = bytes.includes('northstar-brand-image/v1 ') || /aiLook(?:>|=")illustrative/.test(bytes);
    const realistic = !drawn && /[tT]rainedAlgorithmicMedia/.test(bytes);
    read.set(path, realistic);
    return realistic;
}

export function supportPicture(image: string): string {
    return (image || '').replace(/(\.[^./]+)$/, '-2$1');
}

/** The line on the pictures inside an article's own text. */
export function labelPictures(html: string): string {
    const used = new Map<string, number>();
    return html.replace(/<img\b[^>]*?\ssrc="([^"]+)"[^>]*>/g, (tag, src: string) => {
        if (tag.includes('aria-describedby') || !isRealisticAi(src)) return tag;
        const name = aiLabelId(src, 'tekst-');
        const count = (used.get(name) || 0) + 1;
        used.set(name, count);
        const id = count > 1 ? `${name}-${count}` : name;
        return `<span class="ai-picture">${tag.replace(/\s*\/?>$/, ` aria-describedby="${id}">`)}`
            + `<span id="${id}" class="ai-label" data-nosnippet>Gemaakt met AI</span></span>`;
    });
}
