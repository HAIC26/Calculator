// Run with:  npm run test:rules   (needs Java 11+ and internet access once, to download the Firestore emulator)
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, deleteDoc, updateDoc } from 'firebase/firestore'

let env: RulesTestEnvironment
const now = Date.now()
const rec = (id: string, ownerId: string, orgId: string | null, extra = {}) => ({ id, ownerId, orgId, version: 1, createdAtMs: now, updatedAtMs: now, name: 'x', ...extra })

beforeAll(async () => { env = await initializeTestEnvironment({ projectId: 'demo-haic', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } }) })
afterAll(async () => { await env.cleanup() })
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    for (const [o, owner] of [['orgA', 'owner1'], ['orgB', 'ownerB']]) {
      await setDoc(doc(db, 'organizations', o), { name: o, ownerId: owner, createdAtMs: now })
      await setDoc(doc(db, 'organizationMembers', `${o}_${owner}`), { orgId: o, uid: owner, role: 'owner' })
    }
    for (const [u, r] of [['admin1', 'admin'], ['mgr1', 'manager'], ['mem1', 'member'], ['view1', 'viewer']]) await setDoc(doc(db, 'organizationMembers', `orgA_${u}`), { orgId: 'orgA', uid: u, role: r })
    await setDoc(doc(db, 'projects', 'pA'), rec('pA', 'alice', null))
    await setDoc(doc(db, 'projects', 'cA'), rec('cA', 'owner1', 'orgA'))
    await setDoc(doc(db, 'calculationRecords', 'rA'), rec('rA', 'mem1', 'orgA', { snapshot: { v: 1 }, input: {}, result: {} }))
  })
})
const as = (uid: string) => env.authenticatedContext(uid).firestore()

describe('personal workspace', () => {
  it('1. User A cannot read/write User B personal data', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'projects', 'pA')))
    await assertFails(getDoc(doc(as('bob'), 'projects', 'pA')))
    await assertFails(setDoc(doc(as('bob'), 'projects', 'pA'), rec('pA', 'bob', null, { version: 2 })))
    await assertFails(deleteDoc(doc(as('bob'), 'projects', 'pA')))
  })
  it('unauthenticated access denied', async () => { await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'projects', 'pA'))) })
  it('cannot create a doc owned by someone else', async () => { await assertFails(setDoc(doc(as('bob'), 'projects', 'x1'), rec('x1', 'alice', null))) })
})

describe('sync transaction (read-before-create)', () => {
  it('reading a not-yet-existing doc succeeds when signed in (needed by the sync transaction), denied when signed out', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'projects', 'does-not-exist')))
    await assertSucceeds(getDoc(doc(as('alice'), 'calculationRecords', 'does-not-exist')))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'projects', 'does-not-exist')))
  })
  it('but reading an EXISTING doc of someone else is still denied', async () => { await assertFails(getDoc(doc(as('bob'), 'projects', 'pA'))) })
  it('a transaction can create a personal doc and a company doc (owner)', async () => {
    const { runTransaction } = await import('firebase/firestore')
    const db = as('alice')
    await assertSucceeds(runTransaction(db, async (tx) => { const r = doc(db, 'projects', 'tx1'); await tx.get(r); tx.set(r, rec('tx1', 'alice', null)) }))
    const db2 = as('owner1')
    await assertSucceeds(runTransaction(db2, async (tx) => { const r = doc(db2, 'equipmentConfigurations', 'tx2'); await tx.get(r); tx.set(r, rec('tx2', 'owner1', 'orgA')) }))
  })
})

