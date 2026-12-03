/**
 * Klien WebSocket ke mesin AI SELA (py-xiaozhi).
 *
 * Seluruh kecerdasan aplikasi ada di sisi Python. Peramban hanya menjadi
 * tampilan: mengirim perintah (bicara, mode, batal, keluar) dan menerima
 * status (transkrip, jawaban, emosi, data lipsync).
 *
 * Protokol pesan (JSON, dua arah):
 *   Python -> Web : snapshot | state | chat | emotion | status | notice |
 *                   button_text | auto_mode | user_text | lip | tool | pong
 *   Web -> Python : send_text | manual_toggle | auto_start | auto_toggle |
 *                   abort | open_settings | quit | ping | kamera_bingkai |
 *                   kamera_aktif
 */

const RECONNECT_BASE_MS = 800
const RECONNECT_MAX_MS = 8000
const HEARTBEAT_MS = 15000
const STALE_SOCKET_MS = 35000

export function buatAlamatWebSocket() {
  const { protocol, host } = window.location
  const skema = protocol === 'https:' ? 'wss:' : 'ws:'
  // Bila dibuka langsung dari berkas (file://), kembali ke localhost bawaan.
  if (!host) return `${skema}//127.0.0.1:8765/ws`
  return `${skema}//${host}/ws`
}

export function createSelaBridge({ onEvent, onConnectionChange } = {}) {
  let socket = null
  let tertutup = false
  let percobaan = 0
  let timer = null
  let pingTimer = null
  let lastPong = 0
  const antrean = []

  const hentikanDetak = () => {
    clearInterval(pingTimer)
    pingTimer = null
  }

  const kirimMentah = (objek) => {
    const teks = JSON.stringify(objek)
    if (socket && socket.readyState === WebSocket.OPEN) {
      try {
        socket.send(teks)
        return true
      } catch (_) {
        return false
      }
    }
    if (objek?.t !== 'ping') antrean.push(teks)
    return false
  }

  const bersihkanAntrean = () => {
    while (antrean.length > 0) {
      const teks = antrean.shift()
      try {
        socket.send(teks)
      } catch (_) {
        break
      }
    }
  }

  const jadwalkanUlang = () => {
    if (tertutup) return
    const jeda = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** percobaan)
    percobaan += 1
    clearTimeout(timer)
    timer = setTimeout(sambung, jeda)
  }

  const sambung = () => {
    if (tertutup) return
    clearTimeout(timer)
    hentikanDetak()
    if (socket && socket.readyState === WebSocket.OPEN) return

    try {
      socket = new WebSocket(buatAlamatWebSocket())
    } catch (_) {
      jadwalkanUlang()
      return
    }

    socket.onopen = () => {
      percobaan = 0
      lastPong = Date.now()
      if (onConnectionChange) onConnectionChange(true)
      bersihkanAntrean()
      pingTimer = setInterval(() => {
        if (tertutup || !socket || socket.readyState !== WebSocket.OPEN) return
        if (Date.now() - lastPong > STALE_SOCKET_MS) {
          try {
            socket.close()
          } catch (_) {
            // abaikan
          }
          return
        }
        kirimMentah({ t: 'ping' })
      }, HEARTBEAT_MS)
    }

    socket.onmessage = (event) => {
      lastPong = Date.now()
      let data
      try {
        data = JSON.parse(event.data)
      } catch (_) {
        return
      }
      if (data && onEvent) onEvent(data)
    }

    socket.onclose = () => {
      hentikanDetak()
      if (onConnectionChange) onConnectionChange(false)
      jadwalkanUlang()
    }

    socket.onerror = () => {
      if (onConnectionChange) onConnectionChange(false)
    }
  }

  const bangunkanKoneksi = () => {
    if (tertutup) return
    if (typeof document !== 'undefined' && document.hidden) return
    percobaan = 0
    if (!socket || socket.readyState === WebSocket.CLOSED) {
      sambung()
      return
    }
    if (socket.readyState === WebSocket.OPEN) {
      kirimMentah({ t: 'ping' })
      kirimMentah({ t: 'siap_siaga' })
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', bangunkanKoneksi)
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', bangunkanKoneksi)
    }
  }

  sambung()

  return {
    sendText: (text) => kirimMentah({ t: 'send_text', text }),
    manualToggle: () => kirimMentah({ t: 'manual_toggle' }),
    buttonPress: () => kirimMentah({ t: 'button_press' }),
    buttonRelease: () => kirimMentah({ t: 'button_release' }),
    autoStart: () => kirimMentah({ t: 'auto_start' }),
    siapSiaga: () => kirimMentah({ t: 'siap_siaga' }),
    reconnect: () => {
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        percobaan = 0
        sambung()
      }
      return kirimMentah({ t: 'reconnect' })
    },
    // Satu bingkai JPEG (data URL) dari kamera peramban. Dipakai mesin AI
    // saat memanggil alat kamera, sehingga tidak ada rebutan perangkat.
    kirimBingkai: (data) => kirimMentah({ t: 'kamera_bingkai', data }),
    kameraAktif: (aktif) => kirimMentah({ t: 'kamera_aktif', aktif: Boolean(aktif) }),
    autoToggle: () => kirimMentah({ t: 'auto_toggle' }),
    abort: () => kirimMentah({ t: 'abort' }),
    openSettings: () => kirimMentah({ t: 'open_settings' }),
    quit: () => kirimMentah({ t: 'quit' }),
    ping: () => kirimMentah({ t: 'ping' }),
    tutup: () => {
      tertutup = true
      clearTimeout(timer)
      hentikanDetak()
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', bangunkanKoneksi)
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', bangunkanKoneksi)
        }
      }
      try {
        socket?.close()
      } catch (_) {
        // diabaikan
      }
    },
    apakahTerbuka: () => Boolean(socket && socket.readyState === WebSocket.OPEN),
  }
}
