import type { CharacterListItem, RulesetCode } from './types'

export const RULESET_CODES: RulesetCode[] = ['dnd5e-2024', 'dnd5e-2014', 'daggerheart']

export function isRulesetCode(value: unknown): value is RulesetCode {
  return typeof value === 'string' && (RULESET_CODES as string[]).includes(value)
}

export function rulesetLabelKey(code: RulesetCode): string {
  return `characters.rulesets.${code}`
}

export function rulesetShortLabelKey(code: RulesetCode): string {
  return `characters.rulesetsShort.${code}`
}

/**
 * Builds the line under the character name:
 * D&D — "Elf · Wizard 5 / Fighter 2", Daggerheart — "Ribbonbinder · Ур. 1".
 */
export function characterMeta(
  character: Pick<CharacterListItem, 'ruleset_code' | 'summary'>,
  labels: { level: (level: number) => string; empty: string },
): string {
  const { summary, ruleset_code: ruleset } = character
  const parts: string[] = []
  if (summary.species) parts.push(summary.species)
  if (ruleset === 'daggerheart') {
    if (summary.level > 0) {
      parts.push(labels.level(summary.level))
    } else if (summary.classes.length === 0 && parts.length === 0) {
      return labels.empty
    }
  } else if (summary.classes.length > 0) {
    parts.push(summary.classes.map((entry) => `${entry.name} ${entry.level}`).join(' / '))
  } else if (parts.length === 0) {
    return labels.empty
  }
  return parts.join(' · ')
}

export function pluralizeRu(
  count: number,
  forms: { one: string; few: string; many: string },
): string {
  const abs = Math.abs(count)
  const mod10 = abs % 10
  const mod100 = abs % 100
  if (mod10 === 1 && mod100 !== 11) return forms.one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms.few
  return forms.many
}

export function formatRelativeTime(
  iso: string,
  now: number,
  t: (key: string, params?: Record<string, unknown>) => string,
): string {
  const timestamp = Date.parse(iso)
  if (Number.isNaN(timestamp)) return ''
  const diff = Math.max(0, now - timestamp)
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < minute) return t('characters.time.justNow')
  if (diff < hour) return t('characters.time.minutesAgo', { n: Math.floor(diff / minute) })
  if (diff < day) return t('characters.time.hoursAgo', { n: Math.floor(diff / hour) })
  if (diff < 2 * day) return t('characters.time.yesterday')
  if (diff < 7 * day) return t('characters.time.daysAgo', { n: Math.floor(diff / day) })
  const date = new Date(timestamp)
  const dd = String(date.getDate()).padStart(2, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  return `${dd}.${mm}.${date.getFullYear()}`
}

export function formatFullDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('ru-RU')
}
