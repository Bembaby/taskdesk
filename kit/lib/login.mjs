// `taskdesk login <name>`: logs a local connector in now instead of on first use, then checks it.
// Starts the connector like Claude Code does, makes one harmless call over MCP and, if the server
// answers with a login link (Google), waits until the browser login has finished and calls again.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { loadConnectors, pinMs365Client } from './connectors.mjs'
import { ms365Pin } from './msclient.mjs'
import { recordSignin, tokenFile } from './signin.mjs'
import { BIN, CONFIG_DIR, HOME, NODE } from './util.mjs'

const PROBES = {
  // recipe → [tool, arguments, what to print from the answer]
  google: ['list_calendars', {}, 'calendars'],
  ms365: ['list-mail-folders', {}, 'mail folders'],
}

/** The connector's own environment, with ${HOME} and ${TASKDESK_KIT_HOME} filled in (as `taskdesk run` does). */
export const envOf = c => Object.fromEntries(
  Object.entries(c.env ?? {}).map(([k, v]) => [k, String(v).replaceAll('${HOME}', HOME).replaceAll('${TASKDESK_KIT_HOME}', CONFIG_DIR)]),
)

/** Microsoft (ms365 recipe): the server's own device-code login, into the token cache the connector reads. */
async function deviceLogin(name, c) {
  const env = envOf(c)
  // A new sign-in goes through Taskdesk's own Entra app (lib/msclient.mjs) unless the connector names its own.
  const ms = ms365Pin(c, env, { fresh: true })
  if (ms) env.MS365_MCP_CLIENT_ID = pinMs365Client(name, ms)
  for (const k of ['MS365_MCP_TOKEN_CACHE_PATH', 'MS365_MCP_SELECTED_ACCOUNT_PATH']) if (env[k]) fs.mkdirSync(path.dirname(env[k]), { recursive: true, mode: 0o700 })
  console.log(`Sign in as ${c.env?.MS365_MCP_EXPECTED_USERNAME ?? 'your Microsoft account'}: open the link below and enter the code.`)
  const code = await new Promise(resolve => {
    const child = spawn(c.command, [...(c.args ?? []), '--login'], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, ...env } })
    child.on('exit', resolve)
    child.on('error', () => resolve(1))
  })
  if (code !== 0) throw new Error(`${name}: the Microsoft login did not finish (exit ${code}).`)
}

function client(name) {
  const child = spawn(NODE, [BIN, 'run', name], { stdio: ['pipe', 'pipe', 'ignore'] })
  let buf = ''
  let id = 0
  const waiting = new Map()
  child.stdout.on('data', d => {
    buf += d
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim()
      buf = buf.slice(i + 1)
      if (!line) continue
      let msg
      try {
        msg = JSON.parse(line)
      } catch {
        continue
      }
      if (msg.id != null && waiting.has(msg.id)) {
        waiting.get(msg.id)(msg)
        waiting.delete(msg.id)
      }
    }
  })
  const send = obj => child.stdin.write(`${JSON.stringify(obj)}\n`)
  const call = (method, params, ms = 120000) =>
    new Promise((resolve, reject) => {
      const me = ++id
      const t = setTimeout(() => reject(new Error(`${name}: no answer to ${method}`)), ms)
      waiting.set(me, msg => {
        clearTimeout(t)
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result)
      })
      send({ jsonrpc: '2.0', id: me, method, params })
    })
  return {
    async start() {
      await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'taskdesk', version: '1' } })
      send({ jsonrpc: '2.0', method: 'notifications/initialized' })
    },
    tool: (tool, args) => call('tools/call', { name: tool, arguments: args }),
    stop: () => child.kill(),
  }
}

const text = r => (r?.content ?? []).map(c => c.text ?? '').join('\n')

/** fresh: sign in again through the browser even while the token works (the old token file waits aside and comes back
 * when the new sign-in does not finish). A browser sign-in of a Google account is recorded (signin.mjs). */
export async function login(name, { fresh = false } = {}) {
  const c = loadConnectors()[name]
  if (!c) throw new Error(`No connector ${name}. See: taskdesk list`)
  if (c.type !== 'stdio') {
    console.log(`${name} logs in inside Claude Code: run /mcp → ${name} → Authenticate.`)
    return
  }
  const probe = PROBES[c.recipe]
  if (!probe) throw new Error(`${name} needs no login (it runs on its key).`)
  const [tool, args, what] = probe
  if (c.recipe === 'ms365') await deviceLogin(name, c)
  const email = c.email ?? c.env?.USER_GOOGLE_EMAIL
  const credFile = tokenFile(c) ?? (email && path.join((c.env?.WORKSPACE_MCP_CREDENTIALS_DIR ?? '').replaceAll('${HOME}', HOME).replaceAll('${TASKDESK_KIT_HOME}', CONFIG_DIR), `${email}.json`))
  const aside = fresh && credFile && fs.existsSync(credFile) ? `${credFile}.before-login` : null
  if (aside) fs.renameSync(credFile, aside)
  let signedIn = false
  const putBack = () => {
    if (!aside) return
    if (signedIn || fs.existsSync(credFile)) fs.rmSync(aside, { force: true })
    else if (fs.existsSync(aside)) fs.renameSync(aside, credFile)
  }
  // Stopped halfway (Taskdesk gives up when Google wants a password): the old token comes back all the same.
  const onStop = () => {
    putBack()
    process.exit(143)
  }
  process.once('SIGTERM', onStop)

  const mcp = client(name)
  try {
    await mcp.start()
    let r = await mcp.tool(tool, email ? { ...args, user_google_email: email } : args)
    if (/auth|authoriz/i.test(text(r)) && r.isError) {
      const url = text(r).match(/https:\/\/accounts\.google\.com\/\S+/)?.[0]
      console.log(`Log in as ${email ?? 'your account'} in the browser window that just opened.`)
      if (url) console.log(`If none opened: ${url}`)
      console.log('Google may warn that the app is not verified: Advanced → Go to taskdesk.')
      const before = credFile && fs.existsSync(credFile) ? fs.statSync(credFile).mtimeMs : 0
      const until = Date.now() + 5 * 60 * 1000
      while (Date.now() < until) {
        await new Promise(res => setTimeout(res, 1500))
        if (credFile && fs.existsSync(credFile) && fs.statSync(credFile).mtimeMs > before) break
      }
      r = await mcp.tool(tool, email ? { ...args, user_google_email: email } : args)
      signedIn = !r.isError
    }
    if (r.isError) throw new Error(`${name}: ${text(r).split('\n')[0]}`)
    if (signedIn && tokenFile(c)) recordSignin(name)
    const lines = text(r).split('\n').filter(l => l.trim())
    console.log(`${name} works${email ? ` as ${email}` : ''} (${what}: ${Math.max(0, lines.length - 1)}).`)
  } finally {
    mcp.stop()
    process.off('SIGTERM', onStop)
    putBack()
  }
}
