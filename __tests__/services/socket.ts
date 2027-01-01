jest.mock('baileys')
import { OnDisconnected, OnQrCode, OnReconnect, OnNotification, connect } from '../../src/services/socket'
import makeWASocket, { WASocket, WAVersion, isLidUser, jidNormalizedUser } from 'baileys'
import { mock } from 'jest-mock-extended'
import { Store } from '../../src/services/store'
import { defaultConfig } from '../../src/services/config'
import logger from '../../src/services/logger'
import { SessionStore } from '../../src/services/session_store'
import { DataStore } from '../../src/services/data_store'
const mockMakeWASocket = makeWASocket as jest.MockedFunction<typeof makeWASocket>

describe('service socket', () => {
  let phone: string
  let store: Store
  let mockWaSocket
  let mockBaileysEventEmitter
  let mockOn
  let onQrCode: OnQrCode
  let onNotification: OnNotification
  let onDisconnected: OnDisconnected
  let onReconnect: OnReconnect
  let whatsappVersion = [1, 1, 1] as WAVersion
  const onNewLogin = async (phone: string) => {
    logger.info('New login', phone)
  }

  beforeEach(async () => {
    phone = `${new Date().getMilliseconds()}`
    store = mock<Store>()
    store.sessionStore = mock<SessionStore>()
    mockWaSocket = mock<WASocket>()
    mockBaileysEventEmitter = mock<typeof mockWaSocket.ev>()
    Reflect.set(mockWaSocket, 'ev', mockBaileysEventEmitter)
    mockOn = jest.spyOn(mockWaSocket.ev, 'process')
    mockMakeWASocket.mockReturnValue(mockWaSocket)
    onQrCode = jest.fn()
    onNotification = jest.fn()
    onDisconnected = jest.fn()
    onReconnect = jest.fn()
  })

  test('call connect status connected false', async () => {
    const response = await connect({
      phone,
      store,
      onQrCode,
      onNotification,
      onDisconnected,
      onReconnect,
      onNewLogin,
      attempts: 1,
      time: 1,
      config: { ...defaultConfig, whatsappVersion },
    })
    expect(response && response.status.attempt).toBe(1)
  })

  test('getMessage finds a message saved before the phone number of the lid was known', async () => {
    const lid = '123456789@lid'
    const pn = '554988290955@s.whatsapp.net'
    const message = { conversation: 'hi' }
    ;(isLidUser as unknown as jest.Mock).mockImplementation((jid) => !!jid?.endsWith('@lid'))
    ;(jidNormalizedUser as jest.Mock).mockImplementation((jid) => jid)
    Reflect.set(mockWaSocket, 'signalRepository', { lidMapping: { getPNForLID: async () => pn } })
    const loadMessage = jest.fn(async (jid: string) => (jid === lid ? { message } : undefined))
    store.dataStore = mock<DataStore>()
    Reflect.set(store.dataStore, 'loadMessage', loadMessage)
    await connect({
      phone,
      store,
      onQrCode,
      onNotification,
      onDisconnected,
      onReconnect,
      onNewLogin,
      attempts: 1,
      time: 1,
      config: { ...defaultConfig, whatsappVersion },
    })
    const { getMessage } = mockMakeWASocket.mock.lastCall![0]
    expect(await getMessage!({ remoteJid: lid, id: 'abc' })).toEqual(message)
    expect(loadMessage.mock.calls.map(([jid]) => jid)).toEqual([pn, lid])
  })

  test('call connect and process', async () => {
    await connect({
      phone,
      store,
      onQrCode,
      onNotification,
      onDisconnected,
      onReconnect,
      onNewLogin,
      attempts: 1,
      time: 1,
      config: { ...defaultConfig, whatsappVersion },
    })
    expect(mockOn).toHaveBeenCalled()
  })
})
