import { WAMessageKey, isHostedLidUser, isHostedPnUser, isLidUser, isPnUser, jidNormalizedUser } from 'baileys'
import logger from './logger'

// Baileys 7 keeps the address WhatsApp used, often a LID, in remoteJid and participant, and puts the phone number in
// remoteJidAlt and participantAlt. Unoapi saves and searches messages by phone number, so the keys are changed when they
// come from Baileys and changed back when they return to it.

export type PhoneKey = WAMessageKey & {
  senderPn?: string
  senderLid?: string
  recipientLid?: string
  participantPn?: string
  participantLid?: string
}

export type GetPhoneJid = (lid: string) => Promise<string | null | undefined>

type Address = { pn?: string; lid?: string }

const isLid = (jid?: string | null) => !!(isLidUser(jid!) || isHostedLidUser(jid!))
const isPn = (jid?: string | null) => !!(isPnUser(jid!) || isHostedPnUser(jid!))

const resolveAddress = async (jid: string | null | undefined, alt: string | null | undefined, getPhoneJid: GetPhoneJid): Promise<Address> => {
  if (!isLid(jid)) {
    return isPn(jid) ? { pn: jidNormalizedUser(jid!), lid: isLid(alt) ? jidNormalizedUser(alt!) : undefined } : {}
  }
  const lid = jidNormalizedUser(jid!)
  if (isPn(alt)) {
    return { pn: jidNormalizedUser(alt!), lid }
  }
  try {
    const pn = await getPhoneJid(lid)
    return { pn: pn ? jidNormalizedUser(pn) : undefined, lid }
  } catch (error) {
    logger.warn(error, 'Ignore error on get phone number of %s', lid)
    return { lid }
  }
}

export const toPhoneKey = async <T extends WAMessageKey>(key: T, getPhoneJid: GetPhoneJid): Promise<T & PhoneKey> => {
  const phoneKey: T & PhoneKey = { ...key }
  const chat = await resolveAddress(key.remoteJid, key.remoteJidAlt, getPhoneJid)
  if (chat.lid) {
    if (key.fromMe) {
      phoneKey.recipientLid = chat.lid
    } else {
      phoneKey.senderLid = chat.lid
    }
  }
  if (chat.pn && !key.fromMe) {
    phoneKey.senderPn = chat.pn
  }
  if (isLid(key.remoteJid) && chat.pn) {
    phoneKey.remoteJid = chat.pn
    phoneKey.remoteJidAlt = chat.lid
    phoneKey.addressingMode = 'lid'
  }
  const participant = await resolveAddress(key.participant, key.participantAlt, getPhoneJid)
  if (participant.lid) {
    phoneKey.participantLid = participant.lid
  }
  if (participant.pn) {
    phoneKey.participantPn = participant.pn
  }
  if (isLid(key.participant) && participant.pn) {
    phoneKey.participant = participant.pn
    phoneKey.participantAlt = participant.lid
    phoneKey.addressingMode = 'lid'
  }
  return phoneKey
}

// Keys saved before Baileys 7 have no addressingMode and go back as they are
export const toBaileysKey = <T extends WAMessageKey>(key: T): T => {
  if (key?.addressingMode !== 'lid') {
    return key
  }
  const baileysKey: T = { ...key }
  if (isPn(key.remoteJid) && isLid(key.remoteJidAlt)) {
    baileysKey.remoteJid = key.remoteJidAlt
    baileysKey.remoteJidAlt = key.remoteJid!
  }
  if (isPn(key.participant) && isLid(key.participantAlt)) {
    baileysKey.participant = key.participantAlt
    baileysKey.participantAlt = key.participant!
  }
  return baileysKey
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const itemsToPhoneKeys = (items: any[], getPhoneJid: GetPhoneJid) =>
  Promise.all(items.map(async (item) => (item?.key ? { ...item, key: await toPhoneKey(item.key, getPhoneJid) } : item)))

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const eventToPhoneKeys = async (event: string, payload: any, getPhoneJid: GetPhoneJid): Promise<any> => {
  switch (event) {
    case 'messages.upsert':
      return { ...payload, messages: await itemsToPhoneKeys(payload.messages, getPhoneJid) }

    case 'messaging-history.set': {
      const pairs = new Map<string, string>((payload.lidPnMappings || []).map(({ lid, pn }) => [jidNormalizedUser(lid), pn]))
      const getPairOrPhoneJid: GetPhoneJid = async (lid) => pairs.get(lid) || getPhoneJid(lid)
      return { ...payload, messages: await itemsToPhoneKeys(payload.messages, getPairOrPhoneJid) }
    }

    case 'messages.update':
    case 'message-receipt.update':
      return itemsToPhoneKeys(payload, getPhoneJid)

    case 'messages.delete':
      return payload.keys ? { ...payload, keys: await Promise.all(payload.keys.map((key) => toPhoneKey(key, getPhoneJid))) } : payload

    default:
      return payload
  }
}

// Content of sendMessage that points to another message
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const contentToBaileysKeys = <T>(content: T): T => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result: any = { ...content }
  if (result.delete?.id) {
    result.delete = toBaileysKey(result.delete)
  }
  if (result.edit?.id) {
    result.edit = toBaileysKey(result.edit)
  }
  if (result.react?.key) {
    result.react = { ...result.react, key: toBaileysKey(result.react.key) }
  }
  return result
}
