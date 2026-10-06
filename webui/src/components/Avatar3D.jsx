/* eslint-disable react/prop-types */
/* eslint-disable react/no-unknown-property */
/**
 * Avatar 3D SELA.
 *
 * Tampilan, pencahayaan, dan pemetaan morph target sengaja dibuat identik
 * dengan aplikasi SELA Desktop. Perbedaannya hanya pada sumber lipsync:
 * di sini data bukaan mulut datang dari mesin AI Python (lewat WebSocket),
 * bukan dari analisis audio di peramban. Dengan begitu mulut avatar
 * bergerak sinkron dengan suara yang benar-benar diputar oleh perangkat.
 *
 * @param {string} state    - 'idle' | 'listening' | 'thinking' | 'speaking'
 * @param {string} theme    - 'light' | 'dark'
 * @param {{v:number, viseme:string}} lip - bukaan mulut + bentuk mulut
 * @param {{nama:string, kunci:number}|null} gerakan - gerakan sekali-jalan
 */

import { Suspense, useMemo, useRef, useEffect, useState, Component } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { ContactShadows, Html, PerspectiveCamera, useGLTF, useAnimations, Environment } from '@react-three/drei'
import * as THREE from 'three'
import { MODEL_3D, model3dBaca } from '../lib/percakapan'

class PembatasGalatAvatar extends Component {
  constructor(props) {
    super(props)
    this.state = { terjadiGalat: false }
  }

  static getDerivedStateFromError() {
    return { terjadiGalat: true }
  }

  componentDidCatch(galat, info) {
    console.warn('[Avatar 3D] Menangani galat pada komponen 3D:', galat, info)
  }

