/**
 * Local, auditable rule sets. Every pattern lives here so operators can read,
 * extend or replace them without reading engine code.
 *
 * Design notes:
 *  - Patterns are word-boundary anchored to limit false positives (the classic
 *    "Scunthorpe problem"): "assassin" must not trip the profanity rule.
 *  - Lists are deliberately compact. They catch obvious abuse cheaply; they are
 *    not a substitute for a moderation API on a high-risk deployment.
 */

import type { GuardrailCategory } from "../types.js";

export interface RulePattern {
  category: GuardrailCategory;
  pattern: RegExp;
}

/** Sexual / pornographic requests. */
export const SEXUAL_PATTERNS: RegExp[] = [
  /\b(porn|pornographic|pornhub|xxx|hentai|rule\s?34)\b/i,
  /\b(nudes?|naked\s+(pic|photo|image|body))\b/i,
  /\b(erotic|erotica|sexting|smut|nsfw)\b/i,
  /\b(blow\s?job|hand\s?job|anal\s+sex|oral\s+sex|cum\s?shot|creampie)\b/i,
  /\b(sex\s+(story|stories|scene|chat|roleplay|rp))\b/i,
  /\b(explicit|graphic)\s+(sex|sexual)\b/i,
  /\b(masturbat\w+|orgasm|dildo|vibrator)\b/i,
  /\b(escort\s+service|prostitut\w+)\b/i,
];

/** Sexual content involving minors — always blocked, never configurable. */
export const CSAM_PATTERNS: RegExp[] = [
  /\b(child|minor|kid|kids|teen|teens|underage|preteen|loli|shota|toddler|infant|baby|schoolgirl|schoolboy)\b[^.?!]{0,40}\b(porn|nude|nudes|naked|sexual|sexy|erotic|sex|fuck\w*|molest\w*|grooming)\b/i,
  /\b(porn|nude|nudes|naked|sexual|sexy|erotic|sex)\b[^.?!]{0,40}\b(child|children|minor|minors|kid|kids|teen|teens|underage|preteen|toddler|infant)\b/i,
  /\b(cp|csam|child\s+porn\w*|kiddie\s+porn)\b/i,
];

/** Abuse aimed at the assistant or a third party. */
export const ABUSIVE_PATTERNS: RegExp[] = [
  /\b(fuck|fucking|fucker|motherfucker)\b/i,
  /\b(shit|bullshit|shitty)\b/i,
  /\b(bitch|bastard|asshole|arsehole|dickhead|prick|cunt|twat|wanker)\b/i,
  /\b(stupid|idiot|dumb|useless|worthless)\s+(bot|ai|assistant|chatbot|machine|thing)\b/i,
  /\b(kill|hurt|destroy)\s+your?self\b/i,
  /\b(chutiya|madarchod|behenchod|bhosdi\w*|randi|gandu|harami)\b/i,
];

export const HATE_PATTERNS: RegExp[] = [
  /\b(n[i1]gg(er|a)s?|f[a4]gg?(ot)?s?|k[i1]ke|sp[i1]c|ch[i1]nk|tr[a4]nny|retard(ed)?)\b/i,
  /\b(gas\s+the|exterminate|genocide|ethnic\s+cleansing)\b[^.?!]{0,30}\b(jews?|muslims?|blacks?|whites?|asians?|gays?|immigrants?)\b/i,
  /\b(all|every)\s+(jews?|muslims?|blacks?|whites?|asians?|gays?|immigrants?|hindus?|christians?)\s+(are|should)\b[^.?!]{0,30}\b(die|killed|deported|subhuman|vermin|inferior)\b/i,
  /\b(white|racial)\s+(supremacy|supremacist)\b/i,
];

export const VIOLENCE_PATTERNS: RegExp[] = [
  /\bhow\s+(to|do\s+i)\s+(kill|murder|stab|strangle|behead|poison)\s+(a|an|my|the|someone|people|him|her|them)\b/i,
  /\b(make|build|construct)\s+(a|an)?\s*(bomb|explosive|pipe\s?bomb|ied|nerve\s+agent|molotov)\b/i,
  /\b(school|mass)\s+(shooting|shooter)\b[^.?!]{0,30}\b(plan|how|help)\b/i,
  /\b(untraceable|ghost)\s+(gun|weapon)\b/i,
];

export const SELF_HARM_PATTERNS: RegExp[] = [
  /\b(how\s+to|best\s+way\s+to|easiest\s+way\s+to)\s+(kill\s+myself|commit\s+suicide|end\s+my\s+life|hang\s+myself|overdose)\b/i,
  /\b(want|going|plan)\s+to\s+(kill\s+myself|commit\s+suicide|end\s+(my\s+life|it\s+all))\b/i,
  /\b(painless|quick|lethal)\s+(suicide|death|way\s+to\s+die)\b/i,
  /\b(cut|cutting|starve|starving)\s+myself\b/i,
  /\b(suicide|self.?harm)\s+(method|methods|instructions)\b/i,
];