describe('company workspace', () => {
  it('2. members read only their own organization', async () => {
    await assertSucceeds(getDoc(doc(as('mem1'), 'projects', 'cA')))
    await assertFails(getDoc(doc(as('ownerB'), 'projects', 'cA')))
    await assertFails(getDoc(doc(as('stranger'), 'projects', 'cA')))
  })
  it('3. viewer cannot write, member can', async () => {
    await assertFails(setDoc(doc(as('view1'), 'projects', 'n1'), rec('n1', 'view1', 'orgA')))
    await assertSucceeds(setDoc(doc(as('mem1'), 'projects', 'n2'), rec('n2', 'mem1', 'orgA')))
    await assertSucceeds(getDoc(doc(as('view1'), 'projects', 'cA')))
  })
  it('4. admin of org B cannot touch org A; admin of A can write A', async () => {
    await assertFails(setDoc(doc(as('ownerB'), 'projects', 'n3'), rec('n3', 'ownerB', 'orgA')))
    await assertFails(updateDoc(doc(as('ownerB'), 'projects', 'cA'), { version: 2, updatedAtMs: now + 1 }))
    await assertSucceeds(setDoc(doc(as('admin1'), 'projects', 'n4'), rec('n4', 'admin1', 'orgA')))
  })
  it('cannot move a document to another organization or change its owner', async () => {
    await assertFails(updateDoc(doc(as('mem1'), 'projects', 'cA'), { orgId: 'orgB', version: 2, updatedAtMs: now + 1 }))
    await assertFails(updateDoc(doc(as('mem1'), 'projects', 'cA'), { ownerId: 'mem1', version: 2, updatedAtMs: now + 1 }))
  })
  it('calculation record snapshot is immutable', async () => {
    await assertFails(updateDoc(doc(as('mem1'), 'calculationRecords', 'rA'), { snapshot: { v: 2 }, version: 2, updatedAtMs: now + 1 }))
    await assertSucceeds(updateDoc(doc(as('mem1'), 'calculationRecords', 'rA'), { deleted: true, version: 2, updatedAtMs: now + 1 }))
  })
})

describe('privilege escalation', () => {
  it('user cannot grant themselves a role or join an org', async () => {
    await assertFails(setDoc(doc(as('mem1'), 'organizationMembers', 'orgA_mem1'), { orgId: 'orgA', uid: 'mem1', role: 'admin' }))
    await assertFails(setDoc(doc(as('stranger'), 'organizationMembers', 'orgA_stranger'), { orgId: 'orgA', uid: 'stranger', role: 'viewer' }))
    await assertFails(setDoc(doc(as('stranger'), 'organizationMembers', 'orgA_stranger'), { orgId: 'orgA', uid: 'stranger', role: 'owner' }))
  })
  it('admin cannot create admins/owners, owner can add admin', async () => {
    await assertFails(setDoc(doc(as('admin1'), 'organizationMembers', 'orgA_new1'), { orgId: 'orgA', uid: 'new1', role: 'admin' }))
    await assertSucceeds(setDoc(doc(as('admin1'), 'organizationMembers', 'orgA_new2'), { orgId: 'orgA', uid: 'new2', role: 'member' }))
    await assertSucceeds(setDoc(doc(as('owner1'), 'organizationMembers', 'orgA_new3'), { orgId: 'orgA', uid: 'new3', role: 'admin' }))
  })
  it('cannot change own role or remove the owner', async () => {
    await assertFails(updateDoc(doc(as('admin1'), 'organizationMembers', 'orgA_admin1'), { role: 'owner' }))
    await assertFails(deleteDoc(doc(as('admin1'), 'organizationMembers', 'orgA_owner1')))
  })
  it('anyone can found their own organization and becomes owner', async () => {
    const db = as('carol')
    const { writeBatch } = await import('firebase/firestore')
    const b = writeBatch(db)
    b.set(doc(db, 'organizations', 'orgC'), { name: 'C', ownerId: 'carol', createdAtMs: now })
    b.set(doc(db, 'organizationMembers', 'orgC_carol'), { orgId: 'orgC', uid: 'carol', role: 'owner' })
    await assertSucceeds(b.commit())
  })
  it('cannot hijack an existing organization as founder', async () => {
    await assertFails(setDoc(doc(as('stranger'), 'organizationMembers', 'orgB_stranger'), { orgId: 'orgB', uid: 'stranger', role: 'owner' }))
  })
})
