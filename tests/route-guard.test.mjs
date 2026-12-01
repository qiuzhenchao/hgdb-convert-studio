import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isSameOrigin } from '../index.js'

const req = headers => ({ headers })

test('same-origin browser request is allowed', () => {
  assert.equal(isSameOrigin(req({
    host: '127.0.0.1:52950',
    origin: 'http://127.0.0.1:52950',
    'sec-fetch-site': 'same-origin',
  })), true)
})

test('cross-site browser request is rejected by fetch metadata', () => {
  assert.equal(isSameOrigin(req({
    host: '127.0.0.1:52950',
    origin: 'https://evil.example',
    'sec-fetch-site': 'cross-site',
  })), false)
})

test('foreign origin is rejected even without fetch metadata', () => {
  assert.equal(isSameOrigin(req({
    host: '127.0.0.1:52950',
    origin: 'https://evil.example',
  })), false)
})

test('non-browser client without origin is allowed', () => {
  assert.equal(isSameOrigin(req({ host: '127.0.0.1:52950' })), true)
})

test('malformed origin is rejected', () => {
  assert.equal(isSameOrigin(req({ host: '127.0.0.1:52950', origin: 'not a url' })), false)
})

test('same host with different port is rejected', () => {
  assert.equal(isSameOrigin(req({
    host: '127.0.0.1:52950',
    origin: 'http://127.0.0.1:8080',
  })), false)
})