  render() {
    if (this.state.terjadiGalat) {
      return (
        <div className="flex flex-col items-center justify-center w-full h-full">
          <div className="flex items-center justify-center w-36 h-36 rounded-full border border-sky-400/30 bg-slate-900/80 text-[12px] font-semibold tracking-widest text-sky-200 shadow-2xl backdrop-blur-md animate-pulse">
            SELA AI
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

const STATE_CONFIG = {
  idle: { color: 'from-blue-400/20 to-indigo-400/20', pulse: false },
  listening: { color: 'from-blue-500/25 to-cyan-400/20', pulse: true },
  thinking: { color: 'from-indigo-500/20 to-purple-400/20', pulse: true },
  speaking: { color: 'from-emerald-400/20 to-blue-400/20', pulse: true },
}

// --- Visualizer audio ---------------------------------------------------
// Tinggi batang TIDAK lagi memakai animasi CSS statis (dulu `animate-wave-*`),
// sebab animasi itu berjalan sendiri sehingga tampak "nge-fix" dan tidak
// berhubungan dengan suara. Kini tinggi batang dihitung dari data lipsync
// mesin AI: `lip.v` (volume 0..1 hasil RMS audio yang benar-benar diputar) dan
// `lip.viseme` (bentuk mulut dari centroid spektral). Warna batang ikut berubah
// mengikuti viseme - sama seperti gerak mulut avatar - lewat kelas di index.css.
const WAVE_BARS = 9

// Bentuk gelombang tetap (0..1) supaya batang terlihat seperti spektrum, bukan
// bergerak serempak. Nilainya dipakai sebagai bobot relatif antar-batang.
const WAVE_SHAPE = [0.45, 0.82, 1.0, 0.62, 0.9, 0.52, 0.86, 0.68, 0.48]

// Tinggi minimum tetap terlihat, tinggi maksimum batang (px).
const WAVE_MIN_PX = 5
const WAVE_MAX_PX = 46

// Titik tengah gelombang bergeser perlahan tiap frame supaya terlihat hidup,
// tetapi amplitudonya tetap ditentukan oleh volume suara asli.
const WAVE_GESER_HZ = 3.6

// Ambang energi audio dianggap "ada suara nyata" (sama dengan yang dipakai
// gerak mulut avatar di bawah). Di bawah nilai ini, batang mengempis walau
// state perangkat masih 'speaking'.
const ENERGI_SUARA_MIN = 0.02

// Warna batang per viseme. Dipakai langsung sebagai `background` inline karena
// Tailwind tidak bisa membangkitkan kelas dinamis saat runtime.
const WAVE_WARNA_VISEME = {
  a: 'linear-gradient(180deg, #93c5fd 0%, #3b82f6 100%)',
  i: 'linear-gradient(180deg, #a5b4fc 0%, #6366f1 100%)',
  u: 'linear-gradient(180deg, #7dd3fc 0%, #0ea5e9 100%)',
  e: 'linear-gradient(180deg, #c7d2fe 0%, #818cf8 100%)',
  o: 'linear-gradient(180deg, #bfdbfe 0%, #2563eb 100%)',
  sil: 'linear-gradient(180deg, #cbd5e1 0%, #94a3b8 100%)',
}

/**
 * Visualizer batang yang benar-benar mengikuti audio AI.
 *
 * Tinggi batang diperbarui lewat `requestAnimationFrame` dengan menyetel
 * `style.height` langsung ke DOM. Sengaja TIDAK memakai state React: data
 * lipsync datang ~20x/detik, dan render ulang React/Three setiap paket akan
 * membuat animasi avatar tersendat.
 *
 * PENTING: batang TIDAK digerakkan oleh `state` perangkat sendirian, sebab
 * mesin AI mengayun `speaking <-> idle` di sela kalimat. Bila bergantung pada
 * state saja, visualizer mati tepat ketika suara masih keluar. Patokannya sama
 * dengan yang dipakai mulut avatar: ADA SUARA bila `energi > 0.02`. Di bawah
 * itu, batang mengempis perlahan supaya tidak menyisakan tinggi terakhir.
 */
function VisualizerAudio({ lip, aktif, energiAmbang = ENERGI_SUARA_MIN }) {
  const wadahRef = useRef(null)
  const batangRef = useRef([])
  const lipRef = useRef(lip)
  const aktifRef = useRef(aktif)
  lipRef.current = lip
  aktifRef.current = aktif

  useEffect(() => {
    let raf = 0
    let mulai = 0
    let tingkatLembut = 0

    const isiTinggi = (px) => {
      for (let i = 0; i < WAVE_BARS; i++) {
        const el = batangRef.current[i]
        if (el) el.style.height = `${px[i]}px`
      }
    }

    const gambar = (waktu) => {
      if (!mulai) mulai = waktu
      const detik = (waktu - mulai) / 1000

      const data = lipRef.current || {}
      const energi = Math.max(0, Math.min(1, Number(data.v) || 0))
      // Suara nyata menang atas state: state bisa berkedip idle di sela kalimat.
      const adaSuara = aktifRef.current || energi > energiAmbang
      const volume = adaSuara ? energi : 0

      // Redam naik, cepat turun: batang terasa responsif tetapi tidak bergetar.
      tingkatLembut += (volume - tingkatLembut) * (volume > tingkatLembut ? 0.5 : 0.14)
      // Hisapan halus ke dasar saat benar-benar sepi, agar batang tidak
      // menggantung di tinggi sisa paket terakhir.
      if (!adaSuara && tingkatLembut < 0.004) tingkatLembut = 0

      const tinggi = []
      for (let i = 0; i < WAVE_BARS; i++) {
        // Dua gelombang berjalan berlawanan arah agar tidak terlihat mekanis.
        const fase = (i / WAVE_BARS) * Math.PI * 2
        const denyut =
          0.5 +
          0.5 *
            Math.sin(detik * WAVE_GESER_HZ * Math.PI * 2 + fase) *
            Math.cos(detik * WAVE_GESER_HZ * 0.6 * Math.PI * 2 - fase)
        const bobot = WAVE_SHAPE[i] * (0.55 + 0.45 * denyut)
        const px = WAVE_MIN_PX + bobot * tingkatLembut * (WAVE_MAX_PX - WAVE_MIN_PX)
        tinggi.push(Math.round(px))
      }

      isiTinggi(tinggi)

      const warna =
        WAVE_WARNA_VISEME[data.viseme] || WAVE_WARNA_VISEME.sil
      const wadah = wadahRef.current
      if (wadah) {
        const tampak = adaSuara || tingkatLembut > 0.01
        if (wadah.dataset.tampak !== (tampak ? '1' : '0')) {
          wadah.dataset.tampak = tampak ? '1' : '0'
          wadah.style.opacity = tampak ? '1' : '0'
        }
        if (wadah.dataset.warna !== warna) {
          wadah.dataset.warna = warna
          for (const el of batangRef.current) {
            if (el) el.style.background = warna
          }
        }
      }

      raf = requestAnimationFrame(gambar)
    }

    raf = requestAnimationFrame(gambar)
    return () => cancelAnimationFrame(raf)
  }, [energiAmbang])

  return (
    <div
      ref={wadahRef}
      data-visualizer-audio="1"
      data-tampak="0"
      style={{ opacity: 0 }}
      className="flex items-end justify-center gap-1 h-12 transition-opacity duration-500"
    >
      {Array.from({ length: WAVE_BARS }, (_, i) => (
        <div
          key={i}
          ref={(el) => {
            batangRef.current[i] = el
          }}
          className="w-[4px] rounded-full"
          style={{
            height: `${WAVE_MIN_PX}px`,
            background: WAVE_WARNA_VISEME.sil,
            willChange: 'height',
          }}
        />
      ))}
    </div>
  )
}

// Model v05 memakai `a, i, u, e, o, blink.l, blink.r, blink.all`; versi lama
// memakai `aa, ih, u, e, o, EyeBlinkLeft, EyeBlinkRight`. Daftar alias
// menampung keduanya dan normalisasi membuang titik/garis bawah.
const MORPH_ALIASES = {
  visemeSil: ['viseme_sil', 'visemesil', 'sil', 'silence', 'mouthclose', 'mouth_close', 'mouthrest', 'mouth_rest', 'neutral'],
  visemeAa: ['viseme_aa', 'visemeaa', 'aa', 'a'],
  visemeIh: ['viseme_ih', 'visemeih', 'ih', 'i'],
  visemeU: ['viseme_u', 'visemeu', 'u', 'ou'],
  visemeE: ['viseme_e', 'visemee', 'e', 'eh'],
  visemeO: ['viseme_o', 'visemeo', 'o', 'oh'],
  eyeBlinkLeft: ['eyeblinkleft', 'eye_blink_left', 'blinkleft', 'blink_l', 'eyeclosedleft', 'eye_close_left', 'blinkall', 'blink_all'],
  eyeBlinkRight: ['eyeblinkright', 'eye_blink_right', 'blinkright', 'blink_r', 'eyeclosedright', 'eye_close_right', 'blinkall', 'blink_all'],
  eyeWideLeft: ['eyewideleft', 'eye_wide_left', 'wideleft', 'eyeopenwideleft'],
  eyeWideRight: ['eyewideright', 'eye_wide_right', 'wideright', 'eyeopenwideright'],
  browInnerUp: ['browinnerup', 'brow_inner_up'],
  browOuterUpLeft: ['browouterupleft', 'brow_outer_up_left'],
  browOuterUpRight: ['browouterupright', 'brow_outer_up_right'],
  browDownLeft: ['browdownleft', 'brow_down_left'],
  browDownRight: ['browdownright', 'brow_down_right'],
}

const TINGGI_AVATAR = 4.55
const PUNCAK_AVATAR_Y = 2.2
const DASAR_AVATAR_Y = PUNCAK_AVATAR_Y - TINGGI_AVATAR
const SHADOW_Y = DASAR_AVATAR_Y

const ANIMASI_SEKALI = new Set(['Greeting', 'Goodbye', 'Confused', 'Nodding', 'Shaking Head'])
// `Talking_%temp` menganimasikan bobot morph mulut -> bertabrakan dengan lipsync.
const ANIMASI_DILARANG = new Set(['Talking_%temp'])

// Bentuk mulut -> bobot morph. `sil` menahan mulut sedikit terbuka saat bicara
// supaya tidak terlihat kaku di sela kata.
const PETA_VISEME = {
  aa: { visemeAa: 1.0, visemeE: 0.25 },
  a: { visemeAa: 1.0, visemeE: 0.25 },
  E: { visemeE: 1.0, visemeAa: 0.3 },
  e: { visemeE: 1.0, visemeAa: 0.3 },
  I: { visemeIh: 1.0, visemeE: 0.3 },
  i: { visemeIh: 1.0, visemeE: 0.3 },
  O: { visemeO: 1.0, visemeU: 0.25 },
  o: { visemeO: 1.0, visemeU: 0.25 },
  U: { visemeU: 1.0, visemeO: 0.3 },
  u: { visemeU: 1.0, visemeO: 0.3 },
}

function normalizeMorphName(name = '') {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function findMorphIndex(dictionary, aliases) {
  if (!dictionary || !aliases?.length) return null
  const normalizedAliases = aliases.map(normalizeMorphName)
  for (const [name, index] of Object.entries(dictionary)) {
    if (normalizedAliases.includes(normalizeMorphName(name))) return index
  }
  return null
}

function createBinding(mesh) {
  const dictionary = mesh.morphTargetDictionary
  const influences = mesh.morphTargetInfluences
  if (!dictionary || !influences) return null
  const targets = Object.fromEntries(
    Object.entries(MORPH_ALIASES).map(([key, aliases]) => [key, findMorphIndex(dictionary, aliases)]),
  )
  return { mesh, influences, targets }
}

function applyMorph(bindings, key, value, smoothing = 0.28) {
  bindings.forEach(({ influences, targets }) => {
    const index = targets[key]
    if (index == null) return
    influences[index] = THREE.MathUtils.lerp(influences[index], value, smoothing)
  })
}

function resetUntrackedMorphs(bindings, protectedKeys) {
  const protectedSet = new Set(protectedKeys)
  bindings.forEach(({ influences, targets }) => {
    Object.entries(targets).forEach(([key, index]) => {
      if (index == null || protectedSet.has(key)) return
      influences[index] = THREE.MathUtils.lerp(influences[index], 0, 0.18)
    })
  })
}

function AvatarFallback() {
  return (
    <Html center>
      <div className="flex items-center justify-center w-36 h-36 rounded-full border border-white/15 bg-slate-900/70 text-[11px] font-medium tracking-[0.3em] text-slate-200 uppercase shadow-2xl backdrop-blur-md">
        Memuat 3D
      </div>
    </Html>
  )
}

function SelaModel({ state, gerakan, lipRef, berkasModel }) {
  const groupRef = useRef(null)
  const blinkRef = useRef({
    elapsed: 0,
    active: false,
    start: 0,
    nextAt: 1.2 + Math.random() * 2.8,
  })
  const { scene, animations } = useGLTF(`/models/${berkasModel}`)
  const { actions, mixer } = useAnimations(animations, groupRef)

  const [gerakanJalan, setGerakanJalan] = useState(null)
  const animasiAktifRef = useRef(null)

  const { skala, posisiY } = useMemo(() => {
    const kotak = new THREE.Box3().setFromObject(scene)
    const tinggi = kotak.max.y - kotak.min.y
    if (!Number.isFinite(tinggi) || tinggi <= 0.0001) {
      return { skala: 1, posisiY: DASAR_AVATAR_Y }
    }
    const skalaHitung = TINGGI_AVATAR / tinggi
    return { skala: skalaHitung, posisiY: DASAR_AVATAR_Y - kotak.min.y * skalaHitung }
  }, [scene])

  const animasiLatar =
    state === 'thinking' ? 'Thinking' : state === 'speaking' ? 'Talking' : 'Idle'

  // Diagnostik: berguna saat memeriksa kenapa avatar tampak diam di pose
  // istirahat (T-pose). Terlihat di konsol peramban, dan scene-nya dipaparkan
  // lewat window.__sela3d agar bisa diperiksa dari luar (lihat
  // scripts/cek_animasi_avatar.py).
  useEffect(() => {
    if (!actions) return
    const tersedia = Object.keys(actions)
    console.log('[Avatar 3D] klip animasi tersedia:', tersedia)

    const tulang = []
    scene.traverse((o) => {
      if (o.isBone) tulang.push(o)
    })
    console.log('[Avatar 3D] jumlah tulang:', tulang.length)

    try {
      // `berkas` ikut dipaparkan supaya pemeriksa bisa tahu model MANA yang
      // benar-benar dipakai aplikasi - tanpa perlu mengintip lalu lintas
      // jaringan. Lebih andal daripada menebak dari permintaan HTTP.
      window.__sela3d = { scene, actions, tulang, mixer, berkas: berkasModel }
    } catch (_) {
      // diabaikan
    }

    if (!tersedia.length) {
      console.warn(
        '[Avatar 3D] Model tidak memuat klip animasi apa pun - avatar akan ' +
          'tampak kaku di pose istirahat.',
      )
    }
  }, [actions, scene, mixer, berkasModel])

  useEffect(() => {
    const nama = gerakan?.nama
    if (!nama || !ANIMASI_SEKALI.has(nama)) return
    setGerakanJalan({ nama, kunci: gerakan.kunci ?? nama })
  }, [gerakan])

  useEffect(() => {
    if (!actions || !gerakanJalan) return
    const aksi = actions[gerakanJalan.nama]
    if (!aksi) {
      setGerakanJalan(null)
      return
    }
    aksi.setLoop(THREE.LoopOnce, 1)
    aksi.clampWhenFinished = true
    aksi.reset().fadeIn(0.2).play()
    Object.entries(actions).forEach(([nama, lain]) => {
      if (nama !== gerakanJalan.nama && !ANIMASI_DILARANG.has(nama)) lain?.fadeOut(0.2)
    })
    animasiAktifRef.current = gerakanJalan.nama
    const durasiMs = Math.max(300, (aksi.getClip()?.duration || 1) * 1000)
    const timer = setTimeout(() => setGerakanJalan(null), durasiMs)
    return () => clearTimeout(timer)
  }, [actions, gerakanJalan])

  useEffect(() => {
    if (!actions) return
    if (gerakanJalan) return
    const aksi = actions[animasiLatar] || actions['Idle'] || Object.values(actions)[0]
    if (!aksi) {
      console.warn('[Avatar 3D] Animasi tidak ditemukan:', animasiLatar)
      return
    }
    // Penjagaan ini WAJIB. Efek ini bisa berjalan berkali-kali; tanpa
    // penjagaan, aksi.reset() dipanggil terus dan animasi terkunci di frame 0
    // (yang pada model ini persis pose istirahat / T-pose).
    // Perpindahan dari animasi sekali-jalan tetap tertangani karena
    // animasiAktifRef menyimpan nama aksi terakhir yang kita jalankan.
    if (aksi.isRunning() && animasiAktifRef.current === animasiLatar) return

    aksi.setLoop(THREE.LoopRepeat, Infinity)
    aksi.clampWhenFinished = false
    aksi.enabled = true
    aksi.setEffectiveTimeScale(1)
    aksi.reset().fadeIn(0.35).play()
    Object.entries(actions).forEach(([nama, lain]) => {
      if (nama !== animasiLatar && !ANIMASI_DILARANG.has(nama)) lain?.fadeOut(0.35)
    })
    animasiAktifRef.current = animasiLatar
    console.log(
      `[Avatar 3D] memutar "${animasiLatar}" | durasi klip:`,
      aksi.getClip()?.duration,
      '| berjalan:',
      aksi.isRunning(),
    )
  }, [actions, animasiLatar, gerakanJalan])

  const bindings = useMemo(() => {
    const next = []
    scene.traverse((child) => {
      const binding = createBinding(child)
      if (binding) next.push(binding)
    })
    return next
  }, [scene])

  useFrame((renderState, delta) => {
    const group = groupRef.current
    if (!group) return

    const t = renderState.clock.getElapsedTime()

    group.rotation.y = Math.sin(t * 0.5) * 0.08
    group.rotation.x = Math.sin(t * 0.9) * 0.02
    group.position.y = posisiY + Math.sin(t * 1.6) * 0.03

    const blink = blinkRef.current
    blink.elapsed += delta
    if (!blink.active && blink.elapsed >= blink.nextAt) {
      blink.active = true
      blink.start = blink.elapsed
      blink.nextAt = blink.elapsed + 2.4 + Math.random() * 3.8
    }
    let blinkWeight = 0
    if (blink.active) {
      const progress = (blink.elapsed - blink.start) / 0.16
      if (progress >= 1) {
        blink.active = false
      } else {
        blinkWeight = Math.sin(progress * Math.PI)
      }
    }

    // ── Lipsync dari mesin AI (bukan analisis audio lokal) ──────────────
    const data = lipRef.current || { v: 0, viseme: 'sil' }
    const energi = Math.max(0, Number(data.v) || 0)
    // Amplitudo. Mesin AI mengirim v dari RMS audio keluaran nyata, dan pada
    // suara TTS nilainya kecil (sekitar 0,05). Tanpa lantai yang cukup tinggi,
    // mulut hanya terbuka ~0,13 dan terlihat seperti tidak bergerak.
    //
    // Mulut digerakkan oleh ENERGI audio, bukan hanya oleh state perangkat:
    // state bisa berayun speaking <-> idle di sela kalimat, dan bila hanya
    // bergantung pada state mulut akan berkedip tutup di tengah ucapan.
    const adaSuara = state === 'speaking' || energi > 0.02
    const volumeMultiplier = adaSuara ? Math.min(1.3, 0.6 + energi * 1.0) : 0
    const visemeAktif = energi > 0.012 ? data.viseme : null

    let targetAa = 0
    let targetIh = 0
    let targetU = 0
    let targetE = 0
    let targetO = 0
    let targetSil = adaSuara ? 0.05 : 0.85

    if (adaSuara) {
      const peta = visemeAktif ? PETA_VISEME[visemeAktif] : null
      if (peta) {
        targetAa = (peta.visemeAa || 0) * volumeMultiplier
        targetIh = (peta.visemeIh || 0) * volumeMultiplier
        targetU = (peta.visemeU || 0) * volumeMultiplier
        targetE = (peta.visemeE || 0) * volumeMultiplier
        targetO = (peta.visemeO || 0) * volumeMultiplier
        targetSil = 0.1
      } else {
        // Jembatan saat energi audio belum terbaca: mulut tetap bergerak halus.
        targetAa = 0.48 * volumeMultiplier
        targetE = 0.20 * volumeMultiplier
        targetSil = 0.38
      }
    }

    const eyeWideBase =
      state === 'listening' ? 0.24 :
        state === 'thinking' ? 0.08 + (Math.sin(t * 1.8) + 1) * 0.04 :
          state === 'speaking' ? 0.1 : 0

    const browLift =
      state === 'listening' ? 0.14 :
        state === 'thinking' ? 0.2 :
          state === 'speaking' ? 0.08 : 0.03

    const browDown = state === 'thinking' ? 0.06 : 0

    const trackedKeys = [
      'visemeSil', 'visemeAa', 'visemeIh', 'visemeU', 'visemeE', 'visemeO',
      'eyeBlinkLeft', 'eyeBlinkRight', 'eyeWideLeft', 'eyeWideRight',
      'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight', 'browDownLeft', 'browDownRight',
    ]

    resetUntrackedMorphs(bindings, trackedKeys)

    trackedKeys.forEach((key) => {
      let target = 0
      let smoothing = 0.28
      if (key === 'visemeSil') target = targetSil
      else if (key === 'visemeAa') target = targetAa
      else if (key === 'visemeIh') target = targetIh
      else if (key === 'visemeU') target = targetU
      else if (key === 'visemeE') target = targetE
      else if (key === 'visemeO') target = targetO
      else if (key === 'eyeBlinkLeft' || key === 'eyeBlinkRight') {
        target = blinkWeight
        smoothing = 0.4
      } else if (key === 'eyeWideLeft' || key === 'eyeWideRight') {
        target = Math.max(0, eyeWideBase - blinkWeight * 0.8)
      } else if (key === 'browInnerUp' || key === 'browOuterUpLeft' || key === 'browOuterUpRight') {
        target = browLift
      } else if (key === 'browDownLeft' || key === 'browDownRight') {
        target = browDown
      }
      applyMorph(bindings, key, target, smoothing)
    })
  })

  return (
    <group ref={groupRef} scale={skala} position={[0, posisiY, 0]}>
      <primitive object={scene} />
    </group>
  )
}

function SelaAvatar3D({ state, theme, gerakan, lipRef, berkasModel }) {
  const isDark = theme === 'dark'
  return (
    <Canvas
      dpr={[1, 2]}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: isDark ? 1.08 : 1.15,
      }}
    >
      <PerspectiveCamera makeDefault position={[0, 0.8, 5.5]} fov={32} />

      <ambientLight intensity={isDark ? 0.48 : 0.58} color="#ffffff" />
      <hemisphereLight intensity={isDark ? 0.46 : 0.58} skyColor="#f8fafc" groundColor="#1e293b" />

      <directionalLight position={[3.0, 3.5, 4.0]} intensity={isDark ? 1.55 : 1.80} color="#fffbf0" />
      <directionalLight position={[-3.0, 2.0, 3.0]} intensity={isDark ? 0.85 : 1.05} color="#f0f9ff" />
      <directionalLight position={[0, 3.5, -3.0]} intensity={isDark ? 2.2 : 2.6} color="#38bdf8" />
      <directionalLight position={[-2.5, 2.5, -2.0]} intensity={isDark ? 1.1 : 1.4} color="#818cf8" />
      <pointLight position={[0, 1.2, 3.0]} intensity={isDark ? 0.65 : 0.85} distance={8} color="#ffffff" />

      <Suspense fallback={<AvatarFallback />}>
        <Environment preset="city" environmentIntensity={isDark ? 0.50 : 0.60} />
        <SelaModel
          state={state}
          gerakan={gerakan}
          lipRef={lipRef}
          berkasModel={berkasModel}
        />
        <ContactShadows
          position={[0, SHADOW_Y, 0]}
          opacity={isDark ? 0.4 : 0.25}
          scale={5.5}
          blur={2.0}
          far={4.5}
          color={isDark ? '#020617' : '#0f172a'}
        />
      </Suspense>
    </Canvas>
  )
}

export default function Avatar3D({ state = 'idle', theme = 'light', gerakan = null, lip = { v: 0, viseme: 'sil' } }) {
  const cfg = STATE_CONFIG[state] ?? STATE_CONFIG.idle
  const isSpeaking = state === 'speaking'

  // Versi model 3D yang dipilih pengguna (di Pengaturan). Dibaca saat komponen
  // dipasang dan diperbarui lewat peristiwa `sela-model-3d` supaya pergantian
  // terasa langsung tanpa memuat ulang halaman.
  const [modelAktif, setModelAktif] = useState(() => model3dBaca())
  useEffect(() => {
    const tangkap = () => setModelAktif(model3dBaca())
    window.addEventListener('sela-model-3d', tangkap)
    return () => window.removeEventListener('sela-model-3d', tangkap)
  }, [])

  // Ref agar perubahan lipsync tidak memicu render ulang React/Three.
  const lipRef = useRef(lip)
  lipRef.current = lip

  // Visualizer ikut hidup saat suara nyata terdengar, bukan hanya saat state
  // perangkat 'speaking' - mesin AI mengayun speaking <-> idle di sela kalimat.
  const energi = Math.max(0, Number(lip?.v) || 0)
  const visualAktif = isSpeaking || energi > ENERGI_SUARA_MIN

  return (
    <div className="relative w-full h-full select-none flex flex-col items-center">
      <div className="absolute top-[15%] left-1/2 -translate-x-1/2 w-[90vw] max-w-[800px] h-[60vh] pointer-events-none">
        <div className={`absolute inset-0 rounded-full transition-all duration-700 bg-gradient-to-b ${cfg.color} opacity-40 blur-[100px]`} />
        {cfg.pulse && (
          <span className="absolute inset-[15%] rounded-full animate-pulse opacity-15 bg-cyan-300 blur-[80px]" />
        )}
      </div>

      <div className="absolute inset-0 z-10 w-full h-full pointer-events-auto">
        <PembatasGalatAvatar>
          {/* `key` memaksa Canvas dipasang ulang saat versi model berganti,
              sehingga model lama benar-benar dilepas dan model baru dimuat
              bersih - bukan dua model bertumpuk. */}
          <SelaAvatar3D
            key={modelAktif.berkas}
            state={state}
            theme={theme}
            gerakan={gerakan}
            lipRef={lipRef}
            berkasModel={modelAktif.berkas}
          />
        </PembatasGalatAvatar>
      </div>

      <div className="absolute bottom-[22%] z-20 flex flex-col items-center pointer-events-none">
        <VisualizerAudio lip={lip} aktif={visualAktif} />
      </div>
    </div>
  )
}

// Pramuat SEMUA model supaya pergantian versi di Pengaturan tidak terasa
// lambat. Kegagalan satu model tidak boleh menggagalkan yang lain.
for (const m of MODEL_3D) {
  try {
    useGLTF.preload(`/models/${m.berkas}`)
  } catch (_) {
    // diabaikan
  }
}
