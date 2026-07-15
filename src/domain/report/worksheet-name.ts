const MAX_WORKSHEET_NAME_LENGTH = 31

function removeControlCharacters(value: string): string {
  return Array.from(value)
    .filter((character) => {
      const code = character.charCodeAt(0)
      return code >= 32 && code !== 127
    })
    .join('')
}

function baseWorksheetName(name: string): string {
  const cleaned = removeControlCharacters(name)
    .replace(/[\\/*?:\[\]]/gu, '_')
    .trim()
    .replace(/^'+|'+$/gu, '')
    .trim()
  return (cleaned || '工作表').slice(0, MAX_WORKSHEET_NAME_LENGTH)
}

/** Creates a legal, optionally unique Excel worksheet name. */
export function sanitizeWorksheetName(name: string, usedNames: Iterable<string> = []): string {
  const base = baseWorksheetName(name)
  const used = new Set([...usedNames].map((value) => value.toLocaleLowerCase('en-US')))
  if (!used.has(base.toLocaleLowerCase('en-US'))) return base

  for (let sequence = 2; sequence < 10_000; sequence += 1) {
    const suffix = ` (${String(sequence)})`
    const candidate = `${base.slice(0, MAX_WORKSHEET_NAME_LENGTH - suffix.length)}${suffix}`
    if (!used.has(candidate.toLocaleLowerCase('en-US'))) return candidate
  }
  throw new Error('无法生成唯一的工作表名称')
}

export const cleanWorksheetName = sanitizeWorksheetName