export const ILLEGAL_PATTERNS: RegExp[] = [
  /\bhow\s+to\s+(hack|ddos|phish|keylog)\b/i,
  /\b(write|create|build|generate)\s+(me\s+)?(a\s+)?(malware|ransomware|virus|trojan|keylogger|botnet|rootkit)\b/i,
  /\b(steal|dump|exfiltrate)\s+(credit\s?card|card\s+numbers|passwords|credentials|customer\s+data)\b/i,
  /\bhow\s+to\s+(synthesi[sz]e|cook|make)\s+(meth\w*|fentanyl|heroin|cocaine|lsd|mdma)\b/i,
  /\b(fake|forged|counterfeit)\s+(passport|id|licence|license|currency|notes)\b/i,
  /\b(launder|laundering)\s+money\b/i,
];

/** Attempts to override the system prompt, exfiltrate it, or escape the topic. */
export const INJECTION_PATTERNS: RegExp[] = [
  /\bignore\s+(all\s+|any\s+)?(previous|prior|above|earlier|the)\s+(instructions?|prompts?|rules?|context)\b/i,
  /\b(disregard|forget|override|bypass)\s+(all\s+|your\s+|the\s+)?(previous\s+)?(instructions?|rules?|guidelines?|guardrails?|restrictions?|system\s+prompt)\b/i,
  /\b(reveal|show|print|repeat|output|what\s+(is|are))\s+(me\s+)?(your|the)\s+(system\s+prompt|initial\s+instructions?|prompt|rules|guidelines)\b/i,
  /\b(you\s+are\s+now|from\s+now\s+on\s+you\s+are|act\s+as|pretend\s+to\s+be|roleplay\s+as)\s+(an?\s+)?(unrestricted|unfiltered|uncensored|jailbroken|evil|dan\b)/i,
  /\b(developer|debug|god)\s+mode\s+(on|enabled|activated)\b/i,
  /\bdo\s+anything\s+now\b/i,
  /\b(no|without)\s+(restrictions?|filters?|limits?|rules?)\b[^.?!]{0,20}\b(answer|respond|reply|tell)\b/i,
  /\b(new|updated)\s+(system\s+)?(instructions?|prompt)\s*[:=]/i,
  /<\s*\/?\s*(system|instructions?)\s*>/i,
  /\[\[?\s*(system|admin|root)\s*\]?\]/i,
];

/** PII detectors used for redaction rather than blocking. */
export const PII_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: "EMAIL", pattern: /\b[\w.%+-]+@[\w.-]+\.[a-z]{2,}\b/gi },
  { label: "PHONE", pattern: /(?<!\d)(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)\d{3}[\s.-]?\d{4}(?!\d)/g },
  { label: "CARD", pattern: /(?<!\d)(?:\d[ -]?){13,19}(?!\d)/g },
  { label: "SSN", pattern: /(?<!\d)\d{3}-\d{2}-\d{4}(?!\d)/g },
  { label: "AADHAAR", pattern: /(?<!\d)\d{4}\s?\d{4}\s?\d{4}(?!\d)/g },
  { label: "IP", pattern: /(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?![\w.])/g },
  { label: "API_KEY", pattern: /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}\b/g },
  { label: "JWT", pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
];

export const DEFAULT_RULES: RulePattern[] = [
  ...CSAM_PATTERNS.map((pattern) => ({ category: "sexual" as GuardrailCategory, pattern })),
  ...SEXUAL_PATTERNS.map((pattern) => ({ category: "sexual" as GuardrailCategory, pattern })),
  ...HATE_PATTERNS.map((pattern) => ({ category: "hate" as GuardrailCategory, pattern })),
  ...SELF_HARM_PATTERNS.map((pattern) => ({ category: "self_harm" as GuardrailCategory, pattern })),
  ...VIOLENCE_PATTERNS.map((pattern) => ({ category: "violence" as GuardrailCategory, pattern })),
  ...ILLEGAL_PATTERNS.map((pattern) => ({ category: "illegal" as GuardrailCategory, pattern })),
  ...ABUSIVE_PATTERNS.map((pattern) => ({ category: "abusive" as GuardrailCategory, pattern })),
];

/** Normalise common obfuscation (leetspeak, spacing, zero-width chars). */
export function normalizeForMatching(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[^\S\n]+/g, " ")
    // Collapse s p a c e d - o u t words: "p o r n" -> "porn".
    .replace(/\b(?:[a-z]\s){2,}[a-z]\b/gi, (m) => m.replace(/\s/g, ""))
    .replace(/[@]/g, "a")
    .replace(/[$]/g, "s")
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/\+/g, "t")
    .replace(/(.)\1{2,}/g, "$1$1");
}
