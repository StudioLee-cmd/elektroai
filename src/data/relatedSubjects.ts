// Northstar own-site template: the subjects the related articles stay within (src/components/ArticleRelated.tsx).
// Written by clusters/seo/own_sites.py related-articles from clusters/seo/own-sites/related-subjects/elektroai.json;
// change that file and run the command again, never this one.
export interface RelatedSubjects {
    subjects: Record<string, { about?: string; label?: string; clusters?: string[]; articles?: string[]; offered?: string[]; except?: string[] }>;
    noCard?: string[];
    apart?: Record<string, string[]>;
}

export const relatedSubjects: RelatedSubjects = {
    "subjects": {
        "voice-ai": {
            "clusters": [
                "voice-ai"
            ],
            "articles": [
                "ai-telefoniste-voor-elektriciens"
            ]
        },
        "website": {
            "clusters": [
                "website"
            ],
            "articles": [
                "offerte-aanvragen-formulier-website-velden-elektricien"
            ]
        },
        "chatbot": {
            "clusters": [
                "chatbot"
            ],
            "articles": [
                "vragenlijst-chatbot-elektricien-veelgestelde-vragen"
            ]
        }
    },
    "noCard": [],
    "apart": {}
};
