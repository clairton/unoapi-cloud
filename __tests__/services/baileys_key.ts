import { contentToBaileysKeys, eventToPhoneKeys, toBaileysKey, toPhoneKey } from '../../src/services/baileys_key'
import { getChatAndNumberAndId } from '../../src/services/transformer'

const pn = '554988290955@s.whatsapp.net'
const lid = '24788516941@lid'
const group = '120363040468224422@g.us'
const notFound = async () => null

describe('service baileys key', () => {
  test('direct message with lid uses the phone number', async () => {
    const key = { remoteJid: lid, remoteJidAlt: pn, fromMe: false, id: 'a', addressingMode: 'lid' }
    const phoneKey = await toPhoneKey(key, notFound)
    expect(phoneKey).toMatchObject({ remoteJid: pn, senderPn: pn, senderLid: lid })
    expect(getChatAndNumberAndId({ key: phoneKey })).toEqual([pn, '5549988290955', pn])
    expect(toBaileysKey(phoneKey)).toMatchObject(key)
  })

  test('own message with lid puts the lid of the chat in recipientLid', async () => {
    const phoneKey = await toPhoneKey({ remoteJid: lid, remoteJidAlt: pn, fromMe: true, id: 'a' }, notFound)
    expect(phoneKey).toMatchObject({ remoteJid: pn, recipientLid: lid })
    expect(phoneKey.senderPn).toBeUndefined()
  })

  test('group message with lid uses the phone number of the participant', async () => {
    const key = { remoteJid: group, participant: lid, participantAlt: pn, fromMe: false, id: 'a', addressingMode: 'lid' }
    const phoneKey = await toPhoneKey(key, notFound)
    expect(phoneKey).toMatchObject({ remoteJid: group, participant: pn, participantPn: pn, participantLid: lid })
    expect(getChatAndNumberAndId({ key: phoneKey })).toEqual([group, '5549988290955', lid])
    expect(toBaileysKey(phoneKey)).toMatchObject(key)
  })

  test('without the phone number in the key search the saved one', async () => {
    const search = jest.fn(async () => '554988290955:0@s.whatsapp.net')
    const phoneKey = await toPhoneKey({ remoteJid: lid, fromMe: false, id: 'a' }, search)
    expect(search).toHaveBeenCalledWith(lid)
    expect(phoneKey.remoteJid).toBe(pn)
    expect(toBaileysKey(phoneKey).remoteJid).toBe(lid)
  })

  test('keep the lid when nobody knows the phone number', async () => {
    const error = async () => {
      throw new Error('closed')
    }
    for (const search of [notFound, error]) {
      const phoneKey = await toPhoneKey({ remoteJid: lid, fromMe: false, id: 'a' }, search)
      expect(phoneKey.remoteJid).toBe(lid)
      expect(toBaileysKey(phoneKey).remoteJid).toBe(lid)
    }
  })

  test('phone number chat goes back to baileys with the phone number', async () => {
    const phoneKey = await toPhoneKey({ remoteJid: pn, remoteJidAlt: lid, fromMe: false, id: 'a', addressingMode: 'pn' }, notFound)
    expect(phoneKey).toMatchObject({ remoteJid: pn, senderPn: pn, senderLid: lid })
    expect(toBaileysKey(phoneKey).remoteJid).toBe(pn)
  })

  test('key saved before baileys 7 is not changed', () => {
    const key = { remoteJid: pn, senderPn: pn, senderLid: lid, fromMe: false, id: 'a' }
    expect(toBaileysKey(key)).toBe(key)
  })

  test('events', async () => {
    const key = { remoteJid: lid, remoteJidAlt: pn, fromMe: false, id: 'a' }
    const upsert = await eventToPhoneKeys('messages.upsert', { type: 'notify', messages: [{ key }] }, notFound)
    expect(upsert.type).toBe('notify')
    expect(upsert.messages[0].key.remoteJid).toBe(pn)
    const update = await eventToPhoneKeys('messages.update', [{ key, update: { status: 3 } }], notFound)
    expect(update[0]).toMatchObject({ key: { remoteJid: pn }, update: { status: 3 } })
    const deleted = await eventToPhoneKeys('messages.delete', { keys: [key] }, notFound)
    expect(deleted.keys[0].remoteJid).toBe(pn)
    const all = { jid: pn, all: true }
    expect(await eventToPhoneKeys('messages.delete', all, notFound)).toBe(all)
    const history = await eventToPhoneKeys(
      'messaging-history.set',
      { messages: [{ key: { remoteJid: lid, fromMe: false, id: 'a' } }], lidPnMappings: [{ lid, pn }] },
      notFound,
    )
    expect(history.messages[0].key.remoteJid).toBe(pn)
  })

  test('content that points to another message', async () => {
    const key = await toPhoneKey({ remoteJid: lid, remoteJidAlt: pn, fromMe: false, id: 'a' }, notFound)
    expect(contentToBaileysKeys({ delete: key }).delete.remoteJid).toBe(lid)
    expect(contentToBaileysKeys({ react: { text: 'x', key } }).react.key.remoteJid).toBe(lid)
    expect(contentToBaileysKeys({ text: 'x', edit: key }).edit.remoteJid).toBe(lid)
    expect(contentToBaileysKeys({ text: 'x' })).toEqual({ text: 'x' })
  })
})
