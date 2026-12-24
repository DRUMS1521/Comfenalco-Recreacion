import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  AUTH_STORAGE_KEY,
  clearAuthStorage,
  parseStoredJson,
  readAccessToken,
  readAuth,
  writeAuth,
} from './authStorage.js'

function memoryStorage() {
  const data = new Map()
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null
    },
    setItem(key, value) {
      data.set(key, String(value))
    },
    removeItem(key) {
      data.delete(key)
    },
  }
}

describe('parseStoredJson', () => {
  it('devuelve el objeto cuando el JSON es válido', () => {
    assert.deepEqual(parseStoredJson('{"a":1}'), { a: 1 })
  })

  it('limpia y devuelve null si el JSON está corrupto', () => {
    let cleaned = false
    const result = parseStoredJson('{no-json', () => { cleaned = true })
    assert.equal(result, null)
    assert.equal(cleaned, true)
  })
})

describe('authStorage', () => {
  let storages

  beforeEach(() => {
    storages = { local: memoryStorage(), session: memoryStorage() }
  })

  it('escribe solo en localStorage y borra el duplicado de sessionStorage', () => {
    storages.session.setItem(AUTH_STORAGE_KEY, '{"access_token":"viejo"}')
    writeAuth({ access_token: 'nuevo', username: 'jennifer' }, storages)
    assert.equal(storages.local.getItem(AUTH_STORAGE_KEY), '{"access_token":"nuevo","username":"jennifer"}')
    assert.equal(storages.session.getItem(AUTH_STORAGE_KEY), null)
  })

  it('migra una sesión antigua de sessionStorage a localStorage', () => {
    storages.session.setItem(AUTH_STORAGE_KEY, '{"access_token":"tok","username":"admin"}')
    const auth = readAuth(storages)
    assert.equal(auth.access_token, 'tok')
    assert.equal(storages.local.getItem(AUTH_STORAGE_KEY), '{"access_token":"tok","username":"admin"}')
    assert.equal(storages.session.getItem(AUTH_STORAGE_KEY), null)
  })

  it('si localStorage está corrupto limpia ambos almacenes y no revienta', () => {
    storages.local.setItem(AUTH_STORAGE_KEY, '{corrupto')
    storages.session.setItem(AUTH_STORAGE_KEY, '{"access_token":"x"}')
    assert.equal(readAuth(storages), null)
    assert.equal(storages.local.getItem(AUTH_STORAGE_KEY), null)
    assert.equal(storages.session.getItem(AUTH_STORAGE_KEY), null)
  })

  it('clearAuthStorage borra restos de migración en ambos storages', () => {
    storages.local.setItem(AUTH_STORAGE_KEY, '{"access_token":"a"}')
    storages.session.setItem(AUTH_STORAGE_KEY, '{"access_token":"a"}')
    clearAuthStorage(storages)
    assert.equal(readAccessToken(storages), null)
    assert.equal(storages.local.getItem(AUTH_STORAGE_KEY), null)
    assert.equal(storages.session.getItem(AUTH_STORAGE_KEY), null)
  })
})
