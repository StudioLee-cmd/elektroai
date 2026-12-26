// Northstar own-site template (clusters/seo/own-sites/template): the AI label, one small line of page text on a realistic
// AI picture. It is never part of the picture. The picture points at it with aria-describedby; its look is .ai-label in
// globals.css. A small thumbnail has it in the text beside it (below), a portrait under
// the name (portrait).
export function aiLabelId(src: string, prefix = ''): string {
    const stem = src.split(/[?#]/)[0].split('/').pop()!.replace(/\.[^.]*$/, '');
    return `ai-beeld-${prefix}${stem.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'foto'}`;
}

export default function AiLabel({ id, portrait = false, below = portrait }: { id: string; portrait?: boolean; below?: boolean }) {
    return (
        <span id={id} className={below ? 'ai-label ai-label--below' : 'ai-label'} data-nosnippet="">
            {portrait ? 'Portret gemaakt met AI' : 'Gemaakt met AI'}
        </span>
    );
}
