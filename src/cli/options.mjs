export function parseOptions(argv) {
  const result = { _: [] }
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index]
    if (!value.startsWith('--')) result._.push(value)
    else if (value.includes('=')) {
      const [key, ...rest] = value.slice(2).split('=')
      result[key] = rest.join('=')
    } else if (['online', 'help', 'require-verified-human'].includes(value.slice(2))) result[value.slice(2)] = true
    else result[value.slice(2)] = argv[++index]
  }
  return result
}
