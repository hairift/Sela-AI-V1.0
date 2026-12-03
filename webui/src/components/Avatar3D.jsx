/**
 * Avatar 3D SELA (sela_v2.glb bawaan + sela.glb opsi) berbasis React Three Fiber.
 *
 * Fitur:
 * - Pencahayaan studio 3-titik & Environment Lightformer prosedural 100% offline.
 * - Kalibrasi kamera otomatis untuk mode desktop (lebar) vs kios potret.
 * - Lipsync multi-pita forman (vokal a, i, u, e, o) dengan ko-artikulasi halus.
 * - Ekspresi otomatis adaptif (mendengarkan, berpikir, berbicara, senang, kaget, sedih, bingung, siaga).
 */

import { Suspense, useMemo, useRef, useEffect, useState, Component } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import {
  ContactShadows,
  Environment,
  Html,
  Lightformer,
  PerspectiveCamera,
  useAnimations,
  useGLTF,
} from '@react-three/drei'
import * as THREE from 'three'
import { MODEL_3D, model3dBaca } from '../lib/percakapan'

class ModelErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { gagal: false }
  }

  static getDerivedStateFromError() {
    return { gagal: true }
  }

  componentDidCatch(err) {
    console.warn('[Avatar 3D] Fallback aktif:', err?.message || err)
  }

  render() {
    if (this.state.gagal) {
      return (
        <div className="w-full h-full flex items-center justify-center p-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-5 text-center max-w-xs shadow-sm">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              SELA AI siap membantu
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Renderer 3D tidak tersedia pada perangkat ini; antarmuka suara dan teks tetap aktif penuh.
            </p>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

const STATE_CONFIG = {
  idle: {
    label: 'Siap membantu',
    badgeClass:
      'bg-white/95 dark:bg-slate-900/95 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100',
    dotClass: 'bg-emerald-600 dark:bg-emerald-400',
  },
  listening: {
    label: 'Mendengarkan Anda',
    badgeClass:
      'bg-blue-700 border-blue-800 text-white',
    dotClass: 'bg-sky-200',
  },
  thinking: {
    label: 'Sedang memproses',
    badgeClass:
      'bg-amber-100 dark:bg-amber-950/90 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-100',
    dotClass: 'bg-amber-600 dark:bg-amber-400',
  },
  speaking: {
    label: 'SELA berbicara',
    badgeClass:
      'bg-emerald-700 border-emerald-800 text-white',
    dotClass: 'bg-emerald-200',
  },
}

// Konstanta visualizer audio (dijaga untuk uji spektrum AudioWave)
const WAVE_BARS = 9
const WAVE_SHAPE = [0.45, 0.82, 1.0, 0.62, 0.9, 0.52, 0.86, 0.68, 0.48]
const WAVE_MIN_PX = 5
const WAVE_MAX_PX = 46
const WAVE_GESER_HZ = 3.6
const ENERGI_SUARA_MIN = 0.02

const WAVE_WARNA_VISEME = {
  a: 'linear-gradient(180deg, #93c5fd 0%, #2563eb 100%)',
  e: 'linear-gradient(180deg, #67e8f9 0%, #0284c7 100%)',
  i: 'linear-gradient(180deg, #6ee7b7 0%, #059669 100%)',
  o: 'linear-gradient(180deg, #fcd34d 0%, #d97706 100%)',
  u: 'linear-gradient(180deg, #a5b4fc 0%, #4f46e5 100%)',
  sil: 'linear-gradient(180deg, #cbd5e1 0%, #64748b 100%)',
}

function AudioWave({ aktif, lip }) {
  const wadahRef = useRef(null)
  const batangRef = useRef([])
  const lipRef = useRef(lip)
  const aktifRef = useRef(aktif)

  useEffect(() => {
    lipRef.current = lip
  }, [lip])

  useEffect(() => {
    aktifRef.current = aktif
  }, [aktif])

  useEffect(() => {
    let stop = false
    let rafId = 0
    let tingkatLembut = 0
    const mulai = performance.now()

    const isiTinggi = (px) => {
      for (let i = 0; i < WAVE_BARS; i += 1) {
        const el = batangRef.current[i]
        if (el) el.style.height = `${px}px`
      }
    }

    const gambar = (waktu) => {
      if (stop) return
      const detik = (waktu - mulai) / 1000
      const data = lipRef.current || {}
      const ujiVol =
        typeof window !== 'undefined' && typeof window.__selaVolumeUji === 'number'
          ? window.__selaVolumeUji
          : null
      const energi = Math.max(0, Math.min(1, Number(ujiVol !== null ? ujiVol : data.v) || 0))
      const aktifSekarang = aktifRef.current || energi > ENERGI_SUARA_MIN
      const target = aktifSekarang ? Math.max(energi, aktifRef.current ? 0.3 : 0) : 0

      // Naik cepat mengikuti vokal, turun bertahap agar alami.
      const laju = target >= tingkatLembut ? 0.35 : 0.16
      tingkatLembut += (target - tingkatLembut) * laju

      const warna =
        WAVE_WARNA_VISEME[data.viseme] || WAVE_WARNA_VISEME.sil

      const wadah = wadahRef.current
      if (wadah) {
        const tampak = aktifSekarang || tingkatLembut > 0.015
        wadah.setAttribute('data-tampak', tampak ? '1' : '0')
        wadah.style.opacity = tampak ? '1' : '0'
      }

      if (tingkatLembut < 0.008) {
        isiTinggi(WAVE_MIN_PX)
      } else {
        for (let i = 0; i < WAVE_BARS; i += 1) {
          const el = batangRef.current[i]
          if (!el) continue
          const fase = (i / WAVE_BARS) * Math.PI * 2
          const denyut = 0.5 + 0.5 * Math.sin(detik * Math.PI * 2 * WAVE_GESER_HZ + fase)
          const bobot = WAVE_SHAPE[i] * (0.55 + 0.45 * denyut)
          const px = Math.round(WAVE_MIN_PX + bobot * tingkatLembut * (WAVE_MAX_PX - WAVE_MIN_PX))
          el.style.height = `${px}px`
          el.style.background = warna
        }
      }
      rafId = window.requestAnimationFrame(gambar)
    }

    rafId = window.requestAnimationFrame(gambar)
    return () => {
      stop = true
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [])

  return (
    <div
      ref={wadahRef}
      data-visualizer-audio="1"
      data-tampak="0"
      aria-hidden="true"
      className="flex items-end justify-center gap-1.5 h-12 px-3 py-1 rounded-xl bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-700/80 shadow-sm transition-opacity duration-200"
      style={{ opacity: 0 }}
    >
      {Array.from({ length: WAVE_BARS }).map((_, i) => (
        <div
          key={i}
          ref={(el) => {
            batangRef.current[i] = el
          }}
          className="w-1.5 rounded-full transition-colors duration-100"
          style={{
            height: `${WAVE_MIN_PX}px`,
            background: WAVE_WARNA_VISEME.sil,
          }}
        />
      ))}
    </div>
  )
}

// Nama target morph kompatibel untuk sela_v2.glb (garis bawah) & sela.glb (titik).
const MORPH_ALIASES = {
  a: ['a', 'aa', 'v_aa', 'viseme_aa', 'mouth_a', 'mouthopen'],
  i: ['i', 'ih', 'ee', 'v_ih', 'viseme_ih', 'mouth_i'],
  u: ['u', 'ou', 'oo', 'v_ou', 'viseme_ou', 'mouth_u'],
  e: ['e', 'eh', 'ae', 'v_ee', 'viseme_e', 'mouth_e'],
  o: ['o', 'oh', 'ow', 'v_oh', 'viseme_oh', 'mouth_o'],
  blink_l: ['blink_l', 'blink.l', 'eye_blink_l', 'eyeblinkleft'],
  blink_r: ['blink_r', 'blink.r', 'eye_blink_r', 'eyeblinkright'],
  blink_all: ['blink_all', 'blink.all', 'blink', 'eyes_closed'],
}

const VOKAL_KEYS = ['a', 'i', 'u', 'e', 'o']
const TINGGI_AVATAR = 4.55
const PUNCAK_AVATAR_Y = 2.2
const DASAR_AVATAR_Y = PUNCAK_AVATAR_Y - TINGGI_AVATAR
const SHADOW_Y = DASAR_AVATAR_Y

const ANIMASI_SEKALI = new Set(['Greeting', 'Goodbye', 'Confused', 'Nodding', 'Shaking Head'])
// Talking_%temp menganimasikan bobot morph secara paksa -> bentrok dengan lipsync real.
const ANIMASI_DILARANG = new Set(['Talking_%temp'])

const PETA_VISEME = {
  a: { a: 0.94, i: 0.0, u: 0.0, e: 0.14, o: 0.12 },
  e: { a: 0.24, i: 0.26, u: 0.0, e: 0.88, o: 0.0 },
  i: { a: 0.06, i: 0.92, u: 0.0, e: 0.28, o: 0.0 },
  o: { a: 0.14, i: 0.0, u: 0.22, e: 0.0, o: 0.94 },
  u: { a: 0.0, i: 0.0, u: 0.94, e: 0.0, o: 0.24 },
  sil: { a: 0.08, i: 0.0, u: 0.0, e: 0.05, o: 0.04 },
}

function normalizeMorphName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[-.\s]/g, '_')
}

function findMorphIndex(dictionary, aliases) {
  if (!dictionary) return undefined
  const normalizedAliases = aliases.map(normalizeMorphName)
  for (const [name, index] of Object.entries(dictionary)) {
    const norm = normalizeMorphName(name)
    if (normalizedAliases.includes(norm)) return index
  }
  return undefined
}

function createBinding(mesh) {
  const dictionary = mesh.morphTargetDictionary
  const influences = mesh.morphTargetInfluences
  if (!dictionary || !influences) return null
  const targets = Object.fromEntries(
    Object.entries(MORPH_ALIASES).map(([key, aliases]) => [key, findMorphIndex(dictionary, aliases)]),
  )
  const keys = Object.keys(targets).filter((k) => targets[k] !== undefined)
  if (keys.length === 0) return null
  return { mesh, targets, current: Object.fromEntries(keys.map((k) => [k, 0])) }
}

function resetUnusedMorphTargets(influences, protectedKeys, targets) {
  const protectedSet = new Set(protectedKeys.map((k) => targets[k]).filter((v) => v !== undefined))
  for (let idx = 0; idx < influences.length; idx += 1) {
    if (!protectedSet.has(idx)) {
      influences[idx] = 0
    }
  }
}

function AvatarFallback() {
  return (
    <Html center>
      <div className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm whitespace-nowrap">
        Memuat avatar 3D...
      </div>
    </Html>
  )
}

function SelaModel({ state, emotion = 'neutral', lipRef, gerakan, berkasModel }) {
  const groupRef = useRef(null)
  const blinkRef = useRef({
    nextAt: 2.2,
    start: -1,
    doubleBlink: false,
    elapsed: 0,
  })

  const { scene, animations } = useGLTF(`/models/${berkasModel}`)
  const { actions, mixer } = useAnimations(animations, groupRef)

  const [gerakanJalan, setGerakanJalan] = useState(null)
  const animasiAktifRef = useRef(null)
  const prevStateRef = useRef(state)

  // Normalisasi tinggi agar sela_v2.glb & sela.glb tepat proporsional pada bingkai studio.
  const { skala, posisiY } = useMemo(() => {
    const kotak = new THREE.Box3().setFromObject(scene)
    const tinggi = Math.max(0.1, kotak.max.y - kotak.min.y)
    const skalaHitung = TINGGI_AVATAR / tinggi
    return {
      skala: skalaHitung,
      posisiY: PUNCAK_AVATAR_Y - kotak.max.y * skalaHitung,
    }
  }, [scene])

  const animasiLatar = useMemo(() => {
    if (state === 'speaking') return 'Talking'
    if (state === 'thinking') return 'Thinking'
    if (emotion === 'confused') return 'Confused'
    return 'Idle'
  }, [state, emotion])

  useEffect(() => {
    if (!scene) return undefined
    const tulang = []
    scene.traverse((o) => {
      if (o.isBone) tulang.push(o)
      if (o.isMesh) {
        o.castShadow = true
        o.receiveShadow = true
        if (o.material) {
          o.material.envMapIntensity = 0.85
        }
      }
    })
    console.log('[Avatar 3D] model siap:', berkasModel, '| tulang:', tulang.length)
    if (typeof window !== 'undefined') {
      window.__sela3d = { scene, actions, tulang, mixer, berkas: berkasModel }
    }
    return () => {
      if (typeof window !== 'undefined' && window.__sela3d?.scene === scene) {
        delete window.__sela3d
      }
    }
  }, [scene, actions, mixer, berkasModel])

  // Reaksi gestur sekali saat emosi penting atau gerakan dipicu.
  useEffect(() => {
    const nama = gerakan?.nama
    if (nama && ANIMASI_SEKALI.has(nama) && actions[nama]) {
      setGerakanJalan({ nama, id: gerakan.id || Date.now() })
    }
  }, [gerakan, actions])

  useEffect(() => {
    if (state === 'thinking' || state === 'speaking') {
      setGerakanJalan(null)
    }
    if (prevStateRef.current === state) return
    prevStateRef.current = state
    if (state === 'listening' && actions['Nodding'] && Math.random() < 0.45) {
      setGerakanJalan({ nama: 'Nodding', id: Date.now() })
    }
  }, [state, actions])

  useEffect(() => {
    if (!emotion || state === 'speaking') return
    if (['happy', 'laughing', 'loving', 'excited'].includes(emotion) && actions['Nodding']) {
      setGerakanJalan({ nama: 'Nodding', id: Date.now() })
    } else if (['surprised', 'confused', 'curious'].includes(emotion) && actions['Confused']) {
      setGerakanJalan({ nama: 'Confused', id: Date.now() })
    } else if (['sad', 'sorry', 'crying'].includes(emotion) && actions['Shaking Head']) {
      setGerakanJalan({ nama: 'Shaking Head', id: Date.now() })
    }
  }, [emotion, state, actions])

  // Mainkan gerakan sekali (Greeting/Nodding/Confused/...) dengan transisi halus.
  useEffect(() => {
    if (!gerakanJalan) return undefined
    const aksi = actions[gerakanJalan.nama]
    if (!aksi) {
      setGerakanJalan(null)
      return undefined
    }
    animasiAktifRef.current = gerakanJalan.nama
    aksi.setLoop(THREE.LoopOnce, 1)
    aksi.clampWhenFinished = true
    aksi.reset().fadeIn(0.22).play()
    for (const [nama, lain] of Object.entries(actions)) {
      if (nama !== gerakanJalan.nama && !ANIMASI_DILARANG.has(nama)) {
        lain?.fadeOut(0.22)
      }
    }
    const durasiMs = Math.max(350, (aksi.getClip()?.duration || 1.2) * 1000)
    const timer = setTimeout(() => setGerakanJalan(null), durasiMs)
    return () => clearTimeout(timer)
  }, [gerakanJalan, actions])

  // Transisi mulus ke animasi latar sesuai state.
  useEffect(() => {
    if (gerakanJalan) return
    const aksi = actions[animasiLatar] || actions['Idle'] || Object.values(actions)[0]
    if (!aksi) return
    const targetName =
      Object.entries(actions).find(([, val]) => val === aksi)?.[0] || animasiLatar
    if (animasiAktifRef.current === targetName && aksi.isRunning()) return
    animasiAktifRef.current = targetName
    aksi.setLoop(THREE.LoopRepeat, Infinity)
    aksi.clampWhenFinished = false
    aksi.setEffectiveTimeScale(targetName === 'Talking' ? 0.92 : 1)
    aksi.reset().fadeIn(0.35).play()
    for (const [nama, lain] of Object.entries(actions)) {
      if (nama !== targetName && !ANIMASI_DILARANG.has(nama)) {
        lain?.fadeOut(0.35)
      }
    }
  }, [animasiLatar, gerakanJalan, actions])

  const bindings = useMemo(() => {
    const next = []
    scene.traverse((child) => {
      if (child.isMesh) {
        const binding = createBinding(child)
        if (binding) next.push(binding)
      }
    })
    return next
  }, [scene])

  useFrame((renderState, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05)
    const group = groupRef.current
    const t = renderState.clock.getElapsedTime()

    // Gerakan napas & condong sangat halus pada root agar tampak hidup saat diam.
    if (group) {
      const nafas = Math.sin(t * 1.45) * 0.0025
      group.position.y = posisiY + nafas
      const rotTarget =
        state === 'listening'
          ? 0.04
          : state === 'thinking'
            ? -0.05
            : Math.sin(t * 0.55) * 0.018
      group.rotation.y += (rotTarget - group.rotation.y) * Math.min(1, dt * 3.5)
    }

    // Jadwal kedipan mata organik (termasuk double-blink sesekali).
    const blink = blinkRef.current
    blink.elapsed += dt
    let blinkValue = 0
    if (blink.elapsed >= blink.nextAt && blink.start < 0) {
      blink.start = blink.elapsed
      blink.doubleBlink = Math.random() < 0.18
    }
    if (blink.start >= 0) {
      const local = blink.elapsed - blink.start
      if (local < 0.16) {
        blinkValue = Math.sin((local / 0.16) * Math.PI)
      } else if (blink.doubleBlink && local >= 0.24 && local < 0.4) {
        blinkValue = Math.sin(((local - 0.24) / 0.16) * Math.PI)
      } else if (local >= (blink.doubleBlink ? 0.42 : 0.18)) {
        blink.start = -1
        blink.nextAt = blink.elapsed + 2.4 + Math.random() * 3.2
      }
    }

    const data = lipRef.current || { v: 0, viseme: 'sil', w: null }
    const energi = Math.max(0, Number(data.v) || 0)
    const adaSuara = state === 'speaking' || energi > 0.015
    const gain = adaSuara ? Math.min(1.25, 0.45 + energi * 1.1) : 0

    // Ko-artikulasi 5 vokal dari spektrum formant nyata bila tersedia, atau fallback viseme.
    let targetVokal = { a: 0, i: 0, u: 0, e: 0, o: 0 }
    if (adaSuara) {
      if (data.w && typeof data.w === 'object' && energi > 0.012) {
        for (const k of VOKAL_KEYS) {
          targetVokal[k] = Math.min(1, (Number(data.w[k]) || 0) * gain)
        }
      } else {
        const keyVis = energi > 0.012 ? data.viseme : state === 'speaking' ? 'sil' : null
        const peta = keyVis ? PETA_VISEME[keyVis] : null
        if (peta) {
          const skalaVis = keyVis === 'sil' ? 0.35 + Math.abs(Math.sin(t * 7.2)) * 0.2 : gain
          for (const k of VOKAL_KEYS) {
            targetVokal[k] = Math.min(1, (peta[k] || 0) * skalaVis)
          }
        }
      }
    } else if (['happy', 'laughing', 'loving', 'excited'].includes(emotion)) {
      // Senyum ringan saat tidak bicara.
      targetVokal = { a: 0, i: 0.16, u: 0, e: 0.11, o: 0 }
    } else if (['surprised', 'shocked', 'amazed'].includes(emotion)) {
      targetVokal = { a: 0.08, i: 0, u: 0, e: 0, o: 0.22 }
    }

    // Ekspresi kelopak mata per state/emosi.
    let kelopakBase = 0
    if (state === 'thinking') kelopakBase = 0.12
    else if (['sad', 'sorry', 'crying'].includes(emotion)) kelopakBase = 0.22
    else if (['happy', 'laughing', 'loving'].includes(emotion)) kelopakBase = 0.08
    else if (['surprised', 'shocked'].includes(emotion)) kelopakBase = 0

    const blinkTarget = Math.max(kelopakBase, blinkValue)

    const trackedKeys = [...VOKAL_KEYS, 'blink_l', 'blink_r', 'blink_all']

    for (const binding of bindings) {
      const { mesh, targets, current } = binding
      const influences = mesh.morphTargetInfluences
      if (!influences) continue

      resetUnusedMorphTargets(influences, trackedKeys, targets)

      for (const k of VOKAL_KEYS) {
        const idx = targets[k]
        if (idx === undefined) continue
        const tgt = targetVokal[k] || 0
        // Attack cepat saat rahang terbuka, decay sedikit lebih lembut agar tidak patah-patah.
        const rate = tgt > (current[k] || 0) ? 26 : 16
        const alpha = 1 - Math.exp(-rate * dt)
        const val = (current[k] || 0) + (tgt - (current[k] || 0)) * alpha
        current[k] = val
        influences[idx] = val
      }

      for (const bk of ['blink_l', 'blink_r', 'blink_all']) {
        const idx = targets[bk]
        if (idx === undefined) continue
        const alpha = 1 - Math.exp(-24 * dt)
        const val = (current[bk] || 0) + (blinkTarget - (current[bk] || 0)) * alpha
        current[bk] = val
        influences[idx] = val
      }
    }
  })

  return (
    <group ref={groupRef} scale={skala} position={[0, posisiY, 0]}>
      <primitive object={scene} />
    </group>
  )
}

function StudioLighting({ isDark }) {
  return (
    <>
      <ambientLight intensity={isDark ? 0.56 : 0.68} color="#ffffff" />
      <hemisphereLight
        intensity={isDark ? 0.5 : 0.65}
        skyColor="#f8fafc"
        groundColor={isDark ? '#1e293b' : '#cbd5e1'}
      />
      {/* Key light hangat lembut dari kanan depan atas */}
      <directionalLight
        position={[2.4, 3.2, 4.2]}
        intensity={isDark ? 1.65 : 1.9}
        color="#fffaf0"
        castShadow
      />
      {/* Fill wajah lembut agar detail mata, senyum, dan lipatan pakaian jelas */}
      <pointLight
        position={[0, 1.35, 3.4]}
        intensity={isDark ? 0.72 : 0.85}
        distance={9}
        color="#ffffff"
      />
      {/* Fill kiri netral sejuk */}
      <directionalLight
        position={[-3.0, 2.2, 3.0]}
        intensity={isDark ? 0.85 : 0.98}
        color="#e8f0fe"
      />
      {/* Rim studio belakang memisahkan siluet rambut & blazer dari latar tanpa neon */}
      <directionalLight
        position={[-1.1, 3.3, -3.2]}
        intensity={isDark ? 1.55 : 1.35}
        color="#dbeafe"
      />

      {/* Environment 100% offline dengan panel Lightformer studio */}
      <Environment resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={isDark ? 1.3 : 1.6}
          color="#fffaf0"
          position={[0, 5, 2]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[6, 4, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.9}
          color="#e0edff"
          position={[-4, 2, 2]}
          rotation={[0, Math.PI / 2, 0]}
          scale={[4, 4, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.75}
          color="#f8fafc"
          position={[4, 2, 2]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[4, 4, 1]}
        />
        <Lightformer
          form="ring"
          intensity={1.1}
          color="#dbeafe"
          position={[0, 2, -4]}
          scale={[3.5, 3.5, 1]}
        />
      </Environment>
    </>
  )
}

function AvatarScene({ state, emotion, theme, lipRef, gerakan, berkasModel, isPortrait }) {
  const isDark = theme === 'dark'
  // Beri ruang kepala (headroom) bersih supaya mahkota rambut tidak menyentuh pil status atas.
  const camPos = isPortrait ? [0, 1.06, 5.15] : [0, 0.98, 5.55]
  const camFov = isPortrait ? 31 : 32

  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 2]}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: isDark ? 1.06 : 1.02,
      }}
      className="w-full h-full"
    >
      <PerspectiveCamera makeDefault position={camPos} fov={camFov} />
      <StudioLighting isDark={isDark} />

      <Suspense fallback={<AvatarFallback />}>
        <SelaModel
          state={state}
          emotion={emotion}
          lipRef={lipRef}
          gerakan={gerakan}
          berkasModel={berkasModel}
        />
        <ContactShadows
          position={[0, SHADOW_Y, 0]}
          opacity={isDark ? 0.55 : 0.34}
          scale={5.2}
          blur={2.4}
          far={4.2}
        />
      </Suspense>
    </Canvas>
  )
}

