// How a remote server wants you to log in (lib/probe.mjs loginMethod), read from its public OAuth metadata.
// Run: node --test test/*.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LOGIN_TEXT, loginMethod } from '../lib/probe.mjs'

/** Answers the authorization-server metadata the probe asks for; everything else 404s (not an open server). */
function stub(meta) {
  const real = globalThis.fetch
  globalThis.fetch = async (u) => {
    const p = new URL(u).pathname
    if (p.startsWith('/.well-known/oauth-authorization-server') || p.startsWith('/.well-known/openid-configuration')) return Response.json(meta)
    return new Response('', { status: 404 })
  }
  return () => {
    globalThis.fetch = real
  }
}

const server = (extra = {}) => ({
  issuer: 'https://mcp.example.com',
  authorization_endpoint: 'https://mcp.example.com/authorize',
  token_endpoint: 'https://mcp.example.com/token',
  ...extra,
})

test('probe: registration means a browser login', async (t) => {
  t.after(stub(server({ registration_endpoint: 'https://mcp.example.com/register' })))
  assert.equal(await loginMethod('https://mcp.example.com/mcp'), 'login')
})

test('probe: no registration and no client metadata document means an OAuth app of your own', async (t) => {
  t.after(stub(server()))
  assert.equal(await loginMethod('https://mcp.example.com/mcp'), 'own-app')
})

test('probe: a client metadata document (CIMD) is not an OAuth app of your own', async (t) => {
  t.after(stub(server({ client_id_metadata_document_supported: true })))
  assert.equal(await loginMethod('https://mcp.example.com/mcp'), 'cimd')
  assert.equal(LOGIN_TEXT.cimd, 'needs a client metadata document')
})

test('probe: invalid or non-HTTP issuer in authorization_servers is skipped instead of throwing', async (t) => {
  const real = globalThis.fetch
  const seen = []
  globalThis.fetch = async (u) => {
    const parsed = new URL(u)
    seen.push(parsed.href)
    if (parsed.pathname.startsWith('/.well-known/oauth-protected-resource')) {
      return Response.json({ authorization_servers: ['/relative', 'ftp://bad.example.com', null, 'https://auth.example.com'] })
    }
    if (parsed.origin === 'https://auth.example.com' && parsed.pathname.startsWith('/.well-known/oauth-authorization-server')) {
      return Response.json(server({ issuer: 'https://auth.example.com', registration_endpoint: 'https://auth.example.com/register' }))
    }
    return new Response('', { status: 404 })
  }
  t.after(() => {
    globalThis.fetch = real
  })
  assert.equal(await loginMethod('https://mcp.example.com/mcp'), 'login')
  assert.equal(seen.some((u) => u.includes('bad.example.com')), false)
})

test('probe: non-array authorization_servers falls back to the server origin', async (t) => {
  const real = globalThis.fetch
  globalThis.fetch = async (u) => {
    const p = new URL(u).pathname
    if (p.startsWith('/.well-known/oauth-protected-resource')) return Response.json({ authorization_servers: 'https://auth.example.com' })
    if (p.startsWith('/.well-known/oauth-authorization-server')) return Response.json(server())
    return new Response('', { status: 404 })
  }
  t.after(() => {
    globalThis.fetch = real
  })
  assert.equal(await loginMethod('https://mcp.example.com/mcp'), 'own-app')
})

test('probe: all-invalid issuers or non-HTTP server URL returns unknown', async (t) => {
  const real = globalThis.fetch
  globalThis.fetch = async (u) => {
    const p = new URL(u).pathname
    if (p.startsWith('/.well-known/oauth-protected-resource')) return Response.json({ authorization_servers: ['not a url', ''] })
    return new Response('', { status: 404 })
  }
  t.after(() => {
    globalThis.fetch = real
  })
  assert.equal(await loginMethod('https://mcp.example.com/mcp'), 'unknown')
  assert.equal(await loginMethod('javascript:alert(1)'), 'unknown')
})