export default function Avatar3D({
  state = 'idle',
  emotion = 'neutral',
  theme = 'light',
  gerakan = null,
  lip = { v: 0, viseme: 'sil', w: null },
  isPortrait = false,
}) {
  const cfg = STATE_CONFIG[state] ?? STATE_CONFIG.idle
  const isSpeaking = state === 'speaking'

  const [modelAktif, setModelAktif] = useState(() => model3dBaca())
  useEffect(() => {
    const tangkap = () => setModelAktif(model3dBaca())
    window.addEventListener('sela-model-3d', tangkap)
    return () => window.removeEventListener('sela-model-3d', tangkap)
  }, [])

  const lipRef = useRef(lip)
  useEffect(() => {
    lipRef.current = lip
  }, [lip])

  const energi = Math.max(0, Number(lip?.v) || 0)
  const visualAktif = isSpeaking || energi > ENERGI_SUARA_MIN

  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-hidden select-none">
      {/* Latar panggung studio tenang (tanpa bola blur dekoratif) */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-1/2 -translate-y-1/2 mx-auto w-[85%] max-w-[420px] aspect-square rounded-full bg-gradient-to-b from-blue-100/70 via-slate-100/35 to-transparent dark:from-blue-950/45 dark:via-slate-900/20 dark:to-transparent pointer-events-none"
      />

      <ModelErrorBoundary>
        <div className="relative z-10 w-full h-full flex items-center justify-center">
          <AvatarScene
            key={modelAktif.berkas}
            berkasModel={modelAktif.berkas}
            state={state}
            emotion={emotion}
            theme={theme}
            lipRef={lipRef}
            gerakan={gerakan}
            isPortrait={isPortrait}
          />
        </div>
      </ModelErrorBoundary>

      {/* Indikator status di tepi atas panggung */}
      <div className="absolute top-3 inset-x-0 z-20 flex justify-center pointer-events-none px-3">
        <div
          className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-semibold shadow-sm ${cfg.badgeClass}`}
        >
          <span className={`w-2 h-2 rounded-full ${cfg.dotClass}`} aria-hidden="true" />
          <span>{cfg.label}</span>
        </div>
      </div>

      {/* Spektrum suara di dasar panggung agar wajah dan mata avatar tidak tertutup */}
      <div className="absolute bottom-2 inset-x-0 z-20 flex justify-center pointer-events-none px-3">
        <AudioWave aktif={visualAktif} lip={lip} />
      </div>
    </div>
  )
}

for (const m of MODEL_3D) {
  useGLTF.preload(`/models/${m.berkas}`)
}
